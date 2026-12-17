// Speler in de browser
import { ICONS, api, fmtClock, h, icon, langName, state, toast } from './core.js';
import { render } from './router.js';

// ---------- Speler ----------

export const PLAY_ICON = 'M7 4.5v15l12-7.5z';
ICONS.play = PLAY_ICON;
ICONS.pause = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';
ICONS.full = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
ICONS.cc = 'M3 6h18v12H3zM8 10.5h2.2M8 13.5h2.2M13.5 10.5h2.2M13.5 13.5h2.2';
ICONS.gear = 'M10.46 4.76L10.64 2.30 L13.36 2.30 L13.54 4.76 A7.4 7.4 0 0 1 16.03 5.79L17.90 4.17 L19.83 6.10 L18.21 7.97 A7.4 7.4 0 0 1 19.24 10.46L21.70 10.64 L21.70 13.36 L19.24 13.54 A7.4 7.4 0 0 1 18.21 16.03L19.83 17.90 L17.90 19.83 L16.03 18.21 A7.4 7.4 0 0 1 13.54 19.24L13.36 21.70 L10.64 21.70 L10.46 19.24 A7.4 7.4 0 0 1 7.97 18.21L6.10 19.83 L4.17 17.90 L5.79 16.03 A7.4 7.4 0 0 1 4.76 13.54L2.30 13.36 L2.30 10.64 L4.76 10.46 A7.4 7.4 0 0 1 5.79 7.97L4.17 6.10 L6.10 4.17 L7.97 5.79 A7.4 7.4 0 0 1 10.46 4.76zM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0z';
ICONS.check = 'M5 12.5l4.5 4.5L19 7.5';
ICONS.vol = 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11';

export function parseVtt(text) {
  const cues = [];
  const toS = (t) => {
    const p = t.trim().replace(',', '.').split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
  };
  for (const block of text.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->');
    const body = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, '').trim();
    if (body) cues.push({ s: toS(a), e: toS(b.split(' ')[0]), t: body });
  }
  return cues;
}

export const LANGS = (c) => (c ? langName(c.length === 3 ? ({ nld: 'nl', dut: 'nl', eng: 'en', ger: 'de', deu: 'de', fra: 'fr', fre: 'fr', spa: 'es', ita: 'it', jpn: 'ja' }[c] || c) : c) : 'Onbekend');

export async function openPlayer(id) {
  document.querySelector('.pl')?.remove();
  let r;
  try {
    r = await api(`/cue/api/item/${id}`);
  } catch (e) {
    return toast(e.message);
  }
  const total = r.seconds || 0;
  const audio = (r.streams || []).filter((s) => s.Type === 'Audio');
  const subs = (r.streams || []).filter((s) => s.Type === 'Subtitle');
  const vs = (r.streams || []).find((s) => s.Type === 'Video');
  const tok = encodeURIComponent(state.token);
  // Kan dit apparaat dit HEVC-profiel en niveau (bijvoorbeeld Main 10 op 4K) afspelen? Dat staat niet vast per apparaat maar per bestand.
  const hevcCodec = vs?.Codec === 'hevc' && vs.Profile && vs.Level ? `hvc1.${/10/.test(vs.Profile) ? '2.4' : '1.6'}.L${vs.Level}.B0` : 'hvc1.1.6.L120.B0';
  const hevcOk = !!document.createElement('video').canPlayType(`video/mp4; codecs="${hevcCodec}"`);
  const direct = /mp4|mov|m4v|webm/i.test(r.container || '') && (vs?.Codec === 'h264' || (vs?.Codec === 'hevc' && hevcOk)) && audio.every((a) => ['aac', 'mp3', 'opus', 'alac'].includes(a.Codec));
  let mode = direct ? 'direct' : 'remux';
  let aIdx = Math.max(0, r.defaults?.audio ?? 0);
  if (mode === 'direct' && aIdx !== Math.max(0, audio.findIndex((a) => a.IsDefault))) mode = 'remux'; // de browser speelt het standaardspoor van het bestand, een ander spoor kan alleen via de server
  let base = 0;
  let cues = [];
  let subIdx = -1;
  let burnIdx = null; // stream-index van een beeldondertitel die in de video wordt ingebrand
  let seeking = false;
  let lastSent = 0;
  let nextId = null;
  let failToast = null;

  const video = h('video', { playsinline: true, autoplay: true });
  const subBox = h('div', { class: 'pl-sub' });
  const spinner = h('div', { class: 'pl-spin hidden' });
  const skip = h('button', { class: 'btn primary pl-skip hidden', onclick: () => seek(r.intro.end_s) }, 'Intro overslaan');
  const skipEnd = h('button', { class: 'btn primary pl-skip hidden', onclick: () => seek(r.outro.end_s) }, 'Aftiteling overslaan');
  const nextBtn = h('button', { class: 'btn primary pl-next hidden', onclick: () => nextId && (close(true), openPlayer(nextId)) }, 'Volgende aflevering');
  const seekBar = h('input', { type: 'range', class: 'pl-seek', min: 0, max: Math.max(1, total), step: 1, value: 0 });
  const timeEl = h('span', { class: 'pl-time' }, '0:00');
  const playBtn = h('button', { class: 'pl-btn', title: 'Afspelen of pauzeren (spatie)', onclick: () => togglePlay() }, icon('pause'));
  const menu = h('div', { class: 'pl-menu hidden' });
  const label = r.type === 'Episode' ? `${r.seriesName || ''}  ${r.season}x${String(r.episode ?? '').padStart(2, '0')}` : '';
  const root = h('div', { class: 'pl' },
    video, subBox, spinner,
    h('div', { class: 'pl-top' }, h('button', { class: 'pl-btn', title: 'Sluiten (Esc)', 'aria-label': 'Sluiten', onclick: () => close() }, icon('x')), h('div', { class: 'pl-title' }, h('b', {}, r.name), label ? h('span', {}, label) : null)),
    skip, skipEnd, nextBtn,
    h('div', { class: 'pl-bar' },
      seekBar,
      h('div', { class: 'pl-row' },
        playBtn,
        h('button', { class: 'pl-btn txt', onclick: () => seek(cur() - 10) }, '−10'),
        h('button', { class: 'pl-btn txt', onclick: () => seek(cur() + 10) }, '+10'),
        timeEl, h('span', { class: 'grow' }),
        h('button', { class: 'pl-btn', title: 'Ondertitels', onclick: () => showMenu('sub') }, icon('cc')),
        h('button', { class: 'pl-btn', title: 'Audio en kwaliteit', onclick: () => showMenu('set') }, icon('gear')),
        h('button', { class: 'pl-btn', title: 'Volledig scherm (f)', onclick: () => fs() }, icon('full')))),
    menu);

  const cur = () => base + (video.currentTime || 0);
  const opts = () => `mode=${mode}&audio=${aIdx}&hevc=${hevcOk ? 1 : 0}${burnIdx !== null ? `&sub=${burnIdx}` : ''}`;
  const src = (start) => (mode === 'direct' ? `/Videos/${r.id}/stream?static=true&api_key=${tok}` : `/cue/play/${r.id}/stream?${opts()}&start=${start}&api_key=${tok}`);
  // HLS alleen waar het nodig is (Safari en iOS). Chrome en Edge spelen de gewone stream.
  const useHls = !!video.canPlayType('application/vnd.apple.mpegurl') && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  let sid = null;
  const stopHls = () => { if (sid) { api(`/cue/play/hls/${sid}/stop`, { method: 'POST', body: {} }).catch(() => {}); sid = null; } };
  let loadTok = 0;
  let played = false; // speelde de huidige stream al? Dan is een fout later geen reden om een lagere kwaliteit te kiezen
  // De server meldt waar de stream echt begint (bij alleen verpakken: het sleutelbeeld op of vóór de gekozen tijd);
  // base is dat punt, zodat tijdbalk en ondertitels kloppen
  async function load(start) {
    const tok2 = ++loadTok;
    played = false;
    if (mode === 'direct') {
      stopHls();
      base = 0;
      video.src = src(0);
      if (start > 0) video.addEventListener('loadedmetadata', () => { video.currentTime = start; }, { once: true });
      video.play().catch(() => {});
      return;
    }
    spinner.classList.remove('hidden');
    stopHls();
    try {
      if (useHls) {
        const d = await api(`/cue/play/${r.id}/hls`, { method: 'POST', body: { mode, start: Math.floor(start), audio: aIdx, hevc: hevcOk, sub: burnIdx } });
        if (tok2 !== loadTok) return api(`/cue/play/hls/${d.sid}/stop`, { method: 'POST', body: {} }).catch(() => {});
        sid = d.sid;
        base = d.start ?? Math.floor(start);
        video.src = d.url;
      } else {
        const d = await api(`/cue/play/${r.id}/seekpoint?${opts()}&start=${Math.floor(start)}`);
        if (tok2 !== loadTok) return;
        base = d.start ?? Math.floor(start);
        video.src = src(base);
      }
    } catch (e) {
      spinner.classList.add('hidden');
      return toast(e.message);
    }
    video.play().catch(() => {});
  }
  function seek(t) {
    t = Math.max(0, Math.min(total ? total - 1 : t, t));
    if (mode === 'direct') video.currentTime = t;
    else load(t);
    spinner.classList.remove('hidden');
  }
  function togglePlay() {
    if (video.paused) video.play().catch(() => {}); else video.pause();
  }
  function fs() {
    if (document.fullscreenElement) document.exitFullscreen();
    // iPhone: alleen het videoelement kan schermvullend, in de speler van iOS zelf; die draait mee naar landscape
    else if (document.fullscreenEnabled) root.requestFullscreen();
    else video.webkitEnterFullscreen?.();
  }
  const report = (kind) => {
    // Zoals de Jellyfin-webclient: de app meldt of het bestand direct wordt afgespeeld, anders verpakt of omgezet
    const PLAY_METHOD = { direct: 'DirectPlay', remux: 'DirectStream', transcode: 'Transcode' };
    const body = { ItemId: r.id, PositionTicks: Math.round(cur() * 1e7), IsPaused: video.paused, PlayMethod: PLAY_METHOD[mode] };
    api(kind === 'start' ? '/Sessions/Playing' : kind === 'stop' ? '/Sessions/Playing/Stopped' : '/Sessions/Playing/Progress', { method: 'POST', body }).catch(() => {});
  };
  function close(keepSession) {
    report('stop');
    loadTok++;
    stopHls();
    document.removeEventListener('keydown', keys);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    video.pause(); video.removeAttribute('src'); video.load();
    root.remove();
    document.body.style.overflow = '';
    if (!keepSession) render();
  }
  async function pickSub(i) {
    const wasBurned = burnIdx !== null;
    subIdx = i;
    cues = [];
    subBox.textContent = '';
    burnIdx = null;
    // Beeldondertitel (PGS, VobSub): kan niet als tekst, dus de server brandt hem in de video in
    if (i >= 0 && !subs[i].IsText) {
      burnIdx = subs[i].Index;
      if (mode === 'direct') mode = 'remux';
      return load(cur());
    }
    if (wasBurned) load(cur());
    if (i < 0) return;
    try {
      const res = await fetch(`/cue/play/${r.id}/sub/${i}?api_key=${tok}`);
      if (!res.ok) throw new Error('Ondertitel niet beschikbaar in de browser');
      cues = parseVtt(await res.text());
    } catch (e) {
      subIdx = -1;
      toast(e.message);
    }
  }
  function showMenu(kind) {
    if (!menu.classList.contains('hidden') && menu.dataset.kind === kind) return menu.classList.add('hidden');
    menu.dataset.kind = kind;
    const item = (text, on, fn) => h('button', { class: `pl-mi${on ? ' on' : ''}`, onclick: () => { fn(); menu.classList.add('hidden'); } }, on ? icon('check') : h('i', {}), text);
    if (kind === 'sub') {
      menu.replaceChildren(h('h4', {}, 'Ondertitels'), item('Uit', subIdx < 0, () => pickSub(-1)),
        ...subs.map((s, i) => item(`${LANGS(s.Language)}${s.Title ? ' · ' + s.Title : ''}${s.IsForced ? ' (geforceerd)' : ''}`, subIdx === i, () => pickSub(i))));
    } else {
      menu.replaceChildren(
        audio.length ? h('h4', {}, 'Audio') : null,
        ...audio.map((a, i) => item(`${LANGS(a.Language)} ${String(a.Codec || '').toUpperCase()} ${a.ChannelLayout || ''}`.trim(), aIdx === i, () => { aIdx = i; if (mode === 'direct') mode = 'remux'; load(cur()); })),
        h('h4', {}, 'Kwaliteit'),
        item('Origineel', mode !== 'transcode', () => { const t = cur(); mode = direct ? 'direct' : 'remux'; load(t); }),
        item('Omzetten', mode === 'transcode', () => { const t = cur(); mode = 'transcode'; load(t); }));
    }
    menu.classList.remove('hidden');
  }

  video.addEventListener('playing', () => { played = true; spinner.classList.add('hidden'); playBtn.replaceChildren(icon('pause')); });
  video.addEventListener('seeked', () => { if (video.paused) spinner.classList.add('hidden'); });
  video.addEventListener('pause', () => playBtn.replaceChildren(icon('play')));
  video.addEventListener('waiting', () => spinner.classList.remove('hidden'));
  video.addEventListener('timeupdate', () => {
    const t = cur();
    if (!seeking) seekBar.value = t;
    timeEl.textContent = `${fmtClock(t)}${total ? ' / ' + fmtClock(total) : ''}`;
    const c = cues.find((q) => t >= q.s && t <= q.e);
    subBox.textContent = c ? c.t : '';
    const inIntro = r.intro && t >= r.intro.start_s - 1 && t < r.intro.end_s - 2;
    skip.classList.toggle('hidden', !inIntro);
    // Is er een volgende aflevering, dan staat die klaar vanaf het begin van de aftiteling; anders slaan we de aftiteling over
    const inOutro = r.outro && t >= r.outro.start_s && t < r.outro.end_s - 2;
    skipEnd.classList.toggle('hidden', !(inOutro && !nextId));
    nextBtn.classList.toggle('hidden', !(nextId && total && (r.outro ? t >= r.outro.start_s : t > total - 45)));
    if (Date.now() - lastSent > 10000) { lastSent = Date.now(); report('progress'); }
  });
  video.addEventListener('ended', () => { if (nextId) { close(true); openPlayer(nextId); } else close(); });
  video.addEventListener('error', () => {
    const why = video.error ? ` (${video.error.message || 'fout ' + video.error.code})` : '';
    // Speelde de stream al (bijvoorbeeld na een lange pauze is de sessie verlopen, of het netwerk haperde): opnieuw laden op dezelfde manier
    if (played) return load(cur());
    // Lukt het bestand niet rechtstreeks, dan laat de server het eerst anders verpakken en daarna omzetten voor de browser
    if (mode === 'direct' || mode === 'remux') {
      mode = mode === 'direct' ? 'remux' : 'transcode';
      return load(cur());
    }
    failToast = toast(`Afspelen mislukt${why}`, 20000);
  });
  video.addEventListener('playing', () => { failToast?.remove(); failToast = null; });
  seekBar.addEventListener('input', () => { seeking = true; timeEl.textContent = `${fmtClock(Number(seekBar.value))} / ${fmtClock(total)}`; });
  seekBar.addEventListener('change', () => { seeking = false; seek(Number(seekBar.value)); });
  video.addEventListener('click', () => { menu.classList.add('hidden'); togglePlay(); });
  video.addEventListener('dblclick', fs);
  let idle;
  root.addEventListener('mousemove', () => { root.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => !video.paused && root.classList.add('idle'), 3000); });
  const keys = (e) => {
    if (e.target.tagName === 'INPUT' && e.key !== 'Escape') return;
    const k = e.key;
    if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
    else if (k === 'ArrowLeft') seek(cur() - 10);
    else if (k === 'ArrowRight') seek(cur() + 10);
    else if (k === 'f') fs();
    else if (k === 'm') video.muted = !video.muted;
    else if (k === 'Escape' && !document.fullscreenElement) close();
  };
  document.addEventListener('keydown', keys);

  document.body.append(root);
  document.body.style.overflow = 'hidden';
  const resume = r.resume?.position > 30 && !r.resume.played && (!total || r.resume.position < total - 60) ? r.resume.position : 0;
  load(resume);
  report('start');
  if (resume) toast(`Verder vanaf ${fmtClock(resume)}`);
  // Volgende aflevering klaarzetten
  if (r.type === 'Episode' && r.seriesId) {
    api(`/cue/api/series/${r.seriesId}/episodes`).then((d) => {
      const all = d.seasons.flatMap((s) => s.episodes);
      const i = all.findIndex((e) => e.id === r.id);
      nextId = i >= 0 && all[i + 1] ? all[i + 1].id : null;
    }).catch(() => {});
  }
  // Ondertitel volgens de voorkeur uit Instellingen
  if (r.defaults?.sub >= 0) pickSub(r.defaults.sub);
}
