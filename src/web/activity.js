// Pagina: Activiteit, wat er nu gespeeld wordt
import { api, emptyState, fmtClock, h, icon, imgUrl, pageHead, toast } from './core.js';

let timer = null;
// Stopt het verversen als je de pagina verlaat
export function stopActivityTimer() {
  clearInterval(timer);
  timer = null;
}

const CODEC = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1', vp9: 'VP9', mpeg2video: 'MPEG-2', vc1: 'VC-1', eac3: 'E-AC-3', ac3: 'AC-3', aac: 'AAC', dts: 'DTS', truehd: 'TrueHD', flac: 'FLAC', opus: 'Opus', mp3: 'MP3' };
const codec = (c) => CODEC[String(c || '').toLowerCase()] || String(c || '').toUpperCase();
const RES = (px) => (!px ? '' : px >= 2000 ? '4K' : px >= 1000 ? '1080p' : px >= 700 ? '720p' : `${px}p`);
const CHANNELS = { 1: 'mono', 2: 'stereo', 6: '5.1', 8: '7.1' };

// Bron: "HEVC 4K HDR10 · E-AC-3 5.1"
function sourceText(src) {
  const v = src.video;
  const a = src.audio;
  const video = v ? [codec(v.codec), RES(v.height), v.range && v.range !== 'SDR' ? v.range : ''].filter(Boolean).join(' ') : '';
  const audio = a ? [codec(a.codec), CHANNELS[a.channels] || (a.channels ? `${a.channels} kanalen` : '')].filter(Boolean).join(' ') : '';
  return [video, audio].filter(Boolean).join(' · ');
}

// Waar het naartoe omgezet wordt: H.264, hoogstens 1080p breed, met HDR naar SDR
const targetText = (s) => {
  if (!s.how || s.how.video === 'copy') return '';
  const t = ['H.264', RES(s.targetHeight)].filter(Boolean).join(' ');
  const v = s.source?.video;
  // Niets te melden als het beeld al H.264 in dezelfde hoogte is (alleen audio of ondertitel verandert)
  return v && /^h264$/i.test(v.codec || '') && RES(v.height) === RES(s.targetHeight) && !s.how.tone ? '' : t;
};

const ENGINE = { gpu: 'de GPU', cpu: 'de processor' };

// Wat er met het bestand gebeurt, in gewone woorden
function details(s) {
  const how = s.how;
  if (s.method === 'DirectPlay') return ['Het bestand wordt ongewijzigd verstuurd.'];
  if (!how) return [s.method === 'Transcode' ? 'De app meldt dat er wordt omgezet.' : 'De app meldt dat het anders wordt verpakt.'];
  if (how.video === 'copy') {
    return [`Video wordt gekopieerd, ${how.audio === 'aac' ? 'audio wordt omgezet naar AAC' : 'audio wordt gekopieerd'}.`];
  }
  const out = [`Video wordt omgezet naar H.264 met ${ENGINE[how.video]}${how.video === 'gpu' ? ' (VAAPI)' : ''}.`];
  if (how.tone) out.push(`HDR wordt omgerekend naar SDR met ${ENGINE[how.tone]}${how.tone === 'gpu' ? ' (Vulkan)' : ''}.`);
  if (how.burn) out.push('Ondertitel wordt in het beeld gebrand.');
  if (how.audio === 'aac') out.push('Audio wordt omgezet naar AAC.');
  return out;
}

const METHOD = { DirectPlay: ['Direct afspelen', 'accent'], DirectStream: ['Direct stream', ''], Transcode: ['Omzetten', 'run'] };

function title(i) {
  if (i.type === 'Episode') return [i.seriesName, `${i.season != null ? i.season : '?'}x${String(i.episode ?? 0).padStart(2, '0')} ${i.name}`].filter(Boolean).join(' · ');
  return i.year ? `${i.name} (${i.year})` : i.name;
}

function card(s) {
  const [label, cls] = METHOD[s.method] || METHOD.DirectPlay;
  s.target = targetText(s);
  const pct = s.item.runtime ? Math.min(100, Math.round((s.position / s.item.runtime) * 100)) : 0;
  return h('div', { class: 'act' },
    h('div', { class: 'act-poster' }, h('img', { src: imgUrl(s.item.seriesId || s.item.id, 'Primary', 200), alt: '', loading: 'lazy', onerror: (e) => e.target.remove() })),
    h('div', { class: 'act-info' },
      h('b', {}, title(s.item)),
      h('p', {}, [s.user, s.device, [s.client, s.version].filter(Boolean).join(' ')].filter(Boolean).join(' · ')),
      h('div', { class: 'act-how' },
        h('span', { class: `pill ${cls}` }, label),
        h('span', {}, sourceText(s.source) + (s.target ? ` → ${s.target}` : ''))),
      ...details(s).map((t) => h('small', {}, t)),
      h('div', { class: 'tbar' }, h('div', { style: `width:${pct}%` })),
      h('small', {}, `${s.paused ? 'Gepauzeerd' : 'Speelt'} · ${fmtClock(s.position)} van ${fmtClock(s.item.runtime)}`)),
    s.canStop ? h('button', { class: 'btn small icon act-stop', title: 'Afspelen stoppen', onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await api('/cue/api/activity/stop', { method: 'POST', body: { id: s.id } }); toast('Stopopdracht verstuurd'); } catch (err) { toast(err.message); e.currentTarget.disabled = false; }
    } }, icon('stop')) : null);
}

export async function pageActivity() {
  const wrap = h('div', {}, pageHead('Activiteit'));
  const content = h('div', { class: 'content' });
  wrap.append(content);
  const draw = async () => {
    let list;
    try { list = await api('/cue/api/activity'); } catch { return; }
    if (!content.isConnected && content.dataset.drawn) { stopActivityTimer(); return; }
    content.dataset.drawn = '1';
    // Alleen opnieuw tekenen als er iets verandert, zodat niets knippert
    const key = JSON.stringify(list.map((s) => [s.id, s.item.id, s.method, s.how, s.paused, s.canStop, Math.floor(s.position / 5)]));
    if (content.dataset.key === key) return;
    content.dataset.key = key;
    content.replaceChildren(list.length ? h('div', { class: 'card' }, list.map(card)) : emptyState('Niets aan het afspelen'));
  };
  await draw();
  clearInterval(timer);
  timer = setInterval(draw, 3000);
  return wrap;
}
