// Segmenten van een item (intro, aftiteling) en welke items al zijn onderzocht
import { execFile } from 'node:child_process';
import { db } from './db.js';
import { onRename } from './renames.js';

db.exec(`CREATE TABLE IF NOT EXISTS segments (
  item_id TEXT, kind TEXT, start_s REAL, end_s REAL, source TEXT, PRIMARY KEY (item_id, kind)
);
CREATE TABLE IF NOT EXISTS segments_done (item_id TEXT, kind TEXT, at INTEGER, PRIMARY KEY (item_id, kind))`);

// Oudere versies hielden alleen bij welke items op een intro waren onderzocht
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'intro_done'").get()) {
  db.exec("INSERT OR IGNORE INTO segments_done SELECT item_id, 'Intro', at FROM intro_done; DROP TABLE intro_done");
}

// Een hernoemd bestand houdt zijn segmenten
onRename((from, to) => {
  db.prepare('UPDATE OR IGNORE segments SET item_id = ? WHERE item_id = ?').run(to, from);
  db.prepare('UPDATE OR IGNORE segments_done SET item_id = ? WHERE item_id = ?').run(to, from);
});

export const segmentOf = (itemId, kind) =>
  db.prepare('SELECT start_s, end_s, source FROM segments WHERE item_id = ? AND kind = ?').get(itemId, kind) || null;

export const segmentsOf = (itemId) =>
  db.prepare('SELECT kind, start_s, end_s, source FROM segments WHERE item_id = ? ORDER BY start_s').all(itemId);

export const saveSegment = (itemId, kind, start, end, source) =>
  db.prepare('INSERT OR REPLACE INTO segments (item_id, kind, start_s, end_s, source) VALUES (?, ?, ?, ?, ?)').run(itemId, kind, start, end, source);

export const doneIds = (kind) => new Set(db.prepare('SELECT item_id FROM segments_done WHERE kind = ?').all(kind).map((r) => r.item_id));

export const markDone = (itemId, kind) =>
  db.prepare('INSERT OR REPLACE INTO segments_done (item_id, kind, at) VALUES (?, ?, ?)').run(itemId, kind, Date.now());

export const countSegments = (kind) => db.prepare('SELECT COUNT(*) AS n FROM segments WHERE kind = ?').get(kind).n;
export const countDone = (kind) => db.prepare('SELECT COUNT(*) AS n FROM segments_done WHERE kind = ?').get(kind).n;

// Segmenten van verdwenen items opruimen
export const dropOrphans = () =>
  db.exec('DELETE FROM segments WHERE item_id NOT IN (SELECT id FROM items); DELETE FROM segments_done WHERE item_id NOT IN (SELECT id FROM items)');

// Hoofdstukken van een bestand: [{ title, start, end }] in seconden
export function chapters(file) {
  return new Promise((resolve) => {
    execFile('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_chapters', file], { timeout: 30_000, maxBuffer: 4 << 20 }, (err, out) => {
      if (err) return resolve([]);
      try {
        resolve((JSON.parse(out).chapters || []).map((c) => ({ title: String(c.tags?.title || ''), start: Number(c.start_time), end: Number(c.end_time) })));
      } catch { resolve([]); }
    });
  });
}
