import crypto from 'node:crypto';
import { route, send } from '../http.js';
import { loginResult } from './system.js';

// ---------- Quick Connect ----------
// Zoals Jellyfin: de app vraagt een code, jij voert die in op een apparaat waar je al ingelogd bent, en de app logt dan vanzelf in.
// Alles blijft in het geheugen: een verzoek vervalt na 10 minuten en een herstart wist ze.

const TTL_MS = 10 * 60_000;
const MAX_PENDING = 200;
const pending = new Map(); // geheim -> { code, device, deviceId, app, version, added, user }

const purge = () => {
  const old = Date.now() - TTL_MS;
  for (const [k, v] of pending) if (v.added < old) pending.delete(k);
};
const dto = (secret, v) => ({
  Authenticated: !!v.user,
  Secret: secret,
  Code: v.code,
  DeviceId: v.deviceId,
  DeviceName: v.device,
  AppName: v.app,
  AppVersion: v.version,
  DateAdded: new Date(v.added).toISOString(),
});

route('GET', /^\/quickconnect\/enabled$/, (c) => send(c.res, 200, true), { auth: false });

route('POST', /^\/quickconnect\/initiate$/, (c) => {
  purge();
  if (pending.size >= MAX_PENDING) return send(c.res, 429, { Message: 'Te veel open verzoeken, probeer het over een paar minuten opnieuw' });
  const taken = new Set([...pending.values()].map((v) => v.code));
  let code;
  do code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  while (taken.has(code));
  const secret = crypto.randomBytes(16).toString('hex');
  const v = { code, device: c.info.device || '', deviceId: c.info.deviceid || '', app: c.info.client || '', version: c.info.version || '', added: Date.now(), user: null };
  pending.set(secret, v);
  send(c.res, 200, dto(secret, v));
}, { auth: false });

route('GET', /^\/quickconnect\/connect$/, (c) => {
  purge();
  const v = pending.get(String(c.q.secret || ''));
  if (!v) return send(c.res, 404, { Message: 'Onbekend of verlopen verzoek' });
  send(c.res, 200, dto(c.q.secret, v));
}, { auth: false });

// Ingelogd op een ander apparaat: de code goedkeuren
route('POST', /^\/quickconnect\/authorize$/, (c) => {
  purge();
  const code = String(c.q.code || '').trim();
  const hit = [...pending.values()].find((v) => v.code === code && !v.user);
  if (!hit) return send(c.res, 404, { Message: 'Deze code is onbekend of verlopen' });
  hit.user = c.user;
  send(c.res, 200, true);
});

route('POST', /^\/users\/authenticatewithquickconnect$/, (c) => {
  purge();
  const secret = String(c.body.Secret || c.body.secret || '');
  const v = pending.get(secret);
  if (!v?.user) return send(c.res, 401, { Message: 'Nog niet goedgekeurd' });
  pending.delete(secret);
  send(c.res, 200, loginResult(v.user, c.info));
}, { auth: false });
