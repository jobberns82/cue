/* Tweestapsverificatie met een code uit een authenticator-app (TOTP, RFC 6238).
 * Staat los van het account, in tfa.json in de datamap. Een onleesbaar bestand telt nooit als "staat uit". */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { qrSvg } from './qr.js';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const ALFA = 'abcdefghjkmnpqrstuvwxyz23456789';
const APPARAAT_DAGEN = 30;
const naarBase32 = buf => { let bits = '', uit = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) uit += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return uit; };
const vanBase32 = t => { let bits = ''; for (const ch of t) bits += B32.indexOf(ch).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= bits.length; i += 8) o.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(o); };
const gelijk = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
function totp(geheim, stap) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(stap));
  const h = crypto.createHmac('sha1', vanBase32(geheim)).update(msg).digest(), o = h[19] & 15;
  return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0');
}
// tijdstap als de code klopt en nog niet gebruikt is, anders 0
function codeStap(geheim, code, laatste) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return 0;
  const nu = Math.floor(Date.now() / 30000);
  for (let st = nu - 1; st <= nu + 1; st++) if (st > (laatste || 0) && gelijk(totp(geheim, st), c)) return st;
  return 0;
}
const norm = c => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hash = c => crypto.createHash('sha256').update(norm(c)).digest('hex');

export function maakTfa({ map, app, bestand = 'tfa.json' }) {
  const pad = path.join(map, bestand);
  let d = null, wachtend = null;   // d = { secret, last, key, v, herstel: [hash] }
  try { d = JSON.parse(fs.readFileSync(pad, 'utf8')); if (!d.secret || !d.key || !Array.isArray(d.herstel)) throw new Error('onvolledig'); } catch (e) {
    if (e.code !== 'ENOENT') { console.error(`${pad} is niet leesbaar (${e.message}). Verwijder het bestand om tweestapsverificatie uit te zetten. Gestopt.`); process.exit(1); }
    d = null;
  }
  const bewaar = () => {
    if (!d) { fs.rmSync(pad, { force: true }); return; }
    fs.writeFileSync(pad + '.tmp', JSON.stringify(d) + '\n', { mode: 0o600 });
    fs.renameSync(pad + '.tmp', pad);
  };
  const sig = data => crypto.createHmac('sha256', Buffer.from(d.key, 'hex')).update('apparaat.' + data).digest('base64url');
  return {
    aan: () => !!d,
    start(naam) {
      if (d) throw Object.assign(new Error('Tweestapsverificatie staat al aan'), { code: 409 });
      wachtend = naarBase32(crypto.randomBytes(20));
      const uri = `otpauth://totp/${encodeURIComponent(app)}:${encodeURIComponent(naam || 'gebruiker')}?secret=${wachtend}&issuer=${encodeURIComponent(app)}`;
      return { secret: wachtend, qr: qrSvg(uri) };
    },
    // geeft de herstelcodes terug, of null als de code niet klopt
    aanzetten(code) {
      if (d) throw Object.assign(new Error('Tweestapsverificatie staat al aan'), { code: 409 });
      if (!wachtend) throw Object.assign(new Error('Begin opnieuw met instellen'), { code: 400 });
      const st = codeStap(wachtend, code, 0);
      if (!st) return null;
      const codes = Array.from({ length: 8 }, () => { let c = ''; for (const b of crypto.randomBytes(10)) c += ALFA[b % ALFA.length]; return c.slice(0, 5) + '-' + c.slice(5); });
      d = { secret: wachtend, last: st, key: crypto.randomBytes(32).toString('hex'), v: crypto.randomBytes(6).toString('hex'), herstel: codes.map(hash) };
      wachtend = null; bewaar();
      return codes;
    },
    // code of herstelcode; een code werkt één keer, een herstelcode ook
    controleer(invoer) {
      if (!d) return true;
      const st = codeStap(d.secret, invoer, d.last);
      if (st) { d.last = st; bewaar(); return true; }
      const i = norm(invoer).length === 10 ? d.herstel.indexOf(hash(invoer)) : -1;
      if (i >= 0) { d.herstel.splice(i, 1); bewaar(); return true; }
      return false;
    },
    uitzetten() { d = null; wachtend = null; bewaar(); },
    // "onthoud dit apparaat": ondertekend en gekoppeld aan deze keer aanzetten
    apparaatWaarde() { const data = `${d.v}.${Date.now() + APPARAAT_DAGEN * 864e5}`; return `${data}.${sig(data)}`; },
    apparaatOk(w) {
      if (!d || !w) return false;
      const p = String(w).split('.');
      return p.length === 3 && p[0] === d.v && Number(p[1]) > Date.now() && gelijk(sig(p[0] + '.' + p[1]), p[2]);
    },
    APPARAAT_DAGEN,
  };
}
