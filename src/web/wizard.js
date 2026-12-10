// Eerste gebruik: beheerder, bibliotheken en informatie instellen
import { api, h, state, toast } from './core.js';
import { libraryDialog } from './libraries.js';
import { signIn } from './login.js';
import { refreshStatus, render } from './router.js';

const STEPS = ['Beheerder', 'Bibliotheken', 'Informatie', 'Klaar'];
let step = 1;

function frame(body) {
  return h('div', { class: 'login' },
    h('div', { class: 'box wide' }, h('div', { class: 'in' },
      h('div', { class: 'brand' }, h('div', {}, h('img', { class: 'wordmark', src: '/ui/wordmark.svg', alt: 'CUE' }),
        h('div', { class: 'ver' }, `Stap ${step} van ${STEPS.length}: ${STEPS[step - 1]}`))),
      body)));
}

const go = (n) => { step = n; render(); };
const nav = (...btns) => h('div', { class: 'wiz-nav' }, ...btns);

// Stap 1: de eerste beheerder. Dit kan alleen zolang er nog geen gebruiker is.
function stepAccount() {
  const err = h('div', { class: 'error', hidden: true });
  const user = h('input', { type: 'text', autocomplete: 'username', maxlength: 40, autofocus: true });
  const pw = h('input', { type: 'password', autocomplete: 'new-password' });
  const again = h('input', { type: 'password', autocomplete: 'new-password' });
  const submit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    try {
      if (pw.value !== again.value) throw new Error('De twee wachtwoorden zijn niet gelijk');
      await api('/cue/api/setup', { method: 'POST', body: { name: user.value, password: pw.value } });
      await signIn(user.value, pw.value);
      go(2);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
  return h('form', { onsubmit: submit },
    h('p', { class: 'wiz-text' }, 'Maak de beheerder aan. Met deze gebruikersnaam en dit wachtwoord log je ook in via Infuse en Swiftfin.'),
    err,
    h('div', { class: 'field' }, h('label', {}, 'Gebruikersnaam'), user),
    h('div', { class: 'field' }, h('label', {}, 'Wachtwoord'), pw, h('div', { class: 'hint' }, 'Minimaal 8 tekens.')),
    h('div', { class: 'field' }, h('label', {}, 'Wachtwoord herhalen'), again),
    nav(h('button', { class: 'btn primary', type: 'submit' }, 'Volgende')));
}

// Stap 2: bibliotheken
function stepLibraries() {
  const libs = state.status.libraries;
  return h('div', {},
    h('p', { class: 'wiz-text' }, 'Kies de mappen met je films en series. Een bibliotheek kan uit meerdere mappen bestaan. Je kunt dit later altijd aanpassen.'),
    h('div', { class: 'wiz-libs' }, libs.length
      ? libs.map((l) => h('div', { class: 'row' }, h('b', {}, l.name), h('span', { class: 'pill' }, l.kind === 'tvshows' ? 'Series' : 'Films'),
          h('span', { class: 'p' }, l.paths.join(', '))))
      : h('div', { class: 'none' }, 'Nog geen bibliotheken')),
    h('button', { class: 'btn auto', type: 'button', onclick: () => libraryDialog() }, 'Bibliotheek toevoegen'),
    nav(h('button', { class: 'btn primary', onclick: () => go(3) }, libs.length ? 'Volgende' : 'Overslaan')));
}

// Stap 3: servernaam en TMDB
function stepInfo() {
  const name = h('input', { type: 'text', value: state.status.serverName, maxlength: 40 });
  const key = h('input', { type: 'password', placeholder: state.status.meta.hasKey ? 'Sleutel is ingesteld' : 'Plak hier je TMDB-sleutel (mag leeg)', autocomplete: 'off' });
  const next = async () => {
    try {
      await api('/cue/api/settings', { method: 'PUT', body: { serverName: name.value, ...(key.value ? { tmdbKey: key.value } : {}) } });
      go(4);
    } catch (e) {
      toast(e.message);
    }
  };
  return h('div', {},
    h('div', { class: 'field' }, h('label', {}, 'Servernaam'), name, h('div', { class: 'hint' }, 'Zo zien je apps de server.')),
    h('div', { class: 'field' }, h('label', {}, 'TMDB-sleutel'), key,
      h('div', { class: 'hint' }, 'Met een gratis TMDB-account haalt CUE posters, omschrijvingen en acteurs op. Maak een sleutel aan op themoviedb.org onder Instellingen en API. Zonder sleutel gebruikt CUE alleen de bestandsnamen.')),
    nav(h('button', { class: 'btn', onclick: () => go(2) }, 'Terug'), h('button', { class: 'btn primary', onclick: next }, 'Volgende')));
}

// Stap 4: klaar
function stepDone() {
  const finish = async () => {
    try {
      await api('/cue/api/setup/done', { method: 'POST', body: {} });
      await refreshStatus();
      location.hash = '#/';
      render();
    } catch (e) {
      toast(e.message);
    }
  };
  return h('div', {},
    h('p', {}, 'CUE is klaar voor gebruik. Voeg de server toe in Infuse of Swiftfin met het adres van deze pagina en je gebruikersnaam en wachtwoord.'),
    h('p', { class: 'wiz-text' }, 'Intro\'s zoeken staat standaard \'s nachts om 03:00. Bij Taken kun je voor elke taak het moment aanpassen.'),
    nav(h('button', { class: 'btn primary', onclick: finish }, 'Naar CUE')));
}

// Zonder gebruiker begint de wizard bij stap 1; met een ingelogde beheerder gaat hij verder waar hij was
export function wizard(loggedIn) {
  step = loggedIn ? Math.max(step, 2) : 1;
  return frame([stepAccount, stepLibraries, stepInfo, stepDone][step - 1]());
}
