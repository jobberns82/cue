// Pagina: Bibliotheken beheren
import { api, confirmBox, dataTable, emptyState, fmtBytes, h, icon, modal, pageHead, state, toast } from './core.js';
import { META_LABEL } from './nav.js';
import { refreshStatus, render } from './router.js';

// ---------- Pagina: Bibliotheken ----------

export async function pageLibraries() {
  const libs = state.status.libraries;
  const wrap = h('div', {}, pageHead('Bibliotheken', 'Mappen met films en series die iPlay beheert', h('button', { class: 'btn primary', onclick: () => libraryDialog() }, icon('plus'), 'Bibliotheek toevoegen')));
  wrap.append(h('div', { class: 'content' }, h('div', { class: 'card' },
    libs.length
      ? dataTable([
          { label: 'Naam', render: (l) => h('a', { href: `#/lib/${l.id}` }, l.name) },
          { label: 'Soort', render: (l) => h('span', { class: 'pill' }, l.kind === 'tvshows' ? 'Series' : 'Films') },
          { label: 'Informatie', render: (l) => META_LABEL[l.meta] || 'TMDB' },
          { label: 'Mappen', cls: 'wrap', render: (l) => l.paths.map((p) => h('div', { title: p }, p.replace(/\/+$/, '').split('/').pop() || p)) },
          { label: 'Titels', num: true, render: (l) => (l.kind === 'tvshows' ? `${l.series} series, ${l.episodes} afl.` : l.movies) },
          { label: 'Grootte', num: true, render: (l) => fmtBytes(l.size) },
          { label: '', cls: 'actions', render: (l) => [
            h('button', { class: 'btn small icon', title: 'Wijzig', onclick: () => libraryDialog(l) }, icon('edit')),
            h('button', { class: 'btn small icon danger', title: 'Verwijder', onclick: () => deleteLibrary(l) }, icon('trash')),
          ] },
        ], libs)
      : emptyState('Nog geen bibliotheken. Klik op Bibliotheek toevoegen om te beginnen.'))));
  return wrap;
}

export async function deleteLibrary(l) {
  const ok = await confirmBox('Bibliotheek verwijderen', `Bibliotheek "${l.name}" verwijderen uit iPlay? Je bestanden blijven gewoon staan.`, 'Verwijderen');
  if (!ok) return;
  try {
    await api(`/iplay/api/libraries/${l.id}`, { method: 'DELETE' });
    toast('Bibliotheek verwijderd');
    await refreshStatus();
    location.hash = '#/libraries';
    render();
  } catch (e) {
    toast(e.message);
  }
}

export function libraryDialog(existing) {
  const lib = { name: existing?.name || '', kind: existing?.kind || 'movies', meta: existing?.meta || 'tmdb', titleMode: existing?.titleMode || 'nl', featured: existing?.featured ?? true, paths: [...(existing?.paths || [])] };
  const err = h('div', { class: 'error', hidden: true });
  const nameInput = h('input', { type: 'text', value: lib.name, placeholder: 'Bijvoorbeeld Films', maxlength: 60 });
  const folders = h('div');
  const kindSeg = h('div', { class: 'seg' });
  const metaSeg = h('div', { class: 'seg' });
  const titleSegL = h('div', { class: 'seg' });
  const featuredBox = h('input', { type: 'checkbox', checked: lib.featured ? true : null, onchange: (e) => { lib.featured = e.target.checked; } });
  const metaHint = h('div', { class: 'hint' });
  const META_HINT = {
    tmdb: 'Omschrijving, acteurs, logo, achtergrond en poster komen van TMDB, in het Nederlands. Een poster of achtergrond in de map gaat voor, en wat je zelf kiest gaat altijd voor.',
    off: 'Er wordt niets opgezocht. Alleen de bestandsnaam en afbeeldingen uit je mappen worden gebruikt.',
  };

  const draw = () => {
    kindSeg.replaceChildren(
      ...[['movies', 'Films'], ['tvshows', 'Series']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.kind === k ? 'on' : '', onclick: () => { lib.kind = k; draw(); } }, label)));
    metaSeg.replaceChildren(
      ...[['tmdb', 'Ophalen bij TMDB'], ['off', 'Uit']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.meta === k ? 'on' : '', onclick: () => { lib.meta = k; draw(); } }, label)));
    titleSegL.replaceChildren(
      ...[['nl', 'Nederlands'], ['original', 'Originele titel'], ['file', 'Zoals in de map']].map(([k, label]) =>
        h('button', { type: 'button', class: lib.titleMode === k ? 'on' : '', onclick: () => { lib.titleMode = k; draw(); } }, label)));
    metaHint.textContent = META_HINT[lib.meta];
    folders.replaceChildren(
      h('div', { class: 'folders' },
        lib.paths.length
          ? lib.paths.map((p, i) => h('div', { class: 'row' }, icon('folder'), h('span', { class: 'p' }, p),
              h('button', { class: 'btn icon small', title: 'Verwijderen', onclick: () => { lib.paths.splice(i, 1); draw(); } }, icon('x'))))
          : h('div', { class: 'none' }, 'Nog geen mappen gekozen')),
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        const p = await folderPicker(lib.paths[lib.paths.length - 1]);
        if (p && !lib.paths.includes(p)) { lib.paths.push(p); draw(); }
      } }, icon('plus'), 'Map toevoegen'));
  };
  draw();

  const m = modal({
    title: existing ? 'Bibliotheek wijzigen' : 'Bibliotheek toevoegen',
    body: h('div', {}, err,
      h('div', { class: 'field' }, h('label', {}, 'Naam'), nameInput),
      h('div', { class: 'field' }, h('label', {}, 'Soort'), kindSeg,
        h('div', { class: 'hint' }, 'Films: elke video is een film. Series: de eerste map is de serie, daarbinnen seizoenen en afleveringen.')),
      h('div', { class: 'field' }, h('label', {}, 'Informatie'), metaSeg, metaHint),
      h('div', { class: 'field' }, h('label', {}, 'Voorkeur voor titels'), titleSegL,
        h('div', { class: 'hint' }, 'Lukt het niet in die taal, dan nemen we de titel zoals die in de map staat. Afleveringen houden hun bestandsnaam.')),
      h('div', { class: 'field' }, h('label', { class: 'check', style: 'padding:0' }, featuredBox, h('span', {}, h('b', {}, 'Tonen in Uitgelicht'), h('small', {}, 'Titels uit deze bibliotheek komen in de uitgelichte rij op de startpagina.')))),
      h('div', { class: 'field' }, h('label', {}, 'Mappen'), folders,
        h('div', { class: 'hint' }, 'Je kunt meerdere mappen van verschillende schijven combineren in één bibliotheek.'))),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
      h('button', { class: 'btn primary', onclick: async () => {
        err.hidden = true;
        try {
          const body = { name: nameInput.value, kind: lib.kind, meta: lib.meta, titleMode: lib.titleMode, featured: lib.featured, paths: lib.paths };
          if (existing) { await api(`/iplay/api/libraries/${existing.id}`, { method: 'PUT', body }); state.imgBust = Date.now(); }
          else await api('/iplay/api/libraries', { method: 'POST', body });
          m.close();
          toast(existing ? 'Bibliotheek opgeslagen' : 'Bibliotheek aangemaakt, scannen gestart');
          await refreshStatus();
          render();
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
        }
      } }, existing ? 'Opslaan' : 'Aanmaken'),
    ],
  });
  nameInput.focus();
}

export function folderPicker(startPath) {
  return new Promise((resolve) => {
    let current = '';
    const pathEl = h('div', { class: 'picker-path' });
    const list = h('div', { class: 'picker-list' });
    const info = h('span', { style: 'flex:1;white-space:nowrap;color:var(--muted);align-self:center' });
    const pickBtn = h('button', { class: 'btn primary', onclick: () => { resolve(current); m.close(); } }, 'Deze map kiezen');
    const up = h('button', { class: 'btn', onclick: () => go(up.dataset.parent) }, icon('up'), 'Omhoog');
    const m = modal({
      title: 'Kies een map',
      wide: true,
      body: h('div', {}, pathEl, list),
      footer: [info, up, h('button', { class: 'btn', onclick: () => { m.close(); resolve(null); } }, 'Annuleren'), pickBtn],
      onclose: () => resolve(null),
    });
    async function go(p) {
      try {
        const r = await api('/iplay/api/fs' + (p ? `?path=${encodeURIComponent(p)}` : ''));
        current = r.path;
        pathEl.textContent = r.path || 'Kies een schijf';
        up.dataset.parent = r.parent || '';
        up.disabled = !r.parent;
        pickBtn.disabled = !r.path;
        info.textContent = r.path ? `${r.videos} video's in deze map` : '';
        list.replaceChildren(...(r.dirs.length
          ? r.dirs.map((d) => h('a', { onclick: () => go(d.path) }, icon('folder'), d.name))
          : [h('div', { class: 'empty-state' }, 'Geen submappen')]));
      } catch (e) {
        toast(e.message);
      }
    }
    go(startPath ? startPath.replace(/\/[^/]+$/, '') : '');
  });
}
