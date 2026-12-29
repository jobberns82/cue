import { md5, normId } from '../config.js';
import { db } from '../db.js';
import { libraries } from '../scanner.js';
import { getUserData } from '../db.js';
import { send, num, likeText } from '../http.js';
import { A, rowOut } from './common.js';
import { boxsets, boxsetById } from '../collections.js';

const SORT = { name: 'i.sort_name', year: 'i.year', added: 'i.added', duration: 'i.runtime_ticks', size: 'i.size', episode: 'i.season, i.episode' };


A('GET', /^\/cue\/api\/items$/, (c) => {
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
    const like = `%${likeText(c.q.q)}%`;
    where.push("(i.name LIKE ? ESCAPE '\\' OR i.file_name LIKE ? ESCAPE '\\' OR i.tmdb_orig LIKE ? ESCAPE '\\')");
    args.push(like, like, like);
  }
  if (c.q.genre) {
    where.push('i.genres LIKE ?');
    args.push(`%${JSON.stringify(String(c.q.genre))}%`);
  }
  const decade = num(c.q.decade);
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
  const limit = Math.min(num(c.q.limit, 50), 100000);
  const offset = Math.max(0, num(c.q.offset));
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
A('GET', /^\/cue\/api\/home$/, (c) => {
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
  // Volgende aflevering: per serie de eerstvolgende ongekeken aflevering na de laatst gekeken aflevering.
  // Staat die al bij Verder kijken, dan blijft hij hier weg.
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
    if (next && !resume.some((r) => r.id === next.id)) nextUp.push(card(next));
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
  send(c.res, 200, { libraries: libs, rows: rows.filter((x) => x.items.length) });
});

// Genres en tientallen jaren in een bibliotheek, voor de filterknoppen
A('GET', /^\/cue\/api\/facets$/, (c) => {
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


// Titels uit je bibliotheek waarin een acteur speelt
A('GET', /^\/cue\/api\/person$/, (c) => {
  const id = num(c.q.id) || null;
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


// Zoeken over alles: titels, afleveringen en acteurs
A('GET', /^\/cue\/api\/search$/, (c) => {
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

// Collecties (filmreeksen van TMDB) in een bibliotheek, voor de webapp. Dezelfde groepen als de apps zien.
A('GET', /^\/cue\/api\/collections$/, (c) => {
  const lib = String(c.q.library || '');
  const out = [];
  for (const b of boxsets()) {
    const movies = lib ? b.movies.filter((m) => m.library_id === lib) : b.movies;
    if (movies.length > 1) out.push({ id: b.id, name: b.name, count: movies.length, poster: movies[0].id, years: [movies[0].year, movies.at(-1).year].filter(Boolean) });
  }
  send(c.res, 200, out);
});
A('GET', /^\/cue\/api\/collection\/([0-9a-f]{32})$/, (c) => {
  const b = boxsetById(c.m[1]);
  if (!b) return send(c.res, 404, { Message: 'Collectie niet gevonden' });
  send(c.res, 200, { id: b.id, name: b.name, items: b.movies.map((m) => rowOut(m, c.user.id)) });
});
