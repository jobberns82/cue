import path from 'node:path';
import { trickplayOf } from './trickplay.js';
import { cfg, md5, TICKS } from './config.js';
import { db, getUserData } from './db.js';
import { libraries, useTmdb } from './scanner.js';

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
      PlayDefaultAudioTrack: true,
      SubtitleLanguagePreference: '',
      DisplayMissingEpisodes: false,
      SubtitleMode: 'Default',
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

function childCounts(userId, item) {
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
  const streams = item.streams ? JSON.parse(item.streams) : [];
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
    SupportsTranscoding: false,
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
    DefaultAudioStreamIndex: streams.find((s) => s.Type === 'Audio' && s.IsDefault)?.Index ?? streams.find((s) => s.Type === 'Audio')?.Index,
  };
}

export function itemDto(item, userId, fields = '') {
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
  const tag = md5('img' + item.id + (posterOf(item) || 'gen'));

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
      ImageTags: { Primary: tag },
      MediaSources: [src],
      Trickplay: trickplayOf(item.id),
      MediaStreams: src.MediaStreams,
      UserData: userData(userId, item.id),
      HasSubtitles: src.MediaStreams.some((s) => s.Type === 'Subtitle'),
      Width: src.MediaStreams.find((s) => s.Type === 'Video')?.Width,
      Height: src.MediaStreams.find((s) => s.Type === 'Video')?.Height,
    });
    if (item.type === 'Episode') {
      const series = db.prepare('SELECT name FROM items WHERE id = ?').get(item.series_id);
      const season = db.prepare('SELECT name FROM items WHERE id = ?').get(item.season_id);
      Object.assign(base, {
        SeriesName: series?.name,
        SeriesId: item.series_id,
        SeasonId: item.season_id,
        SeasonName: season?.name,
        ParentIndexNumber: item.season,
        IndexNumber: item.episode || undefined,
        SeriesPrimaryImageTag: undefined,
      });
    }
  } else if (item.type === 'Series' || item.type === 'Season') {
    const c = childCounts(userId, item);
    Object.assign(base, {
      Type: item.type,
      IsFolder: true,
      ChildCount: item.type === 'Series' ? db.prepare("SELECT COUNT(*) AS n FROM items WHERE type='Season' AND series_id = ?").get(item.id).n : c.total,
      RecursiveItemCount: c.total,
      ImageTags: posterOf(item) ? { Primary: tag } : {},
      UserData: userData(userId, item.id, { UnplayedItemCount: c.unplayed, Played: c.total > 0 && c.unplayed === 0 }),
    });
    if (item.type === 'Season') {
      const series = db.prepare('SELECT name FROM items WHERE id = ?').get(item.series_id);
      Object.assign(base, { SeriesName: series?.name, SeriesId: item.series_id, IndexNumber: item.season });
    }
  }
  void fields;
  return base;
}

// Eigen keuze gaat voor, dan een afbeelding uit de map, dan TMDB (alleen als de bibliotheek TMDB gebruikt)
export const posterOf = (item) => item.custom_poster || item.image_path || (useTmdb(item.library_id) ? item.tmdb_poster : null) || null;
export const backdropOf = (item) => item.custom_backdrop || item.backdrop_path || (useTmdb(item.library_id) ? item.tmdb_backdrop : null) || null;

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
    ImageTags: {},
    BackdropImageTags: [],
    UserData: { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false, Key: lib.id },
  };
}

export const findLibrary = (id) => libraries.find((l) => l.id === id);
export { TICKS };
