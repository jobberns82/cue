import { allStreams, isTextSub } from '../subs.js';
import { defaultStreams } from '../playprefs.js';
import fs from 'node:fs';
import path from 'node:path';
import { cfg, normId, TICKS } from '../config.js';
import { db } from '../db.js';
import { introOf } from '../intro.js';
import { segmentOf } from '../segments.js';
import { useTmdb } from '../scanner.js';
import { cachedImage, getKey, refreshMetadata, refreshEpisodes, tmdbSearch, identify, tmdbImages } from '../meta.js';
import { getUserData } from '../db.js';
import { backdropOf } from '../dto.js';
import { applyMeta } from '../titles.js';
import { send, num } from '../http.js';
import { A, fail, IMAGE_KINDS, userState, rowOut, collectionOf } from './common.js';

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

A('GET', /^\/cue\/api\/item\/([0-9a-f]+)$/, (c) => {
  const r = db
    .prepare('SELECT i.*, (SELECT name FROM items s WHERE s.id = i.series_id) AS series_name FROM items i WHERE i.id = ?')
    .get(normId(c.m[1]));
  if (!r) return fail(c, 'Item niet gevonden', 404);
  const extra = r.extra ? JSON.parse(r.extra) : {};
  const all = allStreams(r);
  const pick = defaultStreams(all);
  // Voor de webspeler: het nummer binnen de audio- en ondertitelsporen
  const ordinal = (type, index) => all.filter((x) => x.Type === type).findIndex((x) => x.Index === index);
  send(c.res, 200, {
    ...rowOut(r, c.user.id),
    container: r.container, bitrate: r.bitrate, streams: all.map((x) => (x.Type === 'Subtitle' ? { ...x, IsText: isTextSub(x) } : x)),
    defaults: { audio: ordinal('Audio', pick.audio), sub: ordinal('Subtitle', pick.sub) },
    custom: { poster: !!r.custom_poster, backdrop: !!r.custom_backdrop, logo: !!r.custom_logo }, tmdbLocked: !!r.tmdb_lock, tmdbId: r.tmdb_id || null, intro: introOf(r.id), outro: segmentOf(r.id, 'Outro'), libraryId: r.library_id, seriesId: r.series_id, extra, hasBackdrop: !!backdropOf(r),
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
A('GET', /^\/cue\/api\/series\/([0-9a-f]+)\/episodes$/, (c) => {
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
      overview: m?.overview || null,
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
A('GET', /^\/cue\/api\/tmdb-search$/, async (c) => {
  if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
  const q = String(c.q.q || '').trim();
  if (!q) return fail(c, 'Typ een titel om te zoeken');
  try {
    send(c.res, 200, { results: await tmdbSearch(c.q.type, q, num(c.q.year) || null) });
  } catch (e) {
    fail(c, e.message, 502);
  }
});
A('POST', /^\/cue\/api\/item\/([0-9a-f]+)\/identify$/, async (c) => {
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
A('PUT', /^\/cue\/api\/item\/([0-9a-f]+)\/image\/(poster|backdrop|logo)$/, (c) => saveImage(c, c.m[2], (r, dir, col) => {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(c.body.data || ''));
  if (!m) return fail(c, 'Kies een JPEG-, PNG- of WebP-afbeelding');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 200 || buf.length > 1_500_000) return fail(c, 'De afbeelding is te groot of leeg');
  const file = path.join(dir, `${r.id}-${c.m[2]}-${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
  fs.writeFileSync(file, buf);
  setImage(r, col, file);
  send(c.res, 200, { ok: true });
}));
A('GET', /^\/cue\/api\/tmdb-images$/, async (c) => {
  if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
  const id = num(c.q.id);
  if (!Number.isInteger(id) || id < 1) return fail(c, 'Onbekende titel');
  try {
    send(c.res, 200, await tmdbImages(c.q.type, id));
  } catch (e) {
    fail(c, e.message, 502);
  }
});
A('POST', /^\/cue\/api\/item\/([0-9a-f]+)\/image\/(poster|backdrop|logo)\/tmdb$/, async (c) => {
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
A('DELETE', /^\/cue\/api\/item\/([0-9a-f]+)\/image\/(poster|backdrop|logo)$/, (c) => saveImage(c, c.m[2], (r, dir, col) => {
  setImage(r, col, null);
  send(c.res, 200, { ok: true });
}));
A('GET', /^\/cue\/api\/tmdb-img$/, async (c) => {
  const file = await cachedImage(c.q.s || 'w185', c.q.p);
  if (!file) return fail(c, 'Geen afbeelding', 404);
  c.res.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'public, max-age=604800' });
  c.res.end(fs.readFileSync(file));
});
