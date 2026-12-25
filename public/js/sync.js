// Finds the timing that belongs to the recording being played.
// LRCLIB holds many entries per song (album, live, video cut), often with a wrong length on a copied timing.
// So entries with the same timing are grouped, and a group's usual length says which recording it was made for.
import { fromLrclib } from './lyrics.js';

const NEAR = 2.5; // seconds a recording's length may differ from the group's
const key = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Start time of each line, keyed by its text and how many times it has occurred. */
function starts(lines) {
  const seen = new Map(), out = new Map();
  for (const l of lines) {
    const k = key(l.t), n = seen.get(k) || 0;
    if (!k) continue;
    seen.set(k, n + 1);
    out.set(`${k}#${n}`, l.s);
  }
  return out;
}
const shared = (a, b) => [...a.keys()].filter((k) => b.has(k));
const alike = (a, b) => shared(a, b).length >= 0.6 * Math.min(a.size, b.size) && shared(a, b).length >= 0.4 * Math.max(a.size, b.size);
/** Same timing: most shared lines start within half a second of each other. */
function sameTiming(a, b) {
  const both = shared(a, b);
  return both.length > 0 && both.filter((k) => Math.abs(a.get(k) - b.get(k)) < 0.5).length >= 0.8 * both.length;
}

/** @returns {{ state: 'ok' } | { state: 'found', sync, lines, duration } | { state: 'none' }} */
export function pickTiming(records, song, length) {
  const mine = starts(song.lines), groups = [];
  for (const r of records) {
    if (r.instrumental || !(r.duration > 0) || !(r.syncedLyrics || r.hasWordSync)) continue;
    const { sync, lines } = fromLrclib(r);
    if (sync === 'none' || !lines.length) continue;
    const at = starts(lines);
    if (!alike(mine, at)) continue;
    const item = { sync, lines, at, duration: r.duration };
    const g = groups.find((x) => sameTiming(x[0].at, at));
    if (g) g.push(item); else groups.push([item]);
  }
  const fits = groups.map((g) => ({ g, off: Math.abs(median(g.map((x) => x.duration)) - length) }))
    .filter(({ g, off }) => off <= NEAR && g[0].lines.at(-1).s < length)
    .sort((a, b) => b.g.length - a.g.length || a.off - b.off);
  if (!fits.length) return { state: 'none' };
  const { g } = fits[0];
  if (song.sync !== 'none' && sameTiming(g[0].at, mine)) return { state: 'ok' };
  const best = g.find((x) => x.sync === 'word') || g[0];
  return { state: 'found', sync: best.sync, lines: best.lines, duration: best.duration };
}

export async function findTiming(song, length) {
  const artist = song.artist, title = song.title;
  const urls = [{ q: `${artist} ${title}` }, { track_name: title, artist_name: artist }, { q: `${artist} ${title} live` }]
    .map((p) => `https://lrclib.net/api/search?${new URLSearchParams(p)}`);
  // One at a time: LRCLIB refuses bursts of requests.
  const found = new Map();
  let answered = false;
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      answered = true;
      for (const x of await r.json()) found.set(x.id, x);
    } catch { /* the other searches may still work */ }
  }
  if (!answered) throw new Error('lyrics');
  return pickTiming([...found.values()], song, length);
}

/** Times tapped by the user keep many decimals; published ones have at most three. */
export const isTapped = (song) => song.sync === 'line' && song.lines.some((l) => Math.abs(l.s * 1000 - Math.round(l.s * 1000)) > 1e-3);
