// Finds a song's genre and maps it to one of the background themes.
export const THEMES = {
  studio: 'მთავარი', pop: 'პოპი', rock: 'როკი', electronic: 'ელექტრონული', hiphop: 'ჰიპ-ჰოპი', soul: 'სოული და R&B',
  jazz: 'ჯაზი და ბლუზი', acoustic: 'აკუსტიკური და ქანთრი', classical: 'კლასიკური', latin: 'ლათინური და რეგი',
};
const RULES = [
  [/hip.?hop|rap|trap|grime/i, 'hiphop'], [/metal|rock|punk|grunge|alternative|indie|emo/i, 'rock'],
  [/r&b|soul|funk|gospel|motown/i, 'soul'], [/electro|dance|house|techno|trance|dubstep|edm|disco|drum/i, 'electronic'],
  [/jazz|blues|swing|vocal|easy listening/i, 'jazz'], [/classical|opera|orchestra|instrumental|soundtrack|new age|piano/i, 'classical'],
  [/reggae|ska|latin|salsa|bachata|brazil|afro|caribbean|dancehall/i, 'latin'],
  [/country|folk|singer|songwriter|acoustic|americana|bluegrass/i, 'acoustic'], [/pop/i, 'pop'],
];
export const themeOf = (genre) => RULES.find(([re]) => re.test(genre))?.[1] || null;

const plain = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Most common theme among results by the right artist. Soundtrack only says where a song appeared, so it counts last. */
export function pickTheme(results, artist) {
  const want = plain(artist), votes = new Map();
  for (const r of results) {
    const have = plain(r.artistName);
    if (!want || !have || !(have.includes(want) || want.includes(have))) continue;
    const theme = themeOf(r.primaryGenreName || '');
    if (theme) votes.set(theme, (votes.get(theme) || 0) + (/soundtrack|holiday/i.test(r.primaryGenreName) ? 0.1 : 1));
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

const KEY = 'bg-genres';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

/** @returns {Promise<string>} theme name; 'studio' when the genre is unknown */
export async function songTheme(song) {
  if (!song) return 'studio';
  if (song.id === 'demo') return 'classical';
  const known = read();
  if (Object.hasOwn(known, song.id)) return known[song.id];
  // Lyric databases often repeat the artist inside the title.
  const title = song.title.replace(/[([].*?[)\]]/g, ' ');
  const term = plain(plain(title).includes(plain(song.artist)) ? title : `${song.artist} ${title}`);
  try {
    const r = await fetch(`https://itunes.apple.com/search?entity=song&limit=15&term=${encodeURIComponent(term)}`);
    if (!r.ok) return 'studio';
    const theme = pickTheme((await r.json()).results || [], song.artist) || 'studio';
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [song.id]: theme })); } catch { /* storage full: ask again next time */ }
    return theme;
  } catch { return 'studio'; }
}
