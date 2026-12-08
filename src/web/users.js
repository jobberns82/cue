// Pagina: Gebruikers
import { api, confirmBox, dataTable, fmtDate, h, icon, modal, pageHead, toast } from './core.js';
import { render } from './router.js';

// ---------- Pagina: Gebruikers ----------

export async function pageUsers() {
  const users = await api('/iplay/api/users');
  const wrap = h('div', {}, pageHead('Gebruikers', 'Wie mag inloggen in apps en in dit scherm', h('button', { class: 'btn primary', onclick: () => userDialog() }, icon('plus'), 'Gebruiker toevoegen')));
  wrap.append(h('div', { class: 'content' }, h('div', { class: 'card' },
    dataTable([
      { label: 'Naam', render: (u) => [u.name, u.you ? h('span', { class: 'pill', style: 'margin-left:8px' }, 'jij') : null] },
      { label: 'Rol', render: (u) => h('span', { class: u.admin ? 'pill accent' : 'pill' }, u.admin ? 'Beheerder' : 'Gebruiker') },
      { label: 'Apparaten', num: true, key: 'devices' },
      { label: 'Gezien', render: (u) => `${u.movies} films, ${u.episodes} afl.` },
      { label: 'Laatst actief', render: (u) => fmtDate(u.lastSeen) },
      { label: '', cls: 'actions', render: (u) => [
        h('button', { class: 'btn small', title: 'Kijkgeschiedenis wissen', onclick: () => clearHistory(u) }, icon('unseen'), 'Wis gezien'),
        h('button', { class: 'btn small icon', title: 'Wijzig', onclick: () => userDialog(u) }, icon('edit')),
        u.you ? null : h('button', { class: 'btn small icon danger', title: 'Verwijder', onclick: () => deleteUser(u) }, icon('trash')),
      ] },
    ], users))));
  return wrap;
}

export async function clearHistory(u) {
  if (!(await confirmBox('Kijkgeschiedenis wissen', `Alles wat ${u.name} heeft gezien en de plek waar hij of zij gebleven is wissen? Favorieten blijven staan.`, 'Wissen'))) return;
  try {
    await api(`/iplay/api/users/${u.id}/history`, { method: 'DELETE' });
    toast('Kijkgeschiedenis gewist');
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

export async function deleteUser(u) {
  if (!(await confirmBox('Gebruiker verwijderen', `Gebruiker "${u.name}" en zijn kijkgeschiedenis verwijderen?`, 'Verwijderen'))) return;
  try {
    await api(`/iplay/api/users/${u.id}`, { method: 'DELETE' });
    toast('Gebruiker verwijderd');
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

export function userDialog(existing) {
  const err = h('div', { class: 'error', hidden: true });
  const name = h('input', { type: 'text', value: existing?.name || '', disabled: !!existing, maxlength: 40 });
  const pw = h('input', { type: 'password', placeholder: existing ? 'Laat leeg om niet te wijzigen' : 'Minstens 6 tekens', autocomplete: 'new-password' });
  const admin = h('input', { type: 'checkbox', checked: existing?.admin ? true : null });
  const m = modal({
    title: existing ? `Gebruiker ${existing.name}` : 'Gebruiker toevoegen',
    body: h('div', {}, err,
      h('div', { class: 'field' }, h('label', {}, 'Gebruikersnaam'), name),
      h('div', { class: 'field' }, h('label', {}, 'Wachtwoord'), pw),
      h('div', { class: 'field' }, h('label', { style: 'display:flex;gap:8px;align-items:center;font-weight:400;color:var(--text)' }, admin, 'Beheerder (mag dit scherm gebruiken)'))),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, 'Annuleren'),
      h('button', { class: 'btn primary', onclick: async () => {
        try {
          if (existing) await api(`/iplay/api/users/${existing.id}`, { method: 'PUT', body: { password: pw.value, admin: admin.checked } });
          else await api('/iplay/api/users', { method: 'POST', body: { name: name.value, password: pw.value, admin: admin.checked } });
          m.close();
          toast('Opgeslagen');
          render(true);
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
        }
      } }, 'Opslaan'),
    ],
  });
  (existing ? pw : name).focus();
}
