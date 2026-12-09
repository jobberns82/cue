import fs from 'node:fs';
import path from 'node:path';
import { cfg, md5, normId } from '../config.js';
import { itemById } from '../db.js';
import { libraryImage } from '../libimage.js';
import { findLibrary, posterOf, backdropOf, episodeStill, seriesArt } from '../dto.js';
import { cachedImage } from '../meta.js';
import { route, send, MIME } from '../http.js';
import { serveFile } from './playback.js';
import { nameEntry } from './items.js';
import { boxsetById, boxsetPoster } from '../collections.js';

// ---------- Afbeeldingen ----------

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
    const box = boxsetById(id);
    if (box && (type === 'primary' || type === 'thumb')) file = boxsetPoster(box);
    else if (lib && (type === 'primary' || type === 'thumb')) file = await libraryImage(lib);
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
  } else if (type === 'thumb') {
    // Liggend beeld voor tegels: een aflevering toont haar eigen beeld, een film of serie zijn achtergrond (anders de poster)
    file = row.type === 'Episode' ? posterOf(row) || (await episodeImage(row)) : backdropOf(row) || posterOf(row);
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
