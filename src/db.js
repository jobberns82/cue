import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { cfg, md5, normId } from './config.js';
import { bus } from './bus.js';

// Een installatie van vóór de naam CUE heeft nog iplay.db: die wordt één keer hernoemd
const dbFile = path.join(cfg.dataDir, 'cue.db');
const legacy = path.join(cfg.dataDir, 'iplay.db');
if (!fs.existsSync(dbFile) && fs.existsSync(legacy)) {
  for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(legacy + ext)) fs.renameSync(legacy + ext, dbFile + ext);
}
export const db = new DatabaseSync(dbFile);

// Oude voorvertoningen (tijdbalkbeeldjes) zijn uit CUE gehaald: tabel en bestanden opruimen
db.exec('DROP TABLE IF EXISTS trickplay');
fs.rmSync(path.join(cfg.dataDir, 'trickplay'), { recursive: true, force: true });

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE COLLATE NOCASE,
  salt TEXT,
  hash TEXT,
  admin INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT,
  device_id TEXT,
  device TEXT,
  client TEXT,
  version TEXT,
  created INTEGER,
  last_seen INTEGER
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  type TEXT,
  parent_id TEXT,
  library_id TEXT,
  series_id TEXT,
  season_id TEXT,
  name TEXT,
  sort_name TEXT,
  year INTEGER,
  season INTEGER,
  episode INTEGER,
  path TEXT,
  container TEXT,
  size INTEGER,
  bitrate INTEGER,
  runtime_ticks INTEGER,
  streams TEXT,
  image_path TEXT,
  backdrop_path TEXT,
  added INTEGER,
  mtime INTEGER,
  seen INTEGER
);
CREATE INDEX IF NOT EXISTS items_parent ON items(parent_id);
CREATE INDEX IF NOT EXISTS items_library ON items(library_id);
CREATE INDEX IF NOT EXISTS items_series ON items(series_id);
CREATE INDEX IF NOT EXISTS items_season ON items(season_id);
CREATE INDEX IF NOT EXISTS items_type ON items(type);

CREATE TABLE IF NOT EXISTS libraries (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE COLLATE NOCASE,
  kind TEXT,
  paths TEXT,
  created INTEGER
);

CREATE TABLE IF NOT EXISTS episode_meta (
  series_id TEXT, season INTEGER, episode INTEGER, name TEXT, overview TEXT, still TEXT, runtime INTEGER,
  PRIMARY KEY (series_id, season, episode)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS userdata (
  user_id TEXT,
  item_id TEXT,
  position INTEGER DEFAULT 0,
  played INTEGER DEFAULT 0,
  play_count INTEGER DEFAULT 0,
  favorite INTEGER DEFAULT 0,
  last_played INTEGER,
  PRIMARY KEY (user_id, item_id)
);
`);

// Kolommen voor metadata (TMDB), toegevoegd aan bestaande databases
{
  const have = new Set(db.prepare('PRAGMA table_info(items)').all().map((c) => c.name));
  for (const [col, type] of [['overview', 'TEXT'], ['genres', 'TEXT'], ['rating', 'REAL'], ['tmdb_id', 'INTEGER'], ['tmdb_poster', 'TEXT'], ['tmdb_backdrop', 'TEXT'], ['meta_at', 'INTEGER'],
    ['file_name', 'TEXT'], ['disp_name', 'TEXT'], ['disp_sort', 'TEXT'], ['tmdb_title', 'TEXT'], ['tmdb_orig', 'TEXT'],
    ['tmdb_overview', 'TEXT'], ['tmdb_genres', 'TEXT'], ['tmdb_rating', 'REAL'],
    ['tmdb_json', 'TEXT'], ['extra', 'TEXT'], ['custom_poster', 'TEXT'], ['custom_backdrop', 'TEXT'], ['custom_logo', 'TEXT'], ['tmdb_lock', 'INTEGER'], ['chapters', 'TEXT']]) {
    if (!have.has(col)) db.exec(`ALTER TABLE items ADD COLUMN ${col} ${type}`);
  }
  // NFO-bestanden worden niet meer gelezen: de oude kolommen opruimen
  for (const col of ['nfo_title', 'nfo_orig', 'nfo_overview', 'nfo_genres', 'nfo_rating', 'nfo_mtime', 'nfo_json']) {
    if (have.has(col)) db.exec(`ALTER TABLE items DROP COLUMN ${col}`);
  }
}

{
  const have = new Set(db.prepare('PRAGMA table_info(libraries)').all().map((c) => c.name));
  if (!have.has('meta')) db.exec("ALTER TABLE libraries ADD COLUMN meta TEXT DEFAULT 'tmdb'");
  if (!have.has('title_mode')) db.exec('ALTER TABLE libraries ADD COLUMN title_mode TEXT');
  // De Uitgelicht-balk bestaat niet meer
  if (have.has('featured')) db.exec('ALTER TABLE libraries DROP COLUMN featured');
}

// ---------- Gebruikers ----------

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

export function createUser(name, password, admin = false) {
  const salt = crypto.randomBytes(16).toString('hex');
  const id = md5('user:' + name.toLowerCase());
  db.prepare('INSERT INTO users (id,name,salt,hash,admin) VALUES (?,?,?,?,?)').run(
    id, name, salt, hashPassword(password, salt), admin ? 1 : 0,
  );
  return id;
}

export function checkLogin(name, password) {
  const u = db.prepare('SELECT * FROM users WHERE name = ?').get(name);
  if (!u) return null;
  const a = Buffer.from(u.hash, 'hex');
  const b = Buffer.from(hashPassword(password || '', u.salt), 'hex');
  return crypto.timingSafeEqual(a, b) ? u : null;
}

// Nieuw wachtwoord instellen; alle andere sessies van deze gebruiker worden afgemeld
export function changePassword(user, current, next, keepToken) {
  if (!checkLogin(user.name, current)) return false;
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').run(salt, hashPassword(next, salt), user.id);
  db.prepare('DELETE FROM tokens WHERE user_id = ? AND token != ?').run(user.id, keepToken);
  return true;
}

export const userById = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
export const userIds = () => db.prepare('SELECT id FROM users').all().map((u) => u.id);
export const hasUsers = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0;

export function createToken(userId, info) {
  const token = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  db.prepare(
    'INSERT INTO tokens (token,user_id,device_id,device,client,version,created,last_seen) VALUES (?,?,?,?,?,?,?,?)',
  ).run(token, userId, info.deviceId || '', info.device || '', info.client || '', info.version || '', now, now);
  return token;
}

// Uitloggen: het token is daarna ongeldig
export function revokeToken(token) {
  db.prepare('DELETE FROM tokens WHERE token = ?').run(token || '');
}

// Tokens die een jaar niet gebruikt zijn, worden bij het opstarten opgeruimd
db.prepare('DELETE FROM tokens WHERE last_seen < ?').run(Date.now() - 365 * 86_400_000);

// Bijhouden wanneer een apparaat voor het laatst gezien is hoeft niet bij elk verzoek (een pagina met posters doet er honderden): eens per minuut is genoeg
const SEEN_EVERY_MS = 60_000;
const tokenQuery = db.prepare('SELECT u.*, t.device_id, t.device, t.client, t.version AS app_version, t.last_seen FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ?');
const touchToken = db.prepare('UPDATE tokens SET last_seen = ? WHERE token = ?');

// ---------- API-sleutels ----------
// Een sleutel is voor andere apps en werkt als de beheerder die hem aanmaakte.
// Alleen een hash wordt bewaard; de sleutel zelf is één keer zichtbaar.

db.exec('CREATE TABLE IF NOT EXISTS api_keys (id TEXT PRIMARY KEY, name TEXT NOT NULL, user_id TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, last_used INTEGER)');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function createApiKey(userId, name) {
  const key = crypto.randomBytes(16).toString('hex');
  const id = crypto.randomBytes(8).toString('hex');
  db.prepare('INSERT INTO api_keys (id,name,user_id,key_hash,created) VALUES (?,?,?,?,?)').run(id, name, userId, sha256(key), Date.now());
  return { id, key };
}

export const listApiKeys = () => db.prepare('SELECT id, name, created, last_used AS lastUsed FROM api_keys ORDER BY created').all();
export const deleteApiKey = (id) => Number(db.prepare('DELETE FROM api_keys WHERE id = ?').run(id).changes) > 0;

const keyQuery = db.prepare('SELECT u.*, k.id AS key_id, COALESCE(k.last_used, 0) AS last_seen FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ?');
const touchKey = db.prepare('UPDATE api_keys SET last_used = ? WHERE id = ?');

// De gebruiker bij een token van een apparaat of bij een API-sleutel
export function userByToken(token) {
  if (!token) return null;
  const row = tokenQuery.get(token);
  if (row) {
    if (Date.now() - row.last_seen > SEEN_EVERY_MS) touchToken.run(Date.now(), token);
    return row;
  }
  const key = keyQuery.get(sha256(token));
  if (key && Date.now() - key.last_seen > SEEN_EVERY_MS) touchKey.run(Date.now(), key.key_id);
  return key || null;
}

// ---------- Gebruikersdata (kijkvoortgang) ----------

const itemQuery = db.prepare('SELECT * FROM items WHERE id = ?');
// Eén item op id (met of zonder streepjes), of undefined
export const itemById = (id) => itemQuery.get(normId(id));

const userDataQuery = db.prepare('SELECT * FROM userdata WHERE user_id = ? AND item_id = ?');
export function getUserData(userId, itemId) {
  return (
    userDataQuery.get(userId, itemId) || {
      position: 0, played: 0, play_count: 0, favorite: 0, last_played: null,
    }
  );
}

export function setUserData(userId, itemId, patch) {
  const cur = getUserData(userId, itemId);
  const next = { ...cur, ...patch };
  db.prepare(
    `INSERT INTO userdata (user_id,item_id,position,played,play_count,favorite,last_played)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(user_id,item_id) DO UPDATE SET
       position=excluded.position, played=excluded.played, play_count=excluded.play_count,
       favorite=excluded.favorite, last_played=excluded.last_played`,
  ).run(userId, itemId, next.position, next.played, next.play_count, next.favorite, next.last_played);
  bus.emit('userdata', userId, itemId);
  return next;
}

// ---------- Instellingen ----------

export function getSetting(key, fallback) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? r.value : fallback;
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
}

export function delSetting(key) {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

// Bibliotheken zonder eigen titelvoorkeur nemen de huidige algemene keuze over
db.exec("UPDATE libraries SET title_mode = COALESCE((SELECT value FROM settings WHERE key = 'titleMode'), 'nl') WHERE title_mode IS NULL");

// Oude keuzes voor de informatie: lokaal en online werd TMDB, alleen lokaal werd uit
db.exec("UPDATE libraries SET meta = CASE meta WHEN 'local' THEN 'off' ELSE 'tmdb' END WHERE meta IN ('both', 'local', 'online')");
