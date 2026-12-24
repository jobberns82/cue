import os from 'node:os';
import crypto from 'node:crypto';
import { cfg, md5 } from '../config.js';
import { checkLogin, createToken, revokeToken } from '../db.js';
import { userDto } from '../dto.js';
import { route, send } from '../http.js';
import { deviceToken, lockOf, secondStep } from './security.js';

// ---------- Publiek ----------

const publicInfo = (host) => ({
  LocalAddress: `http://${host || 'localhost:' + cfg.port}`,
  ServerName: cfg.serverName,
  Version: cfg.version,
  ProductName: 'Jellyfin Server',
  OperatingSystem: 'Linux',
  Id: cfg.serverId,
  StartupWizardCompleted: true,
});

route('GET', /^\/system\/info\/public$/, (c) => send(c.res, 200, publicInfo(c.req.headers.host)), { auth: false });
route('GET,POST', /^\/system\/ping$/, (c) => send(c.res, 200, 'Jellyfin Server'), { auth: false });
route('GET', /^\/branding\/configuration$/, (c) => send(c.res, 200, { LoginDisclaimer: '', CustomCss: '', SplashscreenEnabled: false }), { auth: false });
route('GET', /^\/branding\/css(\.css)?$/, (c) => send(c.res, 200, '', { 'Content-Type': 'text/css' }), { auth: false });
route('GET', /^\/users\/public$/, (c) => send(c.res, 200, []), { auth: false });

// Na vijf foute pogingen voor dezelfde naam moet je steeds langer wachten (2, 4, 8 seconden, tot 5 minuten),
// zodat raden van een wachtwoord geen zin heeft. Een goede poging zet de teller terug.
const failures = new Map();
const FREE_TRIES = 5;
const MAX_WAIT_MS = 300_000;

export const attempt = {
  blocked(c, key) {
    const f = failures.get(key);
    if (!f || f.until <= Date.now()) return false;
    c.res.setHeader('Retry-After', Math.ceil((f.until - Date.now()) / 1000));
    send(c.res, 429, { Message: 'Te veel foute pogingen, probeer het later opnieuw' });
    return true;
  },
  failed(key) {
    const n = (failures.get(key)?.n || 0) + 1;
    failures.set(key, { n, until: n >= FREE_TRIES ? Date.now() + Math.min(MAX_WAIT_MS, 2000 * 2 ** (n - FREE_TRIES)) : 0 });
    if (failures.size > 1000) failures.delete(failures.keys().next().value);
  },
  ok: (key) => failures.delete(key),
};

route('POST', /^\/users\/authenticatebyname$/, (c) => {
  const username = c.body.Username || c.body.username || '';
  const pw = String(c.body.Pw ?? c.body.pw ?? c.body.Password ?? '');
  const key = `naam:${String(username).toLowerCase()}`;
  if (attempt.blocked(c, key)) return;
  let code = c.body.Code;
  let u = checkLogin(username, pw);
  // Apps hebben geen apart veld voor de code van tweestapsverificatie: daar mag hij direct achter het wachtwoord staan
  if (!u && !code && /\d{6}$/.test(pw)) {
    const user = checkLogin(username, pw.slice(0, -6));
    if (user && lockOf(user.id).tfa.aan()) {
      u = user;
      code = pw.slice(-6);
    }
  }
  if (!u) {
    attempt.failed(key);
    return send(c.res, 401, { Message: 'Onjuiste gebruikersnaam of wachtwoord' });
  }
  const missing = secondStep(u, code, c.body.Apparaat);
  if (missing === 'code') return send(c.res, 401, { Message: 'Vul ook de code uit je authenticator-app in', need2fa: true });
  if (missing) {
    attempt.failed(key);
    return send(c.res, 401, { Message: 'De code klopt niet. Probeer de nieuwe code.' });
  }
  attempt.ok(key);
  send(c.res, 200, { ...loginResult(u, c.info), ...(c.body.Onthoud === true ? { Apparaat: deviceToken(u) } : {}) });
}, { auth: false });

// Antwoord na het inloggen (met wachtwoord of met Quick Connect): nieuw token voor dit apparaat
export function loginResult(u, info) {
  const token = createToken(u.id, {
    deviceId: info.deviceid, device: info.device, client: info.client, version: info.version,
  });
  return {
    User: userDto(u),
    SessionInfo: {
      Id: md5(token),
      UserId: u.id,
      UserName: u.name,
      Client: info.client || '',
      DeviceId: info.deviceid || '',
      DeviceName: info.device || '',
      ApplicationVersion: info.version || '',
      ServerId: cfg.serverId,
      IsActive: true,
      SupportsRemoteControl: false,
      PlayableMediaTypes: ['Video'],
      AdditionalUsers: [],
      NowPlayingQueue: [],
      NowPlayingQueueFullItems: [],
      SupportedCommands: [],
    },
    AccessToken: token,
    ServerId: cfg.serverId,
  };
}

// ---------- Systeem en gebruikers ----------

route('POST', /^\/sessions\/logout$/, (c) => {
  revokeToken(c.info.token);
  send(c.res, 204, '');
});

// Bandbreedtetest van de app: willekeurige bytes (maximaal 100 MB)
route('GET', /^\/playback\/bitratetest$/, (c) => {
  const size = Math.min(Math.max(Number(c.q.size) || 102400, 1), 100_000_000);
  c.res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': size, 'Cache-Control': 'no-store' });
  c.res.end(crypto.randomBytes(size));
});

route('GET', /^\/system\/info$/, (c) =>
  send(c.res, 200, {
    ...publicInfo(c.req.headers.host),
    OperatingSystemDisplayName: `${os.type()} ${os.release()}`,
    HasPendingRestart: false,
    IsShuttingDown: false,
    SupportsLibraryMonitor: false,
    WebSocketPortNumber: cfg.port,
    CanSelfRestart: false,
    CanLaunchWebBrowser: false,
    HasUpdateAvailable: false,
    TranscodingTempPath: '',
    ServerName: cfg.serverName,
  }),
);
route('GET', /^\/system\/configuration$/, (c) => send(c.res, 200, { ServerName: cfg.serverName }));
route('GET', /^\/users$/, (c) => send(c.res, 200, [userDto(c.user)]));
route('GET', /^\/users\/me$/, (c) => send(c.res, 200, userDto(c.user)));
route('GET', /^\/users\/([0-9a-f-]+)$/, (c) => send(c.res, 200, userDto(c.user)));
route('GET', /^\/sessions$/, (c) => send(c.res, 200, []));
route('POST', /^\/sessions\/capabilities(\/full)?$/, (c) => send(c.res, 204, ''));
route('GET', /^\/plugins$/, (c) => send(c.res, 200, []));
route('GET', /^\/scheduledtasks$/, (c) => send(c.res, 200, []));
route('GET', /^\/displaypreferences\/([^/]+)$/, (c) =>
  send(c.res, 200, { Id: c.m[1], SortBy: 'SortName', SortOrder: 'Ascending', RememberIndexing: false, PrimaryImageHeight: 250, PrimaryImageWidth: 250, CustomPrefs: {}, ScrollDirection: 'Horizontal', ShowBackdrop: true, RememberSorting: false, ViewType: '' }),
);
route('POST', /^\/displaypreferences\/([^/]+)$/, (c) => send(c.res, 204, ''));
