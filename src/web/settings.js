// Pagina: Opruimen, Instellingen en Logboek
import { api, confirmBox, dataTable, emptyState, fmtBytes, fmtDate, fmtDay, fmtRes, h, icon, modal, pageHead, state, toast } from './core.js';
import { LANGS } from './player.js';
import { listState } from './library.js';
import { refreshStatus, render } from './router.js';

// ---------- Pagina: Opruimen ----------

export async function pageCleanup() {
  const d = await api('/cue/api/maintenance');
  const wrap = h('div', {}, pageHead('Opruimen', ''));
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

// ---------- Pagina: Instellingen ----------

export async function downloadBackup() {
  try {
    const r = await fetch('/cue/api/backup', { headers: { 'X-Emby-Token': state.token } });
    if (!r.ok) throw new Error('Back-up maken mislukt');
    const url = URL.createObjectURL(await r.blob());
    const a = h('a', { href: url, download: `cue-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Back-up gemaakt');
  } catch (e) {
    toast(e.message);
  }
}

export function restoreBackup() {
  const input = h('input', { type: 'file', accept: 'application/json,.json' });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      const d = await api('/cue/api/restore', { method: 'POST', body: JSON.parse(await f.text()) });
      toast(`Hersteld: ${d.status} kijkgegevens, ${d.images} afbeeldingen`);
      render();
    } catch (e) {
      toast(e.message.includes('JSON') ? 'Dit is geen CUE-back-up' : e.message);
    }
  };
  input.click();
}

const SUB_MODE_LABELS = { Default: 'Standaard', Smart: 'Slim', OnlyForced: 'Alleen geforceerd', Always: 'Altijd', None: 'Uit' };

function playForm(play) {
  const select = (value, options) => h('select', {}, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  const langs = [['', 'Geen voorkeur'], ...play.languages.map((c) => [c, LANGS(c)])];
  const audio = select(play.audioLang, langs);
  const subLang = select(play.subLang, langs);
  const mode = select(play.subMode, play.modes.map((m) => [m, SUB_MODE_LABELS[m]]));
  return h('div', {},
    h('div', { class: 'field' }, h('label', {}, 'Audiotaal'), audio),
    h('div', { class: 'field' }, h('label', {}, 'Ondertitels'), mode),
    h('div', { class: 'field' }, h('label', {}, 'Ondertiteltaal'), subLang),
    h('button', { class: 'btn primary', onclick: async () => {
      try {
        await api('/cue/api/settings', { method: 'PUT', body: { audioLang: audio.value, subLang: subLang.value, subMode: mode.value } });
        toast('Opgeslagen');
      } catch (e) {
        toast(e.message);
      }
    } }, 'Opslaan'));
}

function passwordForm() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const next = h('input', { type: 'password', autocomplete: 'new-password' });
  const again = h('input', { type: 'password', autocomplete: 'new-password' });
  return h('div', {},
    h('div', { class: 'field' }, h('label', {}, 'Huidig wachtwoord'), cur),
    h('div', { class: 'field' }, h('label', {}, 'Nieuw wachtwoord'), next, h('div', { class: 'hint' }, 'Minimaal 8 tekens. Andere apparaten worden afgemeld.')),
    h('div', { class: 'field' }, h('label', {}, 'Nieuw wachtwoord herhalen'), again),
    h('button', { class: 'btn primary', onclick: async () => {
      if (next.value !== again.value) return toast('De twee nieuwe wachtwoorden zijn niet gelijk');
      try {
        await api('/cue/api/password', { method: 'POST', body: { current: cur.value, next: next.value } });
        cur.value = next.value = again.value = '';
        toast('Wachtwoord gewijzigd');
      } catch (e) {
        toast(e.message);
      }
    } }, 'Wachtwoord wijzigen'));
}

// ---------- API-sleutels ----------

function showKey(key) {
  const box = h('input', { type: 'text', readonly: true, value: key, onfocus: (e) => e.target.select() });
  const m = modal({
    title: 'Je API-sleutel',
    body: h('div', {}, h('p', { style: 'margin-top:0' }, 'Kopieer deze sleutel nu. Hij wordt maar één keer getoond.'), h('div', { class: 'field' }, box)),
    footer: [
      h('button', { class: 'btn', onclick: () => { box.select(); navigator.clipboard?.writeText(key).then(() => toast('Gekopieerd'), () => toast('Selecteer de sleutel en kopieer hem')); } }, 'Kopiëren'),
      h('button', { class: 'btn primary', onclick: () => m.close() }, 'Klaar'),
    ],
  });
  box.select();
}

function newKeyDialog() {
  const err = h('div', { class: 'error', hidden: true });
  const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Bijvoorbeeld Recomedia' });
  const m = modal({
    title: 'API-sleutel aanmaken',
    body: h('div', {}, err, h('div', { class: 'field' }, h('label', {}, 'Naam'), name)),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
      h('button', { class: 'btn primary', onclick: async () => {
        try {
          const { key } = await api('/cue/api/keys', { method: 'POST', body: { name: name.value } });
          m.close();
          showKey(key);
          render(true);
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
        }
      } }, 'Aanmaken'),
    ],
  });
  name.focus();
}

async function revokeKey(k) {
  if (!(await confirmBox('Sleutel intrekken', `Apps die de sleutel "${k.name}" gebruiken hebben daarna geen toegang meer.`, 'Intrekken'))) return;
  try {
    await api(`/cue/api/keys/${k.id}`, { method: 'DELETE' });
    toast('Sleutel ingetrokken');
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

function keysCard(keys) {
  return h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'API-sleutels'), h('button', { class: 'btn small', onclick: newKeyDialog }, icon('plus'), 'Sleutel aanmaken')),
    h('div', { class: 'pad', style: 'padding-bottom:12px;color:var(--muted)' }, 'Voor andere apps, bijvoorbeeld Recomedia. Een sleutel geeft dezelfde toegang als jouw account.'),
    keys.length ? dataTable([
      { label: 'Naam', render: (k) => k.name },
      { label: 'Aangemaakt', render: (k) => fmtDay(k.created) },
      { label: 'Laatst gebruikt', render: (k) => (k.lastUsed ? fmtDate(k.lastUsed) : 'Nog niet') },
      { label: '', cls: 'actions', render: (k) => h('button', { class: 'btn small icon danger', title: 'Intrekken', onclick: () => revokeKey(k) }, icon('trash')) },
    ], keys) : emptyState('Nog geen sleutels'));
}

export async function pageSettings() {
  const s = await api('/cue/api/settings');
  const keys = await api('/cue/api/keys');
  const name = h('input', { type: 'text', value: s.serverName, maxlength: 40 });
  const tmdbKey = h('input', { type: 'password', placeholder: s.hasTmdbKey ? 'Sleutel is ingesteld (leeg laten om te behouden)' : 'Plak hier je TMDB-sleutel', autocomplete: 'off' });
  const meta = state.status.meta;
  const addr = `${location.hostname}:${location.port || (location.protocol === 'https:' ? 443 : 80)}`;
  const wrap = h('div', {}, pageHead('Instellingen'));
  wrap.append(h('div', { class: 'content' },
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Algemeen')),
      h('div', { class: 'pad', style: 'max-width:520px' },
        h('div', { class: 'field' }, h('label', {}, 'Servernaam'), name),
        h('button', { class: 'btn primary', onclick: async () => {
          try {
            await api('/cue/api/settings', { method: 'PUT', body: { serverName: name.value } });
            toast('Opgeslagen');
            await refreshStatus();
            render();
          } catch (e) {
            toast(e.message);
          }
        } }, 'Opslaan'))),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Afspelen')),
      h('div', { class: 'pad', style: 'max-width:520px' }, playForm(s.play))),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Wachtwoord')),
      h('div', { class: 'pad', style: 'max-width:520px' }, passwordForm())),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Posters en informatie (TMDB)'), meta.running ? h('span', { class: 'pill accent' }, `Bezig ${meta.done}/${meta.total}`) : null),
      h('div', { class: 'pad', style: 'max-width:520px' },
        h('p', { style: 'margin-top:0;color:var(--muted)' }, 'Met een gratis TMDB-account haalt CUE posters, samenvattingen, genres en beoordelingen op. Maak een sleutel aan op themoviedb.org onder Instellingen, API, en plak de API-sleutel of het leestoken hieronder.'),
        h('div', { class: 'field' }, h('label', {}, 'TMDB-sleutel'), tmdbKey,
          h('div', { class: 'hint' }, meta.hasKey ? `${meta.withMeta} van ${meta.titles} titels hebben informatie.${meta.error ? ' Laatste fout: ' + meta.error : ''}` : 'Nog geen sleutel ingesteld.')),
        h('div', { style: 'display:flex;gap:8px' },
          h('button', { class: 'btn primary', onclick: async () => {
            try {
              await api('/cue/api/settings', { method: 'PUT', body: { tmdbKey: tmdbKey.value } });
              toast(tmdbKey.value ? 'Sleutel opgeslagen, ophalen gestart' : 'Opgeslagen');
              setTimeout(() => render(), 1500);
            } catch (e) {
              toast(e.message);
            }
          } }, 'Opslaan'),
          meta.hasKey ? h('button', { class: 'btn', onclick: async () => {
            try {
              await api('/cue/api/meta/refresh', { method: 'POST', body: { force: true } });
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
        h('p', { style: 'margin-top:0' }, 'Voeg CUE in Infuse of Swiftfin toe als Jellyfin-server met dit adres en je gebruikersnaam en wachtwoord.'),
        h('dl', { class: 'kv' }, h('dt', {}, 'Adres'), h('dd', {}, addr)))),
    keysCard(keys),
    h('div', { class: 'card' }, h('header', {}, h('h3', {}, 'Server')),
      h('div', { class: 'pad' }, h('dl', { class: 'kv' },
        h('dt', {}, 'Versie'), h('dd', {}, s.version),
        h('dt', {}, 'Server-id'), h('dd', {}, state.status.serverId),
        h('dt', {}, 'Mappen in de mapkiezer'), h('dd', {}, s.browseRoots.join(', ')))))));
  return wrap;
}

// ---------- Pagina: Logboek ----------

export async function pageLog() {
  const st = (listState.log ||= { level: '' });
  const lines = await api('/cue/api/log' + (st.level ? `?level=${st.level}` : ''));
  const wrap = h('div', {}, pageHead('Logboek', '', h('button', { class: 'btn', onclick: () => render(true) }, icon('refresh'), 'Vernieuwen')));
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
