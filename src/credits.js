// Aftiteling zoeken, zoals de Jellyfin-plug-ins: een hoofdstuk met de naam van een aftiteling gaat voor,
// anders zoeken we vanaf het eind naar het stuk waarin het beeld (bijna) zwart is.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { db } from './db.js';
import { TICKS } from './config.js';
import { defineTask } from './tasks.js';
import { chapters, countSegments, doneIds, dropOrphans, markDone, saveSegment } from './segments.js';

export const creditsState = { running: false, done: 0, total: 0, found: 0, finishedAt: null, startedAt: null };

const KIND = 'Outro'; // zo heet de aftiteling in de Jellyfin-API
const NAME = /\b(credits?|end credits|outro|ending|closing|aftiteling|eindtitels?|nagenerique|g[ée]n[ée]rique de fin|abspann)\b/i;
const WINDOW_MAX_S = 900; // we kijken naar maximaal het laatste kwartier
const WINDOW_SHARE = 0.4; // en nooit naar meer dan 40% van het bestand
const MIN_S = 15; // een aftiteling duurt minstens zo lang
const COVERAGE = 0.85; // van begin tot eind moet het beeld zo vaak zwart zijn

// Het begin van de aftiteling uit de zwarte stukken [[begin, eind], ...] in seconden: het eerste zwarte stuk
// vanaf waar het beeld tot het eind (bijna) steeds zwart is. Geen zwart eind, dan geen aftiteling.
export function creditsStart(blacks, duration, { from = 0 } = {}) {
  const list = blacks.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  for (const [s] of list) {
    if (s < from || duration - s < MIN_S) continue;
    const covered = list.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, duration) - Math.max(a, s)), 0);
    if (covered / (duration - s) >= COVERAGE) return s;
  }
  return null;
}

// Zwarte stukken vanaf `from`, uit blackdetect. Alleen sleutelbeelden worden bekeken, dat is snel en nauwkeurig genoeg.
// Geeft null als het bestand niet te lezen was.
function blackIntervals(file, from) {
  return new Promise((resolve) => {
    const args = ['-v', 'info', '-nostats', '-skip_frame', 'nokey', '-ss', String(from), '-i', file, '-an', '-sn', '-dn',
      '-vf', 'scale=64:36,blackdetect=d=1:pic_th=0.9:pix_th=0.1', '-f', 'null', '-'];
    execFile('ffmpeg', args, { timeout: 300_000, maxBuffer: 16 << 20 }, (err, _out, log) => {
      if (err) return resolve(null);
      const found = [...String(log).matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)];
      resolve(found.map((m) => [from + Number(m[1]), from + Number(m[2])]));
    });
  });
}

// Een hoofdstuk met de naam van een aftiteling in de tweede helft van het bestand
async function fromChapters(file, duration) {
  for (const c of await chapters(file)) {
    if (NAME.test(c.title) && c.start >= duration * 0.5 && Math.min(c.end, duration) - c.start >= MIN_S) return { start: c.start, end: Math.min(c.end, duration), source: 'hoofdstuk' };
  }
  return null;
}

// null als het bestand niet te lezen was (dan proberen we het later opnieuw), anders de aftiteling of false
export async function findCredits(file, duration) {
  const chap = await fromChapters(file, duration);
  if (chap) return chap;
  const from = Math.max(0, duration - Math.min(duration * WINDOW_SHARE, WINDOW_MAX_S));
  const blacks = await blackIntervals(file, from);
  if (!blacks) return null;
  const start = creditsStart(blacks, duration, { from });
  return start == null ? false : { start, end: duration, source: 'zwart beeld' };
}

let busy = false;
export async function detectCredits({ all = false } = {}) {
  if (busy) return;
  busy = true;
  Object.assign(creditsState, { running: true, done: 0, total: 0, found: 0, startedAt: Date.now() });
  try {
    const done = all ? new Set() : doneIds(KIND);
    const items = db.prepare("SELECT id, path, runtime_ticks FROM items WHERE type IN ('Movie', 'Episode') AND path IS NOT NULL AND runtime_ticks > 0").all()
      .filter((i) => !done.has(i.id));
    creditsState.total = items.length;
    for (const i of items) {
      creditsState.done++;
      if (!fs.existsSync(i.path)) continue; // schijf even weg: later opnieuw
      const found = await findCredits(i.path, i.runtime_ticks / TICKS);
      if (found === null) continue;
      if (found) { saveSegment(i.id, KIND, found.start, found.end, found.source); creditsState.found++; }
      markDone(i.id, KIND);
    }
    dropOrphans();
  } catch (e) {
    console.error('[aftiteling]', e);
  } finally {
    busy = false;
    creditsState.running = false;
    creditsState.finishedAt = Date.now();
    console.log(`[aftiteling] klaar: ${creditsState.found} aftitelingen gevonden in ${creditsState.done} bestanden`);
  }
}

export const creditsCounts = () => ({
  withCredits: countSegments(KIND),
  items: db.prepare("SELECT COUNT(*) AS n FROM items WHERE type IN ('Movie', 'Episode')").get().n,
});

defineTask({ id: 'credits', order: 3, run: () => detectCredits().catch((e) => console.error('[aftiteling]', e)) });
