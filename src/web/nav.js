// Zijbalk (computer) en onderbalk (telefoon en tablet)
import { h, icon, state } from './core.js';
import { libraryDialog } from './libraries.js';
import { accountMenu, searchDialog } from './library.js';

// ---------- Kolom links ----------

export const META_LABEL = { tmdb: 'TMDB', off: 'Uit' };
export const kindIcon = (k) => (k === 'tvshows' ? 'tv' : 'film');

export function sidebar(route) {
  const libs = state.status?.libraries || [];
  const link = (href, ic, label, count) =>
    h('a', { href, class: route.startsWith(href.slice(1)) && (href !== '#/' || route === '/') ? 'active' : '', onclick: () => document.querySelector('.app')?.classList.remove('open') },
      icon(ic), label, count != null ? h('span', { class: 'count' }, count) : null);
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
export function tabbar(route) {
  const tab = (ic, label, on, active) => h('button', { type: 'button', class: `tab${active ? ' active' : ''}`, onclick: on }, icon(ic), h('span', {}, label));
  const app = () => document.querySelector('.app');
  return h('nav', { class: 'tabbar' },
    tab('film', 'Start', () => { app()?.classList.remove('open'); location.hash = '#/'; }, route === '/'),
    tab('search', 'Zoeken', searchDialog, false),
    tab('dash', 'Beheer', () => { app()?.classList.remove('open'); location.hash = '#/overview'; }, route.startsWith('/overview') || ['/libraries', '/users', '/cleanup', '/tasks', '/settings', '/log'].some((r) => route.startsWith(r))),
    tab('menu', 'Menu', () => app()?.classList.toggle('open'), false));
}
