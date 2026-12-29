// De router: routes worden hier aangemeld en de server geeft elk verzoek aan handle().
import { userByToken } from './db.js';

const DEBUG = !!process.env.DEBUG;
export const MIME = {
  '.mkv': 'video/x-matroska', '.mp4': 'video/mp4', '.m4v': 'video/x-m4v', '.avi': 'video/x-msvideo',
  '.mov': 'video/quicktime', '.ts': 'video/mp2t', '.webm': 'video/webm', '.wmv': 'video/x-ms-wmv',
  '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

// ---------- Router ----------

const routes = [];
export function route(methods, re, handler, opts = {}) {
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
    if (size > (req.url.startsWith('/cue/api/restore') ? 300_000_000 : 2_000_000)) throw Object.assign(new Error('body te groot'), { status: 413 });
    chunks.push(c);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Ongeldige JSON'), { status: 400 });
  }
}

// Een getal uit een aanvraag; geen getal (leeg, "abc") geeft de standaardwaarde in plaats van NaN in de query
export const num = (v, fallback = 0) => {
  const n = v === undefined || v === '' || v === null ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// Zoektekst veilig in een LIKE-patroon: % en _ tellen als gewone tekens (gebruik met ESCAPE '\\')
export const likeText = (s) => String(s).replace(/[\\%_]/g, (ch) => '\\' + ch);

export function send(res, status, body, headers = {}) {
  // Tekst en bytes gaan zoals ze zijn; al het andere (objecten, lijsten, true en false) als JSON
  const isObj = body !== undefined && body !== null && typeof body !== 'string' && !Buffer.isBuffer(body);
  const payload = isObj ? JSON.stringify(body) : body ?? '';
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    ...headers,
  });
  res.end(payload);
}

export async function handle(req, res) {
  try {
    if (req.method === 'OPTIONS') {
      return send(res, 204, '', {
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,HEAD,OPTIONS',
        'Access-Control-Allow-Headers': '*',
      });
    }
    const url = new URL(req.url, 'http://localhost');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
    } catch {
      return send(res, 400, { Message: 'Ongeldig adres' });
    }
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
}
