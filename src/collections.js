import { cfg, md5 } from './config.js';
import { db } from './db.js';
import { posterOf } from './dto.js';
import { num } from './http.js';

// ---------- Collecties (BoxSets) ----------
// Net als Jellyfin: films die bij dezelfde TMDB-collectie horen vormen samen een BoxSet, zodra je er minimaal twee hebt.
// Er is niets opgeslagen; de groepen worden uit de films zelf afgeleid. Apps zien ze in een eigen weergave "Collecties".

export const BOXSETS_VIEW = md5('view:boxsets');

export function boxsets() {
  const rows = db
    .prepare("SELECT * FROM items WHERE type = 'Movie' AND json_extract(extra, '$.collection.id') IS NOT NULL ORDER BY year, sort_name")
    .all();
  const groups = new Map();
  for (const r of rows) {
    const col = JSON.parse(r.extra).collection;
    if (!groups.has(col.id)) groups.set(col.id, { id: md5('boxset:' + col.id), tmdbId: col.id, name: col.name, movies: [] });
    groups.get(col.id).movies.push(r);
  }
  return [...groups.values()].filter((g) => g.movies.length > 1).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

export const boxsetById = (id) => boxsets().find((b) => b.id === id) || null;

const DAY0 = '1970-01-01T00:00:00.0000000Z';

export function boxsetsViewDto() {
  return {
    Name: 'Collecties', ServerId: cfg.serverId, Id: BOXSETS_VIEW, Etag: md5(BOXSETS_VIEW), DateCreated: DAY0, CanDelete: false, CanDownload: false,
    SortName: 'collecties', Type: 'CollectionFolder', CollectionType: 'boxsets', IsFolder: true, ParentId: '', LocationType: 'FileSystem',
    ImageTags: {}, BackdropImageTags: [], ImageBlurHashes: {},
    UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: BOXSETS_VIEW },
  };
}

export function boxsetPoster(b) {
  for (const m of b.movies) {
    const p = posterOf(m);
    if (p) return p;
  }
  return null;
}

export function boxsetDto(b) {
  const poster = boxsetPoster(b);
  return {
    Name: b.name, ServerId: cfg.serverId, Id: b.id, Etag: md5(b.id + b.movies.length), DateCreated: DAY0, CanDelete: false, CanDownload: false,
    SortName: b.name.toLowerCase(), Type: 'BoxSet', IsFolder: true, ParentId: BOXSETS_VIEW, LocationType: 'FileSystem',
    ChildCount: b.movies.length, ProviderIds: { Tmdb: String(b.tmdbId) },
    ImageTags: poster ? { Primary: md5('box' + b.id + poster) } : {}, BackdropImageTags: [], ImageBlurHashes: {},
    UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: b.id, ItemId: b.id },
  };
}

// Lijst van BoxSets voor een verzoek aan /Items (zoekterm, sortering en begrenzing zoals bij gewone lijsten)
export function boxsetList(q) {
  let list = boxsets();
  const term = (q.searchterm || '').toLowerCase();
  if (term) list = list.filter((b) => b.name.toLowerCase().includes(term));
  if (/desc/i.test(q.sortorder || '')) list.reverse();
  const start = Math.max(0, num(q.startindex));
  const limit = num(q.limit, list.length);
  return { Items: list.slice(start, start + limit).map(boxsetDto), TotalRecordCount: list.length, StartIndex: start };
}
