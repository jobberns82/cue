import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { cfg, md5 } from './config.js';

export const db = new DatabaseSync(path.join(cfg.dataDir, 'iplay.db'));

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

-- Eigen keuzes per titel (poster, vastgezette TMDB-koppeling): blijven bestaan ook als een titel even uit de bibliotheek verdwijnt
CREATE TABLE IF NOT EXISTS item_keep (
  id TEXT PRIMARY KEY, custom_poster TEXT, tmdb_id INTEGER, tmdb_lock INTEGER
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
    ['file_name', 'TEXT'], ['disp_name', 'TEXT'], ['disp_sort', 'TEXT'], ['nfo_title', 'TEXT'], ['nfo_orig', 'TEXT'], ['nfo_overview', 'TEXT'],
    ['nfo_genres', 'TEXT'], ['nfo_rating', 'REAL'], ['nfo_mtime', 'INTEGER'], ['tmdb_title', 'TEXT'], ['tmdb_orig', 'TEXT'],
    ['tmdb_overview', 'TEXT'], ['tmdb_genres', 'TEXT'], ['tmdb_rating', 'REAL'],
    ['tmdb_json', 'TEXT'], ['nfo_json', 'TEXT'], ['extra', 'TEXT'], ['custom_poster', 'TEXT'], ['tmdb_lock', 'INTEGER']]) {
    if (!have.has(col)) db.exec(`ALTER TABLE items ADD COLUMN ${col} ${type}`);
  }
}

{
  const have = new Set(db.prepare('PRAGMA table_info(libraries)').all().map((c) => c.name));
  if (!have.has('meta')) db.exec("ALTER TABLE libraries ADD COLUMN meta TEXT DEFAULT 'both'");
  if (!have.has('title_mode')) db.exec('ALTER TABLE libraries ADD COLUMN title_mode TEXT');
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

export function setPassword(id, password) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').run(salt, hashPassword(password, salt), id);
}

export function checkLogin(name, password) {
  const u = db.prepare('SELECT * FROM users WHERE name = ?').get(name);
  if (!u) return null;
  const a = Buffer.from(u.hash, 'hex');
  const b = Buffer.from(hashPassword(password || '', u.salt), 'hex');
  return crypto.timingSafeEqual(a, b) ? u : null;
}

export function ensureAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;
  let pw = cfg.adminPassword;
  let generated = false;
  if (!pw) {
    pw = crypto.randomBytes(9).toString('base64url');
    generated = true;
  }
  createUser(cfg.adminUser, pw, true);
  console.log(`[iplay] Beheerder aangemaakt: ${cfg.adminUser}`);
  if (generated) console.log(`[iplay] Gegenereerd wachtwoord (eenmalig getoond): ${pw}`);
}

export function createToken(userId, info) {
  const token = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  db.prepare(
    'INSERT INTO tokens (token,user_id,device_id,device,client,version,created,last_seen) VALUES (?,?,?,?,?,?,?,?)',
  ).run(token, userId, info.deviceId || '', info.device || '', info.client || '', info.version || '', now, now);
  return token;
}

export function userByToken(token) {
  if (!token) return null;
  const row = db
    .prepare('SELECT u.*, t.device_id, t.device, t.client, t.version AS app_version FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ?')
    .get(token);
  if (row) db.prepare('UPDATE tokens SET last_seen = ? WHERE token = ?').run(Date.now(), token);
  return row || null;
}

// ---------- Gebruikersdata (kijkvoortgang) ----------

export function getUserData(userId, itemId) {
  return (
    db.prepare('SELECT * FROM userdata WHERE user_id = ? AND item_id = ?').get(userId, itemId) || {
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

// Keuzes die al in items stonden overnemen in item_keep
db.exec(`INSERT OR IGNORE INTO item_keep (id, custom_poster, tmdb_id, tmdb_lock)
  SELECT id, custom_poster, CASE WHEN tmdb_lock = 1 THEN tmdb_id END, tmdb_lock FROM items WHERE custom_poster IS NOT NULL OR tmdb_lock = 1`);

export function keepSet(id, patch) {
  const cur = db.prepare('SELECT * FROM item_keep WHERE id = ?').get(id) || { id, custom_poster: null, tmdb_id: null, tmdb_lock: null };
  const n = { ...cur, ...patch };
  if (!n.custom_poster && !n.tmdb_lock) db.prepare('DELETE FROM item_keep WHERE id = ?').run(id);
  else db.prepare('INSERT OR REPLACE INTO item_keep (id, custom_poster, tmdb_id, tmdb_lock) VALUES (?,?,?,?)').run(id, n.custom_poster, n.tmdb_id, n.tmdb_lock);
}

// Na een scan: keuzes terugzetten bij titels waar ze (door verwijderen en weer toevoegen) kwijt zijn
export function keepRestore() {
  db.exec(`UPDATE items SET custom_poster = (SELECT custom_poster FROM item_keep k WHERE k.id = items.id)
    WHERE custom_poster IS NULL AND id IN (SELECT id FROM item_keep WHERE custom_poster IS NOT NULL)`);
  db.exec(`UPDATE items SET tmdb_lock = 1, tmdb_id = (SELECT tmdb_id FROM item_keep k WHERE k.id = items.id)
    WHERE tmdb_lock IS NULL AND id IN (SELECT id FROM item_keep WHERE tmdb_lock = 1)`);
}

// Bibliotheken zonder eigen titelvoorkeur nemen de huidige algemene keuze over
db.exec("UPDATE libraries SET title_mode = COALESCE((SELECT value FROM settings WHERE key = 'titleMode'), 'nl') WHERE title_mode IS NULL");
