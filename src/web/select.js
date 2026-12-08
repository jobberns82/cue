// Selectiemodus voor lijsten: titels of afleveringen aanklikken en samen als gezien of niet gezien markeren.
// Elk selecteerbaar element draagt data-id. `scope()` geeft het element met die items, `done(ids, played)` werkt de lijst bij.
import { api, h, icon, toast } from './core.js';

export function selector(scope, done) {
  const picked = new Set();
  let on = false;
  const count = h('b', {});
  const items = () => [...scope().querySelectorAll('[data-id]')];
  const refresh = () => {
    count.textContent = `${picked.size} geselecteerd`;
    for (const b of [seen, unseen]) b.disabled = !picked.size;
  };
  const mark = async (played) => {
    const ids = [...picked];
    try {
      await Promise.all(ids.map((id) => api(`/UserPlayedItems/${id}`, { method: played ? 'POST' : 'DELETE' })));
    } catch (e) {
      return toast(e.message);
    }
    toast(`${ids.length} ${played ? 'als gezien' : 'als niet gezien'} gemarkeerd`);
    stop();
    done(ids, played);
  };
  const seen = h('button', { class: 'btn small', type: 'button', onclick: () => mark(true) }, icon('seen'), 'Gezien');
  const unseen = h('button', { class: 'btn small', type: 'button', onclick: () => mark(false) }, icon('unseen'), 'Niet gezien');
  const all = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const full = items().every((el) => picked.has(el.dataset.id));
    for (const el of items()) set(el, !full);
    refresh();
  } }, 'Alles');
  const bar = h('div', { class: 'selbar', hidden: true }, count, all, seen, unseen,
    h('button', { class: 'btn small', type: 'button', onclick: () => stop() }, 'Klaar'));
  const toggle = h('button', { class: 'btn', type: 'button', onclick: () => (on ? stop() : start()) }, icon('seen'), 'Selecteren');

  const set = (el, value) => {
    if (value) picked.add(el.dataset.id); else picked.delete(el.dataset.id);
    el.classList.toggle('picked', value);
  };
  function start() {
    on = true;
    scope().classList.add('selecting');
    toggle.classList.add('on');
    bar.hidden = false;
    refresh();
  }
  function stop() {
    on = false;
    picked.clear();
    for (const el of items()) el.classList.remove('picked');
    scope().classList.remove('selecting');
    toggle.classList.remove('on');
    bar.hidden = true;
  }
  return {
    toggle,
    bar,
    stop,
    // Tijdens het selecteren zet een klik het item aan of uit, anders gebeurt de gewone actie
    click(ev, normal) {
      if (!on) return normal();
      set(ev.currentTarget, !picked.has(ev.currentTarget.dataset.id));
      refresh();
    },
  };
}
