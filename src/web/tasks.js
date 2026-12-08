// Pagina: Taken
import { api, fmtDate, h, pageHead, toast } from './core.js';

// ---------- Pagina: Taken ----------

export const fmtAgo = (t) => (t ? fmtDate(t) : 'Nog niet uitgevoerd');
export let tasksTimer = null;
// Stopt het verversen als je de pagina verlaat
export function stopTasksTimer() {
  clearInterval(tasksTimer);
  tasksTimer = null;
}

export async function pageTasks() {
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
