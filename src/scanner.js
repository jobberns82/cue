import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { cfg, md5, TICKS } from './config.js';
import { db } from './db.js';

const VIDEO_EXT = new Set(['.mkv', '.mp4', '.m4v', '.avi', '.mov', '.ts', '.webm', '.wmv', '.mpg', '.mpeg']);
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp'];

// Bibliotheken staan in de database en worden live bijgehouden in deze lijst
export const libraries = [];

// Haalt deze bibliotheek informatie op bij TMDB? (meta is 'tmdb' of 'off')
export const useTmdb = (libraryId) => (libraries.find((l) => l.id === libraryId)?.meta || 'tmdb') !== 'off';

export function loadLibraries() {
  const rows = db.prepare('SELECT * FROM libraries ORDER BY created, name').all();
  libraries.length = 0;
  for (const r of rows) libraries.push({ id: r.id, name: r.name, kind: r.kind, paths: JSON.parse(r.paths), meta: r.meta || 'tmdb', titleMode: r.title_mode || null });
}

// Bij de eerste start nemen we LIBRARIES uit de omgeving over. Dezelfde naam meerdere keer geeft één bibliotheek.
export function seedLibraries() {
  const n = db.prepare('SELECT COUNT(*) AS n FROM libraries').get().n;
  // Alleen bij de allereerste start; wie daarna alles verwijdert, krijgt niets terug
  const seeded = db.prepare("SELECT value FROM settings WHERE key = 'libraries_seeded'").get();
  if (!seeded) db.prepare("INSERT INTO settings (key,value) VALUES ('libraries_seeded','1')").run();
  if (!seeded && n === 0 && cfg.libraries.length) {
    const grouped = new Map();
    for (const l of cfg.libraries) {
      const g = grouped.get(l.name);
      if (g) g.paths.push(l.path);
      else grouped.set(l.name, { name: l.name, kind: l.kind, paths: [l.path] });
    }
    let order = Date.now();
    for (const g of grouped.values()) {
      db.prepare('INSERT INTO libraries (id,name,kind,paths,created) VALUES (?,?,?,?,?)').run(
        md5('library:' + g.name), g.name, g.kind, JSON.stringify(g.paths), order++,
      );
    }
    console.log(`[cue] ${grouped.size} bibliotheken overgenomen uit LIBRARIES`);
  }
  loadLibraries();
}

export const scanHooks = [];

export const scanState = {
  running: false, startedAt: null, finishedAt: null, library: null, done: 0, total: 0, stats: null,
};

// ---------- Namen ontleden ----------

const QUALITY = /\b(2160p|1080p|720p|480p|4k|uhd|bluray|blu-ray|bdrip|brrip|web-?dl|webrip|hdtv|dvdrip|x264|x265|h\.?264|h\.?265|hevc|hdr10?|dv|remux|proper|repack|extended|unrated|dutch|nl)\b.*$/i;

function clean(s) {
  let t = s;
  if (!/\s/.test(t)) t = t.replace(/[._]+/g, ' ');
  t = t.replace(QUALITY, '').replace(/[\s._-]+$/g, '').replace(/\s+/g, ' ').trim();
  return t;
}

export function parseMovieName(file) {
  const base = path.basename(file, path.extname(file));
  const m = base.match(/^(.*)[\s._(\[-]+((?:19|20)\d{2})(?:[\s._)\]-]|$)/);
  if (m && clean(m[1])) return { title: clean(m[1]), year: Number(m[2]) };
  return { title: clean(base) || base, year: null };
}

export function parseSeriesFolder(name) {
  const m = name.match(/^(.*?)[\s._]*[(\[]((?:19|20)\d{2})[)\]]\s*$/);
  if (m) return { title: m[1].trim(), year: Number(m[2]) };
  return { title: name.trim(), year: null };
}

export function parseEpisode(file, seasonFromDir) {
  const base = path.basename(file, path.extname(file));
  let m = base.match(/[Ss](\d{1,2})[\s._-]*[Ee](\d{1,3})(?:[\s._-]*[Ee]?(\d{1,3}))?/);
  let season, episode, rest;
  if (m) {
    season = Number(m[1]);
    episode = Number(m[2]);
    rest = base.slice(m.index + m[0].length);
  } else if ((m = base.match(/(?:^|[\s._-])(\d{1,2})x(\d{2,3})(?:[\s._-]|$)/))) {
    season = Number(m[1]);
    episode = Number(m[2]);
    rest = base.slice(m.index + m[0].length);
  } else if ((m = base.match(/(?:seizoen|season|saison|staffel)[\s._-]*(\d{1,2})[\s._,-]*(?:aflevering|episode|afl|ep|e)[\s._-]*(\d{1,3})/i))) {
    season = Number(m[1]);
    episode = Number(m[2]);
    rest = base.slice(m.index + m[0].length);
  } else if (seasonFromDir != null && (m = base.match(/(?:^|[\s._-])(?:aflevering|episode|afl|ep|e)?[\s._-]*(\d{1,3})(?:[\s._-]|$)/i))) {
    season = seasonFromDir;
    episode = Number(m[1]);
    rest = base.slice(m.index + m[0].length);
  } else {
    return { season: seasonFromDir ?? 1, episode: null, title: clean(base) || base };
  }
  const title = clean(rest.replace(/^[\s._-]+/, ''));
  return { season: season ?? seasonFromDir ?? 1, episode, title: title || `Aflevering ${episode}` };
}

const seasonFromDirName = (name) => {
  if (/^(specials?|extras?)$/i.test(name)) return 0;
  // "Seizoen 1", "Season 01", "S2", "Baantjer - Seizoen 3 (1997)" of alleen "4"
  const m = name.match(/(?:^|[\s._-])(?:seizoen|season|saison|staffel|series|s)[\s._-]*(\d{1,2})(?=$|[\s._(\[-])/i) || name.match(/^(\d{1,2})$/);
  return m ? Number(m[1]) : null;
};

// ---------- Hulpjes ----------

function walk(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.isFile() && VIDEO_EXT.has(path.extname(e.name).toLowerCase())) out.push(full);
  }
  return out;
}

function findImage(dir, names) {
  for (const n of names) {
    for (const ext of IMAGE_EXT) {
      const p = path.join(dir, n + ext);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

// Een bestand dat niet antwoordt (schijf die hapert, beschadigd bestand) mag de scan nooit ophouden:
// na PROBE_LIMIT seconden gaat de scan door en wordt het bestand bij de volgende scan opnieuw geprobeerd.
const PROBE_LIMIT_MS = 60_000;
const SLOW_MS = 10_000;
function probe(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    let done = false;
    const finish = (info) => {
      if (done) return;
      done = true;
      clearTimeout(hard);
      const took = Date.now() - started;
      if (!info) console.warn(`[scan] niet uitgelezen na ${(took / 1000).toFixed(0)} s: ${file}`);
      else if (took > SLOW_MS) console.warn(`[scan] trage schijf of bestand, ${(took / 1000).toFixed(0)} s: ${file}`);
      resolve(info);
    };
    const child = execFile(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', '-show_chapters', file],
      { maxBuffer: 16 * 1024 * 1024, timeout: PROBE_LIMIT_MS, killSignal: 'SIGKILL' },
      (err, stdout) => {
        if (err) return finish(null);
        try {
          finish(JSON.parse(stdout));
        } catch {
          finish(null);
        }
      },
    );
    // Hangt het proces vast in de schijf, dan komt het antwoord van execFile niet meer: harde grens erbovenop
    const hard = setTimeout(() => { child.kill('SIGKILL'); finish(null); }, PROBE_LIMIT_MS + 5000);
  });
}

function mapStreams(info) {
  if (!info) return [];
  const streams = [];
  let index = 0;
  for (const s of info.streams || []) {
    const type = s.codec_type === 'video' ? 'Video' : s.codec_type === 'audio' ? 'Audio' : s.codec_type === 'subtitle' ? 'Subtitle' : null;
    if (!type) continue;
    if (type === 'Video' && s.disposition?.attached_pic) continue;
    const lang = s.tags?.language && s.tags.language !== 'und' ? s.tags.language : undefined;
    const st = {
      Index: index++,
      Type: type,
      Codec: s.codec_name,
      Language: lang,
      IsDefault: !!s.disposition?.default,
      IsForced: !!s.disposition?.forced,
      IsExternal: false,
      Title: s.tags?.title,
    };
    if (type === 'Video') {
      st.Width = s.width;
      st.Height = s.height;
      st.BitRate = s.bit_rate ? Number(s.bit_rate) : undefined;
      st.Profile = s.profile;
      st.Level = s.level;
      st.PixelFormat = s.pix_fmt;
      st.BitDepth = s.bits_per_raw_sample ? Number(s.bits_per_raw_sample) : s.pix_fmt?.includes('10') ? 10 : 8;
      st.AverageFrameRate = s.avg_frame_rate && s.avg_frame_rate !== '0/0' ? eval01(s.avg_frame_rate) : undefined;
      st.RealFrameRate = st.AverageFrameRate;
      st.AspectRatio = s.display_aspect_ratio;
      st.VideoRange = s.color_transfer === 'smpte2084' || s.color_transfer === 'arib-std-b67' ? 'HDR' : 'SDR';
      st.VideoRangeType = s.color_transfer === 'smpte2084' ? 'HDR10' : s.color_transfer === 'arib-std-b67' ? 'HLG' : 'SDR';
      for (const sd of s.side_data_list || []) {
        if (sd.side_data_type === 'DOVI configuration record') {
          st.VideoRange = 'HDR';
          st.VideoRangeType = 'DOVI';
          st.DvProfile = sd.dv_profile;
          st.DvLevel = sd.dv_level;
        }
      }
      st.DisplayTitle = [s.height ? `${s.height}p` : null, s.codec_name?.toUpperCase(), st.VideoRangeType !== 'SDR' ? st.VideoRangeType : null].filter(Boolean).join(' ');
    } else if (type === 'Audio') {
      st.Channels = s.channels;
      st.ChannelLayout = s.channel_layout;
      st.SampleRate = s.sample_rate ? Number(s.sample_rate) : undefined;
      st.BitRate = s.bit_rate ? Number(s.bit_rate) : undefined;
      st.DisplayTitle = [lang?.toUpperCase(), s.codec_name?.toUpperCase(), s.channel_layout].filter(Boolean).join(' ');
    } else {
      st.DisplayTitle = [lang?.toUpperCase(), s.codec_name?.toUpperCase()].filter(Boolean).join(' ');
    }
    streams.push(st);
  }
  return streams;
}

// Hoofdstukken uit het bestand: [{ start (seconden), name }]
function mapChapters(info) {
  return (info?.chapters || [])
    .map((c, i) => ({ start: Math.max(0, Number(c.start_time) || 0), name: c.tags?.title || `Hoofdstuk ${i + 1}` }))
    .filter((c) => Number.isFinite(c.start));
}

function eval01(frac) {
  const [a, b] = frac.split('/').map(Number);
  return b ? Math.round((a / b) * 1000) / 1000 : undefined;
}

export const sortName = (s) => s.toLowerCase().replace(/^(the|een|de|het|a|an)\s+/i, '');

// ---------- Scannen ----------

let pending = false;

// Vraagt een scan aan. Loopt er al een, dan volgt er direct een nieuwe als die klaar is.
export function requestScan() {
  if (scanState.running) {
    pending = true;
    return;
  }
  scanAll().catch((e) => console.error('[scan] fout', e));
}

export async function scanAll() {
  if (scanState.running) return { skipped: true };
  scanState.running = true;
  const started = Date.now();
  Object.assign(scanState, { startedAt: started, library: null, done: 0, total: 0 });
  const stats = { added: 0, updated: 0, removed: 0 };
  try {
    const runId = started;
    for (const lib of [...libraries]) {
      scanState.library = lib.name;
      let reachable = 0;
      for (const root of lib.paths) {
        if (!fs.existsSync(root)) {
          console.warn(`[scan] Map bestaat niet: ${root}`);
          continue;
        }
        reachable++;
        if (lib.kind === 'tvshows') await scanTv(lib, root, runId, stats);
        else await scanMovies(lib, root, runId, stats);
      }
      // Is geen enkele map bereikbaar (schijf even weg), dan verwijderen we niets
      if (!reachable) continue;
      const res = db.prepare('DELETE FROM items WHERE library_id = ? AND seen <> ?').run(lib.id, runId);
      stats.removed += Number(res.changes);
    }
    console.log(`[scan] klaar in ${((Date.now() - started) / 1000).toFixed(1)}s, ${stats.added} nieuw, ${stats.removed} verwijderd`);
  } finally {
    scanState.running = false;
    scanState.finishedAt = Date.now();
    scanState.stats = stats;
    scanState.library = null;
    // Taken na een scan (info ophalen, voorvertoningen, intro's) één voor één, zodat ze de schijf niet samen belasten
    (async () => {
      for (const hook of scanHooks) {
        try { await hook(); } catch (e) { console.error('[scan] hook', e); }
      }
    })();
    if (pending) {
      pending = false;
      setImmediate(() => scanAll().catch((e) => console.error('[scan] fout', e)));
    }
  }
  return stats;
}

const setChapters = db.prepare('UPDATE items SET chapters = ? WHERE id = ?');
const upsert = db.prepare(`
INSERT INTO items (id,type,parent_id,library_id,series_id,season_id,name,sort_name,year,season,episode,path,container,size,bitrate,runtime_ticks,streams,image_path,backdrop_path,added,mtime,seen)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET
  type=excluded.type, parent_id=excluded.parent_id, library_id=excluded.library_id, series_id=excluded.series_id,
  season_id=excluded.season_id, name=COALESCE(items.disp_name, excluded.name), sort_name=COALESCE(items.disp_sort, excluded.sort_name),
  file_name=excluded.name, year=excluded.year,
  season=excluded.season, episode=excluded.episode, path=excluded.path, container=excluded.container,
  size=excluded.size, bitrate=excluded.bitrate, runtime_ticks=excluded.runtime_ticks, streams=excluded.streams,
  image_path=excluded.image_path, backdrop_path=excluded.backdrop_path, mtime=excluded.mtime, seen=excluded.seen
`);

const existing = db.prepare('SELECT mtime, size, added, streams, runtime_ticks, bitrate, container, chapters FROM items WHERE id = ?');

async function fileFacts(file) {
  const st = fs.statSync(file);
  const id = md5('file:' + file);
  const old = existing.get(id);
  const mtime = Math.floor(st.mtimeMs);
  if (old && old.mtime === mtime && old.size === st.size && old.streams && old.chapters != null) {
    return { id, st, mtime, added: old.added, streams: old.streams, chapters: old.chapters, runtime: old.runtime_ticks, bitrate: old.bitrate, container: old.container, isNew: false };
  }
  const info = await probe(file);
  const streams = info ? JSON.stringify(mapStreams(info)) : null;
  const chapters = info ? JSON.stringify(mapChapters(info)) : null;
  const dur = info?.format?.duration ? Math.round(Number(info.format.duration) * TICKS) : null;
  const bitrate = info?.format?.bit_rate ? Number(info.format.bit_rate) : null;
  const container = path.extname(file).slice(1).toLowerCase();
  return { id, st, mtime, added: old?.added || Date.now(), streams, chapters, runtime: dur, bitrate, container, isNew: !old, info };
}

// Leest de bestanden een paar tegelijk vooruit (ffprobe wacht vooral op de schijf), maar levert ze in volgorde af
const PROBE_PARALLEL = 4;
async function* factsAhead(files) {
  const queue = [];
  let next = 0;
  const fill = () => {
    while (queue.length < PROBE_PARALLEL && next < files.length) {
      const file = files[next++];
      const p = fileFacts(file).then((f) => [file, f]);
      p.catch(() => {}); // de fout komt bij het afleveren alsnog naar boven
      queue.push(p);
    }
  };
  fill();
  while (queue.length) {
    const item = await queue.shift();
    fill();
    yield item;
  }
}

// Cover die in het videobestand zelf zit (vaak bij MP4): één keer uitpakken naar de cache
const coverDir = path.join(cfg.dataDir, 'cache', 'embedded');
function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 60_000, maxBuffer: 4 << 20 }, (err, stdout) => resolve(err ? null : stdout));
  });
}
async function embeddedCover(id, file, info) {
  fs.mkdirSync(coverDir, { recursive: true });
  const jpg = path.join(coverDir, `${id}.jpg`);
  const none = path.join(coverDir, `${id}.none`);
  if (fs.existsSync(jpg)) return jpg;
  if (fs.existsSync(none)) return null;
  if (info === null) return null; // uitlezen mislukt: de volgende scan probeert het opnieuw
  // Is het bestand net gelezen, dan staat de omslag al in dat resultaat. Anders (bestand ongewijzigd) vragen we het één keer op.
  let streams = info?.streams;
  if (!streams) {
    const out = await run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=index:stream_disposition=attached_pic', '-of', 'json', file]);
    try { streams = JSON.parse(out || '{}').streams; } catch { /* ffprobe gaf geen leesbare uitvoer: geen ingesloten hoes */ }
  }
  const idx = streams?.find((x) => x.disposition?.attached_pic)?.index ?? null;
  if (idx != null) {
    await run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-map', `0:${idx}`, '-frames:v', '1', '-f', 'image2', jpg]);
    if (fs.existsSync(jpg) && fs.statSync(jpg).size > 500) return jpg;
  }
  fs.writeFileSync(none, '');
  return null;
}

async function scanMovies(lib, root, runId, stats) {
  const files = walk(root);
  scanState.total += files.length;
  for await (const [file, f] of factsAhead(files)) {
    scanState.done++;
    const { title, year } = parseMovieName(file);
    const dir = path.dirname(file);
    const base = path.basename(file, path.extname(file));
    const image = findImage(dir, [base + '-poster', base, 'poster', 'folder', 'cover', 'movie']) || (await embeddedCover(f.id, file, f.info));
    const backdrop = findImage(dir, [base + '-fanart', 'fanart', 'backdrop', 'background']);
    upsert.run(f.id, 'Movie', lib.id, lib.id, null, null, title, sortName(title), year, null, null, file, f.container, f.st.size, f.bitrate, f.runtime, f.streams, image, backdrop, f.added, f.mtime, runId);
    setChapters.run(f.chapters, f.id);
    f.isNew ? stats.added++ : null;
  }
}

async function scanTv(lib, root, runId, stats) {
  // losse bestanden direct in de map worden overgeslagen
  const files = walk(root).filter((file) => path.relative(root, file).split(path.sep).length >= 2);
  scanState.total += files.length;
  const seriesSeen = new Map();
  for await (const [file, f] of factsAhead(files)) {
    scanState.done++;
    const rel = path.relative(root, file).split(path.sep);
    const seriesDir = path.join(root, rel[0]);
    const { title: seriesTitle, year: seriesYear } = parseSeriesFolder(rel[0]);
    const seriesId = md5('series:' + lib.id + ':' + rel[0]);

    let seasonDirNum = null;
    for (const part of rel.slice(1, -1)) {
      const n = seasonFromDirName(part);
      if (n != null) seasonDirNum = n;
    }
    const ep = parseEpisode(file, seasonDirNum);
    const seasonNum = ep.season;
    const seasonId = md5('season:' + seriesId + ':' + seasonNum);

    if (!seriesSeen.has(seriesId)) {
      const poster = findImage(seriesDir, ['poster', 'folder', 'cover', 'show']);
      const backdrop = findImage(seriesDir, ['fanart', 'backdrop', 'background']);
      seriesSeen.set(seriesId, { dir: seriesDir, seasons: new Set() });
      upsert.run(seriesId, 'Series', lib.id, lib.id, null, null, seriesTitle, sortName(seriesTitle), seriesYear, null, null, seriesDir, null, null, null, null, null, poster, backdrop, Date.now(), 0, runId);
    }
    const s = seriesSeen.get(seriesId);
    if (!s.seasons.has(seasonNum)) {
      s.seasons.add(seasonNum);
      const name = seasonNum === 0 ? 'Specials' : `Seizoen ${seasonNum}`;
      const seasonDir = path.dirname(file);
      const poster =
        findImage(seasonDir, [`season${String(seasonNum).padStart(2, '0')}-poster`, 'poster', 'folder']) ||
        findImage(seriesDir, [`season${String(seasonNum).padStart(2, '0')}-poster`]);
      upsert.run(seasonId, 'Season', seriesId, lib.id, seriesId, null, name, String(seasonNum).padStart(3, '0'), null, seasonNum, null, seasonDir, null, null, null, null, null, poster, null, Date.now(), 0, runId);
    }

    const dir = path.dirname(file);
    const base = path.basename(file, path.extname(file));
    const thumb = findImage(dir, [base + '-thumb', base]);
    upsert.run(f.id, 'Episode', seasonId, lib.id, seriesId, seasonId, ep.title, sortName(ep.title), null, seasonNum, ep.episode, file, f.container, f.st.size, f.bitrate, f.runtime, f.streams, thumb, null, f.added, f.mtime, runId);
    setChapters.run(f.chapters, f.id);
    f.isNew ? stats.added++ : null;
  }
}

let timer = null;
export function startScheduler() {
  setScanInterval(cfg.scanMinutes);
  scanAll().catch((e) => console.error('[scan] fout', e));
}

export function setScanInterval(minutes) {
  cfg.scanMinutes = minutes;
  if (timer) clearInterval(timer);
  timer = null;
  if (minutes > 0) {
    timer = setInterval(() => scanAll().catch((e) => console.error('[scan] fout', e)), minutes * 60_000);
    timer.unref();
  }
}
