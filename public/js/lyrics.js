// Lyrics model: line = { t: text, s, e: seconds|null, gap: bool, w: [{ t, s, e }] }

export function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 1;
  const groups = w.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

const split = (text) => text.split(/\s+/).filter(Boolean);

/** Spread words over a line in proportion to their syllables. */
export function estimateWords(text, start, limit) {
  const words = split(text);
  if (!words.length) return [];
  const weights = words.map((w) => syllables(w) + 0.35);
  const total = weights.reduce((a, b) => a + b, 0);
  // A long pause after a line shouldn't stretch its words.
  const span = Math.max(0.3, Math.min(limit - start, total * 0.42 + 0.3));
  let at = start;
  return words.map((t, i) => {
    const s = at;
    at += (weights[i] / total) * span;
    return { t, s, e: at };
  });
}

/** Turn timed fragments (which may be syllables) into whole words. */
export function wordsFromTokens(tokens, lineEnd) {
  const text = tokens.map((k) => k.t).join('');
  const starts = [];
  tokens.forEach((k, i) => {
    const next = tokens[i + 1]?.s ?? lineEnd;
    for (let c = 0; c < k.t.length; c++) starts.push(k.s + ((next - k.s) * c) / k.t.length);
  });
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ t: m[0], s: starts[m.index], e: 0 }));
  words.forEach((w, i) => { w.e = words[i + 1]?.s ?? Math.max(lineEnd, w.s + 0.25); });
  return words;
}

function yamlString(raw) {
  const v = raw.trim();
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
  return v;
}

/** Reads the `lines:` section of LRCLIB's lyricsfile (a small, regular YAML subset). */
export function parseLyricsfile(src) {
  const rows = (src || '').split(/\r?\n/);
  const out = [];
  let line = null, item = null, inLines = false;
  for (const row of rows) {
    if (/^lines:/.test(row)) { inLines = true; continue; }
    if (!inLines) continue;
    if (/^[a-z]/i.test(row)) break;
    const m = row.match(/^(\s*)(- )?(\w+):(?: (.*))?$/);
    if (!m) continue;
    const [, indent, dash, key, value = ''] = m;
    if (dash) {
      if (indent.length === 0) { line = { t: '', s: null, e: null, tokens: [] }; out.push(line); item = line; }
      else if (line) { item = { t: '', s: null }; line.tokens.push(item); }
    } else if (indent.length <= 2) item = line;
    if (!item) continue;
    if (key === 'text') item.t = yamlString(value);
    else if (key === 'start_ms') item.s = Number(value) / 1000;
    else if (key === 'end_ms') item.e = Number(value) / 1000;
  }
  return out;
}

const stamp = (m, s) => Number(m) * 60 + Number(s);

/** Standard LRC, plus enhanced LRC with <mm:ss.xx> word stamps. */
export function parseLrc(src) {
  const out = [];
  for (const row of (src || '').split(/\r?\n/)) {
    const m = row.match(/^\s*((?:\[\d+:\d+(?:\.\d+)?\]\s*)+)(.*)$/);
    if (!m) continue;
    const times = [...m[1].matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map((x) => stamp(x[1], x[2]));
    const tokens = [...m[2].matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)].map((x) => ({ t: x[3], s: stamp(x[1], x[2]) }));
    const t = m[2].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    for (const s of times) out.push({ t, s, e: null, tokens: times.length === 1 ? tokens : [] });
  }
  return out.sort((a, b) => a.s - b.s);
}

/** Give every line an end and timed words; empty lines become stanza gaps. */
export function finalize(raw) {
  const lines = [];
  let gap = false;
  raw.forEach((r, i) => {
    if (!r.t.trim()) { gap = lines.length > 0; return; }
    const next = raw.slice(i + 1).find((x) => x.s != null && x.s > r.s)?.s ?? r.s + 6;
    const tokens = (r.tokens || []).filter((k) => k.t && k.s != null);
    let w;
    if (tokens.length) w = wordsFromTokens(tokens, Math.min(r.e ?? next, next));
    else w = estimateWords(r.t, r.s, r.e && r.e > r.s ? Math.min(r.e, next) : next);
    if (!w.length) return;
    lines.push({ t: r.t.trim(), s: Math.min(r.s, w[0].s), e: w.at(-1).e, gap, w });
    gap = false;
  });
  return lines;
}

export function plainLines(text) {
  const lines = [];
  let gap = false;
  for (const row of (text || '').split(/\r?\n/)) {
    const t = row.trim();
    if (!t) { gap = lines.length > 0; continue; }
    lines.push({ t, s: null, e: null, gap, w: split(t).map((x) => ({ t: x, s: null, e: null })) });
    gap = false;
  }
  return lines;
}

/** @returns {{ sync: 'word'|'line'|'none', lines: object[] }} */
export function fromLrclib(rec) {
  if (rec.lyricsfile && rec.hasWordSync) {
    const raw = parseLyricsfile(rec.lyricsfile).filter((l) => l.s != null);
    if (raw.some((l) => l.tokens.length)) return { sync: 'word', lines: finalize(raw) };
  }
  return fromText(rec.syncedLyrics || rec.plainLyrics || '');
}

export function fromText(text) {
  const raw = parseLrc(text);
  if (!raw.length) return { sync: 'none', lines: plainLines(text) };
  return { sync: raw.some((l) => l.tokens.length) ? 'word' : 'line', lines: finalize(raw) };
}

/** Apply start times the user tapped, one per line. */
export function applyTaps(lines, taps) {
  const timed = finalize(lines.map((l, i) => ({ t: l.t, s: taps[i], e: null })));
  return timed.map((l, i) => ({ ...l, gap: lines[i].gap }));
}

/** Index of the last item that has started, or -1. */
export function indexAt(items, t) {
  let lo = 0, hi = items.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].s <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function youtubeId(input) {
  const s = (input || '').trim();
  const m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:.*[?&]v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/);
  return m ? m[1] : null;
}

export function cleanVideoTitle(title) {
  return title
    .replace(/[([][^)\]]*(official|video|audio|lyric|remaster|visuali[sz]er|live|hd|4k|mv)[^)\]]*[)\]]/gi, ' ')
    .replace(/\b(official (music )?(video|audio)|lyrics?( video)?)\b/gi, ' ')
    .replace(/[|"“”]/g, ' ').replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim();
}
