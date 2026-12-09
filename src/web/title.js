// Pagina: titel, acteur en de aflevering-onderdelen
import { CERT, rail, api, dataTable, emptyState, fmtBytes, fmtClock, fmtDate, fmtDur, h, icon, imgUrl, langName, modal, pageHead, pickImage, state, tmdbUrl, toast } from './core.js';
import { editMenu, posterGrid } from './library.js';
import { openPlayer } from './player.js';
import { render } from './router.js';
import { selector } from './select.js';

// De sporen van een bestand als regels: soort en omschrijving. Ondertitels zijn tekst of beeld (beeld kan een app niet altijd zelf tonen)
function streamLines(r) {
  const video = r.streams.filter((s) => s.Type === 'Video');
  const audio = r.streams.filter((s) => s.Type === 'Audio');
  const subs = r.streams.filter((s) => s.Type === 'Subtitle');
  return [
    ...video.map((s) => ['Video', `${s.Width}x${s.Height} ${String(s.Codec || '').toUpperCase()}${s.VideoRangeType && s.VideoRangeType !== 'SDR' ? ' ' + s.VideoRangeType : ''}${s.BitDepth > 8 ? ` ${s.BitDepth}-bit` : ''}`]),
    ...audio.map((s) => ['Audio', [s.Language, String(s.Codec || '').toUpperCase(), s.ChannelLayout, s.Title].filter(Boolean).join(' ')]),
    ...subs.map((s) => ['Ondertitel', [s.Language, String(s.Codec || '').toUpperCase(), s.IsText ? 'tekst' : 'beeld', s.IsForced ? 'geforceerd' : '', s.Title].filter(Boolean).join(' ')]),
  ];
}

// Bestandsgegevens en sporen, gebruikt in het detailvenster en in het paneel van afleveringen
export function fileInfo(r) {
  const kv = [
    ['Titel', r.name],
    r.seriesName ? ['Serie', r.seriesName] : null,
    r.season != null ? ['Seizoen en aflevering', `${r.season}x${String(r.episode ?? '').padStart(2, '0')}`] : null,
    r.year ? ['Jaar', r.year] : null,
    r.fileName && r.fileName !== r.name ? ['Naam in de map', r.fileName] : null,
    r.originalTitle && r.originalTitle !== r.name ? ['Originele titel', r.originalTitle] : null,
    r.seconds ? ['Duur', fmtDur(r.seconds)] : null,
    r.intro ? ['Intro', `${fmtClock(r.intro.start_s)} tot ${fmtClock(r.intro.end_s)} (${r.intro.source})`] : null,
    r.size ? ['Grootte', fmtBytes(r.size)] : null,
    r.container ? ['Container', r.container.toUpperCase()] : null,
    r.bitrate ? ['Bitrate', `${(r.bitrate / 1e6).toFixed(1)} Mbit/s`] : null,
    ['Toegevoegd', fmtDate(r.added)],
    ['Bestand', r.path],
  ].filter(Boolean);
  const streamRows = streamLines(r);
  return [
    h('dl', { class: 'kv' }, kv.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    streamRows.length
      ? [h('h3', { style: 'margin:24px 0 8px;font-size:0.95rem' }, 'Sporen'),
         h('div', { class: 'card' }, dataTable([{ label: 'Soort' }, { label: 'Details', cls: 'wrap' }].map((c, i) => ({ ...c, render: (row) => row[i] })), streamRows))]
      : null,
  ];
}

// Afbeeldingen van een titel: poster, wallpaper en logo. Kies van TMDB (ook van een andere titel), een eigen bestand of de standaard
export const IMAGE_KINDS = {
  poster: { tab: 'Poster', width: 800, png: false, none: 'TMDB heeft geen posters voor deze titel.' },
  backdrop: { tab: 'Wallpaper', width: 1920, png: false, none: 'TMDB heeft geen wallpapers voor deze titel.' },
  logo: { tab: 'Logo', width: 600, png: true, none: 'TMDB heeft geen logo\'s voor deze titel.' },
};

export function imagesDialog(r, first = 'poster') {
  const type = r.type === 'Series' ? 'tv' : 'movie';
  let kind = first;
  let source = r.tmdbId ? { id: r.tmdbId, label: r.name } : null;
  let cache = null;
  const tabs = h('div', { class: 'seg', style: 'margin-bottom:14px' });
  const grid = h('div', { class: 'pgrid' });
  const info = h('div', { class: 'hint', style: 'margin:0 0 10px' });
  const q = h('input', { type: 'text', value: r.fileName || r.name, placeholder: 'Zoek een andere titel' });
  const res = h('div', { class: 'idl', style: 'margin-bottom:14px' });
  const foot = h('div', { style: 'display:contents' });
  let m;
  const done = () => { state.imgBust = Date.now(); m.close(); toast(`${IMAGE_KINDS[kind].tab} gewijzigd`); render(); };

  function draw() {
    tabs.replaceChildren(...Object.entries(IMAGE_KINDS).map(([k, v]) =>
      h('button', { type: 'button', class: k === kind ? 'on' : '', onclick: () => { kind = k; draw(); } }, v.tab)));
    grid.className = `pgrid ${kind}`;
    const list = cache?.[kind];
    info.textContent = source ? `${IMAGE_KINDS[kind].tab} van ${source.label}` : 'Deze titel is nog niet bij TMDB gevonden. Zoek hierboven de juiste titel.';
    if (!cache) grid.replaceChildren(...(source ? [h('div', { class: 'hint' }, 'Laden…')] : []));
    else grid.replaceChildren(...(list.length ? list.map((x) => h('div', { class: 'pp', title: x.lang ? x.lang.toUpperCase() : 'zonder tekst', onclick: async () => {
      try { await api(`/cue/api/item/${r.id}/image/${kind}/tmdb`, { method: 'POST', body: { path: x.path } }); done(); } catch (e) { toast(e.message); }
    } }, h('img', { loading: 'lazy', alt: '', src: tmdbUrl(x.path, kind === 'backdrop' ? 'w500' : 'w342') }), x.lang ? h('span', {}, x.lang.toUpperCase()) : null)) : [h('div', { class: 'hint' }, IMAGE_KINDS[kind].none)]));
    foot.replaceChildren(...[
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        const data = await pickImage(IMAGE_KINDS[kind]);
        if (!data) return toast('Geen afbeelding gekozen');
        try { await api(`/cue/api/item/${r.id}/image/${kind}`, { method: 'PUT', body: { data } }); done(); } catch (e) { toast(e.message); }
      } }, 'Eigen bestand kiezen…'),
      r.custom?.[kind] ? h('button', { class: 'btn', type: 'button', onclick: async () => { await api(`/cue/api/item/${r.id}/image/${kind}`, { method: 'DELETE' }); done(); } }, `Standaard ${IMAGE_KINDS[kind].tab.toLowerCase()}`) : null].filter(Boolean));
  }
  async function load() {
    cache = null;
    draw();
    if (!source) return;
    try {
      cache = await api(`/cue/api/tmdb-images?type=${type}&id=${source.id}`);
    } catch (e) {
      cache = { poster: [], backdrop: [], logo: [] };
      toast(e.message);
    }
    draw();
  }
  async function search() {
    res.replaceChildren(h('div', { class: 'hint' }, 'Zoeken…'));
    try {
      const d = await api(`/cue/api/tmdb-search?type=${type}&q=${encodeURIComponent(q.value)}`);
      res.replaceChildren(...d.results.slice(0, 6).map((x) => h('div', { class: 'idr', onclick: () => { res.replaceChildren(); source = { id: x.id, label: `${x.title}${x.year ? ` (${x.year})` : ''}` }; load(); } },
        h('div', { class: 'idp' }, x.poster ? h('img', { alt: '', src: tmdbUrl(x.poster, 'w92') }) : null),
        h('div', {}, h('b', {}, x.title, x.year ? ` (${x.year})` : ''), x.original && x.original !== x.title ? h('em', {}, x.original) : null))));
    } catch (e) {
      res.replaceChildren(h('div', { class: 'hint' }, e.message));
    }
  }
  m = modal({
    title: 'Afbeeldingen wijzigen',
    wide: true,
    body: h('div', {},
      tabs,
      h('form', { class: 'idrow', onsubmit: (e) => { e.preventDefault(); search(); } }, q, h('button', { class: 'btn primary', type: 'submit' }, 'Zoek titel')),
      res, info, grid),
    footer: foot,
  });
  if (source) load();
  else { draw(); search(); }
}

// Titel opnieuw identificeren: zoeken bij TMDB en een resultaat kiezen
export function identifyDialog(r) {
  const isSeries = r.type === 'Series';
  const q = h('input', { type: 'text', value: r.fileName || r.name, placeholder: 'Titel' });
  const yr = h('input', { type: 'number', value: r.year || '', placeholder: 'Jaar', style: 'width:110px' });
  const out = h('div', { class: 'idl' });
  const m = modal({
    title: 'Titel opnieuw identificeren',
    wide: true,
    body: h('div', {},
      h('div', { class: 'hint', style: 'margin-bottom:12px' }, `Zoek de juiste ${isSeries ? 'serie' : 'film'} bij TMDB. Je keuze wordt vastgezet, zodat een volgende scan hem niet weer verandert.`),
      h('form', { class: 'idrow', onsubmit: (e) => { e.preventDefault(); search(); } }, q, yr, h('button', { class: 'btn primary', type: 'submit' }, 'Zoeken')),
      out,
      r.tmdbLocked ? h('button', { class: 'btn', style: 'margin-top:12px', type: 'button', onclick: async () => { await api(`/cue/api/item/${r.id}/identify`, { method: 'POST', body: { auto: true } }); m.close(); toast('Weer automatisch zoeken'); render(); } }, 'Weer automatisch laten zoeken') : null),
  });
  async function search() {
    out.replaceChildren(h('div', { class: 'hint' }, 'Zoeken…'));
    try {
      const d = await api(`/cue/api/tmdb-search?type=${isSeries ? 'tv' : 'movie'}&q=${encodeURIComponent(q.value)}${yr.value ? `&year=${encodeURIComponent(yr.value)}` : ''}`);
      out.replaceChildren(...(d.results.length ? d.results.map((x) => h('div', { class: `idr${x.id === r.tmdbId ? ' cur' : ''}`, onclick: async () => {
        out.replaceChildren(h('div', { class: 'hint' }, 'Gegevens ophalen…'));
        try {
          await api(`/cue/api/item/${r.id}/identify`, { method: 'POST', body: { tmdbId: x.id } });
          state.imgBust = Date.now();
          m.close();
          toast('Titel gekoppeld');
          render();
        } catch (e) { toast(e.message); search(); }
      } },
        h('div', { class: 'idp' }, x.poster ? h('img', { alt: '', src: tmdbUrl(x.poster, 'w92') }) : null),
        h('div', {}, h('b', {}, x.title, x.year ? ` (${x.year})` : ''), x.original && x.original !== x.title ? h('em', {}, x.original) : null, h('p', {}, x.overview || 'Geen omschrijving')))) : [h('div', { class: 'hint' }, 'Niets gevonden. Probeer een andere schrijfwijze of laat het jaar weg.')]));
    } catch (e) {
      out.replaceChildren(h('div', { class: 'hint' }, e.message));
    }
  }
  search();
}

// Titelpagina: achtergrond, logo, kwaliteit, gegevens, regie en acteurs, en verwante titels uit je eigen bibliotheek
export function showTitle(id) {
  location.hash = `#/title/${id}`;
}

// Een zachte tint uit de poster over de achtergrond van de titelpagina
export function ambientTint(el, url) {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0, 8, 8);
      const d = x.getImageData(0, 0, 8, 8).data;
      let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) {
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        const wt = 0.15 + (mx - mn) / 255; // kleurrijke pixels tellen zwaarder dan grijs
        r += d[i] * wt; g += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
      }
      el.style.setProperty('--surf', `color-mix(in srgb, var(--surface) 90%, rgb(${Math.round(r / w)}, ${Math.round(g / w)}, ${Math.round(b / w)}))`);
    } catch { /* geen tint, de standaardkleur blijft */ }
  };
  img.src = url;
}

export async function pageTitle(id) {
  const r = await api(`/cue/api/item/${id}`);
  const isEp = r.type === 'Episode';
  // Een aflevering toont de beeld- en castgegevens van de serie, met haar eigen titel, omschrijving en bestand
  const base = isEp ? await api(`/cue/api/item/${r.seriesId}`) : r;
  const epData = r.type === 'Series' || isEp ? await api(`/cue/api/series/${base.id}/episodes`).catch(() => null) : null;
  const x = base.extra || {};
  const panel = h('div', { class: 'dv' });
  ambientTint(panel, imgUrl(base.id, 'Primary', 60));
  const isSeries = r.type === 'Series';
  const meta = [];
  if (r.year) meta.push(h('span', { class: 'jr' }, r.year));
  if (x.cert) meta.push(h('span', { class: 'kw', title: CERT[x.cert] ? `Kijkwijzer: ${CERT[x.cert]}` : '' }, x.cert));
  if (x.langs?.length) meta.push(h('span', {}, h('b', {}, x.langs.length > 1 ? 'Talen: ' : 'Taal: '), x.langs.slice(0, 4).map(langName).join(', ')));
  if (r.rating) meta.push(h('span', {}, `★ ${r.rating.toFixed(1).replace('.', ',')}`));
  const mins = r.seconds ? Math.round(r.seconds / 60) : x.runtime;
  if (mins) meta.push(h('span', {}, h('b', {}, isSeries ? 'Duur per aflevering: ' : 'Duur: '), mins >= 60 ? `${Math.floor(mins / 60)} u ${mins % 60} min` : `${mins} min`));
  const vs = (r.streams || []).find((st) => st.Type === 'Video');
  if (vs) {
    const hgt = Math.max(vs.Height || 0, Math.round((vs.Width || 0) * 9 / 16));
    const res = hgt >= 2000 ? '4K' : hgt >= 1000 ? '1080p' : hgt >= 700 ? '720p' : hgt ? 'SD' : '';
    const vr = String(vs.VideoRangeType || '');
    const hdr = /DOVI/i.test(vr) ? 'Dolby Vision' : /HDR10Plus/i.test(vr) ? 'HDR10+' : /HDR10/i.test(vr) ? 'HDR10' : /HLG/i.test(vr) ? 'HLG' : '';
    const text = [res, hdr].filter(Boolean).join(' ');
    if (text) meta.push(h('span', { title: `${vs.Width}x${vs.Height}` }, h('b', {}, text)));
  }
  if (isSeries && r.seasons) meta.push(h('span', {}, `${r.seasons} ${r.seasons === 1 ? 'seizoen' : 'seizoenen'}${r.episodes ? `, ${r.episodes} afleveringen` : ''}`));
  if (base.genres?.length) meta.push(h('span', {}, base.genres.join(', ')));

  const title = h('h1', {}, isEp ? base.name : r.name);
  const logoSrc = base.custom.logo ? imgUrl(base.id, 'Logo', 500) : x.logo ? tmdbUrl(x.logo, 'w500') : null;
  const logo = logoSrc ? h('img', { class: 'dv-logo', alt: base.name, src: logoSrc }) : null;
  if (logo) logo.addEventListener('error', () => logo.replaceWith(h('h1', {}, base.name)));
  const epLine = isEp ? h('h2', { class: 'dv-ep' }, `${r.season ?? ''}×${String(r.episode ?? '').padStart(2, '0')} · ${r.name}`) : null;

  const overview = h('p', { class: 'dv-overview' }, r.overview || 'Er is nog geen uitleg beschikbaar.');
  const moreBtn = h('button', { class: 'dv-more', type: 'button', hidden: true, onclick: () => {
    const open = overview.classList.toggle('open');
    moreBtn.textContent = open ? 'Minder' : 'Meer…';
  } }, 'Meer…');

  const actions = h('div', { class: 'dv-actions' },
    (() => {
      if (isSeries) {
        const all = (epData?.seasons || []).flatMap((sx) => sx.episodes);
        const nx = all.find((e) => e.id === epData?.next);
        if (!nx) return null;
        const lbl = `${nx.season}x${String(nx.episode ?? '').padStart(2, '0')}`;
        return h('button', { class: 'btn primary', onclick: () => openPlayer(nx.id) }, icon('play'), nx.position > 30 ? `Verder kijken ${lbl}` : all.some((e) => e.played) ? `Volgende ${lbl}` : `Afspelen ${lbl}`);
      }
      return h('button', { class: 'btn primary', onclick: () => openPlayer(r.id) }, icon('play'), r.resume?.position > 30 && !r.resume.played ? `Verder kijken ${fmtClock(r.resume.position)}` : 'Afspelen');
    })(),
    x.trailer && !isEp ? h('a', { class: 'btn line', target: '_blank', rel: 'noopener noreferrer', href: `https://www.youtube.com/watch?v=${encodeURIComponent(x.trailer)}` }, icon('trailer'), 'Trailer') : null,
    r.type === 'Movie' || r.type === 'Series' || isEp ? h('button', { class: `btn icon${r.resume?.played ? ' on' : ''}`, type: 'button', title: r.resume?.played ? 'Markeer als niet gezien' : 'Markeer als gezien', 'aria-label': 'Gezien', onclick: async () => {
      await api(`/UserPlayedItems/${r.id}`, { method: r.resume?.played ? 'DELETE' : 'POST' });
      render();
    } }, icon(r.resume?.played ? 'seen' : 'unseen')) : null,
    r.type === 'Movie' || r.type === 'Series' ? h('button', { class: `btn icon fav${r.favorite ? ' on' : ''}`, type: 'button', title: r.favorite ? 'Verwijder uit favorieten' : 'Voeg toe aan favorieten', 'aria-label': 'Favoriet', onclick: async () => {
      await api(`/UserFavoriteItems/${r.id}`, { method: r.favorite ? 'DELETE' : 'POST' });
      render();
    } }, icon('heart')) : null,
    r.type === 'Movie' || r.type === 'Series' ? h('button', { class: 'btn icon', type: 'button', title: 'Bewerken', 'aria-label': 'Bewerken', onclick: (ev) => editMenu(ev.currentTarget, r) }, icon('edit')) : null,
    h('button', { class: 'btn icon', type: 'button', title: 'Bestand en sporen', 'aria-label': 'Bestand en sporen', onclick: () => modal({ title: 'Bestand en sporen', wide: true, body: fileInfo(r) }) }, icon('info')));

  const people = x.cast?.length
    ? h('section', { class: 'dv-sec' }, h('h2', {}, 'Acteurs'),
        rail(h('div', { class: 'dv-strip' }, x.cast.map((a) => {
          const photo = a.photo ? h('img', { loading: 'lazy', alt: '', src: tmdbUrl(a.photo, 'w185') }) : null;
          const face = h('div', { class: 'face' }, photo, h('span', {}, a.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')));
          if (photo) photo.addEventListener('error', () => photo.remove());
          return h('a', { class: 'dv-person', href: `#/person/${a.id || 0}/${encodeURIComponent(a.name)}` }, face, h('b', {}, a.name), a.role ? h('em', {}, a.role) : null);
        }))))
    : null;

  const strip = (title, list) => h('section', { class: 'dv-sec' }, h('h2', {}, title),
    rail(h('div', { class: 'dv-strip' }, list.map((o) =>
      h('div', { class: 'poster', title: o.name, onclick: () => showTitle(o.id) },
        h('div', { class: 'img' }, h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(o.id, 'Primary', 300) })),
        h('div', { class: 't' }, o.name),
        h('div', { class: 's' }, o.year || ''))))));
  const series = !isEp && r.collection ? strip(r.collection.name, r.collection.items) : null;
  const rel = !isEp && r.related?.length ? strip('Gerelateerd', r.related) : null;

  panel.replaceChildren(
    h('button', { class: 'btn dv-close', onclick: () => history.back() }, '← Terug'),
    h('div', { class: 'dv-screen' },
    h('div', { class: 'dv-top' },
      base.hasBackdrop ? h('div', { class: 'dv-hero', style: `background-image:url(${imgUrl(base.id, 'Backdrop', 1920)})` }) : null,
      h('div', { class: 'dv-info' },
        isEp ? h('div', { class: 'dv-still' }, h('img', { alt: '', onerror: (e) => e.target.parentNode.remove(), src: imgUrl(r.id, 'Primary', 720) })) : null,
        !isEp && !base.hasBackdrop ? h('div', { class: 'dv-poster' }, h('img', { alt: '', onerror: (e) => e.target.remove(), src: imgUrl(base.id, 'Primary', 400) })) : null,
        h('div', { class: 'dv-text' },
          logo || title,
          epLine,
          r.originalTitle && r.originalTitle !== r.name ? h('div', { class: 'dv-orig' }, `Originele titel: ${r.originalTitle}`) : null,
          x.tagline ? h('div', { class: 'dv-tag' }, x.tagline) : null,
          h('div', { class: 'dv-meta' }, meta),
          overview, moreBtn,
          x.directors?.length && !isEp ? h('div', { class: 'dv-fact' }, h('span', {}, isSeries ? 'Bedenker: ' : 'Regie: '), x.directors.join(', ')) : null,
          actions))),
    people),
    ...[epData ? episodesSection(isEp ? base : r, epData, isEp ? r.id : null) : null, series, rel].filter(Boolean));
  const wrap = h('div', { class: 'dvpage' }, panel);
  requestAnimationFrame(() => { if (overview.scrollHeight > overview.clientHeight + 2) moreBtn.hidden = false; });
  return wrap;
}


// ---------- Pagina: Acteur ----------

export async function pagePerson(id, name) {
  const d = await api(`/cue/api/person?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`);
  const face = d.photo ? h('img', { class: 'person-photo', alt: '', src: tmdbUrl(d.photo, 'w185') }) : null;
  const wrap = h('div', {}, pageHead(d.name, `${d.items.length} ${d.items.length === 1 ? 'titel' : 'titels'} in je bibliotheek`, h('button', { class: 'btn', onclick: () => history.back() }, '← Terug')));
  wrap.append(h('div', { class: 'content' }, face,
    d.items.length ? h('div', { class: 'card' }, posterGrid(d.items, (r) => [r.year, r.role].filter(Boolean).join(' · '))) : h('div', { class: 'card' }, emptyState('Geen titels gevonden'))));
  return wrap;
}

// Afleveringen van een serie: seizoenkeuze en rijen met beeld, titel, omschrijving en voortgang
// Info bij een aflevering: bij muis erboven de sporen van het bestand, opgehaald zodra ze nodig zijn
const tipCache = new Map();
let tip = null;
let tipTimer = 0;
function hideTip() {
  clearTimeout(tipTimer);
  tip?.remove();
  tip = null;
}
function showTip(anchor, id) {
  clearTimeout(tipTimer);
  tipTimer = setTimeout(async () => {
    let r = tipCache.get(id);
    if (!r) {
      try {
        r = await api(`/cue/api/item/${id}`);
      } catch {
        return;
      }
      tipCache.set(id, r);
    }
    if (!anchor.isConnected || !anchor.matches(':hover')) return;
    hideTip();
    const head = [r.container ? r.container.toUpperCase() : '', r.size ? fmtBytes(r.size) : '', r.bitrate ? `${(r.bitrate / 1e6).toFixed(1)} Mbit/s` : ''].filter(Boolean).join(' · ');
    tip = h('div', { class: 'tip' }, head ? h('div', { class: 'tip-head' }, head) : null,
      ...streamLines(r).map(([k, v]) => h('div', { class: 'tip-row' }, h('span', {}, k), h('b', {}, v))));
    document.body.append(tip);
    const a = anchor.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const top = a.bottom + 8 + t.height > innerHeight ? a.top - 8 - t.height : a.bottom + 8;
    tip.style.top = `${Math.max(8, top)}px`;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, a.right - t.width))}px`;
  }, 250);
}

export function episodesSection(r, data, currentId) {
  const seasons = data.seasons;
  if (!seasons.length) return null;
  let active = (seasons.find((s) => s.episodes.some((e) => e.id === (currentId || data.next))) || seasons.find((s) => s.season > 0) || seasons[0]).season;
  const tabs = h('div', { class: 'ep-tabs' });
  const list = h('div', { class: 'ep-list' });
  const sel = selector(() => list, (ids, played) => {
    for (const s of seasons) for (const e of s.episodes) if (ids.includes(e.id)) { e.played = played; if (!played) e.position = 0; }
    draw();
  });
  const draw = () => {
    tabs.replaceChildren(seasons.length > 1 ? h('span', { class: 'lbl' }, 'Seizoen') : null, ...seasons.map((s) => h('button', { type: 'button', class: s.season === active ? 'on' : '', onclick: () => { active = s.season; draw(); } }, s.season === 0 ? 'Specials' : String(s.season))),
      (() => {
        const cur = seasons.find((s) => s.season === active);
        const all = cur.episodes.every((e) => e.played);
        return h('button', { type: 'button', class: `ep-all${all ? ' on' : ''}`, title: all ? 'Seizoen als niet gezien markeren' : 'Seizoen als gezien markeren', onclick: async () => {
          await api(`/UserPlayedItems/${cur.id}`, { method: all ? 'DELETE' : 'POST' });
          for (const e of cur.episodes) { e.played = !all; if (all) e.position = 0; }
          draw();
        } }, icon(all ? 'seen' : 'unseen'));
      })(), sel.toggle);
    const eps = seasons.find((s) => s.season === active).episodes;
    hideTip();
    list.replaceChildren(...eps.map((e) => {
      const pct = e.seconds && e.position ? Math.min(100, Math.round((e.position / e.seconds) * 100)) : 0;
      const img = h('img', { loading: 'lazy', alt: '', onerror: (ev) => ev.target.remove(), src: imgUrl(e.id, 'Primary', 400) });
      const q = e.range ? [e.range.h >= 2000 ? '4K' : e.range.h >= 1000 ? '1080p' : e.range.h >= 700 ? '720p' : '', /DOVI/.test(e.range.r || '') ? 'Dolby Vision' : /HDR|HLG/.test(e.range.r || '') ? 'HDR' : ''].filter(Boolean).join(' ') : '';
      const isNext = e.id === data.next;
      return h('div', { class: `ep${e.played ? ' seen' : ''}${isNext ? ' next' : ''}`, 'data-id': e.id, onmouseenter: (ev) => showTip(ev.currentTarget, e.id), onmouseleave: hideTip, onclick: (ev) => sel.click(ev, () => { hideTip(); showTitle(e.id); }) },
        h('div', { class: 'ep-img' }, img, h('div', { class: 'ep-play', title: 'Afspelen', onclick: (ev) => { ev.stopPropagation(); hideTip(); openPlayer(e.id); } }, icon('play')), pct ? h('div', { class: 'bar' }, h('div', { style: `width:${pct}%` })) : null),
        h('div', { class: 'ep-body' },
          h('div', { class: 'ep-head' },
            h('b', {}, e.episode != null ? `${e.episode}. ` : '', e.name, isNext ? h('span', { class: 'pill accent' }, e.position > 30 ? 'Verder kijken' : 'Volgende') : null),
            h('span', { class: 'ep-meta' }, [e.seconds ? `${Math.round(e.seconds / 60)} min` : '', q, e.intro ? 'intro' : ''].filter(Boolean).join(' · '))),
          e.overview ? h('p', {}, e.overview) : null),
        h('button', { class: `ep-seen${e.played ? ' on' : ''}`, title: e.played ? 'Markeer als niet gezien' : 'Markeer als gezien', onclick: async (ev) => {
          ev.stopPropagation();
          await api(`/UserPlayedItems/${e.id}`, { method: e.played ? 'DELETE' : 'POST' });
          e.played = !e.played; if (!e.played) e.position = 0;
          draw();
        } }, icon(e.played ? 'seen' : 'unseen')));
    }));
  };
  draw();
  return h('section', { class: 'dv-sec' }, h('h2', {}, 'Afleveringen'), tabs, list, sel.bar);
}

export async function itemPanel(id) {
  const r = await api(`/cue/api/item/${id}`);
  const close = () => wrapEl.remove();
  const wrapEl = h('div', { class: 'panel-wrap', onmousedown: (e) => e.target === wrapEl && close() },
    h('div', { class: 'panel' },
      h('header', {}, h('h3', {}, r.name), h('button', { class: 'btn icon small', onclick: close }, icon('x'))),
      h('div', { class: 'body' },
        h('button', { class: 'btn primary', style: 'margin-bottom:16px', onclick: () => { close(); openPlayer(r.id); } }, icon('play'), 'Afspelen'),
        r.overview ? h('p', { style: 'margin:0 0 16px;line-height:1.55' }, r.overview) : null,
        fileInfo(r))));
  document.body.append(wrapEl);
}
