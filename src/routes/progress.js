import { normId } from '../config.js';
import { db, itemById, setUserData, getUserData } from '../db.js';
import { route, send, num } from '../http.js';
import { reportPlayback } from '../activity.js';
import { stopEncodings } from '../transcode.js';

// ---------- Kijkvoortgang ----------

function progress(kind) {
  return (c) => {
    // Zoals Jellyfin: stopt de app met afspelen, dan stopt ook het omzetten dat bij die afspeelsessie hoort
    if (kind === 'stop') stopEncodings({ playSessionId: c.body.PlaySessionId || c.q.playsessionid });
    const id = normId(c.body.ItemId || c.q.itemid);
    const row = id && itemById(id);
    if (!row) return send(c.res, 204, '');
    const pos = num(c.body.PositionTicks);
    reportPlayback(c, kind, row);
    const done = row.runtime_ticks && pos >= row.runtime_ticks * 0.9;
    const cur = getUserData(c.user.id, row.id);
    if (kind === 'start') {
      setUserData(c.user.id, row.id, { last_played: Date.now() });
    } else if (kind === 'progress') {
      setUserData(c.user.id, row.id, { position: pos, last_played: Date.now() });
    } else if (done) {
      setUserData(c.user.id, row.id, { position: 0, played: 1, play_count: (cur.play_count || 0) + 1, last_played: Date.now() });
    } else {
      setUserData(c.user.id, row.id, { position: pos, last_played: Date.now() });
    }
    send(c.res, 204, '');
  };
}
route('POST', /^\/sessions\/playing$/, progress('start'));
route('POST', /^\/sessions\/playing\/progress$/, progress('progress'));
route('POST', /^\/sessions\/playing\/stopped$/, progress('stop'));
route('POST', /^\/sessions\/playing\/ping$/, (c) => send(c.res, 204, ''));

function markPlayed(played) {
  return (c) => {
    const id = normId(c.m[c.m.length - 1]);
    const targets = db
      .prepare("SELECT id FROM items WHERE id = ? OR (type='Episode' AND (series_id = ? OR season_id = ?))")
      .all(id, id, id);
    for (const t of targets) {
      const cur = getUserData(c.user.id, t.id);
      setUserData(c.user.id, t.id, played
        ? { played: 1, position: 0, play_count: (cur.play_count || 0) + (cur.played ? 0 : 1), last_played: Date.now() }
        : { played: 0, position: 0 });
    }
    send(c.res, 200, { PlaybackPositionTicks: 0, PlayCount: played ? 1 : 0, IsFavorite: false, Played: played, Key: id });
  };
}
route('POST', /^\/userplayeditems\/([0-9a-f-]+)$/, markPlayed(true));
route('DELETE', /^\/userplayeditems\/([0-9a-f-]+)$/, markPlayed(false));
route('POST', /^\/users\/[0-9a-f-]+\/playeditems\/([0-9a-f-]+)$/, markPlayed(true));
route('DELETE', /^\/users\/[0-9a-f-]+\/playeditems\/([0-9a-f-]+)$/, markPlayed(false));

function favorite(on) {
  return (c) => {
    const id = normId(c.m[c.m.length - 1]);
    setUserData(c.user.id, id, { favorite: on ? 1 : 0 });
    send(c.res, 200, { PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: on, Played: false, Key: id });
  };
}
route('POST', /^\/userfavoriteitems\/([0-9a-f-]+)$/, favorite(true));
route('DELETE', /^\/userfavoriteitems\/([0-9a-f-]+)$/, favorite(false));
route('POST', /^\/users\/[0-9a-f-]+\/favoriteitems\/([0-9a-f-]+)$/, favorite(true));
route('DELETE', /^\/users\/[0-9a-f-]+\/favoriteitems\/([0-9a-f-]+)$/, favorite(false));
