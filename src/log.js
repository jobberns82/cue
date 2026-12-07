// Bewaart de laatste regels van de console voor het logboek in de web-UI
const MAX = 500;
export const logLines = [];

function wrap(level, original) {
  return (...args) => {
    original(...args);
    const text = args
      .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.stack || a.message : JSON.stringify(a)))
      .join(' ');
    logLines.push({ t: Date.now(), level, text });
    if (logLines.length > MAX) logLines.splice(0, logLines.length - MAX);
  };
}

console.log = wrap('info', console.log.bind(console));
console.warn = wrap('warn', console.warn.bind(console));
console.error = wrap('error', console.error.bind(console));
