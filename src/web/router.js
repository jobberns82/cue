// Kiest en tekent de pagina bij elke wijziging van het adres
import { ApiError, api, emptyState, h, state } from './core.js';
import { pageHome } from './home.js';
import { pageLibraries } from './libraries.js';
import { pageCollection, pageLibrary } from './library.js';
import { loginScreen } from './login.js';
import { sidebar, tabbar } from './nav.js';
import { pageOverview } from './overview.js';
import { pageCleanup, pageLog, pageSettings } from './settings.js';
import { pageTasks, stopTasksTimer } from './tasks.js';
import { pageActivity, stopActivityTimer } from './activity.js';
import { pagePerson, pageTitle } from './title.js';
import { wizard } from './wizard.js';

// ---------- Start en routing ----------

export async function refreshStatus() {
  state.status = await api('/cue/api/status');
}

export let renderToken = 0;

export async function render(keepScroll) {
  const root = document.getElementById('root');
  if (!state.token) {
    // Een nieuwe server heeft nog geen gebruiker: dan begint de wizard in plaats van het inlogscherm
    const setup = await api('/cue/api/setup').catch(() => ({ needed: false }));
    root.replaceChildren(setup.needed ? wizard(false) : loginScreen());
    return;
  }
  const my = ++renderToken;
  clearTimeout(state.timer);
  try {
    if (!state.user) state.user = await api('/Users/Me');
    await refreshStatus();
    if (!state.status.setupDone) {
      root.replaceChildren(wizard(true));
      return;
    }
    const route = location.hash.replace(/^#/, '') || '/';
    const parts = route.split('/').filter(Boolean);
    let page;
    if (parts[0] !== 'tasks') stopTasksTimer();
    if (parts[0] !== 'activity') stopActivityTimer();
    if (route === '/') page = await pageHome();
    else if (parts[0] === 'overview') page = await pageOverview();
    else if (parts[0] === 'activity') page = await pageActivity();
    else if (parts[0] === 'libraries') page = await pageLibraries();
    else if (parts[0] === 'lib') page = await pageLibrary(parts[1], parts[2] === 'series' ? parts[3] : null);
    else if (parts[0] === 'title') page = await pageTitle(parts[1]);
    else if (parts[0] === 'collection') page = await pageCollection(parts[1]);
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
          const st = await api('/cue/api/status');
          if (st.scan.running || st.meta?.running) { state.timer = setTimeout(wait, 3000); return; }
        } catch { return; }
        render(true);
      };
      state.timer = setTimeout(wait, 3000);
    }
  } catch (e) {
    if (e instanceof ApiError && !state.token) return;
    root.replaceChildren(h('div', { class: 'content' }, emptyState(`Fout: ${e.message}`)));
  }
}
