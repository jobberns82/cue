import './log.js';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream';
import { cfg, md5, normId, TICKS } from './config.js';
import { db, itemById, ensureAdmin, checkLogin, createToken, userByToken, setUserData, getUserData, getSetting } from './db.js';
import { libraries, requestScan, seedLibraries, startScheduler } from './scanner.js';
import { registerAdmin } from './admin.js';
import { introOf } from './intro.js';
import { trickplayPlaylist, trickplaySheet } from './trickplay.js';
import { registerPlay } from './play.js';
import { registerTranscode, playbackSource } from './transcode.js';
import { libraryImage } from './libimage.js';
import { stopAll } from './sessions.js';
import { userDto, itemDto, libraryDto, nameItemDto, findLibrary, posterOf, backdropOf, episodeStill, seriesArt } from './dto.js';
import { cachedImage } from './meta.js';
import { index as peopleIndex, namesOfIds } from './people.js';
import { allStreams, subtitleBuffer } from './subs.js';

ensureAdmin();
seedLibraries();
cfg.serverName = getSetting('serverName', cfg.serverName);
cfg.scanMinutes = Number(getSetting('scanMinutes', cfg.scanMinutes));

const DEBUG = !!process.env.DEBUG;
const MIME = {
  '.mkv': 'video/x-matroska', '.mp4': 'video/mp4', '.m4v': 'video/x-m4v', '.avi': 'video/x-msvideo',
  '.mov': 'video/quicktime', '.ts': 'video/mp2t', '.webm': 'video/webm', '.wmv': 'video/x-ms-wmv',
  '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

// ---------- Router ----------

const routes = [];
function route(methods, re, handler, opts = {}) {
  routes.push({ methods: methods.split(','), re, handler, auth: opts.auth !== false });
}

function authInfo(req, q) {
  const raw = req.headers['x-emby-authorization'] || req.headers['authorization'] || '';
  const info = {};
  const body = raw.replace(/^(MediaBrowser|Emby)\s+/i, '');
  for (const m of body.matchAll(/(\w+)="?([^",]*)"?/g)) {
    try {
      info[m[1].toLowerCase()] = decodeURIComponent(m[2]);
    } catch {
      info[m[1].toLowerCase()] = m[2];
    }
  }
  info.token = info.token || req.headers['x-emby-token'] || req.headers['x-mediabrowser-token'] || q.api_key || q.apikey || '';
  return info;
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return {};
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > (req.url.startsWith('/iplay/api/restore') ? 300_000_000 : 2_000_000)) throw Object.assign(new Error('body te groot'), { status: 413 });
    chunks.push(c);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function send(res, status, body, headers = {}) {
  const isObj = body !== undefined && body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  const payload = isObj ? JSON.stringify(body) : body ?? '';
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    ...headers,
  });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      return send(res, 204, '', {
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,HEAD,OPTIONS',
        'Access-Control-Allow-Headers': '*',
      });
    }
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
    pathname = pathname.replace(/^\/emby(?=\/)/i, '');
    const lower = pathname.toLowerCase();
    const q = {};
    for (const [k, v] of url.searchParams) q[k.toLowerCase()] = v;

    for (const r of routes) {
      if (!r.methods.includes(req.method) && !(req.method === 'HEAD' && r.methods.includes('GET'))) continue;
      const m = lower.match(r.re);
      if (!m) continue;
      const info = authInfo(req, q);
      const user = userByToken(info.token);
      if (r.auth && !user) return send(res, 401, { Message: 'Niet ingelogd' });
      const body = await readBody(req);
      const c = { req, res, q, m, body, user, info, pathname };
      if (DEBUG) console.log(`[req] ${req.method} ${pathname}${url.search}`);
      return await r.handler(c);
    }
    if (DEBUG) console.log(`[404] ${req.method} ${pathname}${url.search}`);
    send(res, 404, { Message: 'Niet gevonden' });
  } catch (err) {
    if (err.status) {
      if (!res.headersSent) send(res, err.status, { Message: err.message });
      return res.end();
    }
    console.error('[500]', err);
    if (!res.headersSent) send(res, 500, { Message: 'Interne fout' });
    else res.end();
  }
});

// ---------- Publiek ----------

const publicInfo = (host) => ({
  LocalAddress: `http://${host || 'localhost:' + cfg.port}`,
  ServerName: cfg.serverName,
  Version: cfg.version,
  ProductName: 'Jellyfin Server',
  OperatingSystem: 'Linux',
  Id: cfg.serverId,
  StartupWizardCompleted: true,
});

route('GET', /^\/system\/info\/public$/, (c) => send(c.res, 200, publicInfo(c.req.headers.host)), { auth: false });
route('GET,POST', /^\/system\/ping$/, (c) => send(c.res, 200, 'Jellyfin Server'), { auth: false });
route('GET', /^\/branding\/configuration$/, (c) => send(c.res, 200, { LoginDisclaimer: '', CustomCss: '', SplashscreenEnabled: false }), { auth: false });
route('GET', /^\/branding\/css(\.css)?$/, (c) => send(c.res, 200, '', { 'Content-Type': 'text/css' }), { auth: false });
route('GET', /^\/quickconnect\/enabled$/, (c) => send(c.res, 200, false), { auth: false });
route('GET', /^\/users\/public$/, (c) => send(c.res, 200, []), { auth: false });

// Na vijf foute pogingen voor dezelfde naam moet je steeds langer wachten (2, 4, 8 seconden, tot 5 minuten),
// zodat raden van een wachtwoord geen zin heeft. Een goede poging zet de teller terug.
const failures = new Map();
const FREE_TRIES = 5;
const MAX_WAIT_MS = 300_000;

route('POST', /^\/users\/authenticatebyname$/, (c) => {
  const username = c.body.Username || c.body.username || '';
  const pw = c.body.Pw ?? c.body.pw ?? c.body.Password ?? '';
  const key = String(username).toLowerCase();
  const fail = failures.get(key);
  if (fail && fail.until > Date.now()) {
    c.res.setHeader('Retry-After', Math.ceil((fail.until - Date.now()) / 1000));
    return send(c.res, 429, { Message: 'Te veel foute pogingen, probeer het later opnieuw' });
  }
  const u = checkLogin(username, pw);
  if (!u) {
    const n = (fail?.n || 0) + 1;
    failures.set(key, { n, until: n >= FREE_TRIES ? Date.now() + Math.min(MAX_WAIT_MS, 2000 * 2 ** (n - FREE_TRIES)) : 0 });
    if (failures.size > 1000) failures.delete(failures.keys().next().value);
    return send(c.res, 401, { Message: 'Onjuiste gebruikersnaam of wachtwoord' });
  }
  failures.delete(key);
  const token = createToken(u.id, {
    deviceId: c.info.deviceid, device: c.info.device, client: c.info.client, version: c.info.version,
  });
  send(c.res, 200, {
    User: userDto(u),
    SessionInfo: {
      Id: md5(token),
      UserId: u.id,
      UserName: u.name,
      Client: c.info.client || '',
      DeviceId: c.info.deviceid || '',
      DeviceName: c.info.device || '',
      ApplicationVersion: c.info.version || '',
      ServerId: cfg.serverId,
      IsActive: true,
      SupportsRemoteControl: false,
      PlayableMediaTypes: ['Video'],
      AdditionalUsers: [],
      NowPlayingQueue: [],
      NowPlayingQueueFullItems: [],
      SupportedCommands: [],
    },
    AccessToken: token,
    ServerId: cfg.serverId,
  });
}, { auth: false });

// ---------- Systeem en gebruikers ----------

route('GET', /^\/system\/info$/, (c) =>
  send(c.res, 200, {
    ...publicInfo(c.req.headers.host),
    OperatingSystemDisplayName: `${os.type()} ${os.release()}`,
    HasPendingRestart: false,
    IsShuttingDown: false,
    SupportsLibraryMonitor: false,
    WebSocketPortNumber: cfg.port,
    CanSelfRestart: false,
    CanLaunchWebBrowser: false,
    HasUpdateAvailable: false,
    TranscodingTempPath: '',
    ServerName: cfg.serverName,
  }),
);
route('GET', /^\/system\/configuration$/, (c) => send(c.res, 200, { ServerName: cfg.serverName }));
route('GET', /^\/users$/, (c) => send(c.res, 200, [userDto(c.user)]));
route('GET', /^\/users\/me$/, (c) => send(c.res, 200, userDto(c.user)));
route('GET', /^\/users\/([0-9a-f-]+)$/, (c) => send(c.res, 200, userDto(c.user)));
route('GET', /^\/sessions$/, (c) => send(c.res, 200, []));
route('POST', /^\/sessions\/capabilities(\/full)?$/, (c) => send(c.res, 204, ''));
route('GET', /^\/plugins$/, (c) => send(c.res, 200, []));
route('GET', /^\/scheduledtasks$/, (c) => send(c.res, 200, []));
route('GET', /^\/displaypreferences\/([^/]+)$/, (c) =>
  send(c.res, 200, { Id: c.m[1], SortBy: 'SortName', SortOrder: 'Ascending', RememberIndexing: false, PrimaryImageHeight: 250, PrimaryImageWidth: 250, CustomPrefs: {}, ScrollDirection: 'Horizontal', ShowBackdrop: true, RememberSorting: false, ViewType: '' }),
);
route('POST', /^\/displaypreferences\/([^/]+)$/, (c) => send(c.res, 204, ''));

// ---------- Bibliotheken en items ----------

const viewsList = (c) => {
  const Items = libraries.map(libraryDto);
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
    args.push(Number(q.parentindexnumber));
  }
  const term = q.searchterm || q.namestartswith;
  if (term) {
    where.push('i.name LIKE ?');
    args.push(q.namestartswith ? `${term}%` : `%${term}%`);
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
    args.push(Number(q.mincommunityrating));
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
  if (extra.where) {
    where.push(extra.where);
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
  const start = Number(q.startindex || 0);
  const limit = q.limit ? Number(q.limit) : 100000;
  const rows = db
    .prepare(`SELECT i.* ${from} ${whereSql} ORDER BY ${orderBy}, i.id LIMIT ? OFFSET ?`)
    .all(...args, limit, start);
  return { Items: rows.map((r) => itemDto(r, user.id, q.fields)), TotalRecordCount: total, StartIndex: start };
}

route('GET', /^\/items$/, (c) => {
  const parent = normId(c.q.parentid);
  const lib = findLibrary(parent);
  // Een bibliotheek zonder Recursive toont alleen de bovenste laag
  void lib;
  send(c.res, 200, listItems(c.user, c.q));
});
route('GET', /^\/users\/[0-9a-f-]+\/items$/, (c) => send(c.res, 200, listItems(c.user, c.q)));

const rootDto = () => ({
  Name: 'Media', ServerId: cfg.serverId, Id: md5('root'), Type: 'UserRootFolder', IsFolder: true, ParentId: '',
  ImageTags: {}, BackdropImageTags: [], UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: 'root' },
});

function getItem(c, id) {
  id = normId(id);
  if (id === md5('root')) return send(c.res, 200, rootDto());
  const lib = findLibrary(id);
  if (lib) return send(c.res, 200, libraryDto(lib));
  const row = itemById(id);
  if (!row) {
    const e = nameEntry(id);
    return e ? send(c.res, 200, nameItemDto(e.entry, e.type, c.user.id)) : send(c.res, 404, { Message: 'Item niet gevonden' });
  }
  send(c.res, 200, itemDto(row, c.user.id, true));
}
route('GET', /^\/(?:users\/[0-9a-f-]+\/)?items\/root$/, (c) => send(c.res, 200, rootDto()));
// Intro overslaan: Jellyfin 10.10 MediaSegments en het formaat van de Intro Skipper-plug-in
route('GET', /^\/mediasegments\/([0-9a-f-]+)$/, (c) => {
  const id = c.m[1];
  const i = introOf(id);
  const items = i ? [{ Id: md5(id + ':intro'), ItemId: id, Type: 'Intro', StartTicks: Math.round(i.start_s * TICKS), EndTicks: Math.round(i.end_s * TICKS) }] : [];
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
function nameEntry(id) {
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
  const start = Number(c.q.startindex || 0);
  const page = list.slice(start, c.q.limit ? start + Number(c.q.limit) : undefined);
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
  const limit = Math.min(100, Number(c.q.limit || 20));
  const types = (c.q.includeitemtypes || '').split(',').filter(Boolean);
  const wantsItems = !types.length || types.some((t) => ['Movie', 'Series', 'Episode'].includes(t));
  const wantsPeople = (!types.length || types.includes('Person')) && !/video/i.test(c.q.mediatypes || '');
  const like = `%${term}%`;
  const hints = [];
  if (wantsItems) {
    const kinds = types.length ? types.filter((t) => ['Movie', 'Series', 'Episode'].includes(t)) : ['Movie', 'Series', 'Episode'];
    const args = [like, ...kinds];
    let extra = '';
    const parent = normId(c.q.parentid);
    if (parent) { extra = 'AND library_id = ?'; args.push(parent); }
    const rows = db.prepare(`SELECT * FROM items WHERE name LIKE ? AND type IN (${kinds.map(() => '?').join(',')}) ${extra} ORDER BY (name LIKE ?) DESC, sort_name LIMIT ?`).all(...args, `${term}%`, limit);
    for (const r of rows) {
      const series = r.type === 'Episode' ? db.prepare('SELECT name FROM items WHERE id = ?').get(r.series_id)?.name : undefined;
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

// Onderdelen die iPlay niet heeft: een nette, lege of uitgeschakelde melding in plaats van een foutpagina
route('GET', /^\/livetv\/(info|programs|channels|recordings|timers|seriestimers|guideinfo)$/, (c) =>
  c.m[1] === 'info'
    ? send(c.res, 200, { Services: [], IsEnabled: false, EnabledUsers: [] })
    : send(c.res, 200, { Items: [], TotalRecordCount: 0, StartIndex: 0 }),
);
route('GET', /^\/(syncplay\/list|devices|sessions\/.*|auth\/keys|packages|notifications\/summary|system\/activitylog\/entries|startup\/configuration|environment\/.*)$/, (c) => send(c.res, 200, c.m[1] === 'devices' || c.m[1].startsWith('syncplay') ? { Items: [], TotalRecordCount: 0, StartIndex: 0 } : []));
route('GET', /^\/(socket|embywebsocket)$/, (c) => send(c.res, 501, { Message: 'WebSocket wordt niet ondersteund; de app valt terug op periodiek verversen' }));
route('POST', /^\/(sessions\/logout|users\/[0-9a-f-]+\/(configuration|policy)|users\/configuration|sessions\/viewing)$/, (c) => send(c.res, 204, ''));
route('GET', /^\/(shows\/upcoming|movies\/recommendations|items\/suggestions|suggestions)$/, (c) =>
  c.m[1] === 'movies/recommendations' ? send(c.res, 200, []) : send(c.res, 200, { Items: [], TotalRecordCount: 0, StartIndex: 0 }),
);

// ---------- Home-schermen ----------

function latest(c) {
  const parent = normId(c.q.parentid);
  const limit = Number(c.q.limit || 16);
  const lib = findLibrary(parent);
  let rows;
  if (lib && lib.kind === 'tvshows') {
    rows = db
      .prepare(
        `SELECT s.* FROM items s JOIN (SELECT series_id, MAX(added) a FROM items WHERE type='Episode' GROUP BY series_id) e
         ON e.series_id = s.id WHERE s.library_id = ? ORDER BY e.a DESC LIMIT ?`,
      )
      .all(lib.id, limit);
  } else if (lib) {
    rows = db.prepare("SELECT * FROM items WHERE type='Movie' AND library_id = ? ORDER BY added DESC LIMIT ?").all(lib.id, limit);
  } else {
    rows = db.prepare("SELECT * FROM items WHERE type='Movie' ORDER BY added DESC LIMIT ?").all(limit);
  }
  send(c.res, 200, rows.map((r) => itemDto(r, c.user.id)));
}
route('GET', /^\/items\/latest$/, latest);
route('GET', /^\/users\/[0-9a-f-]+\/items\/latest$/, latest);

function resume(c) {
  const limit = Number(c.q.limit || 12);
  const parent = normId(c.q.parentid);
  const args = [c.user.id];
  let extra = '';
  if (parent) {
    extra = 'AND i.library_id = ?';
    args.push(parent);
  }
  const rows = db
    .prepare(
      `SELECT i.* FROM items i JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
       WHERE u.position > 0 AND u.played = 0 AND i.type IN ('Movie','Episode') ${extra}
       ORDER BY u.last_played DESC LIMIT ?`,
    )
    .all(...args, limit);
  send(c.res, 200, { Items: rows.map((r) => itemDto(r, c.user.id)), TotalRecordCount: rows.length, StartIndex: 0 });
}
route('GET', /^\/useritems\/resume$/, resume);
route('GET', /^\/users\/[0-9a-f-]+\/items\/resume$/, resume);

function nextUp(c) {
  const limit = Number(c.q.limit || 12);
  const seriesFilter = c.q.seriesid ? normId(c.q.seriesid) : null;
  const seriesRows = db
    .prepare(
      `SELECT i.series_id AS sid, MAX(u.last_played) AS lp FROM items i JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
       WHERE i.type='Episode' AND u.played = 1 ${seriesFilter ? 'AND i.series_id = ?' : ''}
       GROUP BY i.series_id ORDER BY lp DESC`,
    )
    .all(...(seriesFilter ? [c.user.id, seriesFilter] : [c.user.id]));
  const out = [];
  for (const s of seriesRows) {
    const eps = db
      .prepare(
        `SELECT i.*, COALESCE(u.played,0) AS _played FROM items i LEFT JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
         WHERE i.type='Episode' AND i.series_id = ? ORDER BY i.season, i.episode`,
      )
      .all(c.user.id, s.sid);
    let lastPlayed = -1;
    eps.forEach((e, idx) => {
      if (e._played) lastPlayed = idx;
    });
    const next = eps.slice(lastPlayed + 1).find((e) => !e._played);
    if (next) out.push(next);
    if (out.length >= limit) break;
  }
  send(c.res, 200, { Items: out.map((r) => itemDto(r, c.user.id)), TotalRecordCount: out.length, StartIndex: 0 });
}
route('GET', /^\/shows\/nextup$/, nextUp);

route('GET', /^\/shows\/([0-9a-f-]+)\/seasons$/, (c) => {
  const rows = db.prepare("SELECT * FROM items WHERE type='Season' AND series_id = ? ORDER BY season").all(normId(c.m[1]));
  send(c.res, 200, { Items: rows.map((r) => itemDto(r, c.user.id)), TotalRecordCount: rows.length, StartIndex: 0 });
});
route('GET', /^\/shows\/([0-9a-f-]+)\/episodes$/, (c) => {
  const args = [normId(c.m[1])];
  let extra = '';
  if (c.q.seasonid) {
    extra = 'AND season_id = ?';
    args.push(normId(c.q.seasonid));
  } else if (c.q.season != null && c.q.season !== '') {
    extra = 'AND season = ?';
    args.push(Number(c.q.season));
  }
  const rows = db.prepare(`SELECT * FROM items WHERE type='Episode' AND series_id = ? ${extra} ORDER BY season, episode`).all(...args);
  send(c.res, 200, { Items: rows.map((r) => itemDto(r, c.user.id)), TotalRecordCount: rows.length, StartIndex: 0 });
});

// ---------- Afspelen ----------

function playbackInfo(c) {
  const row = itemById(c.m[1]);
  if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
  const { src, playSession } = playbackSource(row, c);
  send(c.res, 200, { MediaSources: [src], PlaySessionId: playSession });
}
route('GET,POST', /^\/items\/([0-9a-f-]+)\/playbackinfo$/, playbackInfo);

function serveFile(c, file, mime) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    console.warn(`[stream] bestand ontbreekt of is niet leesbaar: ${file}`);
    return send(c.res, 404, { Message: 'Bestand ontbreekt' });
  }
  const range = c.req.headers.range;
  const headers = {
    'Content-Type': mime || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Last-Modified': st.mtime.toUTCString(),
  };
  let start = 0;
  let end = st.size - 1;
  let status = 200;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (m) {
      if (m[1] === '' && m[2] !== '') {
        start = Math.max(0, st.size - Number(m[2]));
      } else {
        start = m[1] ? Number(m[1]) : 0;
        if (m[2]) end = Math.min(Number(m[2]), st.size - 1);
      }
      if (start > end || start >= st.size) {
        c.res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return c.res.end();
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
    }
  }
  headers['Content-Length'] = end - start + 1;
  c.res.writeHead(status, headers);
  if (c.req.method === 'HEAD') return c.res.end();
  const stream = fs.createReadStream(file, { start, end });
  pipeline(stream, c.res, () => {});
}

function streamItem(c) {
  const row = itemById(c.m[1]);
  if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
  serveFile(c, row.path, MIME[path.extname(row.path).toLowerCase()]);
}
route('GET', /^\/videos\/([0-9a-f-]+)\/(?:stream|original)(?:\.\w+)?$/, streamItem);
route('GET', /^\/items\/([0-9a-f-]+)\/download$/, streamItem);

// Voorvertoning bij spoelen (Jellyfin 10.9+)
route('GET', /^\/videos\/([0-9a-f-]+)\/trickplay\/\d+\/tiles\.m3u8$/, (c) => {
  const list = trickplayPlaylist(normId(c.m[1]));
  if (!list) return send(c.res, 404, { Message: 'Geen voorvertoning' });
  c.res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'max-age=3600' });
  c.res.end(list);
});
route('GET', /^\/videos\/([0-9a-f-]+)\/trickplay\/\d+\/(\d+)\.jpg$/, (c) => {
  const file = trickplaySheet(normId(c.m[1]), Number(c.m[2]));
  if (!file) return send(c.res, 404, { Message: 'Geen voorvertoning' });
  serveFile(c, file, 'image/jpeg');
});

// ---------- Afbeeldingen ----------

const frameJobs = new Map();
function generateFrame(row) {
  const out = path.join(cfg.dataDir, 'cache', `${row.id}.jpg`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (frameJobs.has(row.id)) return frameJobs.get(row.id);
  const seconds = Math.max(1, Math.min(90, Math.floor((row.runtime_ticks || 0) / TICKS * 0.1)));
  const job = new Promise((resolve) => {
    execFile(
      'ffmpeg',
      ['-y', '-v', 'error', '-ss', String(seconds), '-i', row.path, '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '4', out],
      { timeout: 60_000 },
      (err) => resolve(err || !fs.existsSync(out) ? null : out),
    );
  }).finally(() => frameJobs.delete(row.id));
  frameJobs.set(row.id, job);
  return job;
}

// Foto van een acteur: eenmalig bij TMDB opgehaald en bewaard
async function personImage(c, photo) {
  const file = path.join(cfg.dataDir, 'cache', `p-${md5(photo)}.jpg`);
  if (!fs.existsSync(file)) {
    try {
      const r = await fetch(`https://image.tmdb.org/t/p/w342${photo}`, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(String(r.status));
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    } catch {
      return send(c.res, 404, { Message: 'Geen afbeelding' });
    }
  }
  c.res.setHeader('Cache-Control', 'max-age=86400');
  serveFile(c, file, 'image/jpeg');
}

// Beeld van een aflevering voor apps: het eigen beeld van TMDB, anders de achtergrond of poster van de serie.
// Een momentopname uit de film blijft alleen over als er helemaal geen beeld is, want die is vaak donker of onhandig.
async function episodeImage(row) {
  const still = episodeStill(row);
  const file = still && (await cachedImage('w780', still));
  return file || seriesArt(row);
}

route('GET', /^\/items\/([0-9a-f-]+)\/images\/(\w+)(?:\/\d+)?$/, async (c) => {
  const id = normId(c.m[1]);
  const type = c.m[2];
  const row = itemById(id);
  let file = null;
  if (!row) {
    const lib = findLibrary(id);
    if (lib && (type === 'primary' || type === 'thumb')) file = await libraryImage(lib);
    else {
      const e = nameEntry(id);
      if (e?.entry.photo && type === 'primary') return personImage(c, e.entry.photo);
    }
    if (!file) return send(c.res, 404, { Message: 'Niet gevonden' });
  } else if (type === 'primary') {
    file = posterOf(row);
    if (!file && row.type === 'Season') {
      const sr = itemById(row.series_id);
      file = sr && posterOf(sr);
    }
    if (!file && row.type === 'Episode') file = await episodeImage(row);
    if (!file && (row.type === 'Movie' || row.type === 'Episode')) file = await generateFrame(row);
  } else if (type === 'thumb') {
    // Liggend beeld voor tegels: een aflevering toont haar eigen beeld, een film of serie zijn achtergrond (anders de poster)
    file = row.type === 'Episode' ? posterOf(row) || (await episodeImage(row)) : backdropOf(row) || posterOf(row);
    if (!file && (row.type === 'Movie' || row.type === 'Episode')) file = await generateFrame(row);
  } else if (type === 'backdrop' || type === 'art') {
    file = backdropOf(row);
  } else if (type === 'logo') {
    file = row.custom_logo;
  }
  if (!file || !fs.existsSync(file)) return send(c.res, 404, { Message: 'Geen afbeelding' });
  // Altijd controleren met een ETag, zodat een gewijzigde poster direct zichtbaar is
  const stt = fs.statSync(file);
  const etag = `"${md5(file + stt.mtimeMs + stt.size)}"`;
  c.res.setHeader('Cache-Control', 'no-cache');
  c.res.setHeader('ETag', etag);
  if (c.req.headers['if-none-match'] === etag) {
    c.res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
    return c.res.end();
  }
  serveFile(c, file, MIME[path.extname(file).toLowerCase()] || 'image/jpeg');
}, { auth: false });

// ---------- Kijkvoortgang ----------

function progress(kind) {
  return (c) => {
    const id = normId(c.body.ItemId || c.q.itemid);
    const row = id && itemById(id);
    if (!row) return send(c.res, 204, '');
    const pos = Number(c.body.PositionTicks || 0);
    const done = row.runtime_ticks && pos >= row.runtime_ticks * 0.9;
    const cur = getUserData(c.user.id, row.id);
    if (kind === 'start') {
      setUserData(c.user.id, row.id, { last_played: Date.now() });
    } else if (kind === 'progress') {
      setUserData(c.user.id, row.id, { position: pos, last_played: Date.now() });
    } else if (done) {
      setUserData(c.user.id, row.id, { position: 0, played: 1, play_count: (cur.play_count || 0) + 1, last_played: Date.now() });
    } else {
      setUserData(c.user.id, row.id, { position: pos, last_played: Date.now() });
    }
    send(c.res, 204, '');
  };
}
route('POST', /^\/sessions\/playing$/, progress('start'));
route('POST', /^\/sessions\/playing\/progress$/, progress('progress'));
route('POST', /^\/sessions\/playing\/stopped$/, progress('stop'));
route('POST', /^\/sessions\/playing\/ping$/, (c) => send(c.res, 204, ''));

function markPlayed(played) {
  return (c) => {
    const id = normId(c.m[c.m.length - 1]);
    const targets = db
      .prepare("SELECT id FROM items WHERE id = ? OR (type='Episode' AND (series_id = ? OR season_id = ?))")
      .all(id, id, id);
    for (const t of targets) {
      const cur = getUserData(c.user.id, t.id);
      setUserData(c.user.id, t.id, played
        ? { played: 1, position: 0, play_count: (cur.play_count || 0) + (cur.played ? 0 : 1), last_played: Date.now() }
        : { played: 0, position: 0 });
    }
    send(c.res, 200, { PlaybackPositionTicks: 0, PlayCount: played ? 1 : 0, IsFavorite: false, Played: played, Key: id });
  };
}
route('POST', /^\/userplayeditems\/([0-9a-f-]+)$/, markPlayed(true));
route('DELETE', /^\/userplayeditems\/([0-9a-f-]+)$/, markPlayed(false));
route('POST', /^\/users\/[0-9a-f-]+\/playeditems\/([0-9a-f-]+)$/, markPlayed(true));
route('DELETE', /^\/users\/[0-9a-f-]+\/playeditems\/([0-9a-f-]+)$/, markPlayed(false));

function favorite(on) {
  return (c) => {
    const id = normId(c.m[c.m.length - 1]);
    setUserData(c.user.id, id, { favorite: on ? 1 : 0 });
    send(c.res, 200, { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: on, Played: false, Key: id });
  };
}
route('POST', /^\/userfavoriteitems\/([0-9a-f-]+)$/, favorite(true));
route('DELETE', /^\/userfavoriteitems\/([0-9a-f-]+)$/, favorite(false));
route('POST', /^\/users\/[0-9a-f-]+\/favoriteitems\/([0-9a-f-]+)$/, favorite(true));
route('DELETE', /^\/users\/[0-9a-f-]+\/favoriteitems\/([0-9a-f-]+)$/, favorite(false));

// ---------- Web-UI en beheer ----------

const WEB = path.join(path.dirname(new URL(import.meta.url).pathname), 'web');
const WEB_MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function serveWeb(c, name) {
  const file = path.join(WEB, name);
  if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file)) return send(c.res, 404, { Message: 'Niet gevonden' });
  // Altijd opnieuw ophalen, zodat een update direct in de browser zichtbaar is
  c.res.setHeader('Cache-Control', 'no-cache');
  serveFile(c, file, WEB_MIME[path.extname(file)] || 'application/octet-stream');
}
route('GET', /^\/$/, (c) => serveWeb(c, 'index.html'), { auth: false });
route('GET', /^\/ui\/([\w.-]+)$/, (c) => serveWeb(c, c.m[1]), { auth: false });
// iOS en browsers vragen deze op vaste plekken
route('GET', /^\/(apple-touch-icon(?:-precomposed)?\.png|favicon\.ico)$/, (c) => serveWeb(c, c.m[1].startsWith('apple') ? 'apple-touch-icon.png' : 'favicon.ico'), { auth: false });
registerAdmin({ route, send });
registerPlay({ route, send });
registerTranscode({ route, send });

// ---------- Start ----------

// Netjes afsluiten bij docker stop: sessies van ffmpeg stoppen, verbindingen sluiten en de database bijwerken
function shutdown(signal) {
  console.log(`[iplay] ${signal} ontvangen, afsluiten`);
  stopAll();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 5000).unref();
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => shutdown(signal));

server.listen(cfg.port, '0.0.0.0', () => {
  console.log(`[iplay] ${cfg.serverName} luistert op poort ${cfg.port} (server-id ${cfg.serverId})`);
  if (!libraries.length) console.warn('[iplay] Geen bibliotheken ingesteld. Zet LIBRARIES, bijvoorbeeld "Films=/media/films:movies;Series=/media/series:tvshows"');
  startScheduler();
});
