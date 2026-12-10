import fs from 'node:fs';
import path from 'node:path';
import { cfg } from '../config.js';
import { db, setSetting, getSetting } from '../db.js';
import { libraries } from '../scanner.js';
import { refreshMetadata, refreshEpisodes } from '../meta.js';
import { checkSchedule, getSchedule, migrateSchedules, setSchedule, taskIds } from '../tasks.js';
import { send } from '../http.js';
import { A, fail, IMAGE_KINDS } from './common.js';

// Back-up: kijkstatus, favorieten, eigen afbeeldingen en keuzes, zonder de TMDB-sleutel
A('GET', /^\/cue\/api\/backup$/, (c) => {
  const userdata = db.prepare(`SELECT u.name AS user, i.path, d.position, d.played, d.play_count, d.favorite, d.last_played
    FROM userdata d JOIN users u ON u.id = d.user_id JOIN items i ON i.id = d.item_id WHERE i.path IS NOT NULL`).all();
  const images = [];
  for (const r of db.prepare('SELECT path, custom_poster, custom_backdrop, custom_logo FROM items WHERE custom_poster IS NOT NULL OR custom_backdrop IS NOT NULL OR custom_logo IS NOT NULL').all()) {
    for (const kind of ['poster', 'backdrop', 'logo']) {
      const f = r[`custom_${kind}`];
      if (!f || !fs.existsSync(f)) continue;
      images.push({ path: r.path, kind, ext: path.extname(f).slice(1) || 'jpg', data: fs.readFileSync(f).toString('base64') });
    }
  }
  const locks = db.prepare('SELECT path, tmdb_id FROM items WHERE tmdb_lock = 1 AND tmdb_id IS NOT NULL AND path IS NOT NULL').all();
  const settings = { serverName: getSetting('serverName', cfg.serverName), tasks: Object.fromEntries(taskIds().map((id) => [id, getSchedule(id)])) };
  const libs = libraries.map((l) => ({ name: l.name, kind: l.kind, paths: l.paths, meta: l.meta, titleMode: l.titleMode || null }));
  const body = JSON.stringify({ app: 'cue', format: 1, version: cfg.appVersion, created: new Date().toISOString(), settings, libraries: libs, userdata, locks, images });
  c.res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="cue-backup-${new Date().toISOString().slice(0, 10)}.json"` });
  c.res.end(body);
});
// Instellingen uit een back-up. Oudere back-ups hebben een scaninterval en een schakelaar voor intro's in plaats van de taken.
function restoreSettings(st) {
  const name = String(st.serverName || '').trim();
  if (name && name.length <= 40) { cfg.serverName = name; setSetting('serverName', name); }
  for (const [id, wanted] of Object.entries(st.tasks || {})) {
    const { schedule } = checkSchedule(id, wanted);
    if (schedule) setSchedule(id, schedule);
  }
  for (const k of ['scanMinutes', 'introAuto']) if (st[k] !== undefined) setSetting(k, st[k]);
  migrateSchedules();
}

A('POST', /^\/cue\/api\/restore$/, (c) => {
  const b = c.body;
  if (!['cue', 'iplay'].includes(b?.app) || b.format !== 1 || !Array.isArray(b.userdata)) return fail(c, 'Dit is geen CUE-back-up');
  const byPath = new Map(db.prepare('SELECT id, path FROM items WHERE path IS NOT NULL').all().map((r) => [r.path, r.id]));
  const users = new Map(db.prepare('SELECT id, name FROM users').all().map((u) => [u.name.toLowerCase(), u.id]));
  let status = 0, images = 0, locks = 0;
  db.exec('BEGIN');
  try {
    for (const d of b.userdata) {
      const item = byPath.get(d.path), user = users.get(String(d.user).toLowerCase());
      if (!item || !user) continue;
      db.prepare('INSERT OR REPLACE INTO userdata (user_id, item_id, position, played, play_count, favorite, last_played) VALUES (?,?,?,?,?,?,?)')
        .run(user, item, d.position || 0, d.played ? 1 : 0, d.play_count || 0, d.favorite ? 1 : 0, d.last_played || null);
      status++;
    }
    for (const l of b.locks || []) {
      const item = byPath.get(l.path);
      if (!item || !Number.isInteger(l.tmdb_id)) continue;
      db.prepare('UPDATE items SET tmdb_id = ?, tmdb_lock = 1, meta_at = NULL WHERE id = ?').run(l.tmdb_id, item);
      locks++;
    }
    const dir = path.join(cfg.dataDir, 'posters');
    fs.mkdirSync(dir, { recursive: true });
    for (const im of b.images || []) {
      const item = byPath.get(im.path);
      const col = IMAGE_KINDS[im.kind]?.[0];
      if (!item || !col || !/^(jpg|png|webp)$/.test(im.ext)) continue;
      const file = path.join(dir, `${item}-${im.kind}-${Date.now()}.${im.ext}`);
      fs.writeFileSync(file, Buffer.from(im.data, 'base64'));
      const old = db.prepare(`SELECT ${col} AS cur FROM items WHERE id = ?`).get(item)?.cur;
      if (old) fs.rmSync(old, { force: true });
      db.prepare(`UPDATE items SET ${col} = ? WHERE id = ?`).run(file, item);
      images++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    return fail(c, `Herstellen mislukt: ${e.message}`, 500);
  }
  restoreSettings(b.settings || {});
  if (locks) refreshMetadata().then(() => refreshEpisodes()).catch((e) => console.error('[meta]', e));
  send(c.res, 200, { status, images, locks });
});

// Opruimen: dubbele titels en titels die al lang staan maar nooit zijn bekeken (alleen lezen, er wordt niets verwijderd)
A('GET', /^\/cue\/api\/maintenance$/, (c) => {
  const norm = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const rows = db.prepare("SELECT *, COALESCE(size, (SELECT SUM(e.size) FROM items e WHERE e.series_id = items.id)) AS total FROM items WHERE type IN ('Movie','Series')").all();
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.type}:${r.tmdb_id || `${norm(r.file_name || r.name)}:${r.year || ''}`}`;
    (groups.get(key) || groups.set(key, []).get(key)).push(r);
  }
  const item = (r) => ({ id: r.id, name: r.name, year: r.year, type: r.type, path: r.path, size: r.total, added: r.added, height: JSON.parse(r.streams || '[]').find((x) => x.Type === 'Video')?.Height || null });
  const duplicates = [...groups.values()].filter((g) => g.length > 1).map((g) => ({ name: g[0].name, items: g.map(item) })).sort((a, b) => a.name.localeCompare(b.name));
  const cutoff = Date.now() - 60 * 86_400_000;
  const never = db
    .prepare(
      `SELECT *, COALESCE(size, (SELECT SUM(e.size) FROM items e WHERE e.series_id = i.id)) AS total FROM items i
       WHERE i.type IN ('Movie','Series') AND i.added < ?
         AND NOT EXISTS (SELECT 1 FROM userdata u JOIN items e ON e.id = u.item_id WHERE u.played = 1 AND (e.id = i.id OR e.series_id = i.id))
       ORDER BY total DESC LIMIT 200`,
    )
    .all(cutoff)
    .map(item);
  send(c.res, 200, { duplicates, never, neverSize: never.reduce((n, r) => n + (r.size || 0), 0) });
});
