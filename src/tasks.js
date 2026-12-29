// Geplande taken. Elke taak loopt op één moment: met een vast interval, elke dag op een tijdstip, na elke scan, of niet.
import { getSetting, setSetting, delSetting } from './db.js';

const defs = new Map();
const last = new Map(); // wanneer een interval-taak voor het laatst is gestart
const firedDay = new Map(); // op welke dag een dagelijkse taak voor het laatst is gestart

export const TYPES = ['off', 'interval', 'daily', 'afterScan'];
const DEFAULTS = {
  scan: { type: 'interval', minutes: 30 },
  meta: { type: 'afterScan' },
  intro: { type: 'daily', time: '03:00' },
  credits: { type: 'daily', time: '03:30' },
};

// afterScan: of de taak na een scan mag lopen. Alleen de scan zelf niet.
export function defineTask({ id, order, afterScan = true, run }) {
  defs.set(id, { id, order, afterScan, run });
}

export const taskIds = () => [...defs.keys()];
export const allowedTypes = (id) => TYPES.filter((t) => t !== 'afterScan' || defs.get(id)?.afterScan);

// Controleert een gekozen moment. Geeft { schedule } of { error }.
export function checkSchedule(id, body) {
  if (!defs.has(id)) return { error: 'Onbekende taak' };
  const type = body?.type;
  if (!allowedTypes(id).includes(type)) return { error: 'Kies uit, elke … minuten, dagelijks of na elke scan' };
  if (type === 'interval') {
    const minutes = Number(body.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) return { error: 'Het interval is een aantal minuten tussen 1 en 10080' };
    return { schedule: { type, minutes } };
  }
  if (type === 'daily') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time))) return { error: 'Geef een tijdstip als uren:minuten, bijvoorbeeld 03:00' };
    return { schedule: { type, time: body.time } };
  }
  return { schedule: { type } };
}

export function getSchedule(id) {
  try {
    const stored = JSON.parse(getSetting(`task.${id}`, 'null'));
    if (stored) {
      const { schedule } = checkSchedule(id, stored);
      if (schedule) return schedule;
    }
  } catch { /* een kapotte waarde valt terug op de standaard */ }
  return DEFAULTS[id] || { type: 'off' };
}

export const setSchedule = (id, schedule) => setSetting(`task.${id}`, JSON.stringify(schedule));

// Oudere versies hadden een scaninterval en een schakelaar voor intro's. Die gaan op in het moment per taak.
export function migrateSchedules() {
  const minutes = getSetting('scanMinutes', null);
  if (minutes !== null) {
    const m = Number(minutes);
    setSchedule('scan', m > 0 ? { type: 'interval', minutes: m } : { type: 'off' });
    delSetting('scanMinutes');
  }
  const intro = getSetting('introAuto', null);
  if (intro !== null) {
    if (intro === '0') setSchedule('intro', { type: 'off' });
    delSetting('introAuto');
  }
}

// Eén taak tegelijk, zodat ze de schijf en de processor niet samen belasten
// Een taak die al wacht of loopt, komt er niet nog eens bij (anders stapelt een scan elke 30 minuten zich op achter een lange taak)
let queue = Promise.resolve();
const waiting = new Set();
const enqueue = (def) => {
  if (waiting.has(def.id)) return;
  waiting.add(def.id);
  queue = queue.then(async () => {
    try { await def.run(); } catch (e) { console.error(`[taak] ${def.id}`, e); } finally { waiting.delete(def.id); }
  });
};
const byOrder = () => [...defs.values()].sort((a, b) => a.order - b.order);

// Na een scan: de taken die daarop wachten, in vaste volgorde (laag nummer eerst)
export function runAfterScan() {
  for (const def of byOrder()) if (getSchedule(def.id).type === 'afterScan') enqueue(def);
}

const WINDOW_MIN = 5; // een dagelijkse taak mag tot vijf minuten te laat starten, bijvoorbeeld door een drukke server

function tick() {
  const now = new Date();
  const today = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const minuteOfDay = now.getHours() * 60 + now.getMinutes();
  for (const def of byOrder()) {
    const s = getSchedule(def.id);
    if (s.type === 'interval' && Date.now() - (last.get(def.id) ?? 0) >= s.minutes * 60_000) {
      last.set(def.id, Date.now());
      enqueue(def);
    } else if (s.type === 'daily' && firedDay.get(def.id) !== today) {
      const [hh, mm] = s.time.split(':').map(Number);
      const late = minuteOfDay - (hh * 60 + mm);
      if (late >= 0 && late < WINDOW_MIN) {
        firedDay.set(def.id, today);
        enqueue(def);
      }
    }
  }
}

export function startTasks() {
  for (const id of defs.keys()) last.set(id, Date.now());
  const timer = setInterval(tick, 30_000);
  timer.unref();
}
