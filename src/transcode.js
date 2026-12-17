// Omzetten voor apps die een bestand niet zelf kunnen afspelen (Jellyfin-standaard HLS).
// De app meldt in PlaybackInfo wat hij aankan (DeviceProfile). Past het bestand daar niet in, dan krijgt hij een
// TranscodingUrl: /Videos/{id}/master.m3u8. De lijst beslaat de hele film; stukken van 6 seconden worden met
// ffmpeg gemaakt op het moment dat de app ze vraagt, ook bij spoelen. Direct afspelen blijft de standaard.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { itemById } from './db.js';
import { num } from './http.js';
import { TICKS } from './config.js';
import { buildArgs, gpu } from './play.js';
import { mediaSource } from './dto.js';
import { isTextSub } from './subs.js';
import { defaultStreams } from './playprefs.js';
import { killProc, pace, segmentNumbers, track, untrack, waitUntil } from './sessions.js';

const SEG = 6;
const ROOT = path.join(os.tmpdir(), 'cue-vod');
fs.rmSync(ROOT, { recursive: true, force: true });
fs.mkdirSync(ROOT, { recursive: true });

// ---------- Past het bestand bij de app? ----------

const CONTAINER = { mkv: ['mkv', 'matroska', 'webm'], mp4: ['mp4', 'm4v', 'mov'], m4v: ['mp4', 'm4v', 'mov'], mov: ['mov', 'mp4', 'm4v'], ts: ['ts', 'mpegts'], avi: ['avi'], wmv: ['wmv', 'asf'] };
const CODEC = { h265: 'hevc', hevc: 'hevc', h264: 'h264', avc: 'h264', mpeg2video: 'mpeg2video', mpeg2: 'mpeg2video', eac3: 'eac3', 'e-ac-3': 'eac3', ac3: 'ac3', 'ac-3': 'ac3', aac: 'aac' };
const norm = (c) => CODEC[String(c || '').toLowerCase()] || String(c || '').toLowerCase();
const csv = (v) => String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

function directPlayFits(row, profile) {
  const list = (profile.DirectPlayProfiles || []).filter((p) => !p.Type || p.Type === 'Video');
  if (!list.length) return true; // de app zegt er niets over: gewoon direct afspelen
  const streams = row.streams ? JSON.parse(row.streams) : [];
  const v = streams.find((s) => s.Type === 'Video');
  const a = streams.find((s) => s.Index === defaultStreams(streams).audio);
  const containers = CONTAINER[row.container] || [row.container];
  return list.some((p) => {
    const cont = csv(p.Container);
    if (cont.length && !cont.some((c) => containers.includes(c))) return false;
    const vc = csv(p.VideoCodec).map(norm);
    if (vc.length && v && !vc.includes(norm(v.Codec))) return false;
    const ac = csv(p.AudioCodec).map(norm);
    if (ac.length && a && !ac.includes(norm(a.Codec))) return false;
    return true;
  }) && codecProfilesFit(profile, 'Video', v, v?.Codec) && codecProfilesFit(profile, 'VideoAudio', a, a?.Codec);
}

// CodecProfiles uit het DeviceProfile: voorwaarden op de videostream (bitdiepte, bereik zoals HDR, afmeting, profiel, niveau)
const PROPERTY = { VideoBitDepth: 'BitDepth', Width: 'Width', Height: 'Height', VideoLevel: 'Level', VideoProfile: 'Profile', VideoRangeType: 'VideoRangeType', AudioChannels: 'Channels' };

function conditionHolds(cond, stream) {
  const key = PROPERTY[cond.Property];
  if (!key || !stream) return true; // een voorwaarde die we niet kennen of niet kunnen toetsen, laten we niet blokkeren
  const value = stream[key];
  if (value === undefined || value === null || value === '') return cond.IsRequired === false;
  const wanted = String(cond.Value ?? '');
  const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : NaN);
  switch (cond.Condition) {
    case 'Equals': return String(value).toLowerCase() === wanted.toLowerCase();
    case 'NotEquals': return String(value).toLowerCase() !== wanted.toLowerCase();
    case 'EqualsAny': return wanted.toLowerCase().split('|').includes(String(value).toLowerCase());
    case 'LessThanEqual': return num(value) <= num(wanted);
    case 'GreaterThanEqual': return num(value) >= num(wanted);
    default: return true;
  }
}

function codecProfilesFit(profile, type, stream, codecKey) {
  return (profile.CodecProfiles || [])
    .filter((p) => p.Type === type && (!p.Codec || csv(p.Codec).map(norm).includes(norm(codecKey))))
    .every((p) => (p.Conditions || []).every((cond) => conditionHolds(cond, stream)));
}

// Beeldondertitels in het bestand kan een app zelf tonen als zijn apparaatprofiel ze met Method Embed noemt
const BITMAP_FORMAT = { hdmv_pgs_subtitle: 'pgssub', pgssub: 'pgssub', pgs: 'pgssub', dvd_subtitle: 'dvdsub', dvdsub: 'dvdsub', vobsub: 'dvdsub', dvb_subtitle: 'dvbsub', dvbsub: 'dvbsub' };
function clientShowsBitmap(profile, stream) {
  const format = BITMAP_FORMAT[String(stream.Codec || '').toLowerCase()];
  return !!format && (profile?.SubtitleProfiles || []).some((p) => p.Method === 'Embed' && BITMAP_FORMAT[String(p.Format || '').toLowerCase()] === format);
}

// Moet dit bestand omgezet worden voor deze app?
export function needsTranscode(row, req) {
  if (req.EnableTranscoding === false) return false;
  if (req.EnableDirectPlay === false && req.EnableDirectStream === false) return true;
  const max = Number(req.MaxStreamingBitrate || 0);
  if (max && row.bitrate && row.bitrate > max) return true;
  return !!req.DeviceProfile && !directPlayFits(row, req.DeviceProfile);
}

// MediaSource voor PlaybackInfo: direct afspelen, of met een TranscodingUrl
export function playbackSource(row, c) {
  const req = { ...c.q, ...(c.body || {}) };
  // Query-parameters zijn kleine letters en tekst
  const flag = (k) => (c.body?.[k] !== undefined ? c.body[k] : c.q[k.toLowerCase()] === undefined ? undefined : c.q[k.toLowerCase()] === 'true');
  const ask = {
    DeviceProfile: c.body?.DeviceProfile,
    MaxStreamingBitrate: num(c.body?.MaxStreamingBitrate ?? c.q.maxstreamingbitrate),
    EnableDirectPlay: flag('EnableDirectPlay'),
    EnableDirectStream: flag('EnableDirectStream'),
    EnableTranscoding: flag('EnableTranscoding'),
  };
  const playSession = crypto.randomBytes(8).toString('hex');
  const src = mediaSource(row);
  const subIdx = req.SubtitleStreamIndex ?? req.subtitlestreamindex;
  // Een gekozen beeldondertitel moet in de video worden gebrand, tenzij de app hem zelf kan tonen (SubtitleProfiles) en het bestand direct kan worden afgespeeld
  const bitmap = src.MediaStreams.find((s) => s.Type === 'Subtitle' && !s.IsExternal && !isTextSub(s) && String(s.Index) === String(subIdx));
  const shownByApp = !!bitmap && clientShowsBitmap(ask.DeviceProfile, bitmap);
  const burnSub = !!bitmap && !(shownByApp && !needsTranscode(row, ask));
  const mode = burnSub ? 'ondertitel ingebrand' : needsTranscode(row, ask) ? 'omgezet' : shownByApp ? 'direct, ondertitel door de app' : 'direct';
  const chosen = src.MediaStreams.find((x) => x.Type === 'Subtitle' && String(x.Index) === String(subIdx));
  const reported = (ask.DeviceProfile?.SubtitleProfiles || []).map((p) => `${p.Format}:${p.Method}`).join(' ') || 'geen';
  console.log(`[play] ${row.name || row.id}: ${mode}, apparaat ${c.info.device || c.info.client || '?'}, ondertitel ${chosen ? `${chosen.Codec}${bitmap ? ' (beeld)' : ''}` : 'geen'}${bitmap ? `, gemeld: ${reported}` : ''}`);
  if (!burnSub && !needsTranscode(row, ask)) {
    if (!shownByApp) return { src, playSession };
    return { src: { ...src, MediaStreams: src.MediaStreams.map((s) => (s === bitmap ? { ...s, DeliveryMethod: 'Embed' } : s)) }, playSession };
  }
  const audioIdx = req.AudioStreamIndex ?? req.audiostreamindex;
  const params = new URLSearchParams({
    MediaSourceId: row.id, DeviceId: c.info.deviceid || '', PlaySessionId: playSession, api_key: c.info.token,
    VideoCodec: 'h264', AudioCodec: 'aac', SegmentContainer: 'mp4', TranscodingMaxAudioChannels: '2',
  });
  if (audioIdx !== undefined && audioIdx !== null && audioIdx !== '') params.set('AudioStreamIndex', String(audioIdx));
  if (subIdx !== undefined && subIdx !== null && subIdx !== '' && Number(subIdx) >= 0) params.set('SubtitleStreamIndex', String(subIdx));
  if (ask.MaxStreamingBitrate) params.set('MaxStreamingBitrate', String(ask.MaxStreamingBitrate));
  // Tekstondertitels gaan los mee als bestand
  const MediaStreams = src.MediaStreams.map((s) =>
    s.Type === 'Subtitle' && !s.IsExternal && isTextSub(s)
      ? { ...s, IsTextSubtitleStream: true, SupportsExternalStream: true, DeliveryMethod: 'External', DeliveryUrl: `/Videos/${row.id}/${row.id}/Subtitles/${s.Index}/0/Stream.vtt` }
      : s.Type === 'Subtitle' && String(s.Index) === String(subIdx) && !isTextSub(s) ? { ...s, DeliveryMethod: 'Encode' } : s,
  );
  return {
    playSession,
    src: {
      ...src, MediaStreams, SupportsDirectPlay: false, SupportsDirectStream: false, SupportsTranscoding: true,
      TranscodingUrl: `/Videos/${row.id}/master.m3u8?${params}`, TranscodingSubProtocol: 'hls', TranscodingContainer: 'mp4',
    },
  };
}

// ---------- Sessies ----------

const sessions = new Map();
const segName = (n) => `seg${String(n).padStart(5, '0')}.m4s`;

const head = (ss) => Math.max(-1, ...segmentNumbers(ss.dir));

function stop(ss) {
  if (!ss) return;
  killProc(ss.ff);
  sessions.delete(ss.key);
  untrack(ss);
  fs.rm(ss.dir, { recursive: true, force: true }, () => {});
}

function start(ss, n) {
  killProc(ss.ff);
  for (const f of fs.readdirSync(ss.dir)) if (/^seg\d+\.m4s/.test(f)) fs.rmSync(path.join(ss.dir, f), { force: true });
  // Eén encoder per sessie: de app kreeg de init-file van de eerste start, en stukken van een andere encoder passen daar niet bij.
  // Alleen als de GPU echt faalt, gaat de sessie over op de processor.
  const run = (useGpu) => {
    ss.useGpu = useGpu;
    const args = buildArgs(ss.row, { mode: 'transcode', hls: true, start: n * SEG, audio: ss.audio, vod: { time: SEG, number: n }, maxrate: ss.maxrate, useGpu, burn: ss.burn });
    const ff = spawn('ffmpeg', args, { cwd: ss.dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d; if (err.length > 4000) err = err.slice(-4000); });
    ff.on('close', (code) => {
      if (ss.ff !== ff) return;
      // Lukte omzetten met de GPU niet, dan voortaan de processor (zoals bij afspelen in de browser)
      if (code && ff.signalCode == null && ss.args.usesGpu && head(ss) < n) {
        gpu.failed(err.trim().split('\n').pop());
        return run(false);
      }
      if (code === 0 && ss.args?.usesGpu) gpu.worked();
      if (code && code !== 255 && code !== null && ff.signalCode == null) {
        ss.failed = err.trim().split('\n').pop() || 'onbekende fout';
        console.warn(`[transcode] ffmpeg faalde voor ${ss.row.name}: ${ss.failed}`);
      }
      ss.running = false;
      ss.wake?.();
    });
    ss.ff = ff;
    ss.runStart = Date.now();
    ss.running = true;
    ss.paused = false;
    ss.first = n;
    ss.failed = null;
    ss.args = args;
  };
  run(ss.useGpu && gpu.ok);
}

function session(row, q) {
  const key = `${row.id}:${q.playsessionid || q.deviceid || 'x'}:${q.audiostreamindex ?? ''}:${q.subtitlestreamindex ?? ''}`;
  let ss = sessions.get(key);
  if (!ss) {
    const streams = row.streams ? JSON.parse(row.streams) : [];
    const auds = streams.filter((s) => s.Type === 'Audio');
    const ordinal = q.audiostreamindex !== undefined ? auds.findIndex((s) => String(s.Index) === String(q.audiostreamindex)) : -1;
    // Gekozen beeldondertitel: het nummer onder de ondertitels in het bestand, zoals ffmpeg ze telt
    const subs = streams.filter((s) => s.Type === 'Subtitle' && !s.IsExternal);
    const burn = q.subtitlestreamindex !== undefined ? subs.findIndex((s) => String(s.Index) === String(q.subtitlestreamindex) && !isTextSub(s)) : -1;
    const dir = path.join(ROOT, crypto.randomBytes(8).toString('hex'));
    fs.mkdirSync(dir, { recursive: true });
    ss = { key, row, dir, burn, useGpu: gpu.ok, playSession: q.playsessionid || '', device: q.deviceid || '', audio: Math.max(0, ordinal), maxrate: Number(q.maxstreamingbitrate || 0) > 1_000_000 ? Math.round(Number(q.maxstreamingbitrate) * 0.9) : 0, ff: null, running: false, paused: false, seen: Date.now(), first: 0 };
    ss.stop = () => stop(ss);
    // ffmpeg stond stil: stoppen; de volgende vraag naar een stuk start hem vanzelf opnieuw (na 3 keer op de GPU gaat het op de processor)
    ss.unstick = () => {
      console.warn(`[transcode] ffmpeg stond stil voor ${row.name}, hij wordt opnieuw gestart`);
      if (ss.args?.usesGpu) gpu.failed('ffmpeg stond stil');
      killProc(ss.ff);
    };
    track(ss);
    sessions.set(key, ss);
  }
  ss.seen = Date.now();
  return ss;
}

// Zorgt dat stuk n klaarstaat: wacht erop, of start ffmpeg opnieuw vanaf dat punt (spoelen).
// De init-file is bij elke start hetzelfde; we lezen hem één keer en bewaren hem in het geheugen.
async function ensure(ss, n) {
  if (sessions.get(ss.key) !== ss) return null; // de sessie is intussen gestopt (verlopen of verdrongen)
  if (n < 0 && ss.init) return ss.init;
  if (n >= 0) {
    ss.want = n;
    pace(ss);
  }
  const file = path.join(ss.dir, n < 0 ? 'init.mp4' : segName(n));
  // De init-file is pas compleet als het eerste stuk van deze run klaarstaat
  const ready = async () => fs.existsSync(file) && (n >= 0 || fs.existsSync(path.join(ss.dir, segName(ss.first))));
  const target = n < 0 ? 0 : n;
  if (!(await ready())) {
    // Wachten heeft alleen zin als ffmpeg het stuk nog gaat maken: het ligt net voor wat er al is.
    // Een ontbrekend stuk vóór het laatst gemaakte is al opgeruimd (terugspoelen): dan opnieuw starten vanaf dat punt.
    const h = head(ss);
    const ahead = ss.running && target >= ss.first && target > h && target <= Math.max(h, ss.first) + 5;
    if (!ahead) start(ss, target);
    if (!(await waitUntil(ss.dir, ready, ss, 90_000))) return null;
  }
  const buf = await fsp.readFile(file).catch(() => null); // kan intussen zijn opgeruimd
  if (n < 0 && buf) ss.init = buf;
  return buf;
}

// Omzettingen stoppen die bij een afspeelsessie horen (de app meldt dat hij klaar is). Zonder PlaySessionId: per apparaat.
export function stopEncodings({ playSessionId, deviceId } = {}) {
  if (!playSessionId && !deviceId) return;
  for (const ss of [...sessions.values()]) if (playSessionId ? ss.playSession === playSessionId : ss.device === deviceId) stop(ss);
}

// ---------- Routes ----------

function carry(c) {
  const keep = new URLSearchParams();
  for (const [k, v] of new URL(c.req.url, 'http://x').searchParams) if (!/^(starttimeticks|segmentcontainer)$/i.test(k)) keep.set(k, v);
  if (!keep.has('api_key') && c.info.token) keep.set('api_key', c.info.token);
  return keep.toString();
}

export function registerTranscode({ route, send }) {
  const find = (id) => {
    const row = itemById(id);
    return row && row.path ? row : null;
  };
  const playlist = (type) => (c) => {
    const row = find(c.m[1]);
    if (!row) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const qs = carry(c);
    const v = (row.streams ? JSON.parse(row.streams) : []).find((s) => s.Type === 'Video');
    const w = v?.Width ? Math.min(1920, v.Width) : 0;
    const h = v?.Height && v?.Width ? Math.round(((v.Height * w) / v.Width) / 2) * 2 : 0;
    const bw = num(c.q.maxstreamingbitrate) > 1_000_000 ? num(c.q.maxstreamingbitrate) : 8_000_000;
    let body;
    if (type === 'master') {
      body = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=${bw},AVERAGE-BANDWIDTH=${Math.round(bw * 0.7)}${w ? `,RESOLUTION=${w}x${h}` : ''},CODECS="avc1.640028,mp4a.40.2"\nmain.m3u8?${qs}\n`;
    } else {
      const total = (row.runtime_ticks || 0) / TICKS;
      let count = Math.max(1, Math.ceil(total / SEG));
      // Een restje van minder dan een halve seconde hoort bij het vorige stuk
      if (count > 1 && total - (count - 1) * SEG < 0.5) count--;
      const lines = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${SEG}`, '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD', `#EXT-X-MAP:URI="hls1/main/init.mp4?${qs}"`];
      for (let i = 0; i < count; i++) {
        const len = i === count - 1 && total ? Math.max(0.1, total - i * SEG) : SEG;
        lines.push(`#EXTINF:${len.toFixed(6)},`, `hls1/main/${i}.mp4?${qs}`);
      }
      lines.push('#EXT-X-ENDLIST', '');
      body = lines.join('\n');
    }
    c.res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
    c.res.end(body);
  };
  route('GET', /^\/videos\/([0-9a-f-]+)\/master\.m3u8$/, playlist('master'));
  route('GET', /^\/videos\/([0-9a-f-]+)\/main\.m3u8$/, playlist('main'));

  route('GET', /^\/videos\/([0-9a-f-]+)\/hls1\/main\/(init|\d+)\.(?:mp4|m4s)$/, async (c) => {
    const row = find(c.m[1]);
    if (!row) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const n = c.m[2] === 'init' ? -1 : Number(c.m[2]);
    const ss = session(row, c.q);
    const buf = await ensure(ss, n);
    if (!buf) return send(c.res, 500, { Message: 'Omzetten mislukt' });
    c.res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': buf.length, 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
    c.res.end(c.req.method === 'HEAD' ? undefined : buf);
  });
  // Apps melden dat de omzetting klaar is
  route('DELETE', /^\/videos\/activeencodings$/, (c) => {
    stopEncodings({ playSessionId: c.q.playsessionid, deviceId: c.q.deviceid });
    send(c.res, 204, '');
  });
}

