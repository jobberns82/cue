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

// Maakt plek voor een nieuwe sessie: de langst ongebruikte wordt gestopt
export function track(ss) {
  const old = [...live].sort((a, b) => a.seen - b.seen);
  while (old.length >= MAX_SESSIONS) old.shift().stop();
  live.add(ss);
}
export const untrack = (ss) => live.delete(ss);
export const liveSessions = () => [...live];
export const stopAll = () => { for (const ss of [...live]) ss.stop(); };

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
