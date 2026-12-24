// Inloggen
import { ApiError, api, h, passkeys, state } from './core.js';
import { refreshStatus, render } from './router.js';

// ---------- Inloggen ----------

// Logt in en onthoudt het token. Alleen beheerders gebruiken dit scherm.
export async function signIn(username, password, code, remember) {
  let device;
  try { device = localStorage.getItem('cue_apparaat') || undefined; } catch { /* geen opslag */ }
  const r = await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: username, Pw: password, Code: code, Onthoud: remember, Apparaat: device } });
  if (r.Apparaat) localStorage.setItem('cue_apparaat', r.Apparaat);
  await enter(r);
}

async function enter(r) {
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
  const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', autocapitalize: 'none', spellcheck: 'false', placeholder: '123456' });
  const remember = h('input', { type: 'checkbox', checked: true });
  const codeBox = h('div', { hidden: true },
    h('div', { class: 'field' }, h('label', {}, 'Code uit je authenticator-app'), code,
      h('label', { class: 'tfa-onthoud' }, remember, 'Onthoud dit apparaat 30 dagen'),
      h('div', { class: 'hint' }, 'Geen telefoon bij de hand? Vul een herstelcode in.')));
  const show = (text) => { err.textContent = text; err.hidden = !text; };
  const pk = h('button', { class: 'btn', type: 'button', hidden: true, style: 'margin-top:10px' }, 'Inloggen met passkey');
  passkeys.koppel(pk, { klaar: async (r) => { await enter(r); render(); }, fout: show });
  passkeys.toon(pk);
  const submit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    try {
      await signIn(user.value, pw.value, codeBox.hidden ? undefined : code.value, remember.checked);
      render();
    } catch (ex) {
      if (ex.need2fa) {
        codeBox.hidden = false;
        code.focus();
      } else show(ex.message);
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
      codeBox,
      h('button', { class: 'btn primary', type: 'submit' }, 'Inloggen'), pk)),
    h('div', { class: 'login-voet' }, version)));
}
