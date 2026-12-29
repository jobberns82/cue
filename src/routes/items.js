import { cfg, md5, normId, TICKS } from '../config.js';
import { db, itemById } from '../db.js';
import { libraries, requestScan } from '../scanner.js';
import { introOf } from '../intro.js';
import { segmentsOf } from '../segments.js';
import { itemDto, listContext, libraryDto, nameItemDto, findLibrary, posterOf } from '../dto.js';
import { index as peopleIndex, namesOfIds } from '../people.js';
import { allStreams, subtitleBuffer } from '../subs.js';
import { route, send, num, likeText } from '../http.js';
import { BOXSETS_VIEW, boxsets, boxsetById, boxsetsViewDto, boxsetDto, boxsetList } from '../collections.js';

// ---------- Bibliotheken en items ----------

const viewsList = (c) => {
  const Items = libraries.map(libraryDto);
  if (boxsets().length) Items.push(boxsetsViewDto());
  send(c.res, 200, { Items, TotalRecordCount: Items.length, StartIndex: 0 });
};
route('GET', /^\/userviews$/, viewsList);
route('GET', /^\/users\/[0-9a-f-]+\/views$/, viewsList);
route('GET', /^\/library\/virtualfolders$/, (c) =>
  send(c.res, 200, libraries.map((l) => ({ Name: l.name, Locations: l.paths, CollectionType: l.kind, ItemId: l.id, LibraryOptions: {} }))),
);
route('POST', /^\/library\/refresh$/, (c) => {
  if (!c.user.admin) return send(c.res, 403, { Message: 'Alleen voor beheerders' });
  requestScan();
  send(c.res, 204, '');
});

const SORT = {
  sortname: 'i.sort_name', name: 'i.sort_name', datecreated: 'i.added', datelastcontentadded: 'i.added',
  productionyear: 'i.year', premieredate: 'i.year', runtime: 'i.runtime_ticks', random: 'RANDOM()',
  dateplayed: 'u.last_played', indexnumber: 'i.episode', parentindexnumber: 'i.season',
};
const VIDEO_TYPES = ['Movie', 'Episode'];

function listItems(user, q, extra = {}) {
  const where = [];
  const args = [user.id];
  const parent = normId(q.parentid || extra.parentId);
  const recursive = String(q.recursive).toLowerCase() === 'true';
  if (parent) {
    if (recursive) {
      where.push('(i.parent_id = ? OR i.library_id = ? OR i.series_id = ? OR i.season_id = ?)');
      args.push(parent, parent, parent, parent);
    } else {
      where.push('i.parent_id = ?');
      args.push(parent);
    }
  }
  const types = (q.includeitemtypes || '').split(',').filter(Boolean);
  if (q.mediatypes && /video/i.test(q.mediatypes)) types.push(...VIDEO_TYPES);
  if (extra.types) types.push(...extra.types);
  if (types.length) {
    where.push(`i.type IN (${types.map(() => '?').join(',')})`);
    args.push(...types);
  }
  const excl = (q.excludeitemtypes || '').split(',').filter(Boolean);
  if (excl.length) {
    where.push(`i.type NOT IN (${excl.map(() => '?').join(',')})`);
    args.push(...excl);
  }
  const ids = (q.ids || '').split(',').map(normId).filter(Boolean);
  if (ids.length) {
    where.push(`i.id IN (${ids.map(() => '?').join(',')})`);
    args.push(...ids);
  }
  if (q.seriesid) {
    where.push('i.series_id = ?');
    args.push(normId(q.seriesid));
  }
  if (q.seasonid) {
    where.push('i.season_id = ?');
    args.push(normId(q.seasonid));
  }
  if (q.parentindexnumber) {
    where.push('i.season = ?');
    args.push(num(q.parentindexnumber));
  }
  const term = q.searchterm || q.namestartswith;
  if (term) {
    where.push("i.name LIKE ? ESCAPE '\\'");
    args.push(q.namestartswith ? `${likeText(term)}%` : `%${likeText(term)}%`);
  }
  if (q.years) {
    const years = q.years.split(',').map(Number).filter(Boolean);
    if (years.length) {
      where.push(`i.year IN (${years.map(() => '?').join(',')})`);
      args.push(...years);
    }
  }
  const filters = (q.filters || '').split(',');
  if (filters.includes('IsPlayed')) where.push('u.played = 1');
  if (filters.includes('IsUnplayed')) where.push('(u.played IS NULL OR u.played = 0)');
  if (filters.includes('IsFavorite') || q.isfavorite === 'true') where.push('u.favorite = 1');
  if (filters.includes('IsResumable')) where.push('u.position > 0 AND (u.played IS NULL OR u.played = 0)');
  if (q.isplayed === 'true') where.push('u.played = 1');
  if (q.isplayed === 'false') where.push('(u.played IS NULL OR u.played = 0)');
  if (q.mincommunityrating) {
    where.push('i.rating >= ?');
    args.push(num(q.mincommunityrating));
  }
  const anyOf = (list, sql) => {
    if (!list.length) return;
    where.push(sql(list.map(() => '?').join(',')));
    args.push(...list);
  };
  const split = (v) => String(v || '').split('|').map((x) => x.trim()).filter(Boolean);
  anyOf([...split(q.genres), ...namesOfIds(q.genreids)], (ph) => `EXISTS (SELECT 1 FROM json_each(COALESCE(i.genres, '[]')) WHERE value IN (${ph}))`);
  anyOf([...split(q.studios), ...namesOfIds(q.studioids)], (ph) => `EXISTS (SELECT 1 FROM json_each(COALESCE(json_extract(i.extra, '$.studios'), '[]')) WHERE value IN (${ph}))`);
  anyOf(split(q.officialratings), (ph) => `json_extract(i.extra, '$.cert') IN (${ph})`);
  const people = [...split(q.persons), ...namesOfIds(q.personids)];
  if (people.length) {
    const ph = people.map(() => '?').join(',');
    where.push(`(EXISTS (SELECT 1 FROM json_each(COALESCE(json_extract(i.extra, '$.cast'), '[]')) c WHERE json_extract(c.value, '$.name') IN (${ph}))
      OR EXISTS (SELECT 1 FROM json_each(COALESCE(json_extract(i.extra, '$.directors'), '[]')) WHERE value IN (${ph})))`);
    args.push(...people, ...people);
  }
  if (extra.ids) {
    where.push(`i.id IN (${extra.ids.map(() => '?').join(',') || 'NULL'})`);
    args.push(...extra.ids);
  }

  const sortKeys = (q.sortby || 'SortName').split(',').map((s) => s.toLowerCase());
  const orders = (q.sortorder || 'Ascending').split(',');
  const orderBy = sortKeys
    .map((k, idx) => {
      const col = SORT[k];
      if (!col) return null;
      const dir = /desc/i.test(orders[idx] || orders[0]) ? 'DESC' : 'ASC';
      return `${col} ${dir}`;
    })
    .filter(Boolean)
    .join(', ') || 'i.sort_name ASC';

  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const from = 'FROM items i LEFT JOIN userdata u ON u.item_id = i.id AND u.user_id = ?';
  const total = db.prepare(`SELECT COUNT(*) AS n ${from} ${whereSql}`).get(...args).n;
  const start = Math.max(0, num(q.startindex));
  const limit = num(q.limit, 100000);
  const rows = db
    .prepare(`SELECT i.* ${from} ${whereSql} ORDER BY ${orderBy}, i.id LIMIT ? OFFSET ?`)
    .all(...args, limit, start);
  const ctx = listContext(user.id);
  return { Items: rows.map((r) => itemDto(r, user.id, q.fields, ctx)), TotalRecordCount: total, StartIndex: start };
}

// Collecties: de weergave "Collecties" en een BoxSet zijn zelf geen rijen in de database
function listAny(user, q) {
  const parent = normId(q.parentid);
  const types = (q.includeitemtypes || '').split(',').filter(Boolean);
  if (parent === BOXSETS_VIEW || (!parent && types.length && types.every((t) => t === 'BoxSet'))) return boxsetList(q);
  const box = parent && boxsetById(parent);
  if (box) {
    return listItems(user, { ...q, parentid: '', sortby: q.sortby || 'ProductionYear,SortName' }, { ids: box.movies.map((m) => m.id) });
  }
  return listItems(user, q);
}
route('GET', /^\/items$/, (c) => send(c.res, 200, listAny(c.user, c.q)));
route('GET', /^\/users\/[0-9a-f-]+\/items$/, (c) => send(c.res, 200, listAny(c.user, c.q)));

const rootDto = () => ({
  Name: 'Media', ServerId: cfg.serverId, Id: md5('root'), Type: 'UserRootFolder', IsFolder: true, ParentId: '',
  ImageTags: {}, BackdropImageTags: [], UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: 'root' },
});

function getItem(c, id) {
  id = normId(id);
  if (id === md5('root')) return send(c.res, 200, rootDto());
  const lib = findLibrary(id);
  if (lib) return send(c.res, 200, libraryDto(lib));
  if (id === BOXSETS_VIEW) return send(c.res, 200, boxsetsViewDto());
  const box = boxsetById(id);
  if (box) return send(c.res, 200, boxsetDto(box));
  const row = itemById(id);
  if (!row) {
    const e = nameEntry(id);
    return e ? send(c.res, 200, nameItemDto(e.entry, e.type, c.user.id)) : send(c.res, 404, { Message: 'Item niet gevonden' });
  }
  send(c.res, 200, itemDto(row, c.user.id, true));
}
route('GET', /^\/(?:users\/[0-9a-f-]+\/)?items\/root$/, (c) => send(c.res, 200, rootDto()));
// Intro en aftiteling overslaan: Jellyfin 10.10 MediaSegments (Intro en Outro) en het formaat van de Intro Skipper-plug-in
route('GET', /^\/mediasegments\/([0-9a-f-]+)$/, (c) => {
  const id = c.m[1];
  const items = segmentsOf(id).map((s) => ({ Id: md5(`${id}:${s.kind}`), ItemId: id, Type: s.kind, StartTicks: Math.round(s.start_s * TICKS), EndTicks: Math.round(s.end_s * TICKS) }));
  send(c.res, 200, { Items: items, TotalRecordCount: items.length, StartIndex: 0 });
});
route('GET', /^\/episode\/([0-9a-f-]+)\/introtimestamps(?:\/v1)?$/, (c) => {
  const i = introOf(c.m[1]);
  if (!i) return send(c.res, 404, { Message: 'Geen intro gevonden' });
  send(c.res, 200, { EpisodeId: c.m[1], Valid: true, IntroStart: i.start_s, IntroEnd: i.end_s, ShowSkipPromptAt: Math.max(0, i.start_s - 5), HideSkipPromptAt: i.end_s - 2 });
});
route('GET', /^\/items\/([0-9a-f-]+)$/, (c) => getItem(c, c.m[1]));
route('GET', /^\/users\/[0-9a-f-]+\/items\/([0-9a-f-]+)$/, (c) => getItem(c, c.m[1]));

// Lege lijsten voor schermen die clients verwachten
const emptyList = (c) => send(c.res, 200, { Items: [], TotalRecordCount: 0, StartIndex: 0 });
route('GET', /^\/items\/[0-9a-f-]+\/(similar|specialfeatures|thememedia|themesongs|themevideos|localtrailers|intros)$/, emptyList);
route('GET', /^\/users\/[0-9a-f-]+\/items\/[0-9a-f-]+\/(specialfeatures|localtrailers|intros)$/, (c) => send(c.res, 200, []));
route('GET', /^\/(artists|musicgenres|collections|playlists)$/, emptyList);

// Genres, studio's en personen, afgeleid uit de items (zie people.js)
const NAME_KINDS = { genres: ['genres', 'Genre'], studios: ['studios', 'Studio'], persons: ['persons', 'Person'] };
export function nameEntry(id) {
  const idx = peopleIndex();
  const entry = idx.byId.get(id);
  if (!entry) return null;
  for (const [key, type] of [['persons', 'Person'], ['studios', 'Studio'], ['genres', 'Genre']]) if (idx[key].get(entry.name) === entry) return { entry, type };
  return null;
}
function nameList(c, kind) {
  const [key, type] = NAME_KINDS[kind];
  let list = [...peopleIndex()[key].values()];
  const parent = normId(c.q.parentid);
  if (parent) list = list.filter((e) => e.libs.has(parent));
  const types = (c.q.includeitemtypes || '').split(',').filter(Boolean);
  if (types.length) list = list.filter((e) => (types.includes('Movie') && e.movies) || (types.includes('Series') && e.series) || !types.some((t) => t === 'Movie' || t === 'Series'));
  const ptypes = (c.q.persontypes || '').split(',').filter(Boolean);
  if (ptypes.length && key === 'persons') list = list.filter((e) => ptypes.some((t) => e.roles.has(t)));
  const term = (c.q.searchterm || c.q.namestartswith || '').toLowerCase();
  if (term) list = list.filter((e) => (c.q.namestartswith ? e.name.toLowerCase().startsWith(term) : e.name.toLowerCase().includes(term)));
  list.sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  const start = Math.max(0, num(c.q.startindex));
  const page = list.slice(start, c.q.limit ? start + num(c.q.limit, list.length) : undefined);
  send(c.res, 200, { Items: page.map((e) => nameItemDto(e, type, c.user.id)), TotalRecordCount: list.length, StartIndex: start });
}
for (const kind of Object.keys(NAME_KINDS)) {
  route('GET', new RegExp(`^\\/${kind}$`), (c) => nameList(c, kind));
  route('GET', new RegExp(`^\\/${kind}\\/([^/]+)$`), (c) => {
    const [key, type] = NAME_KINDS[kind];
    const e = [...peopleIndex()[key].values()].find((x) => x.name.toLowerCase() === c.m[1]);
    return e ? send(c.res, 200, nameItemDto(e, type, c.user.id)) : send(c.res, 404, { Message: 'Niet gevonden' });
  });
}
// Beschikbare filterwaarden (genres, leeftijdskeuringen, jaren) voor de filterschermen van apps
function filterValues(c) {
  const parent = normId(c.q.parentid);
  const types = (c.q.includeitemtypes || '').split(',').filter(Boolean);
  const where = ["type IN ('Movie','Series')"];
  const args = [];
  if (parent) { where.push('library_id = ?'); args.push(parent); }
  if (types.length) { where.push(`type IN (${types.map(() => '?').join(',')})`); args.push(...types); }
  const rows = db.prepare(`SELECT year, genres, json_extract(extra, '$.cert') AS cert FROM items WHERE ${where.join(' AND ')}`).all(...args);
  const genres = new Set();
  const certs = new Set();
  const years = new Set();
  for (const r of rows) {
    for (const g of r.genres ? JSON.parse(r.genres) : []) genres.add(g);
    if (r.cert) certs.add(r.cert);
    if (r.year) years.add(r.year);
  }
  return { genres: [...genres].sort((a, b) => a.localeCompare(b, 'nl')), certs: [...certs].sort(), years: [...years].sort((a, b) => b - a) };
}
route('GET', /^\/items\/filters$/, (c) => {
  const f = filterValues(c);
  send(c.res, 200, { Genres: f.genres, Tags: [], OfficialRatings: f.certs, Years: f.years });
});
route('GET', /^\/items\/filters2$/, (c) => {
  const f = filterValues(c);
  send(c.res, 200, { Genres: f.genres.map((n) => ({ Name: n, Id: peopleIndex().genres.get(n)?.id })), Tags: [] });
});
route('GET', /^\/items\/[0-9a-f-]+\/ancestors$/, (c) => send(c.res, 200, []));

// Zoeken: de zoekbalk van veel apps gebruikt dit in plaats van /Items?searchTerm
route('GET', /^\/search\/hints$/, (c) => {
  const term = (c.q.searchterm || '').trim();
  if (!term) return send(c.res, 200, { SearchHints: [], TotalRecordCount: 0 });
  const limit = Math.min(100, num(c.q.limit, 20));
  const types = (c.q.includeitemtypes || '').split(',').filter(Boolean);
  const wantsItems = !types.length || types.some((t) => ['Movie', 'Series', 'Episode'].includes(t));
  const wantsPeople = (!types.length || types.includes('Person')) && !/video/i.test(c.q.mediatypes || '');
  const like = `%${likeText(term)}%`;
  const hints = [];
  if (wantsItems) {
    const kinds = types.length ? types.filter((t) => ['Movie', 'Series', 'Episode'].includes(t)) : ['Movie', 'Series', 'Episode'];
    const args = [like, ...kinds];
    let extra = '';
    const parent = normId(c.q.parentid);
    if (parent) { extra = 'AND library_id = ?'; args.push(parent); }
    const rows = db.prepare(`SELECT * FROM items WHERE name LIKE ? ESCAPE '\\' AND type IN (${kinds.map(() => '?').join(',')}) ${extra} ORDER BY (name LIKE ? ESCAPE '\\') DESC, sort_name LIMIT ?`).all(...args, `${likeText(term)}%`, limit);
    for (const r of rows) {
      const series = r.type === 'Episode' ? itemById(r.series_id)?.name : undefined;
      hints.push({
        ItemId: r.id, Id: r.id, Name: r.name, MatchedTerm: term, IndexNumber: r.episode || undefined, ParentIndexNumber: r.season || undefined,
        ProductionYear: r.year || undefined, PrimaryImageTag: posterOf(r) ? md5('img' + r.id + posterOf(r)) : undefined, Type: r.type,
        IsFolder: r.type === 'Series', RunTimeTicks: r.runtime_ticks || undefined, MediaType: r.type === 'Series' ? '' : 'Video',
        Series: series, SeriesId: r.type === 'Episode' ? r.series_id : undefined,
      });
    }
  }
  if (wantsPeople) {
    const t = term.toLowerCase();
    for (const e of peopleIndex().persons.values()) {
      if (e.name.toLowerCase().includes(t)) hints.push({ ItemId: e.id, Id: e.id, Name: e.name, MatchedTerm: term, Type: 'Person', IsFolder: false, MediaType: '', PrimaryImageTag: e.photo ? md5('pimg' + e.photo) : undefined });
    }
  }
  const out = hints.slice(0, limit);
  send(c.res, 200, { SearchHints: out, TotalRecordCount: hints.length });
});

// Ondertitels per stream, in het formaat dat de app vraagt (vtt, srt of ass)
route('GET', /^\/videos\/([0-9a-f-]+)\/[0-9a-f-]+\/subtitles\/(\d+)(?:\/\d+)?\/stream(?:\.(\w+))?$/, async (c) => {
  const row = itemById(c.m[1]);
  if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
  const sub = allStreams(row).find((x) => x.Type === 'Subtitle' && x.Index === Number(c.m[2]));
  const ext = c.m[3] || 'vtt';
  const buf = await subtitleBuffer(row, sub, ext);
  if (!buf) return send(c.res, 404, { Message: 'Ondertitel niet beschikbaar' });
  c.res.writeHead(200, { 'Content-Type': ext === 'vtt' ? 'text/vtt; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'private, max-age=3600', 'Access-Control-Allow-Origin': '*' });
  c.res.end(buf);
});

// Onderdelen die CUE niet heeft: een nette, lege of uitgeschakelde melding in plaats van een foutpagina
route('GET', /^\/livetv\/(info|programs|channels|recordings|timers|seriestimers|guideinfo)$/, (c) =>
  c.m[1] === 'info'
    ? send(c.res, 200, { Services: [], IsEnabled: false, EnabledUsers: [] })
    : send(c.res, 200, { Items: [], TotalRecordCount: 0, StartIndex: 0 }),
);
route('GET', /^\/(syncplay\/list|devices|sessions\/.*|auth\/keys|packages|notifications\/summary|system\/activitylog\/entries|startup\/configuration|environment\/.*)$/, (c) => send(c.res, 200, c.m[1] === 'devices' || c.m[1].startsWith('syncplay') ? { Items: [], TotalRecordCount: 0, StartIndex: 0 } : []));
route('GET', /^\/(socket|embywebsocket)$/, (c) => send(c.res, 501, { Message: 'WebSocket wordt niet ondersteund; de app valt terug op periodiek verversen' }));
route('POST', /^\/(users\/[0-9a-f-]+\/(configuration|policy)|users\/configuration|sessions\/viewing)$/, (c) => send(c.res, 204, ''));
route('GET', /^\/(shows\/upcoming|movies\/recommendations|items\/suggestions|suggestions)$/, (c) =>
  c.m[1] === 'movies/recommendations' ? send(c.res, 200, []) : send(c.res, 200, { Items: [], TotalRecordCount: 0, StartIndex: 0 }),
);
