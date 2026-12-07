// Metadata van TMDB: posters, achtergronden, samenvatting, genres en beoordeling.
// De sleutel stel je in bij Instellingen. Zonder sleutel doet dit niets.
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
import { db, getSetting } from './db.js';
import { libMeta, scanHooks } from './scanner.js';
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

export async function refreshMetadata({ force = false } = {}) {
  if (metaState.running) return { skipped: true };
  if (!getKey()) return { noKey: true };
  metaState.running = true;
  Object.assign(metaState, { done: 0, found: 0, missing: 0, error: null });
  try {
    const cutoff = Date.now() - RETRY_AFTER;
    const rows = db
      .prepare(
        `SELECT id, type, COALESCE(file_name, name) AS name, year, library_id, nfo_title, nfo_overview, image_path FROM items
         WHERE type IN ('Movie','Series') ${force ? '' : 'AND tmdb_id IS NULL AND (meta_at IS NULL OR meta_at < ?)'} ORDER BY name`,
      )
      .all(...(force ? [] : [cutoff]))
      .filter((r) => {
        const mode = libMeta(r.library_id);
        if (mode === 'local') return false;
        // Lokaal eerst: alleen zoeken als er lokaal iets ontbreekt
        if (mode === 'both' && r.nfo_title && r.nfo_overview && r.image_path) return false;
        return true;
      });
    metaState.total = rows.length;
    if (!rows.length) return { total: 0 };
    const genres = await genreMap();
    const set = db.prepare(
      `UPDATE items SET tmdb_id=?, tmdb_title=?, tmdb_orig=?, tmdb_overview=?, tmdb_genres=?, tmdb_rating=?, tmdb_poster=?, tmdb_backdrop=?, meta_at=? WHERE id=?`,
    );
    const miss = db.prepare('UPDATE items SET meta_at=? WHERE id=?');
    for (const row of rows) {
      const isMovie = row.type === 'Movie';
      const kind = isMovie ? 'movie' : 'tv';
      try {
        const q = { query: row.name, language: 'nl-NL', include_adult: 'false' };
        if (row.year) q[isMovie ? 'year' : 'first_air_date_year'] = row.year;
        let res = await tmdb(`/search/${kind}`, q);
        let hit = pick(res.results || [], row.name, row.year, isMovie);
        if (!hit && row.year) {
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
          const poster = await download('w500', hit.poster_path, `${kind}-${hit.id}-p.jpg`);
          const back = await download('w1280', hit.backdrop_path, `${kind}-${hit.id}-b.jpg`);
          const names = (hit.genre_ids || []).map((g) => genres.get(`${kind}:${g}`)).filter(Boolean);
          set.run(hit.id, (isMovie ? hit.title : hit.name) || null, (isMovie ? hit.original_title : hit.original_name) || null, hit.overview || null, names.length ? JSON.stringify(names) : null, hit.vote_average || null, poster, back, Date.now(), row.id);
          metaState.found++;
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

// Na elke scan nieuwe titels aanvullen
scanHooks.push(() => {
  if (getKey()) refreshMetadata().catch((e) => console.error('[meta]', e));
});
