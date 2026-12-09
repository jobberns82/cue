// Hernoemde of verplaatste bestanden: het item-id volgt het pad, dus een nieuw pad geeft een nieuw item.
// Na een scan zoekt dit de verdwenen items bij de nieuwe en neemt de gegevens van de gebruiker over:
// kijkstatus, afspeelpositie, favorieten, eigen afbeeldingen en een gekozen TMDB-match.
import { db } from './db.js';

// Wat bij een item de keuze van de gebruiker is (geen opgehaalde gegevens: die komen opnieuw van TMDB)
const KEEP = ['custom_poster', 'custom_backdrop', 'custom_logo', 'tmdb_id', 'tmdb_lock', 'disp_name', 'disp_sort'];

// Andere onderdelen met gegevens per item (zoals intro's) melden zich hier aan om mee te verhuizen
const movers = [];
export const onRename = (fn) => movers.push(fn);

// Een bestand is hetzelfde bestand als grootte en speelduur gelijk zijn, en daar maar één verdwenen en één nieuw bestand mee klopt
const fileKey = (r) => (r.size && r.runtime_ticks ? `${r.type}:${r.size}:${r.runtime_ticks}` : null);
function byKey(rows) {
  const map = new Map();
  for (const r of rows) {
    const k = fileKey(r);
    if (k) map.set(k, [...(map.get(k) || []), r]);
  }
  return map;
}

const moveUserData = db.prepare('UPDATE OR IGNORE userdata SET item_id = ? WHERE item_id = ?');
const keepColumns = db.prepare(`UPDATE items SET ${KEEP.map((c) => `${c} = ?`).join(', ')}, name = COALESCE(?, name), sort_name = COALESCE(?, sort_name) WHERE id = ?`);

function move(from, to) {
  moveUserData.run(to.id, from.id);
  keepColumns.run(...KEEP.map((c) => from[c] ?? null), from.disp_name ?? null, from.disp_sort ?? null, to.id);
  for (const fn of movers) fn(from.id, to.id);
}

// Het oude item van een nieuwe serie of seizoen: dat waar de meeste verhuisde afleveringen vandaan komen
function majority(pairs, field) {
  const votes = new Map();
  for (const [from, to] of pairs) {
    const key = `${from[field]}>${to[field]}`;
    votes.set(key, (votes.get(key) || 0) + 1);
  }
  const best = new Map(); // nieuw id -> [oud id, aantal]
  for (const [key, n] of votes) {
    const [oldId, newId] = key.split('>');
    if (!best.has(newId) || best.get(newId)[1] < n) best.set(newId, [oldId, n]);
  }
  return [...best].map(([newId, [oldId]]) => [oldId, newId]);
}

// libs: bibliotheken waarvan de verdwenen items worden verwijderd. Geeft het aantal overgenomen bestanden.
export function carryOver(runId, startedAt, libs) {
  if (!libs.length) return 0;
  const marks = libs.map(() => '?').join(',');
  const gone = db.prepare(`SELECT * FROM items WHERE library_id IN (${marks}) AND seen <> ?`).all(...libs, runId);
  if (!gone.length) return 0;
  const fresh = db.prepare('SELECT * FROM items WHERE seen = ? AND added >= ?').all(runId, startedAt);
  if (!fresh.length) return 0;

  const goneFiles = byKey(gone.filter((r) => r.type === 'Movie' || r.type === 'Episode'));
  const freshFiles = byKey(fresh);
  const pairs = [];
  for (const [key, olds] of goneFiles) {
    const news = freshFiles.get(key);
    if (olds.length === 1 && news?.length === 1) pairs.push([olds[0], news[0]]);
  }
  if (!pairs.length) return 0;

  db.exec('BEGIN');
  try {
    for (const [from, to] of pairs) move(from, to);
    // Serie en seizoen volgen hun afleveringen
    const goneById = new Map(gone.map((r) => [r.id, r]));
    const freshById = new Map(fresh.map((r) => [r.id, r]));
    const episodes = pairs.filter(([from, to]) => from.type === 'Episode' && to.type === 'Episode');
    for (const field of ['series_id', 'season_id']) {
      for (const [oldId, newId] of majority(episodes, field)) {
        const from = goneById.get(oldId);
        const to = freshById.get(newId);
        if (from && to) move(from, to);
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return pairs.length;
}
