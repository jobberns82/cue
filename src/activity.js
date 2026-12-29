// Wie speelt wat, op welk apparaat en hoe. De apps melden dat zelf (Sessions/Playing); of er omgezet wordt, zien we aan de lopende ffmpeg-sessies.
import { TICKS } from './config.js';
import { itemById } from './db.js';
import { liveSessions } from './sessions.js';
import { commandDevice, deviceConnected } from './socket.js';

// Apps melden elke paar seconden hun voortgang; blijft dat langer dan dit weg, dan is de app weg zonder af te melden
const STALE_MS = 3 * 60_000;
const active = new Map(); // gebruiker + apparaat -> wat daar nu gespeeld wordt
const METHODS = new Set(['DirectPlay', 'DirectStream', 'Transcode']);

export function reportPlayback(c, kind, row) {
  const key = `${c.user.id}:${c.info.deviceid || c.info.token}`;
  if (kind === 'stop') {
    active.delete(key);
    return;
  }
  const now = Date.now();
  const prev = active.get(key);
  active.set(key, {
    userId: c.user.id,
    deviceId: c.info.deviceid || '',
    user: c.user.name,
    device: c.info.device || '',
    client: c.info.client || '',
    version: c.info.version || '',
    itemId: row.id,
    position: Number(c.body.PositionTicks || 0) / TICKS,
    paused: !!c.body.IsPaused,
    reported: METHODS.has(c.body.PlayMethod) ? c.body.PlayMethod : null,
    since: prev && prev.itemId === row.id ? prev.since : now,
    seen: now,
  });
}

// De lopende ffmpeg-sessie voor deze titel (de nieuwste), als die er is
function encoding(itemId) {
  const ss = liveSessions().filter((x) => x.row?.id === itemId && x.args?.how).sort((a, b) => b.seen - a.seen)[0];
  return ss ? ss.args.how : null;
}

// Hoe de video bij de app aankomt: ongewijzigd, alleen anders verpakt, of omgezet
function methodOf(how, reported) {
  if (!how) return reported || 'DirectPlay';
  return how.video === 'copy' ? 'DirectStream' : 'Transcode';
}

function sourceOf(row) {
  const streams = row.streams ? JSON.parse(row.streams) : [];
  const v = streams.find((s) => s.Type === 'Video');
  const a = streams.find((s) => s.Type === 'Audio');
  return {
    container: row.container || null,
    video: v ? { codec: v.Codec, width: v.Width || null, height: v.Height || null, range: v.VideoRangeType || null } : null,
    audio: a ? { codec: a.Codec, channels: a.Channels || null } : null,
  };
}

// Omgezet wordt hoogstens 1920 breed (zie play.js); de hoogte volgt uit de beeldverhouding
function targetHeight(row) {
  const v = sourceOf(row).video;
  if (!v?.width || !v.height) return null;
  return Math.round((v.height * Math.min(1920, v.width)) / v.width / 2) * 2;
}

export function activityList() {
  const now = Date.now();
  const out = [];
  for (const [key, a] of active) {
    if (now - a.seen > STALE_MS) {
      active.delete(key);
      continue;
    }
    const row = itemById(a.itemId);
    if (!row) continue;
    const series = row.series_id ? itemById(row.series_id) : null;
    const how = encoding(row.id);
    out.push({
      id: key,
      user: a.user, device: a.device, client: a.client, version: a.version,
      item: { id: row.id, type: row.type, name: row.name, year: row.year, season: row.season, episode: row.episode, seriesName: series?.name || null, seriesId: row.series_id || null, runtime: (row.runtime_ticks || 0) / TICKS },
      position: a.position, paused: a.paused, since: a.since,
      // Stoppen kan alleen als de app via de WebSocket verbonden is
      canStop: !!a.deviceId && deviceConnected(a.userId, a.deviceId),
      method: methodOf(how, a.reported), how, source: sourceOf(row), targetHeight: how && how.video !== 'copy' ? targetHeight(row) : null,
    });
  }
  return out.sort((x, y) => x.since - y.since);
}

// Stuurt een app de opdracht om te stoppen (zoals Stoppen in het dashboard van Jellyfin)
export function stopActivity(id) {
  const a = active.get(id);
  return !!a && !!a.deviceId && commandDevice(a.userId, a.deviceId, 'Stop');
}
