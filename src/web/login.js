// Inloggen
import { ApiError, api, h, state, themeSwitch } from './core.js';
import { refreshStatus, render } from './router.js';

// ---------- Inloggen ----------

// Logt in en onthoudt het token. Alleen beheerders gebruiken dit scherm.
export async function signIn(username, password) {
  const r = await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: username, Pw: password } });
  if (!r.User.Policy.IsAdministrator) throw new ApiError('Alleen beheerders kunnen dit scherm gebruiken');
  state.token = r.AccessToken;
  state.user = r.User;
  localStorage.setItem('cue_token', r.AccessToken);
  await refreshStatus();
}

export function loginScreen(message) {
  const err = h('div', { class: 'error', hidden: !message }, message || '');
  const user = h('input', { type: 'text', autocomplete: 'username', autofocus: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password' });
  const submit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    try {
      await signIn(user.value, pw.value);
      render();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
  const version = h('span', { class: 'login-versie' });
  fetch('/cue/api/versie').then((r) => r.json()).then((j) => { version.textContent = `CUE ${j.appVersion}`; }).catch(() => {});
  return h('div', { class: 'login' }, h('div', { class: 'login-kolom' },
    h('form', { class: 'box', onsubmit: submit }, h('div', { class: 'in' },
      h('div', { class: 'brand' }, h('div', {}, h('img', { class: 'wordmark', src: '/ui/wordmark.svg', alt: 'CUE' }), h('div', { class: 'ver' }, 'Inloggen om te beheren'))),
      err,
      h('div', { class: 'field' }, h('label', {}, 'Gebruikersnaam'), user),
      h('div', { class: 'field' }, h('label', {}, 'Wachtwoord'), pw),
      h('button', { class: 'btn primary', type: 'submit' }, 'Inloggen'))),
    h('div', { class: 'login-voet' }, version, themeSwitch())));
}
