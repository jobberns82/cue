// Pagina: Start
import { api, emptyState, h, icon, imgUrl, pageHead, tmdbUrl } from './core.js';
import { libraryDialog } from './libraries.js';
import { editButton } from './library.js';
import { openPlayer } from './player.js';
import { showTitle } from './title.js';

// ---------- Pagina: Start ----------

// wide: liggend beeld (16:9), voor de rijen met afleveringen die je verder kijkt. Een aflevering toont haar eigen beeld,
// een film zijn achtergrond, en kan dat niet dan het gewone beeld.
export function homeCard(r, wide = false) {
  const label = r.type === 'Episode' ? `${r.seriesName || ''} ${r.season}x${String(r.episode ?? '').padStart(2, '0')}`.trim() : [r.year, r.type === 'Series' ? 'Serie' : ''].filter(Boolean).join(' · ');
  const own = wide && r.type !== 'Episode' ? 'Backdrop' : 'Primary';
  const imageId = !wide && r.type === 'Episode' && r.seriesId ? r.seriesId : r.id;
  const onerror = (e) => {
    const im = e.target;
    if (own === 'Backdrop' && !im.dataset.retry) { im.dataset.retry = '1'; im.src = imgUrl(r.id, 'Primary', 500); } else im.remove();
  };
  return h('div', { class: `poster${wide ? ' wide' : ''}`, title: r.name, onclick: () => showTitle(r.type === 'Episode' && r.seriesId ? r.seriesId : r.id) },
    h('div', { class: wide ? 'img wide' : 'img' },
      h('img', { loading: 'lazy', alt: '', onerror, src: imgUrl(imageId, own, wide ? 500 : 400) }),
      r.progress != null ? h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })) : null,
      editButton(r)),
    h('div', { class: 't' }, r.name),
    h('div', { class: 's' }, label));
}

// Uitgelicht: bladeren met pijlen en puntjes, wisselt vanzelf tot je er met de muis op staat
export function featuredCarousel(list) {
  let i = 0;
  let hover = false;
  const slide = (f) => {
    const logoSrc = f.customLogo ? imgUrl(f.id, 'Logo', 500) : f.logo ? tmdbUrl(f.logo, 'w500') : null;
    return h('div', { class: 'ft-slide', style: `background-image:url(${imgUrl(f.id, 'Backdrop', 1600)})` },
      h('div', { class: 'ft' },
        h('span', { class: 'ft-tag' }, 'Uitgelicht'),
        logoSrc ? h('img', { class: 'dv-logo', alt: f.name, src: logoSrc }) : h('h2', {}, f.name),
        h('div', { class: 'ft-meta' }, [f.year, f.type === 'Series' ? 'Serie' : 'Film', f.rating ? `★ ${f.rating.toFixed(1)}` : '', f.genres.slice(0, 3).join(', ')].filter(Boolean).join(' · ')),
        f.overview ? h('p', {}, f.overview) : null,
        h('div', { class: 'dv-actions' },
          f.type === 'Movie' ? h('button', { class: 'btn primary', onclick: () => openPlayer(f.id) }, icon('play'), 'Afspelen') : null,
          h('button', { class: 'btn line', onclick: () => showTitle(f.id) }, 'Meer info'))));
  };
  const slides = list.map(slide);
  const dots = list.map((_, n) => h('button', { type: 'button', class: 'ft-dot', 'aria-label': `Uitgelicht ${n + 1}`, onclick: () => go(n) }));
  const go = (n) => {
    i = (n + list.length) % list.length;
    slides.forEach((el, k) => el.classList.toggle('on', k === i));
    dots.forEach((el, k) => el.classList.toggle('on', k === i));
  };
  const root = h('div', { class: 'featured', onmouseenter: () => { hover = true; }, onmouseleave: () => { hover = false; } },
    ...slides,
    list.length > 1 ? [
      h('button', { type: 'button', class: 'ft-nav prev', 'aria-label': 'Vorige', onclick: () => go(i - 1) }, icon('chev')),
      h('button', { type: 'button', class: 'ft-nav next', 'aria-label': 'Volgende', onclick: () => go(i + 1) }, icon('chev')),
      h('div', { class: 'ft-dots' }, dots),
    ] : null);
  go(0);
  const timer = setInterval(() => {
    if (!root.isConnected) return clearInterval(timer);
    if (!hover && !document.hidden) go(i + 1);
  }, 9000);
  return root;
}

export async function pageHome() {
  const d = await api('/iplay/api/home');
  const wrap = h('div', {}, pageHead('Start', '', h('button', { class: 'btn', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen'), true));
  const content = h('div', { class: 'content' });
  if (d.libraries.length) {
    content.append(h('div', { class: 'libcards' }, d.libraries.map((l) =>
      h('a', { class: 'libcard', href: `#/lib/${l.id}` },
        h('div', { class: 'mosaic' }, [0, 1, 2, 3].map((i) => l.posters[i]
          ? h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(l.posters[i], 'Primary', 200) })
          : h('span', {}))),
        h('div', { class: 'cap' },
          h('b', {}, l.name))))));
  } else {
    content.append(h('div', { class: 'card' }, emptyState('Nog geen bibliotheken. Voeg er een toe om te beginnen.')));
  }
  if (d.featured.length) content.prepend(featuredCarousel(d.featured));
  content.append(...d.rows.map((r) => h('section', { class: 'homerow' }, h('h2', {}, r.title), h('div', { class: 'dv-strip' }, r.items.map((i) => homeCard(i, !!r.wide))))));
  wrap.append(content);
  return wrap;
}
