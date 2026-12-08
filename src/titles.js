// De keuze welke titel, samenvatting en genres we tonen.
import { db, getSetting } from './db.js';
import { libraries, scanHooks, sortName } from './scanner.js';

export const getTitleMode = () => {
  const m = getSetting('titleMode');
  return ['nl', 'original', 'file'].includes(m) ? m : 'nl';
};

// Bepaalt per titel wat we tonen, volgens de keuze per bibliotheek en de titelvoorkeur
export function applyMeta() {
  const titleModeGlobal = getTitleMode();
  db.exec('UPDATE items SET file_name = name WHERE file_name IS NULL');
  const rows = db.prepare("SELECT * FROM items WHERE type IN ('Movie','Series')").all();
  const upd = db.prepare('UPDATE items SET name=?, sort_name=?, disp_name=?, disp_sort=?, overview=?, genres=?, rating=?, extra=? WHERE id=?');
  const tmodes = new Map(libraries.map((l) => [l.id, l.titleMode || titleModeGlobal]));
  const tmdbOn = new Map(libraries.map((l) => [l.id, l.meta !== 'off']));
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const titleMode = tmodes.get(r.library_id) || titleModeGlobal;
      const tm = tmdbOn.get(r.library_id) !== false;
      let title = r.file_name;
      if (titleMode === 'nl') title = (tm && r.tmdb_title) || r.file_name;
      else if (titleMode === 'original') title = (tm && (r.tmdb_orig || r.tmdb_title)) || r.file_name;
      const overview = (tm && r.tmdb_overview) || null;
      const genres = (tm && r.tmdb_genres) || null;
      const rating = (tm && r.tmdb_rating) || null;
      // Regie, acteurs, logo, trailer, leeftijd en talen komen van TMDB
      const tj = tm && r.tmdb_json ? JSON.parse(r.tmdb_json) : {};
      const extra = tj.cast?.length || tj.directors?.length || tj.logo || tj.trailer || tj.cert || tj.tagline || tj.studios?.length
        ? JSON.stringify({
            tagline: tj.tagline || null,
            studios: tj.studios || [],
            directors: tj.directors || [],
            cast: tj.cast || [],
            cert: tj.cert || null,
            langs: tj.langs || [],
            logo: tj.logo || null,
            trailer: tj.trailer || null,
            runtime: tj.runtime || null,
            recs: tj.recs || [],
            collection: tj.collection || null,
          })
        : null;
      const sort = sortName(title);
      if (title !== r.name || sort !== r.sort_name || overview !== r.overview || genres !== r.genres || rating !== r.rating || extra !== r.extra) {
        upd.run(title, sort, title, sort, overview, genres, rating, extra, r.id);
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
    applyMeta();
  } catch (e) {
    console.error('[meta]', e);
  }
});
