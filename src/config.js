import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// LIBRARIES="Films=/media/films:movies;Series=/media/series:tvshows"
function parseLibraries(text) {
  return text
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const eq = part.indexOf('=');
      if (eq < 1) throw new Error(`Ongeldige bibliotheek in LIBRARIES: "${part}"`);
      const name = part.slice(0, eq).trim();
      let rest = part.slice(eq + 1).trim();
      let kind = 'movies';
      const colon = rest.lastIndexOf(':');
      if (colon > 0 && /^(movies|tvshows)$/i.test(rest.slice(colon + 1))) {
        kind = rest.slice(colon + 1).toLowerCase();
        rest = rest.slice(0, colon);
      }
      return { name, path: rest, kind };
    });
}

export const cfg = {
  port: Number(env.PORT || 8096),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  serverName: env.SERVER_NAME || 'iPlay',
  adminUser: env.ADMIN_USER || 'admin',
  adminPassword: env.ADMIN_PASSWORD || '',
  scanMinutes: Number(env.SCAN_INTERVAL_MIN || 30),
  // Clients controleren de versie; deze waarde wordt door Swiftfin en Infuse geaccepteerd.
  version: '10.10.7',
  // Versie van iPlay zelf (uit package.json)
  appVersion: pkg.version,
  libraries: parseLibraries(env.LIBRARIES || ''),
};

fs.mkdirSync(cfg.dataDir, { recursive: true });
fs.mkdirSync(path.join(cfg.dataDir, 'cache'), { recursive: true });

// Vast server-id, 32 hex tekens zoals Jellyfin
const idFile = path.join(cfg.dataDir, 'server-id');
if (!fs.existsSync(idFile)) fs.writeFileSync(idFile, crypto.randomBytes(16).toString('hex'));
cfg.serverId = fs.readFileSync(idFile, 'utf8').trim();

export const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
export const normId = (s) => String(s || '').replace(/-/g, '').toLowerCase();
export const TICKS = 10_000_000;
