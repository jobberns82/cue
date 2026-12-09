// Voorvertoning bij spoelen (trickplay): kleine beeldjes op de tijdbalk, in de vorm van Jellyfin 10.9+.
// Per film of aflevering komen er vellen van 10 x 10 beeldjes (elke 10 seconden één) in de datamap.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { db, getSetting } from './db.js';
import { cfg } from './config.js';
import { scanHooks } from './scanner.js';

db.exec(`CREATE TABLE IF NOT EXISTS trickplay (
  item_id TEXT PRIMARY KEY, width INTEGER, height INTEGER, tile INTEGER, count INTEGER, interval_ms INTEGER, bandwidth INTEGER, mtime INTEGER
)`);

export const WIDTH = 320;
const TILE = 10;
const INTERVAL = 10;
const dir = (id) => path.join(cfg.dataDir, 'trickplay', id);

export const trickplayState = { running: false, done: 0, total: 0, finishedAt: null };
let busy = false;

// Hoogte van een jpeg uit de SOF-marker
function jpegSize(file) {
  const b = fs.readFileSync(file);
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

function ffmpeg(args, timeoutMs) {
  return new Promise((resolve) => {
    const p = spawn('nice', ['-n', '15', 'ffmpeg', '-v', 'error', ...args], { stdio: ['ignore', 'ignore', 'ignore'] });
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('close', (code) => { clearTimeout(timer); resolve(code === 0); });
    p.on('error', () => { clearTimeout(timer); resolve(false); });
  });
}

async function build(row) {
  const out = dir(row.id);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const vf = `fps=1/${INTERVAL},scale=${WIDTH}:-2:flags=fast_bilinear,tile=${TILE}x${TILE}`;
  const run = (fast) => ffmpeg([...(fast ? ['-skip_frame', 'nokey'] : []), '-i', row.path, '-an', '-sn', '-dn', '-vf', vf, '-q:v', '6', '-start_number', '0', path.join(out, '%d.jpg')], 30 * 60_000);
  // Eerst alleen sleutelbeelden lezen (veel sneller, ook bij 4K); levert dat niets op, dan alle beelden
  let ok = await run(true);
  if (!ok || !fs.readdirSync(out).some((f) => f.endsWith('.jpg'))) ok = await run(false);
  const sheets = fs.readdirSync(out).filter((f) => f.endsWith('.jpg'));
  if (!ok || !sheets.length) { fs.rmSync(out, { recursive: true, force: true }); return false; }
  const size = jpegSize(path.join(out, '0.jpg'));
  if (!size) return false;
  const height = Math.round(size.h / TILE);
  const bytes = sheets.reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
  const seconds = (row.runtime_ticks || 0) / 1e7 || sheets.length * TILE * TILE * INTERVAL;
  const count = Math.min(sheets.length * TILE * TILE, Math.ceil(seconds / INTERVAL));
  db.prepare('INSERT OR REPLACE INTO trickplay (item_id, width, height, tile, count, interval_ms, bandwidth, mtime) VALUES (?,?,?,?,?,?,?,?)')
    .run(row.id, WIDTH, height, TILE, count, INTERVAL * 1000, Math.max(1, Math.round((bytes * 8) / Math.max(1, seconds))), row.mtime || 0);
  return true;
}

function pending() {
  return db.prepare(`SELECT i.id, i.path, i.mtime, i.runtime_ticks FROM items i LEFT JOIN trickplay t ON t.item_id = i.id
    WHERE i.type IN ('Movie','Episode') AND i.path IS NOT NULL AND (t.item_id IS NULL OR t.mtime IS NOT i.mtime) ORDER BY i.added DESC`).all();
}

export async function buildTrickplay() {
  if (busy) return;
  busy = true;
  Object.assign(trickplayState, { running: true, done: 0, total: 0 });
  try {
    const list = pending().filter((r) => fs.existsSync(r.path));
    trickplayState.total = list.length;
    for (const row of list) {
      try { await build(row); } catch (e) { console.error('[trickplay]', e.message); }
      trickplayState.done++;
    }
    // opruimen voor verwijderde titels
    for (const r of db.prepare('SELECT item_id FROM trickplay WHERE item_id NOT IN (SELECT id FROM items)').all()) {
      fs.rmSync(dir(r.item_id), { recursive: true, force: true });
      db.prepare('DELETE FROM trickplay WHERE item_id = ?').run(r.item_id);
    }
  } finally {
    busy = false;
    trickplayState.running = false;
    trickplayState.finishedAt = Date.now();
  }
}

export function trickplayCounts() {
  return {
    ready: db.prepare('SELECT COUNT(*) AS n FROM trickplay').get().n,
    videos: db.prepare("SELECT COUNT(*) AS n FROM items WHERE type IN ('Movie','Episode')").get().n,
  };
}

// In het formaat van BaseItemDto.Trickplay: { [mediaSourceId]: { [breedte]: info } }
export function trickplayOf(itemId) {
  const t = db.prepare('SELECT * FROM trickplay WHERE item_id = ?').get(itemId);
  if (!t) return undefined;
  return { [itemId]: { [t.width]: { Width: t.width, Height: t.height, TileWidth: t.tile, TileHeight: t.tile, ThumbnailCount: t.count, Interval: t.interval_ms, Bandwidth: t.bandwidth } } };
}

export function trickplayPlaylist(itemId) {
  const t = db.prepare('SELECT * FROM trickplay WHERE item_id = ?').get(itemId);
  if (!t) return null;
  const per = t.tile * t.tile;
  const sheets = Math.ceil(t.count / per);
  const dur = (t.interval_ms / 1000) * per;
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${Math.ceil(dur)}`, '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-IMAGES-ONLY', ''];
  for (let i = 0; i < sheets; i++) {
    const left = t.count - i * per;
    const d = Math.min(per, left) * (t.interval_ms / 1000);
    lines.push(`#EXTINF:${d.toFixed(6)},`, `#EXT-X-TILES:RESOLUTION=${t.width}x${t.height},LAYOUT=${t.tile}x${t.tile},DURATION=${(t.interval_ms / 1000).toFixed(3)}`, `${i}.jpg`);
  }
  lines.push('#EXT-X-ENDLIST', '');
  return lines.join('\n');
}

export function trickplaySheet(itemId, index) {
  const file = path.join(dir(itemId), `${index}.jpg`);
  return fs.existsSync(file) ? file : null;
}

scanHooks.push(() => {
  if (getSetting('introAuto', '1') === '1') return buildTrickplay().catch((e) => console.error('[trickplay]', e));
});
