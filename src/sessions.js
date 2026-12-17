// Gedeeld beheer van ffmpeg-sessies (browserspeler en apps): maximaal aantal, opruimen en wachten op een bestand
import fs from 'node:fs';

const MAX_SESSIONS = 4;
const IDLE_MS = 10 * 60_000;
const live = new Set(); // elk met { seen, stop() }

// SIGCONT eerst, want een gepauzeerd proces (SIGSTOP) ontvangt SIGKILL pas als het weer loopt
export function killProc(ff) {
  if (!ff || ff.exitCode !== null || ff.signalCode !== null) return;
  ff.kill('SIGCONT');
  ff.kill('SIGKILL');
}

const alive = (ff) => !!ff && ff.exitCode === null && ff.signalCode === null;

// Nummers van de stukken (seg00012.m4s) die nu in de map van de sessie staan; leeg als de map al weg is
export function segmentNumbers(dir) {
  try {
    return fs.readdirSync(dir).flatMap((f) => {
      const m = f.match(/^seg(\d+)\.m4s$/);
      return m ? [Number(m[1])] : [];
    });
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

// Tempo van een HLS-sessie, gemeten aan het laatst gevraagde stuk (ss.want):
// ffmpeg pauzeert als hij ver vooruit is, gaat verder als de speler bijna bij is, en oude stukken worden opgeruimd.
// Zo blijft het schijfgebruik beperkt en werkt ffmpeg niet door als de speler stopt of pauzeert.
const AHEAD = 25;
const RESUME = 15;
export function pace(ss) {
  if (ss.want === undefined || !ss.dir) return;
  const nums = segmentNumbers(ss.dir);
  const head = Math.max(-1, ...nums);
  if (ss.paused && head - ss.want < RESUME) {
    ss.ff?.kill('SIGCONT');
    ss.paused = false;
    ss.runStart = Date.now(); // de bewaker telt vanaf het hervatten
  } else if (!ss.paused && alive(ss.ff) && head - ss.want > AHEAD) {
    ss.ff.kill('SIGSTOP');
    ss.paused = true;
  }
  const keep = ss.keepBehind ?? 10;
  for (const i of nums) if (i < ss.want - keep) fs.rm(`${ss.dir}/seg${String(i).padStart(5, '0')}.m4s`, { force: true }, () => {});
}
setInterval(() => {
  for (const ss of [...live]) pace(ss);
}, 5_000).unref();

// Maakt plek voor een nieuwe sessie: de langst ongebruikte wordt gestopt
export function track(ss) {
  const old = [...live].sort((a, b) => a.seen - b.seen);
  while (old.length >= MAX_SESSIONS) old.shift().stop();
  live.add(ss);
}
export const untrack = (ss) => live.delete(ss);
export const liveSessions = () => [...live];
export const stopAll = () => { for (const ss of [...live]) ss.stop(); };

// Bewaker: ffmpeg loopt wel maar schrijft al een minuut niets meer (bijvoorbeeld een GPU die hangt). Zo'n sessie krijgt `unstick()`.
// Een gepauzeerde ffmpeg (SIGSTOP, `ss.paused`) en een sessie in de opstartfase tellen niet mee.
export const STALL_MS = 60_000;
export function stalled(ss, now = Date.now()) {
  if (!ss.ff || !ss.dir || !ss.runStart || ss.paused) return false;
  if (!alive(ss.ff)) return false;
  if (now - ss.runStart < STALL_MS) return false;
  try {
    return now - Math.max(fs.statSync(ss.dir).mtimeMs, ss.runStart) > STALL_MS;
  } catch {
    return false; // de map is al weg: de sessie wordt al opgeruimd
  }
}
setInterval(() => {
  for (const ss of [...live]) if (ss.unstick && stalled(ss)) ss.unstick();
}, 15_000).unref();

setInterval(() => {
  for (const ss of [...live]) if (!ss.noIdle && Date.now() - ss.seen > IDLE_MS) ss.stop();
}, 30_000).unref();

// Wacht tot `ready()` waar is: bij elke wijziging in de map, of als ffmpeg meldt dat het misging (ss.failed + ss.wake()).
// De tussenpoos van een seconde is alleen een vangnet voor gemiste meldingen van het bestandssysteem.
export function waitUntil(dir, ready, ss, max = 45_000) {
  return new Promise((resolve) => {
    let done = false;
    let busy = false;
    let watcher;
    try {
      watcher = fs.watch(dir, () => check());
    } catch {
      return resolve(false); // de map is al weg: de sessie is gestopt
    }
    watcher.on('error', () => finish(false));
    const timer = setInterval(() => check(), 1000);
    const limit = setTimeout(() => finish(false), max);
    const finish = (ok) => {
      if (done) return;
      done = true;
      watcher.close();
      clearInterval(timer);
      clearTimeout(limit);
      ss.wake = null;
      resolve(ok);
    };
    async function check() {
      if (done || busy) return;
      busy = true;
      try {
        if (await ready()) finish(true);
        else if (ss.failed) finish(false);
      } finally { busy = false; }
    }
    ss.wake = check;
    check();
  });
}
