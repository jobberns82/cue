import fs from 'node:fs';
import path from 'node:path';
import { cfg, md5, TICKS } from './config.js';
import { db, getUserData } from './db.js';

const itemQuery = db.prepare('SELECT * FROM items WHERE id = ?');
import { libraries, useTmdb } from './scanner.js';
import { allStreams } from './subs.js';
import { personId, studioId } from './people.js';
import { defaultStreams, playPrefs } from './playprefs.js';

const iso = (ms) => new Date(ms || Date.now()).toISOString();

export function userDto(u) {
  return {
    Name: u.name,
    ServerId: cfg.serverId,
    Id: u.id,
    HasPassword: true,
    HasConfiguredPassword: true,
    HasConfiguredEasyPassword: false,
    EnableAutoLogin: false,
    Policy: {
      IsAdministrator: !!u.admin,
      IsHidden: false,
      IsDisabled: false,
      EnableUserPreferenceAccess: true,
      EnableRemoteControlOfOtherUsers: false,
      EnableSharedDeviceControl: true,
      EnableRemoteAccess: true,
      EnableLiveTvManagement: false,
      EnableLiveTvAccess: false,
      EnableMediaPlayback: true,
      EnableAudioPlaybackTranscoding: false,
      EnableVideoPlaybackTranscoding: false,
      EnablePlaybackRemuxing: true,
      EnableContentDeletion: false,
      EnableContentDownloading: true,
      EnableAllDevices: true,
      EnableAllChannels: true,
      EnableAllFolders: true,
      EnablePublicSharing: false,
      AuthenticationProviderId: 'Jellyfin.Server.Implementations.Users.DefaultAuthenticationProvider',
      PasswordResetProviderId: 'Jellyfin.Server.Implementations.Users.DefaultPasswordResetProvider',
      SyncPlayAccess: 'CreateAndJoinGroups',
    },
    Configuration: {
      PlayDefaultAudioTrack: !playPrefs().audioLang,
      AudioLanguagePreference: playPrefs().audioLang,
      SubtitleLanguagePreference: playPrefs().subLang,
      DisplayMissingEpisodes: false,
      SubtitleMode: playPrefs().subMode,
      EnableLocalPassword: false,
      HidePlayedInLatest: true,
      RememberAudioSelections: true,
      RememberSubtitleSelections: true,
      EnableNextEpisodeAutoPlay: true,
    },
  };
}

export function userData(userId, itemId, extra = {}) {
  const d = getUserData(userId, itemId);
  return {
    PlaybackPositionTicks: d.position || 0,
    PlayCount: d.play_count || 0,
    IsFavorite: !!d.favorite,
    Played: !!d.played,
    Key: itemId,
    ItemId: itemId,
    ...(d.last_played ? { LastPlayedDate: iso(d.last_played) } : {}),
    ...extra,
  };
}

// Voor een lijst met veel items: aantallen afleveringen en opzoekingen van serie en seizoen worden één keer opgehaald en onthouden,
// in plaats van een aparte query per item. Een los item gebruikt dit niet (ctx ontbreekt) en vraagt het gewoon op.
export function listContext(userId) {
  let counts = null;
  const memo = new Map();
  return {
    // Per serie en per seizoen: aantal afleveringen, aantal gezien, en per serie het aantal seizoenen
    counts() {
      if (counts) return counts;
      counts = { series: new Map(), season: new Map(), seasons: new Map() };
      const rows = db
        .prepare(`SELECT i.series_id, i.season_id, COUNT(*) AS total, SUM(COALESCE(u.played, 0) = 1) AS played
                  FROM items i LEFT JOIN userdata u ON u.item_id = i.id AND u.user_id = ? WHERE i.type = 'Episode' GROUP BY i.series_id, i.season_id`)
        .all(userId);
      const add = (map, key, r) => {
        const cur = map.get(key) || { total: 0, played: 0 };
        cur.total += r.total;
        cur.played += r.played;
        map.set(key, cur);
      };
      for (const r of rows) {
        add(counts.series, r.series_id, r);
        add(counts.season, r.season_id, r);
      }
      for (const r of db.prepare("SELECT series_id, COUNT(*) AS n FROM items WHERE type = 'Season' GROUP BY series_id").all()) counts.seasons.set(r.series_id, r.n);
      return counts;
    },
    // Eén rij op id, onthouden voor de rest van de lijst
    row(id) {
      if (!memo.has(id)) memo.set(id, id ? itemQuery.get(id) : undefined);
      return memo.get(id);
    },
  };
}

function childCounts(userId, item, ctx) {
  if (ctx) {
    const c = (item.type === 'Series' ? ctx.counts().series : ctx.counts().season).get(item.id) || { total: 0, played: 0 };
    return { total: c.total, unplayed: c.total - c.played };
  }
  const col = item.type === 'Series' ? 'series_id' : 'season_id';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM items WHERE type='Episode' AND ${col} = ?`).get(item.id).n;
  const played = db
    .prepare(
      `SELECT COUNT(*) AS n FROM items i JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
       WHERE i.type='Episode' AND i.${col} = ? AND u.played = 1`,
    )
    .get(userId, item.id).n;
  return { total, unplayed: total - played };
}

export function mediaSource(item) {
  const streams = allStreams(item);
  const pick = defaultStreams(streams);
  return {
    Protocol: 'File',
    Id: item.id,
    Path: item.path,
    Type: 'Default',
    Container: item.container,
    Size: item.size,
    Name: path.basename(item.path || '', path.extname(item.path || '')),
    IsRemote: false,
    ETag: md5(item.id + item.mtime),
    RunTimeTicks: item.runtime_ticks || undefined,
    ReadAtNativeFramerate: false,
    IgnoreDts: false,
    IgnoreIndex: false,
    GenPtsInput: false,
    SupportsTranscoding: true,
    SupportsDirectStream: true,
    SupportsDirectPlay: true,
    IsInfiniteStream: false,
    RequiresOpening: false,
    RequiresClosing: false,
    RequiresLooping: false,
    SupportsProbing: true,
    VideoType: 'VideoFile',
    MediaStreams: streams,
    MediaAttachments: [],
    Formats: [],
    Bitrate: item.bitrate || undefined,
    RequiredHttpHeaders: {},
    DefaultAudioStreamIndex: pick.audio,
    ...(pick.sub >= 0 ? { DefaultSubtitleStreamIndex: pick.sub } : {}),
  };
}

// Zware velden (acteurs, hoofdstukken, enzovoort) alleen als de app erom vraagt, of bij één los item (fields = true)
function addDetails(base, item, fields) {
  const all = fields === true;
  const asked = new Set(String(all ? '' : fields || '').toLowerCase().split(',').filter(Boolean));
  const want = (f) => all || asked.has(f);
  const x = item.extra ? JSON.parse(item.extra) : null;
  if (x) {
    if (x.cert) base.OfficialRating = x.cert;
    if (x.tagline && want('taglines')) base.Taglines = [x.tagline];
    if (x.studios?.length && want('studios')) base.Studios = x.studios.map((n) => ({ Name: n, Id: studioId(n) }));
    if (x.trailer && want('remotetrailers')) base.RemoteTrailers = [{ Url: `https://www.youtube.com/watch?v=${x.trailer}`, Name: 'Trailer' }];
    if (want('people') && (x.cast?.length || x.directors?.length)) {
      base.People = [
        ...(x.directors || []).map((n) => ({ Name: n, Id: personId(n), Type: 'Director', Role: '' })),
        ...(x.cast || []).filter((a) => a.name).map((a) => ({ Name: a.name, Id: personId(a.name), Type: 'Actor', Role: a.role || '', PrimaryImageTag: a.photo ? md5('pimg' + a.photo) : undefined })),
      ];
    }
  }
  if (want('chapters') && item.chapters && (item.type === 'Movie' || item.type === 'Episode')) {
    const ch = JSON.parse(item.chapters);
    if (ch.length) base.Chapters = ch.map((c) => ({ StartPositionTicks: Math.round(c.start * TICKS), Name: c.name, ImageDateModified: '0001-01-01T00:00:00.0000000Z' }));
  }
  if (want('tags')) base.Tags = [];
}

export function itemDto(item, userId, fields = '', ctx = null) {
  const base = {
    Name: item.name,
    ServerId: cfg.serverId,
    Id: item.id,
    Etag: md5(item.id + (item.mtime || 0)),
    DateCreated: iso(item.added),
    CanDelete: false,
    CanDownload: true,
    SortName: item.sort_name,
    ProductionYear: item.year || undefined,
    PremiereDate: item.year ? `${item.year}-01-01T00:00:00.0000000Z` : undefined,
    ParentId: item.parent_id,
    LocationType: 'FileSystem',
    ImageBlurHashes: {},
    BackdropImageTags: backdropOf(item) ? [md5(backdropOf(item))] : [],
  };
  if (item.overview) base.Overview = item.overview;
  if (item.genres) {
    const g = JSON.parse(item.genres);
    base.Genres = g;
    base.GenreItems = g.map((n) => ({ Name: n, Id: md5('genre' + n) }));
  }
  if (item.rating) base.CommunityRating = Math.round(item.rating * 10) / 10;
  if (item.tmdb_id) base.ProviderIds = { Tmdb: String(item.tmdb_id) };
  const tag = md5('img' + item.id + (posterOf(item) || episodeStill(item) || (item.type === 'Episode' && seriesArt(item)) || ''));

  if (item.type === 'Movie' || item.type === 'Episode') {
    const src = mediaSource(item);
    Object.assign(base, {
      Type: item.type,
      MediaType: 'Video',
      IsFolder: false,
      VideoType: 'VideoFile',
      Container: item.container,
      RunTimeTicks: item.runtime_ticks || undefined,
      Path: item.path,
      ImageTags: posterOf(item) || (item.type === 'Episode' && (episodeStill(item) || seriesArt(item))) ? { Primary: tag } : {},
      MediaSources: [src],
      MediaStreams: src.MediaStreams,
      UserData: userData(userId, item.id),
      HasSubtitles: src.MediaStreams.some((s) => s.Type === 'Subtitle'),
      Width: src.MediaStreams.find((s) => s.Type === 'Video')?.Width,
      Height: src.MediaStreams.find((s) => s.Type === 'Video')?.Height,
    });
    if (item.type === 'Episode') {
      const series = ctx ? ctx.row(item.series_id) : itemQuery.get(item.series_id);
      const season = ctx ? ctx.row(item.season_id) : itemQuery.get(item.season_id);
      const seriesBackdrop = series && backdropOf(series);
      Object.assign(base, {
        SeriesName: series?.name,
        SeriesId: item.series_id,
        SeasonId: item.season_id,
        SeasonName: season?.name,
        ParentIndexNumber: item.season,
        IndexNumber: item.episode || undefined,
        // Zodat een app zelf kan terugvallen op de afbeeldingen van de serie, zoals bij Jellyfin
        SeriesPrimaryImageTag: series && posterOf(series) ? md5('img' + series.id + posterOf(series)) : undefined,
        ParentBackdropItemId: seriesBackdrop ? series.id : undefined,
        ParentBackdropImageTags: seriesBackdrop ? [md5(seriesBackdrop)] : undefined,
      });
    }
  } else if (item.type === 'Series' || item.type === 'Season') {
    const c = childCounts(userId, item, ctx);
    Object.assign(base, {
      Type: item.type,
      IsFolder: true,
      ChildCount: item.type === 'Series' ? (ctx ? ctx.counts().seasons.get(item.id) || 0 : db.prepare("SELECT COUNT(*) AS n FROM items WHERE type='Season' AND series_id = ?").get(item.id).n) : c.total,
      RecursiveItemCount: c.total,
      ImageTags: posterOf(item) ? { Primary: tag } : {},
      UserData: userData(userId, item.id, { UnplayedItemCount: c.unplayed, Played: c.total > 0 && c.unplayed === 0 }),
    });
    if (item.type === 'Season') {
      const series = ctx ? ctx.row(item.series_id) : itemQuery.get(item.series_id);
      Object.assign(base, { SeriesName: series?.name, SeriesId: item.series_id, IndexNumber: item.season });
    }
  }
  addDetails(base, item, fields);
  return base;
}

// Eigen keuze gaat voor, dan een afbeelding uit de map, dan TMDB (alleen als de bibliotheek TMDB gebruikt)
export const posterOf = (item) => item.custom_poster || item.image_path || (useTmdb(item.library_id) ? item.tmdb_poster : null) || null;
const stillQuery = db.prepare('SELECT still FROM episode_meta WHERE series_id = ? AND season = ? AND episode = ?');
// Eigen beeld van TMDB bij een aflevering (alleen bij bibliotheken die TMDB gebruiken)
export const episodeStill = (item) => (item.type === 'Episode' && useTmdb(item.library_id) ? stillQuery.get(item.series_id, item.season, item.episode)?.still : null) || null;
// Achtergrond of poster van de serie waar een aflevering bij hoort, als er geen eigen beeld is
export function seriesArt(item) {
  const series = db.prepare('SELECT * FROM items WHERE id = ?').get(item.series_id);
  return (series && (backdropOf(series) || posterOf(series))) || null;
}
export const backdropOf = (item) => item.custom_backdrop || item.backdrop_path || (useTmdb(item.library_id) ? item.tmdb_backdrop : null) || null;

// De nieuwste titels van een bibliotheek met een afbeelding, voor de collage (maximaal 4)
export function libraryPicks(lib) {
  const picks = [];
  const rows = db.prepare("SELECT * FROM items WHERE library_id = ? AND type IN ('Movie', 'Series') ORDER BY added DESC, id LIMIT 40").all(lib.id);
  for (const r of rows) {
    const f = posterOf(r) || backdropOf(r);
    if (f && fs.existsSync(f)) picks.push(f);
    if (picks.length === 4) break;
  }
  return picks;
}

// Verandert zodra de naam of de gekozen posters veranderen, zodat clients de afbeelding opnieuw ophalen
export const libraryTag = (lib) => md5(`lib|${lib.name}|${libraryPicks(lib).join('|')}`);

export function libraryDto(lib) {
  return {
    Name: lib.name,
    ServerId: cfg.serverId,
    Id: lib.id,
    Etag: md5('lib' + lib.id),
    DateCreated: iso(0),
    CanDelete: false,
    CanDownload: false,
    SortName: lib.name.toLowerCase(),
    Type: 'CollectionFolder',
    CollectionType: lib.kind,
    IsFolder: true,
    ParentId: '',
    LocationType: 'FileSystem',
    ImageTags: { Primary: libraryTag(lib) },
    BackdropImageTags: [],
    UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: lib.id },
  };
}

// Genre, acteur, regisseur of studio als item (voor de lijsten en de detailpagina van een persoon)
export function nameItemDto(e, type, userId) {
  const base = {
    Name: e.name, ServerId: cfg.serverId, Id: e.id, Etag: md5(e.id), DateCreated: iso(0), CanDelete: false, CanDownload: false,
    SortName: e.name.toLowerCase(), Type: type, IsFolder: type !== 'Person', LocationType: 'Virtual', BackdropImageTags: [],
    ImageTags: e.photo ? { Primary: md5('pimg' + e.photo) } : {}, ImageBlurHashes: {},
    ChildCount: e.movies + e.series,
    UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: e.id, ItemId: e.id },
  };
  if (type === 'Person') base.Overview = [...(e.roles || [])].map((r) => (r === 'Director' ? 'Regisseur' : 'Acteur')).join(', ');
  void userId;
  return base;
}

export const findLibrary = (id) => libraries.find((l) => l.id === id);
export { TICKS };
