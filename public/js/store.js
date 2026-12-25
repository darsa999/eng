const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const state = { songs: read('songs', {}), words: read('words', {}) };
let onError = () => {};
export const onStoreError = (f) => { onError = f; };
const write = (k) => { try { localStorage.setItem(k, JSON.stringify(state[k])); return true; } catch { onError(); return false; } };

export const songs = {
  all: () => Object.values(state.songs).sort((a, b) => b.opened - a.opened),
  get: (id) => state.songs[id],
  save(song) { state.songs[song.id] = song; return write('songs'); },
  remove(id) { delete state.songs[id]; write('songs'); },
};

const DAY = 864e5, STEPS = [0, 1, 3, 7, 14, 30];
export const LEARNED = 4;
export const words = {
  all: () => Object.values(state.words).sort((a, b) => b.added - a.added),
  get: (w) => (Object.hasOwn(state.words, w) ? state.words[w] : undefined),
  save(e) { state.words[e.word] = e; return write('words'); },
  remove(w) { delete state.words[w]; write('words'); },
  due: (now = Date.now()) => Object.values(state.words).filter((w) => (w.due || 0) <= now).sort((a, b) => (a.due || 0) - (b.due || 0)),
  grade(w, knew) {
    const e = state.words[w];
    if (!e) return;
    e.level = knew ? Math.min(STEPS.length - 1, (e.level || 0) + 1) : 0;
    e.due = Date.now() + STEPS[e.level] * DAY;
    write('words');
  },
};

// Uploaded audio is too big for localStorage.
function db() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('striqoni', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('audio');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('audio', mode), r = fn(t.objectStore('audio'));
    t.oncomplete = () => { ok(r.result); d.close(); };
    t.onerror = t.onabort = () => { no(t.error); d.close(); };
  });
}
export const audio = {
  put: (id, blob) => tx('readwrite', (s) => s.put(blob, id)),
  get: (id) => tx('readonly', (s) => s.get(id)),
  remove: (id) => tx('readwrite', (s) => s.delete(id)),
};
