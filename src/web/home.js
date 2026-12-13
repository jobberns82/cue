// Pagina: Start
import { api, emptyState, h, icon, imgUrl, pageHead, rail } from './core.js';
import { libraryDialog } from './libraries.js';
import { editButton } from './library.js';
import { showTitle } from './title.js';

// ---------- Pagina: Start ----------

// wide: liggend beeld (16:9) voor de rijen met afleveringen die je verder kijkt; de server kiest per titel het beste liggende beeld
export function homeCard(r, wide = false) {
  const label = r.type === 'Episode' ? `${r.seriesName || ''} ${r.season}x${String(r.episode ?? '').padStart(2, '0')}`.trim() : [r.year, r.type === 'Series' ? 'Serie' : ''].filter(Boolean).join(' · ');
  const image = wide ? imgUrl(r.id, 'Thumb', 500) : imgUrl(r.type === 'Episode' && r.seriesId ? r.seriesId : r.id, 'Primary', 400);
  return h('div', { class: `poster${wide ? ' wide' : ''}`, title: r.name, onclick: () => showTitle(r.type === 'Episode' && r.seriesId ? r.seriesId : r.id) },
    h('div', { class: wide ? 'img wide' : 'img' },
      h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: image }),
      r.progress != null ? h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })) : null,
      editButton(r)),
    h('div', { class: 't' }, r.name),
    h('div', { class: 's' }, label));
}

export async function pageHome() {
  const d = await api('/cue/api/home');
  const wrap = h('div', {}, pageHead('Start', '', h('button', { class: 'btn', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen'), true, true));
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
    content.append(h('div', { class: 'card' }, emptyState('Geen bibliotheken. Voeg een bibliotheek toe om te beginnen.')));
  }
  content.append(...d.rows.map((r) => h('section', { class: 'homerow' }, h('h2', {}, r.title), rail(h('div', { class: 'dv-strip' }, r.items.map((i) => homeCard(i, !!r.wide)))))));
  wrap.append(content);
  return wrap;
}
