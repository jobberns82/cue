// Beheer-API voor de web-UI, alles onder /iplay/api/ en alleen voor beheerders
import { allStreams } from './subs.js';
import { buildTrickplay, trickplayState, trickplayCounts } from './trickplay.js';
import fs from 'node:fs';
import path from 'node:path';
import { cfg, md5, normId, TICKS } from './config.js';
import { db, createUser, setPassword, setSetting, getSetting } from './db.js';
import { detectIntros, introState, introCounts, introOf } from './intro.js';
import { libraries, useTmdb, loadLibraries, requestScan, scanState, setScanInterval } from './scanner.js';
import { logLines } from './log.js';
import { cachedImage, getKey, metaState, refreshMetadata, refreshEpisodes, tmdbSearch, identify, tmdbImages } from './meta.js';
import { getUserData } from './db.js';
import { backdropOf } from './dto.js';
import { applyMeta, getTitleMode } from './titles.js';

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
      return { id: l.id, name: l.name, kind: l.kind, meta: l.meta, titleMode: l.titleMode || getTitleMode(), featured: l.featured, paths: l.paths, movies: q('Movie'), series: q('Series'), episodes: q('Episode'), size };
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
    const meta = body.meta ?? existing?.meta ?? 'tmdb';
    if (!['tmdb', 'off'].includes(meta)) return { error: 'Kies of informatie bij TMDB wordt opgehaald' };
    const titleMode = body.titleMode ?? existing?.titleMode ?? getTitleMode();
    if (!['nl', 'original', 'file'].includes(titleMode)) return { error: 'Kies Nederlands, origineel of bestandsnaam voor de titels' };
    const featured = body.featured ?? existing?.featured ?? true;
    return { name, kind, paths: clean, meta, titleMode, featured: !!featured };
  }

  A('POST', /^\/iplay\/api\/libraries$/, (c) => {
    const wanted = String(c.body.name || '').trim();
    if (wanted && db.prepare('SELECT 1 FROM libraries WHERE name = ?').get(wanted)) return fail(c, 'Er is al een bibliotheek met deze naam', 409);
    const v = validateLibrary(c.body);
    if (v.error) return fail(c, v.error);
    const id = md5('library:' + v.name);
    db.prepare('INSERT INTO libraries (id,name,kind,paths,created,meta,title_mode,featured) VALUES (?,?,?,?,?,?,?,?)').run(id, v.name, v.kind, JSON.stringify(v.paths), Date.now(), v.meta, v.titleMode, v.featured ? 1 : 0);
    loadLibraries();
    console.log(`[iplay] Bibliotheek aangemaakt: ${v.name}`);
    requestScan();
    send(c.res, 201, { id });
  });

  A('PUT', /^\/iplay\/api\/libraries\/([0-9a-f]+)$/, (c) => {
    const id = normId(c.m[1]);
    const row = db.prepare('SELECT * FROM libraries WHERE id = ?').get(id);
    if (!row) return fail(c, 'Bibliotheek niet gevonden', 404);
    const existing = { name: row.name, kind: row.kind, paths: JSON.parse(row.paths), meta: row.meta || 'tmdb', titleMode: row.title_mode || null, featured: row.featured !== 0 };
    const v = validateLibrary(c.body, existing, id);
    if (v.error) return fail(c, v.error);
    const dup = db.prepare('SELECT id FROM libraries WHERE name = ? AND id <> ?').get(v.name, id);
    if (dup) return fail(c, 'Er is al een bibliotheek met deze naam', 409);
    if (v.kind !== row.kind) db.prepare('DELETE FROM items WHERE library_id = ?').run(id);
    db.prepare('UPDATE libraries SET name = ?, kind = ?, paths = ?, meta = ?, title_mode = ?, featured = ? WHERE id = ?').run(v.name, v.kind, JSON.stringify(v.paths), v.meta, v.titleMode, v.featured ? 1 : 0, id);
    loadLibraries();
    if (v.meta !== (row.meta || 'tmdb') || v.titleMode !== (row.title_mode || getTitleMode())) {
      // Direct zichtbaar maken wat de nieuwe keuze betekent, daarna eventueel bij TMDB aanvullen
      applyMeta();
      if (v.meta !== 'off') refreshMetadata().catch((e) => console.error('[meta]', e));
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

  // Een serie telt als gezien als al haar afleveringen gezien zijn
  const seriesPlayed = (uid, id) =>
    !!db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'Episode' AND series_id = ?").get(id).n
    && !db.prepare("SELECT 1 FROM items i WHERE i.type = 'Episode' AND i.series_id = ? AND NOT EXISTS (SELECT 1 FROM userdata d WHERE d.user_id = ? AND d.item_id = i.id AND d.played = 1)").get(id, uid);

  // Kijkstatus van één gebruiker voor een titel: gezien, voortgang en favoriet
  function userState(uid, r) {
    const u = getUserData(uid, r.id);
    const played = r.type === 'Series' ? seriesPlayed(uid, r.id) : !!u.played;
    const progress = !played && u.position && r.runtime_ticks ? Math.min(1, u.position / r.runtime_ticks) : null;
    return { played, progress, favorite: !!u.favorite };
  }

  function rowOut(r, uid) {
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
      fileName: r.file_name || r.name, originalTitle: r.tmdb_orig || null, overview: r.overview || null, genres: r.genres ? JSON.parse(r.genres) : [], rating: r.rating || null,
      ...(uid ? userState(uid, r) : {}),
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
      where.push('(i.name LIKE ? OR i.file_name LIKE ? OR i.tmdb_orig LIKE ?)');
      args.push(`%${c.q.q}%`, `%${c.q.q}%`, `%${c.q.q}%`);
    }
    if (c.q.genre) {
      where.push('i.genres LIKE ?');
      args.push(`%${JSON.stringify(String(c.q.genre))}%`);
    }
    const decade = Number(c.q.decade);
    if (decade >= 1900 && decade < 2100) {
      where.push('i.year BETWEEN ? AND ?');
      args.push(decade, decade + 9);
    }
    const uid = c.user.id;
    if (c.q.filter === 'unplayed') {
      where.push("NOT EXISTS (SELECT 1 FROM userdata u JOIN items e ON e.id = u.item_id WHERE u.user_id = ? AND u.played = 1 AND (e.id = i.id OR e.series_id = i.id))");
      args.push(uid);
    } else if (c.q.filter === 'played') {
      where.push(`((i.type <> 'Series' AND EXISTS (SELECT 1 FROM userdata u WHERE u.user_id = ? AND u.item_id = i.id AND u.played = 1))
        OR (i.type = 'Series' AND EXISTS (SELECT 1 FROM items e WHERE e.series_id = i.id AND e.type = 'Episode')
            AND NOT EXISTS (SELECT 1 FROM items e WHERE e.series_id = i.id AND e.type = 'Episode' AND NOT EXISTS (SELECT 1 FROM userdata u WHERE u.user_id = ? AND u.item_id = e.id AND u.played = 1))))`);
      args.push(uid, uid);
    } else if (c.q.filter === 'favorite') {
      where.push('EXISTS (SELECT 1 FROM userdata u WHERE u.user_id = ? AND u.item_id = i.id AND u.favorite = 1)');
      args.push(uid);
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
    send(c.res, 200, { total, items: rows.map((r) => rowOut(r, c.user.id)) });
  });

  // Startpagina: bibliotheken met voorbeeldposters, recent toegevoegd, verder kijken en volgende aflevering
  A('GET', /^\/iplay\/api\/home$/, (c) => {
    const uid = c.user.id;
    const libs = libraries.map((l) => {
      const q = (t) => db.prepare('SELECT COUNT(*) AS n FROM items WHERE library_id = ? AND type = ?').get(l.id, t).n;
      const top = db
        .prepare("SELECT id FROM items WHERE library_id = ? AND type IN ('Movie','Series') ORDER BY added DESC, name LIMIT 4")
        .all(l.id)
        .map((r) => r.id);
      return { id: l.id, name: l.name, kind: l.kind, meta: l.meta, movies: q('Movie'), series: q('Series'), episodes: q('Episode'), posters: top };
    });
    const card = (r) => ({
      id: r.id, type: r.type, name: r.name, year: r.year, seriesName: r.series_name || null, seriesId: r.series_id || null,
      season: r.season, episode: r.episode, added: r.added,
      progress: r.runtime_ticks && r.position ? Math.min(1, r.position / r.runtime_ticks) : null,
    });
    const resume = db
      .prepare(
        `SELECT i.*, u.position, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name
         FROM userdata u JOIN items i ON i.id = u.item_id
         WHERE u.user_id = ? AND u.position > 0 AND u.played = 0 AND i.type IN ('Movie','Episode')
         ORDER BY u.last_played DESC LIMIT 16`,
      )
      .all(uid)
      .map(card);
    // Volgende aflevering: per serie de eerstvolgende ongekeken aflevering na de laatst gekeken aflevering
    const seen = db
      .prepare(
        `SELECT i.series_id, i.season, i.episode, MAX(u.last_played) AS lp FROM userdata u JOIN items i ON i.id = u.item_id
         WHERE u.user_id = ? AND u.played = 1 AND i.type = 'Episode' GROUP BY i.series_id ORDER BY lp DESC LIMIT 16`,
      )
      .all(uid);
    const nextUp = [];
    for (const sr of seen) {
      const last = db
        .prepare("SELECT i.season, i.episode FROM userdata u JOIN items i ON i.id = u.item_id WHERE u.user_id = ? AND i.series_id = ? AND u.played = 1 AND i.type = 'Episode' ORDER BY i.season DESC, i.episode DESC LIMIT 1")
        .get(uid, sr.series_id);
      const next = db
        .prepare(
          `SELECT i.*, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name FROM items i
           WHERE i.series_id = ? AND i.type = 'Episode' AND (i.season > ? OR (i.season = ? AND i.episode > ?))
           AND NOT EXISTS (SELECT 1 FROM userdata u WHERE u.user_id = ? AND u.item_id = i.id AND u.played = 1)
           ORDER BY i.season, i.episode LIMIT 1`,
        )
        .get(sr.series_id, last.season, last.season, last.episode, uid);
      if (next) nextUp.push(card(next));
    }
    // Titels (films en series) die je nog niet hebt gezien; de volgorde wisselt per dag
    const day = Math.floor(Date.now() / 86_400_000);
    const titles = db
      .prepare(
        `SELECT * FROM items i WHERE i.type IN ('Movie','Series') AND NOT EXISTS (
           SELECT 1 FROM userdata u JOIN items e ON e.id = u.item_id WHERE u.user_id = ? AND u.played = 1 AND (e.id = i.id OR e.series_id = i.id))`,
      )
      .all(uid);
    const daily = (list) => list.map((r) => [md5(r.id + day), r]).sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([, r]) => r);
    const all = db.prepare("SELECT * FROM items WHERE type IN ('Movie','Series')").all();
    const byRating = (list) => [...list].sort((x, y) => (y.rating || 0) - (x.rating || 0));
    const strip = (list) => list.slice(0, 24).map(card);

    // Uitgelicht: een dozijn titels uit bibliotheken die meedoen, nog niet gezien eerst, per dag een andere volgorde
    const inFeatured = new Set(libraries.filter((l) => l.featured).map((l) => l.id));
    const unseen = new Set(titles.map((r) => r.id));
    const pool = daily(all.filter((r) => inFeatured.has(r.library_id) && backdropOf(r) && (r.rating || 0) >= 6.5));
    const featured = [...pool.filter((r) => unseen.has(r.id)), ...pool.filter((r) => !unseen.has(r.id))].slice(0, 12).map((pick) => {
      const fx = pick.extra ? JSON.parse(pick.extra) : {};
      return { ...card(pick), overview: pick.overview || null, rating: pick.rating || null, logo: fx.logo || null, customLogo: !!pick.custom_logo, genres: pick.genres ? JSON.parse(pick.genres) : [] };
    });

    const rows = [
      { title: 'Verder kijken', items: resume, wide: true },
      { title: 'Volgende aflevering', items: nextUp, wide: true },
      { title: 'Favorieten', items: strip(all.filter((r) => getUserData(uid, r.id).favorite)) },
      { title: 'Nieuwe films', items: strip(all.filter((r) => r.type === 'Movie').sort((x, y) => y.added - x.added)) },
      { title: 'Nieuwe series', items: strip(all.filter((r) => r.type === 'Series').sort((x, y) => y.added - x.added)) },
      { title: 'Hoog beoordeeld', items: strip(byRating(all.filter((r) => (r.rating || 0) >= 7.5))) },
      { title: 'Nog niet gekeken', items: strip(daily(titles)) },
    ];
    // De drie grootste genres, elk met de best beoordeelde titels
    const perGenre = new Map();
    for (const r of all) for (const g of r.genres ? JSON.parse(r.genres) : []) (perGenre.get(g) || perGenre.set(g, []).get(g)).push(r);
    for (const [g, list] of [...perGenre].filter(([, l]) => l.length >= 4).sort((x, y) => y[1].length - x[1].length).slice(0, 3)) {
      rows.push({ title: g, items: strip(byRating(list)) });
    }
    send(c.res, 200, { libraries: libs, featured, rows: rows.filter((x) => x.items.length) });
  });

  // Genres en tientallen jaren in een bibliotheek, voor de filterknoppen
  A('GET', /^\/iplay\/api\/facets$/, (c) => {
    const rows = db.prepare('SELECT genres, year FROM items WHERE library_id = ? AND type = ?').all(normId(c.q.library), c.q.type === 'Series' ? 'Series' : 'Movie');
    const genres = new Map();
    const decades = new Map();
    for (const r of rows) {
      for (const g of r.genres ? JSON.parse(r.genres) : []) genres.set(g, (genres.get(g) || 0) + 1);
      if (r.year) decades.set(Math.floor(r.year / 10) * 10, (decades.get(Math.floor(r.year / 10) * 10) || 0) + 1);
    }
    send(c.res, 200, {
      genres: [...genres].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
      decades: [...decades].map(([decade, n]) => ({ decade, n })).sort((a, b) => b.decade - a.decade),
    });
  });

  // Andere films uit dezelfde reeks (TMDB-collectie) die je zelf hebt
  function collectionOf(r, extra) {
    const col = r.type === 'Movie' ? extra.collection : null;
    if (!col?.id) return null;
    const items = db
      .prepare("SELECT id, name, year FROM items WHERE type = 'Movie' AND id <> ? AND extra LIKE ? ORDER BY year, sort_name")
      .all(r.id, `%"collection":{"id":${Number(col.id)},%`);
    return items.length ? { name: col.name, items } : null;
  }

  // Titels uit je bibliotheek waarin een acteur speelt
  A('GET', /^\/iplay\/api\/person$/, (c) => {
    const id = Number(c.q.id) || null;
    const name = String(c.q.name || '');
    let photo = null;
    let found = name;
    const items = [];
    for (const o of db.prepare("SELECT id, name, year, type, extra, sort_name FROM items WHERE type IN ('Movie','Series') AND extra IS NOT NULL ORDER BY year DESC, sort_name").all()) {
      const a = (JSON.parse(o.extra).cast || []).find((x) => (id ? x.id === id : x.name === name));
      if (!a) continue;
      photo ||= a.photo || null;
      found = a.name;
      items.push({ id: o.id, name: o.name, year: o.year, type: o.type, role: a.role || null });
    }
    send(c.res, 200, { id, name: found, photo, items });
  });


  const IMAGE_KINDS = { poster: ['custom_poster', 'w780'], backdrop: ['custom_backdrop', 'w1280'], logo: ['custom_logo', 'w500'] };

  // Zoeken over alles: titels, afleveringen en acteurs
  A('GET', /^\/iplay\/api\/search$/, (c) => {
    const q = String(c.q.q || '').trim();
    if (q.length < 2) return send(c.res, 200, { items: [], people: [] });
    const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
    const rows = db.prepare(`SELECT i.id, i.type, i.name, i.year, i.season, i.episode, i.series_id, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name
      FROM items i WHERE i.type IN ('Movie','Series','Episode') AND (i.name LIKE ? ESCAPE '\\' OR i.file_name LIKE ? ESCAPE '\\')
      ORDER BY CASE i.type WHEN 'Movie' THEN 0 WHEN 'Series' THEN 1 ELSE 2 END, (i.name LIKE ? ESCAPE '\\') DESC, i.sort_name LIMIT 14`).all(like, like, `${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`);
    const people = new Map();
    const low = q.toLowerCase();
    for (const o of db.prepare("SELECT extra FROM items WHERE type IN ('Movie','Series') AND extra LIKE ? ESCAPE '\\'").all(like)) {
      for (const a of JSON.parse(o.extra).cast || []) {
        if (!a.name.toLowerCase().includes(low)) continue;
        const k = a.id || a.name;
        const p = people.get(k) || { id: a.id || 0, name: a.name, photo: a.photo || null, count: 0 };
        p.count++;
        people.set(k, p);
      }
    }
    send(c.res, 200, {
      items: rows.map((r) => ({ id: r.id, type: r.type, name: r.name, year: r.year, seriesName: r.series_name || null, seriesId: r.series_id || null, season: r.season, episode: r.episode })),
      people: [...people.values()].sort((a, b) => b.count - a.count).slice(0, 6),
    });
  });

  // Back-up: kijkstatus, favorieten, eigen afbeeldingen en keuzes, zonder de TMDB-sleutel
  A('GET', /^\/iplay\/api\/backup$/, (c) => {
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
    const settings = Object.fromEntries(['serverName', 'scanMinutes', 'introAuto', 'titleMode'].map((k) => [k, getSetting(k, null)]).filter(([, v]) => v !== null));
    const libs = libraries.map((l) => ({ name: l.name, kind: l.kind, paths: l.paths, meta: l.meta, titleMode: l.titleMode || null, featured: l.featured }));
    const body = JSON.stringify({ app: 'iplay', format: 1, version: cfg.appVersion, created: new Date().toISOString(), settings, libraries: libs, userdata, locks, images });
    c.res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="iplay-backup-${new Date().toISOString().slice(0, 10)}.json"` });
    c.res.end(body);
  });
  A('POST', /^\/iplay\/api\/restore$/, (c) => {
    const b = c.body;
    if (b?.app !== 'iplay' || b.format !== 1 || !Array.isArray(b.userdata)) return fail(c, 'Dit is geen iPlay-back-up');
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
    for (const [k, v] of Object.entries(b.settings || {})) if (['scanMinutes', 'introAuto', 'titleMode'].includes(k)) setSetting(k, v);
    if (b.settings?.titleMode) applyMeta();
    if (locks) refreshMetadata().then(() => refreshEpisodes()).catch((e) => console.error('[meta]', e));
    send(c.res, 200, { status, images, locks });
  });

  // Opruimen: dubbele titels en titels die al lang staan maar nooit zijn bekeken (alleen lezen, er wordt niets verwijderd)
  A('GET', /^\/iplay\/api\/maintenance$/, (c) => {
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

  // Verwante titels uit je eigen bibliotheek: TMDB-aanbevelingen, gedeelde regisseur, acteurs en genres
  function related(r, extra) {
    if (r.type !== 'Movie' && r.type !== 'Series') return [];
    const recs = new Set(extra.recs || []);
    const dirs = new Set(extra.directors || []);
    const cast = new Set((extra.cast || []).slice(0, 8).map((a) => a.name));
    const genres = new Set(r.genres ? JSON.parse(r.genres) : []);
    const out = [];
    for (const o of db.prepare('SELECT id, name, year, tmdb_id, genres, extra, sort_name FROM items WHERE type = ? AND id <> ?').all(r.type, r.id)) {
      const oe = o.extra ? JSON.parse(o.extra) : {};
      let score = o.tmdb_id && recs.has(o.tmdb_id) ? 5 : 0;
      for (const d of oe.directors || []) if (dirs.has(d)) score += 3;
      for (const a of (oe.cast || []).slice(0, 8)) if (cast.has(a.name)) score += 2;
      for (const g of o.genres ? JSON.parse(o.genres) : []) if (genres.has(g)) score += 1;
      // Alleen genres delen is te vaag; er moet iets meer overeenkomen
      if (score >= 3) out.push({ id: o.id, name: o.name, year: o.year, score, sort: o.sort_name });
    }
    out.sort((a, b) => b.score - a.score || String(a.sort).localeCompare(String(b.sort)));
    return out.slice(0, 16).map(({ id, name, year }) => ({ id, name, year }));
  }

  A('GET', /^\/iplay\/api\/item\/([0-9a-f]+)$/, (c) => {
    const r = db
      .prepare('SELECT i.*, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name FROM items i WHERE i.id = ?')
      .get(normId(c.m[1]));
    if (!r) return fail(c, 'Item niet gevonden', 404);
    const extra = r.extra ? JSON.parse(r.extra) : {};
    send(c.res, 200, {
      ...rowOut(r, c.user.id),
      container: r.container, bitrate: r.bitrate, streams: allStreams(r),
      custom: { poster: !!r.custom_poster, backdrop: !!r.custom_backdrop, logo: !!r.custom_logo }, tmdbLocked: !!r.tmdb_lock, tmdbId: r.tmdb_id || null, intro: introOf(r.id), libraryId: r.library_id, seriesId: r.series_id, extra, hasBackdrop: !!backdropOf(r),
      seasons: r.type === 'Series' ? db.prepare("SELECT COUNT(*) AS n FROM items WHERE type='Season' AND series_id = ?").get(r.id).n : null,
      episodes: r.type === 'Series' ? db.prepare("SELECT COUNT(*) AS n FROM items WHERE type='Episode' AND series_id = ?").get(r.id).n : null,
      related: related(r, extra),
      resume: (() => {
        const u = getUserData(c.user.id, r.id);
        return { position: Math.round((u.position || 0) / TICKS), played: userState(c.user.id, r).played };
      })(),
      collection: collectionOf(r, extra),
    });
  });

  // Seizoenen en afleveringen van een serie, met kijkstatus van de ingelogde gebruiker
  A('GET', /^\/iplay\/api\/series\/([0-9a-f]+)\/episodes$/, (c) => {
    const sid = normId(c.m[1]);
    const tmdbOn = useTmdb(db.prepare('SELECT library_id FROM items WHERE id = ?').get(sid)?.library_id);
    const rows = db.prepare("SELECT * FROM items WHERE type = 'Episode' AND series_id = ? ORDER BY season, episode, name").all(sid);
    const meta = new Map(db.prepare('SELECT * FROM episode_meta WHERE series_id = ?').all(sid).map((m) => [`${m.season}x${m.episode}`, m]));
    const seasons = new Map();
    let next = null;
    for (const r of rows) {
      const m = tmdbOn ? meta.get(`${r.season}x${r.episode}`) : null;
      const u = getUserData(c.user.id, r.id);
      const ep = {
        id: r.id, season: r.season ?? 0, episode: r.episode, name: m?.name || r.name, fileName: r.file_name || r.name,
        overview: m?.overview || null, still: m?.still || null,
        seconds: r.runtime_ticks ? Math.round(r.runtime_ticks / TICKS) : (m?.runtime ? m.runtime * 60 : null),
        position: Math.round((u.position || 0) / TICKS), played: !!u.played, intro: !!introOf(r.id),
        range: (() => { const v = (r.streams ? JSON.parse(r.streams) : []).find((x) => x.Type === 'Video'); return v ? { h: v.Height, w: v.Width, r: v.VideoRangeType } : null; })(),
      };
      if (!seasons.has(ep.season)) seasons.set(ep.season, { id: r.season_id, episodes: [] });
      seasons.get(ep.season).episodes.push(ep);
      if (!next && !ep.played) next = ep.id;
    }
    send(c.res, 200, { seasons: [...seasons.entries()].map(([season, x]) => ({ season, id: x.id, episodes: x.episodes })), next });
  });

  // Foto's en logo's van TMDB, met een kopie op schijf
  // Titel opnieuw identificeren: zoeken bij TMDB en een resultaat kiezen (blijft vastgezet)
  A('GET', /^\/iplay\/api\/tmdb-search$/, async (c) => {
    if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
    const q = String(c.q.q || '').trim();
    if (!q) return fail(c, 'Typ een titel om te zoeken');
    try {
      send(c.res, 200, { results: await tmdbSearch(c.q.type, q, Number(c.q.year) || null) });
    } catch (e) {
      fail(c, e.message, 502);
    }
  });
  A('POST', /^\/iplay\/api\/item\/([0-9a-f]+)\/identify$/, async (c) => {
    const r = db.prepare("SELECT * FROM items WHERE id = ? AND type IN ('Movie','Series')").get(c.m[1]);
    if (!r) return fail(c, 'Niet gevonden', 404);
    if (c.body.auto) {
      // Terug naar automatisch zoeken
      db.prepare('UPDATE items SET tmdb_lock = NULL, tmdb_id = NULL, meta_at = NULL WHERE id = ?').run(r.id);
      refreshMetadata().then(() => refreshEpisodes()).catch((e) => console.error('[meta]', e));
      return send(c.res, 200, { ok: true });
    }
    const id = Number(c.body.tmdbId);
    if (!Number.isInteger(id) || id < 1) return fail(c, 'Kies een titel uit de lijst');
    if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
    try {
      await identify(r, id);
      applyMeta();
      send(c.res, 200, { ok: true });
    } catch (e) {
      fail(c, e.message, 502);
    }
  });

  // Afbeeldingen per titel: poster, wallpaper en logo. Eigen bestand of een keuze van TMDB, of terug naar de standaard
  const saveImage = (c, kind, make) => {
    const col = IMAGE_KINDS[kind]?.[0];
    const r = col && db.prepare(`SELECT id, ${col} AS cur FROM items WHERE id = ?`).get(c.m[1]);
    if (!r) return fail(c, 'Niet gevonden', 404);
    const dir = path.join(cfg.dataDir, 'posters');
    fs.mkdirSync(dir, { recursive: true });
    return make(r, dir, col);
  };
  const setImage = (r, col, file) => {
    if (r.cur) fs.rmSync(r.cur, { force: true });
    db.prepare(`UPDATE items SET ${col} = ? WHERE id = ?`).run(file, r.id);
  };
  A('PUT', /^\/iplay\/api\/item\/([0-9a-f]+)\/image\/(poster|backdrop|logo)$/, (c) => saveImage(c, c.m[2], (r, dir, col) => {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.data || ''));
    if (!m) return fail(c, 'Kies een JPEG-, PNG- of WebP-afbeelding');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 200 || buf.length > 1_500_000) return fail(c, 'De afbeelding is te groot of leeg');
    const file = path.join(dir, `${r.id}-${c.m[2]}-${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
    fs.writeFileSync(file, buf);
    setImage(r, col, file);
    send(c.res, 200, { ok: true });
  }));
  A('GET', /^\/iplay\/api\/tmdb-images$/, async (c) => {
    if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
    const id = Number(c.q.id);
    if (!Number.isInteger(id) || id < 1) return fail(c, 'Onbekende titel');
    try {
      send(c.res, 200, await tmdbImages(c.q.type, id));
    } catch (e) {
      fail(c, e.message, 502);
    }
  });
  A('POST', /^\/iplay\/api\/item\/([0-9a-f]+)\/image\/(poster|backdrop|logo)\/tmdb$/, async (c) => {
    const kind = c.m[2];
    const file = await cachedImage(IMAGE_KINDS[kind][1], c.body.path);
    if (!file) return fail(c, 'Deze afbeelding kon niet worden opgehaald', 502);
    saveImage(c, kind, (r, dir, col) => {
      const dest = path.join(dir, `${r.id}-${kind}-${Date.now()}${path.extname(file) || '.jpg'}`);
      fs.copyFileSync(file, dest);
      setImage(r, col, dest);
      send(c.res, 200, { ok: true });
    });
  });
  A('DELETE', /^\/iplay\/api\/item\/([0-9a-f]+)\/image\/(poster|backdrop|logo)$/, (c) => saveImage(c, c.m[2], (r, dir, col) => {
    setImage(r, col, null);
    send(c.res, 200, { ok: true });
  }));
  A('GET', /^\/iplay\/api\/tmdb-img$/, async (c) => {
    const file = await cachedImage(c.q.s || 'w185', c.q.p);
    if (!file) return fail(c, 'Geen afbeelding', 404);
    c.res.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'public, max-age=604800' });
    c.res.end(fs.readFileSync(file));
  });

  // ---------- Gebruikers ----------

  A('GET', /^\/iplay\/api\/users$/, (c) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.admin, (SELECT COUNT(*) FROM tokens t WHERE t.user_id = u.id AND t.device <> '') AS devices,
           (SELECT MAX(last_seen) FROM tokens t WHERE t.user_id = u.id) AS last_seen,
           (SELECT COUNT(*) FROM userdata d JOIN items i ON i.id = d.item_id WHERE d.user_id = u.id AND d.played = 1 AND i.type = 'Movie') AS movies,
           (SELECT COUNT(*) FROM userdata d JOIN items i ON i.id = d.item_id WHERE d.user_id = u.id AND d.played = 1 AND i.type = 'Episode') AS episodes FROM users u ORDER BY u.name`,
      )
      .all();
    send(c.res, 200, rows.map((r) => ({ id: r.id, name: r.name, admin: !!r.admin, devices: r.devices, lastSeen: r.last_seen, movies: r.movies, episodes: r.episodes, you: r.id === c.user.id })));
  });

  // Kijkgeschiedenis van een gebruiker wissen (favorieten blijven)
  A('DELETE', /^\/iplay\/api\/users\/([0-9a-f]+)\/history$/, (c) => {
    const id = normId(c.m[1]);
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return fail(c, 'Gebruiker niet gevonden', 404);
    db.prepare('UPDATE userdata SET played = 0, position = 0, play_count = 0, last_played = NULL WHERE user_id = ?').run(id);
    send(c.res, 204, '');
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
    send(c.res, 200, { serverName: cfg.serverName, scanMinutes: cfg.scanMinutes, version: cfg.version, appVersion: cfg.appVersion, browseRoots: roots, hasTmdbKey: !!getKey(), titleMode: getTitleMode() }),
  );

  // Taken: overzicht en direct starten
  A('GET', /^\/iplay\/api\/tasks$/, (c) => {
    const ic = introCounts();
    const m = metaState;
    send(c.res, 200, {
      introAuto: getSetting('introAuto', '1') === '1',
      tasks: [
        { id: 'scan', name: 'Bibliotheken scannen', text: 'Zoekt nieuwe, gewijzigde en verwijderde bestanden.', running: scanState.running, progress: scanState.total ? scanState.done / scanState.total : null, last: scanState.finishedAt, info: scanState.running ? `${scanState.done} van ${scanState.total} bestanden${scanState.library ? ' in ' + scanState.library : ''}` : scanState.stats ? `${scanState.stats.added} nieuw, ${scanState.stats.removed} verwijderd` : '' },
        { id: 'meta', name: 'Informatie en posters ophalen', text: 'Haalt omschrijvingen, acteurs en posters op bij TMDB.', running: !!m.running, progress: m.total ? m.done / m.total : null, last: m.finishedAt || null, info: getKey() ? `${m.found || 0} gevonden, ${m.missing || 0} niet gevonden` : 'TMDB-sleutel ontbreekt', disabled: !getKey() },
        { id: 'trickplay', name: 'Voorvertoning maken', text: 'Maakt kleine beeldjes voor op de tijdbalk als je spoelt in Infuse en andere apps.', running: trickplayState.running, progress: trickplayState.total ? trickplayState.done / trickplayState.total : null, last: trickplayState.finishedAt, info: `${trickplayCounts().ready} van ${trickplayCounts().videos} titels hebben voorvertoning` },
        { id: 'intro', name: 'Intro\'s zoeken', text: 'Vergelijkt afleveringen van een seizoen en markeert de intro, zodat je apps Intro overslaan tonen.', running: introState.running, progress: introState.total ? introState.done / introState.total : null, last: introState.finishedAt, info: `${ic.withIntro} van ${ic.episodes} afleveringen hebben een intro` },
      ],
    });
  });
  A('POST', /^\/iplay\/api\/tasks\/(scan|meta|intro|trickplay)\/run$/, (c) => {
    const id = c.m[1];
    if (id === 'scan') requestScan();
    else if (id === 'meta') {
      if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
      refreshMetadata({ force: !!c.body.force }).then(() => refreshEpisodes({ force: !!c.body.force })).catch((e) => console.error('[meta]', e));
    } else if (id === 'trickplay') buildTrickplay().catch((e) => console.error('[trickplay]', e));
    else detectIntros({ all: !!c.body.all }).catch((e) => console.error('[intro]', e));
    send(c.res, 200, { started: true });
  });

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
    if (c.body.introAuto !== undefined) setSetting('introAuto', c.body.introAuto ? '1' : '0');
    if (c.body.titleMode !== undefined) {
      if (!['nl', 'original', 'file'].includes(c.body.titleMode)) return fail(c, 'Kies Nederlands, origineel of bestandsnaam');
      setSetting('titleMode', c.body.titleMode);
      applyMeta();
    }
    send(c.res, 200, { serverName: cfg.serverName, scanMinutes: cfg.scanMinutes, hasTmdbKey: !!getKey(), titleMode: getTitleMode() });
  });
}
