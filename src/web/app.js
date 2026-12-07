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
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  x: 'M6 6l12 12M18 6L6 18',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  logout: 'M10 5H5v14h5M15 8l4 4-4 4M19 12H9',
  up: 'M12 19V5M6 11l6-6 6 6',
  chev: 'M9 6l6 6-6 6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  menu: 'M4 6h16M4 12h16M4 18h16',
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
  s.innerHTML = `<svg viewBox="0 0 24 24"><path d="${ICONS[name]}"/></svg>`;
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

function toast(msg) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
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

function pageHead(title, sub, actions) {
  return h('div', { class: 'topbar' },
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

const META_LABEL = { both: 'Lokaal en online', local: 'Alleen lokaal', online: 'Alleen online' };
const kindIcon = (k) => (k === 'tvshows' ? 'tv' : 'film');

function sidebar(route) {
  const libs = state.status?.libraries || [];
  const link = (href, ic, label, count) =>
    h('a', { href, class: route.startsWith(href.slice(1)) && (href !== '#/' || route === '/') ? 'active' : '', onclick: () => document.querySelector('.app')?.classList.remove('open') },
      icon(ic), label, count != null ? h('span', { class: 'count' }, count) : null);
  const theme = document.documentElement.dataset.theme;
  return h('aside', { class: 'sidebar' },
    h('div', { class: 'brand' }, h('img', { src: '/ui/logo.svg', alt: '' }), h('div', {}, h('div', { class: 'name' }, state.status?.serverName || 'iPlay'), h('div', { class: 'ver' }, state.status ? `Versie ${state.status.appVersion}` : ''))),
    h('nav', { class: 'nav' },
      link('#/', 'film', 'Start'),
      h('h4', {}, 'Beheer'),
      link('#/overview', 'dash', 'Overzicht'),
      link('#/libraries', 'folder', 'Bibliotheken'),
      link('#/users', 'users', 'Gebruikers'),
      link('#/tasks', 'refresh', 'Taken'),
      link('#/settings', 'settings', 'Instellingen'),
      link('#/log', 'log', 'Logboek'),
      h('h4', {}, 'Bibliotheken'),
      libs.length
        ? libs.map((l) => link(`#/lib/${l.id}`, kindIcon(l.kind), l.name, l.kind === 'tvshows' ? l.series : l.movies))
        : h('div', { class: 'empty' }, 'Nog geen bibliotheken'),
      h('button', { class: 'navlink', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen')),
    h('div', { class: 'sidefoot' },
      h('div', { class: 'who' }, h('b', {}, state.user?.Name || ''), h('span', {}, state.user?.Policy?.IsAdministrator ? 'Beheerder' : 'Gebruiker')),
      h('button', { class: 'btn icon', title: theme === 'dark' ? 'Lichte modus' : 'Donkere modus', onclick: () => { localStorage.setItem('iplay_theme', theme === 'dark' ? 'light' : 'dark'); applyTheme(); render(); } }, icon(theme === 'dark' ? 'sun' : 'moon')),
      h('button', { class: 'btn icon', title: 'Uitloggen', onclick: logout }, icon('logout'))));
}

// ---------- Pagina: Start ----------

function homeCard(r) {
  const label = r.type === 'Episode' ? `${r.seriesName || ''} ${r.season}x${String(r.episode ?? '').padStart(2, '0')}`.trim() : [r.year, r.type === 'Series' ? 'Serie' : ''].filter(Boolean).join(' · ');
  return h('div', { class: 'poster', title: r.name, onclick: () => (r.type === 'Episode' ? itemPanel(r.id) : showTitle(r.id)) },
    h('div', { class: `img${r.type === 'Episode' ? ' wide' : ''}` },
      h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(r.id, 'Primary', 400) }),
      r.progress != null ? h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })) : null),
    h('div', { class: 't' }, r.name),
    h('div', { class: 's' }, label));
}

async function pageHome() {
  const d = await api('/iplay/api/home');
  const wrap = h('div', {}, pageHead('Start', 'Al je bibliotheken en wat je laatst deed', h('button', { class: 'btn', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen')));
  const content = h('div', { class: 'content' });
  if (d.libraries.length) {
    content.append(h('div', { class: 'libcards' }, d.libraries.map((l) =>
      h('a', { class: 'libcard', href: `#/lib/${l.id}` },
        h('div', { class: 'mosaic' }, [0, 1, 2, 3].map((i) => l.posters[i]
          ? h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(l.posters[i], 'Primary', 200) })
          : h('span', {}))),
        h('div', { class: 'cap' },
          h('div', { class: 'ic' }, icon(kindIcon(l.kind))),
          h('div', {}, h('b', {}, l.name), h('span', {}, l.kind === 'tvshows' ? `${l.series} series, ${l.episodes} afleveringen` : `${l.movies} films`)))))));
  } else {
    content.append(h('div', { class: 'card' }, emptyState('Nog geen bibliotheken. Voeg er een toe om te beginnen.')));
  }
  const row = (title, items) => (items.length ? h('section', { class: 'homerow' }, h('h2', {}, title), h('div', { class: 'dv-strip' }, items.map(homeCard))) : null);
  content.append(...[row('Verder kijken', d.resume), row('Volgende aflevering', d.nextUp), row('Recent toegevoegd', d.recent)].filter(Boolean));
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
          { label: 'Informatie', render: (l) => META_LABEL[l.meta] || 'Lokaal en online' },
          { label: 'Mappen', cls: 'wrap', render: (l) => l.paths.map((p) => h('div', {}, p)) },
          { label: 'Titels', num: true, render: (l) => (l.kind === 'tvshows' ? `${l.series} series, ${l.episodes} afl.` : l.movies) },
          { label: 'Grootte', num: true, render: (l) => fmtBytes(l.size) },
          { label: '', cls: 'actions', render: (l) => [
            h('button', { class: 'btn small', onclick: () => libraryDialog(l) }, icon('edit'), 'Wijzig'),
            h('button', { class: 'btn small danger', onclick: () => deleteLibrary(l) }, icon('trash'), 'Verwijder'),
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
  const lib = { name: existing?.name || '', kind: existing?.kind || 'movies', meta: existing?.meta || 'both', paths: [...(existing?.paths || [])] };
  const err = h('div', { class: 'error', hidden: true });
  const nameInput = h('input', { type: 'text', value: lib.name, placeholder: 'Bijvoorbeeld Films', maxlength: 60 });
  const folders = h('div');
  const kindSeg = h('div', { class: 'seg' });
  const metaSeg = h('div', { class: 'seg' });
  const metaHint = h('div', { class: 'hint' });
  const META_HINT = {
    both: 'Eerst wat er in de map staat (NFO-bestanden en afbeeldingen). Ontbreekt er iets, dan vult TMDB het aan.',
    local: 'Alleen NFO-bestanden en afbeeldingen uit je mappen. Er wordt niets online opgezocht.',
    online: 'Alleen TMDB. NFO-bestanden in je mappen worden genegeerd. Afbeeldingen in je mappen gaan wel voor.',
  };

  const draw = () => {
    kindSeg.replaceChildren(
      ...[['movies', 'Films'], ['tvshows', 'Series']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.kind === k ? 'on' : '', onclick: () => { lib.kind = k; draw(); } }, label)));
    metaSeg.replaceChildren(
      ...[['both', 'Lokaal en online'], ['local', 'Alleen lokaal'], ['online', 'Alleen online']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.meta === k ? 'on' : '', onclick: () => { lib.meta = k; draw(); } }, label)));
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
      h('div', { class: 'field' }, h('label', {}, 'Informatie en posters'), metaSeg, metaHint),
      h('div', { class: 'field' }, h('label', {}, 'Mappen'), folders,
        h('div', { class: 'hint' }, 'Je kunt meerdere mappen van verschillende schijven combineren in één bibliotheek.'))),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
      h('button', { class: 'btn primary', onclick: async () => {
        err.hidden = true;
        try {
          const body = { name: nameInput.value, kind: lib.kind, meta: lib.meta, paths: lib.paths };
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
  const st = (listState[key] ||= { type: lib.kind === 'tvshows' ? 'Series' : 'Movie', q: '', sort: 'name', order: 'asc', offset: 0 });
  if (seriesId) st.type = 'Episode';
  const limit = 50;

  const params = new URLSearchParams({ library: libId, type: st.type, q: st.q, sort: st.sort, order: st.order, limit, offset: st.offset });
  let seriesFilter = null;
  if (seriesId) {
    seriesFilter = await api(`/iplay/api/item/${seriesId}`);
    params.set('seriesid', seriesId);
    if (st.sort === 'name') params.set('sort', 'episode');
  }
  const data = await api(`/iplay/api/items?${params}`);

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
    [h('button', { class: 'btn', onclick: () => libraryDialog(lib) }, icon('edit'), 'Bibliotheek wijzigen')]));
  const content = h('div', { class: 'content' });
  if (seriesId) content.append(h('div', { class: 'crumbs' }, h('a', { href: `#/lib/${libId}` }, lib.name), icon('chev'), seriesFilter.name));
  const bar = h('div', { class: 'toolbar' }, h('div', { class: 'grow' }, search));
  if (lib.kind === 'tvshows' && !seriesId) {
    bar.append(h('div', { class: 'seg' }, [['Series', 'Series'], ['Episode', 'Afleveringen']].map(([t, label]) =>
      h('button', { class: st.type === t ? 'on' : '', onclick: () => { st.type = t; st.offset = 0; st.sort = 'name'; reload(); } }, label))));
  }
  if (st.type !== 'Episode') {
    bar.append(h('div', { class: 'seg' }, [['posters', 'Posters'], ['table', 'Tabel']].map(([v, label]) =>
      h('button', { class: (posterView ? 'posters' : 'table') === v ? 'on' : '', onclick: () => { localStorage.setItem('iplay_view', v); reload(); } }, label))));
  }
  content.append(bar);
  const card = h('div', { class: 'card' });
  if (data.items.length) {
    card.append(posterView ? posterGrid(data.items, libId) : dataTable(cols, data.items, {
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
    card.append(emptyState(state.status.scan.running ? 'Er wordt nog gescand. Titels verschijnen zodra ze zijn ingelezen.' : st.q ? 'Niets gevonden' : 'Nog geen titels in deze bibliotheek'));
  }
  content.append(card);
  wrap.append(content);
  return wrap;
}

function posterGrid(items, libId) {
  return h('div', { class: 'posters' }, items.map((r) =>
    h('div', { class: 'poster', onclick: () => showTitle(r.id) },
      h('div', { class: 'img' },
        h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: `/Items/${r.id}/Images/Primary?maxWidth=400&api_key=${encodeURIComponent(state.token)}` }),
        r.range && r.range !== 'SDR' ? h('span', { class: 'pill accent badge' }, r.range) : null),
      h('div', { class: 't', title: r.name }, r.name),
      h('div', { class: 's' }, [r.year, r.type === 'Series' ? `${r.children} seizoenen` : fmtRes(r.height)].filter(Boolean).join(' · ')))));
}

let imgBust = 0;
const imgUrl = (id, kind, w) => `/Items/${id}/Images/${kind}?maxWidth=${w || 500}&api_key=${encodeURIComponent(state.token)}${imgBust ? '&v=' + imgBust : ''}`;

// Afbeelding kiezen, verkleinen tot maximaal 800 px breed en als JPEG bewaren
function pickImage() {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    inp.addEventListener('change', () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      const url = URL.createObjectURL(f);
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 800 / im.width);
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.width * k);
        cv.height = Math.round(im.height * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg', 0.9));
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

// Titelpagina: achtergrond, logo, kwaliteit, gegevens, regie en acteurs, en verwante titels uit je eigen bibliotheek
function showTitle(id) {
  location.hash = `#/title/${id}`;
}

async function pageTitle(id) {
  const r = await api(`/iplay/api/item/${id}`);
  const x = r.extra || {};
  const panel = h('div', { class: 'dv' });
  const isSeries = r.type === 'Series';
  const meta = [];
  if (r.year) meta.push(h('span', { class: 'jr' }, r.year));
  const vs = (r.streams || []).find((st) => st.Type === 'Video');
  if (vs) {
    const hgt = Math.max(vs.Height || 0, Math.round((vs.Width || 0) * 9 / 16));
    const q = hgt >= 2000 ? '4K' : hgt >= 1000 ? '1080p' : hgt >= 700 ? '720p' : hgt ? 'SD' : '';
    if (q) meta.push(h('span', { class: 'qb', title: `${vs.Width}x${vs.Height}` }, q));
    const vr = String(vs.VideoRangeType || '');
    const hdr = /DOVI/i.test(vr) ? ['Dolby Vision', /HDR10Plus/i.test(vr) ? 'HDR10+' : /HDR10/i.test(vr) ? 'HDR10' : null] : /HDR10Plus/i.test(vr) ? ['HDR10+'] : /HDR10/i.test(vr) ? ['HDR10'] : /HLG/i.test(vr) ? ['HLG'] : [];
    hdr.filter(Boolean).forEach((t) => meta.push(h('span', { class: 'qb hdr' }, t)));
    const ad = (r.streams || []).find((st) => st.Type === 'Audio');
    if (ad && /atmos/i.test(`${ad.Title || ''} ${ad.Profile || ''} ${ad.DisplayTitle || ''}`)) meta.push(h('span', { class: 'qb' }, 'Atmos'));
  }
  if (x.cert) meta.push(h('span', { class: 'kw', title: CERT[x.cert] ? `Kijkwijzer: ${CERT[x.cert]}` : '' }, x.cert));
  if (x.langs?.length) meta.push(h('span', {}, h('b', {}, x.langs.length > 1 ? 'Talen: ' : 'Taal: '), x.langs.slice(0, 4).map(langName).join(', ')));
  if (r.rating) meta.push(h('span', {}, `★ ${r.rating.toFixed(1).replace('.', ',')}`));
  const mins = r.seconds ? Math.round(r.seconds / 60) : x.runtime;
  if (mins) meta.push(h('span', {}, h('b', {}, isSeries ? 'Duur per aflevering: ' : 'Duur: '), mins >= 60 ? `${Math.floor(mins / 60)} u ${mins % 60} min` : `${mins} min`));
  if (isSeries && r.seasons) meta.push(h('span', {}, `${r.seasons} ${r.seasons === 1 ? 'seizoen' : 'seizoenen'}${r.episodes ? `, ${r.episodes} afleveringen` : ''}`));
  if (r.genres?.length) meta.push(h('span', {}, r.genres.join(', ')));

  const title = h('h1', {}, r.name);
  const logo = x.logo ? h('img', { class: 'dv-logo', alt: r.name, src: tmdbUrl(x.logo, 'w500') }) : null;
  if (logo) logo.addEventListener('error', () => logo.replaceWith(h('h1', {}, r.name)));

  const overview = h('p', { class: 'dv-overview' }, r.overview || 'Er is nog geen uitleg beschikbaar.');
  const moreBtn = h('button', { class: 'dv-more', type: 'button', hidden: true, onclick: () => {
    const open = overview.classList.toggle('open');
    moreBtn.textContent = open ? 'Minder' : 'Meer…';
  } }, 'Meer…');

  const actions = h('div', { class: 'dv-actions' },
    isSeries ? h('a', { class: 'btn primary', href: `#/lib/${r.libraryId}/series/${r.id}` }, 'Bekijk afleveringen') : null,
    x.trailer ? h('a', { class: 'btn', target: '_blank', rel: 'noopener noreferrer', href: `https://www.youtube.com/watch?v=${encodeURIComponent(x.trailer)}` }, '▶ Trailer') : null,
    h('button', { class: 'btn', type: 'button', onclick: async () => {
      const data = await pickImage();
      if (!data) return toast('Geen afbeelding gekozen');
      try { await api(`/iplay/api/item/${r.id}/poster`, { method: 'PUT', body: { data } }); imgBust = Date.now(); toast('Poster gewijzigd'); render(); } catch (e) { toast(e.message); }
    } }, 'Poster wijzigen'),
    r.customPoster ? h('button', { class: 'btn', type: 'button', onclick: async () => { await api(`/iplay/api/item/${r.id}/poster`, { method: 'DELETE' }); imgBust = Date.now(); toast('Standaard poster hersteld'); render(); } }, 'Standaard poster') : null,
    h('button', { class: 'btn', type: 'button', onclick: () => { const d = panel.querySelector('.dv-file'); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Bestand en sporen'));

  const people = x.cast?.length
    ? h('section', { class: 'dv-sec' }, h('h2', {}, 'Acteurs'),
        h('div', { class: 'dv-strip' }, x.cast.map((a) => {
          const photo = a.photo ? h('img', { loading: 'lazy', alt: '', src: tmdbUrl(a.photo, 'w185') }) : null;
          const face = h('div', { class: 'face' }, photo, h('span', {}, a.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')));
          if (photo) photo.addEventListener('error', () => photo.remove());
          return h('div', { class: 'dv-person' }, face, h('b', {}, a.name), a.role ? h('em', {}, a.role) : null);
        })))
    : null;

  const rel = r.related?.length
    ? h('section', { class: 'dv-sec' }, h('h2', {}, 'Gerelateerd'),
        h('div', { class: 'dv-strip' }, r.related.map((o) =>
          h('div', { class: 'poster', title: o.name, onclick: () => showTitle(o.id) },
            h('div', { class: 'img' }, h('img', { loading: 'lazy', alt: '', onerror: (e) => e.target.remove(), src: imgUrl(o.id, 'Primary', 300) })),
            h('div', { class: 't' }, o.name),
            h('div', { class: 's' }, o.year || '')))))
    : null;

  panel.replaceChildren(
    h('button', { class: 'btn dv-close', onclick: () => history.back() }, '← Terug'),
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
          x.cast?.length ? h('div', { class: 'dv-fact' }, h('span', {}, 'Met: '), x.cast.slice(0, 8).map((a) => a.name).join(', '), x.cast.length > 8 ? ',…' : '') : null,
          actions))),
    ...[people, rel].filter(Boolean),
    h('section', { class: 'dv-sec' }, h('details', { class: 'dv-file' }, h('summary', {}, 'Bestand en sporen'), fileInfo(r))));
  const wrap = h('div', { class: 'dvpage' }, panel);
  requestAnimationFrame(() => { if (overview.scrollHeight > overview.clientHeight + 2) moreBtn.hidden = false; });
  return wrap;
}


async function itemPanel(id) {
  const r = await api(`/iplay/api/item/${id}`);
  const close = () => wrapEl.remove();
  const wrapEl = h('div', { class: 'panel-wrap', onmousedown: (e) => e.target === wrapEl && close() },
    h('div', { class: 'panel' },
      h('header', {}, h('h3', {}, r.name), h('button', { class: 'btn icon small', onclick: close }, icon('x'))),
      h('div', { class: 'body' },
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
      { label: 'Laatst actief', render: (u) => fmtDate(u.lastSeen) },
      { label: '', cls: 'actions', render: (u) => [
        h('button', { class: 'btn small', onclick: () => userDialog(u) }, icon('edit'), 'Wijzig'),
        u.you ? null : h('button', { class: 'btn small danger', onclick: () => deleteUser(u) }, icon('trash'), 'Verwijder'),
      ] },
    ], users))));
  return wrap;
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
  const wrap = h('div', {}, pageHead('Taken', 'Achtergrondwerk van de server: scannen, informatie ophalen en intro\'s zoeken'));
  const content = h('div', { class: 'content' });
  wrap.append(content);
  const draw = async () => {
    let d;
    try { d = await api('/iplay/api/tasks'); } catch { return; }
    if (!content.isConnected && content.dataset.drawn) { clearInterval(tasksTimer); return; }
    content.dataset.drawn = '1';
    const auto = h('input', { type: 'checkbox', checked: d.introAuto, onchange: async (e) => { await api('/iplay/api/settings', { method: 'PUT', body: { introAuto: e.target.checked } }); toast(e.target.checked ? 'Intro\'s worden na elke scan gezocht' : 'Automatisch zoeken staat uit'); } });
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
        h('label', { class: 'check' }, auto, h('span', {}, h('b', {}, 'Intro\'s automatisch zoeken na elke scan'), h('small', {}, 'Alleen nieuwe afleveringen worden bekeken. Per seizoen zijn minimaal twee afleveringen nodig, tenzij het bestand een hoofdstuk Intro heeft.')))));
  };
  await draw();
  clearInterval(tasksTimer);
  tasksTimer = setInterval(draw, 3000);
  return wrap;
}

// ---------- Pagina: Instellingen ----------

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
        h('div', { class: 'field' }, h('label', {}, 'Voorkeur voor titels'), titleSeg, h('div', { class: 'hint' }, 'Geldt voor films en series. Lukt het niet in die taal, dan nemen we de titel zoals die in de map staat. Afleveringen houden hun bestandsnaam.')),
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
    else if (parts[0] === 'tasks') page = await pageTasks();
    else if (parts[0] === 'settings') page = await pageSettings();
    else if (parts[0] === 'log') page = await pageLog();
    else page = h('div', { class: 'content' }, emptyState('Pagina niet gevonden'));
    if (my !== renderToken) return;
    const prevOpen = document.querySelector('.app')?.classList.contains('open');
    const oldScroll = keepScroll ? document.querySelector('.content')?.scrollTop : 0;
    const app = h('div', { class: `app${prevOpen ? ' open' : ''}` }, sidebar(route), h('main', { class: 'main' }, page.children.length && page.firstChild.classList?.contains('topbar') ? [...page.childNodes] : page));
    root.replaceChildren(app);
    const c = document.querySelector('.content');
    if (c && oldScroll) c.scrollTop = oldScroll;
    // Tijdens een scan houden we het scherm bij
    if ((state.status.scan.running || state.status.meta?.running) && (route === '/' || route === '/settings' || parts[0] === 'lib' || parts[0] === 'libraries')) {
      state.timer = setTimeout(() => render(true), 2500);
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
