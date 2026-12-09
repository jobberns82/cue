// Gedeelde hulp voor de beheerroutes: toegang alleen voor de beheerder en de uitvoer van titels.
import fs from 'node:fs';
import path from 'node:path';
import { TICKS } from '../config.js';
import { db, getUserData } from '../db.js';
import { route, send } from '../http.js';

export const VIDEO_EXT = new Set(['.mkv', '.mp4', '.m4v', '.avi', '.mov', '.ts', '.webm', '.wmv', '.mpg', '.mpeg']);
export const started = Date.now();

// Waar de mapkiezer mag bladeren. In de container is dat meestal /media.
export const roots = (process.env.BROWSE_ROOTS || '/media')
  .split(',')
  .map((s) => path.resolve(s.trim()))
  .filter((r) => fs.existsSync(r));
if (!roots.length) roots.push('/');

export const inRoots = (p) => roots.some((r) => p === r || p.startsWith(r.endsWith('/') ? r : r + '/'));

// Welke afbeeldingen een titel kan hebben: [kolom, TMDB-formaat]
export const IMAGE_KINDS = { poster: ['custom_poster', 'w780'], backdrop: ['custom_backdrop', 'w1280'], logo: ['custom_logo', 'w500'] };

export const A = (methods, re, fn) =>
  route(methods, re, (c) => (c.user.admin ? fn(c) : send(c.res, 403, { Message: 'Alleen voor beheerders' })));
export const fail = (c, msg, status = 400) => send(c.res, status, { Message: msg });

// Een serie telt als gezien als al haar afleveringen gezien zijn
const seriesPlayed = (uid, id) =>
  !!db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'Episode' AND series_id = ?").get(id).n
  && !db.prepare("SELECT 1 FROM items i WHERE i.type = 'Episode' AND i.series_id = ? AND NOT EXISTS (SELECT 1 FROM userdata d WHERE d.user_id = ? AND d.item_id = i.id AND d.played = 1)").get(id, uid);

// Kijkstatus van één gebruiker voor een titel: gezien, voortgang en favoriet
export function userState(uid, r) {
  const u = getUserData(uid, r.id);
  const played = r.type === 'Series' ? seriesPlayed(uid, r.id) : !!u.played;
  const progress = !played && u.position && r.runtime_ticks ? Math.min(1, u.position / r.runtime_ticks) : null;
  return { played, progress, favorite: !!u.favorite };
}

export function rowOut(r, uid) {
  const streams = r.streams ? JSON.parse(r.streams) : [];
  const v = streams.find((s) => s.Type === 'Video');
  const audio = streams.filter((s) => s.Type === 'Audio');
  return {
    id: r.id, type: r.type, name: r.name, year: r.year, season: r.season, episode: r.episode,
    seriesName: r.series_name || null, children: r.children ?? null,
    seconds: r.runtime_ticks ? Math.round(r.runtime_ticks / TICKS) : null,
    width: v?.Width || null, height: v?.Height || null, vcodec: v?.Codec || null, range: v?.VideoRangeType || null,
    audio: audio.map((a) => [a.Language, a.Codec, a.ChannelLayout].filter(Boolean).join(' ')).join(', '),
    subtitles: streams.filter((s) => s.Type === 'Subtitle').length,
    size: r.size, added: r.added, path: r.path,
    fileName: r.file_name || r.name, originalTitle: r.tmdb_orig || null, overview: r.overview || null, genres: r.genres ? JSON.parse(r.genres) : [], rating: r.rating || null,
    ...(uid ? userState(uid, r) : {}),
  };
}

// Andere films uit dezelfde reeks (TMDB-collectie) die je zelf hebt
export function collectionOf(r, extra) {
  const col = r.type === 'Movie' ? extra.collection : null;
  if (!col?.id) return null;
  const items = db
    .prepare("SELECT id, name, year FROM items WHERE type = 'Movie' AND id <> ? AND extra LIKE ? ORDER BY year, sort_name")
    .all(r.id, `%"collection":{"id":${Number(col.id)},%`);
  return items.length ? { name: col.name, items } : null;
}
