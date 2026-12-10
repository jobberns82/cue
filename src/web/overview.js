// Pagina: Overzicht
import { api, dataTable, emptyState, fmtBytes, fmtDate, fmtLong, fmtUptime, h, icon, pageHead, state, toast } from './core.js';
import { refreshStatus, render } from './router.js';

// ---------- Pagina: Overzicht ----------

export async function pageOverview() {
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
          `. ${{ off: 'Automatisch scannen staat uit.', interval: `Automatisch elke ${sc.schedule.minutes} minuten.`, daily: `Automatisch elke dag om ${sc.schedule.time}.` }[sc.schedule.type]}`))),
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

export async function startScan() {
  try {
    await api('/cue/api/scan', { method: 'POST' });
    toast('Scan gestart');
    await refreshStatus();
    render(true);
  } catch (e) {
    toast(e.message);
  }
}
