// Omzetten voor apps die een bestand niet zelf kunnen afspelen (Jellyfin-standaard HLS).
// De app meldt in PlaybackInfo wat hij aankan (DeviceProfile). Past het bestand daar niet in, dan krijgt hij een
// TranscodingUrl: /Videos/{id}/master.m3u8. De lijst beslaat de hele film; stukken van 6 seconden worden met
// ffmpeg gemaakt op het moment dat de app ze vraagt, ook bij spoelen. Direct afspelen blijft de standaard.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from './db.js';
import { normId, TICKS } from './config.js';
import { buildArgs, gpu } from './play.js';
import { mediaSource } from './dto.js';
import { isTextSub } from './subs.js';

const SEG = 6;
const ROOT = path.join(os.tmpdir(), 'iplay-vod');
fs.rmSync(ROOT, { recursive: true, force: true });
fs.mkdirSync(ROOT, { recursive: true });

// ---------- Past het bestand bij de app? ----------

const CONTAINER = { mkv: ['mkv', 'matroska', 'webm'], mp4: ['mp4', 'm4v', 'mov'], m4v: ['mp4', 'm4v', 'mov'], mov: ['mov', 'mp4', 'm4v'], ts: ['ts', 'mpegts'], avi: ['avi'], wmv: ['wmv', 'asf'] };
const CODEC = { h265: 'hevc', hevc: 'hevc', h264: 'h264', avc: 'h264', mpeg2video: 'mpeg2video', mpeg2: 'mpeg2video', eac3: 'eac3', 'e-ac-3': 'eac3', ac3: 'ac3', 'ac-3': 'ac3', aac: 'aac' };
const norm = (c) => CODEC[String(c || '').toLowerCase()] || String(c || '').toLowerCase();
const csv = (v) => String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

function directPlayFits(row, profile) {
  const list = (profile.DirectPlayProfiles || []).filter((p) => !p.Type || p.Type === 'Video');
  if (!list.length) return true; // de app zegt er niets over: gewoon direct afspelen
  const streams = row.streams ? JSON.parse(row.streams) : [];
  const v = streams.find((s) => s.Type === 'Video');
  const a = streams.find((s) => s.Type === 'Audio' && s.IsDefault) || streams.find((s) => s.Type === 'Audio');
  const containers = CONTAINER[row.container] || [row.container];
  return list.some((p) => {
    const cont = csv(p.Container);
    if (cont.length && !cont.some((c) => containers.includes(c))) return false;
    const vc = csv(p.VideoCodec).map(norm);
    if (vc.length && v && !vc.includes(norm(v.Codec))) return false;
    const ac = csv(p.AudioCodec).map(norm);
    if (ac.length && a && !ac.includes(norm(a.Codec))) return false;
    return true;
  });
}

// Moet dit bestand omgezet worden voor deze app?
export function needsTranscode(row, req) {
  if (req.EnableTranscoding === false) return false;
  if (req.EnableDirectPlay === false && req.EnableDirectStream === false) return true;
  const max = Number(req.MaxStreamingBitrate || 0);
  if (max && row.bitrate && row.bitrate > max) return true;
  return !!req.DeviceProfile && !directPlayFits(row, req.DeviceProfile);
}

// MediaSource voor PlaybackInfo: direct afspelen, of met een TranscodingUrl
export function playbackSource(row, c) {
  const req = { ...c.q, ...(c.body || {}) };
  // Query-parameters zijn kleine letters en tekst
  const flag = (k) => (c.body?.[k] !== undefined ? c.body[k] : c.q[k.toLowerCase()] === undefined ? undefined : c.q[k.toLowerCase()] === 'true');
  const ask = {
    DeviceProfile: c.body?.DeviceProfile,
    MaxStreamingBitrate: Number(c.body?.MaxStreamingBitrate || c.q.maxstreamingbitrate || 0),
    EnableDirectPlay: flag('EnableDirectPlay'),
    EnableDirectStream: flag('EnableDirectStream'),
    EnableTranscoding: flag('EnableTranscoding'),
  };
  const playSession = crypto.randomBytes(8).toString('hex');
  const src = mediaSource(row);
  if (!needsTranscode(row, ask)) return { src, playSession };
  const audioIdx = req.AudioStreamIndex ?? req.audiostreamindex;
  const params = new URLSearchParams({
    MediaSourceId: row.id, DeviceId: c.info.deviceid || '', PlaySessionId: playSession, api_key: c.info.token,
    VideoCodec: 'h264', AudioCodec: 'aac', SegmentContainer: 'mp4', TranscodingMaxAudioChannels: '2',
  });
  if (audioIdx !== undefined && audioIdx !== null && audioIdx !== '') params.set('AudioStreamIndex', String(audioIdx));
  if (ask.MaxStreamingBitrate) params.set('MaxStreamingBitrate', String(ask.MaxStreamingBitrate));
  // Tekstondertitels gaan los mee als bestand
  const MediaStreams = src.MediaStreams.map((s) =>
    s.Type === 'Subtitle' && !s.IsExternal && isTextSub(s)
      ? { ...s, IsTextSubtitleStream: true, SupportsExternalStream: true, DeliveryMethod: 'External', DeliveryUrl: `/Videos/${row.id}/${row.id}/Subtitles/${s.Index}/0/Stream.vtt` }
      : s,
  );
  return {
    playSession,
    src: {
      ...src, MediaStreams, SupportsDirectPlay: false, SupportsDirectStream: false, SupportsTranscoding: true,
      TranscodingUrl: `/Videos/${row.id}/master.m3u8?${params}`, TranscodingSubProtocol: 'hls', TranscodingContainer: 'mp4',
    },
  };
}

// ---------- Tijdlijn van stukken na spoelen ----------
// ffmpeg laat elke nieuwe start bij 0 beginnen. Bij het uitleveren tellen we daarom de startpositie op bij de
// tijdstempels (tfdt) in het stuk, zodat de tijdlijn in elke sessie klopt met de lijst.

function boxes(buf, from, to, fn) {
  for (let p = from; p + 8 <= to; ) {
    const size = buf.readUInt32BE(p);
    if (size < 8) break;
    fn(buf.toString('latin1', p + 4, p + 8), p, p + size);
    p += size;
  }
}

// track-id -> timescale uit de init-file
function timescales(init) {
  const out = new Map();
  boxes(init, 0, init.length, (t, s, e) => {
    if (t !== 'moov') return;
    boxes(init, s + 8, e, (t2, s2, e2) => {
      if (t2 !== 'trak') return;
      let id = 0;
      let scale = 0;
      boxes(init, s2 + 8, e2, (t3, s3, e3) => {
        if (t3 === 'tkhd') id = init.readUInt32BE(s3 + 8 + (init[s3 + 8] === 1 ? 20 : 12));
        if (t3 === 'mdia') boxes(init, s3 + 8, e3, (t4, s4) => { if (t4 === 'mdhd') scale = init.readUInt32BE(s4 + 8 + (init[s4 + 8] === 1 ? 20 : 12)); });
      });
      if (id && scale) out.set(id, scale);
    });
  });
  return out;
}

function shiftSegment(buf, offsetSec, scales) {
  if (!offsetSec) return buf;
  boxes(buf, 0, buf.length, (t, s, e) => {
    if (t !== 'moof') return;
    boxes(buf, s + 8, e, (t2, s2, e2) => {
      if (t2 !== 'traf') return;
      let id = 0;
      boxes(buf, s2 + 8, e2, (t3, s3) => {
        if (t3 === 'tfhd') id = buf.readUInt32BE(s3 + 12);
        if (t3 === 'tfdt') {
          const add = Math.round(offsetSec * (scales.get(id) || 0));
          if (buf[s3 + 8] === 1) buf.writeBigUInt64BE(buf.readBigUInt64BE(s3 + 12) + BigInt(add), s3 + 12);
          else buf.writeUInt32BE(buf.readUInt32BE(s3 + 12) + add, s3 + 12);
        }
      });
    });
  });
  return buf;
}

// ---------- Sessies ----------

const sessions = new Map();
const segName = (n) => `seg${String(n).padStart(5, '0')}.m4s`;

function head(ss) {
  let max = -1;
  try {
    for (const f of fs.readdirSync(ss.dir)) {
      const m = f.match(/^seg(\d+)\.m4s$/);
      if (m) max = Math.max(max, Number(m[1]));
    }
  } catch {}
  return max;
}

function stop(ss) {
  if (!ss) return;
  try { ss.ff?.kill('SIGCONT'); ss.ff?.kill('SIGKILL'); } catch {}
  sessions.delete(ss.key);
  fs.rm(ss.dir, { recursive: true, force: true }, () => {});
}
setInterval(() => {
  for (const ss of sessions.values()) if (Date.now() - ss.seen > 10 * 60_000) stop(ss);
}, 30_000).unref();

function start(ss, n) {
  try { ss.ff?.kill('SIGCONT'); ss.ff?.kill('SIGKILL'); } catch {}
  try { for (const f of fs.readdirSync(ss.dir)) if (/^seg\d+\.m4s/.test(f)) fs.rmSync(path.join(ss.dir, f), { force: true }); } catch {}
  const run = (useGpu) => {
    const args = buildArgs(ss.row, { mode: 'transcode', hls: true, start: n * SEG, audio: ss.audio, vod: { time: SEG, number: n }, maxrate: ss.maxrate, useGpu });
    const ff = spawn('ffmpeg', args, { cwd: ss.dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d; if (err.length > 4000) err = err.slice(-4000); });
    ff.on('close', (code) => {
      if (ss.ff !== ff) return;
      // Lukte omzetten met de GPU niet, dan voortaan de processor (zoals bij afspelen in de browser)
      if (code && ff.signalCode == null && ss.args.usesGpu && head(ss) < n) {
        gpu.ok = false;
        console.warn(`[transcode] omzetten met de GPU lukte niet, we gebruiken voortaan de processor: ${err.trim().split('\n').pop()}`);
        return run(false);
      }
      if (code && code !== 255 && code !== null && ff.signalCode == null) {
        ss.failed = err.trim().split('\n').pop() || 'onbekende fout';
        console.warn(`[transcode] ffmpeg faalde voor ${ss.row.name}: ${ss.failed}`);
      }
      ss.running = false;
    });
    ss.ff = ff;
    ss.running = true;
    ss.paused = false;
    ss.first = n;
    ss.failed = null;
    ss.args = args;
  };
  run(undefined);
}

function session(row, q) {
  const key = `${row.id}:${q.playsessionid || q.deviceid || 'x'}:${q.audiostreamindex ?? ''}`;
  let ss = sessions.get(key);
  if (!ss) {
    const streams = row.streams ? JSON.parse(row.streams) : [];
    const auds = streams.filter((s) => s.Type === 'Audio');
    const ordinal = q.audiostreamindex !== undefined ? auds.findIndex((s) => String(s.Index) === String(q.audiostreamindex)) : -1;
    const dir = path.join(ROOT, crypto.randomBytes(8).toString('hex'));
    fs.mkdirSync(dir, { recursive: true });
    ss = { key, row, dir, audio: Math.max(0, ordinal), maxrate: Number(q.maxstreamingbitrate || 0) > 1_000_000 ? Math.round(Number(q.maxstreamingbitrate) * 0.9) : 0, ff: null, running: false, paused: false, seen: Date.now(), first: 0 };
    sessions.set(key, ss);
  }
  ss.seen = Date.now();
  return ss;
}

// Zorgt dat stuk n klaarstaat: wacht erop, of start ffmpeg opnieuw vanaf dat punt (spoelen)
async function ensure(ss, n) {
  // De init-file is bij elke start hetzelfde; we bewaren een kopie zodat spoelen hem niet half overschrijft
  const keep = path.join(ss.dir, 'init.keep');
  if (n < 0 && fs.existsSync(keep)) return keep;
  const file = path.join(ss.dir, n < 0 ? 'init.mp4' : segName(n));
  // De init-file is pas compleet als het eerste stuk klaarstaat
  const ready = () => fs.existsSync(file) && (n >= 0 || (ss.running !== undefined && fs.existsSync(path.join(ss.dir, segName(ss.first)))));
  if (ready()) {
    if (n < 0) {
      fs.copyFileSync(file, keep + '.tmp');
      fs.renameSync(keep + '.tmp', keep);
      return keep;
    }
    return file;
  }
  const target = n < 0 ? 0 : n;
  const h = head(ss);
  const ahead = ss.running && target >= ss.first && target <= Math.max(h, ss.first) + 5;
  if (!ahead) start(ss, target);
  else if (ss.paused) {
    try { ss.ff.kill('SIGCONT'); } catch {}
    ss.paused = false;
  }
  const t0 = Date.now();
  while (!ready() && !ss.failed && Date.now() - t0 < 90_000) await new Promise((r) => setTimeout(r, 150));
  if (!ready()) return null;
  if (n < 0) {
    fs.copyFileSync(file, keep + '.tmp');
    fs.renameSync(keep + '.tmp', keep);
    return keep;
  }
  return file;
}

// Niet te ver vooruit coderen en oude stukken opruimen
function tidy(ss, n) {
  const h = head(ss);
  if (ss.running && !ss.paused && h - n > 25) {
    try { ss.ff.kill('SIGSTOP'); ss.paused = true; } catch {}
  }
  try {
    for (const f of fs.readdirSync(ss.dir)) {
      const m = f.match(/^seg(\d+)\.m4s$/);
      if (m && Number(m[1]) < n - 10) fs.rmSync(path.join(ss.dir, f), { force: true });
    }
  } catch {}
}

// ---------- Routes ----------

function carry(c) {
  const keep = new URLSearchParams();
  for (const [k, v] of new URL(c.req.url, 'http://x').searchParams) if (!/^(starttimeticks|segmentcontainer)$/i.test(k)) keep.set(k, v);
  if (!keep.has('api_key') && c.info.token) keep.set('api_key', c.info.token);
  return keep.toString();
}

export function registerTranscode({ route, send }) {
  const find = (id) => {
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(normId(id));
    return row && row.path ? row : null;
  };
  const playlist = (type) => (c) => {
    const row = find(c.m[1]);
    if (!row) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const qs = carry(c);
    const v = (row.streams ? JSON.parse(row.streams) : []).find((s) => s.Type === 'Video');
    const w = v?.Width ? Math.min(1920, v.Width) : 0;
    const h = v?.Height && v?.Width ? Math.round(((v.Height * w) / v.Width) / 2) * 2 : 0;
    const bw = Number(c.q.maxstreamingbitrate || 0) > 1_000_000 ? Number(c.q.maxstreamingbitrate) : 8_000_000;
    let body;
    if (type === 'master') {
      body = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=${bw},AVERAGE-BANDWIDTH=${Math.round(bw * 0.7)}${w ? `,RESOLUTION=${w}x${h}` : ''},CODECS="avc1.640028,mp4a.40.2"\nmain.m3u8?${qs}\n`;
    } else {
      const total = (row.runtime_ticks || 0) / TICKS;
      const count = Math.max(1, Math.ceil(total / SEG));
      const lines = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${SEG}`, '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD', `#EXT-X-MAP:URI="hls1/main/init.mp4?${qs}"`];
      for (let i = 0; i < count; i++) {
        const len = i === count - 1 && total ? Math.max(0.1, total - i * SEG) : SEG;
        lines.push(`#EXTINF:${len.toFixed(6)},`, `hls1/main/${i}.mp4?${qs}`);
      }
      lines.push('#EXT-X-ENDLIST', '');
      body = lines.join('\n');
    }
    c.res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
    c.res.end(body);
  };
  route('GET', /^\/videos\/([0-9a-f-]+)\/master\.m3u8$/, playlist('master'));
  route('GET', /^\/videos\/([0-9a-f-]+)\/main\.m3u8$/, playlist('main'));

  route('GET', /^\/videos\/([0-9a-f-]+)\/hls1\/main\/(init|\d+)\.(?:mp4|m4s)$/, async (c) => {
    const row = find(c.m[1]);
    if (!row) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const n = c.m[2] === 'init' ? -1 : Number(c.m[2]);
    const ss = session(row, c.q);
    const file = await ensure(ss, n);
    if (!file) return send(c.res, 500, { Message: 'Omzetten lukt niet voor dit bestand' });
    if (n >= 0) tidy(ss, n);
    let buf = fs.readFileSync(file);
    if (n >= 0) {
      if (!ss.scales) ss.scales = timescales(fs.readFileSync(path.join(ss.dir, 'init.keep')));
      buf = shiftSegment(buf, ss.first * SEG, ss.scales);
    }
    c.res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': buf.length, 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
    c.res.end(c.req.method === 'HEAD' ? undefined : buf);
  });
  // Apps melden dat de omzetting klaar is
  route('DELETE', /^\/videos\/activeencodings$/, (c) => {
    for (const ss of [...sessions.values()]) if (!c.q.playsessionid || ss.key.includes(c.q.playsessionid)) stop(ss);
    send(c.res, 204, '');
  });
}

export const transcodeSessions = () => sessions.size;
