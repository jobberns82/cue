import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { itemById } from '../db.js';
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
  // Ongewijzigd sinds de vorige keer (posters, webapp): alleen een 304, geen bestand opnieuw sturen
  const since = Date.parse(c.req.headers['if-modified-since'] || '');
  if (!range && since && Math.floor(st.mtimeMs / 1000) <= Math.floor(since / 1000)) {
    c.res.writeHead(304, { 'Last-Modified': headers['Last-Modified'], 'Access-Control-Allow-Origin': '*' });
    return c.res.end();
  }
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
  // Grotere leesblokken voor video: minder schijf- en netwerkrondes bij hoge bitrates (4K remux)
  const stream = fs.createReadStream(file, { start, end, highWaterMark: st.size > 8 * 1024 * 1024 ? 1024 * 1024 : 64 * 1024 });
  pipeline(stream, c.res, () => {});
}

function streamItem(c) {
  const row = itemById(c.m[1]);
  if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
  serveFile(c, row.path, MIME[path.extname(row.path).toLowerCase()]);
}
route('GET', /^\/videos\/([0-9a-f-]+)\/(?:stream|original)(?:\.\w+)?$/, streamItem);
route('GET', /^\/items\/([0-9a-f-]+)\/download$/, streamItem);
