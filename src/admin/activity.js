// Activiteit: wat er nu gespeeld wordt
import { activityList, stopActivity } from '../activity.js';
import { send } from '../http.js';
import { A } from './common.js';

A('GET', /^\/cue\/api\/activity$/, (c) => send(c.res, 200, activityList()));
A('POST', /^\/cue\/api\/activity\/stop$/, (c) =>
  stopActivity(String(c.body.id || '')) ? send(c.res, 204, '') : send(c.res, 409, { Message: 'App niet verbonden' }));
