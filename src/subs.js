// Ondertitels naast de film (Film.srt, Film.nl.srt, Film.en.forced.srt, ook in een map Subs).
// De lijst wordt bij elk verzoek uit de map gelezen en kort onthouden, zodat een nieuw bestand snel verschijnt.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const EXT = { '.srt': 'srt', '.ass': 'ass', '.ssa': 'ssa', '.vtt': 'webvtt' };
const LANG = {
  nl: 'dut', en: 'eng', de: 'ger', fr: 'fre', es: 'spa', it: 'ita', pt: 'por', sv: 'swe', da: 'dan', no: 'nor', fi: 'fin',
  pl: 'pol', ru: 'rus', tr: 'tur', ja: 'jpn', ko: 'kor', zh: 'chi', ar: 'ara', cs: 'cze', el: 'gre', hu: 'hun', he: 'heb',
};
const NAMES = { dut: 'Nederlands', eng: 'Engels', ger: 'Duits', fre: 'Frans', spa: 'Spaans', ita: 'Italiaans', por: 'Portugees' };
const FLAGS = new Set(['forced', 'default', 'sdh', 'hi', 'cc']);

const dirMemo = new Map();
function listDir(dir) {
  const hit = dirMemo.get(dir);
  if (hit && Date.now() - hit.t < 30_000) return hit.names;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {}
  dirMemo.set(dir, { t: Date.now(), names });
  if (dirMemo.size > 500) dirMemo.delete(dirMemo.keys().next().value);
  return names;
}

function langOf(token) {
  const t = token.toLowerCase();
  if (LANG[t]) return LANG[t];
  if (/^[a-z]{3}$/.test(t)) {
    const alias = { nld: 'dut', deu: 'ger', fra: 'fre', zho: 'chi', ces: 'cze', ell: 'gre' };
    return alias[t] || t;
  }
  return null;
}

// Zoekt de ondertitelbestanden bij één videobestand
export function sidecarFiles(videoPath) {
  if (!videoPath) return [];
  const dir = path.dirname(videoPath);
  const base = path.basename(videoPath, path.extname(videoPath)).toLowerCase();
  const out = [];
  for (const d of [dir, path.join(dir, 'Subs'), path.join(dir, 'Subtitles'), path.join(dir, 'subs')]) {
    for (const name of listDir(d)) {
      const ext = path.extname(name).toLowerCase();
      if (!EXT[ext]) continue;
      const stem = path.basename(name, ext).toLowerCase();
      if (stem !== base && !stem.startsWith(base + '.')) continue;
      const tokens = stem.slice(base.length).split('.').filter(Boolean);
      let language;
      let forced = false;
      let isDefault = false;
      let title;
      for (const t of tokens) {
        if (FLAGS.has(t)) {
          if (t === 'forced') forced = true;
          if (t === 'default') isDefault = true;
          if (t === 'sdh' || t === 'hi' || t === 'cc') title = 'SDH';
        } else if (!language && langOf(t)) language = langOf(t);
      }
      out.push({ file: path.join(d, name), codec: EXT[ext], ext: ext.slice(1), language, forced, isDefault, title });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

// MediaStreams voor de ondertitelbestanden; de nummering gaat verder na de streams in het bestand
export function sidecarStreams(item, embedded) {
  let index = embedded.reduce((m, s) => Math.max(m, s.Index), -1) + 1;
  return sidecarFiles(item.path).map((f) => {
    const i = index++;
    return {
      Index: i,
      Type: 'Subtitle',
      Codec: f.codec,
      Language: f.language,
      IsDefault: f.isDefault,
      IsForced: f.forced,
      IsExternal: true,
      IsTextSubtitleStream: true,
      SupportsExternalStream: true,
      DeliveryMethod: 'External',
      DeliveryUrl: `/Videos/${item.id}/${item.id}/Subtitles/${i}/0/Stream.${f.ext}`,
      Path: f.file,
      Title: f.title,
      DisplayTitle: [NAMES[f.language] || f.language?.toUpperCase(), f.forced ? 'Geforceerd' : null, f.title, f.codec.toUpperCase(), 'Extern'].filter(Boolean).join(' - '),
    };
  });
}

export const embeddedStreams = (row) => (row.streams ? JSON.parse(row.streams) : []);

// Alle streams van een item: die in het bestand en die ernaast
export function allStreams(row) {
  const emb = embeddedStreams(row);
  return [...emb, ...sidecarStreams(row, emb)];
}

const FORMAT = { vtt: 'webvtt', webvtt: 'webvtt', srt: 'srt', subrip: 'srt', ass: 'ass', ssa: 'ass' };
const TEXT = new Set(['subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt', 'text']);
export const isTextSub = (s) => s.IsExternal || TEXT.has(s.Codec);

// Zet een ondertitel (uit het bestand of ernaast) om naar WebVTT, SRT of ASS; null als dat niet kan
export function subtitleBuffer(row, sub, ext = 'vtt') {
  if (!sub || !isTextSub(sub)) return Promise.resolve(null);
  const args = ['-v', 'error', '-nostdin'];
  if (sub.IsExternal) args.push('-i', sub.Path, '-map', '0:s:0');
  else {
    const n = embeddedStreams(row).filter((s) => s.Type === 'Subtitle').findIndex((s) => s.Index === sub.Index);
    if (n < 0) return Promise.resolve(null);
    args.push('-i', row.path, '-map', `0:s:${n}`);
  }
  args.push('-f', FORMAT[String(ext).toLowerCase()] || 'webvtt', '-');
  return new Promise((resolve) => {
    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    const timer = setTimeout(() => ff.kill('SIGKILL'), 60_000);
    ff.on('close', () => {
      clearTimeout(timer);
      const buf = Buffer.concat(chunks);
      resolve(buf.length ? buf : null);
    });
  });
}
