// Rooktest: maakt kleine testbestanden, start de server en controleert de belangrijkste API-aanroepen.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iplay-test-'));
const media = path.join(root, 'media');
const data = path.join(root, 'data');
const port = 18096;
const base = `http://127.0.0.1:${port}`;

function clip(file, seconds = 4) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=320x180:rate=25:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-shortest', '-pix_fmt', 'yuv420p', file]);
}

clip(path.join(media, 'films', 'Test Film (2020)', 'Test Film (2020).mp4'));
clip(path.join(media, 'films', 'Another.Movie.2018.1080p.BluRay.x264.mkv'));
fs.writeFileSync(path.join(media, 'films', 'Test Film (2020)', 'Test Film (2020).nl.srt'), '1\n00:00:01,000 --> 00:00:02,000\nHallo\n');
fs.writeFileSync(path.join(root, 'ch.txt'), ';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=2000\ntitle=Begin\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=2000\nEND=4000\ntitle=Slot\n');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(media, 'films', 'Another.Movie.2018.1080p.BluRay.x264.mkv'), '-i', path.join(root, 'ch.txt'), '-map_metadata', '1', '-map', '0', '-c', 'copy', path.join(media, 'films', 'Another.Movie.2018.chap.mkv')]);
fs.rmSync(path.join(media, 'films', 'Another.Movie.2018.1080p.BluRay.x264.mkv'));
fs.renameSync(path.join(media, 'films', 'Another.Movie.2018.chap.mkv'), path.join(media, 'films', 'Another.Movie.2018.1080p.BluRay.x264.mkv'));
clip(path.join(media, 'films2', 'Third Movie (2021)', 'Third Movie (2021).mp4'));
clip(path.join(media, 'series', 'Test Show (2019)', 'Season 01', 'Test Show - S01E01 - Pilot.mp4'));
clip(path.join(media, 'series', 'Test Show (2019)', 'Season 01', 'Test Show - S01E02 - Tweede.mp4'));
clip(path.join(media, 'series', 'Test Show (2019)', 'Season 02', 'Test.Show.S02E01.mkv'));

// Nagebootste TMDB-server
const jpg = path.join(root, 'poster.jpg');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=200x300:rate=1:duration=1', '-frames:v', '1', jpg]);
const tmdbPort = 18097;
const tmdbCalls = [];
const tmdbMock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  tmdbCalls.push(u.pathname);
  const out = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname.startsWith('/w500/') || u.pathname.startsWith('/w1280/')) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(fs.readFileSync(jpg)); }
  if (u.searchParams.get('api_key') !== 'testkey') return out({ status_message: 'Invalid' }, 401);
  if (u.pathname === '/genre/movie/list') return out({ genres: [{ id: 28, name: 'Actie' }] });
  if (u.pathname === '/genre/tv/list') return out({ genres: [{ id: 18, name: 'Drama' }] });
  const q = u.searchParams.get('query');
  if (u.pathname === '/search/movie' && q === 'Test Film') return out({ results: [{ id: 101, title: 'Testfilm', original_title: 'Test Film', release_date: '2020-05-01', overview: 'Een testfilm.', genre_ids: [28], vote_average: 7.46, poster_path: '/p101.jpg', backdrop_path: '/b101.jpg' }] });
  if (u.pathname === '/search/tv' && q === 'Test Show') return out({ results: [{ id: 202, name: 'Test Show', original_name: 'Test Show', first_air_date: '2019-01-01', overview: 'Een testserie.', genre_ids: [18], vote_average: 8, poster_path: '/p202.jpg', backdrop_path: null }] });
  // Onbekende titel: een slechte treffer die genegeerd moet worden
  if (u.pathname.startsWith('/search/')) return out({ results: [{ id: 999, title: 'Heel Iets Anders', release_date: '1950-01-01', poster_path: '/x.jpg', genre_ids: [] }] });
  out({}, 404);
});
await new Promise((r) => tmdbMock.listen(tmdbPort, '127.0.0.1', r));

const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
  env: { ...process.env, TMDB_BASE: `http://127.0.0.1:${tmdbPort}`, TMDB_IMAGE_BASE: `http://127.0.0.1:${tmdbPort}`, BROWSE_ROOTS: media, PORT: String(port), DATA_DIR: data, ADMIN_USER: 'job', ADMIN_PASSWORD: 'geheim', SCAN_INTERVAL_MIN: '0',
    LIBRARIES: `Films=${path.join(media, 'films')}:movies;Films=${path.join(media, 'films2')}:movies;Series=${path.join(media, 'series')}:tvshows` },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AUTH = 'MediaBrowser Client="Test", Device="Test", DeviceId="t1", Version="1.0"';
let token = '';
const api = async (p, opts = {}) => {
  const res = await fetch(base + p, {
    ...opts,
    headers: { 'X-Emby-Authorization': AUTH + (token ? `, Token="${token}"` : ''), 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return res;
};
const json = async (p, opts) => (await api(p, opts)).json();

let passed = 0;
const ok = (name) => {
  passed++;
  console.log(`  ok  ${name}`);
};

try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base + '/System/Info/Public')).ok) break;
    } catch {}
    await sleep(200);
  }

  const pub = await json('/System/Info/Public');
  assert.equal(pub.ServerName, 'iPlay');
  assert.match(pub.Id, /^[0-9a-f]{32}$/);
  ok('System/Info/Public');

  assert.equal((await api('/Users/Me')).status, 401);
  ok('zonder token geen toegang');

  assert.equal((await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'fout' } })).status, 401);
  const auth = await json('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'geheim' } });
  assert.ok(auth.AccessToken);
  token = auth.AccessToken;
  assert.equal(auth.User.Policy.IsAdministrator, true);
  ok('inloggen');

  // wachten tot de scan klaar is
  let movies;
  for (let i = 0; i < 100; i++) {
    movies = await json('/Items?IncludeItemTypes=Movie&Recursive=true');
    if (movies.TotalRecordCount >= 3) break;
    await sleep(300);
  }
  assert.equal(movies.TotalRecordCount, 3);
  const names = movies.Items.map((m) => m.Name).sort();
  assert.deepEqual(names, ['Another Movie', 'Test Film', 'Third Movie']);
  assert.equal(movies.Items.find((m) => m.Name === 'Test Film').ProductionYear, 2020);
  ok('films uit twee mappen gescand en namen ontleed');

  const views = await json('/UserViews');
  assert.equal(views.Items.length, 2); // twee mappen Films tellen als één bibliotheek
  assert.deepEqual(views.Items.map((v) => v.CollectionType).sort(), ['movies', 'tvshows']);
  ok('bibliotheken (UserViews)');

  // Bibliotheekafbeelding: een JPEG met de naam erin, ook zonder posters
  {
    const v = views.Items[0];
    assert.ok(v.ImageTags.Primary);
    const r = await fetch(`${base}/Items/${v.Id}/Images/Primary`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.ok((await r.arrayBuffer()).byteLength > 1000);
    ok('afbeelding van een bibliotheek');
  }

  const tvLib = views.Items.find((v) => v.CollectionType === 'tvshows');
  let series;
  for (let i = 0; i < 100; i++) {
    series = await json(`/Items?ParentId=${tvLib.Id}`);
    if (series.TotalRecordCount >= 1) break;
    await sleep(300);
  }
  assert.equal(series.Items[0].Name, 'Test Show');
  assert.equal(series.Items[0].Type, 'Series');
  const showId = series.Items[0].Id;
  ok('serie gevonden');

  // wachten tot alle afleveringen gescand zijn
  let eps;
  for (let i = 0; i < 100; i++) {
    eps = await json(`/Shows/${showId}/Episodes`);
    if (eps.TotalRecordCount >= 3) break;
    await sleep(300);
  }
  const seasons = await json(`/Shows/${showId}/Seasons`);
  assert.deepEqual(seasons.Items.map((s) => s.IndexNumber), [1, 2]);
  assert.equal(eps.TotalRecordCount, 3);
  assert.equal(eps.Items[0].Name, 'Pilot');
  assert.equal(eps.Items[0].IndexNumber, 1);
  assert.equal(eps.Items[0].ParentIndexNumber, 1);
  ok('seizoenen en afleveringen');

  // Beeld van een aflevering voor apps: altijd een afbeelding, ook zonder eigen beeld
  {
    assert.ok(eps.Items[0].ImageTags.Primary);
    const show = await json(`/Items/${showId}`);
    if (show.ImageTags.Primary) assert.equal(eps.Items[0].SeriesPrimaryImageTag, show.ImageTags.Primary);
    const r = await fetch(`${base}/Items/${eps.Items[0].Id}/Images/Primary`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^image\//);
    ok('afbeelding van een aflevering');
  }

  const film = movies.Items.find((m) => m.Name === 'Test Film');
  assert.ok(film.RunTimeTicks > 30_000_000);
  assert.ok(film.MediaSources[0].MediaStreams.some((s) => s.Type === 'Video' && s.Width === 320));
  assert.ok(film.MediaSources[0].MediaStreams.some((s) => s.Type === 'Audio'));
  ok('ffprobe-gegevens (duur, video en audio)');

  const info = await json(`/Items/${film.Id}/PlaybackInfo`, { method: 'POST', body: {} });
  assert.equal(info.MediaSources[0].SupportsDirectPlay, true);
  ok('PlaybackInfo');

  const full = await api(`/Videos/${film.Id}/stream?static=true`);
  const fullBuf = Buffer.from(await full.arrayBuffer());
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  const part = await api(`/Videos/${film.Id}/stream?static=true`, { headers: { Range: 'bytes=100-199' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 100-199/${fullBuf.length}`);
  assert.equal(Buffer.from(await part.arrayBuffer()).length, 100);
  const tail = await api(`/Videos/${film.Id}/stream`, { headers: { Range: 'bytes=-50' } });
  assert.equal(Buffer.from(await tail.arrayBuffer()).length, 50);
  ok('afspelen met Range (200, 206, laatste bytes)');

  const img = await fetch(`${base}/Items/${film.Id}/Images/Primary`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  ok('afbeelding (gegenereerd uit video)');

  // voortgang
  await api('/Sessions/Playing/Progress', { method: 'POST', body: { ItemId: film.Id, PositionTicks: 10_000_000 } });
  let resume = await json('/UserItems/Resume');
  assert.equal(resume.Items.length, 1);
  assert.equal(resume.Items[0].UserData.PlaybackPositionTicks, 10_000_000);
  ok('verder kijken (Resume)');

  await api('/Sessions/Playing/Stopped', { method: 'POST', body: { ItemId: film.Id, PositionTicks: film.RunTimeTicks - 1000 } });
  resume = await json('/UserItems/Resume');
  assert.equal(resume.Items.length, 0);
  const after = await json(`/Items/${film.Id}`);
  assert.equal(after.UserData.Played, true);
  ok('gekeken-status na bijna einde');

  await api(`/UserPlayedItems/${eps.Items[0].Id}`, { method: 'POST' });
  const next = await json('/Shows/NextUp');
  assert.equal(next.Items[0].Name, 'Tweede');
  ok('volgende aflevering (NextUp)');

  const unplayed = await json('/Items?IncludeItemTypes=Movie&Recursive=true&Filters=IsUnplayed');
  assert.equal(unplayed.TotalRecordCount, 2);
  const latestRes = await json(`/Items/Latest?ParentId=${views.Items.find((v) => v.CollectionType === 'movies').Id}`);
  assert.equal(latestRes.length, 3);
  ok('filters en Latest');

  const search = await json('/Items?Recursive=true&SearchTerm=another');
  assert.equal(search.TotalRecordCount, 1);
  ok('zoeken');

  assert.equal((await api('/Library/Refresh', { method: 'POST' })).status, 204);
  ok('bibliotheek verversen');


  // ---------- Beheer-API en web-UI ----------

  const html = await (await fetch(base + '/')).text();
  assert.match(html, /<title>iPlay<\/title>/);
  // Elk onderdeel van de webbeheer (ES-modules) moet te laden zijn
  for (const f of fs.readdirSync(new URL('../src/web/', import.meta.url)).filter((n) => n.endsWith('.js'))) {
    const r = await fetch(`${base}/ui/${f}`);
    assert.equal(r.status, 200, f);
    assert.match(r.headers.get('content-type'), /javascript/);
  }
  assert.equal((await fetch(base + '/ui/..%2fserver.js')).status, 404);
  ok('web-UI wordt geserveerd, geen toegang buiten de map');

  const status = await json('/iplay/api/status');
  assert.equal(status.counts.movies, 3);
  assert.equal(status.counts.series, 1);
  assert.equal(status.counts.episodes, 3);
  assert.equal(status.libraries.length, 2);
  assert.equal(status.libraries.find((l) => l.name === 'Films').paths.length, 2);
  ok('status met aantallen en bibliotheken');

  const fsList = await json(`/iplay/api/fs?path=${encodeURIComponent(media)}`);
  assert.ok(['films', 'films2', 'series'].every((n) => fsList.dirs.some((d) => d.name === n)));
  assert.equal(fsList.parent, null);
  assert.equal((await api(`/iplay/api/fs?path=${encodeURIComponent('/etc')}`)).status, 403);
  const sub = await json(`/iplay/api/fs?path=${encodeURIComponent(path.join(media, 'films'))}`);
  assert.equal(sub.videos, 1);
  assert.equal(sub.parent, media);
  ok('mapkiezer blijft binnen het bereik');

  const rows = await json(`/iplay/api/items?library=${film.Id ? status.libraries.find((l) => l.name === 'Films').id : ''}&type=Movie&sort=name`);
  assert.equal(rows.total, 3);
  assert.equal(rows.items[0].name, 'Another Movie');
  assert.equal(rows.items[0].height, 180);
  ok('items voor de tabel');

  const detail = await json(`/iplay/api/item/${rows.items[0].id}`);
  assert.ok(detail.streams.length >= 2);
  ok('itemdetails met sporen');

  const home = await json('/iplay/api/home');
  assert.ok(Array.isArray(home.rows) && home.rows.every((r) => r.title && r.items.length));
  assert.ok(home.rows.some((r) => r.title === 'Nieuwe films'));
  ok('startpagina met rijen');

  // gezien en niet gezien: film, serie en seizoen
  await api(`/UserPlayedItems/${detail.id}`, { method: 'POST' });
  assert.equal((await json(`/iplay/api/item/${detail.id}`)).resume.played, true);
  await api(`/UserPlayedItems/${detail.id}`, { method: 'DELETE' });
  assert.equal((await json(`/iplay/api/item/${detail.id}`)).resume.played, false);
  const seasonList = await json(`/iplay/api/series/${showId}/episodes`);
  assert.ok(seasonList.seasons.every((x) => x.id));
  await api(`/UserPlayedItems/${seasonList.seasons[0].id}`, { method: 'POST' });
  const afterMark = await json(`/iplay/api/series/${showId}/episodes`);
  assert.ok(afterMark.seasons[0].episodes.every((e) => e.played) && !afterMark.seasons[1].episodes.some((e) => e.played));
  assert.equal((await json(`/iplay/api/item/${showId}`)).resume.played, false);
  await api(`/UserPlayedItems/${showId}`, { method: 'POST' });
  assert.equal((await json(`/iplay/api/item/${showId}`)).resume.played, true);
  await api(`/UserPlayedItems/${showId}`, { method: 'DELETE' });
  assert.equal((await json(`/iplay/api/item/${showId}`)).resume.played, false);
  ok('gezien en niet gezien');

  // favorieten, filters, opruimen en gebruikers
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'POST' });
  assert.equal((await json(`/iplay/api/item/${detail.id}`)).favorite, true);
  const favs = await json(`/iplay/api/items?type=Movie&filter=favorite`);
  assert.deepEqual(favs.items.map((x) => x.id), [detail.id]);
  assert.equal(favs.items[0].favorite, true);
  assert.ok((await json('/iplay/api/home')).rows.some((r) => r.title === 'Favorieten'));
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'DELETE' });
  assert.equal((await json(`/iplay/api/items?type=Movie&filter=favorite`)).total, 0);
  const notSeen = await json(`/iplay/api/items?library=${status.libraries.find((l) => l.name === 'Films').id}&type=Movie&filter=unplayed`);
  const seenList = await json(`/iplay/api/items?library=${status.libraries.find((l) => l.name === 'Films').id}&type=Movie&filter=played`);
  assert.equal(notSeen.total + seenList.total, rows.total);
  const facets = await json(`/iplay/api/facets?library=${status.libraries.find((l) => l.name === 'Films').id}&type=Movie`);
  assert.ok(Array.isArray(facets.genres) && Array.isArray(facets.decades));
  const maint = await json('/iplay/api/maintenance');
  assert.ok(Array.isArray(maint.duplicates) && Array.isArray(maint.never));
  const person = await json('/iplay/api/person?id=0&name=Niemand');
  assert.equal(person.items.length, 0);
  const meId = (await json('/iplay/api/users')).find((u) => u.you).id;
  const seenBefore = (await json('/iplay/api/users')).find((u) => u.you).movies;
  await api(`/UserPlayedItems/${detail.id}`, { method: 'POST' });
  assert.equal((await json('/iplay/api/users')).find((u) => u.you).movies, seenBefore + 1);
  assert.equal((await api(`/iplay/api/users/${meId}/history`, { method: 'DELETE' })).status, 204);
  assert.equal((await json('/iplay/api/users')).find((u) => u.you).movies, 0);
  ok('favorieten, filters, opruimen en kijkgeschiedenis');

  // zoeken en back-up
  const found = await json(`/iplay/api/search?q=${encodeURIComponent(detail.name.slice(0, 4))}`);
  assert.ok(found.items.some((x) => x.id === detail.id));
  assert.deepEqual((await json('/iplay/api/search?q=a')).items, []);
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'POST' });
  const backup = await json('/iplay/api/backup');
  assert.equal(backup.app, 'iplay');
  assert.ok(backup.userdata.some((d) => d.favorite === 1));
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'DELETE' });
  const restored = await api('/iplay/api/restore', { method: 'POST', body: backup });
  assert.ok((await restored.json()).status >= 1);
  assert.equal((await json(`/iplay/api/item/${detail.id}`)).favorite, true);
  assert.equal((await api('/iplay/api/restore', { method: 'POST', body: { nope: 1 } })).status, 400);
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'DELETE' });
  ok('zoeken en back-up');

  // eigen poster, wallpaper en logo per titel
  const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(jpg).toString('base64')}`;
  for (const kind of ['poster', 'backdrop', 'logo']) {
    const put = await api(`/iplay/api/item/${detail.id}/image/${kind}`, { method: 'PUT', body: { data: dataUrl } });
    assert.equal(put.status, 200, kind);
  }
  const custom = await json(`/iplay/api/item/${detail.id}`);
  assert.deepEqual(custom.custom, { poster: true, backdrop: true, logo: true });
  assert.equal(custom.hasBackdrop, true);
  for (const kind of ['Primary', 'Backdrop', 'Logo']) assert.equal((await api(`/Items/${detail.id}/Images/${kind}`)).status, 200, kind);
  for (const kind of ['poster', 'backdrop', 'logo']) await api(`/iplay/api/item/${detail.id}/image/${kind}`, { method: 'DELETE' });
  assert.deepEqual((await json(`/iplay/api/item/${detail.id}`)).custom, { poster: false, backdrop: false, logo: false });
  assert.equal((await api(`/Items/${detail.id}/Images/Logo`)).status, 404);
  ok('eigen poster, wallpaper en logo');

  // bibliotheek aanmaken, dubbele naam, wijzigen, verwijderen
  clip(path.join(media, 'films3', 'Extra Movie (2022)', 'Extra Movie (2022).mp4'));
  const extraPath = path.join(media, 'films3');
  const overlap = await api('/iplay/api/libraries', { method: 'POST', body: { name: 'Dubbel', kind: 'movies', paths: [path.join(media, 'films2')] } });
  assert.equal(overlap.status, 400);
  const created = await api('/iplay/api/libraries', { method: 'POST', body: { name: 'Extra', kind: 'movies', paths: [extraPath] } });
  assert.equal(created.status, 201);
  const dup = await api('/iplay/api/libraries', { method: 'POST', body: { name: 'extra', kind: 'movies', paths: [extraPath] } });
  assert.equal(dup.status, 409);
  const badPath = await api('/iplay/api/libraries', { method: 'POST', body: { name: 'Fout', kind: 'movies', paths: ['/bestaat/niet'] } });
  assert.equal(badPath.status, 400);
  const outside = await api('/iplay/api/libraries', { method: 'POST', body: { name: 'Buiten', kind: 'movies', paths: ['/etc'] } });
  assert.equal(outside.status, 400);
  const extraId = (await created.json()).id;
  let views2;
  for (let i = 0; i < 50; i++) {
    views2 = await json('/UserViews');
    if (views2.Items.length === 3) break;
    await sleep(200);
  }
  assert.equal(views2.Items.length, 3);
  for (let i = 0; i < 50; i++) {
    const inExtra = await json(`/Items?ParentId=${extraId}`);
    if (inExtra.TotalRecordCount === 1) break;
    await sleep(300);
  }
  assert.equal((await json(`/Items?ParentId=${extraId}`)).TotalRecordCount, 1);
  assert.equal((await api(`/iplay/api/libraries/${extraId}`, { method: 'PUT', body: { name: 'Extra 2' } })).status, 200);
  assert.equal((await api(`/iplay/api/libraries/${extraId}`, { method: 'DELETE' })).status, 204);
  assert.equal((await json('/UserViews')).Items.length, 2);
  assert.equal((await json('/Items?IncludeItemTypes=Movie&Recursive=true')).TotalRecordCount, 3);
  ok('bibliotheek aanmaken, wijzigen en verwijderen (andere bibliotheken blijven)');

  // gebruikers
  const me = await json('/Users/Me');
  assert.equal((await api('/iplay/api/users', { method: 'POST', body: { name: 'kim', password: 'kort' } })).status, 400);
  assert.equal((await api('/iplay/api/users', { method: 'POST', body: { name: 'kim', password: 'kim12345' } })).status, 201);
  assert.equal((await api('/iplay/api/users', { method: 'POST', body: { name: 'KIM', password: 'kim12345' } })).status, 409);
  const kimAuth = await json('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'kim', Pw: 'kim12345' } });
  assert.equal(kimAuth.User.Policy.IsAdministrator, false);
  const adminToken = token;
  token = kimAuth.AccessToken;
  assert.equal((await api('/iplay/api/status')).status, 403);
  assert.equal((await api('/UserViews')).status, 200);
  token = adminToken;
  assert.equal((await api(`/iplay/api/users/${kimAuth.User.Id}`, { method: 'PUT', body: { password: 'nieuw1234' } })).status, 200);
  assert.equal((await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'kim', Pw: 'kim12345' } })).status, 401);
  assert.equal((await api(`/iplay/api/users/${me.Id}`, { method: 'DELETE' })).status, 400);
  assert.equal((await api(`/iplay/api/users/${me.Id}`, { method: 'PUT', body: { admin: false } })).status, 400);
  assert.equal((await api(`/iplay/api/users/${kimAuth.User.Id}`, { method: 'DELETE' })).status, 204);
  ok('gebruikers: aanmaken, rechten, wachtwoord wijzigen, verwijderen');

  // instellingen
  assert.equal((await api('/iplay/api/settings', { method: 'PUT', body: { serverName: 'Thuis', scanMinutes: 15 } })).status, 200);
  assert.equal((await json('/System/Info/Public')).ServerName, 'Thuis');
  assert.equal((await api('/iplay/api/settings', { method: 'PUT', body: { scanMinutes: -3 } })).status, 400);
  ok('instellingen');

  const logs = await json('/iplay/api/log');
  assert.ok(logs.some((l) => /Bibliotheek aangemaakt/.test(l.text)));
  ok('logboek');

  // ---------- TMDB-metadata ----------

  assert.equal((await api('/iplay/api/meta/refresh', { method: 'POST', body: {} })).status, 400);
  assert.equal((await api('/iplay/api/settings', { method: 'PUT', body: { tmdbKey: 'met spatie' } })).status, 400);
  assert.equal((await api('/iplay/api/settings', { method: 'PUT', body: { tmdbKey: 'testkey' } })).status, 200);
  let st;
  for (let i = 0; i < 60; i++) {
    st = (await json('/iplay/api/status')).meta;
    if (!st.running && st.done > 0) break;
    await sleep(250);
  }
  assert.equal(st.found, 2, JSON.stringify(st));
  assert.ok(st.missing >= 1);
  ok('metadata opgehaald, slechte treffers genegeerd');

  const movies2 = await json("/Items?IncludeItemTypes=Movie&Recursive=true&Fields=Overview,Genres");
  const tf = movies2.Items.find((m) => m.Name === 'Testfilm');
  assert.ok(tf, 'Nederlandse titel van TMDB wordt getoond');
  assert.equal(tf.Overview, 'Een testfilm.');
  assert.deepEqual(tf.Genres, ['Actie']);
  assert.equal(tf.CommunityRating, 7.5);
  assert.equal(tf.ProviderIds.Tmdb, '101');
  assert.equal(movies2.Items.find((m) => m.Name === "Another Movie").Overview, undefined);
  const tmdbImg = await api(`/Items/${tf.Id}/Images/Primary`);
  assert.equal(tmdbImg.status, 200);
  assert.equal(tmdbImg.headers.get('content-type'), 'image/jpeg');
  assert.equal((await api(`/Items/${tf.Id}/Images/Backdrop`)).status, 200);
  const show = (await json('/Items?IncludeItemTypes=Series&Recursive=true')).Items[0];
  assert.equal(show.Overview, 'Een testserie.');
  assert.ok(show.ImageTags.Primary);
  ok('metadata en poster zichtbaar in de Jellyfin-API');

  const before = tmdbCalls.length;
  await api('/iplay/api/scan', { method: 'POST' });
  await sleep(2500);
  assert.ok(tmdbCalls.slice(before).filter((c) => c.startsWith('/search/')).length === 0, 'al bekende titels worden niet opnieuw opgezocht');
  ok('geen dubbele zoekopdrachten');

  // ---------- Informatie en titelvoorkeur ----------

  const filmsLib = (await json('/iplay/api/status')).libraries.find((l) => l.name === 'Films');
  assert.equal(filmsLib.meta, 'tmdb');
  const byId = async () => Object.fromEntries((await json('/Items?IncludeItemTypes=Movie&Recursive=true')).Items.map((m) => [m.Path.split('/').pop().split('.')[0], m]));
  let all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Testfilm');
  assert.equal(all['Test Film (2020)'].Overview, 'Een testfilm.');
  ok('TMDB: Nederlandse titel en samenvatting');

  assert.equal((await api('/iplay/api/settings', { method: 'PUT', body: { titleMode: 'frans' } })).status, 400);
  await api('/iplay/api/settings', { method: 'PUT', body: { titleMode: 'original' } });
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Test Film');
  await api('/iplay/api/settings', { method: 'PUT', body: { titleMode: 'nl' } });
  ok('algemene titelvoorkeur');

  // titelvoorkeur per bibliotheek
  const libBody = (extra) => ({ method: 'PUT', body: { name: 'Films', kind: 'movies', paths: filmsLib.paths, ...extra } });
  assert.equal((await api(`/iplay/api/libraries/${filmsLib.id}`, libBody({ titleMode: 'file' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Test Film');
  assert.equal((await api(`/iplay/api/libraries/${filmsLib.id}`, libBody({ titleMode: 'frans' }))).status, 400);
  assert.equal((await api(`/iplay/api/libraries/${filmsLib.id}`, libBody({ titleMode: 'nl' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Testfilm');
  ok('titelvoorkeur per bibliotheek');

  assert.equal((await json('/iplay/api/items?type=Movie&q=Testfilm')).total, 1);
  assert.equal((await json('/iplay/api/items?type=Movie&q=Test Film')).total, 1);
  ok('zoeken op Nederlandse titel en bestandsnaam');

  // informatie uit: geen TMDB-gegevens
  assert.equal((await api(`/iplay/api/libraries/${filmsLib.id}`, libBody({ meta: 'off' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Test Film');
  assert.equal(all['Test Film (2020)'].Overview, undefined);
  assert.equal((await api(`/Items/${all['Test Film (2020)'].Id}/Images/Backdrop`)).status, 404);
  assert.equal((await api(`/iplay/api/libraries/${filmsLib.id}`, libBody({ meta: 'raar' }))).status, 400);
  assert.equal((await api(`/iplay/api/libraries/${filmsLib.id}`, libBody({ meta: 'tmdb' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Testfilm');
  ok('informatie uit en weer aan');

  {
  // Compatibiliteit met apps: genres, zoeken, hoofdstukken, ondertitelbestanden en omzetten
  const filmList = (await json('/Items?IncludeItemTypes=Movie&Recursive=true')).Items;
  const tfm = filmList.find((m) => m.Path.includes('Test Film'));
  const amv = filmList.find((m) => m.Path.includes('Another'));
  const genres = await json('/Genres?IncludeItemTypes=Movie');
  assert.ok(genres.Items.some((g) => g.Name === 'Actie' && g.Type === 'Genre'));
  const actie = genres.Items.find((g) => g.Name === 'Actie');
  assert.equal((await json(`/Items?Recursive=true&GenreIds=${actie.Id}&IncludeItemTypes=Movie`)).TotalRecordCount, 1);
  assert.equal((await json('/Items?Recursive=true&Genres=Actie&IncludeItemTypes=Movie')).Items[0].Name, 'Testfilm');
  assert.deepEqual((await json('/Items/Filters?IncludeItemTypes=Movie')).Genres, ['Actie']);
  assert.equal((await json('/Persons')).TotalRecordCount, 0);
  ok('genres en filters');
  const hints = await json('/Search/Hints?searchTerm=testfilm');
  assert.equal(hints.SearchHints[0].Name, 'Testfilm');
  assert.equal((await json('/LiveTv/Info')).IsEnabled, false);
  ok('zoekhints en lege onderdelen');
  const full = await json(`/Items/${amv.Id}`);
  assert.deepEqual(full.Chapters.map((c) => c.Name), ['Begin', 'Slot']);
  assert.equal(full.Chapters[1].StartPositionTicks, 20_000_000);
  ok('hoofdstukken');
  const tfFull = await json(`/Items/${tfm.Id}`);
  const ext = tfFull.MediaStreams.find((x) => x.IsExternal);
  assert.equal(ext.Language, 'dut');
  const vtt = await (await api(ext.DeliveryUrl.replace('.srt', '.vtt'))).text();
  assert.ok(vtt.startsWith('WEBVTT') && vtt.includes('Hallo'), 'ondertitel: ' + vtt + ext.DeliveryUrl);
  ok('ondertitelbestand naast de film');
  const pb = (profile) => json(`/Items/${tfm.Id}/PlaybackInfo`, { method: 'POST', body: profile });
  assert.equal((await pb({})).MediaSources[0].SupportsDirectPlay, true);
  assert.equal((await pb({ DeviceProfile: { DirectPlayProfiles: [{ Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' }] } })).MediaSources[0].SupportsDirectPlay, true);
  const tr = (await pb({ DeviceProfile: { DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv', VideoCodec: 'hevc' }] } })).MediaSources[0];
  assert.equal(tr.SupportsDirectPlay, false);
  const master = await (await api(tr.TranscodingUrl)).text();
  assert.ok(master.includes('main.m3u8'));
  const main = await (await api(`/Videos/${tfm.Id}/${master.split('\n').find((l) => l.startsWith('main.m3u8'))}`)).text();
  assert.ok(main.includes('#EXT-X-ENDLIST') && main.includes('hls1/main/0.mp4'));
  const seg = (u) => api(`/Videos/${tfm.Id}/${u}`);
  const initRes = await seg(main.match(/URI="([^"]+)"/)[1]);
  assert.equal(initRes.status, 200);
  const first = await seg(main.split('\n').find((l) => l.startsWith('hls1/main/0.mp4')));
  assert.equal(first.status, 200);
  assert.ok((await first.arrayBuffer()).byteLength > 1000);
  ok('omzetten voor apps die het bestand niet aankunnen');
  }

  console.log(`\n${passed} controles geslaagd`);
} catch (e) {
  console.error('\nMISLUKT:', e.message);
  console.error('--- serverlog ---\n' + log);
  process.exitCode = 1;
} finally {
  tmdbMock.close();
  server.kill();
  fs.rmSync(root, { recursive: true, force: true });
}
