import { glossary, irregular } from './glossary.js';

export const normalize = (t) => t.toLowerCase().replace(/[’‘`´]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Possible dictionary forms of a word, most likely first. */
export function baseForms(word) {
  const out = [];
  const add = (w) => { if (w && w.length > 1 && w !== word && !out.includes(w)) out.push(w); };
  add(irregular.get(word));
  add(word.replace(/'s$/, ''));
  let m;
  if (/in$/.test(word) && word.length > 4) add(`${word}g`); // singin' → singing
  if ((m = word.match(/^(.+)ies$/)) || (m = word.match(/^(.+)ied$/))) add(`${m[1]}y`);
  if ((m = word.match(/^(.+(?:s|x|z|ch|sh))es$/))) add(m[1]);
  if ((m = word.match(/^(.+[^s])s$/))) add(m[1]);
  if ((m = word.match(/^(.{2,})(?:ing|ed|er|est)$/))) {
    const stem = m[1];
    if (/([^aeiouls])\1$/.test(stem)) add(stem.slice(0, -1));
    add(stem); add(`${stem}e`);
  }
  return out;
}

const cache = new Map();
/** Remember successful results for the session; a failed request can be retried. */
function once(key, fn) {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}

const hasGeorgian = (s) => /[ა-ჰ]/.test(s) && !/[a-z\u0400-\u04ff]/i.test(s);

async function myMemory(text) {
  const r = await fetch(`https://api.mymemory.translated.net/get?langpair=en%7Cka&q=${encodeURIComponent(text)}`);
  if (!r.ok) throw new Error(r.status === 429 ? 'limit' : 'network');
  const d = await r.json();
  if (Number(d.responseStatus) === 429 || /MYMEMORY WARNING/i.test(d.responseData?.translatedText || '')) throw new Error('limit');
  return d;
}
const tidy = (s) => s.replace(/^[\s\-–.,]+|[\s.,]+$/g, '').trim();

/** @returns {Promise<string>} Georgian translation, or '' if none was found */
export function translateWord(word) {
  const bases = baseForms(word);
  const own = glossary.get(word) || bases.map((b) => glossary.get(b)).find(Boolean);
  if (own) return Promise.resolve(own);
  return once(`w:${word}`, async () => {
    const d = await myMemory(word);
    const exact = (d.matches || []).filter((m) => tidy(m.segment || '').toLowerCase() === word).map((m) => m.translation);
    const good = [d.responseData?.translatedText, ...exact].filter((s) => s && s.length < 40 && hasGeorgian(s)).map(tidy);
    return [...new Set(good)].slice(0, 3).join(', ');
  });
}

export const translateText = (text) => once(`t:${text}`, async () => {
  const s = (await myMemory(text.slice(0, 480))).responseData?.translatedText || '';
  return /[ა-ჰ]/.test(s) ? s : '';
});

/** @returns {Promise<{word, phonetic, audio, senses: {pos, def}[]}|null>} */
export const define = (word) => once(`d:${word}`, async () => {
  const bases = baseForms(word);
  const order = irregular.has(word) ? [...bases, word] : [word, ...bases];
  for (const w of order.slice(0, 4)) {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`);
    if (r.status === 404) continue;
    if (!r.ok) throw new Error('network');
    const e = await r.json();
    const ph = e.flatMap((x) => x.phonetics || []);
    const senses = e.flatMap((x) => x.meanings || []).map((m) => ({ pos: m.partOfSpeech, def: m.definitions?.[0]?.definition })).filter((s) => s.def);
    return {
      word: w, phonetic: e[0].phonetic || ph.find((p) => p.text)?.text || '',
      audio: ph.find((p) => /us\.mp3$/.test(p.audio))?.audio || ph.find((p) => p.audio)?.audio || '',
      senses: senses.filter((s, i) => senses.findIndex((x) => x.pos === s.pos) === i).slice(0, 2),
    };
  }
  return null;
});

let current;
function speakSynth(word) {
  if (!('speechSynthesis' in window)) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  const voices = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
  u.lang = 'en-US'; u.rate = 0.85;
  u.voice = voices.find((v) => /natural|google/i.test(v.name) && /US/i.test(v.lang)) || voices.find((v) => /US/i.test(v.lang)) || voices[0] || null;
  speechSynthesis.speak(u);
  return true;
}
/** Plays a recorded pronunciation when there is one, otherwise the browser voice. */
export function pronounce(word, audioUrl) {
  current?.pause();
  if (!audioUrl) return speakSynth(word);
  current = new Audio(audioUrl);
  current.play().catch(() => speakSynth(word));
  return true;
}

export const POS = {
  noun: 'არსებითი სახელი', verb: 'ზმნა', adjective: 'ზედსართავი', adverb: 'ზმნიზედა', pronoun: 'ნაცვალსახელი',
  preposition: 'წინდებული', conjunction: 'კავშირი', interjection: 'შორისდებული', determiner: 'განმსაზღვრელი', article: 'არტიკლი',
  numeral: 'რიცხვითი სახელი', 'proper noun': 'საკუთარი სახელი',
};
