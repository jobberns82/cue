// Afspelen in de browser: ffmpeg zet het bestand om naar fragmented MP4 (video kopiëren of H.264) en
// haalt tekstondertitels als WebVTT uit het bestand.
import { spawn, spawnSync } from 'node:child_process';
import { db } from './db.js';
import { normId } from './config.js';

const hasZscale = (() => {
  try {
    return /zscale/.test(spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout || '');
  } catch {
    return false;
  }
})();

const TEXT_SUBS = new Set(['subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt', 'text']);

function itemStreams(row) {
  return row.streams ? JSON.parse(row.streams) : [];
}

export function buildArgs(row, { mode = 'remux', start = 0, audio = 0 } = {}) {
  const streams = itemStreams(row);
  const v = streams.find((s) => s.Type === 'Video');
  const auds = streams.filter((s) => s.Type === 'Audio');
  const a = auds[audio] || auds[0];
  const args = ['-v', 'error', '-nostdin'];
  if (start > 0) args.push('-ss', String(start));
  args.push('-i', row.path, '-map', '0:V:0');
  if (a) args.push('-map', `0:a:${Math.max(0, auds.indexOf(a))}`);
  args.push('-sn', '-dn');
  const hdr = v && v.VideoRangeType && v.VideoRangeType !== 'SDR';
  if (mode === 'transcode' || (mode === 'remux' && v && !['h264', 'hevc'].includes(v.Codec))) {
    const filters = [];
    if (hdr && hasZscale) filters.push('zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv');
    filters.push("scale='min(1920,iw)':-2", 'format=yuv420p');
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-vf', filters.join(','));
  } else {
    args.push('-c:v', 'copy');
    if (v?.Codec === 'hevc') args.push('-tag:v', 'hvc1');
  }
  if (a) {
    if (a.Codec === 'aac' && (a.Channels || 2) <= 2) args.push('-c:a', 'copy');
    else args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2');
  }
  args.push('-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-');
  return args;
}

export function registerPlay({ route, send }) {
  route('GET', /^\/iplay\/play\/([0-9a-f]+)\/stream$/, (c) => {
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(normId(c.m[1]));
    if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const mode = c.q.mode === 'transcode' ? 'transcode' : 'remux';
    const args = buildArgs(row, { mode, start: Math.max(0, Number(c.q.start) || 0), audio: Number(c.q.audio) || 0 });
    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let started = false;
    let err = '';
    ff.stderr.on('data', (d) => { err += d; if (err.length > 4000) err = err.slice(-4000); });
    ff.stdout.once('data', () => {
      started = true;
    });
    c.res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    ff.stdout.pipe(c.res);
    const stop = () => { try { ff.kill('SIGKILL'); } catch {} };
    c.res.on('close', stop);
    c.req.on('aborted', stop);
    ff.on('close', (code) => {
      if (code && !started) console.warn(`[play] ffmpeg faalde voor ${row.name}: ${err.trim().split('\n').pop()}`);
      c.res.end();
    });
  });

  // Ondertitel als WebVTT (alleen tekstondertitels)
  route('GET', /^\/iplay\/play\/([0-9a-f]+)\/sub\/(\d+)$/, (c) => {
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(normId(c.m[1]));
    if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const subs = itemStreams(row).filter((s) => s.Type === 'Subtitle');
    const n = Number(c.m[2]);
    const sub = subs[n];
    if (!sub || !TEXT_SUBS.has(sub.Codec)) return send(c.res, 404, { Message: 'Deze ondertitel kan niet in de browser worden getoond' });
    const ff = spawn('ffmpeg', ['-v', 'error', '-nostdin', '-i', row.path, '-map', `0:s:${n}`, '-f', 'webvtt', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    const timer = setTimeout(() => ff.kill('SIGKILL'), 60_000);
    ff.on('close', () => {
      clearTimeout(timer);
      c.res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, max-age=3600' });
      c.res.end(Buffer.concat(chunks));
    });
  });
}
