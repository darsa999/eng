import * as L from './lyrics.js';
import { songs, words, audio, LEARNED, onStoreError } from './store.js';
import { audioPlayer, youtubePlayer } from './media.js';
import { findTiming, isTapped } from './sync.js';
import { demoSong, demoAudio } from './demo.js';
import { normalize, translateWord, translateText, define, pronounce, POS } from './words.js';
import { aiStatus, explainWord, explainLine, AI_ERRORS } from './ai.js';

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, String(v)); continue; }
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && !k.startsWith('aria') && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
const PATHS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  prev: '<path d="M18 6l-8 6 8 6zM6 6v12"/>', next: '<path d="M6 6l8 6-8 6zM18 6v12"/>',
  loop: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return t.content.firstChild;
}
const iconBtn = (name, label, onclick, cls = '') => h('button', { type: 'button', class: `ic ${cls}`, 'aria-label': label, title: label, onclick }, icon(name));
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let toastTimer;
function toast(msg, action, fn) {
  const box = $('#toast');
  clearTimeout(toastTimer);
  box.replaceChildren(h('span', {}, msg), ...(action ? [h('button', { type: 'button', onclick: () => { box.replaceChildren(); fn(); } }, action)] : []));
  toastTimer = setTimeout(() => box.replaceChildren(), action ? 7000 : 3500);
}
onStoreError(() => toast('ბრაუზერის მეხსიერება სავსეა, ამიტომ ცვლილება ვერ შეინახა. წაშალე რამდენიმე სიმღერა.'));
const updateCount = () => { $('#count').textContent = words.all().length || ''; };
const savedFrom = (id) => words.all().filter((w) => w.songId === id).length;
const wordCount = (n) => `${n} სიტყვა`;

// ---------- word popup ----------
let pop = null;
function closePop(returnFocus = true) {
  if (!pop) return;
  const { el, anchor, onClose } = pop;
  pop = null;
  el.remove();
  anchor.classList.remove('open');
  if (returnFocus) anchor.focus({ preventScroll: true });
  onClose?.();
}
document.addEventListener('pointerdown', (e) => {
  if (pop && !pop.el.contains(e.target) && !e.target.closest('.w') && !e.target.closest('#toast')) closePop(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
window.addEventListener('resize', () => place());
function place() {
  if (!pop) return;
  const r = pop.anchor.getBoundingClientRect(), b = pop.el.getBoundingClientRect(), m = 12;
  const below = r.bottom + 8, above = r.top - b.height - 8;
  const top = below + b.height <= innerHeight - m ? below : above >= m ? above : Math.max(m, innerHeight - b.height - m);
  pop.el.style.top = `${top}px`;
  pop.el.style.left = `${Math.max(m, Math.min(document.documentElement.clientWidth - b.width - m, r.left + r.width / 2 - b.width / 2))}px`;
}

function openWord(anchor, word, context, onClose) {
  // Moving from word to word keeps the first popup's resume action.
  const carry = pop?.onClose;
  if (pop) { pop.onClose = null; closePop(false); }
  let ka = '', def = null, sense = '';
  const say = () => { if (!pronounce(word, def?.word === word ? def.audio : '')) toast('ამ ბრაუზერს ხმოვანი წარმოთქმა არ აქვს.'); };
  const phon = h('div', { class: 'muted small en' });
  const kaBox = h('div', { class: 'ka', lang: 'ka' }, h('span', { class: 'muted small' }, 'ითარგმნება…'));
  const defs = h('div', {}, h('span', { class: 'muted small' }, 'განმარტება იტვირთება…'));
  const aiBox = h('div', { class: 'here', lang: 'ka', hidden: true });
  const add = btn('', () => {
    const had = words.get(word);
    if (had) {
      words.remove(word); paint();
      toast(`„${word}“ ლექსიკონიდან წაიშალა`, 'დაბრუნება', () => { words.save(had); paint(); });
    } else if (words.save({ word, ka, phonetic: def?.phonetic || '', audio: def?.word === word ? def.audio : '', def: def?.senses[0]?.def || '', example: context.line, sense, songId: context.songId, added: Date.now(), level: 0, due: 0 })) {
      paint();
    }
  });
  const paint = () => {
    const has = !!words.get(word);
    add.className = `btn ${has ? 'on' : 'primary'}`;
    add.textContent = has ? 'ლექსიკონშია ✓' : 'ლექსიკონში დამატება';
    context.repaint();
    updateCount();
  };
  const el = h('div', { class: 'pop', role: 'dialog', 'aria-label': `სიტყვა ${word}`, tabindex: '-1' },
    h('header', {}, h('div', {}, h('strong', { lang: 'en' }, word), phon), iconBtn('sound', 'მოუსმინე წარმოთქმას', say, 'say'), iconBtn('close', 'დახურვა', () => closePop())),
    kaBox, aiBox, defs, add);
  document.body.append(el);
  anchor.classList.add('open');
  pop = { el, anchor, onClose: onClose || carry };
  paint(); place();
  el.focus({ preventScroll: true });

  // Details that arrive after the word was saved are filled in afterwards.
  const patch = (fields) => {
    const e = words.get(word);
    if (!e) return;
    let changed = false;
    for (const [k, v] of Object.entries(fields)) if (!e[k] && v) { e[k] = v; changed = true; }
    if (changed) words.save(e);
  };
  const saved = words.get(word)?.ka;
  (saved ? Promise.resolve(saved) : translateWord(word)).then((t) => {
    ka = t;
    kaBox.textContent = t || 'თარგმანი ვერ მოიძებნა. დაამატე სიტყვა და თარგმანი ლექსიკონში თავად ჩაწერე.';
    if (!t) kaBox.className = 'muted small';
    patch({ ka: t });
  }, (e) => {
    kaBox.className = 'muted small';
    kaBox.textContent = e.message === 'limit' ? 'დღევანდელი უფასო თარგმანის ლიმიტი ამოიწურა. ხვალ ისევ იმუშავებს.' : 'თარგმანი ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი და სცადე თავიდან.';
  }).finally(place);
  const askAi = async () => {
    const st = await aiStatus();
    if (st === 'off') { aiBox.replaceWith(h('a', { class: 'link', href: '#/ai' }, 'ჩართე ახსნა ამ სიმღერის კონტექსტში')); return; }
    aiBox.hidden = false;
    aiBox.replaceChildren(h('b', {}, 'ამ ხაზში'), h('span', { class: 'muted small' }, 'ვფიქრობ კონტექსტზე…'));
    place();
    try {
      if (st !== 'on') throw new Error(st);
      const a = await explainWord(word, context);
      sense = [a.meaning, a.phrase && a.phraseMeaning && `${a.phrase}: ${a.phraseMeaning}`].filter(Boolean).join('; ');
      aiBox.replaceChildren(h('b', {}, 'ამ ხაზში'), h('p', { class: 'ka' }, a.meaning),
        a.phrase && a.phraseMeaning ? h('p', {}, h('strong', { class: 'en', lang: 'en' }, a.phrase), `: ${a.phraseMeaning}`) : '', a.note ? h('p', { class: 'small' }, a.note) : '');
      // The same word may have been saved from another line, where it can mean something else.
      if (words.get(word)?.example === context.line) patch({ sense });
    } catch (e) {
      const setup = e.message === 'auth' || e.message === 'credit';
      aiBox.replaceChildren(h('b', {}, 'ამ ხაზში'), h('p', { class: 'small' }, AI_ERRORS[e.message] || AI_ERRORS.failed),
        setup ? h('a', { class: 'link', href: '#/ai' }, 'პარამეტრები') : h('button', { type: 'button', class: 'link', onclick: askAi }, 'თავიდან ცდა'));
    }
  };
  askAi().finally(place);
  define(word).then((d) => {
    def = d;
    if (!d) { defs.replaceChildren(h('span', { class: 'muted small' }, 'ინგლისური განმარტება ვერ მოიძებნა.')); return; }
    phon.textContent = [d.word !== word && `ძირი: ${d.word}`, d.phonetic].filter(Boolean).join('  ');
    defs.replaceChildren(...d.senses.map((s) => {
      const out = h('p', { class: 'sense', lang: 'en' }, h('b', { lang: 'ka' }, POS[s.pos] || s.pos), s.def);
      const more = h('button', { type: 'button', class: 'link', onclick: async () => {
        more.textContent = 'ითარგმნება…';
        const t = await translateText(s.def).catch(() => '');
        more.replaceWith(h('p', { class: 'small muted' }, t || 'განმარტება ვერ ითარგმნა.'));
        place();
      } }, 'განმარტება ქართულად');
      return h('div', {}, out, more);
    }));
    patch({ phonetic: d.phonetic, audio: d.word === word ? d.audio : '', def: d.senses[0]?.def });
  }, () => defs.replaceChildren(h('span', { class: 'muted small' }, 'განმარტება ვერ ჩაიტვირთა.'))).finally(place);
}

// ---------- home ----------
function cover(song) {
  if (song.media?.type === 'youtube') return h('img', { class: 'cover', alt: '', loading: 'lazy', src: `https://i.ytimg.com/vi/${song.media.id}/mqdefault.jpg` });
  return h('span', { class: 'cover', 'aria-hidden': 'true' }, song.title.slice(0, 1).toUpperCase());
}
const songLink = (s) => h('a', { class: 'hit', href: `#/song/${encodeURIComponent(s.id)}` }, cover(s),
  h('span', { class: 'grow' }, h('strong', {}, s.title), h('span', { class: 'muted small' }, s.artist)),
  s.done ? h('span', { class: 'tag best' }, 'გარჩეულია') : null, h('span', { class: 'muted small' }, wordCount(savedFrom(s.id))));

function createSong(song) {
  const old = songs.get(song.id);
  const now = Date.now();
  const next = old ? { ...old, opened: now, media: song.media || old.media, offset: song.media ? 0 : old.offset } : { offset: 0, added: now, opened: now, done: false, ...song };
  if (songs.save(next)) location.hash = `#/song/${encodeURIComponent(song.id)}`;
}

let lastSearch = null; // keeps results when coming back from a song
function homeView(root) {
  const results = h('div', { 'aria-live': 'polite' });
  const input = h('input', { class: 'field', type: 'search', name: 'q', 'aria-label': 'სიმღერა ან YouTube ბმული', placeholder: 'სიმღერა და შემსრულებელი, ან YouTube ბმული', autocomplete: 'off', value: lastSearch?.q || '' });
  let run = 0;
  const show = (list, videoId) => {
    if (!list.length) {
      results.replaceChildren(h('div', { class: 'empty section' }, h('p', {}, 'ამ სიმღერის ტექსტი ვერ მოიძებნა. სცადე მხოლოდ სათაური და შემსრულებელი ინგლისურად, ან ჩასვი ტექსტი თავად.'), h('a', { class: 'btn', href: '#/own' }, 'ტექსტის ჩასმა')));
      return;
    }
    const label = { word: 'სიტყვების ზუსტი დრო', line: 'ხაზების დრო', none: 'მხოლოდ ტექსტი' };
    results.replaceChildren(h('section', { class: 'section' }, h('h2', {}, videoId ? 'აირჩიე ტექსტი ამ ვიდეოსთვის' : 'აირჩიე ვერსია'), h('ul', { class: 'list' }, list.map((r) => {
      const kind = r.hasWordSync ? 'word' : r.syncedLyrics ? 'line' : 'none';
      return h('li', {}, h('button', { type: 'button', class: 'hit', onclick: () => {
        const { sync, lines } = L.fromLrclib(r);
        if (!lines.length) { toast('ეს ვერსია ცარიელია. აირჩიე სხვა.'); return; }
        createSong({ id: `lrc-${r.id}`, title: r.trackName, artist: r.artistName, duration: r.duration, sync, lines, media: videoId ? { type: 'youtube', id: videoId } : null });
      } }, h('span', { class: 'grow' }, h('strong', {}, r.trackName), h('span', { class: 'muted small' }, [r.artistName, r.duration && mmss(r.duration)].filter(Boolean).join(' · '))),
      h('span', { class: `tag ${kind === 'word' ? 'best' : ''}` }, label[kind])));
    }))));
  };
  const search = async (e) => {
    e.preventDefault();
    let q = input.value.trim();
    if (!q) { input.focus(); return; }
    const id = ++run, videoId = L.youtubeId(q), typed = q;
    results.replaceChildren(h('p', { class: 'section muted' }, 'ვეძებ ტექსტს…'));
    try {
      if (videoId) {
        const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`);
        if (!r.ok) throw new Error('video');
        const info = await r.json();
        q = L.cleanVideoTitle(info.title);
        if (!/ [-–—] /.test(q)) q += ` ${info.author_name.replace(/ - Topic$|VEVO$/i, '')}`;
      }
      const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q.replace(/[-–—]/g, ' '))}`);
      if (!r.ok) throw new Error('lyrics');
      const rank = (x) => (x.hasWordSync ? 2 : x.syncedLyrics ? 1 : 0);
      const seen = new Set();
      const list = (await r.json()).filter((x) => !x.instrumental && (x.plainLyrics || x.syncedLyrics)).sort((a, b) => rank(b) - rank(a))
        .filter((x) => { const k = `${x.trackName}|${x.artistName}|${Math.round(x.duration / 3)}`.toLowerCase(); return !seen.has(k) && seen.add(k); }).slice(0, 12);
      if (id !== run) return;
      lastSearch = { q: typed, list, videoId };
      show(list, videoId);
    } catch (err) {
      if (id !== run) return;
      results.replaceChildren(h('p', { class: 'section note error' }, err.message === 'video' ? 'ეს YouTube ვიდეო ვერ მოიძებნა. შეამოწმე ბმული.' : 'ძებნა ვერ მოხერხდა. შეამოწმე ინტერნეტი და სცადე თავიდან.'));
    }
  };
  if (lastSearch) show(lastSearch.list, lastSearch.videoId);
  const recent = songs.all().slice(0, 4);
  const line = (...t) => h('h1', {}, t.flatMap((x, i) => (i ? [' ', h('span', {}, x)] : [h('span', {}, x)])));
  root.append(
    h('section', { class: 'hero' }, line('ისწავლე', 'ინგლისური', 'საყვარელი', 'სიმღერებით'),
      h('p', { class: 'muted' }, 'მოუსმინე, მიჰყევი ტექსტს და დააჭირე ნებისმიერ სიტყვას, რომ გაიგო მნიშვნელობა.'),
      h('form', { class: 'search', role: 'search', onsubmit: search }, input, h('button', { class: 'btn primary' }, 'ძებნა')),
      h('div', { class: 'row' }, btn('სცადე სავარჯიშო სიმღერა', () => createSong(demoSong())), h('a', { class: 'btn quiet', href: '#/own' }, 'საკუთარი ტექსტის ჩასმა'))),
    results,
    recent.length ? h('section', { class: 'section' }, h('h2', {}, 'განაგრძე'), h('ul', { class: 'list' }, recent.map((s) => h('li', {}, songLink(s))))) : '',
  );
}

function ownView(root) {
  const title = h('input', { class: 'field', required: true, maxLength: 120 }), artist = h('input', { class: 'field', maxLength: 120 });
  const text = h('textarea', { class: 'field en', required: true, spellcheck: false });
  root.append(h('h1', {}, 'საკუთარი ტექსტი'), h('form', { class: 'panel section', onsubmit: (e) => {
    e.preventDefault();
    const { sync, lines } = L.fromText(text.value);
    if (!lines.length) { toast('ტექსტი ცარიელია.'); return; }
    createSong({ id: `own-${Date.now()}`, title: title.value.trim(), artist: artist.value.trim() || 'საკუთარი ტექსტი', duration: 0, sync, lines, media: null });
  } }, h('label', {}, 'სათაური', title), h('label', {}, 'შემსრულებელი (არასავალდებულო)', artist), h('label', {}, 'ტექსტი', text),
  h('p', { class: 'muted small' }, 'LRC ფორმატი დროებსაც წაიკითხავს. ჩვეულებრივ ტექსტს დროებს შემდეგ ერთი ღილაკით მონიშნავ, მოსმენისას.'),
  h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'ტექსტის გახსნა'))));
}

// ---------- AI setup ----------
function aiView(root) {
  const state = h('p', { class: 'note', 'aria-live': 'polite' }, 'ვამოწმებ…');
  const steps = h('ol', {},
    h('li', {}, 'შექმენი გასაღები ', h('a', { href: 'https://platform.claude.com/keys/api-keys', target: '_blank', rel: 'noopener' }, 'Claude Console-ში'), ' და Billing-ის გვერდზე შეავსე ბალანსი.'),
    h('li', {}, 'აპის საქაღალდეში გახსენი ფაილი ', h('code', {}, '.env'), ' Notepad-ით.'),
    h('li', {}, 'ხაზს ', h('code', {}, '# ANTHROPIC_API_KEY='), ' წაუშალე # და ტოლობის შემდეგ ჩასვი გასაღები.'),
    h('li', {}, 'შეინახე ფაილი და დააჭირე „შემოწმებას“.'));
  const check = async (fresh) => {
    state.textContent = 'ვამოწმებ…';
    const st = await aiStatus(fresh);
    state.textContent = st === 'on' ? 'AI თარგმანი ჩართულია. გახსენი სიმღერა და დააჭირე სიტყვას.' : AI_ERRORS[st] || AI_ERRORS.failed;
    state.classList.toggle('error', st !== 'on' && st !== 'off');
    steps.hidden = st === 'on';
  };
  root.append(h('h1', {}, 'AI თარგმანი'), h('div', { class: 'panel section' }, state,
    h('p', {}, 'Claude კითხულობს მთელ ხაზს და გიხსნის, რას ნიშნავს სიტყვა ზუსტად აქ, იდიომებისა და სლენგის ჩათვლით.'), steps,
    h('p', { class: 'small muted' }, 'გასაღები მხოლოდ შენს კომპიუტერშია. Claude-ს ეგზავნება სიტყვა, მისი ხაზი, მეზობელი ხაზები, სათაური და შემსრულებელი. ერთხელ მიღებული პასუხი ინახება და მეორედ აღარ ითვლება.'),
    h('div', { class: 'row' }, btn('შემოწმება', () => check(true), 'primary'))));
  check(true);
}

// ---------- song ----------
function songView(root, id) {
  const song = songs.get(id);
  if (!song) { root.append(h('div', { class: 'empty' }, h('p', {}, 'ეს სიმღერა ბიბლიოთეკაში აღარ არის.'), h('a', { class: 'btn', href: '#/' }, 'სიმღერის ძებნა'))); return null; }
  song.opened = Date.now();
  const save = () => songs.save(song);
  save();

  let player = null, raf = 0, cur = -1, curWord = null, looped = -1, loopedAt = 0, taps = null, userScroll = 0, rate = 1, gone = false, seeking = false;
  const timed = () => song.sync !== 'none' && !taps;

  // lyrics
  const lyrics = h('div', { class: 'lyrics', lang: 'en' });
  let rows = [];
  const lineContext = (i) => ({ line: song.lines[i].t, previous: song.lines[i - 1]?.t, next: song.lines[i + 1]?.t, title: song.title, artist: song.id === 'demo' ? '' : song.artist });
  function drawLyrics() {
    lyrics.classList.toggle('untimed', !timed());
    rows = song.lines.map((l, i) => {
      const spans = [];
      const kids = l.w.flatMap((w) => {
        const key = normalize(w.t);
        const s = key ? h('button', { type: 'button', class: 'w' }, w.t) : h('span', {}, w.t);
        s.dataset.k = key;
        spans.push(s);
        return [s, ' '];
      });
      const tr = h('div', { class: 'tr', lang: 'ka', hidden: true });
      const trBtn = h('button', { type: 'button', class: 'ic', 'aria-label': 'ხაზის თარგმანი', title: 'ხაზის თარგმანი', onclick: async () => {
        if (!tr.hidden) { tr.hidden = true; return; }
        tr.hidden = false; tr.textContent = 'ითარგმნება…';
        let failed = '';
        if (await aiStatus() === 'on') {
          try {
            const a = await explainLine(lineContext(i));
            tr.replaceChildren(a.translation, a.note ? h('div', { class: 'small' }, a.note) : '');
            return;
          } catch (e) { failed = AI_ERRORS[e.message] || AI_ERRORS.failed; }
        }
        const plain = await translateText(l.t).then((t) => (t ? `${t} (ავტომატური)` : 'ამ ხაზის თარგმანი ვერ მოიძებნა.'), () => 'თარგმანი ვერ ჩაიტვირთა. სცადე ცოტა ხანში.');
        tr.replaceChildren(plain, failed ? h('div', { class: 'small' }, failed) : '');
      } }, 'ქარ');
      const el = h('div', { class: `ln${l.gap ? ' gap' : ''}` }, kids, h('span', { class: 'tools' }, timed() ? iconBtn('play', 'დაკვრა ამ ხაზიდან', () => goLine(i, true)) : null, trBtn), tr);
      return { el, spans };
    });
    lyrics.replaceChildren(...rows.map((r) => r.el));
    cur = -1; curWord = null;
    repaint();
  }
  const repaint = () => { for (const s of lyrics.querySelectorAll('.w')) s.classList.toggle('saved', !!words.get(s.dataset.k)); };
  lyrics.addEventListener('click', (e) => {
    const w = e.target.closest('.w');
    if (!w || taps) return;
    const i = rows.findIndex((r) => r.el.contains(w));
    const was = player?.playing();
    if (was) player.pause();
    openWord(w, w.dataset.k, { ...lineContext(i), songId: song.id, repaint }, was ? () => { if (!gone) player?.play(); } : null);
  });
  const noteScroll = () => { userScroll = Date.now(); };
  addEventListener('wheel', noteScroll, { passive: true });
  addEventListener('touchmove', noteScroll, { passive: true });

  const now = () => player.time() - song.offset;
  function goLine(i, play) {
    if (!player || !timed()) { toast('ჯერ დაამატე სიმღერის ვიდეო ან აუდიო.'); return; }
    const k = Math.max(0, Math.min(song.lines.length - 1, i));
    if (looped >= 0) looped = k;
    userScroll = 0;
    player.seek(song.lines[k].s + song.offset - 0.05);
    if (play) player.play();
  }

  // transport
  const host = h('div', { class: 'video' });
  const playBtn = iconBtn('play', 'დაკვრა', () => toggle(), 'play');
  const loopBtn = iconBtn('loop', 'ხაზის გამეორება', () => {
    looped = looped >= 0 ? -1 : Math.max(0, cur);
    loopBtn.classList.toggle('on', looped >= 0); loopBtn.setAttribute('aria-pressed', looped >= 0);
  });
  const seek = h('input', { type: 'range', class: 'seek', min: 0, max: 100, step: 0.1, value: 0, 'aria-label': 'პოზიცია სიმღერაში' });
  seek.oninput = () => { seeking = true; tNow.textContent = mmss(+seek.value); };
  seek.onchange = () => { seeking = false; userScroll = 0; player?.seek(+seek.value); if (looped >= 0) looped = Math.max(0, L.indexAt(song.lines, +seek.value - song.offset)); };
  const tNow = h('span', {}, '0:00'), tAll = h('span', {}, '0:00');
  const speeds = h('div', { class: 'seg', role: 'group', 'aria-label': 'სიჩქარე' }, [0.5, 0.75, 1].map((r) => h('button', { type: 'button', 'aria-pressed': r === 1, onclick: (e) => {
    rate = r; player?.rate(r);
    for (const b of speeds.children) b.setAttribute('aria-pressed', b === e.currentTarget);
  } }, `${r}×`)));
  const toggle = () => { if (player) (player.playing() ? player.pause() : player.play()); };

  // sync tools
  const offsetText = h('span', { class: 'small', 'aria-live': 'polite' });
  const paintOffset = () => { offsetText.textContent = song.offset ? `ტექსტი გადაწეულია ${song.offset > 0 ? '+' : ''}${song.offset.toFixed(1)} წმ-ით` : 'ტექსტი გადაწეული არ არის'; };
  const shift = (v) => { song.offset = Math.round(v * 10) / 10; save(); paintOffset(); };
  const syncNote = h('p', { class: 'note small', hidden: true });
  const fitBtn = btn('ავტომატურად მორგება', () => autoFit(true));
  const syncBox = h('details', {}, h('summary', {}, 'ტექსტი და ხმა არ ემთხვევა?'), h('div', {}, syncNote, fitBtn,
    h('p', { class: 'small muted' }, 'დააჭირე ზუსტად მაშინ, როცა მომღერალი პირველ ხაზს იწყებს:'),
    btn('პირველი ხაზი ახლა იწყება', () => player && shift(player.time() - song.lines[0].s)),
    h('div', { class: 'row' }, btn('ტექსტი ადრე', () => shift(song.offset - 0.3)), btn('ტექსტი გვიან', () => shift(song.offset + 0.3)), offsetText)));
  const tapStart = btn('დროების მონიშვნა მოსმენისას', () => startTaps());
  const tapBar = h('div', { class: 'panel tapbar', hidden: true });

  const untimedNote = h('p', { class: 'note small', style: 'margin-bottom:16px' }, 'ამ ტექსტს დროები არ აქვს. დაამატე ხმა და ერთხელ მოსმენისას მონიშნე ხაზები.');

  function startTaps() {
    if (!player) { toast('ჯერ დაამატე სიმღერის ვიდეო ან აუდიო.'); return; }
    closePop(false);
    taps = [];
    drawLyrics(); paintSync();
    const next = btn('ეს ხაზი დაიწყო', () => tap(), 'primary');
    tapBar.replaceChildren(h('p', {}, 'დააჭირე ღილაკს ან Space-ს ყოველი ახალი ხაზის დაწყებისას.'), h('div', { class: 'row' }, next, btn('უკან', () => {
      if (!taps.length) return;
      taps.pop(); player.seek(Math.max(0, (taps.at(-1) ?? 0) - 1)); markNext();
    }), btn('გაუქმება', () => endTaps(false), 'quiet')));
    tapBar.hidden = false;
    player.seek(0); player.play(); markNext(); next.focus();
  }
  function markNext() {
    rows.forEach((r, i) => r.el.classList.toggle('next', i === taps.length));
    rows[taps.length]?.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function tap() {
    const t = player.time();
    if (!player.playing() || t <= (taps.at(-1) ?? -1)) return;
    taps.push(t);
    if (taps.length === song.lines.length) endTaps(true); else markNext();
  }
  function endTaps(ok) {
    if (ok) { song.lines = L.applyTaps(song.lines, taps); song.sync = 'line'; song.offset = 0; song.fitState = 'tap'; syncNote.hidden = true; save(); paintOffset(); toast('დროები შენახულია. ახლა ტექსტი სიმღერას მიჰყვება.'); }
    taps = null; tapBar.hidden = true;
    drawLyrics(); paintSync();
  }

  // media
  const playerBox = h('div', { class: 'player' }), extra = h('div', { class: 'side-extra' }), mediaNote = h('p', { class: 'note error small', hidden: true });
  function chooser(cancel) {
    const link = h('input', { class: 'field', placeholder: 'https://www.youtube.com/watch?v=…', 'aria-label': 'YouTube ბმული', inputMode: 'url' });
    const file = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: async () => {
      const f = file.files[0];
      if (!f) return;
      try { await audio.put(song.id, f); } catch { toast('ფაილი ვერ შეინახა: ბრაუზერში ადგილი არ არის.'); return; }
      setMedia({ type: 'file', name: f.name });
    } });
    const q = encodeURIComponent(`${song.title} ${song.id.startsWith('own-') && song.artist === 'საკუთარი ტექსტი' ? '' : song.artist}`.trim());
    return h('div', { class: 'panel' }, h('h2', {}, 'დაამატე ხმა'),
      h('ol', { class: 'small', style: 'margin:0;padding-left:20px' }, h('li', {}, h('a', { href: `https://www.youtube.com/results?search_query=${q}`, target: '_blank', rel: 'noopener' }, 'იპოვე სიმღერა YouTube-ზე')), h('li', {}, 'დააკოპირე ვიდეოს ბმული და ჩასვი აქ')),
      h('form', { class: 'row', onsubmit: (e) => {
        e.preventDefault();
        const v = L.youtubeId(link.value);
        if (v) setMedia({ type: 'youtube', id: v }); else toast('ეს YouTube ვიდეოს ბმულს არ ჰგავს.');
      } }, link, h('button', { class: 'btn primary' }, 'ვიდეოს დამატება'), btn('აუდიოფაილი', () => file.click()), file, cancel ? btn('გაუქმება', cancel, 'quiet') : null));
  }
  const mediaKey = (m) => m.id || m.name;
  function needsHand() {
    syncNote.textContent = 'ზუსტად ამ ჩანაწერის დროები ბაზაში არ არის. თუ ტექსტი ცდება, გაასწორე ქვემოთ მოცემული ღილაკებით.';
    syncNote.hidden = false; syncBox.open = true;
  }
  /** Look for the timing made for this very recording and switch to it. */
  async function autoFit(asked) {
    const m = song.media, p = player;
    if (!p?.duration()) return;
    fitBtn.disabled = true;
    try {
      const r = await findTiming(song, p.duration());
      if (gone || player !== p || taps) return;
      if (r.state === 'found') {
        closePop(false);
        Object.assign(song, { lines: r.lines, sync: r.sync, duration: r.duration, offset: 0 });
        looped = -1; loopBtn.classList.remove('on'); loopBtn.setAttribute('aria-pressed', false);
        drawLyrics(); paintSync(); paintOffset(); paintPlay();
        toast('ტექსტი ავტომატურად მოერგო ამ ჩანაწერს.');
      }
      song.fitted = mediaKey(m); song.fitState = r.state; save();
      if (r.state !== 'none') { syncNote.hidden = true; if (asked && r.state === 'ok') toast('ამ ჩანაწერის დროები უკვე გამოყენებულია.'); }
      else if (asked || Math.abs(p.duration() - song.duration) > 3) needsHand();
    } catch { if (asked && !gone) toast('ძებნა ვერ მოხერხდა. შეამოწმე ინტერნეტი და სცადე თავიდან.'); }
    finally { fitBtn.disabled = false; }
  }
  function setMedia(m) { song.media = m; song.offset = 0; save(); mount(); }
  function paintSync() {
    syncBox.hidden = !player || song.sync === 'none';
    untimedNote.hidden = song.sync !== 'none' || !!taps;
    tapStart.className = `btn ${song.sync === 'none' ? 'primary' : ''}`;
    tapStart.hidden = !player || song.sync === 'word';
  }
  function paintPlay() {
    const on = !!player?.playing();
    playBtn.replaceChildren(icon(on ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', on ? 'პაუზა' : 'დაკვრა'); playBtn.title = on ? 'პაუზა' : 'დაკვრა';
    cancelAnimationFrame(raf);
    tick();
  }
  async function mount() {
    player?.destroy(); player = null; mediaNote.hidden = true; syncNote.hidden = true;
    looped = -1; loopBtn.classList.remove('on');
    const m = song.media;
    if (!m) { playerBox.replaceChildren(chooser()); extra.replaceChildren(); paintSync(); return; }
    const on = {
      ready() {
        player.rate(rate);
        const d = player.duration(), diff = d - song.duration;
        seek.max = d; tAll.textContent = mmss(d);
        if (m.type !== 'demo' && d) {
          // Never replace times the user set by hand, or their own timed text.
          const own = song.offset || isTapped(song) || (song.id.startsWith('own-') && song.sync !== 'none');
          if (song.fitted !== mediaKey(m) && !own) autoFit();
          else if (!own && song.fitState === 'none' && Math.abs(diff) > 3) needsHand();
        }
        paintPlay();
      },
      state: paintPlay,
      error(msg) { mediaNote.textContent = msg; mediaNote.hidden = false; },
    };
    if (m.type === 'youtube') player = youtubePlayer(host, m.id, on);
    else {
      const blob = m.type === 'demo' ? demoAudio() : await audio.get(song.id).catch(() => null);
      if (gone || song.media !== m) return;
      if (!blob) { song.media = null; save(); mount(); toast('აუდიოფაილი ბრაუზერში აღარ არის. დაამატე თავიდან.'); return; }
      player = audioPlayer(blob, on);
    }
    playerBox.replaceChildren(...(m.type === 'youtube' ? [host] : []), mediaNote, seek, h('div', { class: 'times small muted' }, tNow, tAll),
      h('div', { class: 'deck' }, iconBtn('prev', 'წინა ხაზი', () => goLine(Math.max(0, cur) - 1)), playBtn, iconBtn('next', 'შემდეგი ხაზი', () => goLine(cur + 1)), loopBtn));
    const change = btn('ხმის შეცვლა', () => { player?.pause(); extra.replaceChildren(chooser(() => mount())); }, 'quiet');
    extra.replaceChildren(h('div', { style: 'display:grid;gap:12px' }, speeds, tapStart, syncBox, m.type === 'demo' ? h('p', { class: 'small muted' }, 'აქ მხოლოდ მელოდია ისმის, მომღერლის ხმის გარეშე.') : change));
    paintSync(); paintOffset();
  }

  function tick() {
    if (gone || !player) return;
    const raw = player.time();
    if (!seeking) { seek.value = raw; tNow.textContent = mmss(raw); }
    if (timed()) {
      const t = now();
      const looping = looped >= 0 && player.playing();
      // YouTube keeps reporting the old time briefly after a seek, so don't seek again at once.
      if (looping && t >= song.lines[looped].e && Date.now() - loopedAt > 800) { loopedAt = Date.now(); player.seek(song.lines[looped].s + song.offset - 0.05); }
      const l = song.lines[looped], i = l && t > l.s - 1 && t < l.e + 1 ? looped : L.indexAt(song.lines, t);
      if (i !== cur) {
        rows[cur]?.el.classList.remove('active');
        cur = i;
        rows[i]?.el.classList.add('active');
        if (i >= 0 && player.playing() && Date.now() - userScroll > 4000 && !pop) rows[i].el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      const ws = song.lines[i]?.w, k = ws ? L.indexAt(ws, t) : -1;
      const w = k >= 0 && t < ws[k].e ? rows[i].spans[k] : null;
      if (w !== curWord) { curWord?.classList.remove('now'); w?.classList.add('now'); curWord = w; }
    }
    if (player.playing()) raf = requestAnimationFrame(tick);
  }
  // Animation frames stop in a background tab, and YouTube reports a paused seek late; this covers both.
  const slow = setInterval(() => { cancelAnimationFrame(raf); tick(); }, 300);

  const onKey = (e) => {
    if (pop || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, summary')) return;
    if (e.code === 'Space') {
      if (taps) { e.preventDefault(); if (!e.repeat) tap(); } else if (!e.target.closest?.('button, a')) { e.preventDefault(); toggle(); }
    } else if (!taps && player && timed()) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); goLine(Math.max(0, cur) - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); goLine(cur + 1); }
    }
  };
  // A focused button would also fire a click on Space keyup, which would count one tap twice.
  const onKeyUp = (e) => { if (taps && e.code === 'Space') e.preventDefault(); };
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);

  const doneBtn = btn('', () => { song.done = !song.done; save(); paintDone(); });
  const paintDone = () => { doneBtn.textContent = song.done ? 'გარჩეულია ✓' : 'მონიშნე გარჩეულად'; doneBtn.classList.toggle('on', song.done); };
  paintDone();
  root.append(h('div', { class: 'song' },
    h('div', { class: 'side' }, h('div', {}, h('h1', {}, song.title), h('p', { class: 'muted' }, song.artist)), playerBox, extra, h('div', { class: 'row' }, doneBtn)),
    h('div', {}, tapBar, untimedNote, lyrics)));
  drawLyrics(); mount();

  return () => {
    gone = true; cancelAnimationFrame(raf); clearInterval(slow); player?.destroy();
    removeEventListener('wheel', noteScroll); removeEventListener('touchmove', noteScroll);
    document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp);
  };
}

// ---------- library ----------
function libraryView(root) {
  let filter = 'all';
  const box = h('div');
  const tabs = h('div', { class: 'seg', role: 'group', 'aria-label': 'ფილტრი' }, [['all', 'ყველა'], ['open', 'მიმდინარე'], ['done', 'გარჩეული']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': k === filter, onclick: (e) => {
    filter = k; for (const b of tabs.children) b.setAttribute('aria-pressed', b === e.currentTarget); draw();
  } }, t)));
  const draw = () => {
    const all = songs.all(), list = all.filter((s) => filter === 'all' || (filter === 'done') === !!s.done);
    tabs.hidden = !all.length;
    if (!list.length) {
      box.replaceChildren(h('div', { class: 'empty' }, h('p', {}, all.length ? 'ამ სიაში ჯერ არაფერია.' : 'ბიბლიოთეკა ცარიელია. ყოველი გახსნილი სიმღერა აქ თავისით შეინახება.'), all.length ? '' : h('a', { class: 'btn primary', href: '#/' }, 'სიმღერის პოვნა')));
      return;
    }
    box.replaceChildren(h('ul', { class: 'list' }, list.map((s) => h('li', {}, songLink(s), iconBtn('trash', `წაშალე ${s.title}`, () => {
      songs.remove(s.id); draw();
      // The audio file goes only once undo is no longer offered.
      const timer = setTimeout(() => { if (!songs.get(s.id)) audio.remove(s.id).catch(() => {}); }, 8000);
      toast(`„${s.title}“ წაიშალა`, 'დაბრუნება', () => { clearTimeout(timer); songs.save(s); if (box.isConnected) draw(); });
    })))));
  };
  root.append(h('div', { class: 'head' }, h('h1', {}, 'ბიბლიოთეკა'), tabs), box);
  draw();
}

// ---------- vocabulary ----------
const say = (w) => { if (!pronounce(w.word, w.audio)) toast('ამ ბრაუზერს ხმოვანი წარმოთქმა არ აქვს.'); };
function exportCsv() {
  // A leading = + - @ would run as a formula in Excel.
  const cell = (s) => `"${String(s || '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const rows = [['სიტყვა', 'თარგმანი', 'მნიშვნელობა სიმღერაში', 'განმარტება', 'მაგალითი'], ...words.all().map((w) => [w.word, w.ka, w.sense, w.def, w.example])];
  const url = URL.createObjectURL(new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  h('a', { href: url, download: 'leqsikoni.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function vocabView(root) {
  const box = h('div');
  const q = h('input', { class: 'field', type: 'search', placeholder: 'მოძებნე სიტყვა ან თარგმანი', 'aria-label': 'ძებნა ლექსიკონში', oninput: () => draw() });
  const state = h('select', { class: 'field', style: 'flex:0 1 190px', 'aria-label': 'ფილტრი', onchange: () => draw() }, h('option', { value: '' }, 'ყველა სიტყვა'), h('option', { value: 'new' }, 'სასწავლი'), h('option', { value: 'known' }, 'ნასწავლი'));
  const draw = () => {
    const all = words.all();
    if (!all.length) {
      root.replaceChildren(h('div', { class: 'head' }, h('h1', {}, 'ლექსიკონი')), h('div', { class: 'empty' }, h('p', {}, 'ლექსიკონი ცარიელია. სიმღერის ტექსტში დააჭირე სიტყვას და დაამატე აქ.'), h('a', { class: 'btn primary', href: '#/' }, 'სიმღერის პოვნა')));
      return;
    }
    const due = words.due().length, s = q.value.trim().toLowerCase();
    const list = all.filter((w) => (!s || w.word.includes(s) || w.ka.includes(s) || w.sense?.includes(s)) && (!state.value || (state.value === 'known') === (w.level >= LEARNED)));
    box.replaceChildren(
      h('div', { class: 'head' }, h('h1', {}, 'ლექსიკონი'), h('div', { class: 'row' }, h('a', { class: 'btn quiet', href: '#/ai' }, 'AI თარგმანი'), btn('CSV ჩამოტვირთვა', exportCsv, 'quiet'),
        h('button', { type: 'button', class: 'btn primary', disabled: !due, onclick: () => { location.hash = '#/practice'; } }, due ? `გამეორება: ${wordCount(due)}` : 'დღეს ყველაფერი გამეორებულია'))),
      filters, list.length ? h('ul', { class: 'list' }, list.map(entry)) : h('p', { class: 'muted' }, 'ასეთი სიტყვა ვერ მოიძებნა.'));
  };
  const entry = (w) => {
    const song = songs.get(w.songId);
    return h('li', { class: 'entry' }, iconBtn('sound', `მოუსმინე: ${w.word}`, () => say(w)),
      h('div', { class: 'word' }, h('strong', { lang: 'en' }, w.word), ' ', h('span', { class: 'muted small en' }, w.phonetic)),
      h('input', { class: 'field', value: w.ka, placeholder: 'ჩაწერე თარგმანი', 'aria-label': `${w.word}: თარგმანი`, onchange: (e) => { w.ka = e.target.value.trim(); words.save(w); } }),
      h('span', { class: 'dots', role: 'img', 'aria-label': `დონე ${w.level} 5-დან`, title: `დონე ${w.level} 5-დან` }, [1, 2, 3, 4, 5].map((n) => h('i', { class: n <= w.level ? 'f' : '' }))),
      iconBtn('trash', `წაშალე ${w.word}`, () => { words.remove(w.word); updateCount(); draw(); toast(`„${w.word}“ წაიშალა`, 'დაბრუნება', () => { words.save(w); updateCount(); if (root.isConnected && location.hash === '#/vocab') route(); }); }),
      h('p', { class: 'ctx small muted' }, w.sense ? [h('span', { class: 'sense-ka', lang: 'ka' }, `აქ: ${w.sense}`), h('br')] : '', w.example, song ? [' · ', h('a', { href: `#/song/${encodeURIComponent(song.id)}` }, song.title)] : ''));
  };
  const filters = h('div', { class: 'filters' }, q, state);
  // draw() moves the same search field, so put the caret back.
  const keep = draw;
  q.oninput = () => { const p = q.selectionStart; keep(); q.focus(); q.setSelectionRange(p, p); };
  root.append(box);
  draw();
}

function practiceView(root) {
  const queue = words.due().slice(0, 20), total = queue.length;
  let knew = 0;
  const box = h('div');
  root.append(h('div', { class: 'head' }, h('h1', {}, 'გამეორება'), h('a', { class: 'btn quiet', href: '#/vocab' }, 'ლექსიკონში დაბრუნება')), box);
  const next = () => {
    const w = queue.shift();
    if (!w) {
      box.replaceChildren(h('div', { class: 'panel card' }, h('p', { class: 'ka' }, total ? `მორჩა! იცოდი ${knew} სიტყვა ${total}-დან.` : 'დღეს გასამეორებელი სიტყვა არ არის.'), h('a', { class: 'btn primary', href: '#/vocab' }, 'ლექსიკონი')));
      return;
    }
    const grade = (ok) => { words.grade(w.word, ok); if (ok) knew++; next(); };
    const answer = h('div', { style: 'display:grid;gap:16px;justify-items:center' });
    const reveal = btn('აჩვენე თარგმანი', () => {
      answer.replaceChildren(h('p', { class: 'ka' }, w.ka || 'თარგმანი ჩაწერილი არ არის'), w.sense ? h('p', {}, `აქ: ${w.sense}`) : '', h('p', { class: 'muted en' }, w.example), h('div', { class: 'row' }, btn('არ ვიცოდი', () => grade(false)), btn('ვიცოდი', () => grade(true), 'primary')));
      answer.querySelector('.btn.primary').focus();
    }, 'primary');
    answer.append(reveal);
    box.replaceChildren(h('div', { class: 'panel card' }, h('p', { class: 'muted small' }, `${total - queue.length} / ${total}`), h('p', { class: 'big', lang: 'en' }, w.word), iconBtn('sound', 'მოუსმინე', () => say(w)), answer));
    reveal.focus();
  };
  next();
}

// ---------- router ----------
let cleanup = null;
function route() {
  closePop(false);
  cleanup?.(); cleanup = null;
  const [, name = '', arg = ''] = location.hash.split('/');
  const root = $('#view');
  root.replaceChildren();
  const views = { '': [homeView, 'home'], own: [ownView, 'home'], ai: [aiView, ''], song: [songView, ''], library: [libraryView, 'library'], vocab: [vocabView, 'vocab'], practice: [practiceView, 'vocab'] };
  const [view, tab] = Object.hasOwn(views, name) ? views[name] : views[''];
  for (const a of document.querySelectorAll('nav a')) if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  updateCount();
  scrollTo({ top: 0, behavior: 'instant' });
  cleanup = view(root, decodeURIComponent(arg)) || null;
}
addEventListener('hashchange', () => { route(); $('#view').focus({ preventScroll: true }); });
route();
