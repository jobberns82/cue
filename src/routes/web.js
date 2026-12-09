import fs from 'node:fs';
import path from 'node:path';
import { route, send } from '../http.js';
import { serveFile } from './playback.js';

// ---------- Web-UI en beheer ----------

const WEB = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'web');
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
