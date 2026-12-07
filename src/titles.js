// Lokale informatie (NFO-bestanden) en de keuze welke titel, samenvatting en genres we tonen.
import fs from 'node:fs';
import path from 'node:path';
import { db, getSetting } from './db.js';
import { libraries, libMeta, scanHooks, sortName } from './scanner.js';

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .trim();

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) || null : null;
}

export function parseNfo(xml) {
  const genres = [...xml.matchAll(/<genre(?:\s[^>]*)?>([\s\S]*?)<\/genre>/gi)].map((m) => decode(m[1])).filter(Boolean);
  const ratingText = tag(xml, 'rating') && !/</.test(tag(xml, 'rating')) ? tag(xml, 'rating') : tag(xml, 'value');
  const rating = Number(String(ratingText || '').replace(',', '.'));
  return {
    title: tag(xml, 'title'),
    orig: tag(xml, 'originaltitle'),
    overview: tag(xml, 'plot') || tag(xml, 'outline'),
    genres: [...new Set(genres)],
    rating: Number.isFinite(rating) && rating > 0 ? rating : null,
  };
}

function nfoFile(row) {
  if (row.type === 'Series') {
    const f = path.join(row.path, 'tvshow.nfo');
    return fs.existsSync(f) ? f : null;
  }
  const dir = path.dirname(row.path);
  const base = path.basename(row.path, path.extname(row.path));
  for (const n of [`${base}.nfo`, 'movie.nfo']) {
    const f = path.join(dir, n);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

// Leest NFO-bestanden en onthoudt de wijzigingstijd, zodat een volgende scan alleen wijzigingen oppakt
export function refreshLocal() {
  const rows = db.prepare("SELECT id, type, path, library_id, nfo_mtime FROM items WHERE type IN ('Movie','Series')").all();
  const clear = db.prepare('UPDATE items SET nfo_title=NULL, nfo_orig=NULL, nfo_overview=NULL, nfo_genres=NULL, nfo_rating=NULL, nfo_mtime=NULL WHERE id=?');
  const set = db.prepare('UPDATE items SET nfo_title=?, nfo_orig=?, nfo_overview=?, nfo_genres=?, nfo_rating=?, nfo_mtime=? WHERE id=?');
  let read = 0;
  db.exec('BEGIN');
  try {
    for (const row of rows) {
      if (libMeta(row.library_id) === 'online') {
        if (row.nfo_mtime != null) clear.run(row.id);
        continue;
      }
      const file = nfoFile(row);
      if (!file) {
        if (row.nfo_mtime != null) clear.run(row.id);
        continue;
      }
      const mtime = Math.round(fs.statSync(file).mtimeMs);
      if (mtime === row.nfo_mtime) continue;
      try {
        const n = parseNfo(fs.readFileSync(file, 'utf8'));
        set.run(n.title, n.orig, n.overview, n.genres.length ? JSON.stringify(n.genres) : null, n.rating, mtime, row.id);
        read++;
      } catch (e) {
        console.warn(`[meta] NFO niet te lezen: ${file}`);
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  if (read) console.log(`[meta] ${read} lokale NFO-bestanden ingelezen`);
}

export const getTitleMode = () => {
  const m = getSetting('titleMode');
  return ['nl', 'original', 'file'].includes(m) ? m : 'nl';
};

// Bepaalt per titel wat we tonen, volgens de keuze per bibliotheek en de titelvoorkeur
export function applyMeta() {
  const titleMode = getTitleMode();
  db.exec('UPDATE items SET file_name = name WHERE file_name IS NULL');
  const rows = db.prepare("SELECT * FROM items WHERE type IN ('Movie','Series')").all();
  const upd = db.prepare('UPDATE items SET name=?, sort_name=?, disp_name=?, disp_sort=?, overview=?, genres=?, rating=? WHERE id=?');
  const modes = new Map(libraries.map((l) => [l.id, l.meta || 'both']));
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const mode = modes.get(r.library_id) || 'both';
      const nfo = mode !== 'online';
      const tm = mode !== 'local';
      let title = r.file_name;
      if (titleMode === 'nl') title = (nfo && r.nfo_title) || (tm && r.tmdb_title) || r.file_name;
      else if (titleMode === 'original') {
        title = (nfo && r.nfo_orig) || (tm && r.tmdb_orig) || (nfo && r.nfo_title) || (tm && r.tmdb_title) || r.file_name;
      }
      const overview = (nfo && r.nfo_overview) || (tm && r.tmdb_overview) || null;
      const genres = (nfo && r.nfo_genres) || (tm && r.tmdb_genres) || null;
      const rating = (nfo && r.nfo_rating) || (tm && r.tmdb_rating) || null;
      const sort = sortName(title);
      if (title !== r.name || sort !== r.sort_name || overview !== r.overview || genres !== r.genres || rating !== r.rating) {
        upd.run(title, sort, title, sort, overview, genres, rating, r.id);
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

scanHooks.push(() => {
  try {
    refreshLocal();
    applyMeta();
  } catch (e) {
    console.error('[meta]', e);
  }
});
