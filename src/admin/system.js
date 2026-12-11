import fs from 'node:fs';
import path from 'node:path';
import { cfg, md5, normId, TICKS } from '../config.js';
import { db, getSetting } from '../db.js';
import { libraries, loadLibraries, requestScan, scanState } from '../scanner.js';
import { logLines } from '../log.js';
import { getKey, metaState, refreshMetadata } from '../meta.js';
import { applyMeta, DEFAULT_TITLE_MODE, TITLE_MODES } from '../titles.js';
import { getSchedule } from '../tasks.js';
import { route, send } from '../http.js';
import { A, fail, roots, inRoots, started, VIDEO_EXT } from './common.js';

// ---------- Status ----------

// Het versienummer van CUE zelf, zodat het ook onder het inlogscherm kan staan.
route('GET', /^\/cue\/api\/versie$/, (c) => send(c.res, 200, { appVersion: cfg.appVersion }), { auth: false });

A('GET', /^\/cue\/api\/status$/, (c) => {
  const count = (type) => db.prepare('SELECT COUNT(*) AS n FROM items WHERE type = ?').get(type).n;
  const totals = db.prepare("SELECT COALESCE(SUM(size),0) AS size, COALESCE(SUM(runtime_ticks),0) AS ticks FROM items WHERE type IN ('Movie','Episode')").get();
  const libs = libraries.map((l) => {
    const q = (type) => db.prepare('SELECT COUNT(*) AS n FROM items WHERE library_id = ? AND type = ?').get(l.id, type).n;
    const size = db.prepare("SELECT COALESCE(SUM(size),0) AS s FROM items WHERE library_id = ? AND type IN ('Movie','Episode')").get(l.id).s;
    return { id: l.id, name: l.name, kind: l.kind, meta: l.meta, titleMode: l.titleMode || DEFAULT_TITLE_MODE, paths: l.paths, movies: q('Movie'), series: q('Series'), episodes: q('Episode'), size };
  });
  const devices = db
    .prepare(
      `SELECT t.device, t.client, t.version, t.last_seen, u.name AS user FROM tokens t JOIN users u ON u.id = t.user_id
       WHERE t.device <> '' ORDER BY t.last_seen DESC LIMIT 30`,
    )
    .all();
  send(c.res, 200, {
    serverName: cfg.serverName,
    version: cfg.version,
    appVersion: cfg.appVersion,
    serverId: cfg.serverId,
    uptime: Math.round((Date.now() - started) / 1000),
    counts: { movies: count('Movie'), series: count('Series'), seasons: count('Season'), episodes: count('Episode') },
    totalSize: totals.size,
    totalSeconds: Math.round(totals.ticks / TICKS),
    libraries: libs,
    devices,
    scan: { ...scanState, schedule: getSchedule('scan') },
    setupDone: getSetting('setup') === 'done',
    meta: { ...metaState, hasKey: !!getKey(), withMeta: db.prepare("SELECT COUNT(*) AS n FROM items WHERE tmdb_id IS NOT NULL").get().n, titles: count('Movie') + count('Series') },
  });
});

A('POST', /^\/cue\/api\/scan$/, (c) => {
  requestScan();
  send(c.res, 200, { started: true });
});

A('GET', /^\/cue\/api\/log$/, (c) => {
  const level = c.q.level;
  const lines = level ? logLines.filter((l) => l.level === level) : logLines;
  send(c.res, 200, lines.slice(-300));
});

// ---------- Mapkiezer ----------

A('GET', /^\/cue\/api\/fs$/, (c) => {
  if (!c.q.path) {
    if (roots.length === 1) c.q.path = roots[0];
    else return send(c.res, 200, { path: '', parent: null, dirs: roots.map((r) => ({ name: r, path: r })), videos: 0 });
  }
  const p = path.resolve(c.q.path);
  if (!inRoots(p)) return fail(c, 'Deze map valt buiten het bereik van CUE', 403);
  let entries;
  try {
    entries = fs.readdirSync(p, { withFileTypes: true });
  } catch {
    return fail(c, 'Map kan niet worden gelezen', 404);
  }
  const dirs = [];
  let videos = 0;
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(p, e.name);
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      try {
        isDir = fs.statSync(full).isDirectory();
      } catch {
        // Verwijzing naar een map die er niet meer is: geen map
      }
    }
    if (isDir) dirs.push({ name: e.name, path: full });
    else if (VIDEO_EXT.has(path.extname(e.name).toLowerCase())) videos++;
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true }));
  const parent = path.dirname(p);
  send(c.res, 200, { path: p, parent: p !== parent && inRoots(parent) ? parent : null, dirs, videos });
});

// ---------- Bibliotheken ----------

function validateLibrary(body, existing, selfId) {
  const name = String(body.name ?? existing?.name ?? '').trim();
  const kind = body.kind ?? existing?.kind;
  const paths = body.paths ?? existing?.paths;
  if (!name || name.length > 60) return { error: 'Geef een naam van maximaal 60 tekens' };
  if (!['movies', 'tvshows'].includes(kind)) return { error: 'Soort moet films of series zijn' };
  if (!Array.isArray(paths) || !paths.length) return { error: 'Kies minstens één map' };
  const clean = [];
  for (const raw of paths) {
    const p = path.resolve(String(raw));
    let ok = false;
    try {
      ok = fs.statSync(p).isDirectory();
    } catch {
      // Bestaat niet: ok blijft onwaar en de melding hieronder volgt
    }
    if (!ok) return { error: `Map bestaat niet: ${p}` };
    // Bestaande mappen mogen blijven, ook als ze buiten het bladerbereik vallen (bijvoorbeeld uit LIBRARIES)
    if (!inRoots(p) && !existing?.paths.includes(p)) return { error: `Map valt buiten het bereik van CUE: ${p}` };
    // Een map mag maar in één bibliotheek zitten, anders raken de titels door elkaar
    for (const other of libraries) {
      if (other.id === selfId) continue;
      for (const q of other.paths) {
        if (p === q || p.startsWith(q + '/') || q.startsWith(p + '/')) {
          return { error: `Deze map zit al in bibliotheek "${other.name}": ${q}` };
        }
      }
    }
    if (!clean.includes(p)) clean.push(p);
  }
  const meta = body.meta ?? existing?.meta ?? 'tmdb';
  if (!['tmdb', 'off'].includes(meta)) return { error: 'Kies of informatie bij TMDB wordt opgehaald' };
  const titleMode = body.titleMode ?? existing?.titleMode ?? DEFAULT_TITLE_MODE;
  if (!TITLE_MODES.includes(titleMode)) return { error: 'Kies Nederlands, origineel of bestandsnaam voor de titels' };
  return { name, kind, paths: clean, meta, titleMode };
}

A('POST', /^\/cue\/api\/libraries$/, (c) => {
  const wanted = String(c.body.name || '').trim();
  if (wanted && db.prepare('SELECT 1 FROM libraries WHERE name = ?').get(wanted)) return fail(c, 'Er is al een bibliotheek met deze naam', 409);
  const v = validateLibrary(c.body);
  if (v.error) return fail(c, v.error);
  const id = md5('library:' + v.name);
  db.prepare('INSERT INTO libraries (id,name,kind,paths,created,meta,title_mode) VALUES (?,?,?,?,?,?,?)').run(id, v.name, v.kind, JSON.stringify(v.paths), Date.now(), v.meta, v.titleMode);
  loadLibraries();
  console.log(`[cue] Bibliotheek aangemaakt: ${v.name}`);
  requestScan();
  send(c.res, 201, { id });
});

A('PUT', /^\/cue\/api\/libraries\/([0-9a-f]+)$/, (c) => {
  const id = normId(c.m[1]);
  const row = db.prepare('SELECT * FROM libraries WHERE id = ?').get(id);
  if (!row) return fail(c, 'Bibliotheek niet gevonden', 404);
  const existing = { name: row.name, kind: row.kind, paths: JSON.parse(row.paths), meta: row.meta || 'tmdb', titleMode: row.title_mode || null };
  const v = validateLibrary(c.body, existing, id);
  if (v.error) return fail(c, v.error);
  const dup = db.prepare('SELECT id FROM libraries WHERE name = ? AND id <> ?').get(v.name, id);
  if (dup) return fail(c, 'Er is al een bibliotheek met deze naam', 409);
  if (v.kind !== row.kind) db.prepare('DELETE FROM items WHERE library_id = ?').run(id);
  db.prepare('UPDATE libraries SET name = ?, kind = ?, paths = ?, meta = ?, title_mode = ? WHERE id = ?').run(v.name, v.kind, JSON.stringify(v.paths), v.meta, v.titleMode, id);
  loadLibraries();
  if (v.meta !== (row.meta || 'tmdb') || v.titleMode !== (row.title_mode || DEFAULT_TITLE_MODE)) {
    // Direct zichtbaar maken wat de nieuwe keuze betekent, daarna eventueel bij TMDB aanvullen
    applyMeta();
    if (v.meta !== 'off') refreshMetadata().catch((e) => console.error('[meta]', e));
  }
  requestScan();
  send(c.res, 200, { id });
});

A('DELETE', /^\/cue\/api\/libraries\/([0-9a-f]+)$/, (c) => {
  const id = normId(c.m[1]);
  const row = db.prepare('SELECT name FROM libraries WHERE id = ?').get(id);
  if (!row) return fail(c, 'Bibliotheek niet gevonden', 404);
  db.prepare('DELETE FROM items WHERE library_id = ?').run(id);
  db.prepare('DELETE FROM libraries WHERE id = ?').run(id);
  loadLibraries();
  console.log(`[cue] Bibliotheek verwijderd: ${row.name} (de bestanden zelf blijven staan)`);
  send(c.res, 204, '');
});
