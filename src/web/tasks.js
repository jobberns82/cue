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

const WHEN = { off: 'Niet automatisch', interval: 'Elke … minuten', daily: 'Elke dag om', afterScan: 'Na elke scan' };

// Kiest wanneer een taak loopt en bewaart de keuze meteen
function scheduleControl(t, draw) {
  const s = t.schedule;
  const save = async (body) => {
    try {
      await api(`/cue/api/tasks/${t.id}/schedule`, { method: 'PUT', body });
      toast('Opgeslagen');
    } catch (e) {
      toast(e.message);
    }
    draw();
  };
  const type = h('select', { 'aria-label': `Wanneer: ${t.name}`, onchange: () => save({ type: type.value, minutes: s.minutes || 60, time: s.time || '03:00' }) },
    t.types.map((k) => h('option', { value: k, selected: k === s.type }, WHEN[k])));
  const minutes = h('input', { type: 'number', min: 1, max: 10080, value: s.minutes, 'aria-label': 'Minuten', onchange: () => save({ type: 'interval', minutes: Number(minutes.value) }) });
  const time = h('input', { type: 'time', value: s.time, 'aria-label': 'Tijdstip', onchange: () => save({ type: 'daily', time: time.value }) });
  return h('div', { class: 'tsched' }, type, s.type === 'interval' ? minutes : null, s.type === 'daily' ? time : null);
}

export async function pageTasks() {
  const wrap = h('div', {}, pageHead('Taken'));
  const content = h('div', { class: 'content' });
  wrap.append(content);
  const draw = async () => {
    let d;
    try { d = await api('/cue/api/tasks'); } catch { return; }
    if (!content.isConnected && content.dataset.drawn) { clearInterval(tasksTimer); return; }
    content.dataset.drawn = '1';
    // Alleen voortgang bijwerken als de rest gelijk blijft, zodat niets knippert
    const key = JSON.stringify(d.tasks.map((t) => [t.id, t.running, t.disabled, t.name, t.schedule]));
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
    content.replaceChildren(
      h('div', { class: 'card' },
        d.tasks.map((t) => h('div', { class: 'task' },
          h('div', { class: 'tinfo' },
            h('b', {}, t.name, t.running ? h('span', { class: 'pill run' }, 'bezig') : null),
            h('p', {}, t.text),
            h('small', {}, `${t.info ? t.info + ' · ' : ''}${fmtAgo(t.last)}`),
            t.running ? h('div', { class: 'tbar' }, h('div', { style: `width:${t.progress != null ? Math.round(t.progress * 100) : 100}%`, class: t.progress == null ? 'indet' : '' })) : null),
          scheduleControl(t, draw),
          h('div', { class: 'tact' },
            h('button', { class: 'btn primary', disabled: t.running || t.disabled, onclick: async () => { try { await api(`/cue/api/tasks/${t.id}/run`, { method: 'POST', body: {} }); toast(`${t.name} gestart`); draw(); } catch (e) { toast(e.message); } } }, 'Nu uitvoeren'),
            t.id === 'intro' || t.id === 'credits' ? h('button', { class: 'btn', disabled: t.running, title: 'Alles opnieuw bekijken', onclick: async () => { await api(`/cue/api/tasks/${t.id}/run`, { method: 'POST', body: { all: true } }); toast('Alles opnieuw gestart'); draw(); } }, 'Alles opnieuw') : null)))),
      h('p', { class: 'hint', style: 'margin:12px 4px' }, `Taken lopen één voor één. Een tijdstip volgt de tijd van de server: nu ${d.serverTime.hm} (${d.serverTime.zone}). Staat dat niet goed, zet dan TZ in je compose, bijvoorbeeld Europe/Amsterdam.`));
  };
  await draw();
  clearInterval(tasksTimer);
  tasksTimer = setInterval(draw, 3000);
  return wrap;
}
