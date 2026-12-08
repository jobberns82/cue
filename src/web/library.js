// Pagina: titels van een bibliotheek, zoeken en het account-menu
import { api, applyTheme, dataTable, emptyState, fmtBytes, fmtDay, fmtDur, fmtRes, h, icon, imgUrl, logout, pageHead, state, tmdbUrl, toast } from './core.js';
import { libraryDialog } from './libraries.js';
import { render } from './router.js';
import { identifyDialog, imagesDialog, itemPanel, showTitle } from './title.js';

// ---------- Pagina: Titels van een bibliotheek ----------

export const listState = {};

export async function pageLibrary(libId, seriesId) {
  const lib = state.status.libraries.find((l) => l.id === libId);
  if (!lib) return h('div', { class: 'content' }, emptyState('Bibliotheek niet gevonden'));
  const key = `${libId}/${seriesId || ''}`;
  const st = (listState[key] ||= { type: lib.kind === 'tvshows' ? 'Series' : 'Movie', q: '', sort: 'name', order: 'asc', offset: 0, filter: '', genre: '', decade: '' });
  if (seriesId) st.type = 'Episode';
  const limit = 50;

  const params = new URLSearchParams({ library: libId, type: st.type, q: st.q, sort: st.sort, order: st.order, limit, offset: st.offset });
  const filterable = st.type !== 'Episode' && !seriesId;
  if (filterable) for (const k of ['filter', 'genre', 'decade']) if (st[k]) params.set(k, st[k]);
  let seriesFilter = null;
  if (seriesId) {
    seriesFilter = await api(`/iplay/api/item/${seriesId}`);
    params.set('seriesid', seriesId);
    if (st.sort === 'name') params.set('sort', 'episode');
  }
  const [data, facets] = await Promise.all([
    api(`/iplay/api/items?${params}`),
    filterable ? api(`/iplay/api/facets?library=${libId}&type=${st.type}`) : null,
  ]);

  const reload = () => render(true);
  const setSort = (k) => {
    if (st.sort === k) st.order = st.order === 'asc' ? 'desc' : 'asc';
    else { st.sort = k; st.order = 'asc'; }
    st.offset = 0;
    reload();
  };

  const cols = [];
  if (st.type === 'Episode') {
    cols.push({ label: 'Nr', render: (r) => `${r.season ?? ''}x${String(r.episode ?? '').padStart(2, '0')}`, sort: 'episode' });
    if (!seriesId) cols.push({ label: 'Serie', render: (r) => r.seriesName });
  }
  if (st.type !== 'Episode') {
    cols.push({ label: '', cls: 'thumb', render: (r) => h('img', { class: 'thumb-img', loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(r.id, 'Primary', 120) }) });
  }
  cols.push({ label: 'Titel', sort: 'name', cls: 'trunc', render: (r) => r.name });
  if (st.type === 'Movie') cols.push({ label: 'Jaar', sort: 'year', render: (r) => r.year ?? '' });
  if (st.type === 'Series') cols.push({ label: 'Jaar', sort: 'year', render: (r) => r.year ?? '' }, { label: 'Seizoenen', num: true, render: (r) => r.children });
  if (st.type !== 'Series') {
    cols.push(
      { label: 'Duur', sort: 'duration', num: true, render: (r) => fmtDur(r.seconds) },
      { label: 'Beeld', render: (r) => [fmtRes(r.height), r.range && r.range !== 'SDR' ? h('span', { class: 'pill accent', style: 'margin-left:6px' }, r.range) : null] },
      { label: 'Video', render: (r) => (r.vcodec || '').toUpperCase() },
      { label: 'Audio', cls: 'trunc', render: (r) => r.audio },
      { label: 'Ond.', num: true, render: (r) => r.subtitles || '' },
      { label: 'Grootte', sort: 'size', num: true, render: (r) => fmtBytes(r.size) },
    );
  }
  cols.push({ label: 'Toegevoegd', sort: 'added', render: (r) => fmtDay(r.added) });

  const posterView = (localStorage.getItem('iplay_view') || 'posters') === 'posters' && st.type !== 'Episode';
  const search = h('input', { type: 'search', placeholder: 'Zoeken op titel', value: st.q, onkeydown: (e) => {
    if (e.key === 'Enter') { st.q = e.target.value; st.offset = 0; reload(); }
  } });

  const title = seriesId ? seriesFilter.name : lib.name;
  const wrap = h('div', {}, pageHead(title, `${data.total} ${st.type === 'Movie' ? 'films' : st.type === 'Series' ? 'series' : 'afleveringen'}`,
    [h('button', { class: 'btn', onclick: () => libraryDialog(lib) }, icon('edit'), 'Bibliotheek wijzigen')], true));
  const content = h('div', { class: 'content' });
  if (seriesId) content.append(h('div', { class: 'crumbs' }, h('a', { href: `#/lib/${libId}` }, lib.name), icon('chev'), seriesFilter.name));
  const bar = h('div', { class: 'toolbar' }, h('div', { class: 'grow' }, search));
  if (lib.kind === 'tvshows' && !seriesId) {
    bar.append(h('div', { class: 'seg' }, [['Series', 'Series'], ['Episode', 'Afleveringen']].map(([t, label]) =>
      h('button', { class: st.type === t ? 'on' : '', onclick: () => { st.type = t; st.offset = 0; st.sort = 'name'; reload(); } }, label))));
  }
  if (st.type !== 'Episode') {
    bar.append(h('div', { class: 'seg viewseg' }, [['posters', 'Posters'], ['table', 'Tabel']].map(([v, label]) =>
      h('button', { class: (posterView ? 'posters' : 'table') === v ? 'on' : '', onclick: () => { localStorage.setItem('iplay_view', v); reload(); } }, label))));
  }
  content.append(bar);
  if (facets && (facets.genres.length || facets.decades.length)) {
    const chip = (key, value, label, n) => h('button', { type: 'button', class: `chip${st[key] === value ? ' on' : ''}`, onclick: () => { st[key] = st[key] === value ? '' : value; st.offset = 0; reload(); } }, label, n != null ? h('small', {}, n) : null);
    const active = ['filter', 'genre', 'decade'].filter((k) => st[k]).length;
    const panel = h('div', { class: 'chips', hidden: !st.fopen },
      [['unplayed', 'Niet gekeken'], ['played', 'Gezien'], ['favorite', 'Favorieten']].map(([v, l]) => chip('filter', v, l)),
      h('span', { class: 'chip-sep' }),
      facets.genres.slice(0, 12).map((g) => chip('genre', g.name, g.name, g.n)),
      h('span', { class: 'chip-sep' }),
      facets.decades.map((d) => chip('decade', String(d.decade), `${d.decade}s`, d.n)));
    bar.append(h('button', { type: 'button', class: `chip filtertoggle${active ? ' on' : ''}${st.fopen ? ' open' : ''}`, onclick: (e) => { st.fopen = !st.fopen; panel.hidden = !st.fopen; e.currentTarget.classList.toggle('open', st.fopen); }, 'aria-expanded': String(!!st.fopen) },
      'Filters', active ? h('small', {}, active) : null, icon('chevron')));
    content.append(panel);
  }
  const card = h('div', { class: 'card' });
  if (data.items.length) {
    card.append(posterView ? posterGrid(data.items) : dataTable(cols, data.items, {
      sort: { key: st.sort, order: st.order },
      onSort: setSort,
      onRow: (r) => (r.type === 'Episode' ? itemPanel(r.id) : showTitle(r.id)),
    }));
    const pages = Math.ceil(data.total / limit);
    const page = Math.floor(st.offset / limit) + 1;
    card.append(h('div', { class: 'pager' },
      `${st.offset + 1} tot ${Math.min(st.offset + limit, data.total)} van ${data.total}`,
      h('button', { class: 'btn small', disabled: st.offset === 0, onclick: () => { st.offset = Math.max(0, st.offset - limit); reload(); } }, 'Vorige'),
      h('span', {}, `${page} / ${pages}`),
      h('button', { class: 'btn small', disabled: page >= pages, onclick: () => { st.offset += limit; reload(); } }, 'Volgende')));
  } else {
    card.append(emptyState(state.status.scan.running ? 'Er wordt nog gescand. Titels verschijnen zodra ze zijn ingelezen.' : st.q || st.filter || st.genre || st.decade ? 'Niets gevonden' : 'Nog geen titels in deze bibliotheek'));
  }
  content.append(card);
  wrap.append(content);
  return wrap;
}

// Menu met bewerkopties voor een titel, onder het potlood (op een poster en op de titelpagina)
export async function editMenu(anchor, r, { withSeen = false } = {}) {
  document.querySelector('.pop')?.remove();
  const box = anchor.getBoundingClientRect();
  let full = r;
  if (!r.streams) {
    try { full = await api(`/iplay/api/item/${r.id}`); } catch (e) { return toast(e.message); }
  }
  const played = !!full.resume?.played;
  const close = () => { pop.remove(); document.removeEventListener('mousedown', away, true); };
  const away = (e) => { if (!pop.contains(e.target)) close(); };
  const item = (label, name, fn) => h('button', { type: 'button', onclick: (e) => { e.stopPropagation(); close(); Promise.resolve(fn(full)).catch((x) => toast(x.message)); } }, icon(name), label);
  const pop = h('div', { class: 'pop', onclick: (e) => e.stopPropagation() },
    withSeen ? item(played ? 'Markeer als niet gezien' : 'Markeer als gezien', played ? 'unseen' : 'seen', async () => { await api(`/UserPlayedItems/${r.id}`, { method: played ? 'DELETE' : 'POST' }); render(); }) : null,
    item('Afbeeldingen wijzigen', 'image', (x) => imagesDialog(x)),
    item('Opnieuw identificeren', 'refresh', (x) => identifyDialog(x)));
  pop.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - 230))}px`;
  document.body.append(pop);
  // Past het menu niet onder de knop, dan komt het erboven
  const room = window.innerHeight - box.bottom - 12;
  pop.style.top = `${room >= pop.offsetHeight ? box.bottom + 6 : Math.max(8, box.top - pop.offsetHeight - 6)}px`;
  setTimeout(() => document.addEventListener('mousedown', away, true));
}

// Zoeken over alles: titels, afleveringen en acteurs
export function searchDialog() {
  if (document.querySelector('.sdlg')) return;
  let sel = 0;
  let seq = 0;
  let rows = [];
  const input = h('input', { type: 'search', placeholder: 'Zoek een film, serie, aflevering of acteur', autocomplete: 'off', 'aria-label': 'Zoeken' });
  const list = h('div', { class: 's-list' });
  const close = () => { wrap.remove(); document.removeEventListener('keydown', keys, true); };
  const go = (r) => { close(); r.go(); };
  const mark = () => [...list.querySelectorAll('.s-row')].forEach((el, i) => { el.classList.toggle('on', i === sel); if (i === sel) el.scrollIntoView({ block: 'nearest' }); });
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); sel = (sel + 1) % rows.length; mark(); }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); sel = (sel - 1 + rows.length) % rows.length; mark(); }
    else if (e.key === 'Enter' && rows[sel]) { e.preventDefault(); go(rows[sel]); }
  };
  const row = (r, thumb, title, sub) => h('div', { class: 's-row', onclick: () => go(r), onmousemove: (e) => { const i = [...list.querySelectorAll('.s-row')].indexOf(e.currentTarget); if (i !== sel) { sel = i; mark(); } } },
    thumb, h('div', { class: 's-t' }, h('b', {}, title), h('span', {}, sub)));
  const draw = (d, q) => {
    rows = [];
    const out = [];
    const items = d.items.map((i) => {
      const ep = i.type === 'Episode';
      const r = { go: () => showTitle(ep && i.seriesId ? i.seriesId : i.id) };
      rows.push(r);
      return row(r, h('img', { class: ep ? 'wide' : '', alt: '', loading: 'lazy', src: imgUrl(i.id, 'Primary', 120), onerror: (e) => e.target.remove() }),
        ep ? `${i.seriesName || ''} ${i.season}x${String(i.episode ?? '').padStart(2, '0')}`.trim() : i.name,
        ep ? i.name : [i.type === 'Series' ? 'Serie' : 'Film', i.year].filter(Boolean).join(' · '));
    });
    const people = d.people.map((p) => {
      const r = { go: () => { location.hash = `#/person/${p.id || 0}/${encodeURIComponent(p.name)}`; } };
      rows.push(r);
      return row(r, p.photo ? h('img', { class: 'round', alt: '', src: tmdbUrl(p.photo, 'w185') }) : h('span', { class: 'round blank' }, icon('users')), p.name, `Acteur · ${p.count} ${p.count === 1 ? 'titel' : 'titels'}`);
    });
    if (items.length) out.push(h('div', { class: 's-h' }, 'Titels'), ...items);
    if (people.length) out.push(h('div', { class: 's-h' }, 'Acteurs'), ...people);
    if (!out.length) out.push(h('div', { class: 's-empty' }, q.length < 2 ? 'Typ minstens twee letters' : 'Niets gevonden'));
    list.replaceChildren(...out);
    sel = 0;
    mark();
  };
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return draw({ items: [], people: [] }, q);
    const mine = ++seq;
    timer = setTimeout(async () => {
      try { const d = await api(`/iplay/api/search?q=${encodeURIComponent(q)}`); if (mine === seq) draw(d, q); } catch (e) { toast(e.message); }
    }, 180);
  });
  const wrap = h('div', { class: 'sdlg', onmousedown: (e) => e.target === wrap && close() },
    h('div', { class: 's-box', role: 'dialog', 'aria-label': 'Zoeken' }, h('div', { class: 's-in' }, icon('search'), input), list));
  document.body.append(wrap);
  document.addEventListener('keydown', keys, true);
  draw({ items: [], people: [] }, '');
  input.focus();
}
document.addEventListener('keydown', (e) => {
  if (!state.user) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); searchDialog(); }
});

// Account: naam, dag of nacht en uitloggen achter het bolletje in de zijbalk
export function accountMenu(anchor) {
  document.querySelector('.pop')?.remove();
  const box = anchor.getBoundingClientRect();
  const theme = document.documentElement.dataset.theme;
  const close = () => { pop.remove(); document.removeEventListener('mousedown', away, true); };
  const away = (e) => { if (!pop.contains(e.target)) close(); };
  const item = (label, name, fn) => h('button', { type: 'button', onclick: () => { close(); fn(); } }, icon(name), label);
  const pop = h('div', { class: 'pop' },
    h('div', { class: 'pop-who' }, h('b', {}, state.user?.Name || ''), h('span', {}, state.user?.Policy?.IsAdministrator ? 'Beheerder' : 'Gebruiker')),
    item(theme === 'dark' ? 'Lichte modus' : 'Donkere modus', theme === 'dark' ? 'sun' : 'moon', () => { localStorage.setItem('iplay_theme', theme === 'dark' ? 'light' : 'dark'); applyTheme(); render(); }),
    item('Uitloggen', 'logout', logout));
  pop.style.left = `${Math.max(8, Math.min(box.right - 210, window.innerWidth - 230))}px`;
  pop.style.top = `${box.bottom + 6}px`;
  document.body.append(pop);
  setTimeout(() => document.addEventListener('mousedown', away, true));
}

// Potlood op een poster: snel bewerken zonder eerst de titel te openen
export function editButton(r) {
  if (r.type !== 'Movie' && r.type !== 'Series') return null;
  return h('button', { class: 'poster-edit', type: 'button', title: 'Bewerken', onclick: (ev) => { ev.stopPropagation(); editMenu(ev.currentTarget, r, { withSeen: true }); } }, icon('edit'));
}

export function posterGrid(items, sub) {
  const subOf = sub || ((r) => [r.year, r.type === 'Series' ? `${r.children} seizoenen` : fmtRes(r.height)].filter(Boolean).join(' · '));
  return h('div', { class: 'posters' }, items.map((r) =>
    h('div', { class: 'poster', onclick: () => showTitle(r.id) },
      h('div', { class: 'img' },
        h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(r.id, 'Primary', 400) }),
        r.range && r.range !== 'SDR' ? h('span', { class: 'pill accent badge' }, r.range) : null,
        r.favorite ? h('span', { class: 'mark fav', title: 'Favoriet' }, icon('heart')) : null,
        r.played ? h('span', { class: 'mark seen', title: 'Gezien' }, icon('seen')) : null,
        r.progress ? h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })) : null,
        editButton(r)),
      h('div', { class: 't', title: r.name }, r.name),
      h('div', { class: 's' }, subOf(r)))));
}
