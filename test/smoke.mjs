// Rooktest: maakt kleine testbestanden, start de server en controleert de belangrijkste API-aanroepen.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-test-'));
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

// Testbestanden voor intro en aftiteling (voor de start van de server, want het maken duurt even)
const extra = path.join(media, 'extra');
const chaptered = (file, seconds, chaps) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const meta = path.join(root, 'meta.txt');
  fs.writeFileSync(meta, ';FFMETADATA1\n' + chaps.map(([a, b, t]) => `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${a * 1000}\nEND=${b * 1000}\ntitle=${t}\n`).join(''));
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=320x180:rate=25:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-i', meta, '-map_metadata', '2', '-shortest', '-c:v', 'libx264', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
};
// 40 s beeld, dan 20 s zwart met witte balkjes: een aftiteling op zwart
const blackEnd = path.join(extra, 'Films', 'Zwart Einde (2022)', 'Zwart Einde (2022).mp4');
fs.mkdirSync(path.dirname(blackEnd), { recursive: true });
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25:duration=40',
  '-f', 'lavfi', '-i', 'color=c=black:size=320x180:rate=25:duration=20,drawbox=x=100:y=60:w=120:h=6:color=white:t=fill,drawbox=x=100:y=100:w=80:h=6:color=white:t=fill',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=60', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a',
  '-c:v', 'libx264', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', blackEnd]);
// een donkere scène midden in het laatste stuk is geen aftiteling: daarna is het beeld weer normaal
const darkMiddle = path.join(extra, 'Films', 'Donker Midden (2023)', 'Donker Midden (2023).mp4');
fs.mkdirSync(path.dirname(darkMiddle), { recursive: true });
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25:duration=30', '-f', 'lavfi', '-i', 'color=c=black:size=320x180:rate=25:duration=10',
  '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=60', '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]', '-map', '[v]', '-map', '3:a',
  '-c:v', 'libx264', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', darkMiddle]);
chaptered(path.join(extra, 'Films', 'Met Hoofdstuk (2021)', 'Met Hoofdstuk (2021).mp4'), 60, [[0, 45, 'Film'], [45, 60, 'End Credits']]);
chaptered(path.join(extra, 'Series', 'Extra Show (2020)', 'Season 01', 'Extra Show S01E01.mp4'), 20, [[0, 3, 'Begin'], [3, 10, 'Intro'], [10, 20, 'Verhaal']]);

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
  env: { ...process.env, TMDB_BASE: `http://127.0.0.1:${tmdbPort}`, TMDB_IMAGE_BASE: `http://127.0.0.1:${tmdbPort}`, BROWSE_ROOTS: media, PORT: String(port), DATA_DIR: data },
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
  assert.equal(pub.ServerName, 'CUE');
  assert.match(pub.Id, /^[0-9a-f]{32}$/);
  ok('System/Info/Public');

  assert.equal((await api('/Users/Me')).status, 401);
  ok('zonder token geen toegang');

  assert.equal((await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'fout' } })).status, 401);
  // Eerste gebruik: de eerste beheerder maken kan alleen zolang er nog geen gebruiker is
  assert.deepEqual(await json('/cue/api/setup'), { needed: true });
  assert.equal((await api('/cue/api/setup', { method: 'POST', body: { name: 'job', password: 'kort' } })).status, 400);
  assert.equal((await api('/cue/api/setup', { method: 'POST', body: { name: '', password: 'geheim12' } })).status, 400);
  assert.equal((await api('/cue/api/setup', { method: 'POST', body: { name: 'job', password: 'geheim12' } })).status, 201);
  assert.equal((await api('/cue/api/setup', { method: 'POST', body: { name: 'ander', password: 'geheim123' } })).status, 403);
  assert.deepEqual(await json('/cue/api/setup'), { needed: false });
  ok('eerste gebruik: beheerder maken, daarna dicht');

  const auth = await json('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'geheim12' } });
  assert.ok(auth.AccessToken);
  token = auth.AccessToken;
  assert.equal(auth.User.Policy.IsAdministrator, true);
  ok('inloggen');

  // De rest van de wizard: bibliotheken en afronden, met de gewone beheerroutes
  assert.equal((await json('/cue/api/status')).setupDone, false);
  assert.equal((await api('/cue/api/setup/done', { method: 'POST', body: {} })).status, 200);
  assert.equal((await json('/cue/api/status')).setupDone, true);
  for (const [name, kind, paths] of [['Films', 'movies', ['films', 'films2']], ['Series', 'tvshows', ['series']]]) {
    const r = await api('/cue/api/libraries', { method: 'POST', body: { name, kind, paths: paths.map((p) => path.join(media, p)) } });
    assert.equal(r.status, 201);
  }
  ok('wizard: bibliotheken maken en afronden');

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

  // Zonder beeld claimt een aflevering geen afbeelding en geeft de server 404, zoals Jellyfin: de app toont een lege tegel
  {
    assert.deepEqual(eps.Items[0].ImageTags, {});
    const r = await fetch(`${base}/Items/${eps.Items[0].Id}/Images/Primary`);
    assert.equal(r.status, 404);
    ok('aflevering zonder beeld: geen afbeelding, 404');
  }

  const film = movies.Items.find((m) => m.Name === 'Test Film');
  assert.ok(film.RunTimeTicks > 30_000_000);
  assert.ok(film.MediaSources[0].MediaStreams.some((s) => s.Type === 'Video' && s.Width === 320));
  assert.ok(film.MediaSources[0].MediaStreams.some((s) => s.Type === 'Audio'));
  ok('ffprobe-gegevens (duur, video en audio)');

  const info = await json(`/Items/${film.Id}/PlaybackInfo`, { method: 'POST', body: {} });
  assert.equal(info.MediaSources[0].SupportsDirectPlay, true);
  ok('PlaybackInfo');
  assert.equal((await (await api('/Playback/BitrateTest?Size=5000')).arrayBuffer()).byteLength, 5000);
  ok('bandbreedtetest');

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
  assert.equal(img.status, 404);
  assert.deepEqual((await json(`/Items/${film.Id}`)).ImageTags, {});
  ok('film zonder poster: geen afbeelding, 404');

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
  assert.match(html, /<title>CUE<\/title>/);
  // Elk onderdeel van de webbeheer (ES-modules) moet te laden zijn
  for (const f of fs.readdirSync(new URL('../src/web/', import.meta.url)).filter((n) => n.endsWith('.js'))) {
    const r = await fetch(`${base}/ui/${f}`);
    assert.equal(r.status, 200, f);
    assert.match(r.headers.get('content-type'), /javascript/);
  }
  assert.equal((await fetch(base + '/ui/..%2fserver.js')).status, 404);
  ok('web-UI wordt geserveerd, geen toegang buiten de map');

  const status = await json('/cue/api/status');
  assert.equal(status.counts.movies, 3);
  assert.equal(status.counts.series, 1);
  assert.equal(status.counts.episodes, 3);
  assert.equal(status.libraries.length, 2);
  assert.equal(status.libraries.find((l) => l.name === 'Films').paths.length, 2);
  ok('status met aantallen en bibliotheken');

  const fsList = await json(`/cue/api/fs?path=${encodeURIComponent(media)}`);
  assert.ok(['films', 'films2', 'series'].every((n) => fsList.dirs.some((d) => d.name === n)));
  assert.equal(fsList.parent, null);
  assert.equal((await api(`/cue/api/fs?path=${encodeURIComponent('/etc')}`)).status, 403);
  const sub = await json(`/cue/api/fs?path=${encodeURIComponent(path.join(media, 'films'))}`);
  assert.equal(sub.videos, 1);
  assert.equal(sub.parent, media);
  ok('mapkiezer blijft binnen het bereik');

  const rows = await json(`/cue/api/items?library=${film.Id ? status.libraries.find((l) => l.name === 'Films').id : ''}&type=Movie&sort=name`);
  assert.equal(rows.total, 3);
  assert.equal(rows.items[0].name, 'Another Movie');
  assert.equal(rows.items[0].height, 180);
  ok('items voor de tabel');

  const detail = await json(`/cue/api/item/${rows.items[0].id}`);
  assert.ok(detail.streams.length >= 2);
  ok('itemdetails met sporen');

  const home = await json('/cue/api/home');
  assert.ok(Array.isArray(home.rows) && home.rows.every((r) => r.title && r.items.length));
  assert.ok(home.rows.some((r) => r.title === 'Nieuwe films'));
  ok('startpagina met rijen');

  // gezien en niet gezien: film, serie en seizoen
  await api(`/UserPlayedItems/${detail.id}`, { method: 'POST' });
  assert.equal((await json(`/cue/api/item/${detail.id}`)).resume.played, true);
  await api(`/UserPlayedItems/${detail.id}`, { method: 'DELETE' });
  assert.equal((await json(`/cue/api/item/${detail.id}`)).resume.played, false);
  const seasonList = await json(`/cue/api/series/${showId}/episodes`);
  assert.ok(seasonList.seasons.every((x) => x.id));
  await api(`/UserPlayedItems/${seasonList.seasons[0].id}`, { method: 'POST' });
  const afterMark = await json(`/cue/api/series/${showId}/episodes`);
  assert.ok(afterMark.seasons[0].episodes.every((e) => e.played) && !afterMark.seasons[1].episodes.some((e) => e.played));
  assert.equal((await json(`/cue/api/item/${showId}`)).resume.played, false);

  // een aflevering die al bij Verder kijken staat, staat niet ook nog bij Volgende aflevering
  const upNext = (await json('/Shows/NextUp')).Items[0];
  assert.ok(upNext);
  await api('/Sessions/Playing/Progress', { method: 'POST', body: { ItemId: upNext.Id, PositionTicks: 10_000_000 } });
  const homeRows = (await json('/cue/api/home')).rows;
  assert.ok(homeRows.find((r) => r.title === 'Verder kijken').items.some((x) => x.id === upNext.Id));
  assert.ok(!(homeRows.find((r) => r.title === 'Volgende aflevering')?.items || []).some((x) => x.id === upNext.Id));
  assert.ok((await json('/Shows/NextUp')).Items.some((x) => x.Id === upNext.Id));
  assert.ok(!(await json('/Shows/NextUp?enableResumable=false')).Items.some((x) => x.Id === upNext.Id));
  await api(`/UserPlayedItems/${upNext.Id}`, { method: 'POST' });
  await api(`/UserPlayedItems/${upNext.Id}`, { method: 'DELETE' });
  ok('Verder kijken en Volgende aflevering overlappen niet');

  await api(`/UserPlayedItems/${showId}`, { method: 'POST' });
  assert.equal((await json(`/cue/api/item/${showId}`)).resume.played, true);
  await api(`/UserPlayedItems/${showId}`, { method: 'DELETE' });
  assert.equal((await json(`/cue/api/item/${showId}`)).resume.played, false);
  ok('gezien en niet gezien');

  // favorieten, filters, opruimen en gebruikers
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'POST' });
  assert.equal((await json(`/cue/api/item/${detail.id}`)).favorite, true);
  const favs = await json(`/cue/api/items?type=Movie&filter=favorite`);
  assert.deepEqual(favs.items.map((x) => x.id), [detail.id]);
  assert.equal(favs.items[0].favorite, true);
  assert.ok((await json('/cue/api/home')).rows.some((r) => r.title === 'Favorieten'));
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'DELETE' });
  assert.equal((await json(`/cue/api/items?type=Movie&filter=favorite`)).total, 0);
  const notSeen = await json(`/cue/api/items?library=${status.libraries.find((l) => l.name === 'Films').id}&type=Movie&filter=unplayed`);
  const seenList = await json(`/cue/api/items?library=${status.libraries.find((l) => l.name === 'Films').id}&type=Movie&filter=played`);
  assert.equal(notSeen.total + seenList.total, rows.total);
  const facets = await json(`/cue/api/facets?library=${status.libraries.find((l) => l.name === 'Films').id}&type=Movie`);
  assert.ok(Array.isArray(facets.genres) && Array.isArray(facets.decades));
  const maint = await json('/cue/api/maintenance');
  assert.ok(Array.isArray(maint.duplicates) && Array.isArray(maint.never));
  const person = await json('/cue/api/person?id=0&name=Niemand');
  assert.equal(person.items.length, 0);
  assert.equal((await api(`/UserPlayedItems/${detail.id}`, { method: 'POST' })).status, 200);
  assert.equal((await api(`/UserPlayedItems/${detail.id}`, { method: 'DELETE' })).status, 200);
  ok('favorieten, filters, opruimen en gezien-markering');

  // zoeken en back-up
  const found = await json(`/cue/api/search?q=${encodeURIComponent(detail.name.slice(0, 4))}`);
  assert.ok(found.items.some((x) => x.id === detail.id));
  assert.deepEqual((await json('/cue/api/search?q=a')).items, []);
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'POST' });
  const backup = await json('/cue/api/backup');
  assert.equal(backup.app, 'cue');
  assert.ok(backup.userdata.some((d) => d.favorite === 1));
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'DELETE' });
  const restored = await api('/cue/api/restore', { method: 'POST', body: backup });
  assert.ok((await restored.json()).status >= 1);
  assert.equal((await json(`/cue/api/item/${detail.id}`)).favorite, true);
  assert.equal((await api('/cue/api/restore', { method: 'POST', body: { nope: 1 } })).status, 400);
  await api(`/UserFavoriteItems/${detail.id}`, { method: 'DELETE' });
  ok('zoeken en back-up');

  // eigen poster, wallpaper en logo per titel
  const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(jpg).toString('base64')}`;
  for (const kind of ['poster', 'backdrop', 'logo']) {
    const put = await api(`/cue/api/item/${detail.id}/image/${kind}`, { method: 'PUT', body: { data: dataUrl } });
    assert.equal(put.status, 200, kind);
  }
  const custom = await json(`/cue/api/item/${detail.id}`);
  assert.deepEqual(custom.custom, { poster: true, backdrop: true, logo: true });
  assert.equal(custom.hasBackdrop, true);
  for (const kind of ['Primary', 'Backdrop', 'Logo']) assert.equal((await api(`/Items/${detail.id}/Images/${kind}`)).status, 200, kind);
  for (const kind of ['poster', 'backdrop', 'logo']) await api(`/cue/api/item/${detail.id}/image/${kind}`, { method: 'DELETE' });
  assert.deepEqual((await json(`/cue/api/item/${detail.id}`)).custom, { poster: false, backdrop: false, logo: false });
  assert.equal((await api(`/Items/${detail.id}/Images/Logo`)).status, 404);
  ok('eigen poster, wallpaper en logo');

  // bibliotheek aanmaken, dubbele naam, wijzigen, verwijderen
  clip(path.join(media, 'films3', 'Extra Movie (2022)', 'Extra Movie (2022).mp4'));
  const extraPath = path.join(media, 'films3');
  const overlap = await api('/cue/api/libraries', { method: 'POST', body: { name: 'Dubbel', kind: 'movies', paths: [path.join(media, 'films2')] } });
  assert.equal(overlap.status, 400);
  const created = await api('/cue/api/libraries', { method: 'POST', body: { name: 'Extra', kind: 'movies', paths: [extraPath] } });
  assert.equal(created.status, 201);
  const dup = await api('/cue/api/libraries', { method: 'POST', body: { name: 'extra', kind: 'movies', paths: [extraPath] } });
  assert.equal(dup.status, 409);
  const badPath = await api('/cue/api/libraries', { method: 'POST', body: { name: 'Fout', kind: 'movies', paths: ['/bestaat/niet'] } });
  assert.equal(badPath.status, 400);
  const outside = await api('/cue/api/libraries', { method: 'POST', body: { name: 'Buiten', kind: 'movies', paths: ['/etc'] } });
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
  assert.equal((await api(`/cue/api/libraries/${extraId}`, { method: 'PUT', body: { name: 'Extra 2' } })).status, 200);
  assert.equal((await api(`/cue/api/libraries/${extraId}`, { method: 'DELETE' })).status, 204);
  assert.equal((await json('/UserViews')).Items.length, 2);
  assert.equal((await json('/Items?IncludeItemTypes=Movie&Recursive=true')).TotalRecordCount, 3);
  ok('bibliotheek aanmaken, wijzigen en verwijderen (andere bibliotheken blijven)');

  // inloggen
  assert.equal((await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'admin', Pw: 'fout' } })).status, 401);
  ok('inloggen met verkeerd wachtwoord wordt geweigerd');

  // wachtwoord wijzigen
  const pw = (current, next) => api('/cue/api/password', { method: 'POST', body: { current, next } });
  assert.equal((await pw('fout', 'nieuwgeheim1')).status, 400);
  assert.equal((await pw('geheim12', 'kort')).status, 400);
  const other = (await json('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'geheim12' } })).AccessToken;
  assert.equal((await pw('geheim12', 'nieuwgeheim1')).status, 200);
  assert.equal((await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'geheim12' } })).status, 401);
  assert.ok((await json('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'nieuwgeheim1' } })).AccessToken);
  assert.equal((await api('/Users/Me', { headers: { 'X-Emby-Token': other, 'X-Emby-Authorization': AUTH } })).status, 401);
  assert.equal((await pw('nieuwgeheim1', 'geheim123')).status, 200);
  ok('wachtwoord wijzigen: controle, melding bij fout, andere sessies afgemeld');

  // instellingen
  assert.equal((await api('/cue/api/settings', { method: 'PUT', body: { serverName: 'Thuis' } })).status, 200);
  assert.equal((await json('/System/Info/Public')).ServerName, 'Thuis');
  ok('instellingen');

  // API-sleutels voor andere apps (zoals Recomedia): één keer zichtbaar, werken als de beheerder, in te trekken
  {
    assert.equal((await api('/cue/api/keys', { method: 'POST', body: { name: '' } })).status, 400);
    const made = await json('/cue/api/keys', { method: 'POST', body: { name: 'Recomedia' } });
    assert.match(made.key, /^[0-9a-f]{32}$/);
    const asKey = (p, how = 'header') => fetch(base + p + (how === 'query' ? `${p.includes('?') ? '&' : '?'}api_key=${made.key}` : ''), { headers: how === 'header' ? { 'X-Emby-Token': made.key } : {} });
    assert.equal((await asKey('/Items?Recursive=true&IncludeItemTypes=Movie,Series&Fields=ProviderIds&StartIndex=0&Limit=2000')).status, 200);
    assert.equal((await asKey('/Items?Recursive=true', 'query')).status, 200);
    assert.equal((await asKey('/cue/api/status')).status, 200);
    assert.equal((await fetch(base + '/Items?Recursive=true', { headers: { 'X-Emby-Token': 'a'.repeat(32) } })).status, 401);
    const listed = await json('/cue/api/keys');
    assert.equal(listed.length, 1);
    assert.equal(listed[0].name, 'Recomedia');
    assert.ok(listed[0].lastUsed);
    assert.ok(!JSON.stringify(listed).includes(made.key), 'de sleutel zelf wordt niet opnieuw getoond');
    assert.equal((await api(`/cue/api/keys/${made.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await asKey('/Items?Recursive=true')).status, 401);
    assert.equal((await api(`/cue/api/keys/${made.id}`, { method: 'DELETE' })).status, 404);
    ok('API-sleutels: aanmaken, gebruiken, intrekken');
  }

  // activiteit: wat wordt waar en hoe afgespeeld (alleen beheerder; verdwijnt bij stoppen)
  {
    const first = (await json('/Items?Recursive=true&IncludeItemTypes=Movie&Limit=1')).Items[0];
    const dev = { 'X-Emby-Authorization': `${AUTH.replace('t1', 'act1')}, Token="${token}"` };
    const send = (path, body) => api(path, { method: 'POST', headers: dev, body });
    await send('/Sessions/Playing/Progress', { ItemId: first.Id, PositionTicks: 10_000_000, PlayMethod: 'DirectPlay', IsPaused: true });
    const list = await json('/cue/api/activity');
    const mine = list.find((x) => x.item.id === first.Id);
    assert.ok(mine, 'sessie staat in de lijst');
    assert.equal(mine.method, 'DirectPlay');
    assert.equal(mine.paused, true);
    assert.equal(mine.position, 1);
    assert.equal(mine.device, 'Test');
    await send('/Sessions/Playing/Stopped', { ItemId: first.Id, PositionTicks: 10_000_000 });
    assert.ok(!(await json('/cue/api/activity')).some((x) => x.item.id === first.Id), 'gestopt verdwijnt');
    ok('activiteit: tonen en verdwijnen');
  }

  // Quick Connect: app vraagt een code, een ingelogd apparaat keurt die goed, de app logt in
  {
    assert.equal(await json('/QuickConnect/Enabled'), true);
    const start = await json('/QuickConnect/Initiate', { method: 'POST', headers: { 'X-Emby-Authorization': AUTH.replace('t1', 'qc1') } });
    assert.match(start.Code, /^\d{6}$/);
    assert.equal(start.Authenticated, false);
    const state = (await json(`/QuickConnect/Connect?secret=${start.Secret}`));
    assert.equal(state.Authenticated, false);
    const early = await api('/Users/AuthenticateWithQuickConnect', { method: 'POST', body: { Secret: start.Secret } });
    assert.equal(early.status, 401, 'zonder goedkeuring geen toegang');
    assert.equal((await api('/QuickConnect/Authorize?code=000000x', { method: 'POST' })).status, 404);
    assert.equal(await json(`/QuickConnect/Authorize?code=${start.Code}`, { method: 'POST' }), true);
    assert.equal((await json(`/QuickConnect/Connect?secret=${start.Secret}`)).Authenticated, true);
    const done = await json('/Users/AuthenticateWithQuickConnect', { method: 'POST', body: { Secret: start.Secret } });
    assert.ok(done.AccessToken && done.User?.Name);
    assert.equal((await fetch(base + '/Items?Recursive=true&Limit=1', { headers: { 'X-Emby-Token': done.AccessToken } })).status, 200);
    assert.equal((await api('/Users/AuthenticateWithQuickConnect', { method: 'POST', body: { Secret: start.Secret } })).status, 401, 'een geheim werkt één keer');
    assert.equal((await fetch(base + `/QuickConnect/Connect?secret=${'a'.repeat(32)}`)).status, 404);
    ok('Quick Connect: code, goedkeuren, inloggen, één keer geldig');
  }

  // WebSocket: KeepAlive, melding bij gewijzigde kijkgegevens, stopopdracht vanuit Activiteit, geen toegang zonder token
  {
    const movie = (await json('/Items?Recursive=true&IncludeItemTypes=Movie&Limit=1')).Items[0];
    const ws = new WebSocket(`${base.replace('http', 'ws')}/socket?api_key=${token}&deviceId=t1`);
    const msgs = [];
    ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const until = async (type) => { for (let i = 0; i < 40 && !msgs.some((m) => m.MessageType === type); i++) await sleep(100); return msgs.find((m) => m.MessageType === type); };
    assert.equal((await until('ForceKeepAlive')).Data, 60);
    ws.send(JSON.stringify({ MessageType: 'KeepAlive' }));
    assert.ok(await until('KeepAlive'));
    await api(`/UserFavoriteItems/${movie.Id}`, { method: 'POST' });
    const changed = await until('UserDataChanged');
    assert.ok(changed.Data.UserDataList.some((d) => d.ItemId === movie.Id && d.IsFavorite));
    await api(`/UserFavoriteItems/${movie.Id}`, { method: 'DELETE' });
    await api('/Sessions/Playing', { method: 'POST', body: { ItemId: movie.Id, PositionTicks: 0, PlayMethod: 'DirectPlay' } });
    const act = (await json('/cue/api/activity')).find((a) => a.item.id === movie.Id);
    assert.equal(act.canStop, true);
    assert.equal((await api('/cue/api/activity/stop', { method: 'POST', body: { id: act.id } })).status, 204);
    assert.equal((await until('Playstate')).Data.Command, 'Stop');
    await api('/Sessions/Playing/Stopped', { method: 'POST', body: { ItemId: movie.Id, PositionTicks: 0 } });
    ws.close();
    const bad = new WebSocket(`${base.replace('http', 'ws')}/socket?api_key=fout`);
    assert.equal(await new Promise((r) => { bad.onopen = () => r('open'); bad.onerror = () => r('geweigerd'); }), 'geweigerd');
    ok('WebSocket: KeepAlive, UserDataChanged, stoppen vanuit Activiteit, token verplicht');
  }

  // geplande taken: standaard, wijzigen en controleren
  {
    const sched = async () => Object.fromEntries((await json('/cue/api/tasks')).tasks.map((t) => [t.id, t.schedule]));
    assert.deepEqual(await sched(), { scan: { type: 'interval', minutes: 30 }, meta: { type: 'afterScan' }, intro: { type: 'daily', time: '03:00' }, credits: { type: 'daily', time: '03:30' } });
    const put = (id, body) => api(`/cue/api/tasks/${id}/schedule`, { method: 'PUT', body });
    assert.equal((await put('scan', { type: 'afterScan' })).status, 400); // de scan kan niet op zichzelf wachten
    assert.equal((await put('scan', { type: 'interval', minutes: 0 })).status, 400);
    assert.equal((await put('intro', { type: 'daily', time: '25:00' })).status, 400);
    assert.equal((await put('intro', { type: 'nu' })).status, 400);
    assert.equal((await put('onbekend', { type: 'off' })).status, 404);
    assert.equal((await api('/cue/api/tasks/onbekend/run', { method: 'POST', body: {} })).status, 404);
    assert.equal((await put('intro', { type: 'daily', time: '04:30' })).status, 200);
    assert.equal((await put('scan', { type: 'off' })).status, 200);
    assert.deepEqual(await sched(), { scan: { type: 'off' }, meta: { type: 'afterScan' }, intro: { type: 'daily', time: '04:30' }, credits: { type: 'daily', time: '03:30' } });
    // Een oude back-up met scaninterval en intro-schakelaar wordt omgezet
    const old = await json('/cue/api/backup');
    old.settings = { scanMinutes: 45, introAuto: '0' };
    assert.equal((await api('/cue/api/restore', { method: 'POST', body: old })).status, 200);
    assert.deepEqual(await sched(), { scan: { type: 'interval', minutes: 45 }, meta: { type: 'afterScan' }, intro: { type: 'off' }, credits: { type: 'daily', time: '03:30' } });
    // Een back-up in het nieuwe formaat zet de moment per taak terug
    old.settings = { serverName: 'Thuis', tasks: { scan: { type: 'interval', minutes: 30 }, intro: { type: 'daily', time: '03:00' } } };
    assert.equal((await api('/cue/api/restore', { method: 'POST', body: old })).status, 200);
    assert.deepEqual(await sched(), { scan: { type: 'interval', minutes: 30 }, meta: { type: 'afterScan' }, intro: { type: 'daily', time: '03:00' }, credits: { type: 'daily', time: '03:30' } });
    ok('geplande taken: standaard, controle, back-up');
  }

  const logs = await json('/cue/api/log');
  assert.ok(logs.some((l) => /Bibliotheek aangemaakt/.test(l.text)));
  ok('logboek');

  // ---------- TMDB-metadata ----------

  assert.equal((await api('/cue/api/meta/refresh', { method: 'POST', body: {} })).status, 400);
  assert.equal((await api('/cue/api/settings', { method: 'PUT', body: { tmdbKey: 'met spatie' } })).status, 400);
  assert.equal((await api('/cue/api/settings', { method: 'PUT', body: { tmdbKey: 'testkey' } })).status, 200);
  let st;
  for (let i = 0; i < 60; i++) {
    st = (await json('/cue/api/status')).meta;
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

  // collecties (BoxSets): films met dezelfde TMDB-collectie, afgeleid uit de films zelf
  assert.equal((await json('/UserViews')).Items.some((v) => v.CollectionType === 'boxsets'), false);
  const tdb = new DatabaseSync(path.join(data, 'cue.db'));
  const saved = tdb.prepare("SELECT id, extra FROM items WHERE type = 'Movie'").all();
  for (const r of saved) tdb.prepare('UPDATE items SET extra = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(r.extra || '{}'), collection: { id: 555, name: 'Test Collectie' } }), r.id);
  const viewsNow = (await json('/UserViews')).Items;
  const boxView = viewsNow.find((v) => v.CollectionType === 'boxsets');
  assert.ok(boxView);
  const boxes = await json(`/Items?ParentId=${boxView.Id}`);
  assert.equal(boxes.TotalRecordCount, 1);
  assert.equal(boxes.Items[0].Type, 'BoxSet');
  assert.equal(boxes.Items[0].ChildCount, saved.length);
  assert.equal((await json('/Items?IncludeItemTypes=BoxSet&Recursive=true')).TotalRecordCount, 1);
  const kids = await json(`/Items?ParentId=${boxes.Items[0].Id}`);
  assert.equal(kids.TotalRecordCount, saved.length);
  assert.ok(kids.Items.every((i) => i.Type === 'Movie'));
  assert.equal((await json(`/Items/${boxes.Items[0].Id}`)).Name, 'Test Collectie');
  assert.equal((await api(`/Items/${boxes.Items[0].Id}/Images/Primary`)).status, 200);
  // Collecties in de webapp: films uit dezelfde reeks, vanaf twee
  {
    const cols = await json('/cue/api/collections');
    assert.ok(cols.length > 0);
    for (const b of cols) {
      assert.ok(b.count >= 2);
      const d = await json(`/cue/api/collection/${b.id}`);
      assert.equal(d.items.length, b.count);
    }
    assert.equal((await api(`/cue/api/collection/${'0'.repeat(32)}`)).status, 404);
    ok(`collecties in de webapp (${cols.length})`);
  }
  for (const r of saved) tdb.prepare('UPDATE items SET extra = ? WHERE id = ?').run(r.extra, r.id);
  tdb.close();
  assert.equal((await json('/UserViews')).Items.some((v) => v.CollectionType === 'boxsets'), false);
  ok('collecties: eigen weergave, BoxSets met films, poster, verdwijnt zonder reeks');

  const before = tmdbCalls.length;
  await api('/cue/api/scan', { method: 'POST' });
  await sleep(2500);
  assert.ok(tmdbCalls.slice(before).filter((c) => c.startsWith('/search/')).length === 0, 'al bekende titels worden niet opnieuw opgezocht');
  ok('geen dubbele zoekopdrachten');

  // ---------- Informatie en titelvoorkeur ----------

  const filmsLib = (await json('/cue/api/status')).libraries.find((l) => l.name === 'Films');
  assert.equal(filmsLib.meta, 'tmdb');
  const byId = async () => Object.fromEntries((await json('/Items?IncludeItemTypes=Movie&Recursive=true')).Items.map((m) => [m.Path.split('/').pop().split('.')[0], m]));
  let all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Testfilm');
  assert.equal(all['Test Film (2020)'].Overview, 'Een testfilm.');
  ok('TMDB: Nederlandse titel en samenvatting');

  // titelvoorkeur per bibliotheek
  const libBody = (extra) => ({ method: 'PUT', body: { name: 'Films', kind: 'movies', paths: filmsLib.paths, ...extra } });
  assert.equal((await api(`/cue/api/libraries/${filmsLib.id}`, libBody({ titleMode: 'file' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Test Film');
  assert.equal((await api(`/cue/api/libraries/${filmsLib.id}`, libBody({ titleMode: 'frans' }))).status, 400);
  assert.equal((await api(`/cue/api/libraries/${filmsLib.id}`, libBody({ titleMode: 'nl' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Testfilm');
  ok('titelvoorkeur per bibliotheek');

  assert.equal((await json('/cue/api/items?type=Movie&q=Testfilm')).total, 1);
  assert.equal((await json('/cue/api/items?type=Movie&q=Test Film')).total, 1);
  ok('zoeken op Nederlandse titel en bestandsnaam');

  // informatie uit: geen TMDB-gegevens
  assert.equal((await api(`/cue/api/libraries/${filmsLib.id}`, libBody({ meta: 'off' }))).status, 200);
  all = await byId();
  assert.equal(all['Test Film (2020)'].Name, 'Test Film');
  assert.equal(all['Test Film (2020)'].Overview, undefined);
  assert.equal((await api(`/Items/${all['Test Film (2020)'].Id}/Images/Backdrop`)).status, 404);
  assert.equal((await api(`/cue/api/libraries/${filmsLib.id}`, libBody({ meta: 'raar' }))).status, 400);
  assert.equal((await api(`/cue/api/libraries/${filmsLib.id}`, libBody({ meta: 'tmdb' }))).status, 200);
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
  const dp = [{ Type: 'Video', Container: 'mp4', VideoCodec: 'h264', AudioCodec: 'aac' }];
  const withCodec = (Conditions) => pb({ DeviceProfile: { DirectPlayProfiles: dp, CodecProfiles: [{ Type: 'Video', Codec: 'h264', Conditions }] } });
  assert.equal((await withCodec([{ Condition: 'LessThanEqual', Property: 'VideoBitDepth', Value: '8', IsRequired: true }])).MediaSources[0].SupportsDirectPlay, true);
  assert.equal((await withCodec([{ Condition: 'GreaterThanEqual', Property: 'VideoBitDepth', Value: '10', IsRequired: true }])).MediaSources[0].SupportsDirectPlay, false);
  assert.equal((await withCodec([{ Condition: 'EqualsAny', Property: 'VideoRangeType', Value: 'SDR|HDR10', IsRequired: false }])).MediaSources[0].SupportsDirectPlay, true);
  assert.equal((await withCodec([{ Condition: 'Equals', Property: 'VideoRangeType', Value: 'DOVI', IsRequired: false }])).MediaSources[0].SupportsDirectPlay, false);
  ok('CodecProfiles: bitdiepte en HDR-bereik bepalen of omgezet wordt');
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

  // beeldondertitel (VobSub) inbranden: zonder is het beeld zwart, met ondertitel staat er een witte balk
  const bmpDir = path.join(media, 'bitmap');
  fs.mkdirSync(bmpDir, { recursive: true });
  const fx = (n) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
  fs.copyFileSync(fx('vobsub.idx'), path.join(root, 'vobsub.idx'));
  fs.copyFileSync(fx('vobsub.sub'), path.join(root, 'vobsub.sub'));
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=3:r=25', '-f', 'lavfi', '-i', 'sine=d=3', '-i', path.join(root, 'vobsub.idx'),
    '-map', '0:v', '-map', '1:a', '-map', '2:s', '-c:v', 'libx264', '-c:a', 'aac', '-c:s', 'copy', '-t', '3', path.join(bmpDir, 'Bitmap.Test.2021.mkv')]);
  assert.equal((await api('/cue/api/libraries', { method: 'POST', body: { name: 'Beeld', kind: 'movies', paths: [bmpDir] } })).status, 201);
  await sleep(2500);
  const bm = (await json('/Items?IncludeItemTypes=Movie&Recursive=true&SearchTerm=Bitmap')).Items[0];
  const bmSub = (await json(`/Items/${bm.Id}`)).MediaStreams.find((x) => x.Type === 'Subtitle');
  assert.equal(bmSub.Codec, 'dvd_subtitle');
  const whiteAt = (file) => {
    const px = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'select=eq(n\\,10),crop=20:10:300:310,format=gray', '-frames:v', '1', '-f', 'rawvideo', '-']);
    return px.reduce((a, b) => a + b, 0) / px.length;
  };
  const grab = async (url, name) => {
    const res = await api(url);
    assert.equal(res.status, 200);
    const f = path.join(root, name);
    fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
    return f;
  };
  const plain = await grab(`/cue/play/${bm.Id}/stream?mode=remux&start=0&audio=0&hevc=1`, 'plain.mp4');
  const burned = await grab(`/cue/play/${bm.Id}/stream?mode=remux&start=0&audio=0&hevc=1&sub=${bmSub.Index}`, 'burned.mp4');
  assert.ok(whiteAt(plain) < 10, 'zonder ondertitel is het beeld zwart');
  assert.ok(whiteAt(burned) > 200, 'met ondertitel staat de witte balk in het beeld');
  ok('beeldondertitel wordt ingebrand (webspeler)');

  // zelfde voor apps: PlaybackInfo met gekozen beeldondertitel geeft een omgezette HLS-stroom met ondertitel in het beeld
  const bmInfo = await json(`/Items/${bm.Id}/PlaybackInfo?SubtitleStreamIndex=${bmSub.Index}`, { method: 'POST', body: { DeviceProfile: { DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv', VideoCodec: 'h264' }] } } });
  const bmSrc = bmInfo.MediaSources[0];
  assert.equal(bmSrc.SupportsDirectPlay, false);
  assert.ok(bmSrc.TranscodingUrl.includes(`SubtitleStreamIndex=${bmSub.Index}`) || bmSrc.TranscodingUrl.toLowerCase().includes('subtitlestreamindex'));
  const bmMaster = await (await api(bmSrc.TranscodingUrl)).text();
  const bmMain = await (await api(`/Videos/${bm.Id}/${bmMaster.split('\n').find((l) => l.startsWith('main.m3u8'))}`)).text();
  const initBuf = Buffer.from(await (await api(`/Videos/${bm.Id}/${bmMain.match(/URI="([^"]+)"/)[1]}`)).arrayBuffer());
  const segBuf = Buffer.from(await (await api(`/Videos/${bm.Id}/${bmMain.split('\n').find((l) => l.startsWith('hls1/main/0.mp4'))}`)).arrayBuffer());
  const appFile = path.join(root, 'app.mp4');
  fs.writeFileSync(appFile, Buffer.concat([initBuf, segBuf]));
  assert.ok(whiteAt(appFile) > 200, 'ook bij apps staat de ondertitel in het beeld');
  ok('beeldondertitel wordt ingebrand (apps)');

  // een app die de beeldondertitel zelf kan tonen (SubtitleProfiles, Method Embed) krijgt hem niet ingebrand
  const bmNative = (await json(`/Items/${bm.Id}/PlaybackInfo?SubtitleStreamIndex=${bmSub.Index}`, { method: 'POST', body: { DeviceProfile: { DirectPlayProfiles: [{ Type: 'Video', Container: 'mkv', VideoCodec: 'h264' }], SubtitleProfiles: [{ Format: 'dvdsub', Method: 'Embed' }] } } })).MediaSources[0];
  assert.equal(bmNative.SupportsDirectPlay, true);
  assert.equal(bmNative.TranscodingUrl, undefined);
  assert.equal(bmNative.MediaStreams.find((x) => x.Index === bmSub.Index).DeliveryMethod, 'Embed');
  ok('beeldondertitel niet ingebrand als de app hem zelf kan tonen');

  // voorkeur voor audio en ondertitels (zoals Jellyfin)
  const langDir = path.join(media, 'talen');
  fs.mkdirSync(langDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'nl.srt'), '1\n00:00:00,000 --> 00:00:01,000\nHallo\n');
  fs.writeFileSync(path.join(root, 'en.srt'), '1\n00:00:00,000 --> 00:00:01,000\nHello\n');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=2:r=25', '-f', 'lavfi', '-i', 'sine=d=2', '-f', 'lavfi', '-i', 'sine=f=880:d=2', '-i', path.join(root, 'nl.srt'), '-i', path.join(root, 'en.srt'),
    '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:s', '-map', '4:s', '-c:v', 'libx264', '-c:a', 'aac', '-c:s', 'srt',
    '-metadata:s:a:0', 'language=nld', '-metadata:s:a:1', 'language=eng', '-metadata:s:s:0', 'language=nld', '-metadata:s:s:1', 'language=eng', '-t', '2', path.join(langDir, 'Talen.Test.2022.mkv')]);
  assert.equal((await api('/cue/api/libraries', { method: 'POST', body: { name: 'Talen', kind: 'movies', paths: [langDir] } })).status, 201);
  await sleep(2500);
  const lt = (await json('/Items?IncludeItemTypes=Movie&Recursive=true&SearchTerm=Talen')).Items[0];
  const pick = async () => {
    const ms = (await json(`/Items/${lt.Id}`)).MediaSources[0];
    const st = (i) => ms.MediaStreams.find((x) => x.Index === i)?.Language;
    return { audio: st(ms.DefaultAudioStreamIndex), sub: ms.DefaultSubtitleStreamIndex === undefined ? null : st(ms.DefaultSubtitleStreamIndex) };
  };
  const setPlay = (body) => api('/cue/api/settings', { method: 'PUT', body });
  assert.deepEqual(await pick(), { audio: 'nld', sub: 'nld' }, 'standaard: het als standaard gemarkeerde spoor');
  assert.equal((await setPlay({ audioLang: 'eng', subMode: 'OnlyForced' })).status, 200);
  assert.deepEqual(await pick(), { audio: 'eng', sub: null }, 'alleen geforceerd: zonder geforceerd spoor geen ondertitel');
  assert.equal((await setPlay({ audioLang: '', subLang: 'nld', subMode: 'Always' })).status, 200);
  assert.deepEqual(await pick(), { audio: 'nld', sub: 'nld' });
  assert.equal((await setPlay({ subMode: 'Smart' })).status, 200);
  assert.deepEqual(await pick(), { audio: 'nld', sub: null }, 'slim: geen ondertitel als de audio al in de voorkeurstaal is');
  assert.equal((await setPlay({ audioLang: 'eng' })).status, 200);
  assert.deepEqual(await pick(), { audio: 'eng', sub: 'nld' }, 'slim: wel ondertitel als de audio een andere taal heeft');
  assert.equal((await setPlay({ subMode: 'None' })).status, 200);
  assert.equal((await pick()).sub, null);
  const cfgUser = (await json('/Users/Me')).Configuration;
  assert.equal(cfgUser.AudioLanguagePreference, 'eng');
  assert.equal(cfgUser.SubtitleMode, 'None');
  assert.equal((await setPlay({ audioLang: 'xx' })).status, 400);
  assert.equal((await setPlay({ subMode: 'raar' })).status, 400);
  assert.equal((await setPlay({ audioLang: '', subLang: '', subMode: 'Default' })).status, 200);
  assert.deepEqual(await pick(), { audio: 'nld', sub: 'nld' });
  ok('voorkeur voor audio en ondertitels: taal, modi en bescherming tegen onbekende waarden');
  }


  // ongeldige invoer geeft geen serverfout
  assert.equal((await api('/Items?Limit=abc&StartIndex=xyz&Recursive=true')).status, 200);
  assert.equal((await api('/Items?Limit=&MinCommunityRating=geen&ParentIndexNumber=x')).status, 200);
  assert.equal((await api('/Items/%E0%A4%A')).status, 400);
  ok('ongeldige getallen en adressen geven geen serverfout');

  // uitloggen trekt het token in
  const loggedOut = (await json('/Users/AuthenticateByName', { method: 'POST', body: { Username: 'job', Pw: 'geheim123' } })).AccessToken;
  const asLogged = { headers: { 'X-Emby-Token': loggedOut, 'X-Emby-Authorization': AUTH } };
  assert.equal((await api('/Users/Me', asLogged)).status, 200);
  assert.equal((await api('/Sessions/Logout', { method: 'POST', ...asLogged })).status, 204);
  assert.equal((await api('/Users/Me', asLogged)).status, 401);
  ok('uitloggen trekt het token in');

  // browser-HLS: een segment dat verdwijnt (sessie gestopt) geeft een 404 en de server blijft gewoon werken
  const hlsStart = await json(`/cue/play/${film.Id}/hls`, { method: 'POST', body: { mode: 'transcode', start: 0, audio: 0, hevc: false, sub: null } });
  assert.match(hlsStart.sid, /^[0-9a-f]{32}$/);
  const hlsList = await (await api(hlsStart.url)).text();
  const hlsSeg = hlsList.split('\n').find((l) => /^seg\d+\.m4s/.test(l));
  assert.ok(hlsSeg, 'de afspeellijst bevat een segment');
  assert.equal((await api(`/cue/play/hls/${hlsStart.sid}/${hlsSeg}`)).status, 200);
  await api(`/cue/play/hls/${hlsStart.sid}/stop`, { method: 'POST', body: {} });
  assert.equal((await api(`/cue/play/hls/${hlsStart.sid}/${hlsSeg}`)).status, 404);
  assert.equal((await api('/System/Info/Public')).status, 200);
  ok('HLS-segment van een gestopte sessie geeft 404 en de server blijft werken');

  // hernoemde en verplaatste bestanden houden hun kijkgegevens, ook als de serie-map een andere naam krijgt
  const rescan = async () => {
    const t0 = Date.now();
    assert.equal((await api('/cue/api/scan', { method: 'POST' })).status, 200);
    for (let i = 0; i < 150; i++) {
      const sc = (await json('/cue/api/status')).scan;
      if (!sc.running && sc.finishedAt >= t0) return;
      await sleep(200);
    }
    assert.fail('scan klaar');
  };
  const movieNamed = async (term) => (await json(`/Items?IncludeItemTypes=Movie&Recursive=true&SearchTerm=${term}`)).Items[0];
  const oldMovie = await movieNamed('another');
  await api(`/UserPlayedItems/${oldMovie.Id}`, { method: 'POST' });
  fs.renameSync(path.join(media, 'films', 'Another.Movie.2018.1080p.BluRay.x264.mkv'), path.join(media, 'films', 'Another Movie (2018).mkv'));
  await rescan();
  const newMovie = await movieNamed('another');
  assert.notEqual(newMovie.Id, oldMovie.Id);
  assert.equal(newMovie.UserData.Played, true);
  ok('hernoemd bestand houdt zijn kijkstatus');

  // de testafleveringen zijn identiek; één krijgt extra bytes zodat grootte en duur elk bestand eenduidig maken (bij echte bestanden is dat vanzelf zo)
  fs.appendFileSync(path.join(media, 'series', 'Test Show (2019)', 'Season 01', 'Test Show - S01E02 - Tweede.mp4'), Buffer.alloc(64));
  await rescan();
  const oldShow = (await json('/Items?IncludeItemTypes=Series&Recursive=true')).Items.find((x) => x.Name === 'Test Show');
  await api(`/UserFavoriteItems/${oldShow.Id}`, { method: 'POST' });
  const firstEp = (await json(`/Shows/${oldShow.Id}/Episodes`)).Items[0];
  await api(`/UserPlayedItems/${firstEp.Id}`, { method: 'POST' });
  const oldEps = (await json(`/Shows/${oldShow.Id}/Episodes`)).Items;
  assert.ok(oldEps.some((e) => e.UserData.Played), 'er is een bekeken aflevering');
  fs.renameSync(path.join(media, 'series', 'Test Show (2019)'), path.join(media, 'series', 'Test Show Nieuw (2019)'));
  await rescan();
  const newShow = (await json('/Items?IncludeItemTypes=Series&Recursive=true')).Items.find((x) => x.Id !== oldShow.Id && /Test Show/.test(x.Name));
  assert.ok(newShow, 'de serie bestaat onder de nieuwe naam');
  assert.equal(newShow.UserData.IsFavorite, true);
  const newEps = (await json(`/Shows/${newShow.Id}/Episodes`)).Items;
  assert.equal(newEps.length, oldEps.length);
  assert.deepEqual(newEps.map((e) => e.UserData.Played), oldEps.map((e) => e.UserData.Played));
  ok('hernoemde serie-map houdt favoriet en gekeken afleveringen');

  // Intro en aftiteling, zoals de Jellyfin-plug-ins: een hoofdstuk gaat voor, anders zwart beeld aan het eind
  {
    const extra = path.join(media, 'extra');
    for (const [name, kind, dir] of [['Extra films', 'movies', 'Films'], ['Extra series', 'tvshows', 'Series']]) {
      assert.equal((await api('/cue/api/libraries', { method: 'POST', body: { name, kind, meta: 'off', paths: [path.join(extra, dir)] } })).status, 201);
    }
    await rescan();
    const runTask = async (id) => {
      const t0 = Date.now();
      assert.equal((await api(`/cue/api/tasks/${id}/run`, { method: 'POST', body: { all: true } })).status, 200);
      for (let i = 0; i < 200; i++) {
        const t = (await json('/cue/api/tasks')).tasks.find((x) => x.id === id);
        if (!t.running && t.last >= t0) return;
        await sleep(200);
      }
      assert.fail(`taak ${id} klaar`);
    };
    const segments = async (term) => {
      const m = (await json(`/Items?IncludeItemTypes=Movie&Recursive=true&SearchTerm=${term}`)).Items[0];
      return (await json(`/MediaSegments/${m.Id}`)).Items;
    };

    await runTask('credits');
    const seconds = (ticks) => ticks / 1e7;
    const black = await segments('Zwart');
    assert.equal(black.length, 1);
    assert.equal(black[0].Type, 'Outro');
    assert.ok(Math.abs(seconds(black[0].StartTicks) - 40) <= 1.5, `begin ${seconds(black[0].StartTicks)}`);
    assert.ok(Math.abs(seconds(black[0].EndTicks) - 60) <= 1, `eind ${seconds(black[0].EndTicks)}`);
    const chap = await segments('Hoofdstuk');
    assert.equal(chap.length, 1);
    assert.equal(seconds(chap[0].StartTicks), 45);
    // gewone testfilms (4 s, geen aftiteling) krijgen niets
    assert.deepEqual(await segments('Another'), []);
    assert.deepEqual(await segments('Donker'), []);
    const blackItem = (await json('/Items?IncludeItemTypes=Movie&Recursive=true&SearchTerm=Zwart')).Items[0];
    assert.equal((await json(`/cue/api/item/${blackItem.Id}`)).outro.source, 'zwart beeld');
    ok('aftiteling: hoofdstuk en zwart beeld, als Outro in MediaSegments');

    await runTask('intro');
    const ep = (await json('/Items?IncludeItemTypes=Episode&Recursive=true')).Items.find((e) => e.SeriesName === 'Extra Show');
    const intro = (await json(`/MediaSegments/${ep.Id}`)).Items;
    assert.deepEqual(intro.map((x) => [x.Type, seconds(x.StartTicks), seconds(x.EndTicks)]), [['Intro', 3, 10]]);
    ok('intro uit hoofdstuk in MediaSegments');

    // Hernoemen houdt de aftiteling
    fs.renameSync(blackEnd, path.join(path.dirname(blackEnd), 'Zwart Einde Nieuw (2022).mp4'));
    await rescan();
    assert.equal((await segments('Nieuw')).length, 1);
    ok('hernoemd bestand houdt zijn aftiteling');
  }

  console.log(`\n${passed} controles geslaagd`);
} catch (e) {
  console.error('\nMISLUKT:', e.message, e.cause?.message || '');
  console.error('--- serverlog ---\n' + log);
  process.exitCode = 1;
} finally {
  tmdbMock.close();
  server.kill();
  fs.rmSync(root, { recursive: true, force: true });
}
