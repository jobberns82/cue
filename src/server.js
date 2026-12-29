import './log.js';
import http from 'node:http';
import { cfg } from './config.js';
import { db, getSetting } from './db.js';
import { libraries, loadLibraries, requestScan } from './scanner.js';
import { migrateSchedules, startTasks } from './tasks.js';
import { initSetup } from './setup.js';
import './admin.js';
import { registerPlay } from './play.js';
import { registerTranscode } from './transcode.js';
import { route, send, handle } from './http.js';
import { stopAll } from './sessions.js';
import { attachSocket, closeSockets } from './socket.js';
import './routes/system.js';
import './routes/security.js';
import './routes/quickconnect.js';
import './routes/items.js';
import './routes/home.js';
import './routes/playback.js';
import './routes/images.js';
import './routes/progress.js';
import './routes/web.js';

initSetup();
loadLibraries();
migrateSchedules();
cfg.serverName = getSetting('serverName', cfg.serverName);

registerPlay({ route, send });
registerTranscode({ route, send });

const server = http.createServer(handle);
attachSocket(server);

// ---------- Start ----------

// Netjes afsluiten bij docker stop: sessies van ffmpeg stoppen, verbindingen sluiten en de database bijwerken
function shutdown(signal) {
  console.log(`[cue] ${signal} ontvangen, afsluiten`);
  stopAll();
  closeSockets();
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
  if (!libraries.length) console.log('[cue] Geen bibliotheken. Open CUE in een browser om te beginnen.');
  startTasks();
  requestScan();
});
