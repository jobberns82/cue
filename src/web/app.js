'use strict';

// ---------- Hulpjes ----------

const ICONS = {
  dash: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  film: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 8h18M3 16h18M7 4v16M17 4v16',
  tv: 'M4 7h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM8 3l4 4 4-4',
  users: 'M16 19v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 19v-1a4 4 0 0 0-3-3.9M16 4.2a3.5 3.5 0 0 1 0 6.6',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6',
  log: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  plus: 'M12 5v14M5 12h14',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  seen: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  unseen: 'M4 4l16 16M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.5 17.5 0 0 1-3.3 4.3M6.6 6.7C3.9 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.4 4.5-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  heart: 'M12 20.5l-7.4-7.3a4.7 4.7 0 0 1 6.6-6.7l.8.8.8-.8a4.7 4.7 0 0 1 6.6 6.7z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01',
  trailer: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10.5 8.8v6.4l5-3.2z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.6h.01',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  x: 'M6 6l12 12M18 6L6 18',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  logout: 'M10 5H5v14h5M15 8l4 4-4 4M19 12H9',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  chev: 'M9 6l6 6-6 6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chevron: 'M6 9l6 6 6-6',
};

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
}

function icon(name) {
  const s = document.createElement('span');
  s.className = 'ico';
  // Vaste, eigen iconen: geen gebruikersinvoer
  s.innerHTML = `<svg viewBox="0 0 24 24"><path d="${ICONS[name]}"${name === 'play' || name === 'pause' ? ' style="fill:currentColor;stroke:none"' : ''}/></svg>`;
  return s;
}

const fmtBytes = (n) => {
  if (!n) return '0 GB';
  const gb = n / 1e9;
  return gb >= 1000 ? (gb / 1000).toFixed(2) + ' TB' : gb >= 10 ? gb.toFixed(0) + ' GB' : gb.toFixed(1) + ' GB';
};
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtDur = (s) => {
  if (!s) return '';
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return hh ? `${hh}:${String(mm).padStart(2, '0')} u` : `${mm} min`;
};
const fmtLong = (s) => {
  const d = Math.floor(s / 86400);
  const hh = Math.floor((s % 86400) / 3600);
  return d ? `${d} d ${hh} u` : `${hh} u`;
};
const fmtUptime = (s) => {
  const d = Math.floor(s / 86400);
  const hh = Math.floor((s % 86400) / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${hh} u` : hh ? `${hh} u ${mm} min` : `${mm} min`;
};
const fmtDate = (ms) =>
  ms ? new Date(ms).toLocaleString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtRes = (h2) => (!h2 ? '' : h2 >= 2000 ? '4K' : h2 >= 1000 ? '1080p' : h2 >= 700 ? '720p' : `${h2}p`);

// ---------- Thema ----------

function applyTheme() {
  const saved = localStorage.getItem('iplay_theme');
  const theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  return theme;
}
applyTheme();

// ---------- API ----------

const state = { token: localStorage.getItem('iplay_token') || '', user: null, status: null, timer: null };

class ApiError extends Error {}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Emby-Authorization': `MediaBrowser Client="iPlay Web", Device="Browser", DeviceId="iplay-web", Version="0.2"${state.token ? `, Token="${state.token}"` : ''}`,
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && state.token && path !== '/Users/AuthenticateByName') {
    logout();
    throw new ApiError('Sessie verlopen');
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new ApiError((data && data.Message) || `Fout ${res.status}`);
  return data;
}

// Melding onderin beeld; klik om te sluiten. Met ms bepaal je hoe lang hij blijft staan.
function toast(msg, ms = 3000) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = h('div', { class: 'toast', title: 'Klik om te sluiten', onclick: () => t.remove() }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

function logout() {
  state.token = '';
  state.user = null;
  localStorage.removeItem('iplay_token');
  render();
}

// ---------- Dialogen ----------

function modal({ title, body, footer, wide, onclose }) {
  const close = () => {
    overlay.remove();
    if (onclose) onclose();
  };
  const overlay = h(
    'div',
    { class: 'overlay', onmousedown: (e) => e.target === overlay && close() },
    h('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog' },
      h('header', {}, h('h3', {}, title), h('button', { class: 'btn icon small', onclick: close, 'aria-label': 'Sluiten' }, icon('x'))),
      h('div', { class: 'body' }, body),
      footer ? h('footer', {}, footer) : null),
  );
  document.body.append(overlay);
  return { close, overlay };
}

function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    const m = modal({
      title,
      body: h('p', { style: 'margin:0' }, text),
      footer: [
        h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
        h('button', { class: 'btn danger', onclick: () => { resolve(true); m.close(); } }, okLabel),
      ],
      onclose: () => resolve(false),
    });
  });
}

// ---------- Onderdelen ----------

function pageHead(title, sub, actions, quiet) {
  return h('div', { class: `topbar${quiet ? ' quiet' : ''}` },
    h('button', { class: 'btn icon menu-btn', onclick: () => document.querySelector('.app').classList.toggle('open'), 'aria-label': 'Menu' }, icon('menu')),
    h('div', { class: 'titles' }, h('h1', {}, title), sub ? h('div', { class: 'sub' }, sub) : null),
    h('div', { class: 'actions' }, actions));
}

function dataTable(cols, rows, opts = {}) {
  const sort = opts.sort || {};
  const head = h('tr', {}, cols.map((c) => {
    const active = sort.key && sort.key === c.sort;
    return h('th', {
      class: [c.num ? 'num' : '', c.sort ? 'sort' : ''].join(' ').trim(),
      onclick: c.sort && opts.onSort ? () => opts.onSort(c.sort) : null,
    }, c.label, active ? (sort.order === 'desc' ? ' ↓' : ' ↑') : '');
  }));
  const body = rows.map((r) =>
    h('tr', { class: opts.onRow ? 'click' : '', onclick: opts.onRow ? () => opts.onRow(r) : null },
      cols.map((c) => h('td', { class: [c.num ? 'num' : '', c.cls || ''].join(' ').trim() }, c.render ? c.render(r) : r[c.key] ?? ''))));
  return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, head), h('tbody', {}, body)));
}

const emptyState = (text) => h('div', { class: 'empty-state' }, text);

// ---------- Kolom links ----------

const META_LABEL = { tmdb: 'TMDB', off: 'Uit' };
const kindIcon = (k) => (k === 'tvshows' ? 'tv' : 'film');

function sidebar(route) {
  const libs = state.status?.libraries || [];
  const link = (href, ic, label, count) =>
    h('a', { href, class: route.startsWith(href.slice(1)) && (href !== '#/' || route === '/') ? 'active' : '', onclick: () => document.querySelector('.app')?.classList.remove('open') },
      icon(ic), label, count != null ? h('span', { class: 'count' }, count) : null);
  const theme = document.documentElement.dataset.theme;
  return h('aside', { class: 'sidebar' },
    h('div', { class: 'brand' }, h('img', { src: '/ui/logo.svg', alt: '' }), h('div', {}, h('div', { class: 'name' }, state.status?.serverName || 'iPlay'), h('div', { class: 'ver' }, state.status ? `Versie ${state.status.appVersion}` : '')),
      h('button', { class: 'avatar', type: 'button', title: state.user?.Name || 'Account', 'aria-label': 'Account', onclick: (e) => accountMenu(e.currentTarget) }, (state.user?.Name || '?').slice(0, 1).toUpperCase())),
    h('button', { class: 'searchbtn', type: 'button', onclick: searchDialog }, icon('search'), h('span', { class: 'lbl' }, 'Zoeken'), h('kbd', {}, 'Ctrl K')),
    h('nav', { class: 'nav' },
      link('#/', 'film', 'Start'),
      h('h4', {}, 'Beheer'),
      link('#/overview', 'dash', 'Overzicht'),
      link('#/libraries', 'folder', 'Bibliotheken'),
      link('#/users', 'users', 'Gebruikers'),
      link('#/cleanup', 'trash', 'Opruimen'),
      link('#/tasks', 'refresh', 'Taken'),
      link('#/settings', 'settings', 'Instellingen'),
      link('#/log', 'log', 'Logboek'),
      h('h4', {}, 'Bibliotheken'),
      libs.length
        ? libs.map((l) => link(`#/lib/${l.id}`, kindIcon(l.kind), l.name, l.kind === 'tvshows' ? l.series : l.movies))
        : h('div', { class: 'empty' }, 'Nog geen bibliotheken'),
      h('button', { class: 'navlink', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen')));
}

// Onderbalk op telefoon en tablet, zoals in een app
function tabbar(route) {
  const tab = (ic, label, on, active) => h('button', { type: 'button', class: `tab${active ? ' active' : ''}`, onclick: on }, icon(ic), h('span', {}, label));
  const app = () => document.querySelector('.app');
  return h('nav', { class: 'tabbar' },
    tab('film', 'Start', () => { app()?.classList.remove('open'); location.hash = '#/'; }, route === '/'),
    tab('search', 'Zoeken', searchDialog, false),
    tab('dash', 'Beheer', () => { app()?.classList.remove('open'); location.hash = '#/overview'; }, route.startsWith('/overview') || ['/libraries', '/users', '/cleanup', '/tasks', '/settings', '/log'].some((r) => route.startsWith(r))),
    tab('menu', 'Menu', () => app()?.classList.toggle('open'), false));
}

// ---------- Pagina: Start ----------

function homeCard(r) {
  const label = r.type === 'Episode' ? `${r.seriesName || ''} ${r.season}x${String(r.episode ?? '').padStart(2, '0')}`.trim() : [r.year, r.type === 'Series' ? 'Serie' : ''].filter(Boolean).join(' · ');
  return h('div', { class: 'poster', title: r.name, onclick: () => showTitle(r.type === 'Episode' && r.seriesId ? r.seriesId : r.id) },
    h('div', { class: 'img' },
      h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(r.type === 'Episode' && r.seriesId ? r.seriesId : r.id, 'Primary', 400) }),
      r.progress != null ? h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })) : null,
      editButton(r)),
    h('div', { class: 't' }, r.name),
    h('div', { class: 's' }, label));
}

// Uitgelicht: bladeren met pijlen en puntjes, wisselt vanzelf tot je er met de muis op staat
function featuredCarousel(list) {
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

async function pageHome() {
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
          h('div', {}, h('b', {}, l.name), h('span', {}, l.kind === 'tvshows' ? `${l.series} series, ${l.episodes} afleveringen` : `${l.movies} films`)))))));
  } else {
    content.append(h('div', { class: 'card' }, emptyState('Nog geen bibliotheken. Voeg er een toe om te beginnen.')));
  }
  if (d.featured.length) content.prepend(featuredCarousel(d.featured));
  content.append(...d.rows.map((r) => h('section', { class: 'homerow' }, h('h2', {}, r.title), h('div', { class: 'dv-strip' }, r.items.map(homeCard)))));
  wrap.append(content);
  return wrap;
}

// ---------- Pagina: Overzicht ----------

async function pageOverview() {
  const s = state.status;
  const sc = s.scan;
  const pct = sc.running && sc.total ? Math.min(100, Math.round((sc.done / sc.total) * 100)) : sc.running ? 5 : 100;
  const tiles = [
    ['Films', s.counts.movies],
    ['Series', s.counts.series],
    ['Afleveringen', s.counts.episodes],
    ['Opslag', fmtBytes(s.totalSize)],
    ['Speelduur', fmtLong(s.totalSeconds)],
    ['Server actief', fmtUptime(s.uptime)],
  ];
  const wrap = h('div', {},
    pageHead('Overzicht', `${s.serverName}, versie ${s.version}`, h('button', { class: 'btn primary', disabled: sc.running, onclick: startScan }, icon('refresh'), sc.running ? 'Bezig met scannen' : 'Nu scannen')),
  );
  const content = h('div', { class: 'content' },
    h('div', { class: 'tiles' }, tiles.map(([l, v]) => h('div', { class: 'tile' }, h('div', { class: 'label' }, l), h('div', { class: 'value' }, v)))),
    h('div', { class: 'card' },
      h('header', {}, h('h3', {}, 'Scannen'), sc.running ? h('span', { class: 'pill accent' }, 'Bezig') : h('span', { class: 'pill' }, 'Klaar')),
      h('div', { class: 'pad' },
        h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })),
        h('div', { class: 'sub', style: 'margin-top:8px;color:var(--muted)' },
          sc.running
            ? `${sc.library ? sc.library + ': ' : ''}${sc.done} van ${sc.total} bestanden`
            : sc.finishedAt
              ? `Laatste scan ${fmtDate(sc.finishedAt)}${sc.stats ? `, ${sc.stats.added} nieuw, ${sc.stats.removed} verwijderd` : ''}`
              : 'Nog niet gescand',
          sc.scanMinutes ? `. Automatisch elke ${sc.scanMinutes} minuten.` : '. Automatisch scannen staat uit.'))),
    h('div', { class: 'card' },
      h('header', {}, h('h3', {}, 'Bibliotheken'), h('a', { href: '#/libraries' }, 'Beheren')),
      s.libraries.length
        ? dataTable([
            { label: 'Naam', render: (l) => h('a', { href: `#/lib/${l.id}` }, l.name) },
            { label: 'Soort', render: (l) => (l.kind === 'tvshows' ? 'Series' : 'Films') },
            { label: 'Titels', num: true, render: (l) => (l.kind === 'tvshows' ? `${l.series} series, ${l.episodes} afl.` : `${l.movies} films`) },
            { label: 'Grootte', num: true, render: (l) => fmtBytes(l.size) },
          ], s.libraries)
        : emptyState('Nog geen bibliotheken. Maak er een aan via Bibliotheken.')),
    h('div', { class: 'card' },
      h('header', {}, h('h3', {}, 'Apparaten')),
      s.devices.length
        ? dataTable([
            { label: 'Apparaat', key: 'device' },
            { label: 'App', render: (d) => `${d.client} ${d.version}`.trim() },
            { label: 'Gebruiker', key: 'user' },
            { label: 'Laatst gezien', render: (d) => fmtDate(d.last_seen) },
          ], s.devices)
        : emptyState('Nog geen apparaten ingelogd.')));
  wrap.append(content);
  return wrap;
}

async function startScan() {
  try {
    await api('/iplay/api/scan', { method: 'POST' });
    toast('Scan gestart');
    await refreshStatus();
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

// ---------- Pagina: Bibliotheken ----------

async function pageLibraries() {
  const libs = state.status.libraries;
  const wrap = h('div', {}, pageHead('Bibliotheken', 'Mappen met films en series die iPlay beheert', h('button', { class: 'btn primary', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen')));
  wrap.append(h('div', { class: 'content' }, h('div', { class: 'card' },
    libs.length
      ? dataTable([
          { label: 'Naam', render: (l) => h('a', { href: `#/lib/${l.id}` }, l.name) },
          { label: 'Soort', render: (l) => h('span', { class: 'pill' }, l.kind === 'tvshows' ? 'Series' : 'Films') },
          { label: 'Informatie', render: (l) => META_LABEL[l.meta] || 'TMDB' },
          { label: 'Mappen', cls: 'wrap', render: (l) => l.paths.map((p) => h('div', { title: p }, p.replace(/\/+$/, '').split('/').pop() || p)) },
          { label: 'Titels', num: true, render: (l) => (l.kind === 'tvshows' ? `${l.series} series, ${l.episodes} afl.` : l.movies) },
          { label: 'Grootte', num: true, render: (l) => fmtBytes(l.size) },
          { label: '', cls: 'actions', render: (l) => [
            h('button', { class: 'btn small icon', title: 'Wijzig', onclick: () => libraryDialog(l) }, icon('edit')),
            h('button', { class: 'btn small icon danger', title: 'Verwijder', onclick: () => deleteLibrary(l) }, icon('trash')),
          ] },
        ], libs)
      : emptyState('Nog geen bibliotheken. Klik op Bibliotheek toevoegen om te beginnen.'))));
  return wrap;
}

async function deleteLibrary(l) {
  const ok = await confirmBox('Bibliotheek verwijderen', `Bibliotheek "${l.name}" verwijderen uit iPlay? Je bestanden blijven gewoon staan.`, 'Verwijderen');
  if (!ok) return;
  try {
    await api(`/iplay/api/libraries/${l.id}`, { method: 'DELETE' });
    toast('Bibliotheek verwijderd');
    await refreshStatus();
    location.hash = '#/libraries';
    render();
  } catch (e) {
    toast(e.message);
  }
}

function libraryDialog(existing) {
  const lib = { name: existing?.name || '', kind: existing?.kind || 'movies', meta: existing?.meta || 'tmdb', titleMode: existing?.titleMode || 'nl', featured: existing?.featured ?? true, paths: [...(existing?.paths || [])] };
  const err = h('div', { class: 'error', hidden: true });
  const nameInput = h('input', { type: 'text', value: lib.name, placeholder: 'Bijvoorbeeld Films', maxlength: 60 });
  const folders = h('div');
  const kindSeg = h('div', { class: 'seg' });
  const metaSeg = h('div', { class: 'seg' });
  const titleSegL = h('div', { class: 'seg' });
  const featuredBox = h('input', { type: 'checkbox', checked: lib.featured ? true : null, onchange: (e) => { lib.featured = e.target.checked; } });
  const metaHint = h('div', { class: 'hint' });
  const META_HINT = {
    tmdb: 'Omschrijving, acteurs, logo, achtergrond en poster komen van TMDB, in het Nederlands. Een poster of achtergrond in de map gaat voor, en wat je zelf kiest gaat altijd voor.',
    off: 'Er wordt niets opgezocht. Alleen de bestandsnaam en afbeeldingen uit je mappen worden gebruikt.',
  };

  const draw = () => {
    kindSeg.replaceChildren(
      ...[['movies', 'Films'], ['tvshows', 'Series']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.kind === k ? 'on' : '', onclick: () => { lib.kind = k; draw(); } }, label)));
    metaSeg.replaceChildren(
      ...[['tmdb', 'Ophalen bij TMDB'], ['off', 'Uit']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.meta === k ? 'on' : '', onclick: () => { lib.meta = k; draw(); } }, label)));
    titleSegL.replaceChildren(
      ...[['nl', 'Nederlands'], ['original', 'Originele titel'], ['file', 'Zoals in de map']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.titleMode === k ? 'on' : '', onclick: () => { lib.titleMode = k; draw(); } }, label)));
    metaHint.textContent = META_HINT[lib.meta];
    folders.replaceChildren(
      h('div', { class: 'folders' },
        lib.paths.length
          ? lib.paths.map((p, i) => h('div', { class: 'row' }, icon('folder'), h('span', { class: 'p' }, p),
              h('button', { class: 'btn icon small', title: 'Verwijderen', onclick: () => { lib.paths.splice(i, 1); draw(); } }, icon('x'))))
          : h('div', { class: 'none' }, 'Nog geen mappen gekozen')),
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        const p = await folderPicker(lib.paths[lib.paths.length - 1]);
        if (p && !lib.paths.includes(p)) { lib.paths.push(p); draw(); }
      } }, icon('plus'), 'Map toevoegen'));
  };
  draw();

  const m = modal({
    title: existing ? 'Bibliotheek wijzigen' : 'Bibliotheek toevoegen',
    body: h('div', {}, err,
      h('div', { class: 'field' }, h('label', {}, 'Naam'), nameInput),
      h('div', { class: 'field' }, h('label', {}, 'Soort'), kindSeg,
        h('div', { class: 'hint' }, 'Films: elke video is een film. Series: de eerste map is de serie, daarbinnen seizoenen en afleveringen.')),
      h('div', { class: 'field' }, h('label', {}, 'Informatie'), metaSeg, metaHint),
      h('div', { class: 'field' }, h('label', {}, 'Voorkeur voor titels'), titleSegL,
        h('div', { class: 'hint' }, 'Lukt het niet in die taal, dan nemen we de titel zoals die in de map staat. Afleveringen houden hun bestandsnaam.')),
      h('div', { class: 'field' }, h('label', { class: 'check', style: 'padding:0' }, featuredBox, h('span', {}, h('b', {}, 'Tonen in Uitgelicht'), h('small', {}, 'Titels uit deze bibliotheek komen in de uitgelichte rij op de startpagina.')))),
      h('div', { class: 'field' }, h('label', {}, 'Mappen'), folders,
        h('div', { class: 'hint' }, 'Je kunt meerdere mappen van verschillende schijven combineren in één bibliotheek.'))),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
      h('button', { class: 'btn primary', onclick: async () => {
        err.hidden = true;
        try {
          const body = { name: nameInput.value, kind: lib.kind, meta: lib.meta, titleMode: lib.titleMode, featured: lib.featured, paths: lib.paths };
          if (existing) { await api(`/iplay/api/libraries/${existing.id}`, { method: 'PUT', body }); imgBust = Date.now(); }
          else await api('/iplay/api/libraries', { method: 'POST', body });
          m.close();
          toast(existing ? 'Bibliotheek opgeslagen' : 'Bibliotheek aangemaakt, scannen gestart');
          await refreshStatus();
          render();
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
        }
      } }, existing ? 'Opslaan' : 'Aanmaken'),
    ],
  });
  nameInput.focus();
}

function folderPicker(startPath) {
  return new Promise((resolve) => {
    let current = '';
    const pathEl = h('div', { class: 'picker-path' });
    const list = h('div', { class: 'picker-list' });
    const info = h('span', { style: 'flex:1;white-space:nowrap;color:var(--muted);align-self:center' });
    const pickBtn = h('button', { class: 'btn primary', onclick: () => { resolve(current); m.close(); } }, 'Deze map kiezen');
    const up = h('button', { class: 'btn', onclick: () => go(up.dataset.parent) }, icon('up'), 'Omhoog');
    const m = modal({
      title: 'Kies een map',
      wide: true,
      body: h('div', {}, pathEl, list),
      footer: [info, up, h('button', { class: 'btn', onclick: () => { m.close(); resolve(null); } }, 'Annuleren'), pickBtn],
      onclose: () => resolve(null),
    });
    async function go(p) {
      try {
        const r = await api('/iplay/api/fs' + (p ? `?path=${encodeURIComponent(p)}` : ''));
        current = r.path;
        pathEl.textContent = r.path || 'Kies een schijf';
        up.dataset.parent = r.parent || '';
        up.disabled = !r.parent;
        pickBtn.disabled = !r.path;
        info.textContent = r.path ? `${r.videos} video's in deze map` : '';
        list.replaceChildren(...(r.dirs.length
          ? r.dirs.map((d) => h('a', { onclick: () => go(d.path) }, icon('folder'), d.name))
          : [h('div', { class: 'empty-state' }, 'Geen submappen')]));
      } catch (e) {
        toast(e.message);
      }
    }
    go(startPath ? startPath.replace(/\/[^/]+$/, '') : '');
  });
}

// ---------- Pagina: Titels van een bibliotheek ----------

const listState = {};

async function pageLibrary(libId, seriesId) {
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
async function editMenu(anchor, r, { withSeen = false } = {}) {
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
function searchDialog() {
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
function accountMenu(anchor) {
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
function editButton(r) {
  if (r.type !== 'Movie' && r.type !== 'Series') return null;
  return h('button', { class: 'poster-edit', type: 'button', title: 'Bewerken', onclick: (ev) => { ev.stopPropagation(); editMenu(ev.currentTarget, r, { withSeen: true }); } }, icon('edit'));
}

function posterGrid(items, sub) {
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

let imgBust = 0;
const imgUrl = (id, kind, w) => `/Items/${id}/Images/${kind}?maxWidth=${w || 500}&api_key=${encodeURIComponent(state.token)}${imgBust ? '&v=' + imgBust : ''}`;

// Afbeelding kiezen en verkleinen (logo's blijven PNG, zodat de transparantie behouden blijft)
function pickImage({ width, png }) {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    inp.addEventListener('change', () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      const url = URL.createObjectURL(f);
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, width / im.width);
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.width * k);
        cv.height = Math.round(im.height * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85));
      };
      im.onerror = () => resolve(null);
      im.src = url;
    });
    inp.click();
  });
}
const tmdbUrl = (p, size) => `/iplay/api/tmdb-img?s=${size}&p=${encodeURIComponent(p)}&api_key=${encodeURIComponent(state.token)}`;
const langName = (c) => {
  try {
    const n = new Intl.DisplayNames(['nl'], { type: 'language' }).of(c);
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : c;
  } catch {
    return c;
  }
};
const CERT = { AL: 'Alle leeftijden', 6: '6 jaar en ouder', 9: '9 jaar en ouder', 12: '12 jaar en ouder', 14: '14 jaar en ouder', 16: '16 jaar en ouder', 18: '18 jaar en ouder' };

// Bestandsgegevens en sporen, gebruikt in het detailvenster en in het paneel van afleveringen
function fileInfo(r) {
  const video = r.streams.filter((s) => s.Type === 'Video');
  const audio = r.streams.filter((s) => s.Type === 'Audio');
  const subs = r.streams.filter((s) => s.Type === 'Subtitle');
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
  const streamRows = [
    ...video.map((s) => ['Video', `${s.Width}x${s.Height} ${String(s.Codec || '').toUpperCase()}${s.VideoRangeType && s.VideoRangeType !== 'SDR' ? ' ' + s.VideoRangeType : ''}${s.BitDepth > 8 ? ` ${s.BitDepth}-bit` : ''}`]),
    ...audio.map((s) => ['Audio', [s.Language, String(s.Codec || '').toUpperCase(), s.ChannelLayout, s.Title].filter(Boolean).join(' ')]),
    ...subs.map((s) => ['Ondertitel', [s.Language, String(s.Codec || '').toUpperCase(), s.IsForced ? 'geforceerd' : '', s.Title].filter(Boolean).join(' ')]),
  ];
  return [
    h('dl', { class: 'kv' }, kv.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    streamRows.length
      ? [h('h3', { style: 'margin:24px 0 8px;font-size:0.95rem' }, 'Sporen'),
         h('div', { class: 'card' }, dataTable([{ label: 'Soort' }, { label: 'Details', cls: 'wrap' }].map((c, i) => ({ ...c, render: (row) => row[i] })), streamRows))]
      : null,
  ];
}

// Afbeeldingen van een titel: poster, wallpaper en logo. Kies van TMDB (ook van een andere titel), een eigen bestand of de standaard
const IMAGE_KINDS = {
  poster: { tab: 'Poster', width: 800, png: false, none: 'TMDB heeft geen posters voor deze titel.' },
  backdrop: { tab: 'Wallpaper', width: 1920, png: false, none: 'TMDB heeft geen wallpapers voor deze titel.' },
  logo: { tab: 'Logo', width: 600, png: true, none: 'TMDB heeft geen logo\'s voor deze titel.' },
};

function imagesDialog(r, first = 'poster') {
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
  const done = () => { imgBust = Date.now(); m.close(); toast(`${IMAGE_KINDS[kind].tab} gewijzigd`); render(); };

  function draw() {
    tabs.replaceChildren(...Object.entries(IMAGE_KINDS).map(([k, v]) =>
      h('button', { type: 'button', class: k === kind ? 'on' : '', onclick: () => { kind = k; draw(); } }, v.tab)));
    grid.className = `pgrid ${kind}`;
    const list = cache?.[kind];
    info.textContent = source ? `${IMAGE_KINDS[kind].tab} van ${source.label}` : 'Deze titel is nog niet bij TMDB gevonden. Zoek hierboven de juiste titel.';
    if (!cache) grid.replaceChildren(...(source ? [h('div', { class: 'hint' }, 'Laden…')] : []));
    else grid.replaceChildren(...(list.length ? list.map((x) => h('div', { class: 'pp', title: x.lang ? x.lang.toUpperCase() : 'zonder tekst', onclick: async () => {
      try { await api(`/iplay/api/item/${r.id}/image/${kind}/tmdb`, { method: 'POST', body: { path: x.path } }); done(); } catch (e) { toast(e.message); }
    } }, h('img', { loading: 'lazy', alt: '', src: tmdbUrl(x.path, kind === 'backdrop' ? 'w500' : 'w342') }), x.lang ? h('span', {}, x.lang.toUpperCase()) : null)) : [h('div', { class: 'hint' }, IMAGE_KINDS[kind].none)]));
    foot.replaceChildren(...[
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        const data = await pickImage(IMAGE_KINDS[kind]);
        if (!data) return toast('Geen afbeelding gekozen');
        try { await api(`/iplay/api/item/${r.id}/image/${kind}`, { method: 'PUT', body: { data } }); done(); } catch (e) { toast(e.message); }
      } }, 'Eigen bestand kiezen…'),
      r.custom?.[kind] ? h('button', { class: 'btn', type: 'button', onclick: async () => { await api(`/iplay/api/item/${r.id}/image/${kind}`, { method: 'DELETE' }); done(); } }, `Standaard ${IMAGE_KINDS[kind].tab.toLowerCase()}`) : null].filter(Boolean));
  }
  async function load() {
    cache = null;
    draw();
    if (!source) return;
    try {
      cache = await api(`/iplay/api/tmdb-images?type=${type}&id=${source.id}`);
    } catch (e) {
      cache = { poster: [], backdrop: [], logo: [] };
      toast(e.message);
    }
    draw();
  }
  async function search() {
    res.replaceChildren(h('div', { class: 'hint' }, 'Zoeken…'));
    try {
      const d = await api(`/iplay/api/tmdb-search?type=${type}&q=${encodeURIComponent(q.value)}`);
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
function identifyDialog(r) {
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
      r.tmdbLocked ? h('button', { class: 'btn', style: 'margin-top:12px', type: 'button', onclick: async () => { await api(`/iplay/api/item/${r.id}/identify`, { method: 'POST', body: { auto: true } }); m.close(); toast('Weer automatisch zoeken'); render(); } }, 'Weer automatisch laten zoeken') : null),
  });
  async function search() {
    out.replaceChildren(h('div', { class: 'hint' }, 'Zoeken…'));
    try {
      const d = await api(`/iplay/api/tmdb-search?type=${isSeries ? 'tv' : 'movie'}&q=${encodeURIComponent(q.value)}${yr.value ? `&year=${encodeURIComponent(yr.value)}` : ''}`);
      out.replaceChildren(...(d.results.length ? d.results.map((x) => h('div', { class: `idr${x.id === r.tmdbId ? ' cur' : ''}`, onclick: async () => {
        out.replaceChildren(h('div', { class: 'hint' }, 'Gegevens ophalen…'));
        try {
          await api(`/iplay/api/item/${r.id}/identify`, { method: 'POST', body: { tmdbId: x.id } });
          imgBust = Date.now();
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
function showTitle(id) {
  location.hash = `#/title/${id}`;
}

// Een zachte tint uit de poster over de achtergrond van de titelpagina
function ambientTint(el, url) {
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

async function pageTitle(id) {
  const r = await api(`/iplay/api/item/${id}`);
  const epData = r.type === 'Series' ? await api(`/iplay/api/series/${r.id}/episodes`).catch(() => null) : null;
  const x = r.extra || {};
  const panel = h('div', { class: 'dv' });
  ambientTint(panel, imgUrl(r.id, 'Primary', 60));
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
  if (r.genres?.length) meta.push(h('span', {}, r.genres.join(', ')));

  const title = h('h1', {}, r.name);
  const logoSrc = r.custom.logo ? imgUrl(r.id, 'Logo', 500) : x.logo ? tmdbUrl(x.logo, 'w500') : null;
  const logo = logoSrc ? h('img', { class: 'dv-logo', alt: r.name, src: logoSrc }) : null;
  if (logo) logo.addEventListener('error', () => logo.replaceWith(h('h1', {}, r.name)));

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
    x.trailer ? h('a', { class: 'btn line', target: '_blank', rel: 'noopener noreferrer', href: `https://www.youtube.com/watch?v=${encodeURIComponent(x.trailer)}` }, icon('trailer'), 'Trailer') : null,
    r.type === 'Movie' || r.type === 'Series' ? h('button', { class: `btn icon${r.resume?.played ? ' on' : ''}`, type: 'button', title: r.resume?.played ? 'Markeer als niet gezien' : 'Markeer als gezien', 'aria-label': 'Gezien', onclick: async () => {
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
        h('div', { class: 'dv-strip' }, x.cast.map((a) => {
          const photo = a.photo ? h('img', { loading: 'lazy', alt: '', src: tmdbUrl(a.photo, 'w185') }) : null;
          const face = h('div', { class: 'face' }, photo, h('span', {}, a.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')));
          if (photo) photo.addEventListener('error', () => photo.remove());
          return h('a', { class: 'dv-person', href: `#/person/${a.id || 0}/${encodeURIComponent(a.name)}` }, face, h('b', {}, a.name), a.role ? h('em', {}, a.role) : null);
        })))
    : null;

  const strip = (title, list) => h('section', { class: 'dv-sec' }, h('h2', {}, title),
    h('div', { class: 'dv-strip' }, list.map((o) =>
      h('div', { class: 'poster', title: o.name, onclick: () => showTitle(o.id) },
        h('div', { class: 'img' }, h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(o.id, 'Primary', 300) })),
        h('div', { class: 't' }, o.name),
        h('div', { class: 's' }, o.year || '')))));
  const series = r.collection ? strip(r.collection.name, r.collection.items) : null;
  const rel = r.related?.length ? strip('Gerelateerd', r.related) : null;

  panel.replaceChildren(
    h('button', { class: 'btn dv-close', onclick: () => history.back() }, '← Terug'),
    h('div', { class: 'dv-screen' },
    h('div', { class: 'dv-top' },
      r.hasBackdrop ? h('div', { class: 'dv-hero', style: `background-image:url(${imgUrl(r.id, 'Backdrop', 1920)})` }) : null,
      h('div', { class: 'dv-info' },
        !r.hasBackdrop ? h('div', { class: 'dv-poster' }, h('img', { alt: '', onerror: (e) => e.target.remove(), src: imgUrl(r.id, 'Primary', 400) })) : null,
        h('div', { class: 'dv-text' },
          logo || title,
          r.originalTitle && r.originalTitle !== r.name ? h('div', { class: 'dv-orig' }, `Originele titel: ${r.originalTitle}`) : null,
          x.tagline ? h('div', { class: 'dv-tag' }, x.tagline) : null,
          h('div', { class: 'dv-meta' }, meta),
          overview, moreBtn,
          x.directors?.length ? h('div', { class: 'dv-fact' }, h('span', {}, isSeries ? 'Bedenker: ' : 'Regie: '), x.directors.join(', ')) : null,
          actions))),
    people),
    ...[epData ? episodesSection(r, epData) : null, series, rel].filter(Boolean));
  const wrap = h('div', { class: 'dvpage' }, panel);
  requestAnimationFrame(() => { if (overview.scrollHeight > overview.clientHeight + 2) moreBtn.hidden = false; });
  return wrap;
}


// ---------- Pagina: Acteur ----------

async function pagePerson(id, name) {
  const d = await api(`/iplay/api/person?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`);
  const face = d.photo ? h('img', { class: 'person-photo', alt: '', src: tmdbUrl(d.photo, 'w185') }) : null;
  const wrap = h('div', {}, pageHead(d.name, `${d.items.length} ${d.items.length === 1 ? 'titel' : 'titels'} in je bibliotheek`, h('button', { class: 'btn', onclick: () => history.back() }, '← Terug')));
  wrap.append(h('div', { class: 'content' }, face,
    d.items.length ? h('div', { class: 'card' }, posterGrid(d.items, (r) => [r.year, r.role].filter(Boolean).join(' · '))) : h('div', { class: 'card' }, emptyState('Geen titels gevonden'))));
  return wrap;
}

// ---------- Pagina: Opruimen ----------

async function pageCleanup() {
  const d = await api('/iplay/api/maintenance');
  const wrap = h('div', {}, pageHead('Opruimen', 'Alleen kijken: er wordt hier niets verwijderd'));
  const link = (r) => h('a', { href: `#/title/${r.id}` }, r.year ? `${r.name} (${r.year})` : r.name);
  const dup = h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Dubbele titels'), h('span', { class: 'pill' }, d.duplicates.length)),
    d.duplicates.length
      ? d.duplicates.map((g) => h('div', { class: 'pad dupe' }, h('b', {}, g.name), g.items.map((r) => h('div', { class: 'dupe-row' },
          link(r), h('span', {}, [fmtRes(r.height), fmtBytes(r.size)].filter(Boolean).join(' · ')), h('code', {}, r.path || '')))))
      : emptyState('Geen dubbele titels gevonden'));
  const never = h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Lang niet bekeken'), h('span', { class: 'pill' }, `${d.never.length} titels, ${fmtBytes(d.neverSize)}`)),
    h('div', { class: 'pad sub', style: 'color:var(--muted)' }, 'Titels die al meer dan 60 dagen in je bibliotheek staan en door niemand zijn gezien, de grootste eerst.'),
    d.never.length ? dataTable([
      { label: 'Titel', render: link },
      { label: 'Soort', render: (r) => (r.type === 'Series' ? 'Serie' : 'Film') },
      { label: 'Beeld', render: (r) => fmtRes(r.height) },
      { label: 'Grootte', num: true, render: (r) => fmtBytes(r.size) },
      { label: 'Toegevoegd', render: (r) => fmtDay(r.added) },
    ], d.never) : emptyState('Alles is bekeken'));
  wrap.append(h('div', { class: 'content' }, dup, never));
  return wrap;
}

// ---------- Speler ----------

const PLAY_ICON = 'M7 4.5v15l12-7.5z';
ICONS.play = PLAY_ICON;
ICONS.pause = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';
ICONS.full = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
ICONS.cc = 'M3 6h18v12H3zM8 10.5h2.2M8 13.5h2.2M13.5 10.5h2.2M13.5 13.5h2.2';
ICONS.gear = 'M10.46 4.76L10.64 2.30 L13.36 2.30 L13.54 4.76 A7.4 7.4 0 0 1 16.03 5.79L17.90 4.17 L19.83 6.10 L18.21 7.97 A7.4 7.4 0 0 1 19.24 10.46L21.70 10.64 L21.70 13.36 L19.24 13.54 A7.4 7.4 0 0 1 18.21 16.03L19.83 17.90 L17.90 19.83 L16.03 18.21 A7.4 7.4 0 0 1 13.54 19.24L13.36 21.70 L10.64 21.70 L10.46 19.24 A7.4 7.4 0 0 1 7.97 18.21L6.10 19.83 L4.17 17.90 L5.79 16.03 A7.4 7.4 0 0 1 4.76 13.54L2.30 13.36 L2.30 10.64 L4.76 10.46 A7.4 7.4 0 0 1 5.79 7.97L4.17 6.10 L6.10 4.17 L7.97 5.79 A7.4 7.4 0 0 1 10.46 4.76zM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0z';
ICONS.check = 'M5 12.5l4.5 4.5L19 7.5';
ICONS.vol = 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11';

function parseVtt(text) {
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

const LANGS = (c) => (c ? langName(c.length === 3 ? ({ nld: 'nl', dut: 'nl', eng: 'en', ger: 'de', deu: 'de', fra: 'fr', fre: 'fr', spa: 'es', ita: 'it', jpn: 'ja' }[c] || c) : c) : 'Onbekend');

async function openPlayer(id) {
  document.querySelector('.pl')?.remove();
  let r;
  try {
    r = await api(`/iplay/api/item/${id}`);
  } catch (e) {
    return toast(e.message);
  }
  const total = r.seconds || 0;
  const audio = (r.streams || []).filter((s) => s.Type === 'Audio');
  const subs = (r.streams || []).filter((s) => s.Type === 'Subtitle');
  const vs = (r.streams || []).find((s) => s.Type === 'Video');
  const tok = encodeURIComponent(state.token);
  const hevcOk = !!document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L120.B0"');
  const direct = /mp4|mov|m4v|webm/i.test(r.container || '') && (vs?.Codec === 'h264' || (vs?.Codec === 'hevc' && hevcOk)) && audio.every((a) => ['aac', 'mp3', 'opus', 'alac'].includes(a.Codec));
  let mode = direct ? 'direct' : 'remux';
  let aIdx = Math.max(0, audio.findIndex((a) => a.IsDefault));
  let base = 0;
  let cues = [];
  let subIdx = -1;
  let seeking = false;
  let lastSent = 0;
  let nextId = null;

  const video = h('video', { playsinline: true, autoplay: true });
  const subBox = h('div', { class: 'pl-sub' });
  const spinner = h('div', { class: 'pl-spin hidden' });
  const skip = h('button', { class: 'btn primary pl-skip hidden', onclick: () => seek(r.intro.end_s) }, 'Intro overslaan');
  const nextBtn = h('button', { class: 'btn primary pl-next hidden', onclick: () => nextId && (close(true), openPlayer(nextId)) }, 'Volgende aflevering');
  const seekBar = h('input', { type: 'range', class: 'pl-seek', min: 0, max: Math.max(1, total), step: 1, value: 0 });
  const timeEl = h('span', { class: 'pl-time' }, '0:00');
  const playBtn = h('button', { class: 'pl-btn', title: 'Afspelen of pauzeren (spatie)', onclick: () => togglePlay() }, icon('pause'));
  const menu = h('div', { class: 'pl-menu hidden' });
  const label = r.type === 'Episode' ? `${r.seriesName || ''}  ${r.season}x${String(r.episode ?? '').padStart(2, '0')}` : '';
  const root = h('div', { class: 'pl' },
    video, subBox, spinner,
    h('div', { class: 'pl-top' }, h('button', { class: 'btn', onclick: () => close() }, '← Terug'), h('div', { class: 'pl-title' }, h('b', {}, r.name), label ? h('span', {}, label) : null)),
    skip, nextBtn,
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
  const src = (start) => (mode === 'direct' ? `/Videos/${r.id}/stream?static=true&api_key=${tok}` : `/iplay/play/${r.id}/stream?mode=${mode}&start=${Math.floor(start)}&audio=${aIdx}&hevc=${hevcOk ? 1 : 0}&api_key=${tok}`);
  // HLS alleen waar het nodig is (Safari en iOS). Chrome en Edge spelen de gewone stream.
  const useHls = !!video.canPlayType('application/vnd.apple.mpegurl') && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  let sid = null;
  const stopHls = () => { if (sid) { api(`/iplay/play/hls/${sid}/stop`, { method: 'POST', body: {} }).catch(() => {}); sid = null; } };
  let loadTok = 0;
  async function load(start) {
    base = mode === 'direct' ? 0 : Math.floor(start);
    if (mode !== 'direct' && useHls) {
      const tok2 = ++loadTok;
      spinner.classList.remove('hidden');
      stopHls();
      try {
        const d = await api(`/iplay/play/${r.id}/hls`, { method: 'POST', body: { mode, start: Math.floor(start), audio: aIdx, hevc: hevcOk } });
        if (tok2 !== loadTok) return api(`/iplay/play/hls/${d.sid}/stop`, { method: 'POST', body: {} }).catch(() => {});
        sid = d.sid;
        video.src = d.url;
      } catch (e) {
        spinner.classList.add('hidden');
        return toast(e.message);
      }
      video.play().catch(() => {});
      return;
    }
    video.src = src(start);
    if (mode === 'direct' && start > 0) video.addEventListener('loadedmetadata', () => { video.currentTime = start; }, { once: true });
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
    if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.();
  }
  const report = (kind) => {
    const body = { ItemId: r.id, PositionTicks: Math.round(cur() * 1e7) };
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
    subIdx = i;
    cues = [];
    subBox.textContent = '';
    if (i < 0) return;
    try {
      const res = await fetch(`/iplay/play/${r.id}/sub/${i}?api_key=${tok}`);
      if (!res.ok) throw new Error('Deze ondertitel kan niet in de browser worden getoond');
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
        ...subs.map((s, i) => item(`${LANGS(s.Language)}${s.Title ? ' · ' + s.Title : ''}${s.IsForced ? ' (geforceerd)' : ''}${['subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt'].includes(s.Codec) ? '' : ' (niet beschikbaar)'}`, subIdx === i, () => pickSub(i))));
    } else {
      menu.replaceChildren(
        audio.length ? h('h4', {}, 'Audio') : null,
        ...audio.map((a, i) => item(`${LANGS(a.Language)} ${String(a.Codec || '').toUpperCase()} ${a.ChannelLayout || ''}`.trim(), aIdx === i, () => { aIdx = i; if (mode === 'direct') mode = 'remux'; load(cur()); })),
        h('h4', {}, 'Kwaliteit'),
        item(direct ? 'Origineel (direct)' : 'Origineel (video ongewijzigd)', mode !== 'transcode', () => { const t = cur(); mode = direct ? 'direct' : 'remux'; load(t); }),
        item('Omzetten naar H.264 (meest compatibel)', mode === 'transcode', () => { const t = cur(); mode = 'transcode'; load(t); }));
    }
    menu.classList.remove('hidden');
  }

  video.addEventListener('playing', () => { spinner.classList.add('hidden'); playBtn.replaceChildren(icon('pause')); });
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
    nextBtn.classList.toggle('hidden', !(nextId && total && t > total - 45));
    if (Date.now() - lastSent > 10000) { lastSent = Date.now(); report('progress'); }
  });
  video.addEventListener('ended', () => { if (nextId) { close(true); openPlayer(nextId); } else close(); });
  video.addEventListener('error', () => {
    const why = video.error ? ` (${video.error.message || 'fout ' + video.error.code})` : '';
    // Lukt het bestand niet rechtstreeks, dan laat de server het omzetten voor de browser
    if (mode === 'direct') {
      mode = 'remux';
      return load(cur());
    }
    toast(`Afspelen lukt niet${why}`, 20000);
  });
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
    api(`/iplay/api/series/${r.seriesId}/episodes`).then((d) => {
      const all = d.seasons.flatMap((s) => s.episodes);
      const i = all.findIndex((e) => e.id === r.id);
      nextId = i >= 0 && all[i + 1] ? all[i + 1].id : null;
    }).catch(() => {});
  }
  // Nederlandse of standaard ondertitel automatisch? Alleen geforceerde.
  const forced = subs.findIndex((s) => s.IsForced);
  if (forced >= 0) pickSub(forced);
}

// Afleveringen van een serie: seizoenkeuze en rijen met beeld, titel, omschrijving en voortgang
function episodesSection(r, data) {
  const seasons = data.seasons;
  if (!seasons.length) return null;
  let active = (seasons.find((s) => s.episodes.some((e) => e.id === data.next)) || seasons.find((s) => s.season > 0) || seasons[0]).season;
  const tabs = h('div', { class: 'ep-tabs' });
  const list = h('div', { class: 'ep-list' });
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
      })());
    const eps = seasons.find((s) => s.season === active).episodes;
    list.replaceChildren(...eps.map((e) => {
      const pct = e.seconds && e.position ? Math.min(100, Math.round((e.position / e.seconds) * 100)) : 0;
      const img = h('img', { loading: 'lazy', alt: '', onerror: (ev) => ev.target.remove(), src: e.still ? tmdbUrl(e.still, 'w342') : imgUrl(e.id, 'Primary', 400) });
      const q = e.range ? [e.range.h >= 2000 ? '4K' : e.range.h >= 1000 ? '1080p' : e.range.h >= 700 ? '720p' : '', /DOVI/.test(e.range.r || '') ? 'Dolby Vision' : /HDR|HLG/.test(e.range.r || '') ? 'HDR' : ''].filter(Boolean).join(' ') : '';
      const isNext = e.id === data.next;
      return h('div', { class: `ep${e.played ? ' seen' : ''}${isNext ? ' next' : ''}`, onclick: () => openPlayer(e.id) },
        h('div', { class: 'ep-img' }, img, h('div', { class: 'ep-play' }, icon('play')), pct ? h('div', { class: 'bar' }, h('div', { style: `width:${pct}%` })) : null),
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
  return h('section', { class: 'dv-sec' }, h('h2', {}, 'Afleveringen'), tabs, list);
}

async function itemPanel(id) {
  const r = await api(`/iplay/api/item/${id}`);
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

// ---------- Pagina: Gebruikers ----------

async function pageUsers() {
  const users = await api('/iplay/api/users');
  const wrap = h('div', {}, pageHead('Gebruikers', 'Wie mag inloggen in apps en in dit scherm', h('button', { class: 'btn primary', onclick: () => userDialog() }, icon('plus'), 'Gebruiker toevoegen')));
  wrap.append(h('div', { class: 'content' }, h('div', { class: 'card' },
    dataTable([
      { label: 'Naam', render: (u) => [u.name, u.you ? h('span', { class: 'pill', style: 'margin-left:8px' }, 'jij') : null] },
      { label: 'Rol', render: (u) => h('span', { class: u.admin ? 'pill accent' : 'pill' }, u.admin ? 'Beheerder' : 'Gebruiker') },
      { label: 'Apparaten', num: true, key: 'devices' },
      { label: 'Gezien', render: (u) => `${u.movies} films, ${u.episodes} afl.` },
      { label: 'Laatst actief', render: (u) => fmtDate(u.lastSeen) },
      { label: '', cls: 'actions', render: (u) => [
        h('button', { class: 'btn small', title: 'Kijkgeschiedenis wissen', onclick: () => clearHistory(u) }, icon('unseen'), 'Wis gezien'),
        h('button', { class: 'btn small icon', title: 'Wijzig', onclick: () => userDialog(u) }, icon('edit')),
        u.you ? null : h('button', { class: 'btn small icon danger', title: 'Verwijder', onclick: () => deleteUser(u) }, icon('trash')),
      ] },
    ], users))));
  return wrap;
}

async function clearHistory(u) {
  if (!(await confirmBox('Kijkgeschiedenis wissen', `Alles wat ${u.name} heeft gezien en de plek waar hij of zij gebleven is wissen? Favorieten blijven staan.`, 'Wissen'))) return;
  try {
    await api(`/iplay/api/users/${u.id}/history`, { method: 'DELETE' });
    toast('Kijkgeschiedenis gewist');
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

async function deleteUser(u) {
  if (!(await confirmBox('Gebruiker verwijderen', `Gebruiker "${u.name}" en zijn kijkgeschiedenis verwijderen?`, 'Verwijderen'))) return;
  try {
    await api(`/iplay/api/users/${u.id}`, { method: 'DELETE' });
    toast('Gebruiker verwijderd');
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

function userDialog(existing) {
  const err = h('div', { class: 'error', hidden: true });
  const name = h('input', { type: 'text', value: existing?.name || '', disabled: !!existing, maxlength: 40 });
  const pw = h('input', { type: 'password', placeholder: existing ? 'Laat leeg om niet te wijzigen' : 'Minstens 6 tekens', autocomplete: 'new-password' });
  const admin = h('input', { type: 'checkbox', checked: existing?.admin ? true : null });
  const m = modal({
    title: existing ? `Gebruiker ${existing.name}` : 'Gebruiker toevoegen',
    body: h('div', {}, err,
      h('div', { class: 'field' }, h('label', {}, 'Gebruikersnaam'), name),
      h('div', { class: 'field' }, h('label', {}, 'Wachtwoord'), pw),
      h('div', { class: 'field' }, h('label', { style: 'display:flex;gap:8px;align-items:center;font-weight:400;color:var(--text)' }, admin, 'Beheerder (mag dit scherm gebruiken)'))),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
      h('button', { class: 'btn primary', onclick: async () => {
        try {
          if (existing) await api(`/iplay/api/users/${existing.id}`, { method: 'PUT', body: { password: pw.value, admin: admin.checked } });
          else await api('/iplay/api/users', { method: 'POST', body: { name: name.value, password: pw.value, admin: admin.checked } });
          m.close();
          toast('Opgeslagen');
          render(true);
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
        }
      } }, 'Opslaan'),
    ],
  });
  (existing ? pw : name).focus();
}

// ---------- Pagina: Taken ----------

const fmtAgo = (t) => (t ? fmtDate(t) : 'Nog niet uitgevoerd');
let tasksTimer = null;

async function pageTasks() {
  const wrap = h('div', {}, pageHead('Taken', 'Achtergrondwerk van de server: scannen, informatie ophalen, intro\'s zoeken en voorvertoning maken'));
  const content = h('div', { class: 'content' });
  wrap.append(content);
  const draw = async () => {
    let d;
    try { d = await api('/iplay/api/tasks'); } catch { return; }
    if (!content.isConnected && content.dataset.drawn) { clearInterval(tasksTimer); return; }
    content.dataset.drawn = '1';
    // Alleen voortgang bijwerken als de rest gelijk blijft, zodat niets knippert
    const key = JSON.stringify([d.introAuto, d.tasks.map((t) => [t.id, t.running, t.disabled, t.name])]);
    if (content.dataset.key === key) {
      const rows = content.querySelectorAll('.task');
      d.tasks.forEach((t, i) => {
        const row = rows[i];
        if (!row) return;
        const sm = row.querySelector('small');
        if (sm) sm.textContent = `${t.info ? t.info + ' · ' : ''}${fmtAgo(t.last)}`;
        const bar = row.querySelector('.tbar > div');
        if (bar && t.progress != null) bar.style.width = `${Math.round(t.progress * 100)}%`;
      });
      return;
    }
    content.dataset.key = key;
    const auto = h('input', { type: 'checkbox', checked: d.introAuto, onchange: async (e) => { await api('/iplay/api/settings', { method: 'PUT', body: { introAuto: e.target.checked } }); toast(e.target.checked ? 'Intro\'s en voorvertoning worden na elke scan gemaakt' : 'Automatisch maken staat uit'); } });
    content.replaceChildren(
      h('div', { class: 'card' },
        d.tasks.map((t) => h('div', { class: 'task' },
          h('div', { class: 'tinfo' },
            h('b', {}, t.name, t.running ? h('span', { class: 'pill run' }, 'bezig') : null),
            h('p', {}, t.text),
            h('small', {}, `${t.info ? t.info + ' · ' : ''}${fmtAgo(t.last)}`),
            t.running ? h('div', { class: 'tbar' }, h('div', { style: `width:${t.progress != null ? Math.round(t.progress * 100) : 100}%`, class: t.progress == null ? 'indet' : '' })) : null),
          h('div', { class: 'tact' },
            h('button', { class: 'btn primary', disabled: t.running || t.disabled, onclick: async () => { try { await api(`/iplay/api/tasks/${t.id}/run`, { method: 'POST', body: {} }); toast(`${t.name} gestart`); draw(); } catch (e) { toast(e.message); } } }, 'Nu uitvoeren'),
            t.id === 'intro' ? h('button', { class: 'btn', disabled: t.running, title: 'Alle afleveringen opnieuw bekijken', onclick: async () => { await api('/iplay/api/tasks/intro/run', { method: 'POST', body: { all: true } }); toast('Alles opnieuw gestart'); draw(); } }, 'Alles opnieuw') : null)))),
      h('div', { class: 'card', style: 'margin-top:16px' },
        h('label', { class: 'check' }, auto, h('span', {}, h('b', {}, 'Intro\'s en voorvertoning automatisch na elke scan'), h('small', {}, 'Alleen nieuwe bestanden worden bekeken. Voor een intro zijn per seizoen minimaal twee afleveringen nodig, tenzij het bestand een hoofdstuk Intro heeft.')))));
  };
  await draw();
  clearInterval(tasksTimer);
  tasksTimer = setInterval(draw, 3000);
  return wrap;
}

// ---------- Pagina: Instellingen ----------

async function downloadBackup() {
  try {
    const r = await fetch('/iplay/api/backup', { headers: { 'X-Emby-Token': state.token } });
    if (!r.ok) throw new Error('Back-up maken mislukt');
    const url = URL.createObjectURL(await r.blob());
    const a = h('a', { href: url, download: `iplay-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Back-up gemaakt');
  } catch (e) {
    toast(e.message);
  }
}

function restoreBackup() {
  const input = h('input', { type: 'file', accept: 'application/json,.json' });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const d = await api('/iplay/api/restore', { method: 'POST', body: JSON.parse(await f.text()) });
      toast(`Hersteld: ${d.status} kijkgegevens, ${d.images} afbeeldingen`);
      render();
    } catch (e) {
      toast(e.message.includes('JSON') ? 'Dit is geen iPlay-back-up' : e.message);
    }
  };
  input.click();
}

async function pageSettings() {
  const s = await api('/iplay/api/settings');
  const name = h('input', { type: 'text', value: s.serverName, maxlength: 40 });
  const mins = h('input', { type: 'number', value: s.scanMinutes, min: 0, max: 10080 });
  const tmdbKey = h('input', { type: 'password', placeholder: s.hasTmdbKey ? 'Sleutel is ingesteld (leeg laten om te behouden)' : 'Plak hier je TMDB-sleutel', autocomplete: 'off' });
  const meta = state.status.meta;
  let titleMode = s.titleMode;
  const titleSeg = h('div', { class: 'seg' });
  const drawTitle = () => titleSeg.replaceChildren(...[['nl', 'Nederlands'], ['original', 'Originele titel'], ['file', 'Zoals in de map']].map(([k, label]) =>
    h('button', { type: 'button', class: titleMode === k ? 'on' : '', onclick: () => { titleMode = k; drawTitle(); } }, label)));
  drawTitle();
  const addr = `${location.hostname}:${location.port || (location.protocol === 'https:' ? 443 : 80)}`;
  const wrap = h('div', {}, pageHead('Instellingen', 'Algemene instellingen van de server'));
  wrap.append(h('div', { class: 'content' },
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Algemeen')),
      h('div', { class: 'pad', style: 'max-width:520px' },
        h('div', { class: 'field' }, h('label', {}, 'Servernaam'), name, h('div', { class: 'hint' }, 'Deze naam zie je in Infuse, Swiftfin en andere apps.')),
        h('div', { class: 'field' }, h('label', {}, 'Standaard titelvoorkeur voor nieuwe bibliotheken'), titleSeg, h('div', { class: 'hint' }, 'Dit is alleen het beginpunt voor een nieuwe bibliotheek. Per bibliotheek kies je de voorkeur zelf bij Bibliotheken.')),
        h('div', { class: 'field' }, h('label', {}, 'Automatisch scannen (minuten)'), mins, h('div', { class: 'hint' }, 'Hoe vaak iPlay op nieuwe bestanden controleert. 0 zet het uit.')),
        h('button', { class: 'btn primary', onclick: async () => {
          try {
            await api('/iplay/api/settings', { method: 'PUT', body: { serverName: name.value, scanMinutes: Number(mins.value), titleMode } });
            toast('Opgeslagen');
            await refreshStatus();
            render();
          } catch (e) {
            toast(e.message);
          }
        } }, 'Opslaan'))),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Posters en informatie (TMDB)'), meta.running ? h('span', { class: 'pill accent' }, `Bezig ${meta.done}/${meta.total}`) : null),
      h('div', { class: 'pad', style: 'max-width:520px' },
        h('p', { style: 'margin-top:0;color:var(--muted)' }, 'Met een gratis TMDB-account haalt iPlay posters, samenvattingen, genres en beoordelingen op. Maak een sleutel aan op themoviedb.org onder Instellingen, API, en plak de API-sleutel of het leestoken hieronder.'),
        h('div', { class: 'field' }, h('label', {}, 'TMDB-sleutel'), tmdbKey,
          h('div', { class: 'hint' }, meta.hasKey ? `${meta.withMeta} van ${meta.titles} titels hebben informatie.${meta.error ? ' Laatste fout: ' + meta.error : ''}` : 'Nog geen sleutel ingesteld.')),
        h('div', { style: 'display:flex;gap:8px' },
          h('button', { class: 'btn primary', onclick: async () => {
            try {
              await api('/iplay/api/settings', { method: 'PUT', body: { tmdbKey: tmdbKey.value } });
              toast(tmdbKey.value ? 'Sleutel opgeslagen, ophalen gestart' : 'Opgeslagen');
              setTimeout(() => render(), 1500);
            } catch (e) {
              toast(e.message);
            }
          } }, 'Opslaan'),
          meta.hasKey ? h('button', { class: 'btn', onclick: async () => {
            try {
              await api('/iplay/api/meta/refresh', { method: 'POST', body: { force: true } });
              toast('Opnieuw ophalen gestart');
              setTimeout(() => render(), 1500);
            } catch (e) {
              toast(e.message);
            }
          } }, icon('refresh'), 'Alles opnieuw ophalen') : null))),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Back-up')),
      h('div', { class: 'pad', style: 'max-width:520px' },
        h('p', { style: 'margin-top:0;color:var(--muted)' }, 'Bewaar je kijkstatus, favorieten, eigen afbeeldingen, handmatige koppelingen en instellingen in één bestand. De TMDB-sleutel zit er niet in. Bij herstellen worden titels herkend aan hun bestandslocatie.'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', onclick: downloadBackup }, icon('down'), 'Back-up maken'),
          h('button', { class: 'btn', onclick: () => restoreBackup() }, icon('up'), 'Back-up herstellen')))),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Verbinden met apps')),
      h('div', { class: 'pad' },
        h('p', { style: 'margin-top:0' }, 'Voeg iPlay in Infuse of Swiftfin toe als Jellyfin-server met dit adres en je gebruikersnaam en wachtwoord.'),
        h('dl', { class: 'kv' }, h('dt', {}, 'Adres'), h('dd', {}, addr)))),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Server')),
      h('div', { class: 'pad' }, h('dl', { class: 'kv' },
        h('dt', {}, 'Versie'), h('dd', {}, s.version),
        h('dt', {}, 'Server-id'), h('dd', {}, state.status.serverId),
        h('dt', {}, 'Mappen in de mapkiezer'), h('dd', {}, s.browseRoots.join(', ')))))));
  return wrap;
}

// ---------- Pagina: Logboek ----------

async function pageLog() {
  const st = (listState.log ||= { level: '' });
  const lines = await api('/iplay/api/log' + (st.level ? `?level=${st.level}` : ''));
  const wrap = h('div', {}, pageHead('Logboek', 'Laatste meldingen van de server', h('button', { class: 'btn', onclick: () => render(true) }, icon('refresh'), 'Vernieuwen')));
  const box = h('div', { class: 'logbox' }, lines.length
    ? lines.map((l) => h('div', { class: l.level }, h('span', { class: 't' }, new Date(l.t).toLocaleTimeString('nl-NL')), l.text))
    : h('div', {}, 'Nog geen meldingen'));
  wrap.append(h('div', { class: 'content' },
    h('div', { class: 'toolbar' }, h('div', { class: 'seg' }, [['', 'Alles'], ['warn', 'Waarschuwingen'], ['error', 'Fouten']].map(([v, label]) =>
      h('button', { class: st.level === v ? 'on' : '', onclick: () => { st.level = v; render(true); } }, label)))),
    box));
  setTimeout(() => { const c = document.querySelector('.content'); if (c) c.scrollTop = c.scrollHeight; });
  return wrap;
}

// ---------- Inloggen ----------

function loginScreen(message) {
  const err = h('div', { class: 'error', hidden: !message }, message || '');
  const user = h('input', { type: 'text', autocomplete: 'username', autofocus: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const submit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    try {
      const r = await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: user.value, Pw: pw.value } });
      if (!r.User.Policy.IsAdministrator) throw new ApiError('Alleen beheerders kunnen dit scherm gebruiken');
      state.token = r.AccessToken;
      state.user = r.User;
      localStorage.setItem('iplay_token', r.AccessToken);
      await refreshStatus();
      render();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
  return h('div', { class: 'login' },
    h('form', { class: 'box', onsubmit: submit }, h('div', { class: 'in' },
      h('div', { class: 'brand' }, h('img', { src: '/ui/logo.svg', alt: '' }), h('div', {}, h('div', { class: 'name' }, 'iPlay'), h('div', { class: 'ver' }, 'Inloggen om te beheren'))),
      err,
      h('div', { class: 'field' }, h('label', {}, 'Gebruikersnaam'), user),
      h('div', { class: 'field' }, h('label', {}, 'Wachtwoord'), pw),
      h('button', { class: 'btn primary', type: 'submit' }, 'Inloggen'))));
}

// ---------- Start en routing ----------

async function refreshStatus() {
  state.status = await api('/iplay/api/status');
}

let renderToken = 0;

async function render(keepScroll) {
  const root = document.getElementById('root');
  if (!state.token) {
    root.replaceChildren(loginScreen());
    return;
  }
  const my = ++renderToken;
  clearTimeout(state.timer);
  try {
    if (!state.user) state.user = await api('/Users/Me');
    await refreshStatus();
    const route = location.hash.replace(/^#/, '') || '/';
    const parts = route.split('/').filter(Boolean);
    let page;
    if (tasksTimer && parts[0] !== 'tasks') { clearInterval(tasksTimer); tasksTimer = null; }
    if (route === '/') page = await pageHome();
    else if (parts[0] === 'overview') page = await pageOverview();
    else if (parts[0] === 'libraries') page = await pageLibraries();
    else if (parts[0] === 'lib') page = await pageLibrary(parts[1], parts[2] === 'series' ? parts[3] : null);
    else if (parts[0] === 'users') page = await pageUsers();
    else if (parts[0] === 'title') page = await pageTitle(parts[1]);
    else if (parts[0] === 'person') page = await pagePerson(parts[1], decodeURIComponent(parts[2] || ''));
    else if (parts[0] === 'cleanup') page = await pageCleanup();
    else if (parts[0] === 'tasks') page = await pageTasks();
    else if (parts[0] === 'settings') page = await pageSettings();
    else if (parts[0] === 'log') page = await pageLog();
    else page = h('div', { class: 'content' }, emptyState('Pagina niet gevonden'));
    if (my !== renderToken) return;
    const prevOpen = document.querySelector('.app')?.classList.contains('open');
    const oldScroll = keepScroll ? document.querySelector('.content')?.scrollTop : 0;
    const app = h('div', { class: `app${prevOpen ? ' open' : ''}` }, sidebar(route), h('main', { class: 'main' }, page.children.length && page.firstChild.classList?.contains('topbar') ? [...page.childNodes] : page), tabbar(route));
    root.replaceChildren(app);
    const c = document.querySelector('.content');
    if (c && oldScroll) c.scrollTop = oldScroll;
    // Tijdens een scan houden we het scherm bij
    if ((state.status.scan.running || state.status.meta?.running) && (route === '/' || route === '/settings' || parts[0] === 'lib' || parts[0] === 'libraries')) {
      // Stil wachten: pas opnieuw tekenen als de scan klaar is, zodat het scherm niet knippert
      const wait = async () => {
        try {
          const st = await api('/iplay/api/status');
          if (st.scan.running || st.meta?.running) { state.timer = setTimeout(wait, 3000); return; }
        } catch { return; }
        render(true);
      };
      state.timer = setTimeout(wait, 3000);
    }
  } catch (e) {
    if (e instanceof ApiError && !state.token) return;
    root.replaceChildren(h('div', { class: 'content' }, emptyState(`Er ging iets mis: ${e.message}`)));
  }
}

window.addEventListener('hashchange', () => {
  document.querySelector('.app')?.classList.remove('open');
  render();
});
render();
