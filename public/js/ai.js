// Client for the server's contextual translation routes.
let last = { at: 0, promise: null };
/** @returns {Promise<string>} 'on', or why AI translation isn't available */
export function aiStatus(fresh = false) {
  if (fresh || !last.promise || Date.now() - last.at > 30_000) {
    last = { at: Date.now(), promise: fetch('/api/ai').then(async (r) => (r.ok ? (await r.json()).status : 'off'), () => 'server') };
  }
  return last.promise;
}

const done = new Map();
async function ask(kind, body) {
  const id = kind + JSON.stringify(body);
  if (done.has(id)) return done.get(id);
  let r;
  try {
    r = await fetch(`/api/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new Error('server'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (d.error === 'auth' || d.error === 'off') last.promise = null;
    throw new Error(d.error || 'failed');
  }
  done.set(id, d);
  return d;
}
const cut = (s, n) => (s || '').slice(0, n);
const around = (c) => ({ line: cut(c.line, 400), previous: cut(c.previous, 400), next: cut(c.next, 400), title: cut(c.title, 160), artist: cut(c.artist, 160) });

/** @returns {Promise<{meaning, note, phrase, phraseMeaning}>} */
export const explainWord = (word, context) => ask('word', { word: cut(word, 60), ...around(context) });
/** @returns {Promise<{translation, note}>} */
export const explainLine = (context) => ask('line', around(context));

export const AI_ERRORS = {
  off: 'AI თარგმანი ჩართული არ არის.',
  auth: 'Claude-ის გასაღები არასწორია ან ვადა გაუვიდა.',
  credit: 'Claude-ის ანგარიშზე თანხა ამოიწურა. შეავსე Console-ში, Billing-ის გვერდზე.',
  busy: 'AI ახლა გადატვირთულია. სცადე ერთ წუთში.',
  network: 'Claude-თან დაკავშირება ვერ მოხერხდა. შეამოწმე ინტერნეტი.',
  server: 'აპის სერვერი გათიშულია. თავიდან გაუშვი start.bat.',
  declined: 'AI-მ ამ ხაზის ახსნაზე უარი თქვა.',
  failed: 'AI-მ პასუხი ვერ დააბრუნა. სცადე თავიდან.',
};
