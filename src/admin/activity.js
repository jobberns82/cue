// Activiteit: wat er nu gespeeld wordt
import { activityList } from '../activity.js';
import { send } from '../http.js';
import { A } from './common.js';

A('GET', /^\/cue\/api\/activity$/, (c) => send(c.res, 200, activityList()));
