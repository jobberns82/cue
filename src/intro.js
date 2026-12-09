// Intro-detectie: vergelijkt de eerste minuten audio van afleveringen binnen een seizoen
// en zoekt het langste stuk dat (bijna) identiek klinkt. Hoofdstukken met "intro" gaan voor.
import { execFile, spawn } from 'node:child_process';
import { db } from './db.js';
import { afterScan } from './scanner.js';
import { onRename } from './renames.js';
import { getSetting } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS segments (
  item_id TEXT, kind TEXT, start_s REAL, end_s REAL, source TEXT, PRIMARY KEY (item_id, kind)
);
CREATE TABLE IF NOT EXISTS intro_done (item_id TEXT PRIMARY KEY, at INTEGER)`);

// Een hernoemd bestand houdt zijn intro
onRename((from, to) => {
  db.prepare('UPDATE OR IGNORE segments SET item_id = ? WHERE item_id = ?').run(to, from);
  db.prepare('UPDATE OR IGNORE intro_done SET item_id = ? WHERE item_id = ?').run(to, from);
});

export const introState = { running: false, done: 0, total: 0, found: 0, finishedAt: null, startedAt: null };

const RATE = 8000;
const WIN = 1024;
const HOP = 512; // 64 ms per stap
const FPS = RATE / HOP;
const SCAN_SECONDS = 360;
const BANDS = 17;

// FFT (radix 2, in place)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

function pcm(file) {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-v', 'quiet', '-t', String(SCAN_SECONDS), '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    const timer = setTimeout(() => p.kill('SIGKILL'), 120_000);
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('close', () => { clearTimeout(timer); const b = Buffer.concat(chunks); resolve(new Int16Array(b.buffer, b.byteOffset, Math.floor(b.length / 2))); });
    p.on('error', () => { clearTimeout(timer); resolve(new Int16Array(0)); });
  });
}

// Per frame 16 bits: tekenverschil van bandenergie tussen banden en tijd (Haitsma-Kalker)
export function fingerprint(samples) {
  const frames = Math.max(0, Math.floor((samples.length - WIN) / HOP));
  const win = new Float64Array(WIN).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
  const edges = [];
  const lo = 3, hi = WIN / 2 - 1;
  for (let b = 0; b <= BANDS; b++) edges.push(Math.round(lo * Math.pow(hi / lo, b / BANDS)));
  let prev = null;
  const out = new Uint32Array(frames);
  const re = new Float64Array(WIN), im = new Float64Array(WIN);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < WIN; i++) { re[i] = samples[f * HOP + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const e = new Float64Array(BANDS);
    for (let b = 0; b < BANDS; b++) for (let k = edges[b]; k < Math.max(edges[b] + 1, edges[b + 1]); k++) e[b] += re[k] * re[k] + im[k] * im[k];
    if (prev) {
      let bits = 0;
      for (let b = 0; b < BANDS - 1; b++) if (e[b] - e[b + 1] - (prev[b] - prev[b + 1]) > 0) bits |= 1 << b;
      out[f] = bits;
    }
    prev = e;
  }
  return out;
}

const pop = (x) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };

// Langste gemeenschappelijke stuk tussen twee fingerprints, in seconden voor a en b
export function commonRun(a, b, { minS = 15, maxS = 140, maxDist = 6.3 } = {}) {
  const minF = Math.round(minS * FPS);
  let best = null;
  const maxShift = Math.min(Math.round(150 * FPS), Math.max(a.length, b.length));
  for (let shift = -maxShift; shift <= maxShift; shift++) {
    const s0 = Math.max(0, -shift), s1 = Math.min(a.length, b.length - shift);
    if (s1 - s0 < minF) continue;
    // gemiddelde afstand over ~1,5 s; een frame telt mee zolang dat gemiddelde laag blijft
    const W = 24, half = W >> 1;
    const n = s1 - s0;
    const pre = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + pop((a[s0 + i] ^ b[s0 + i + shift]) >>> 0);
    let runStart = -1;
    for (let i = 0; i <= n; i++) {
      let ok = false;
      if (i < n) {
        const lo2 = Math.max(0, i - half), hi2 = Math.min(n, i + half);
        ok = (pre[hi2] - pre[lo2]) / (hi2 - lo2) <= maxDist;
      }
      if (ok && runStart < 0) runStart = i;
      if (!ok && runStart >= 0) {
        const len = i - runStart;
        if (len >= minF && len <= maxS * FPS && (!best || len > best.len)) best = { len, a0: s0 + runStart, b0: s0 + runStart + shift };
        runStart = -1;
      }
    }
  }
  if (!best) return null;
  return { a: [best.a0 / FPS, (best.a0 + best.len) / FPS], b: [best.b0 / FPS, (best.b0 + best.len) / FPS] };
}

function chapters(file) {
  return new Promise((resolve) => {
    execFile('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_chapters', file], { timeout: 30_000, maxBuffer: 4 << 20 }, (err, out) => {
      if (err) return resolve([]);
      try { resolve(JSON.parse(out).chapters || []); } catch { resolve([]); }
    });
  });
}

async function fromChapters(file) {
  const ch = await chapters(file);
  for (const c of ch) {
    const t = String(c.tags?.title || '');
    if (/\b(intro|opening|titles?|title sequence|vorspann|generique|openingstune)\b/i.test(t)) {
      const s = Number(c.start_time), e = Number(c.end_time);
      if (e > s && e - s < 240) return [s, e];
    }
  }
  return null;
}

const save = db.prepare("INSERT OR REPLACE INTO segments (item_id, kind, start_s, end_s, source) VALUES (?, 'Intro', ?, ?, ?)");
const mark = db.prepare('INSERT OR REPLACE INTO intro_done (item_id, at) VALUES (?, ?)');

export function introOf(itemId) {
  return db.prepare("SELECT start_s, end_s, source FROM segments WHERE item_id = ? AND kind = 'Intro'").get(itemId) || null;
}

export function pendingSeasons({ all = false } = {}) {
  const eps = db.prepare("SELECT id, season_id, path, series_id FROM items WHERE type = 'Episode' AND season_id IS NOT NULL ORDER BY season, episode").all();
  const done = new Set(all ? [] : db.prepare('SELECT item_id FROM intro_done').all().map((r) => r.item_id));
  const bySeason = new Map();
  for (const e of eps) {
    if (!bySeason.has(e.season_id)) bySeason.set(e.season_id, []);
    bySeason.get(e.season_id).push(e);
  }
  return [...bySeason.values()].filter((list) => list.some((e) => !done.has(e.id)));
}

let busy = false;
export async function detectIntros({ all = false } = {}) {
  if (busy) return;
  busy = true;
  Object.assign(introState, { running: true, done: 0, total: 0, found: 0, startedAt: Date.now() });
  try {
    const seasons = pendingSeasons({ all });
    introState.total = seasons.reduce((n, l) => n + l.length, 0);
    for (const list of seasons) {
      const prints = new Map();
      const chap = new Map();
      for (const e of list) {
        const c = await fromChapters(e.path);
        if (c) chap.set(e.id, c);
        if (!c && list.length > 1) prints.set(e.id, fingerprint(await pcm(e.path)));
      }
      const found = new Map();
      for (const [id, c] of chap) found.set(id, { s: c[0], e: c[1], src: 'hoofdstuk' });
      const ids = [...prints.keys()];
      for (let i = 0; i < ids.length; i++) {
        if (found.has(ids[i])) continue;
        const partners = ids.filter((x) => x !== ids[i]).sort((x, y) => Math.abs(ids.indexOf(x) - i) - Math.abs(ids.indexOf(y) - i)).slice(0, 4);
        for (const pid of partners) {
          const r = commonRun(prints.get(ids[i]), prints.get(pid));
          if (r) {
            found.set(ids[i], { s: r.a[0], e: r.a[1], src: 'audio' });
            if (!found.has(pid)) found.set(pid, { s: r.b[0], e: r.b[1], src: 'audio' });
            break;
          }
        }
        await new Promise((r) => setImmediate(r));
      }
      db.exec('BEGIN');
      for (const e of list) {
        const f = found.get(e.id);
        if (f) { save.run(e.id, Math.max(0, f.s), f.e, f.src); introState.found++; }
        mark.run(e.id, Date.now());
        introState.done++;
      }
      db.exec('COMMIT');
    }
    // opgeruimde afleveringen
    db.exec("DELETE FROM segments WHERE item_id NOT IN (SELECT id FROM items); DELETE FROM intro_done WHERE item_id NOT IN (SELECT id FROM items)");
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* er was geen open transactie */ }
    console.error('[intro]', e);
  } finally {
    busy = false;
    introState.running = false;
    introState.finishedAt = Date.now();
    console.log(`[intro] klaar: ${introState.found} intro's gevonden in ${introState.done} afleveringen`);
  }
}

export function introCounts() {
  return {
    withIntro: db.prepare("SELECT COUNT(*) AS n FROM segments WHERE kind = 'Intro'").get().n,
    episodes: db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'Episode'").get().n,
    checked: db.prepare('SELECT COUNT(*) AS n FROM intro_done').get().n,
  };
}

afterScan(2, () => {
  if (getSetting('introAuto', '1') === '1') return detectIntros().catch((e) => console.error('[intro]', e));
});
