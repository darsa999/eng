// Live 3D background. It only watches the page (address, player button, highlighted word) and never changes the app itself.
import * as THREE from '../vendor/three.js';
import { buildScene, SKY } from './scenes.js';
import { THEMES, songTheme } from './genre.js';

const PREF = 'bg-choice';
const box = document.createElement('div'), canvas = document.createElement('canvas');
box.className = 'bg3d'; box.setAttribute('aria-hidden', 'true'); box.append(canvas);
const lightQuery = matchMedia('(prefers-color-scheme: light)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
let choice = 'auto';
try { choice = localStorage.getItem(PREF) || 'auto'; } catch { /* storage blocked */ }
if (!['auto', 'off'].includes(choice) && !Object.hasOwn(THEMES, choice)) choice = 'auto';

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' }); } catch { /* no WebGL: the plain page stays */ }

if (renderer) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.1, 90);
  const key = new THREE.DirectionalLight('#ffffff', 2.4), rim = new THREE.PointLight('#ffffff', 160, 60);
  key.position.set(6, 9, 12); rim.position.set(-10, 4, 7);
  scene.add(key, rim, new THREE.HemisphereLight('#ffffff', '#40406a', 1.5));

  const state = { theme: null, parts: [], t: 0, energy: 0.3, pulse: 0, playing: false, x: 0, y: 0, frames: 0 };
  let raf = 0, last = 0, swap = 0, request = 0;

  function clear() {
    for (const { obj } of state.parts) {
      scene.remove(obj);
      obj.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); });
    }
    state.parts = [];
  }
  function build(theme) {
    const dark = !lightQuery.matches;
    clear();
    state.theme = theme;
    state.parts = buildScene(theme, { dark, low: innerWidth < 700 });
    for (const { obj } of state.parts) scene.add(obj);
    const [top, bottom] = SKY[theme][dark ? 0 : 1];
    box.style.background = `linear-gradient(170deg, ${top}, ${bottom})`;
    box.dataset.theme = theme;
    frame(0);
  }
  function show(theme) {
    clearTimeout(swap);
    if (theme === state.theme) { box.classList.remove('swap'); return; }
    if (!state.theme) { build(theme); return; }
    box.classList.add('swap');
    swap = setTimeout(() => { build(theme); box.classList.remove('swap'); }, calm.matches ? 0 : 550);
  }

  function resize() {
    const w = innerWidth, hh = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 1.25 : 1.5));
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh; camera.updateProjectionMatrix();
    if (state.theme) frame(0);
  }
  function frame(dt) {
    state.energy += ((state.playing ? 1 : 0.25) - state.energy) * Math.min(1, dt * 1.5);
    state.pulse = Math.max(0, state.pulse - dt * 3.2);
    const step = dt * (0.55 + state.energy * 0.55);
    state.t += step;
    for (const p of state.parts) p.tick({ t: state.t, dt: step, energy: state.energy, pulse: state.pulse });
    camera.position.x += (state.x * 1.3 - camera.position.x) * Math.min(1, dt * 2);
    camera.position.y += (state.y * 0.8 - camera.position.y) * Math.min(1, dt * 2);
    camera.position.z = 16; camera.lookAt(0, 0, -4);
    renderer.render(scene, camera);
    state.frames++;
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 15) return; // no need for more than about 60 frames a second
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    frame(dt);
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (choice === 'off') return;
    if (!calm.matches && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } else if (state.theme) frame(0);
  }

  function currentSong() {
    const id = location.hash.match(/^#\/song\/([^/]+)/)?.[1];
    if (!id) return null;
    try { return JSON.parse(localStorage.getItem('songs'))?.[decodeURIComponent(id)] || null; } catch { return null; }
  }
  async function apply() {
    const mine = ++request;
    const off = choice === 'off';
    document.documentElement.classList.toggle('has-bg3d', !off);
    box.hidden = off;
    if (!off) {
      const theme = choice === 'auto' ? await songTheme(currentSong()) : choice;
      if (mine !== request) return;
      show(theme);
    }
    run();
  }

  // The page itself says when music plays and which word is being sung.
  function watch() {
    const playing = !!document.querySelector('.deck .play[aria-label="პაუზა"]');
    if (playing !== state.playing) state.playing = playing;
  }
  let word = null;
  new MutationObserver(() => {
    watch();
    const now = document.querySelector('.w.now');
    if (now && now !== word) state.pulse = 1;
    word = now;
  }).observe(document.querySelector('#view'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-label'] });

  const select = document.createElement('select');
  select.className = 'bg-select';
  select.setAttribute('aria-label', 'ფონი');
  for (const [v, text] of [['auto', 'ფონი: ჟანრით'], ...Object.entries(THEMES).map(([k, t]) => [k, `ფონი: ${t}`]), ['off', 'ფონი: გამორთული']]) select.add(new Option(text, v));
  select.value = choice;
  select.addEventListener('change', () => { choice = select.value; try { localStorage.setItem(PREF, choice); } catch { /* applies until reload */ } apply(); });

  document.body.prepend(box);
  document.body.append(select);
  addEventListener('resize', resize);
  addEventListener('hashchange', apply);
  addEventListener('pointermove', (e) => { state.x = (e.clientX / innerWidth - 0.5) * 2; state.y = (0.5 - e.clientY / innerHeight) * 2; }, { passive: true });
  document.addEventListener('visibilitychange', run);
  calm.addEventListener('change', run);
  lightQuery.addEventListener('change', () => { if (state.theme) build(state.theme); });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  resize();
  apply();
}
