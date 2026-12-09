import './log.js';
import http from 'node:http';
import { cfg } from './config.js';
import { db, ensureAdmin, getSetting } from './db.js';
import { libraries, seedLibraries, startScheduler } from './scanner.js';
import { registerAdmin } from './admin.js';
import { registerPlay } from './play.js';
import { registerTranscode } from './transcode.js';
import { route, send, handle } from './http.js';
import { stopAll } from './sessions.js';
import './routes/system.js';
import './routes/items.js';
import './routes/home.js';
import './routes/playback.js';
import './routes/images.js';
import './routes/progress.js';
import './routes/web.js';

ensureAdmin();
seedLibraries();
cfg.serverName = getSetting('serverName', cfg.serverName);
cfg.scanMinutes = Number(getSetting('scanMinutes', cfg.scanMinutes));

registerAdmin({ route, send });
registerPlay({ route, send });
registerTranscode({ route, send });

const server = http.createServer(handle);

// ---------- Start ----------

// Netjes afsluiten bij docker stop: sessies van ffmpeg stoppen, verbindingen sluiten en de database bijwerken
function shutdown(signal) {
  console.log(`[cue] ${signal} ontvangen, afsluiten`);
  stopAll();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 5000).unref();
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => shutdown(signal));

server.listen(cfg.port, '0.0.0.0', () => {
  console.log(`[cue] ${cfg.serverName} luistert op poort ${cfg.port} (server-id ${cfg.serverId})`);
  if (!libraries.length) console.warn('[cue] Geen bibliotheken ingesteld. Zet LIBRARIES, bijvoorbeeld "Films=/media/films:movies;Series=/media/series:tvshows"');
  startScheduler();
});
