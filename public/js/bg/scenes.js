// Building blocks for the 3D backgrounds. Each returns { obj, tick({ t, dt, energy, pulse }) }.
import * as THREE from '../vendor/three.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const color = (c) => new THREE.Color(c);
const glossy = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 0.35, emissive: c, emissiveIntensity: 0.18, ...extra });

// ---------- flowing staff lines / strings ----------
const waveY = (x, t) => Math.sin(x * 0.22 + t * 0.5) * 1.5 + Math.sin(x * 0.09 - t * 0.3) * 1.2;
const waveZ = (x, t) => Math.sin(x * 0.13 + t * 0.35) * 2;

function ribbons({ count, gap, width, colors, strings = false }) {
  const obj = new THREE.Group(), geo = new THREE.PlaneGeometry(64, 1, 300, 1);
  const mats = Array.from({ length: count }, (_, i) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, amp: { value: 0 }, off: { value: (i - (count - 1) / 2) * gap }, n: { value: i }, w: { value: strings ? width * (0.6 + i * 0.22) : width }, a: { value: color(colors[0]) }, b: { value: color(colors[1]) } },
    vertexShader: `uniform float t, amp, off, n, w; varying float x;
      void main() { vec3 p = position; x = p.x; float side = p.y * w;
        ${strings ? 'p.y = off + side + sin(p.x * 0.75 + n) * sin(t * (17.0 + n * 3.0)) * amp * 0.34 * cos(p.x * 0.049); p.z = off * 0.5;'
    : 'p.y = off + side + sin(p.x * 0.22 + t * 0.5) * 1.5 + sin(p.x * 0.09 - t * 0.3) * 1.2; p.z = sin(p.x * 0.13 + t * 0.35) * 2.0;'}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 a, b; uniform float t, amp; varying float x;
      void main() { float m = 0.5 + 0.5 * sin(x * 0.12 - t * 0.6); float glow = pow(0.5 + 0.5 * sin(x * 0.35 - t * 2.2), 8.0) * amp;
        gl_FragColor = vec4(mix(a, b, m) + glow * 0.5, (0.55 + 0.45 * glow) * smoothstep(32.0, 18.0, abs(x)));
        #include <colorspace_fragment>
      }`,
  }));
  for (const m of mats) { const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; obj.add(mesh); }
  let amp = 0;
  return { obj, tick({ t, energy, pulse }) { amp = Math.max(energy * 0.45, pulse); for (const m of mats) { m.uniforms.t.value = t; m.uniforms.amp.value = amp; } } };
}

// ---------- 3D notes ----------
function noteFactory() {
  const head = new THREE.SphereGeometry(0.42, 24, 18).scale(1.15, 0.8, 0.62).rotateZ(0.35);
  const stem = new THREE.CylinderGeometry(0.055, 0.055, 1.9, 10).translate(0.42, 1.02, 0);
  const beam = new THREE.BoxGeometry(1.36, 0.24, 0.12).translate(1.07, 1.88, 0);
  const flag = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.42, 1.95, 0], [0.62, 1.5, 0.05], [1.02, 1.2, 0.08], [0.9, 0.6, 0]].map((p) => new THREE.Vector3(...p))), 20, 0.075, 8);
  return (c) => {
    const g = new THREE.Group(), m = glossy(c), add = (geo, x = 0) => { const o = new THREE.Mesh(geo, m); o.position.x = x; g.add(o); };
    add(head); add(stem);
    if (Math.random() < 0.45) { add(head, 1.3); add(stem, 1.3); add(beam); } else if (Math.random() < 0.8) add(flag);
    return g;
  };
}
function notes({ count, colors, onStaff = false }) {
  const obj = new THREE.Group(), make = noteFactory();
  const list = Array.from({ length: count }, (_, i) => {
    const o = make(pick(colors));
    o.scale.setScalar(onStaff ? rnd(0.62, 0.8) : rnd(0.45, 1.15));
    obj.add(o);
    return { o, x: -24 + (48 / count) * (i + rnd(0, 0.6)), y: onStaff ? (Math.floor(rnd(0, 5)) - 2) * 0.62 : rnd(-9, 9), z: onStaff ? 0.25 : rnd(-9, 2), v: rnd(0.5, 1.1), s: rnd(0, 6), base: o.scale.x };
  });
  return { obj, tick({ t, dt, energy, pulse }) {
    for (const n of list) {
      if (onStaff) {
        n.x -= dt * (0.5 + energy); if (n.x < -24) n.x += 48;
        n.o.position.set(n.x, waveY(n.x, t) + n.y, waveZ(n.x, t) + n.z);
        n.o.rotation.set(0, Math.sin(t * 0.7 + n.s) * 0.45, Math.cos(n.x * 0.22 + t * 0.5) * 0.3);
      } else {
        n.y += dt * n.v * (0.35 + energy * 0.8); if (n.y > 11) { n.y = -11; n.x = rnd(-20, 20); }
        n.o.position.set(n.x + Math.sin(t * 0.4 + n.s) * 1.2, n.y, n.z);
        n.o.rotation.set(Math.sin(t * 0.5 + n.s) * 0.25, t * 0.35 * n.v + n.s, Math.sin(t * 0.6 + n.s) * 0.25);
      }
      n.o.scale.setScalar(n.base * (1 + pulse * 0.16));
    }
  } };
}

// ---------- soft particles ----------
function particles({ count, colors, size = 26, speed = 0.4, sway = 1, dark }) {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(count * 3), col = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([rnd(-24, 24), rnd(-13, 13), rnd(-14, 7)], i * 3);
    color(pick(colors)).toArray(col, i * 3);
    seed[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('tint', new THREE.BufferAttribute(col, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { t: { value: 0 }, travel: { value: 0 }, pulse: { value: 0 }, size: { value: size * Math.min(devicePixelRatio, 1.5) }, sway: { value: sway } },
    vertexShader: `attribute vec3 tint; attribute float seed; uniform float t, travel, pulse, size, sway; varying vec3 c; varying float a;
      void main() { vec3 p = position; p.y = mod(p.y + 13.0 + travel * (0.5 + seed), 26.0) - 13.0; p.x += sin(t * (0.3 + seed * 0.5) + seed * 40.0) * sway;
        vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = size * (0.35 + seed) * (1.0 + pulse * 0.6) * 10.0 / max(1.0, -v.z);
        c = tint; a = (0.35 + 0.65 * abs(sin(t * (0.5 + seed) + seed * 30.0))) * smoothstep(13.0, 9.0, abs(p.y)); }`,
    fragmentShader: `varying vec3 c; varying float a; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(c, a * pow(max(0.0, 1.0 - d), 1.8));
      #include <colorspace_fragment>
    }`,
  });
  const obj = new THREE.Points(geo, m); obj.frustumCulled = false;
  return { obj, tick({ t, dt, energy, pulse }) { m.uniforms.t.value = t; m.uniforms.travel.value += dt * speed * (0.5 + energy); m.uniforms.pulse.value = pulse; } };
}

// ---------- coloured light behind everything ----------
function glow({ spots, dark }) {
  const obj = new THREE.Group();
  const items = spots.map(([c, x, y, r, z = -18], i) => {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { c: { value: color(c) }, k: { value: 0.5 } },
      vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 c; uniform float k; varying vec2 v; void main() { float d = length(v - 0.5) * 2.0; gl_FragColor = vec4(c, k * pow(max(0.0, 1.0 - d), 1.7));
        #include <colorspace_fragment>
      }` });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), m); o.position.set(x, y, z); o.renderOrder = -1; obj.add(o);
    return { o, m, x, y, i };
  });
  return { obj, tick({ t, energy, pulse }) { for (const s of items) { s.o.position.x = s.x + Math.sin(t * 0.17 + s.i * 2) * 3; s.o.position.y = s.y + Math.cos(t * 0.13 + s.i) * 2; s.m.uniforms.k.value = 0.42 + energy * 0.12 + pulse * 0.12; } } };
}

// ---------- equalizer skyline ----------
function equalizer({ cols = 44, rows = 4, colors }) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 1, 0.62).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4 }), cols * rows);
  const d = new THREE.Object3D(), A = color(colors[0]), B = color(colors[1]), h = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) mesh.setColorAt(r * cols + c, A.clone().lerp(B, c / cols).multiplyScalar(1 - r * 0.17));
  mesh.position.y = -8; mesh.frustumCulled = false;
  return { obj: mesh, tick({ t, dt, energy, pulse }) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, n = Math.abs(Math.sin(c * 0.55 + t * 1.7 + r) * Math.sin(c * 0.21 - t * 1.1 + r * 2) + 0.35 * Math.sin(c * 1.7 + t * 3.1));
      const goal = 0.5 + n * (1.5 + energy * 3.2 + pulse * 1.8) + r * 0.7;
      h[i] += (goal - h[i]) * Math.min(1, dt * 7);
      d.position.set((c - (cols - 1) / 2) * 0.86, 0, 1 - r * 2.1); d.scale.set(1, h[i], 1); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  } };
}

// ---------- vinyl records ----------
function vinyl({ items }) {
  const obj = new THREE.Group();
  const list = items.map(([label, x, y, z, r]) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = '#0c0c12'; g.fillRect(0, 0, 512, 512);
    for (let k = 92; k < 250; k += 3) { g.strokeStyle = `rgba(255,255,255,${0.04 + 0.1 * Math.random()})`; g.beginPath(); g.arc(256, 256, k, 0, 7); g.stroke(); }
    // Two highlights make the spin visible.
    for (const a of [0.4, 0.4 + Math.PI]) { const s = g.createConicGradient(a, 256, 256); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(0.05, 'rgba(255,255,255,.3)'); s.addColorStop(0.1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 512, 512); }
    g.fillStyle = label; g.beginPath(); g.arc(256, 256, 84, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(212, 206, 88, 8); g.fillRect(226, 222, 60, 5);
    g.fillStyle = '#0c0c12'; g.beginPath(); g.arc(256, 256, 11, 0, 7); g.fill();
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.3 }), edge = new THREE.MeshStandardMaterial({ color: '#15151d', roughness: 0.4 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.09, 96), [edge, face, face]), tilt = new THREE.Group();
    tilt.add(disc); tilt.position.set(x, y, z); obj.add(tilt);
    return { disc, tilt, y, s: rnd(0, 6) };
  });
  return { obj, tick({ t, dt, energy, pulse }) { for (const v of list) {
    v.disc.rotation.y -= dt * (0.5 + energy * 2.6);
    v.tilt.rotation.set(1.12 + Math.sin(t * 0.3 + v.s) * 0.16, 0, Math.sin(t * 0.23 + v.s) * 0.28);
    v.tilt.position.y = v.y + Math.sin(t * 0.5 + v.s) * 0.5; v.tilt.scale.setScalar(1 + pulse * 0.05);
  } } };
}

// ---------- neon terrain ----------
function terrain({ colors, dark }) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { go: { value: 0 }, amp: { value: 1 }, a: { value: color(colors[0]) }, b: { value: color(colors[1]) } },
    vertexShader: `uniform float go, amp; varying vec2 g; varying float h, far;
      void main() { vec3 p = position; g = vec2(p.x, p.y + go); float edge = smoothstep(3.0, 15.0, abs(p.x));
        h = (sin(g.x * 0.5) * cos(g.y * 0.42) + sin(g.x * 0.23 + g.y * 0.31)) * edge; h = max(h, 0.0); p.z += h * 2.3 * amp; far = smoothstep(26.0, 4.0, p.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 a, b; varying vec2 g; varying float h, far;
      void main() { vec2 w = fwidth(g); vec2 d = abs(fract(g - 0.5) - 0.5) / w; float line = 1.0 - min(min(d.x, d.y) / 1.6, 1.0);
        line *= 1.0 - smoothstep(0.25, 0.7, max(w.x, w.y)); gl_FragColor = vec4(mix(a, b, clamp(h * 0.7, 0.0, 1.0)), (line * 0.95 + 0.05) * far);
        #include <colorspace_fragment>
      }` });
  const obj = new THREE.Mesh(new THREE.PlaneGeometry(60, 52, 120, 104), m); obj.rotation.x = -Math.PI / 2 + 0.12; obj.position.set(0, -5.5, -8); obj.frustumCulled = false;
  return { obj, tick({ dt, energy, pulse }) { m.uniforms.go.value += dt * (0.8 + energy * 3); m.uniforms.amp.value = 0.7 + energy * 0.4 + pulse * 0.45; } };
}
function sun({ colors, y = 3.4 }) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, a: { value: color(colors[0]) }, b: { value: color(colors[1]) } },
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 a, b; uniform float t; varying vec2 v; void main() { float d = length(v - 0.5) * 2.0; float band = v.y < 0.55 ? step(0.16 + (0.55 - v.y) * 0.95, fract(v.y * 13.0 - t * 0.12)) : 1.0;
      gl_FragColor = vec4(mix(b, a, v.y), smoothstep(1.0, 0.985, d) * band * 0.9);
      #include <colorspace_fragment>
    }` });
  const obj = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), m); obj.position.set(0, y, -26);
  return { obj, tick({ t, pulse }) { m.uniforms.t.value = t; obj.scale.setScalar(1 + pulse * 0.05); } };
}

// ---------- mirror ball ----------
function mirrorBall({ x, y, z, r, colors }) {
  const geo = new THREE.IcosahedronGeometry(r, 7), n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) { const c = color(pick(colors)).lerp(color('#ffffff'), rnd(0, 0.55)); for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.16, metalness: 0.55 })); obj.position.set(x, y, z);
  return { obj, tick({ dt, energy, pulse }) { obj.rotation.y += dt * (0.2 + energy * 0.6); obj.scale.setScalar(1 + pulse * 0.07); } };
}

// ---------- piano keys on a wave ----------
function piano({ count = 42, accent }) {
  const obj = new THREE.Group(), d = new THREE.Object3D(), white = color('#f4f1ea'), black = color('#14141c'), hot = color(accent);
  const W = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.35, 5).translate(0, 0, 2.5), new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.05 }), count);
  const B = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.42, 3).translate(0, 0.34, 1.5), new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.3 }), count);
  for (const m of [W, B]) { m.frustumCulled = false; obj.add(m); }
  const press = new Float32Array(count), c = new THREE.Color();
  let wait = 0, armed = true;
  const hit = () => { press[Math.floor(rnd(count * 0.2, count * 0.8))] = 1; };
  obj.position.set(0, -4.6, -3); obj.rotation.x = 0.42;
  return { obj, tick({ t, dt, energy, pulse }) {
    if (pulse > 0.9 && armed) { hit(); hit(); armed = false; } else if (pulse < 0.7) armed = true;
    if ((wait -= dt * (0.4 + energy)) < 0) { hit(); wait = rnd(0.35, 0.9); }
    for (let i = 0; i < count; i++) {
      press[i] = Math.max(0, press[i] - dt * 1.8);
      const x = (i - (count - 1) / 2) * 0.96, y = Math.sin(x * 0.2 + t * 0.6) * 0.9 + Math.sin(x * 0.07 - t * 0.3) * 0.8, slope = Math.cos(x * 0.2 + t * 0.6) * 0.18;
      d.position.set(x, y - press[i] * 0.25, Math.sin(x * 0.12 + t * 0.2) * 1.2); d.rotation.set(press[i] * 0.07, 0, slope); d.scale.setScalar(1); d.updateMatrix(); W.setMatrixAt(i, d.matrix);
      W.setColorAt(i, c.copy(white).lerp(hot, press[i]));
      d.position.x += 0.48; d.position.y += press[i] * 0.25; d.rotation.x = 0;
      if ([2, 6].includes(i % 7)) d.scale.setScalar(0.0001); // no black key between E-F and B-C
      d.updateMatrix(); B.setMatrixAt(i, d.matrix); B.setColorAt(i, black);
    }
    for (const m of [W, B]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  } };
}

// ---------- layered hills / sea ----------
function layers({ colors, sea = false }) {
  const obj = new THREE.Group();
  const mats = colors.map((c, i) => {
    const m = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, c: { value: color(c) }, n: { value: i } },
      vertexShader: `uniform float t, n; varying float top; void main() { vec3 p = position; top = uv.y;
        if (uv.y > 0.5) p.y += ${sea ? 'sin(p.x * 0.45 + t * (0.7 + n * 0.12) + n * 2.0) * 0.55 + sin(p.x * 0.17 - t * 0.4 + n) * 0.6' : 'sin(p.x * 0.16 + t * 0.05 * (n + 1.0) + n * 2.1) * 1.4 + sin(p.x * 0.37 + n * 5.0 + t * 0.03) * 0.5'};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec3 c; varying float top; void main() { gl_FragColor = vec4(c * (0.6 + 0.5 * top), 1.0);
        #include <colorspace_fragment>
      }` });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(90, 9, 180, 1), m); o.position.set(0, -6.5 - i * 1.5, -17 + i * 3); o.frustumCulled = false; obj.add(o);
    return m;
  });
  return { obj, tick({ t }) { for (const m of mats) m.uniforms.t.value = t; } };
}

// ---------- themes ----------
// sky: page gradient [top, bottom] for dark and light mode. low: quiet devices get fewer objects.
export const SKY = {
  studio: [['#0f1230', '#2a1a52'], ['#e6ebff', '#f6dfee']], pop: [['#2a0f45', '#5a1650'], ['#ffe3f1', '#e0e4ff']],
  rock: [['#12090c', '#47110f'], ['#f7e6df', '#f3c5b6']], electronic: [['#070820', '#2b0a4f'], ['#dfe8ff', '#f1d9ff']],
  hiphop: [['#120d24', '#3b1c4f'], ['#efe6ff', '#ffe9c4']], soul: [['#1d0a22', '#5a1836'], ['#fbe3e8', '#f3d3ee']],
  jazz: [['#0b1220', '#3a2412'], ['#f4ead8', '#e2d3bd']], acoustic: [['#1a1c35', '#7a3b1f'], ['#fff0d6', '#ffd9b8']],
  classical: [['#0b1024', '#22315e'], ['#edf0fa', '#d8def3']], latin: [['#06222c', '#0f5a4c'], ['#dcf6ee', '#ffeec2']],
};

export function buildScene(name, { dark, low }) {
  const n = (x) => Math.round(x * (low ? 0.55 : 1)), p = (o) => particles({ dark, ...o, count: n(o.count) }), g = (...spots) => glow({ dark, spots });
  const staff = (colors) => ribbons({ count: 5, gap: 0.62, width: 0.075, colors });
  switch (name) {
    case 'pop': return [g(['#ff4fa0', -10, 5, 15], ['#5b6cff', 12, -4, 16]), mirrorBall({ x: 9.5, y: 4.4, z: -5, r: 2.5, colors: ['#ff6fb5', '#ffd62e', '#7f8cff', '#5ee0ff'] }), staff(['#ff6fb5', '#ffd62e']), notes({ count: n(13), onStaff: true, colors: ['#ff5aa8', '#ffd62e', '#6d7cff', '#38d0f2'] }), p({ count: 150, colors: ['#ff8cc6', '#ffd62e', '#9aa5ff'], size: 24 })];
    case 'rock': {
      const s = ribbons({ count: 6, gap: 1.15, width: 0.07, strings: true, colors: dark ? ['#ffb27a', '#ff3b24'] : ['#8c1d10', '#e2451f'] }); s.obj.rotation.z = -0.2;
      return [g(['#ff3a1a', 9, -7, 17], ['#a3122a', -12, 5, 14]), s, notes({ count: n(7), colors: ['#ff4a2a', '#c9ccd6', '#ff9a3d'] }), p({ count: 340, colors: ['#ff6a2a', '#ffb347', '#ff3b24'], size: 12, speed: 2.3, sway: 1.6 })];
    }
    case 'electronic': return [g(['#ff2fd0', 0, 2, 17], ['#1fb6ff', -13, -3, 13]), sun({ colors: ['#ffd23f', '#ff2f9e'] }), terrain({ dark, colors: dark ? ['#2f7bff', '#ff4fe0'] : ['#3a55e0', '#c51fae'] }), p({ count: 170, colors: ['#6fe3ff', '#ff7ae6'], size: 13, speed: 0.25 })];
    case 'hiphop': return [g(['#a44bff', -9, 4, 16], ['#ffb01f', 11, -5, 14]), equalizer({ cols: low ? 26 : 44, colors: ['#8a3ffc', '#ffb01f'] }), vinyl({ items: [['#ffb01f', 9, 4.2, -3, 3.3], ['#b06bff', -10, 5, -7, 2.8]] }), p({ count: 90, colors: ['#ffce5c', '#c79bff'], size: 18 })];
    case 'soul': return [g(['#ff3d7a', -8, 3, 17], ['#a14bff', 11, -3, 15], ['#ffb25c', 2, -9, 11]), vinyl({ items: [['#ff5c8f', -9.5, 3.6, -4, 3.1]] }), staff(['#ff8fb0', '#ffc67a']), notes({ count: n(9), onStaff: true, colors: ['#ff6f9c', '#ffc06a', '#c88bff'] }), p({ count: 70, colors: ['#ff8fb0', '#ffc67a', '#c88bff'], size: 62, speed: 0.25 })];
    case 'jazz': return [g(['#ffae42', 8, 6, 15], ['#2c62b8', -12, -2, 15]), vinyl({ items: [['#e0a33a', 9.5, 3.4, -4, 3.5]] }), notes({ count: n(15), colors: ['#e8b04a', '#f0d59a', '#b9782e'] }), p({ count: 80, colors: ['#ffc562', '#ffe2a8', '#6fa0e8'], size: 50, speed: 0.22 })];
    case 'acoustic': return [g(['#ffb347', 6, 2, 17], ['#ff7a4a', -9, -2, 15]), layers({ colors: dark ? ['#6b3a34', '#4c2c33', '#33212f', '#1d1624'] : ['#eab88d', '#d99e78', '#bd8465', '#9b6a55'] }), notes({ count: n(8), colors: ['#ffc35c', '#e98a4b', '#8fb573'] }), p({ count: 130, colors: ['#ffe08a', '#ffc35c'], size: 20, speed: 0.3, sway: 2 })];
    case 'latin': return [g(['#ffc83d', 8, 5, 16], ['#12c29a', -11, -2, 16]), sun({ colors: ['#ffe066', '#ff7a3d'], y: 4 }), layers({ sea: true, colors: dark ? ['#127a74', '#0e6468', '#0b4d58', '#083a47'] : ['#6fd3c0', '#4bbdb1', '#33a5a1', '#268b8d'] }), notes({ count: n(10), colors: ['#ffc83d', '#ff6b4a', '#2fd6a8'] }), p({ count: 90, colors: ['#ffe066', '#6ff0cf'], size: 20 })];
    case 'classical': return [g(['#6f8cff', -9, 5, 17], ['#e8c77a', 10, 0, 13]), piano({ count: low ? 24 : 42, accent: '#e9b949' }), notes({ count: n(8), colors: ['#e9c46a', '#dfe5ff', '#8ea2ff'] }), p({ count: 200, colors: ['#ffffff', '#cfd9ff', '#f3d998'].map((c) => (dark ? c : '#8b98d6')), size: 11, speed: 0.18 })];
    default: return [g(['#6d5cff', -10, 4, 16], ['#ff5fa2', 12, -4, 14]), staff(dark ? ['#ffd62e', '#8f9bff'] : ['#e09a00', '#5563e0']), notes({ count: n(14), onStaff: true, colors: ['#ffd62e', '#ff6fa8', '#7f8cff'] }), p({ count: 150, colors: ['#ffd62e', '#9aa5ff', '#ff9cc4'], size: 20 })];
  }
}
