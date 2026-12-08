// Genres, acteurs, regisseurs en studio's als doorbladerbare lijsten, zoals Jellyfin ze aanbiedt.
// De gegevens komen uit de items zelf (genres en TMDB-gegevens); de lijsten worden kort onthouden.
import { db } from './db.js';
import { md5 } from './config.js';

export const genreId = (name) => md5('genre' + name);
export const personId = (name) => md5('person' + name);
export const studioId = (name) => md5('studio' + name);

let memo = null;
const TTL = 30_000;

function build() {
  const persons = new Map();
  const studios = new Map();
  const genres = new Map();
  const bump = (map, name, base, row, role) => {
    let e = map.get(name);
    if (!e) map.set(name, (e = { name, id: base(name), movies: 0, series: 0, libs: new Set(), roles: new Set(), photo: null, tmdb: null }));
    if (row.type === 'Movie') e.movies++;
    else e.series++;
    e.libs.add(row.library_id);
    if (role) e.roles.add(role);
    return e;
  };
  const rows = db.prepare("SELECT id, type, library_id, genres, extra FROM items WHERE type IN ('Movie','Series')").all();
  for (const r of rows) {
    const x = r.extra ? JSON.parse(r.extra) : {};
    for (const g of r.genres ? JSON.parse(r.genres) : []) bump(genres, g, genreId, r);
    for (const s of x.studios || []) bump(studios, s, studioId, r);
    for (const a of x.cast || []) {
      if (!a.name) continue;
      const e = bump(persons, a.name, personId, r, 'Actor');
      e.photo = e.photo || a.photo;
      e.tmdb = e.tmdb || a.id;
    }
    for (const d of x.directors || []) bump(persons, d, personId, r, 'Director');
  }
  const byId = new Map();
  for (const map of [persons, studios, genres]) for (const e of map.values()) byId.set(e.id, e);
  return { persons, studios, genres, byId };
}

export function index() {
  if (!memo || Date.now() - memo.t > TTL) memo = { t: Date.now(), ...build() };
  return memo;
}

// Naam bij een id (genre, persoon of studio)
export const nameOfId = (id) => index().byId.get(id)?.name || null;
export const namesOfIds = (csv) => String(csv || '').split(/[,|]/).map((s) => s.trim().replace(/-/g, '').toLowerCase()).filter(Boolean).map(nameOfId).filter(Boolean);

export function resetPeople() {
  memo = null;
}
