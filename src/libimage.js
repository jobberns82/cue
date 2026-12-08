// Afbeelding voor een bibliotheek: een collage van posters met de naam erdoorheen (zoals Jellyfin)
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
import { libraryPicks, libraryTag } from './dto.js';

const W = 1280;
const H = 720;
const FONTS = [
  '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
];
const font = FONTS.find((f) => fs.existsSync(f));
if (!font) console.warn('[libimage] geen lettertype gevonden, bibliotheekafbeeldingen krijgen geen titel');

const dir = path.join(cfg.dataDir, 'cache');
const jobs = new Map();

export function libraryImage(lib) {
  // De naam van het bestand hangt af van de naam en de posters, dus een wijziging geeft vanzelf een nieuwe afbeelding
  const out = path.join(dir, `lib-${lib.id}-${libraryTag(lib)}.jpg`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (jobs.has(out)) return jobs.get(out);
  const files = libraryPicks(lib);
  const textFile = path.join(dir, `lib-${lib.id}.txt`);
  fs.writeFileSync(textFile, lib.name);

  const args = ['-y', '-v', 'error'];
  const chain = [];
  if (files.length) {
    for (const f of files) args.push('-i', f);
    const w = Math.round(W / files.length);
    files.forEach((_, i) => chain.push(`[${i}:v]scale=${w}:${H}:force_original_aspect_ratio=increase,crop=${w}:${H}[c${i}]`));
    chain.push(`${files.length > 1 ? `${files.map((_, i) => `[c${i}]`).join('')}hstack=inputs=${files.length},` : `[c0]`}scale=${W}:${H}[bg]`);
  } else {
    args.push('-f', 'lavfi', '-i', `color=c=0x16213e:s=${W}x${H}`);
    chain.push('[0:v]null[bg]');
  }
  // Donker maken zodat de titel leesbaar is, dan de naam in het midden
  const size = Math.max(48, Math.min(120, Math.floor(1100 / (lib.name.length * 0.68))));
  const text = font
    ? `,drawtext=textfile='${textFile}':expansion=none:fontfile='${font}':fontsize=${size}:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2:shadowcolor=black@0.6:shadowx=3:shadowy=3`
    : '';
  // Zonder posters blijft de effen achtergrond zoals hij is, met posters wordt hij donkerder
  chain.push(`[bg]${files.length ? 'drawbox=x=0:y=0:w=iw:h=ih:color=black@0.5:t=fill' : 'null'}${text}[out]`);
  args.push('-filter_complex', chain.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '3', out);

  const job = new Promise((resolve) => {
    execFile('ffmpeg', args, { timeout: 60_000 }, (err) => {
      fs.rmSync(textFile, { force: true });
      if (err || !fs.existsSync(out)) return resolve(null);
      // Oudere afbeeldingen van deze bibliotheek opruimen
      for (const f of fs.readdirSync(dir)) if (f.startsWith(`lib-${lib.id}-`) && path.join(dir, f) !== out) fs.rmSync(path.join(dir, f), { force: true });
      resolve(out);
    });
  }).finally(() => jobs.delete(out));
  jobs.set(out, job);
  return job;
}
