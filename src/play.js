// Afspelen in de browser: ffmpeg zet het bestand om naar fragmented MP4 (video kopiëren of H.264) en
// haalt tekstondertitels als WebVTT uit het bestand.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { itemById } from './db.js';
import { num } from './http.js';
import { allStreams, isTextSub, subtitleBuffer } from './subs.js';
import { killProc, track, untrack, waitUntil } from './sessions.js';

const hasZscale = (() => {
  try {
    return /zscale/.test(spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout || '');
  } catch {
    return false;
  }
})();

function itemStreams(row) {
  return row.streams ? JSON.parse(row.streams) : [];
}

// GPU-versnelling (VAAPI, bijvoorbeeld AMD of Intel): alleen als de GPU in de container zit en een proefopname lukt
const GPU = '/dev/dri/renderD128';
const hasGpu = (() => {
  if (!fs.existsSync(GPU)) return false;
  try {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-vaapi_device', GPU, '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:d=0.2', '-vf', 'format=nv12,hwupload', '-c:v', 'h264_vaapi', '-f', 'null', '-'], { timeout: 20_000 });
    return r.status === 0;
  } catch {
    return false;
  }
})();
// Mislukt het omzetten met de GPU, dan gebruikt die ene afspeelpoging de processor. Pas na meerdere mislukkingen achter elkaar
// zonder één geslaagde poging ertussen gaan we ervan uit dat de GPU stuk is. Eén vreemd bestand schakelt de GPU dus niet uit.
const GPU_MAX_FAILS = 3;
export const gpu = {
  ok: hasGpu,
  placebo: false,
  fails: 0,
  failed(reason) {
    this.fails++;
    console.warn(`[play] omzetten met de GPU lukte niet (${this.fails}/${GPU_MAX_FAILS}), nu met de processor: ${reason}`);
    if (this.fails >= GPU_MAX_FAILS && this.ok) {
      this.ok = false;
      console.warn('[play] de GPU faalt steeds, we gebruiken voortaan de processor');
    }
  },
  worked() { this.fails = 0; },
};
console.log(`[play] GPU-versnelling: ${hasGpu ? 'aan (VAAPI)' : 'niet beschikbaar, de processor wordt gebruikt'}`);

// HDR omrekenen naar SDR: op de processor (zscale), of op de GPU met Vulkan (libplacebo) als de GPU dat kan
const TONEMAP_CPU = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv';
const TONEMAP_GPU = 'libplacebo=tonemapping=bt.2390:colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv:format=nv12';
// Proefopname met de keten tot en met coderen op de GPU (HDR-formaat erin, SDR eruit). Lukt het niet, dan blijft HDR omrekenen op de processor.
gpu.placebo = hasGpu && (() => {
  try {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-vaapi_device', GPU, '-f', 'lavfi', '-i', 'color=c=black:s=1280x720:d=0.2,format=p010le', '-vf', `${TONEMAP_GPU},hwupload`, '-c:v', 'h264_vaapi', '-f', 'null', '-'], { timeout: 20_000 });
    return r.status === 0;
  } catch {
    return false;
  }
})();
console.log(`[play] HDR omrekenen: ${gpu.placebo ? 'op de GPU (Vulkan)' : 'op de processor'}`);
const HLS_FIRST = 2;
const GPU_DECODE = new Set(['h264', 'hevc']);

// Wordt de video gekopieerd (alleen anders verpakt)? Dat kan als de browser hem kan afspelen (H.264, of HEVC als de browser dat meldt)
function copiesVideo(row, { mode = 'remux', hevc = false, burn = -1 } = {}) {
  const v = itemStreams(row).find((s) => s.Type === 'Video');
  return burn < 0 && mode !== 'transcode' && !!v && (v.Codec === 'h264' || (v.Codec === 'hevc' && hevc));
}

// Bij kopiëren kan het beeld alleen beginnen op een sleutelbeeld. Het startpunt wordt daarom het sleutelbeeld op of vóór
// de gevraagde tijd, zodat de speler weet waar de stream echt begint (tijdbalk en ondertitels kloppen dan).
// Omzetten kan op elk punt beginnen: dan blijft de gevraagde tijd. Het resultaat geeft bij herhaling hetzelfde antwoord.
// ffmpeg begint bij -ss X met kopiëren op het sleutelbeeld op of vóór X - 3/23 s (die marge neemt ffmpeg zelf bij video met B-frames).
// Daarom start ffmpeg op sleutelbeeld + MARGIN en zoekt ffprobe op dezelfde plek als ffmpeg: zo kiezen beide hetzelfde sleutelbeeld.
const MARGIN = 0.2;
const FFMPEG_BACKOFF = 3 / 23;
export function seekPoint(row, opts) {
  const start = Math.max(0, Number(opts.start) || 0);
  if (!start || !copiesVideo(row, opts)) return Promise.resolve(start);
  return new Promise((resolve) => {
    let out = '';
    const p = spawn('ffprobe', ['-v', 'error', '-select_streams', 'V:0', '-read_intervals', `${start + MARGIN - FFMPEG_BACKOFF}%+#1`, '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', row.path], { stdio: ['ignore', 'pipe', 'ignore'] });
    const timer = setTimeout(() => p.kill('SIGKILL'), 10_000);
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => {
      clearTimeout(timer);
      const t = parseFloat(out);
      resolve(Number.isFinite(t) && t >= 0 && t <= start + MARGIN ? t : start);
    });
    p.on('error', () => { clearTimeout(timer); resolve(start); });
  });
}

// De video wordt gekopieerd als de browser hem kan afspelen (H.264, of HEVC als de browser dat meldt), anders omgezet naar H.264.
// vod = { time, number }: HLS in vaste stukken van `time` seconden vanaf stuk `number`, voor de lijst van /Videos/{id}/main.m3u8
export function buildArgs(row, { mode = 'remux', start = 0, audio = 0, hls = false, hevc = false, useGpu = gpu.ok, vod = null, maxrate = 0, burn = -1 } = {}) {
  const streams = itemStreams(row);
  const v = streams.find((s) => s.Type === 'Video');
  const auds = streams.filter((s) => s.Type === 'Audio');
  const a = auds[audio] || auds[0];
  // Beeldondertitels (PGS, VobSub) worden in de video gebrand: dat kan alleen met omzetten op de processor
  const burning = burn >= 0;
  if (burning) useGpu = false;
  const copy = copiesVideo(row, { mode, hevc, burn });
  const hdr = !!(v && v.VideoRangeType && v.VideoRangeType !== 'SDR');
  const gpuDecode = useGpu && !copy && v && GPU_DECODE.has(v.Codec);
  // Met de GPU en Vulkan rekent libplacebo HDR om; anders de processor. Bij inbranden (processor) altijd zscale.
  const gpuTone = useGpu && gpu.placebo;
  const TONEMAP = gpuTone ? TONEMAP_GPU : TONEMAP_CPU;
  const args = ['-v', 'error', '-nostdin'];
  // Sneller starten: de eerste 30 seconden meteen, daarna 4x de afspeelsnelheid
  if (hls) args.push('-readrate', '4', '-readrate_initial_burst', '30');
  args.push('-analyzeduration', '3000000', '-probesize', '10000000');
  // Bij kopiëren is start een sleutelbeeld (seekPoint); met MARGIN kiest ffmpeg precies dat sleutelbeeld
  if (start > 0) args.push('-ss', String(copy ? start + MARGIN : start), ...(vod ? ['-copyts'] : []));
  if (useGpu && !copy) args.push(...(gpuDecode
    // De GPU krijgt een naam en gaat naar de decoder én de filters (hwupload na het omrekenen heeft die nodig)
    ? ['-init_hw_device', `vaapi=va:${GPU}`, '-filter_hw_device', 'va', '-hwaccel', 'vaapi', '-hwaccel_device', 'va', '-hwaccel_output_format', 'vaapi']
    : ['-vaapi_device', GPU]));
  args.push('-i', row.path);
  // Inbranden: eerst HDR omrekenen, dan de ondertitel over het beeld, dan verkleinen. Alles in één filtergraaf, want -vf mag niet op een filter_complex-uitvoer.
  if (burning) {
    const tone = hdr && hasZscale;
    args.push('-filter_complex', `[0:V:0]${tone ? TONEMAP : 'null'}[v];[v][0:s:${burn}]overlay=eof_action=pass,scale='min(1920,iw)':-2,format=yuv420p[burned]`, '-map', '[burned]');
  }
  else args.push('-map', '0:V:0');
  if (a) args.push('-map', `0:a:${Math.max(0, auds.indexOf(a))}`);
  args.push('-sn', '-dn');
  if (copy) {
    args.push('-c:v', 'copy');
    if (v.Codec === 'hevc') args.push('-tag:v', 'hvc1');
  } else if (useGpu) {
    // Verkleinen op de GPU, HDR omrekenen naar SDR op 1080p-formaat, coderen op de GPU
    const tone = hdr && (gpuTone || hasZscale);
    const size = "w='min(1920,iw)':h=-2";
    // Eerst verkleinen, dan HDR omrekenen: libplacebo krijgt dan nooit een beeld groter dan 1080p
    const filters = gpuDecode
      ? [`scale_vaapi=${size}:format=${tone ? 'p010' : 'nv12'}`, ...(tone ? ['hwdownload', 'format=p010le', TONEMAP, ...(gpuTone ? [] : ['format=nv12']), 'hwupload'] : [])]
      : gpuTone && tone
        ? ["scale='min(1920,iw)':-2", TONEMAP, 'hwupload']
        : [...(tone ? [TONEMAP] : []), "scale='min(1920,iw)':-2", 'format=nv12', 'hwupload'];
    // Vaste kwaliteit, tenzij de app een maximale bitrate vraagt: dan variabele bitrate met die bovengrens (bij -qp negeert de GPU de grens)
    args.push('-c:v', 'h264_vaapi', ...(maxrate ? ['-rc_mode', 'VBR', '-b:v', String(Math.round(maxrate * 0.8))] : ['-qp', '23']), '-vf', filters.join(','));
  } else {
    const filters = [];
    if (hdr && hasZscale) filters.push(TONEMAP);
    filters.push("scale='min(1920,iw)':-2", 'format=yuv420p');
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', ...(burning ? [] : ['-vf', filters.join(',')]));
  }
  const audioCopy = !!a && a.Codec === 'aac' && (a.Channels || 2) <= 2;
  if (a) args.push(...(audioCopy ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2']));
  if (maxrate && !copy) args.push('-maxrate', String(maxrate), '-bufsize', String(maxrate * 2));
  // Vaste stukken van 6 seconden, voor elke start met de echte tijd van de film (-copyts + frag_discont),
  // zodat stukken van verschillende ffmpeg-runs (na spoelen) gewoon op elkaar aansluiten
  const SEGMENT = vod ? vod.time : 6;
  if (hls) {
    // Bij de browserspeler is het eerste stuk korter (HLS_FIRST), zodat het afspelen eerder begint
    const first = vod ? SEGMENT : HLS_FIRST;
    if (!copy) args.push('-force_key_frames', `expr:gte(t,${first}+n_forced*${SEGMENT})`);
    args.push('-f', 'hls', ...(vod ? [] : ['-hls_init_time', String(first)]), '-hls_time', String(SEGMENT), '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4',
      '-hls_segment_options', 'movflags=+frag_discont+frag_keyframe+empty_moov+default_base_moof', '-hls_segment_filename', 'seg%05d.m4s');
    if (vod) args.push('-hls_list_size', '0', '-start_number', String(vod.number), '-hls_flags', 'independent_segments+temp_file', 'ff.m3u8');
    else args.push('-hls_playlist_type', 'event', '-hls_flags', 'independent_segments', 'index.m3u8');
  } else {
    args.push('-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-');
  }
  args.usesGpu = !!(useGpu && !copy);
  // Hoe dit omgezet wordt, voor het activiteitenscherm
  args.how = { video: copy ? 'copy' : useGpu ? 'gpu' : 'cpu', audio: a ? (audioCopy ? 'copy' : 'aac') : null, tone: !copy && hdr && (gpuTone || hasZscale) ? (gpuTone ? 'gpu' : 'cpu') : null, burn: burning };
  return args;
}

// HLS-sessies voor Safari en iOS: die kunnen een doorlopende MP4-stroom niet afspelen, HLS wel
const HLS_ROOT = path.join(os.tmpdir(), 'cue-hls');
const sessions = new Map();
fs.rmSync(HLS_ROOT, { recursive: true, force: true });
fs.mkdirSync(HLS_ROOT, { recursive: true });

function stopSession(sid) {
  const ss = sessions.get(sid);
  if (!ss) return;
  ss.stopped = true; // gestopt door de speler of opgeruimd: dat is geen fout van ffmpeg of de GPU
  killProc(ss.ff);
  sessions.delete(sid);
  untrack(ss);
  fs.rm(ss.dir, { recursive: true, force: true }, () => {});
}

// Gekozen beeldondertitel (stream-index): het nummer onder de ondertitels in het bestand, zoals ffmpeg ze telt. -1 voor tekst of niets.
function burnOrdinal(row, index) {
  if (index === undefined || index === null || index === '') return -1;
  const embedded = (row.streams ? JSON.parse(row.streams) : []).filter((s) => s.Type === 'Subtitle' && !s.IsExternal);
  return embedded.findIndex((s) => String(s.Index) === String(index) && !isTextSub(s));
}

// De opties die voor beide afspeelwegen (stream en HLS) hetzelfde uit de aanvraag komen
function playOptions(row, input) {
  return { start: Math.max(0, num(input.start)), audio: num(input.audio), burn: burnOrdinal(row, input.sub) };
}

export function registerPlay({ route, send }) {
  route('POST', /^\/cue\/play\/([0-9a-f]+)\/hls$/, async (c) => {
    const row = itemById(c.m[1]);
    if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const mode = c.body.mode === 'transcode' ? 'transcode' : 'remux';
    const opts = { ...playOptions(row, c.body), mode, hls: true, hevc: !!c.body.hevc };
    opts.start = await seekPoint(row, opts);
    const sid = crypto.randomBytes(16).toString('hex');
    const dir = path.join(HLS_ROOT, sid);
    fs.mkdirSync(dir, { recursive: true });
    const ready = async () => {
      try { return /#EXTINF/.test(await fsp.readFile(path.join(dir, 'index.m3u8'), 'utf8')); } catch { return false; }
    };
    // Start ffmpeg en wacht tot er minstens één segment klaar staat
    const launch = async (useGpu) => {
      const args = buildArgs(row, { ...opts, useGpu });
      const ff = spawn('ffmpeg', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      ff.stderr.on('data', (d) => { err += d; if (err.length > 4000) err = err.slice(-4000); });
      // keepBehind: stukken die achter de speler blijven staan; daarvoor worden ze opgeruimd (zie pace in sessions.js)
      const ss = { ff, dir, row, args, seen: Date.now(), failed: false, paused: false, keepBehind: 30, usesGpu: args.usesGpu, err: () => err.trim().split('\n').pop(), stop: () => stopSession(sid), runStart: Date.now(),
        // ffmpeg stond stil: de sessie stopt, de speler kan opnieuw beginnen
        unstick: () => {
          console.warn(`[play] ffmpeg stond stil voor ${row.name}, de sessie is gestopt`);
          if (args.usesGpu) gpu.failed('ffmpeg stond stil');
          stopSession(sid);
        } };
      ff.on('close', (code) => {
        if (code && code !== 255) ss.failed = true;
        ss.wake?.();
      });
      track(ss);
      sessions.set(sid, ss);
      await waitUntil(dir, ready, ss);
      return ss;
    };
    // Is de sessie intussen gestopt (de speler begon opnieuw of de sessie werd opgeruimd), dan is er niets om te melden
    const gone = () => send(c.res, 409, { Message: 'Sessie gestopt' });
    let ss = await launch(gpu.ok);
    if (ss.stopped) return gone();
    if (!(await ready()) && ss.usesGpu) {
      gpu.failed(ss.err());
      killProc(ss.ff);
      untrack(ss);
      await fsp.rm(dir, { recursive: true, force: true });
      await fsp.mkdir(dir, { recursive: true });
      ss = await launch(false);
      if (ss.stopped) return gone();
    }
    if (ss.usesGpu && (await ready())) gpu.worked();
    if (!(await ready())) {
      console.warn(`[play] hls ffmpeg faalde voor ${row.name}: ${ss.err()}`);
      stopSession(sid);
      return send(c.res, 500, { Message: 'Omzetten mislukt' });
    }
    send(c.res, 200, { sid, url: `/cue/play/hls/${sid}/index.m3u8`, start: opts.start });
  });
  route('POST', /^\/cue\/play\/hls\/([0-9a-f]{32})\/stop$/, (c) => { stopSession(c.m[1]); send(c.res, 204, ''); });
  // De sessie-id is het geheim; Safari stuurt bij segmenten geen token mee
  route('GET', /^\/cue\/play\/hls\/([0-9a-f]{32})\/([\w.-]+)$/, (c) => {
    const ss = sessions.get(c.m[1]);
    if (!ss) return send(c.res, 404, { Message: 'Sessie verlopen' });
    ss.seen = Date.now();
    // Het gevraagde stuk bepaalt het tempo: niet te ver vooruit omzetten en oude stukken opruimen
    const seg = c.m[2].match(/^seg(\d+)\.m4s$/);
    if (seg) ss.want = Number(seg[1]);
    const file = path.join(ss.dir, c.m[2]);
    if (!file.startsWith(ss.dir + path.sep) || !fs.existsSync(file)) return send(c.res, 404, { Message: 'Niet gevonden' });
    const type = file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp4';
    // Een segment kan tussen controleren en lezen verdwijnen (sessie gestopt, oud segment opgeruimd): dan een nette 404 in plaats van een fout
    fsp.readFile(file).then((buf) => {
      c.res.writeHead(200, { 'Content-Type': type, 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
      c.res.end(buf);
    }, () => send(c.res, 404, { Message: 'Niet gevonden' }));
  }, { auth: false });

  // Waar de stream echt begint (zie seekPoint); de speler vraagt dit vóór het laden van de stream
  route('GET', /^\/cue\/play\/([0-9a-f]+)\/seekpoint$/, async (c) => {
    const row = itemById(c.m[1]);
    if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const mode = c.q.mode === 'transcode' ? 'transcode' : 'remux';
    send(c.res, 200, { start: await seekPoint(row, { ...playOptions(row, c.q), mode, hevc: c.q.hevc === '1' }) });
  });

  route('GET', /^\/cue\/play\/([0-9a-f]+)\/stream$/, async (c) => {
    const row = itemById(c.m[1]);
    if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const mode = c.q.mode === 'transcode' ? 'transcode' : 'remux';
    const opts = { ...playOptions(row, c.q), mode, hevc: c.q.hevc === '1' };
    opts.start = await seekPoint(row, opts);
    if (c.res.destroyed) return; // de speler vroeg intussen al iets anders
    let ff = null;
    // Ook de gewone stream telt mee voor het maximum aan gelijktijdige ffmpeg-sessies; zonder wachttijd, want een gepauzeerde film blijft staan
    const ss = { row, args: null, seen: Date.now(), noIdle: true, stop: () => killProc(ff) };
    track(ss);
    const run = (useGpu) => {
      const args = buildArgs(row, { ...opts, useGpu });
      ss.args = args;
      ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const proc = ff;
      let started = false;
      let err = '';
      proc.stderr.on('data', (d) => { err += d; if (err.length > 4000) err = err.slice(-4000); });
      // Pas antwoorden als er beeld is, zodat een mislukte start nog kan terugvallen op de processor
      proc.stdout.on('data', () => { ss.seen = Date.now(); });
      proc.stdout.once('data', (first) => {
        started = true;
        if (args.usesGpu) gpu.worked();
        c.res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
        c.res.write(first);
        proc.stdout.pipe(c.res);
      });
      proc.on('close', (code) => {
        if (started) return c.res.end();
        if (proc.signalCode || c.res.destroyed) return; // gestopt of verbroken: geen fout van ffmpeg of de GPU
        const reason = err.trim().split('\n').pop();
        if (args.usesGpu) {
          gpu.failed(reason);
          return run(false);
        }
        console.warn(`[play] ffmpeg faalde voor ${row.name}: ${reason}`);
        send(c.res, 500, { Message: 'Omzetten mislukt' });
      });
    };
    run(gpu.ok);
    const stop = () => { untrack(ss); killProc(ff); };
    c.res.on('close', stop);
    c.req.on('aborted', stop);
  });

  // Ondertitel als WebVTT (bestand naast de film)
  route('GET', /^\/cue\/play\/([0-9a-f]+)\/sub\/(\d+)$/, async (c) => {
    const row = itemById(c.m[1]);
    if (!row || !row.path) return send(c.res, 404, { Message: 'Item niet gevonden' });
    const sub = allStreams(row).filter((s) => s.Type === 'Subtitle')[Number(c.m[2])];
    const buf = await subtitleBuffer(row, sub, 'vtt');
    if (!buf) return send(c.res, 404, { Message: 'Ondertitel niet beschikbaar in de browser' });
    c.res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, max-age=3600' });
    c.res.end(buf);
  });
}
