// Zijbalk (computer) en onderbalk (telefoon en tablet)
import { api, h, icon, logout, state } from './core.js';
import { libraryDialog } from './libraries.js';
import { connectDialog, searchDialog } from './library.js';

// ---------- Kolom links ----------

export const META_LABEL = { tmdb: 'TMDB', off: 'Uit' };
export const kindIcon = (k) => (k === 'tvshows' ? 'tv' : 'film');

// Bolletje met het aantal lopende afspeelsessies (zijbalk en onderbalk), elke 10 seconden bijgewerkt zolang de pagina zichtbaar is
let playing = 0;
let watching = false;
const showPlaying = () => {
  for (const el of document.querySelectorAll('.actcount')) {
    el.textContent = playing;
    el.hidden = !playing;
  }
};
const badge = (cls) => h('span', { class: `actcount ${cls}`, hidden: !playing }, playing);
function watchPlaying() {
  if (watching) return;
  watching = true;
  const poll = async () => {
    if (document.hidden || !state.token) return;
    try {
      playing = (await api('/cue/api/activity')).length;
      showPlaying();
    } catch { /* geen beheerder of even geen verbinding: bolletje blijft zoals het was */ }
  };
  poll();
  setInterval(poll, 10000);
}

export function sidebar(route) {
  watchPlaying();
  const libs = state.status?.libraries || [];
  const link = (href, ic, label, count) =>
    h('a', { href, class: route.startsWith(href.slice(1)) && (href !== '#/' || route === '/') ? 'active' : '', onclick: () => document.querySelector('.app')?.classList.remove('open') },
      icon(ic), label, count != null ? h('span', { class: 'count' }, count) : null, href === '#/activity' ? badge('pill-count') : null);
  return h('aside', { class: 'sidebar' },
    h('div', { class: 'brand' }, h('div', {}, h('img', { class: 'wordmark', src: '/ui/wordmark.svg', alt: 'CUE' }), h('div', { class: 'ver' }, state.status ? `Versie ${state.status.appVersion}` : ''))),
    h('button', { class: 'searchbtn', type: 'button', onclick: searchDialog }, icon('search'), h('span', { class: 'lbl' }, 'Zoeken'), h('kbd', {}, 'Ctrl K')),
    h('nav', { class: 'nav' },
      link('#/', 'film', 'Start'),
      h('h4', {}, 'Beheer'),
      link('#/overview', 'dash', 'Overzicht'),
      link('#/activity', 'activity', 'Activiteit'),
      link('#/libraries', 'folder', 'Bibliotheken'),
      link('#/cleanup', 'trash', 'Opruimen'),
      link('#/tasks', 'refresh', 'Taken'),
      link('#/settings', 'settings', 'Instellingen'),
      link('#/log', 'log', 'Logboek'),
      h('h4', {}, 'Bibliotheken'),
      libs.length
        ? libs.map((l) => link(`#/lib/${l.id}`, kindIcon(l.kind), l.name, l.kind === 'tvshows' ? l.series : l.movies))
        : h('div', { class: 'empty' }, 'Nog geen bibliotheken'),
      h('button', { class: 'navlink', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen')),
    // Account staat vast onderaan, buiten het scrollende deel, zodat Uitloggen ook op een laag scherm in beeld blijft
    h('div', { class: 'account' },
      h('button', { class: 'navlink', onclick: connectDialog }, icon('plus'), 'Apparaat koppelen'),
      h('button', { class: 'navlink', onclick: logout }, icon('logout'), `Uitloggen${state.user?.Name ? ` (${state.user.Name})` : ''}`)));
}

// Onderbalk op telefoon en tablet, zoals in een app
export function tabbar(route) {
  const tab = (ic, label, on, active) => h('button', { type: 'button', class: `tab${active ? ' active' : ''}`, onclick: on }, icon(ic), h('span', {}, label), label === 'Beheer' ? badge('tab-count') : null);
  const app = () => document.querySelector('.app');
  return h('nav', { class: 'tabbar' },
    tab('film', 'Start', () => { app()?.classList.remove('open'); location.hash = '#/'; }, route === '/'),
    tab('search', 'Zoeken', searchDialog, false),
    tab('dash', 'Beheer', () => { app()?.classList.remove('open'); location.hash = '#/overview'; }, route.startsWith('/overview') || ['/activity', '/libraries', '/cleanup', '/tasks', '/settings', '/log'].some((r) => route.startsWith(r))),
    tab('menu', 'Menu', () => app()?.classList.toggle('open'), false));
}
