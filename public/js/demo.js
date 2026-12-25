// Original practice lyric set to Beethoven's "Ode to Joy" (public domain), rendered to WAV in the browser.
import { wordsFromTokens } from './lyrics.js';

const BEAT = 0.72, INTRO = 4;
const N = { C: 60, D: 62, E: 64, F: 65, G: 67 };
const A1 = [1, 1, 1, 1, 1, 1, 1, 1], A2 = [1, 1, 1, 1, 1.5, 0.5, 2];
// [words with their syllable counts, notes, beats]
const PHRASES = [
  ['Morning:2 light is on the window:2', 'EEFGGFED', A1],
  ['Coffee:2 warms my sleepy:2 hands', 'CCDEEDD', A2],
  ['Every:2 word I learn by heart will', 'EEFGGFED', A1],
  ['Carry:2 me to distant:2 lands', 'CCDEDCC', A2],
  ['Listen:2 closely:2 to the whispered:2 sound', 'DDECDEFEC', [1, 1, 1, 1, 1, 0.5, 0.5, 1, 1]],
  ['Let the rhythm:2 guide you around:2', 'DEFEDCDG', [1, 0.5, 0.5, 1, 1, 1, 1, 2]],
  ['Now the song is yours to carry:2', 'EEFGGFED', A1],
  ['Sing it till the stars come down', 'CCDEDCC', A2],
];

function build() {
  const notes = [], lines = [];
  let beat = INTRO;
  PHRASES.forEach(([src, pitches, beats], p) => {
    const words = src.split(' ').map((x) => { const [t, n] = x.split(':'); return { t, n: Number(n) || 1 }; });
    const start = beat, tokens = [];
    let i = 0;
    for (const w of words) {
      tokens.push({ t: `${w.t} `, s: beat * BEAT });
      for (let k = 0; k < w.n; k++, i++) { notes.push([N[pitches[i]], beat, beats[i]]); beat += beats[i]; }
    }
    const w = wordsFromTokens(tokens, beat * BEAT);
    lines.push({ t: words.map((x) => x.t).join(' '), s: start * BEAT, e: beat * BEAT, gap: p === 4, w });
  });
  return { notes, lines, beats: beat };
}

export function demoSong() {
  const { lines, beats } = build();
  return { id: 'demo', title: 'Morning Light', artist: 'სავარჯიშო სიმღერა', duration: (beats + 2) * BEAT, sync: 'word', lines, media: { type: 'demo' }, offset: 0 };
}

export function demoAudio() {
  const { notes, beats } = build();
  const rate = 22050, data = new Float32Array(Math.ceil((beats + 3) * BEAT * rate));
  const tone = (midi, at, len, gain) => {
    const f = 440 * 2 ** ((midi - 69) / 12), from = Math.floor(at * BEAT * rate);
    const n = Math.floor((len * BEAT + 0.5) * rate);
    for (let i = 0; i < n && from + i < data.length; i++) {
      const t = i / rate, env = Math.min(1, t / 0.008) * Math.exp(-t * 2.4) * Math.min(1, (n - i) / 800);
      const p = 2 * Math.PI * f * t;
      data[from + i] += gain * env * (Math.sin(p) + 0.45 * Math.sin(2 * p) * Math.exp(-t * 3) + 0.18 * Math.sin(3 * p) * Math.exp(-t * 6));
    }
  };
  for (const [m, at, len] of notes) tone(m + 12, at, len, 0.3);
  for (let b = 0; b < beats; b += 2) {
    const dominant = b >= INTRO && Math.floor((b - INTRO) / 4) % 2 === 1 && b < beats - 2;
    const chord = dominant ? [43, 59, 62] : [48, 60, 64];
    chord.forEach((m, i) => tone(m, b + i * 0.5, 2, 0.13));
  }
  const buf = new ArrayBuffer(44 + data.length * 2), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, data.length * 2, true);
  data.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([buf], { type: 'audio/wav' });
}
