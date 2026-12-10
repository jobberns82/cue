import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const cfg = {
  port: Number(env.PORT || 8096),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  serverName: 'CUE', // de gekozen naam staat in de instellingen
  // Clients controleren de versie; deze waarde wordt door Swiftfin en Infuse geaccepteerd.
  version: '10.10.7',
  // Versie van CUE zelf (uit package.json)
  appVersion: pkg.version,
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
