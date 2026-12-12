// Gedeelde hulpjes: elementen maken, iconen, opmaak, thema, API, meldingen, dialogen en tabellen
import { render } from './router.js';

// ---------- Hulpjes ----------

export const ICONS = {
  dash: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  film: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 8h18M3 16h18M7 4v16M17 4v16',
  tv: 'M4 7h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM8 3l4 4 4-4',
  users: 'M16 19v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 19v-1a4 4 0 0 0-3-3.9M16 4.2a3.5 3.5 0 0 1 0 6.6',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6',
  log: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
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

export function h(tag, attrs, ...kids) {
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

export function icon(name) {
  const s = document.createElement('span');
  s.className = 'ico';
  // Vaste, eigen iconen: geen gebruikersinvoer
  s.innerHTML = `<svg viewBox="0 0 24 24"><path d="${ICONS[name]}"${name === 'play' || name === 'pause' ? ' style="fill:currentColor;stroke:none"' : ''}/></svg>`;
  return s;
}

export const fmtBytes = (n) => {
  if (!n) return '0 GB';
  const gb = n / 1e9;
  return gb >= 1000 ? (gb / 1000).toFixed(2) + ' TB' : gb >= 10 ? gb.toFixed(0) + ' GB' : gb.toFixed(1) + ' GB';
};
export const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const fmtDur = (s) => {
  if (!s) return '';
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return hh ? `${hh}:${String(mm).padStart(2, '0')} u` : `${mm} min`;
};
export const fmtLong = (s) => {
  const d = Math.floor(s / 86400);
  const hh = Math.floor((s % 86400) / 3600);
  return d ? `${d} d ${hh} u` : `${hh} u`;
};
export const fmtUptime = (s) => {
  const d = Math.floor(s / 86400);
  const hh = Math.floor((s % 86400) / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${hh} u` : hh ? `${hh} u ${mm} min` : `${mm} min`;
};
export const fmtDate = (ms) =>
  ms ? new Date(ms).toLocaleString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
export const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const fmtRes = (h2) => (!h2 ? '' : h2 >= 2000 ? '4K' : h2 >= 1000 ? '1080p' : h2 >= 700 ? '720p' : `${h2}p`);

// ---------- Thema ----------

export function applyTheme() {
  const saved = localStorage.getItem('cue_theme');
  const theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  return theme;
}
applyTheme();

// Keuze tussen Auto (volgt het apparaat), licht en donker. Auto is geen opgeslagen keuze.
export function themeSwitch() {
  const mode = () => localStorage.getItem('cue_theme') || 'auto';
  const box = h('div', { class: 'thema', role: 'group', 'aria-label': 'Dag- en nachtmodus' });
  const show = () => box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === mode()));
  for (const [t, label, title] of [['auto', 'Auto', 'Volgt het apparaat'], ['light', '\u2600\ufe0e', 'Licht'], ['dark', '\u263e', 'Donker']]) {
    const b = h('button', { type: 'button', title, onclick: () => { if (t === 'auto') localStorage.removeItem('cue_theme'); else localStorage.setItem('cue_theme', t); applyTheme(); show(); } }, label);
    b.dataset.t = t;
    box.append(b);
  }
  show();
  return box;
}

// ---------- API ----------

export const state = { imgBust: 0, token: localStorage.getItem('cue_token') || '', user: null, status: null, timer: null };

export class ApiError extends Error {}

export async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Emby-Authorization': `MediaBrowser Client="CUE Web", Device="Browser", DeviceId="cue-web", Version="0.2"${state.token ? `, Token="${state.token}"` : ''}`,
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
export function toast(msg, ms = 3000) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = h('div', { class: 'toast', title: 'Klik om te sluiten', onclick: () => t.remove() }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
  return t;
}

export function logout() {
  // Het token ook op de server intrekken; lukt dat niet (bijvoorbeeld al verlopen), dan is uitloggen in de browser genoeg
  if (state.token) api('/Sessions/Logout', { method: 'POST' }).catch(() => {});
  state.token = '';
  state.user = null;
  localStorage.removeItem('cue_token');
  render();
}

// ---------- Dialogen ----------

export function modal({ title, body, footer, wide, onclose }) {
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

export function confirmBox(title, text, okLabel) {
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

export function pageHead(title, sub, actions, quiet, logoOnly) {
  return h('div', { class: `topbar${quiet ? ' quiet' : ''}${logoOnly ? ' logo-only' : ''}` },
    h('button', { class: 'btn icon menu-btn', onclick: () => document.querySelector('.app').classList.toggle('open'), 'aria-label': 'Menu' }, icon('menu')),
    h('a', { class: 'm-logo', href: '#/', 'aria-label': 'CUE' }, h('img', { src: '/ui/wordmark.svg', alt: 'CUE' })),
    h('div', { class: 'titles' }, h('h1', {}, title), sub ? h('div', { class: 'sub' }, sub) : null),
    h('div', { class: 'actions' }, actions));
}

export function dataTable(cols, rows, opts = {}) {
  const sort = opts.sort || {};
  const head = h('tr', {}, cols.map((c) => {
    const active = sort.key && sort.key === c.sort;
    return h('th', {
      class: [c.num ? 'num' : '', c.sort ? 'sort' : ''].join(' ').trim(),
      onclick: c.sort && opts.onSort ? () => opts.onSort(c.sort) : null,
    }, c.label, active ? (sort.order === 'desc' ? ' ↓' : ' ↑') : '');
  }));
  const body = rows.map((r) =>
    h('tr', { class: opts.onRow ? 'click' : '', 'data-id': opts.rowId ? opts.rowId(r) : null, onclick: opts.onRow ? (ev) => opts.onRow(r, ev) : null },
      cols.map((c) => h('td', { class: [c.num ? 'num' : '', c.cls || ''].join(' ').trim() }, c.render ? c.render(r) : r[c.key] ?? ''))));
  return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, head), h('tbody', {}, body)));
}

export const emptyState = (text) => h('div', { class: 'empty-state' }, text);

export const imgUrl = (id, kind, w) => `/Items/${id}/Images/${kind}?maxWidth=${w || 500}&api_key=${encodeURIComponent(state.token)}${state.imgBust ? '&v=' + state.imgBust : ''}`;

// Afbeelding kiezen en verkleinen (logo's blijven PNG, zodat de transparantie behouden blijft)
export function pickImage({ width, png }) {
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
export const tmdbUrl = (p, size) => `/cue/api/tmdb-img?s=${size}&p=${encodeURIComponent(p)}&api_key=${encodeURIComponent(state.token)}`;
export const langName = (c) => {
  try {
    const n = new Intl.DisplayNames(['nl'], { type: 'language' }).of(c);
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : c;
  } catch {
    return c;
  }
};
export const CERT = { AL: 'Alle leeftijden', 6: '6 jaar en ouder', 9: '9 jaar en ouder', 12: '12 jaar en ouder', 14: '14 jaar en ouder', 16: '16 jaar en ouder', 18: '18 jaar en ouder' };

// Rij die zijdelings scrolt, met pijltjes die verschijnen als je er met de muis boven staat
export function rail(strip) {
  const prev = h('button', { type: 'button', class: 'rail-btn prev', 'aria-label': 'Vorige', onclick: () => strip.scrollBy({ left: -strip.clientWidth * 0.85, behavior: 'smooth' }) }, icon('chev'));
  const next = h('button', { type: 'button', class: 'rail-btn next', 'aria-label': 'Volgende', onclick: () => strip.scrollBy({ left: strip.clientWidth * 0.85, behavior: 'smooth' }) }, icon('chev'));
  const update = () => {
    prev.hidden = strip.scrollLeft < 4;
    next.hidden = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 4;
  };
  strip.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(strip);
  return h('div', { class: 'rail' }, prev, strip, next);
}
