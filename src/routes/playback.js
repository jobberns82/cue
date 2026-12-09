import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { normId } from '../config.js';
import { itemById } from '../db.js';
import { trickplayPlaylist, trickplaySheet } from '../trickplay.js';
import { playbackSource } from '../transcode.js';
import { route, send, MIME } from '../http.js';

// ---------- Afspelen ----------

function playbackInfo(c) {
  const row = itemById(c.m[1]);
  if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
  const { src, playSession } = playbackSource(row, c);
  send(c.res, 200, { MediaSources: [src], PlaySessionId: playSession });
}
route('GET,POST', /^\/items\/([0-9a-f-]+)\/playbackinfo$/, playbackInfo);

export function serveFile(c, file, mime) {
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
