import { cfg } from '../config.js';
import { checkLogin, userById, userIds } from '../db.js';
import { route, send } from '../http.js';
import { fail } from '../admin/common.js';
import { maakPasskeys, passkeyVraag } from '../passkey.js';
import { maakTfa } from '../tfa.js';
import { attempt, loginResult } from './system.js';

// ---------- Tweestapsverificatie en passkeys ----------
// Per gebruiker een eigen bestand in de datamap. Beide gelden voor het inloggen; apps die al zijn ingelogd blijven dat.

const locks = new Map();
export function lockOf(uid) {
  if (!locks.has(uid)) locks.set(uid, { tfa: maakTfa({ map: cfg.dataDir, app: 'CUE', bestand: `tfa-${uid}.json` }), passkeys: maakPasskeys({ map: cfg.dataDir, bestand: `passkeys-${uid}.json` }) });
  return locks.get(uid);
}

// Klopt de tweede stap? Geeft null als dat zo is, anders wat er mist: 'code' (nog niets ingevuld) of 'wrong'.
export function secondStep(user, code, device) {
  const { tfa } = lockOf(user.id);
  if (!tfa.aan() || tfa.apparaatOk(device)) return null;
  if (!String(code || '').trim()) return 'code';
  return tfa.controleer(code) ? null : 'wrong';
}
export const deviceToken = (user) => (lockOf(user.id).tfa.aan() ? lockOf(user.id).tfa.apparaatWaarde() : undefined);

// Een passkey is niet te raden, dus hier is geen blokkade: die zou alleen de eigenaar kunnen buitensluiten.
route('POST', /^\/cue\/api\/passkey\/vraag$/, (c) => {
  const kan = userIds().some((id) => lockOf(id).passkeys.heeft(c.body.host));
  send(c.res, 200, { challenge: passkeyVraag(), kan });
}, { auth: false });

route('POST', /^\/cue\/api\/passkey\/inloggen$/, (c) => {
  const uid = userIds().find((id) => lockOf(id).passkeys.kent(c.body.id));
  try {
    if (!uid) throw Object.assign(new Error('Deze passkey is hier niet bekend.'), { passkey: true });
    lockOf(uid).passkeys.inloggen(c.body);
  } catch (e) {
    if (!e.passkey) throw e;
    return fail(c, e.message, 403);
  }
  send(c.res, 200, loginResult(userById(uid), c.info));
}, { auth: false });

// Instellen, voor de ingelogde gebruiker
route('POST', /^\/cue\/api\/(tfa|passkeys)\/([a-z]+)$/, (c) => {
  const { tfa, passkeys } = lockOf(c.user.id);
  const { body } = c;
  const key = `instellen:${c.user.id}`;
  if (attempt.blocked(c, key)) return;
  const passwordOk = () => !!checkLogin(c.user.name, String(body.wachtwoord || ''));
  const refuse = (msg, status = 403) => { attempt.failed(key); return fail(c, msg, status); };
  try {
    switch (`${c.m[1]}/${c.m[2]}`) {
      case 'tfa/stand': return send(c.res, 200, { aan: tfa.aan() });
      case 'tfa/start': return send(c.res, 200, tfa.start(c.user.name));
      case 'tfa/aan': {
        const herstel = tfa.aanzetten(body.code);
        return herstel ? send(c.res, 200, { herstel }) : refuse('De code klopt niet. Probeer de nieuwe code.', 400);
      }
      case 'tfa/uit':
        if (!passwordOk() || !tfa.controleer(body.code)) return refuse('Wachtwoord of code klopt niet');
        tfa.uitzetten();
        return send(c.res, 200, { ok: true });
      case 'passkeys/lijst': return send(c.res, 200, { lijst: passkeys.lijst() });
      case 'passkeys/start':
        if (!passwordOk()) return refuse('Het wachtwoord klopt niet');
        return send(c.res, 200, passkeys.start(c.user.name));
      case 'passkeys/nieuw': passkeys.nieuw(body, c.req.headers.origin); return send(c.res, 200, { ok: true });
      case 'passkeys/weg': passkeys.weg(body.id); return send(c.res, 200, { ok: true });
      default: return fail(c, 'Niet gevonden', 404);
    }
  } catch (e) {
    if (e.passkey || e.code === 400 || e.code === 409) return fail(c, e.message, e.code || 400);
    throw e;
  }
});
