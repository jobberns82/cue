// WebSocket zoals Jellyfin (/socket): apps horen direct als iets verandert (gezien, voortgang, favoriet, nieuwe titels)
// en kunnen een afspeelopdracht krijgen (stoppen vanuit Activiteit). Zonder extra pakketten: het protocol (RFC 6455) staat hieronder.
import crypto from 'node:crypto';
import { userByToken } from './db.js';
import { bus } from './bus.js';
import { userData } from './dto.js';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 64 * 1024;
const PING_MS = 30_000;
const clients = new Set(); // { socket, user, deviceId, alive }

function frame(opcode, payload = Buffer.alloc(0)) {
  const len = payload.length;
  const head = len < 126 ? Buffer.from([0x80 | opcode, len])
    : len < 65536 ? Buffer.from([0x80 | opcode, 126, len >> 8, len & 255])
      : Buffer.concat([Buffer.from([0x80 | opcode, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(len)); return b; })()]);
  return Buffer.concat([head, payload]);
}

function sendTo(cl, type, data) {
  if (cl.socket.destroyed) return;
  cl.socket.write(frame(1, Buffer.from(JSON.stringify({ MessageType: type, MessageId: crypto.randomUUID().replace(/-/g, ''), ...(data !== undefined ? { Data: data } : {}) }))));
}

function drop(cl) {
  clients.delete(cl);
  cl.socket.destroy();
}

// Leest de frames van een app. Berichten van een app zijn altijd gemaskeerd en klein (KeepAlive, abonnementen).
function onData(cl, chunk) {
  cl.buf = Buffer.concat([cl.buf, chunk]);
  while (cl.buf.length >= 2) {
    const b = cl.buf;
    const opcode = b[0] & 15;
    let len = b[1] & 127;
    let off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > MAX_FRAME || !(b[1] & 128)) return drop(cl);
    if (b.length < off + 4 + len) return;
    const mask = b.subarray(off, off + 4);
    const data = Buffer.from(b.subarray(off + 4, off + 4 + len));
    for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
    cl.buf = b.subarray(off + 4 + len);
    cl.alive = true;
    if (opcode === 8) { cl.socket.end(frame(8)); clients.delete(cl); return; }
    if (opcode === 9) { cl.socket.write(frame(10, data)); continue; }
    if (opcode !== 1) continue;
    let msg;
    try { msg = JSON.parse(data.toString('utf8')); } catch { continue; }
    if (msg?.MessageType === 'KeepAlive') sendTo(cl, 'KeepAlive');
  }
}

// Koppelt /socket aan de HTTP-server
export function attachSocket(server) {
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname.toLowerCase().replace(/^\/emby(?=\/)/, '').replace(/\/+$/, '');
    const key = req.headers['sec-websocket-key'];
    if (!['/socket', '/embywebsocket'].includes(pathname) || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return socket.destroy();
    const q = Object.fromEntries([...url.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
    const auth = String(req.headers['x-emby-authorization'] || req.headers.authorization || '');
    const token = q.api_key || q.apikey || req.headers['x-emby-token'] || (auth.match(/Token="?([^",]+)/i) || [])[1] || '';
    const user = userByToken(token);
    if (!user) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      return;
    }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    const cl = { socket, user, deviceId: q.deviceid || user.device_id || '', alive: true, buf: Buffer.alloc(0) };
    clients.add(cl);
    socket.on('data', (d) => onData(cl, d));
    socket.on('close', () => clients.delete(cl));
    socket.on('error', () => drop(cl));
    // Zoals Jellyfin: de app stuurt elke 30 seconden (de helft hiervan) een KeepAlive
    sendTo(cl, 'ForceKeepAlive', 60);
  });
  // Verbindingen die niet meer antwoorden worden gesloten
  setInterval(() => {
    for (const cl of [...clients]) {
      if (!cl.alive) { drop(cl); continue; }
      cl.alive = false;
      if (!cl.socket.destroyed) cl.socket.write(frame(9));
    }
  }, PING_MS).unref();
}

export const closeSockets = () => { for (const cl of [...clients]) drop(cl); };

// Bericht aan alle verbindingen van een gebruiker (of iedereen bij userId null)
export function broadcast(type, data, userId = null) {
  for (const cl of clients) if (!userId || cl.user.id === userId) sendTo(cl, type, data);
}

// Afspeelopdracht aan één apparaat; false als dat apparaat geen verbinding heeft
export function commandDevice(userId, deviceId, command) {
  let hit = false;
  for (const cl of clients) {
    if (cl.user.id === userId && cl.deviceId && cl.deviceId === deviceId) {
      sendTo(cl, 'Playstate', { Command: command });
      hit = true;
    }
  }
  return hit;
}

export const deviceConnected = (userId, deviceId) => [...clients].some((cl) => cl.user.id === userId && cl.deviceId === deviceId);

// Gewijzigde kijkgegevens (gezien, voortgang, favoriet) gaan per gebruiker gebundeld naar diens apps, zoals Jellyfin's UserDataChanged
const pendingData = new Map(); // gebruiker -> set met item-id's
bus.on('userdata', (userId, itemId) => {
  if (!clients.size) return;
  if (!pendingData.has(userId)) {
    pendingData.set(userId, new Set());
    setTimeout(() => {
      const ids = [...pendingData.get(userId)];
      pendingData.delete(userId);
      broadcast('UserDataChanged', { UserId: userId, UserDataList: ids.map((id) => userData(userId, id)) }, userId);
    }, 1000).unref();
  }
  pendingData.get(userId).add(itemId);
});

// Na een scan met wijzigingen: apps vernieuwen hun bibliotheken
bus.on('library', (libraryIds) => {
  broadcast('LibraryChanged', { CollectionFolders: libraryIds, FoldersAddedTo: libraryIds, FoldersRemovedFrom: [], ItemsAdded: [], ItemsRemoved: [], ItemsUpdated: [] });
});
