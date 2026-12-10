// Eerste gebruik: zolang er geen gebruiker is, kan de eerste beheerder worden aangemaakt (zoals bij Jellyfin).
// Daarna is dit adres dicht. De rest van de wizard gebruikt de gewone beheerroutes.
import { createUser, getSetting, hasUsers, setSetting } from './db.js';
import { route, send } from './http.js';
import { A, fail } from './admin/common.js';

// Een server met gebruikers is al ingericht
export function initSetup() {
  if (hasUsers() && !getSetting('setup')) setSetting('setup', 'done');
}

route('GET', /^\/cue\/api\/setup$/, (c) => send(c.res, 200, { needed: !hasUsers() }), { auth: false });

route('POST', /^\/cue\/api\/setup$/, (c) => {
  if (hasUsers()) return send(c.res, 403, { Message: 'CUE is al ingesteld' });
  const name = String(c.body.name || '').trim();
  const password = String(c.body.password || '');
  if (!name || name.length > 40) return fail(c, 'Geef een gebruikersnaam van maximaal 40 tekens');
  if (password.length < 8) return fail(c, 'Kies een wachtwoord van minimaal 8 tekens');
  createUser(name, password, true);
  console.log(`[cue] Beheerder aangemaakt: ${name}`);
  send(c.res, 201, { ok: true });
}, { auth: false });

A('POST', /^\/cue\/api\/setup\/done$/, (c) => {
  setSetting('setup', 'done');
  send(c.res, 200, { ok: true });
});
