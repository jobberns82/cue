import { cfg } from '../config.js';
import { setSetting, getSetting, changePassword } from '../db.js';
import { detectIntros, introState, introCounts } from '../intro.js';
import { requestScan, scanState, setScanInterval } from '../scanner.js';
import { getKey, metaState, refreshMetadata, refreshEpisodes } from '../meta.js';
import { applyMeta, getTitleMode } from '../titles.js';
import { send } from '../http.js';
import { LANGUAGES, SUBTITLE_MODES, playPrefs, setPlayPrefs } from '../playprefs.js';
import { A, fail, roots } from './common.js';

// ---------- Instellingen ----------

A('GET', /^\/cue\/api\/settings$/, (c) =>
  send(c.res, 200, { serverName: cfg.serverName, scanMinutes: cfg.scanMinutes, version: cfg.version, appVersion: cfg.appVersion, browseRoots: roots, hasTmdbKey: !!getKey(), titleMode: getTitleMode(), play: { ...playPrefs(), languages: LANGUAGES, modes: SUBTITLE_MODES } }),
);

// Taken: overzicht en direct starten
A('GET', /^\/cue\/api\/tasks$/, (c) => {
  const ic = introCounts();
  const m = metaState;
  send(c.res, 200, {
    introAuto: getSetting('introAuto', '1') === '1',
    tasks: [
      { id: 'scan', name: 'Bibliotheken scannen', text: 'Zoekt nieuwe, gewijzigde en verwijderde bestanden.', running: scanState.running, progress: scanState.total ? scanState.done / scanState.total : null, last: scanState.finishedAt, info: scanState.running ? `${scanState.done} van ${scanState.total} bestanden${scanState.library ? ' in ' + scanState.library : ''}` : scanState.stats ? `${scanState.stats.added} nieuw, ${scanState.stats.removed} verwijderd` : '' },
      { id: 'meta', name: 'Informatie en posters ophalen', text: 'Haalt omschrijvingen, acteurs en posters op bij TMDB.', running: !!m.running, progress: m.total ? m.done / m.total : null, last: m.finishedAt || null, info: getKey() ? `${m.found || 0} gevonden, ${m.missing || 0} niet gevonden` : 'TMDB-sleutel ontbreekt', disabled: !getKey() },
      { id: 'intro', name: 'Intro\'s zoeken', text: 'Vergelijkt afleveringen van een seizoen en markeert de intro, zodat je apps Intro overslaan tonen.', running: introState.running, progress: introState.total ? introState.done / introState.total : null, last: introState.finishedAt, info: `${ic.withIntro} van ${ic.episodes} afleveringen hebben een intro` },
    ],
  });
});
A('POST', /^\/cue\/api\/tasks\/(scan|meta|intro)\/run$/, (c) => {
  const id = c.m[1];
  if (id === 'scan') requestScan();
  else if (id === 'meta') {
    if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
    refreshMetadata({ force: !!c.body.force }).then(() => refreshEpisodes({ force: !!c.body.force })).catch((e) => console.error('[meta]', e));
  } else detectIntros({ all: !!c.body.all }).catch((e) => console.error('[intro]', e));
  send(c.res, 200, { started: true });
});

A('POST', /^\/cue\/api\/meta\/refresh$/, (c) => {
  if (!getKey()) return fail(c, 'Vul eerst je TMDB-sleutel in bij Instellingen');
  refreshMetadata({ force: !!c.body.force }).catch((e) => console.error('[meta]', e));
  send(c.res, 200, { started: true });
});

A('POST', /^\/cue\/api\/password$/, (c) => {
  const next = String(c.body.next || '');
  if (next.length < 8) return fail(c, 'Kies een wachtwoord van minimaal 8 tekens');
  if (!changePassword(c.user, String(c.body.current || ''), next, c.info.token)) return fail(c, 'Het huidige wachtwoord klopt niet');
  send(c.res, 200, { ok: true });
});

A('PUT', /^\/cue\/api\/settings$/, (c) => {
  const { audioLang, subLang, subMode } = c.body;
  for (const v of [audioLang, subLang]) if (v !== undefined && v !== '' && !LANGUAGES.includes(v)) return fail(c, 'Onbekende taal');
  if (subMode !== undefined && !SUBTITLE_MODES.includes(subMode)) return fail(c, 'Onbekende ondertitelmodus');
  setPlayPrefs({ audioLang, subLang, subMode });
  if (c.body.serverName !== undefined) {
    const name = String(c.body.serverName).trim();
    if (!name || name.length > 40) return fail(c, 'Geef een servernaam van maximaal 40 tekens');
    cfg.serverName = name;
    setSetting('serverName', name);
  }
  if (c.body.scanMinutes !== undefined) {
    const m = Number(c.body.scanMinutes);
    if (!Number.isInteger(m) || m < 0 || m > 10080) return fail(c, 'Scaninterval moet een aantal minuten zijn (0 is uit)');
    setSetting('scanMinutes', m);
    setScanInterval(m);
  }
  if (c.body.tmdbKey !== undefined) {
    const k = String(c.body.tmdbKey).trim();
    if (k.length > 600 || /\s/.test(k)) return fail(c, 'Dit lijkt geen geldige TMDB-sleutel');
    setSetting('tmdbKey', k);
    if (k) refreshMetadata().catch((e) => console.error('[meta]', e));
  }
  if (c.body.introAuto !== undefined) setSetting('introAuto', c.body.introAuto ? '1' : '0');
  if (c.body.titleMode !== undefined) {
    if (!['nl', 'original', 'file'].includes(c.body.titleMode)) return fail(c, 'Kies Nederlands, origineel of bestandsnaam');
    setSetting('titleMode', c.body.titleMode);
    applyMeta();
  }
  send(c.res, 200, { serverName: cfg.serverName, scanMinutes: cfg.scanMinutes, hasTmdbKey: !!getKey(), titleMode: getTitleMode() });
});
