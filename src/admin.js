// Beheer-API voor de web-UI, alles onder /iplay/api/ en alleen voor beheerders
import fs from 'node:fs';
import path from 'node:path';
import { cfg, md5, normId, TICKS } from './config.js';
import { db, createUser, setPassword, setSetting } from './db.js';
import { libraries, loadLibraries, requestScan, scanState, setScanInterval } from './scanner.js';
import { logLines } from './log.js';
import { getKey, metaState, refreshMetadata } from './meta.js';
import { applyMeta, getTitleMode, refreshLocal } from './titles.js';

const VIDEO_EXT = new Set(['.mkv', '.mp4', '.m4v', '.avi', '.mov', '.ts', '.webm', '.wmv', '.mpg', '.mpeg']);
const started = Date.now();

// Waar de mapkiezer mag bladeren. In de container is dat meestal /media.
const roots = (process.env.BROWSE_ROOTS || '/media')
  .split(',')
  .map((s) => path.resolve(s.trim()))
  .filter((r) => fs.existsSync(r));
if (!roots.length) roots.push('/');

const inRoots = (p) => roots.some((r) => p === r || p.startsWith(r.endsWith('/') ? r : r + '/'));

export function registerAdmin({ route, send }) {
  const admin = (fn) => (c) => {
    if (!c.user.admin) return send(c.res, 403, { Message: 'Alleen voor beheerders' });
    return fn(c);
  };
  const A = (methods, re, fn) => route(methods, re, admin(fn));
  const fail = (c, msg, status = 400) => send(c.res, status, { Message: msg });

  // ---------- Status ----------

  A('GET', /^\/iplay\/api\/status$/, (c) => {
    const count = (type) => db.prepare('SELECT COUNT(*) AS n FROM items WHERE type = ?').get(type).n;
    const totals = db.prepare("SELECT COALESCE(SUM(size),0) AS size, COALESCE(SUM(runtime_ticks),0) AS ticks FROM items WHERE type IN ('Movie','Episode')").get();
    const libs = libraries.map((l) => {
      const q = (type) => db.prepare('SELECT COUNT(*) AS n FROM items WHERE library_id = ? AND type = ?').get(l.id, type).n;
      const size = db.prepare("SELECT COALESCE(SUM(size),0) AS s FROM items WHERE library_id = ? AND type IN ('Movie','Episode')").get(l.id).s;
      return { id: l.id, name: l.name, kind: l.kind, meta: l.meta, paths: l.paths, movies: q('Movie'), series: q('Series'), episodes: q('Episode'), size };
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
      serverId: cfg.serverId,
      uptime: Math.round((Date.now() - started) / 1000),
      counts: { movies: count('Movie'), series: count('Series'), seasons: count('Season'), episodes: count('Episode') },
      totalSize: totals.size,
      totalSeconds: Math.round(totals.ticks / TICKS),
      libraries: libs,
      devices,
      scan: { ...scanState, scanMinutes: cfg.scanMinutes },
      meta: { ...metaState, hasKey: !!getKey(), withMeta: db.prepare("SELECT COUNT(*) AS n FROM items WHERE tmdb_id IS NOT NULL").get().n, titles: count('Movie') + count('Series') },
    });
  });

  A('POST', /^\/iplay\/api\/scan$/, (c) => {
    requestScan();
    send(c.res, 200, { started: true });
  });

  A('GET', /^\/iplay\/api\/log$/, (c) => {
    const level = c.q.level;
    const lines = level ? logLines.filter((l) => l.level === level) : logLines;
    send(c.res, 200, lines.slice(-300));
  });

  // ---------- Mapkiezer ----------

  A('GET', /^\/iplay\/api\/fs$/, (c) => {
    if (!c.q.path) {
      if (roots.length === 1) c.q.path = roots[0];
      else return send(c.res, 200, { path: '', parent: null, dirs: roots.map((r) => ({ name: r, path: r })), videos: 0 });
    }
    const p = path.resolve(c.q.path);
    if (!inRoots(p)) return fail(c, 'Deze map valt buiten het bereik van iPlay', 403);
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
        } catch {}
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
      } catch {}
      if (!ok) return { error: `Map bestaat niet: ${p}` };
      // Bestaande mappen mogen blijven, ook als ze buiten het bladerbereik vallen (bijvoorbeeld uit LIBRARIES)
      if (!inRoots(p) && !existing?.paths.includes(p)) return { error: `Map valt buiten het bereik van iPlay: ${p}` };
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
    const meta = body.meta ?? existing?.meta ?? 'both';
    if (!['both', 'local', 'online'].includes(meta)) return { error: 'Kies lokaal, online of beide voor de informatie' };
    return { name, kind, paths: clean, meta };
  }

  A('POST', /^\/iplay\/api\/libraries$/, (c) => {
    const wanted = String(c.body.name || '').trim();
    if (wanted && db.prepare('SELECT 1 FROM libraries WHERE name = ?').get(wanted)) return fail(c, 'Er is al een bibliotheek met deze naam', 409);
    const v = validateLibrary(c.body);
    if (v.error) return fail(c, v.error);
    const id = md5('library:' + v.name);
    db.prepare('INSERT INTO libraries (id,name,kind,paths,created,meta) VALUES (?,?,?,?,?,?)').run(id, v.name, v.kind, JSON.stringify(v.paths), Date.now(), v.meta);
    loadLibraries();
    console.log(`[iplay] Bibliotheek aangemaakt: ${v.name}`);
    requestScan();
    send(c.res, 201, { id });
  });

  A('PUT', /^\/iplay\/api\/libraries\/([0-9a-f]+)$/, (c) => {
    const id = normId(c.m[1]);
    const row = db.prepare('SELECT * FROM libraries WHERE id = ?').get(id);
    if (!row) return fail(c, 'Bibliotheek niet gevonden', 404);
    const existing = { name: row.name, kind: row.kind, paths: JSON.parse(row.paths), meta: row.meta || 'both' };
    const v = validateLibrary(c.body, existing, id);
    if (v.error) return fail(c, v.error);
    const dup = db.prepare('SELECT id FROM libraries WHERE name = ? AND id <> ?').get(v.name, id);
    if (dup) return fail(c, 'Er is al een bibliotheek met deze naam', 409);
    if (v.kind !== row.kind) db.prepare('DELETE FROM items WHERE library_id = ?').run(id);
    db.prepare('UPDATE libraries SET name = ?, kind = ?, paths = ?, meta = ? WHERE id = ?').run(v.name, v.kind, JSON.stringify(v.paths), v.meta, id);
    loadLibraries();
    if (v.meta !== (row.meta || 'both')) {
      // Direct zichtbaar maken wat de nieuwe keuze betekent, daarna eventueel online aanvullen
      refreshLocal();
      applyMeta();
      if (v.meta !== 'local') refreshMetadata().catch((e) => console.error('[meta]', e));
    }
    requestScan();
    send(c.res, 200, { id });
  });

  A('DELETE', /^\/iplay\/api\/libraries\/([0-9a-f]+)$/, (c) => {
    const id = normId(c.m[1]);
    const row = db.prepare('SELECT name FROM libraries WHERE id = ?').get(id);
    if (!row) return fail(c, 'Bibliotheek niet gevonden', 404);
    db.prepare('DELETE FROM items WHERE library_id = ?').run(id);
    db.prepare('DELETE FROM libraries WHERE id = ?').run(id);
    loadLibraries();
    console.log(`[iplay] Bibliotheek verwijderd: ${row.name} (de bestanden zelf blijven staan)`);
    send(c.res, 204, '');
  });

  // ---------- Titels ----------

  const SORT = { name: 'i.sort_name', year: 'i.year', added: 'i.added', duration: 'i.runtime_ticks', size: 'i.size', episode: 'i.season, i.episode' };

  function rowOut(r) {
    const streams = r.streams ? JSON.parse(r.streams) : [];
    const v = streams.find((s) => s.Type === 'Video');
    const audio = streams.filter((s) => s.Type === 'Audio');
    return {
      id: r.id, type: r.type, name: r.name, year: r.year, season: r.season, episode: r.episode,
      seriesName: r.series_name || null, children: r.children ?? null,
      seconds: r.runtime_ticks ? Math.round(r.runtime_ticks / TICKS) : null,
      width: v?.Width || null, height: v?.Height || null, vcodec: v?.Codec || null, range: v?.VideoRangeType || null,
      audio: audio.map((a) => [a.Language, a.Codec, a.ChannelLayout].filter(Boolean).join(' ')).join(', '),
      subtitles: streams.filter((s) => s.Type === 'Subtitle').length,
      size: r.size, added: r.added, path: r.path,
      fileName: r.file_name || r.name, originalTitle: r.nfo_orig || r.tmdb_orig || null, overview: r.overview || null, genres: r.genres ? JSON.parse(r.genres) : [], rating: r.rating || null, hasPoster: !!(r.image_path || r.tmdb_poster),
    };
  }

  A('GET', /^\/iplay\/api\/items$/, (c) => {
    const where = [];
    const args = [];
    const lib = normId(c.q.library);
    if (lib) {
      where.push('i.library_id = ?');
      args.push(lib);
    }
    if (c.q.seriesid) {
      where.push('i.series_id = ?');
      args.push(normId(c.q.seriesid));
    }
    if (c.q.parent) {
      where.push('i.parent_id = ?');
      args.push(normId(c.q.parent));
    }
    if (c.q.type) {
      where.push('i.type = ?');
      args.push(c.q.type);
    }
    if (c.q.q) {
      where.push('(i.name LIKE ? OR i.file_name LIKE ? OR i.nfo_orig LIKE ? OR i.tmdb_orig LIKE ?)');
      args.push(`%${c.q.q}%`, `%${c.q.q}%`, `%${c.q.q}%`, `%${c.q.q}%`);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const col = SORT[c.q.sort] || SORT.name;
    const dir = /desc/i.test(c.q.order || '') ? 'DESC' : 'ASC';
    const orderSql = col.split(',').map((x) => `${x.trim()} ${dir}`).join(', ');
    const limit = Math.min(Number(c.q.limit || 50), 500);
    const offset = Number(c.q.offset || 0);
    const total = db.prepare(`SELECT COUNT(*) AS n FROM items i ${whereSql}`).get(...args).n;
    const rows = db
      .prepare(
        `SELECT i.*, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name,
           (SELECT COUNT(*) FROM items e WHERE e.parent_id = i.id) AS children
         FROM items i ${whereSql} ORDER BY ${orderSql}, i.id LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset);
    send(c.res, 200, { total, items: rows.map(rowOut) });
  });

  A('GET', /^\/iplay\/api\/item\/([0-9a-f]+)$/, (c) => {
    const r = db
      .prepare('SELECT i.*, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name FROM items i WHERE i.id = ?')
      .get(normId(c.m[1]));
    if (!r) return fail(c, 'Item niet gevonden', 404);
    send(c.res, 200, { ...rowOut(r), container: r.container, bitrate: r.bitrate, streams: r.streams ? JSON.parse(r.streams) : [] });
  });

  // ---------- Gebruikers ----------

  A('GET', /^\/iplay\/api\/users$/, (c) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.admin, (SELECT COUNT(*) FROM tokens t WHERE t.user_id = u.id AND t.device <> '') AS devices,
           (SELECT MAX(last_seen) FROM tokens t WHERE t.user_id = u.id) AS last_seen FROM users u ORDER BY u.name`,
      )
      .all();
    send(c.res, 200, rows.map((r) => ({ id: r.id, name: r.name, admin: !!r.admin, devices: r.devices, lastSeen: r.last_seen, you: r.id === c.user.id })));
  });

  A('POST', /^\/iplay\/api\/users$/, (c) => {
    const name = String(c.body.name || '').trim();
    const password = String(c.body.password || '');
    if (!name || name.length > 40) return fail(c, 'Geef een gebruikersnaam van maximaal 40 tekens');
    if (password.length < 6) return fail(c, 'Het wachtwoord moet minstens 6 tekens zijn');
    if (db.prepare('SELECT 1 FROM users WHERE name = ?').get(name)) return fail(c, 'Deze gebruikersnaam bestaat al', 409);
    const id = createUser(name, password, !!c.body.admin);
    send(c.res, 201, { id });
  });

  A('PUT', /^\/iplay\/api\/users\/([0-9a-f]+)$/, (c) => {
    const id = normId(c.m[1]);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) return fail(c, 'Gebruiker niet gevonden', 404);
    if (c.body.password !== undefined && c.body.password !== '') {
      if (String(c.body.password).length < 6) return fail(c, 'Het wachtwoord moet minstens 6 tekens zijn');
      setPassword(id, String(c.body.password));
      db.prepare('DELETE FROM tokens WHERE user_id = ? AND user_id <> ?').run(id, c.user.id);
    }
    if (c.body.admin !== undefined) {
      const admins = db.prepare('SELECT COUNT(*) AS n FROM users WHERE admin = 1').get().n;
      if (!c.body.admin && u.admin && admins <= 1) return fail(c, 'Er moet minstens één beheerder blijven');
      db.prepare('UPDATE users SET admin = ? WHERE id = ?').run(c.body.admin ? 1 : 0, id);
    }
    send(c.res, 200, { id });
  });

  A('DELETE', /^\/iplay\/api\/users\/([0-9a-f]+)$/, (c) => {
    const id = normId(c.m[1]);
    if (id === c.user.id) return fail(c, 'Je kunt jezelf niet verwijderen');
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) return fail(c, 'Gebruiker niet gevonden', 404);
    db.prepare('DELETE FROM tokens WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM userdata WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    send(c.res, 204, '');
  });

  // ---------- Instellingen ----------

  A('GET', /^\/iplay\/api\/settings$/, (c) =>
    send(c.res, 200, { serverName: cfg.serverName, scanMinutes: cfg.scanMinutes, version: cfg.version, browseRoots: roots, hasTmdbKey: !!getKey(), titleMode: getTitleMode() }),
  );

  A('POST', /^\/iplay\/api\/meta\/refresh$/, (c) => {
    if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
    refreshMetadata({ force: !!c.body.force }).catch((e) => console.error('[meta]', e));
    send(c.res, 200, { started: true });
  });

  A('PUT', /^\/iplay\/api\/settings$/, (c) => {
    if (c.body.serverName !== undefined) {
      const name = String(c.body.serverName).trim();
      if (!name || name.length > 40) return fail(c, 'Geef een servernaam van maximaal 40 tekens');
      cfg.serverName = name;
      setSetting('serverName', name);
    }
    if (c.body.scanMinutes !== undefined) {
      const m = Number(c.body.scanMinutes);
      if (!Number.isInteger(m) || m < 0 || m > 10080) return fail(c, 'Scaninterval moet een aantal minuten zijn (0 is uit)');
      setSetting('scanMinutes', m);
      setScanInterval(m);
    }
    if (c.body.tmdbKey !== undefined) {
      const k = String(c.body.tmdbKey).trim();
      if (k.length > 600 || /\s/.test(k)) return fail(c, 'Dit lijkt geen geldige TMDB-sleutel');
      setSetting('tmdbKey', k);
      if (k) refreshMetadata().catch((e) => console.error('[meta]', e));
    }
    if (c.body.titleMode !== undefined) {
      if (!['nl', 'original', 'file'].includes(c.body.titleMode)) return fail(c, 'Kies Nederlands, origineel of bestandsnaam');
      setSetting('titleMode', c.body.titleMode);
      applyMeta();
    }
    send(c.res, 200, { serverName: cfg.serverName, scanMinutes: cfg.scanMinutes, hasTmdbKey: !!getKey(), titleMode: getTitleMode() });
  });
}
