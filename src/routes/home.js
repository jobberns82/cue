import { normId } from '../config.js';
import { db } from '../db.js';
import { itemDto, findLibrary } from '../dto.js';
import { route, send, num } from '../http.js';

// ---------- Home-schermen ----------

function latest(c) {
  const parent = normId(c.q.parentid);
  const limit = num(c.q.limit, 16);
  const lib = findLibrary(parent);
  let rows;
  if (lib && lib.kind === 'tvshows') {
    rows = db
      .prepare(
        `SELECT s.* FROM items s JOIN (SELECT series_id, MAX(added) a FROM items WHERE type='Episode' GROUP BY series_id) e
         ON e.series_id = s.id WHERE s.library_id = ? ORDER BY e.a DESC LIMIT ?`,
      )
      .all(lib.id, limit);
  } else if (lib) {
    rows = db.prepare("SELECT * FROM items WHERE type='Movie' AND library_id = ? ORDER BY added DESC LIMIT ?").all(lib.id, limit);
  } else {
    rows = db.prepare("SELECT * FROM items WHERE type='Movie' ORDER BY added DESC LIMIT ?").all(limit);
  }
  send(c.res, 200, rows.map((r) => itemDto(r, c.user.id)));
}
route('GET', /^\/items\/latest$/, latest);
route('GET', /^\/users\/[0-9a-f-]+\/items\/latest$/, latest);

function resume(c) {
  const limit = num(c.q.limit, 12);
  const parent = normId(c.q.parentid);
  const args = [c.user.id];
  let extra = '';
  if (parent) {
    extra = 'AND i.library_id = ?';
    args.push(parent);
  }
  const rows = db
    .prepare(
      `SELECT i.* FROM items i JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
       WHERE u.position > 0 AND u.played = 0 AND i.type IN ('Movie','Episode') ${extra}
       ORDER BY u.last_played DESC LIMIT ?`,
    )
    .all(...args, limit);
  send(c.res, 200, { Items: rows.map((r) => itemDto(r, c.user.id)), TotalRecordCount: rows.length, StartIndex: 0 });
}
route('GET', /^\/useritems\/resume$/, resume);
route('GET', /^\/users\/[0-9a-f-]+\/items\/resume$/, resume);

function nextUp(c) {
  const limit = num(c.q.limit, 12);
  const seriesFilter = c.q.seriesid ? normId(c.q.seriesid) : null;
  const seriesRows = db
    .prepare(
      `SELECT i.series_id AS sid, MAX(u.last_played) AS lp FROM items i JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
       WHERE i.type='Episode' AND u.played = 1 ${seriesFilter ? 'AND i.series_id = ?' : ''}
       GROUP BY i.series_id ORDER BY lp DESC`,
    )
    .all(...(seriesFilter ? [c.user.id, seriesFilter] : [c.user.id]));
  // Zoals bij Jellyfin: met enableResumable=false blijven aflevering die al bij 'Verder kijken' staan hier weg
  const skipResumable = c.q.enableresumable === 'false';
  const started = new Set(
    db.prepare('SELECT item_id FROM userdata WHERE user_id = ? AND position > 0 AND played = 0').all(c.user.id).map((r) => r.item_id),
  );
  const out = [];
  for (const s of seriesRows) {
    const eps = db
      .prepare(
        `SELECT i.*, COALESCE(u.played,0) AS _played FROM items i LEFT JOIN userdata u ON u.item_id = i.id AND u.user_id = ?
         WHERE i.type='Episode' AND i.series_id = ? ORDER BY i.season, i.episode`,
      )
      .all(c.user.id, s.sid);
    let lastPlayed = -1;
    eps.forEach((e, idx) => {
      if (e._played) lastPlayed = idx;
    });
    const next = eps.slice(lastPlayed + 1).find((e) => !e._played);
    if (next && !(skipResumable && started.has(next.id))) out.push(next);
    if (out.length >= limit) break;
  }
  send(c.res, 200, { Items: out.map((r) => itemDto(r, c.user.id)), TotalRecordCount: out.length, StartIndex: 0 });
}
route('GET', /^\/shows\/nextup$/, nextUp);

route('GET', /^\/shows\/([0-9a-f-]+)\/seasons$/, (c) => {
  const rows = db.prepare("SELECT * FROM items WHERE type='Season' AND series_id = ? ORDER BY season").all(normId(c.m[1]));
  send(c.res, 200, { Items: rows.map((r) => itemDto(r, c.user.id)), TotalRecordCount: rows.length, StartIndex: 0 });
});
route('GET', /^\/shows\/([0-9a-f-]+)\/episodes$/, (c) => {
  const args = [normId(c.m[1])];
  let extra = '';
  if (c.q.seasonid) {
    extra = 'AND season_id = ?';
    args.push(normId(c.q.seasonid));
  } else if (c.q.season != null && c.q.season !== '') {
    extra = 'AND season = ?';
    args.push(num(c.q.season));
  }
  const rows = db.prepare(`SELECT * FROM items WHERE type='Episode' AND series_id = ? ${extra} ORDER BY season, episode`).all(...args);
  send(c.res, 200, { Items: rows.map((r) => itemDto(r, c.user.id)), TotalRecordCount: rows.length, StartIndex: 0 });
});
