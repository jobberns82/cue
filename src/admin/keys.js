// API-sleutels voor andere apps
import { createApiKey, deleteApiKey, listApiKeys } from '../db.js';
import { send } from '../http.js';
import { A, fail } from './common.js';

A('GET', /^\/cue\/api\/keys$/, (c) => send(c.res, 200, listApiKeys()));

A('POST', /^\/cue\/api\/keys$/, (c) => {
  const name = String(c.body.name || '').trim();
  if (!name || name.length > 40) return fail(c, 'Geef de sleutel een naam van maximaal 40 tekens');
  const { id, key } = createApiKey(c.user.id, name);
  console.log(`[cue] API-sleutel aangemaakt: ${name}`);
  send(c.res, 201, { id, key });
});

A('DELETE', /^\/cue\/api\/keys\/([0-9a-f]+)$/, (c) => {
  if (!deleteApiKey(c.m[1])) return fail(c, 'Sleutel niet gevonden', 404);
  send(c.res, 200, { ok: true });
});
