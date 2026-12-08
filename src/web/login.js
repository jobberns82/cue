// Inloggen
import { ApiError, api, h, state } from './core.js';
import { refreshStatus, render } from './router.js';

// ---------- Inloggen ----------

export function loginScreen(message) {
  const err = h('div', { class: 'error', hidden: !message }, message || '');
  const user = h('input', { type: 'text', autocomplete: 'username', autofocus: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const submit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    try {
      const r = await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: user.value, Pw: pw.value } });
      if (!r.User.Policy.IsAdministrator) throw new ApiError('Alleen beheerders kunnen dit scherm gebruiken');
      state.token = r.AccessToken;
      state.user = r.User;
      localStorage.setItem('iplay_token', r.AccessToken);
      await refreshStatus();
      render();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
  return h('div', { class: 'login' },
    h('form', { class: 'box', onsubmit: submit }, h('div', { class: 'in' },
      h('div', { class: 'brand' }, h('img', { src: '/ui/logo.svg', alt: '' }), h('div', {}, h('div', { class: 'name' }, 'iPlay'), h('div', { class: 'ver' }, 'Inloggen om te beheren'))),
      err,
      h('div', { class: 'field' }, h('label', {}, 'Gebruikersnaam'), user),
      h('div', { class: 'field' }, h('label', {}, 'Wachtwoord'), pw),
      h('button', { class: 'btn primary', type: 'submit' }, 'Inloggen'))));
}
