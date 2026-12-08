// Metadata van TMDB: posters, achtergronden, samenvatting, genres en beoordeling.
// De sleutel stel je in bij Instellingen. Zonder sleutel doet dit niets.
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
import { db, getSetting } from './db.js';
import { useTmdb, scanHooks } from './scanner.js';
import { applyMeta } from './titles.js';

const API = process.env.TMDB_BASE || 'https://api.themoviedb.org/3';
const IMG = process.env.TMDB_IMAGE_BASE || 'https://image.tmdb.org/t/p';
const RETRY_AFTER = 7 * 86400_000; // niet gevonden: na een week opnieuw proberen
const dir = path.join(cfg.dataDir, 'cache', 'tmdb');
fs.mkdirSync(dir, { recursive: true });

export const metaState = { running: false, done: 0, total: 0, found: 0, missing: 0, error: null, finishedAt: null };

export const getKey = () => (getSetting('tmdbKey') || process.env.TMDB_API_KEY || '').trim();

async function tmdb(pathname, params = {}) {
  const key = getKey();
  const url = new URL(API + pathname);
  const headers = { Accept: 'application/json' };
  // Een v4-token begint met eyJ en gaat in een header, een v3-sleutel in de URL
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set('api_key', key);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) throw new Error('TMDB wijst de sleutel af. Controleer of je hem goed hebt gekopieerd.');
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 2000));
    return tmdb(pathname, params);
  }
  if (!res.ok) throw new Error(`TMDB gaf fout ${res.status}`);
  return res.json();
}

async function download(size, filePath, name) {
  if (!filePath) return null;
  const out = path.join(dir, name);
  if (fs.existsSync(out)) return out;
  const res = await fetch(`${IMG}/${size}${filePath}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) return null;
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return out;
}

const SIZES = ['w92', 'w154', 'w185', 'w342', 'w500', 'w780', 'w1280', 'original'];

// Afbeelding van TMDB (foto, logo) met een kopie op schijf, voor het beheerscherm
export async function cachedImage(size, p) {
  if (!/^\/[A-Za-z0-9_-]{5,60}\.(jpg|png)$/.test(String(p)) || !SIZES.includes(size)) return null;
  try {
    return await download(size, p, `x-${size}-${p.slice(1)}`);
  } catch {
    return null;
  }
}

const REGION = 'NL';
// Verhoog dit als er meer uit TMDB wordt bewaard; bestaande titels worden dan één keer opnieuw opgehaald
const JSON_VERSION = 3;

// Haalt uit het TMDB-antwoord alleen op wat we tonen: regie, acteurs, logo, trailer, leeftijd en taal
function compact(isMovie, d) {
  const directors = (isMovie ? (d.credits?.crew || []).filter((c) => c.job === 'Director') : d.created_by || []).map((c) => c.name).filter(Boolean);
  const cast = (d.credits?.cast || []).slice(0, 16).map((c) => ({ id: c.id, name: c.name, role: c.character || null, photo: c.profile_path || null }));
  let cert = '';
  if (isMovie) {
    const nl = (d.release_dates?.results || []).find((r) => r.iso_3166_1 === REGION);
    cert = ((nl && nl.release_dates) || []).map((x) => x.certification).find(Boolean) || '';
  } else {
    cert = ((d.content_ratings?.results || []).find((r) => r.iso_3166_1 === REGION) || {}).rating || '';
  }
  // Logo: liefst Nederlands, dan Engels, dan zonder taal; hoogste waardering eerst
  const logos = (d.images?.logos || []).filter((x) => x.file_path && !x.file_path.endsWith('.svg'));
  let logo = null;
  for (const t of ['nl', 'en', null]) {
    const m = logos.filter((x) => (x.iso_639_1 || null) === t).sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
    if (m.length) {
      logo = m[0].file_path;
      break;
    }
  }
  const vids = (d.videos?.results || []).filter((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.key);
  const rank = (v) => (v.iso_639_1 === 'nl' ? 0 : v.iso_639_1 === 'en' ? 1 : 2) * 2 + (v.official ? 0 : 1);
  const trailer = vids.sort((a, b) => rank(a) - rank(b))[0]?.key || null;
  const studios = [...new Set([...(isMovie ? [] : d.networks || []), ...(d.production_companies || [])].map((c) => c.name).filter(Boolean))].slice(0, 6);
  const langs = [...new Set([d.original_language, ...(d.spoken_languages || []).map((x) => x.iso_639_1)].filter((x) => x && x !== 'xx'))];
  return {
    overview: d.overview || null,
    genres: (d.genres || []).map((g) => g.name),
    json: {
      v: JSON_VERSION,
      collection: isMovie && d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name } : null,
      tagline: d.tagline || null,
      studios,
      runtime: isMovie ? d.runtime || null : (d.episode_run_time || [])[0] || null,
      langs,
      cert,
      directors,
      cast,
      logo,
      trailer,
      votes: d.vote_count || 0,
      recs: (d.recommendations?.results || []).map((r) => r.id).slice(0, 40),
    },
  };
}

async function genreMap() {
  const map = new Map();
  for (const kind of ['movie', 'tv']) {
    const r = await tmdb(`/genre/${kind}/list`, { language: 'nl-NL' });
    for (const g of r.genres || []) map.set(`${kind}:${g.id}`, g.name);
  }
  return map;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function pick(results, title, year, isMovie) {
  const dateOf = (r) => String(isMovie ? r.release_date : r.first_air_date || '').slice(0, 4);
  const titleOf = (r) => (isMovie ? r.title : r.name);
  const scored = results.map((r, i) => {
    let score = -i * 0.01;
    const names = [titleOf(r), isMovie ? r.original_title : r.original_name].map(norm);
    if (names.includes(norm(title))) score += 3;
    if (year && Number(dateOf(r)) === year) score += 2;
    else if (year && Math.abs(Number(dateOf(r)) - year) === 1) score += 1;
    return { r, score };
  });
  scored.sort((a, b) => b.score - a.score);
  // Zonder titelgelijkenis of jaar is het een gok; dan liever niets dan een verkeerde poster
  return scored[0] && scored[0].score >= 1.5 ? scored[0].r : null;
}

const SET_TMDB = `UPDATE items SET tmdb_id=?, tmdb_title=?, tmdb_orig=?, tmdb_overview=?, tmdb_genres=?, tmdb_rating=?, tmdb_poster=?, tmdb_backdrop=?, tmdb_json=?, meta_at=? WHERE id=?`;

// Haalt details van één TMDB-titel op en bewaart ze bij het item
export async function storeHit(row, hit, genres) {
  const isMovie = row.type === 'Movie';
  const kind = isMovie ? 'movie' : 'tv';
  const set = { run: (...a) => db.prepare(SET_TMDB).run(...a) };
  let raw = null;
  try {
    raw = await tmdb(`/${kind}/${hit.id}`, {
      language: 'nl-NL',
      append_to_response: `credits,recommendations,images,videos,${isMovie ? 'release_dates' : 'content_ratings'}`,
      include_image_language: 'nl,en,null',
      include_video_language: 'nl,en,null',
    });
  } catch (e) {
    if (/sleutel/.test(e.message)) throw e;
    console.warn(`[meta] details van ${row.name} niet opgehaald: ${e.message}`);
  }
  // Alleen een id (opnieuw ophalen zonder zoeken) en de details mislukken: bewaar wat er al staat
  if (!raw && hit.title === undefined && hit.name === undefined) return false;
  if (raw) hit = { ...raw, ...hit, genre_ids: hit.genre_ids || (raw.genres || []).map((g) => g.id), poster_path: hit.poster_path ?? raw.poster_path, backdrop_path: hit.backdrop_path ?? raw.backdrop_path, title: hit.title ?? raw.title, name: hit.name ?? raw.name, original_title: hit.original_title ?? raw.original_title, original_name: hit.original_name ?? raw.original_name, vote_average: hit.vote_average ?? raw.vote_average };
  const poster = await download('w500', hit.poster_path, `${kind}-${hit.id}-p.jpg`);
  const back = await download('w1280', hit.backdrop_path, `${kind}-${hit.id}-b.jpg`);
  let names = (hit.genre_ids || []).map((g) => genres.get(`${kind}:${g}`)).filter(Boolean);
  let overview = hit.overview || null;
  let json = '{}';
  if (raw) {
    const det = compact(isMovie, raw);
    if (det.genres.length) names = det.genres;
    overview = det.overview || overview;
    json = JSON.stringify(det.json);
    if (!overview) {
      try {
        const en = await tmdb(`/${kind}/${hit.id}`, { language: 'en-US' });
        overview = en.overview || null;
        if (!det.json.tagline && en.tagline) json = JSON.stringify({ ...det.json, tagline: en.tagline });
      } catch {
        // De Engelse tekst is een extra: lukt het niet, dan blijft de samenvatting leeg
      }
    }
  }
  set.run(hit.id, (isMovie ? hit.title : hit.name) || null, (isMovie ? hit.original_title : hit.original_name) || null, overview, names.length ? JSON.stringify(names) : null, hit.vote_average || null, poster, back, json, Date.now(), row.id);
}

export async function tmdbSearch(type, query, year) {
  const kind = type === 'Series' || type === 'tv' ? 'tv' : 'movie';
  const q = { query, language: 'nl-NL', include_adult: 'false' };
  if (year) q[kind === 'movie' ? 'year' : 'first_air_date_year'] = year;
  const res = await tmdb(`/search/${kind}`, q);
  return (res.results || []).slice(0, 12).map((r) => ({
    id: r.id, title: (kind === 'movie' ? r.title : r.name) || '', original: (kind === 'movie' ? r.original_title : r.original_name) || '',
    year: Number(String((kind === 'movie' ? r.release_date : r.first_air_date) || '').slice(0, 4)) || null,
    overview: r.overview || '', poster: r.poster_path || null,
  }));
}

// Alle afbeeldingen die TMDB van een titel heeft: posters en logo's met Nederlandse eerst, achtergronden op waardering
export async function tmdbImages(type, id) {
  const kind = type === 'Series' || type === 'tv' ? 'tv' : 'movie';
  const d = await tmdb(`/${kind}/${id}/images`, { include_image_language: 'nl,en,null' });
  const rank = (l) => (l === 'nl' ? 0 : l === 'en' ? 1 : l == null ? 2 : 3);
  const pick = (list, byLang, max) =>
    (list || [])
      .filter((x) => /^\/[A-Za-z0-9_-]{5,60}\.(jpg|png)$/.test(x.file_path))
      .sort((a, b) => (byLang ? rank(a.iso_639_1) - rank(b.iso_639_1) : 0) || (b.vote_average || 0) - (a.vote_average || 0))
      .slice(0, max)
      .map((x) => ({ path: x.file_path, lang: x.iso_639_1 || null, w: x.width, h: x.height }));
  return { poster: pick(d.posters, true, 40), backdrop: pick(d.backdrops, false, 30), logo: pick(d.logos, true, 30) };
}

export async function identify(row, tmdbId) {
  const genres = await genreMap();
  await storeHit(row, { id: tmdbId }, genres);
  db.prepare('UPDATE items SET tmdb_lock = 1 WHERE id = ?').run(row.id);
  if (row.type === 'Series') await refreshEpisodes({ force: true, only: row.id });
}

export async function refreshMetadata({ force = false } = {}) {
  if (metaState.running) return { skipped: true };
  if (!getKey()) return { noKey: true };
  metaState.running = true;
  Object.assign(metaState, { done: 0, found: 0, missing: 0, error: null });
  try {
    const cutoff = Date.now() - RETRY_AFTER;
    const rows = db
      .prepare(
        `SELECT id, type, COALESCE(file_name, name) AS name, year, library_id, image_path, tmdb_id, tmdb_lock,
           (tmdb_id IS NOT NULL AND tmdb_json IS NOT NULL AND COALESCE(json_extract(tmdb_json, '$.v'), 0) < ${JSON_VERSION}) AS stale FROM items
         WHERE type IN ('Movie','Series') ${force ? '' : `AND ((tmdb_id IS NULL AND (meta_at IS NULL OR meta_at < ?)) OR (tmdb_id IS NOT NULL AND tmdb_json IS NULL) OR (tmdb_id IS NOT NULL AND COALESCE(json_extract(tmdb_json, '$.v'), 0) < ${JSON_VERSION}))`} ORDER BY name`,
      )
      .all(...(force ? [] : [cutoff]))
      .filter((r) => useTmdb(r.library_id));
    metaState.total = rows.length;
    if (!rows.length) return { total: 0 };
    const genres = await genreMap();
    const set = db.prepare(
      `UPDATE items SET tmdb_id=?, tmdb_title=?, tmdb_orig=?, tmdb_overview=?, tmdb_genres=?, tmdb_rating=?, tmdb_poster=?, tmdb_backdrop=?, tmdb_json=?, meta_at=? WHERE id=?`,
    );
    const miss = db.prepare('UPDATE items SET meta_at=? WHERE id=?');
    for (const row of rows) {
      const isMovie = row.type === 'Movie';
      const kind = isMovie ? 'movie' : 'tv';
      try {
        const q = { query: row.name, language: 'nl-NL', include_adult: 'false' };
        if (row.year) q[isMovie ? 'year' : 'first_air_date_year'] = row.year;
        let hit;
        let res;
        if ((row.tmdb_lock || row.stale) && row.tmdb_id) hit = { id: row.tmdb_id };
        else {
          res = await tmdb(`/search/${kind}`, q);
          hit = pick(res.results || [], row.name, row.year, isMovie);
        }
        if (!hit && row.year && res) {
          // Het jaar in de bestandsnaam klopt niet altijd; zoek dan zonder jaar
          delete q.year;
          delete q.first_air_date_year;
          res = await tmdb(`/search/${kind}`, q);
          hit = pick(res.results || [], row.name, row.year, isMovie);
        }
        if (!hit) {
          miss.run(Date.now(), row.id);
          metaState.missing++;
        } else {
          if ((await storeHit(row, hit, genres)) === false) metaState.missing++;
          else metaState.found++;
        }
      } catch (e) {
        if (/sleutel/.test(e.message)) throw e;
        console.warn(`[meta] ${row.name}: ${e.message}`);
        metaState.missing++;
      }
      metaState.done++;
      await new Promise((r) => setTimeout(r, 120));
    }
    console.log(`[meta] klaar: ${metaState.found} gevonden, ${metaState.missing} niet gevonden`);
    return { total: rows.length };
  } catch (e) {
    metaState.error = e.message;
    console.error(`[meta] ${e.message}`);
    return { error: e.message };
  } finally {
    try { applyMeta(); } catch (e) { console.error('[meta]', e); }
    metaState.running = false;
    metaState.finishedAt = Date.now();
  }
}

// Afleveringsgegevens (titel, omschrijving, still) per seizoen van series die bij TMDB bekend zijn
export async function refreshEpisodes({ force = false, only = null } = {}) {
  if (!getKey()) return;
  const series = db.prepare("SELECT id, tmdb_id, library_id FROM items WHERE type = 'Series' AND tmdb_id IS NOT NULL").all()
    .filter((r) => !only || r.id === only)
    .filter((r) => useTmdb(r.library_id));
  const have = db.prepare('SELECT COUNT(*) AS n FROM episode_meta WHERE series_id = ? AND season = ?');
  const put = db.prepare('INSERT OR REPLACE INTO episode_meta (series_id, season, episode, name, overview, still, runtime) VALUES (?,?,?,?,?,?,?)');
  for (const sr of series) {
    const seasons = db.prepare("SELECT DISTINCT season FROM items WHERE type = 'Episode' AND series_id = ? AND season IS NOT NULL").all(sr.id).map((r) => r.season);
    for (const n of seasons) {
      const local = db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'Episode' AND series_id = ? AND season = ?").get(sr.id, n).n;
      if (!force && have.get(sr.id, n).n >= local) continue;
      try {
        const d = await tmdb(`/tv/${sr.tmdb_id}/season/${n}`, { language: 'nl-NL' });
        let en = null;
        if ((d.episodes || []).some((e) => !e.overview)) {
          try { en = await tmdb(`/tv/${sr.tmdb_id}/season/${n}`, { language: 'en-US' }); } catch { /* extra: zonder Engelse tekst blijft de samenvatting leeg */ }
        }
        for (const e of d.episodes || []) {
          const fb = en?.episodes?.find((x) => x.episode_number === e.episode_number);
          put.run(sr.id, n, e.episode_number, e.name || fb?.name || null, e.overview || fb?.overview || null, e.still_path || null, e.runtime || null);
        }
      } catch (e) {
        if (/sleutel/.test(e.message)) return;
        console.warn(`[meta] seizoen ${n} van serie ${sr.id}: ${e.message}`);
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }
}

// Na elke scan nieuwe titels aanvullen
scanHooks.push(() => {
  if (getKey()) refreshMetadata().then(() => refreshEpisodes()).catch((e) => console.error('[meta]', e));
});
