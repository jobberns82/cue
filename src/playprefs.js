import { getSetting, setSetting } from './db.js';
import { isTextSub } from './subs.js';

// ---------- Voorkeur voor audio en ondertitels ----------
// Zoals Jellyfin: één voorkeurstaal voor audio, één voor ondertitels en een ondertitelmodus. Is er geen passend spoor,
// dan geldt het standaardspoor van het bestand.

export const SUBTITLE_MODES = ['Default', 'Smart', 'OnlyForced', 'Always', 'None'];
export const LANGUAGES = ['nld', 'eng', 'deu', 'fra', 'spa', 'ita', 'por', 'jpn', 'kor', 'zho', 'tur', 'pol', 'rus', 'ara'];

// Bestanden gebruiken wisselende codes (dut/nld, ger/deu, nl/en, ...): alles naar de drieletterige code
const ALIAS = { nl: 'nld', dut: 'nld', en: 'eng', de: 'deu', ger: 'deu', fr: 'fra', fre: 'fra', es: 'spa', it: 'ita', pt: 'por', ja: 'jpn', ko: 'kor', zh: 'zho', chi: 'zho', tr: 'tur', pl: 'pol', ru: 'rus', ar: 'ara' };
export const normLang = (c) => {
  const l = String(c || '').toLowerCase();
  return ALIAS[l] || l;
};

let cache = null;
export function playPrefs() {
  cache ||= { audioLang: getSetting('audioLang', ''), subLang: getSetting('subLang', ''), subMode: getSetting('subMode', 'Default') };
  return cache;
}

export function setPlayPrefs({ audioLang, subLang, subMode }) {
  if (audioLang !== undefined) setSetting('audioLang', audioLang);
  if (subLang !== undefined) setSetting('subLang', subLang);
  if (subMode !== undefined) setSetting('subMode', subMode);
  cache = null;
}

// Het audio- en ondertitelspoor dat bij afspelen vanzelf gekozen wordt. sub is -1 als er geen ondertitel getoond wordt.
export function defaultStreams(streams) {
  const { audioLang, subLang, subMode } = playPrefs();
  const audios = streams.filter((s) => s.Type === 'Audio');
  // Tekst (SRT en dergelijke) gaat voor beeld (PGS): tekst toont de speler zelf, beeld moet in het beeld gebrand worden
  const subs = streams.filter((s) => s.Type === 'Subtitle').sort((a, b) => Number(!!isTextSub(b)) - Number(!!isTextSub(a)));
  const audio = (audioLang && audios.find((s) => normLang(s.Language) === audioLang)) || audios.find((s) => s.IsDefault) || audios[0];
  const spoken = normLang(audio?.Language);
  const inPref = (s) => !subLang || normLang(s.Language) === subLang;
  // Met een voorkeurstaal kiest CUE nooit een spoor in een andere taal; alleen een geforceerd spoor in de gesproken taal blijft mogelijk
  const usable = (s) => inPref(s) || (s.IsForced && normLang(s.Language) === spoken);
  const pool = subs.filter(usable);
  const preferred = pool.find((s) => !s.IsForced && inPref(s)) || pool.find((s) => inPref(s));
  const forced = pool.find((s) => s.IsForced && inPref(s)) || pool.find((s) => s.IsForced);
  let sub;
  if (subMode === 'Always') sub = preferred || forced || pool.find((s) => s.IsDefault) || pool[0];
  else if (subMode === 'OnlyForced') sub = forced;
  else if (subMode === 'Smart') sub = subLang && spoken !== subLang ? preferred || forced : forced;
  else if (subMode === 'Default') sub = pool.find((s) => (s.IsDefault || s.IsForced) && inPref(s)) || pool.find((s) => s.IsDefault || s.IsForced);
  return { audio: audio?.Index, sub: sub?.Index ?? -1 };
}
