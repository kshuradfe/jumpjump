import * as THREE from 'three';

/**
 * Small low-poly building kit for puzzle levels: floating islands, brass gears, clock faces, lanterns,
 * star pickups, portal rings, chains, cloud sea and paper birds. Levels compose these into their scene.
 */

const V3 = THREE.Vector3;

// ---------- materials ----------
const lamCache = new Map<string, THREE.MeshLambertMaterial>();
/** Shared flat-shaded Lambert material (never dispose these). */
export function lam(c: string) {
  let m = lamCache.get(c);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    lamCache.set(c, m);
  }
  return m;
}
export const isShared = (m: THREE.Material) => [...lamCache.values()].includes(m as THREE.MeshLambertMaterial) || m === haloMatBase;

export function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z);
  me.castShadow = shadow;
  me.receiveShadow = true;
  parent.add(me);
  return me;
}

export function box(parent: THREE.Object3D, w: number, h: number, d: number, c: string | THREE.Material, x = 0, y = 0, z = 0) {
  return mesh(parent, new THREE.BoxGeometry(w, h, d), typeof c === 'string' ? lam(c) : c, x, y, z);
}

/** Square frustum (wide at the top, narrow at the bottom), top face at y = 0. */
export function frustum(w: number, d: number, depth: number, tip = 0.18, seg = 1) {
  const g = new THREE.CylinderGeometry(Math.SQRT2 / 2, (Math.SQRT2 / 2) * tip, depth, 4, seg);
  g.rotateY(Math.PI / 4);
  g.scale(w, 1, d);
  g.translate(0, -depth / 2, 0);
  return g;
}

/** Wobble a geometry's vertices a little so rocks don't look machined. */
function roughen(g: THREE.BufferGeometry, amt: number, seed: number) {
  const p = g.attributes.position as THREE.BufferAttribute;
  const key = (x: number, y: number, z: number) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const off = new Map<string, [number, number, number]>();
  let s = seed;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!off.has(k)) off.set(k, [r() * amt, r() * amt * 0.6, r() * amt]);
    const o = off.get(k)!;
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  g.computeVertexNormals();
  return g;
}

export interface IslandOpts {
  cap: string;
  capH?: number;
  body?: string;
  bodyH?: number;
  rock?: string;
  depth?: number;
  seed?: number;
  /** extra rim colour drawn as a thin band below the cap */
  trim?: string;
}

/** A floating island: cap on top (its top at y = 0 of the returned group), stone body, rocky root below. */
export function island(w: number, d: number, o: IslandOpts) {
  const g = new THREE.Group();
  const capH = o.capH ?? 0.2;
  const bodyH = o.bodyH ?? 0.45;
  box(g, w, capH, d, o.cap, 0, -capH / 2, 0);
  let y = -capH;
  if (o.trim) {
    box(g, w - 0.06, 0.08, d - 0.06, o.trim, 0, y - 0.04, 0);
    y -= 0.08;
  }
  box(g, w - 0.1, bodyH, d - 0.1, o.body ?? '#dcc6aa', 0, y - bodyH / 2, 0);
  y -= bodyH;
  const depth = o.depth ?? 1.3;
  const root = mesh(g, roughen(frustum(w - 0.1, d - 0.1, depth, 0.16, 3), 0.07, o.seed ?? 7), lam(o.rock ?? '#9d7f6a'), 0, y, 0);
  root.castShadow = true;
  // a couple of loose pebbles hanging under it
  const peb = new THREE.IcosahedronGeometry(0.13, 0);
  mesh(g, peb, lam(o.rock ?? '#9d7f6a'), w * 0.28, y - depth * 0.55, d * 0.18);
  mesh(g, peb, lam(o.rock ?? '#9d7f6a'), -w * 0.22, y - depth * 0.75, -d * 0.2).scale.setScalar(0.7);
  return g;
}

// ---------- gears ----------
export function gearShape(rOut: number, rIn: number, teeth: number, hole = 0) {
  const s = new THREE.Shape();
  const n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = i % 4 === 1 || i % 4 === 2 ? rOut : rIn;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  if (hole > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  return s;
}

/** Flat gear lying down, top face at y = 0. */
export function gear(rOut: number, thick: number, teeth: number, c: string, hub: string, hole = 0) {
  const g = new THREE.Group();
  const geo = new THREE.ExtrudeGeometry(gearShape(rOut, rOut * 0.86, teeth, hole), { depth: thick, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thick, 0);
  mesh(g, geo, lam(c));
  // hub rings drawn flat on the top face
  const ring = new THREE.RingGeometry(rOut * 0.42, rOut * 0.52, 32);
  ring.rotateX(-Math.PI / 2);
  mesh(g, ring, lam(hub), 0, 0.004, 0, false);
  const dot = new THREE.CircleGeometry(rOut * 0.16, 20);
  dot.rotateX(-Math.PI / 2);
  mesh(g, dot, lam(hub), 0, 0.004, 0, false);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sp = new THREE.PlaneGeometry(rOut * 0.24, 0.05);
    sp.rotateX(-Math.PI / 2);
    sp.rotateY(-a);
    const m = mesh(g, sp, lam(hub), Math.cos(a) * rOut * 0.3, 0.004, -Math.sin(a) * rOut * 0.3, false);
    m.receiveShadow = true;
  }
  return g;
}

/** Upright gear standing in the clouds (decoration). */
export function wheel(rOut: number, thick: number, teeth: number, c: string) {
  const geo = new THREE.ExtrudeGeometry(gearShape(rOut, rOut * 0.84, teeth, rOut * 0.35), { depth: thick, bevelEnabled: false, curveSegments: 8 });
  geo.translate(0, 0, -thick / 2);
  const g = new THREE.Group();
  mesh(g, geo, lam(c));
  const hub = new THREE.CylinderGeometry(rOut * 0.18, rOut * 0.18, thick * 1.6, 12);
  hub.rotateX(Math.PI / 2);
  mesh(g, hub, lam('#8a5f22'));
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.BoxGeometry(rOut * 0.6, rOut * 0.1, thick * 0.8);
    sp.translate(rOut * 0.42, 0, 0);
    sp.rotateZ((i / 4) * Math.PI * 2);
    mesh(g, sp, lam(c));
  }
  return g;
}

// ---------- clock face ----------
export interface Clock {
  group: THREE.Group;
  hour: THREE.Object3D;
  minute: THREE.Object3D;
}
/** A clock face facing +z, centred at the origin. */
export function clockFace(r: number): Clock {
  const g = new THREE.Group();
  const rim = new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.08, 28);
  rim.rotateX(Math.PI / 2);
  mesh(g, rim, lam('#d9a441'), 0, 0, 0.02);
  const face = new THREE.CylinderGeometry(r, r, 0.06, 28);
  face.rotateX(Math.PI / 2);
  mesh(g, face, lam('#fff6e4'), 0, 0, 0.05);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const big = i % 3 === 0;
    box(g, big ? 0.06 : 0.035, big ? 0.16 : 0.1, 0.02, '#4b3b5c', Math.sin(a) * r * 0.8, Math.cos(a) * r * 0.8, 0.09).rotation.z = -a;
  }
  const hand = (len: number, w: number) => {
    const p = new THREE.Group();
    p.position.z = 0.1 + w * 0.2;
    const geo = new THREE.BoxGeometry(w, len, 0.025);
    geo.translate(0, len / 2 - 0.04, 0);
    mesh(p, geo, lam('#3a3046'), 0, 0, 0, false);
    g.add(p);
    return p;
  };
  const hour = hand(r * 0.5, 0.07);
  const minute = hand(r * 0.78, 0.045);
  const pin = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10);
  pin.rotateX(Math.PI / 2);
  mesh(g, pin, lam('#d9a441'), 0, 0, 0.13, false);
  return { group: g, hour, minute };
}

// ---------- glow ----------
let haloTex: THREE.CanvasTexture | null = null;
function haloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}
const haloMatBase = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
/** Soft additive glow sprite (its own material so colour and opacity can change). */
export function halo(color: string, size: number, opacity = 0.8) {
  const m = haloMatBase.clone();
  m.map = haloTexture();
  m.color.set(color);
  m.opacity = opacity;
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}

// ---------- lantern ----------
export interface Lantern {
  group: THREE.Group;
  set(lit: number): void;
}
/** Post lantern standing on y = 0; set(0..1) lights it. */
export function lantern(): Lantern {
  const g = new THREE.Group();
  box(g, 0.08, 0.7, 0.08, '#4b3b5c', 0, 0.35, 0);
  box(g, 0.26, 0.05, 0.26, '#4b3b5c', 0, 0.72, 0);
  const glass = new THREE.MeshBasicMaterial({ color: '#6b5a7e' });
  mesh(g, new THREE.BoxGeometry(0.18, 0.22, 0.18), glass, 0, 0.86, 0, false);
  const cap = new THREE.ConeGeometry(0.2, 0.16, 4);
  cap.rotateY(Math.PI / 4);
  mesh(g, cap, lam('#4b3b5c'), 0, 1.05, 0);
  const h = halo('#ffc46b', 1.4, 0);
  h.position.y = 0.86;
  g.add(h);
  const off = new THREE.Color('#6b5a7e');
  const on = new THREE.Color('#ffe08a');
  return {
    group: g,
    set(lit: number) {
      glass.color.copy(off).lerp(on, lit);
      h.material.opacity = 0.85 * lit;
    },
  };
}

// ---------- star pickup ----------
export function starPickup() {
  const s = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.12 : 0.29;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  geo.center();
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#ffd34d', emissive: '#b47a00', flatShading: true }));
  m.castShadow = true;
  spin.add(m);
  const h = halo('#ffe28a', 1.1, 0.7);
  g.add(h);
  return g;
}

// ---------- portal ring ----------
function portalTexture(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,.95)');
  gr.addColorStop(0.45, color);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr;
  x.beginPath();
  x.arc(64, 64, 64, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = 'rgba(255,255,255,.75)';
  x.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = i % 3 ? 48 : 42;
    x.lineWidth = i % 3 ? 2 : 4;
    x.beginPath();
    x.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    x.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
    x.stroke();
  }
  // spiral arms
  x.lineWidth = 3;
  for (let k = 0; k < 3; k++) {
    x.beginPath();
    for (let t = 0; t < 1; t += 0.04) {
      const a = k * 2.094 + t * 4;
      const r = 6 + t * 34;
      const px = 64 + Math.cos(a) * r;
      const py = 64 + Math.sin(a) * r;
      if (t === 0) x.moveTo(px, py);
      else x.lineTo(px, py);
    }
    x.strokeStyle = 'rgba(255,255,255,.35)';
    x.stroke();
  }
  return new THREE.CanvasTexture(c);
}

export interface Ring {
  group: THREE.Group;
  disc: THREE.Mesh;
  glow: THREE.Sprite;
}
/** Clock-face portal ring facing +z, centred at the origin. */
export function portalRing(r: number, color: string, rim: string): Ring {
  const g = new THREE.Group();
  mesh(g, new THREE.TorusGeometry(r + 0.06, 0.1, 8, 40), lam(rim));
  mesh(g, new THREE.TorusGeometry(r + 0.06, 0.06, 6, 40), lam(color), 0, 0, 0.05).scale.setScalar(1.0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    box(g, 0.06, 0.18, 0.06, rim, Math.cos(a) * (r + 0.2), Math.sin(a) * (r + 0.2), 0).rotation.z = a + Math.PI / 2;
  }
  const discMat = new THREE.MeshBasicMaterial({ map: portalTexture(color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), discMat);
  g.add(disc);
  const glow = halo(color, r * 4, 0.55);
  g.add(glow);
  return { group: g, disc, glow };
}

// ---------- chains ----------
/** A hanging chain from a to b made of instanced links. */
export function chain(a: THREE.Vector3, b: THREE.Vector3, c = '#5c5470') {
  const len = a.distanceTo(b);
  const n = Math.max(2, Math.round(len / 0.16));
  const geo = new THREE.TorusGeometry(0.06, 0.018, 4, 8);
  const im = new THREE.InstancedMesh(geo, lam(c), n);
  const o = new THREE.Object3D();
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir);
  for (let i = 0; i < n; i++) {
    o.position.copy(a).lerp(b, (i + 0.5) / n);
    o.quaternion.copy(q);
    o.rotateY(i % 2 ? Math.PI / 2 : 0);
    o.rotateX(Math.PI / 2);
    o.scale.set(1, 1.5, 1);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  }
  im.castShadow = true;
  return im;
}

// ---------- tube arch ----------
export function rib(points: THREE.Vector3[], thick: number, m: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 16, thick, 4, false);
  const me = new THREE.Mesh(geo, m);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

// ---------- cloud sea ----------
export interface Clouds {
  mesh: THREE.InstancedMesh;
  update(dt: number): void;
}
export function cloudSea(n: number, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Clouds {
  // soft, smooth-shaded blobs that glow a little in the evening light
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const mat = new THREE.MeshLambertMaterial({ emissive: '#ffd6c4', emissiveIntensity: 0.32 });
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.receiveShadow = true;
  const cols = ['#ffffff', '#fff1f4', '#fff4e6', '#f3ecff'];
  const c = new THREE.Color();
  const ps: { p: THREE.Vector3; s: THREE.Vector3; v: number }[] = [];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (let i = 0; i < n; i++) {
    ps.push({ p: new V3(rnd(x0, x1), rnd(y0, y1), rnd(z0, z1)), s: new V3(rnd(1.2, 2.5), rnd(0.42, 0.75), rnd(1.2, 2.3)), v: rnd(0.08, 0.22) });
    im.setColorAt(i, c.set(cols[i % cols.length]));
  }
  const o = new THREE.Object3D();
  const place = () => {
    ps.forEach((q, i) => {
      o.position.copy(q.p);
      o.scale.copy(q.s);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
  };
  place();
  im.frustumCulled = false;
  return {
    mesh: im,
    update(dt: number) {
      for (const q of ps) {
        q.p.x += q.v * dt;
        if (q.p.x > x1) q.p.x = x0;
      }
      place();
    },
  };
}

// ---------- paper bird ----------
export interface Bird {
  group: THREE.Group;
  wingL: THREE.Object3D;
  wingR: THREE.Object3D;
}
/** Folded-paper bird sitting at the origin, facing +x. */
export function paperBird(c = '#fffdf7'): Bird {
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, flatShading: true });
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute([0.22, 0.06, 0, -0.16, 0.04, 0, 0, 0.16, 0, 0.22, 0.06, 0, 0, 0, 0, -0.16, 0.04, 0], 3));
  body.computeVertexNormals();
  mesh(g, body, m, 0, 0.02, 0);
  const wing = (s: number) => {
    const p = new THREE.Group();
    p.position.set(0, 0.08, 0);
    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.Float32BufferAttribute([0.1, 0, 0, -0.08, 0, 0, -0.02, 0, 0.24 * s], 3));
    w.computeVertexNormals();
    mesh(p, w, m, 0, 0, 0);
    g.add(p);
    return p;
  };
  const wingL = wing(1);
  const wingR = wing(-1);
  return { group: g, wingL, wingR };
}

/** Dispose geometries and non-shared materials under an object. */
export function disposeTree(o: THREE.Object3D) {
  o.traverse((x) => {
    const me = x as THREE.Mesh;
    if (me.geometry) me.geometry.dispose();
    const mm = me.material as THREE.Material | THREE.Material[] | undefined;
    if (!mm) return;
    for (const m of Array.isArray(mm) ? mm : [mm]) {
      if (isShared(m)) continue;
      const map = (m as THREE.MeshBasicMaterial).map;
      if (map && map !== haloTex) map.dispose();
      m.dispose();
    }
  });
}

// ---------- library pieces ----------
/** A closed book lying flat: cover, page block and spine (on −x). Top at y = 0. */
export function book(w: number, h: number, d: number, cover: string, pages = '#fff3d6') {
  const g = new THREE.Group();
  const t = Math.min(0.06, h * 0.18);
  box(g, w, t, d, cover, 0, -t / 2, 0);
  box(g, w, t, d, cover, 0, -h + t / 2, 0);
  box(g, t * 1.6, h, d, cover, -w / 2 + t * 0.8, -h / 2, 0);
  box(g, w - t * 1.4, h - t * 2, d - t * 1.2, pages, t * 0.5, -h / 2, 0);
  // a couple of gilt bands on the spine
  for (const k of [0.3, 0.7]) box(g, t * 1.7, h * 0.12, d * 0.9, '#e2ac45', -w / 2 + t * 0.8, -h * k, 0);
  return g;
}

const BOOK_COLS = ['#e07a5f', '#5b8fd6', '#7cc17a', '#f2c14e', '#b07ad6', '#e8a0b8', '#4fb3a9', '#d9614c', '#6d6bd0', '#f0e2c0'];
/**
 * A shelf wall of book spines facing +z, spanning x −w/2..w/2 and y from 0 down to −h (rows every ~0.72).
 * Books are instanced, so a whole bookcase face is a single draw.
 */
export function bookWall(w: number, h: number, seed: number, rowH = 0.72) {
  const g = new THREE.Group();
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rows = Math.max(1, Math.floor(h / rowH));
  const gap = (h - rows * rowH) / 2;
  const items: { x: number; y: number; bw: number; bh: number; pz: number; c: string; tilt: number }[] = [];
  for (let i = 0; i < rows; i++) {
    const y0 = -gap - (i + 1) * rowH + 0.05; // shelf board top of this row
    box(g, w, 0.05, 0.3, '#7a4e33', 0, y0 - 0.025, -0.12);
    let x = -w / 2 + 0.04;
    while (x < w / 2 - 0.08) {
      const bw = 0.09 + r() * 0.11;
      if (x + bw > w / 2 - 0.04) break;
      if (r() < 0.07) {
        x += bw; // a gap on the shelf
        continue;
      }
      const bh = rowH * (0.55 + r() * 0.32);
      const tilt = r() < 0.06 ? (r() - 0.5) * 0.5 : 0;
      items.push({ x: x + bw / 2, y: y0 + bh / 2, bw, bh, pz: 0.01 + r() * 0.04, c: BOOK_COLS[Math.floor(r() * BOOK_COLS.length)], tilt });
      x += bw + 0.008;
    }
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.26), new THREE.MeshLambertMaterial({ flatShading: true }), items.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  items.forEach((b, i) => {
    o.position.set(b.x, b.y, -0.13 + b.pz);
    o.rotation.set(0, 0, b.tilt);
    o.scale.set(b.bw, b.bh, 1);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
    im.setColorAt(i, c.set(b.c));
  });
  im.castShadow = true;
  im.receiveShadow = true;
  g.add(im);
  return g;
}

/** Big folded-paper plane facing +x; its back (the place to stand) is at y = 0. */
export function paperPlane(c = '#fffdf7', stripe = '#ff8c7a') {
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, flatShading: true });
  const ms = new THREE.MeshLambertMaterial({ color: stripe, side: THREE.DoubleSide, flatShading: true });
  const tri = (pts: number[], mat: THREE.Material) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.computeVertexNormals();
    const me = new THREE.Mesh(geo, mat);
    me.castShadow = true;
    me.receiveShadow = true;
    g.add(me);
    return me;
  };
  const L = 1.25; // nose at +L, tail at -L
  // two wings, slightly raised at the tips
  tri([L, 0, 0, -L, 0, 0, -L * 0.85, 0.06, 0.9], m);
  tri([L, 0, 0, -L * 0.85, 0.06, -0.9, -L, 0, 0], m);
  // stripes along the wing tips
  tri([-L * 0.2, 0.02, 0.36, -L * 0.85, 0.065, 0.9, -L * 0.7, 0.06, 0.88], ms);
  tri([-L * 0.2, 0.02, -0.36, -L * 0.7, 0.06, -0.88, -L * 0.85, 0.065, -0.9], ms);
  // the keel folds underneath
  tri([L, 0, 0, -L, 0, 0, -L * 0.9, -0.38, 0], m);
  tri([L * 0.9, -0.02, 0.01, -L * 0.9, -0.38, 0.01, -L, 0, 0.01], m);
  // a crease down the middle
  box(g, L * 2, 0.01, 0.03, '#e8e0d0', 0, 0.006, 0);
  return g;
}

function pageTexture() {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 120;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff6dc';
  x.fillRect(0, 0, 96, 120);
  x.strokeStyle = '#c9a86a';
  x.lineWidth = 3;
  x.strokeRect(4, 4, 88, 112);
  // a scrap of sky map: a dotted path, a compass and some lines of text
  x.strokeStyle = '#5b4fa8';
  x.lineWidth = 2.5;
  x.setLineDash([5, 5]);
  x.beginPath();
  x.moveTo(16, 92);
  x.bezierCurveTo(30, 60, 64, 82, 78, 40);
  x.stroke();
  x.setLineDash([]);
  x.beginPath();
  x.arc(70, 26, 10, 0, Math.PI * 2);
  x.stroke();
  x.beginPath();
  x.moveTo(70, 12);
  x.lineTo(70, 40);
  x.moveTo(56, 26);
  x.lineTo(84, 26);
  x.stroke();
  x.fillStyle = '#e07a5f';
  x.beginPath();
  x.arc(16, 92, 4, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = 'rgba(58,48,70,.55)';
  x.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    x.beginPath();
    x.moveTo(12, 18 + i * 9);
    x.lineTo(46 - (i % 2) * 8, 18 + i * 9);
    x.stroke();
  }
  return new THREE.CanvasTexture(c);
}
/** A lost page of the sky map: a glowing parchment sheet (child 0 spins). */
export function pagePickup() {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  const geo = new THREE.PlaneGeometry(0.46, 0.58, 2, 2);
  // a gentle curl
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * Math.sin((p.getX(i) / 0.46 + 0.5) * Math.PI));
  geo.computeVertexNormals();
  const m = new THREE.MeshBasicMaterial({ map: pageTexture(), side: THREE.DoubleSide });
  const me = new THREE.Mesh(geo, m);
  me.rotation.z = 0.12;
  spin.add(me);
  g.add(halo('#c9b6ff', 1.3, 0.75));
  return g;
}

export interface Owl {
  group: THREE.Group;
  head: THREE.Group;
  lids: THREE.Object3D[];
}
/** A round little owl standing on y = 0, facing +z. */
export function owl(): Owl {
  const g = new THREE.Group();
  const body = new THREE.IcosahedronGeometry(0.24, 1);
  body.scale(1, 1.2, 0.95);
  mesh(g, body, lam('#9a6b4f'), 0, 0.27, 0);
  const belly = new THREE.IcosahedronGeometry(0.16, 1);
  belly.scale(1, 1.25, 0.6);
  mesh(g, belly, lam('#f2dcb8'), 0, 0.23, 0.12);
  for (const s of [-1, 1]) {
    const wing = new THREE.IcosahedronGeometry(0.12, 0);
    wing.scale(0.5, 1.3, 1);
    mesh(g, wing, lam('#7d543d'), s * 0.22, 0.27, -0.01);
    box(g, 0.05, 0.03, 0.08, '#f0a640', s * 0.08, 0.015, 0.06);
  }
  const head = new THREE.Group();
  head.position.y = 0.52;
  g.add(head);
  const hg = new THREE.IcosahedronGeometry(0.21, 1);
  hg.scale(1.1, 0.95, 1);
  mesh(head, hg, lam('#9a6b4f'), 0, 0.05, 0);
  const lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.CircleGeometry(0.075, 14);
    mesh(head, eye, lam('#fffaf0'), s * 0.085, 0.07, 0.205, false);
    const pupil = new THREE.CircleGeometry(0.038, 12);
    mesh(head, pupil, new THREE.MeshBasicMaterial({ color: '#2a2238' }), s * 0.085, 0.07, 0.212, false);
    // sleepy lids (scaled down to open the eyes)
    const lid = new THREE.Group();
    lid.position.set(s * 0.085, 0.07, 0.216);
    mesh(lid, new THREE.CircleGeometry(0.08, 14, 0, Math.PI), lam('#86593f'), 0, 0, 0, false).rotation.z = 0;
    mesh(lid, new THREE.CircleGeometry(0.08, 14, Math.PI, Math.PI), lam('#86593f'), 0, 0, 0, false);
    head.add(lid);
    lids.push(lid);
    const tuft = new THREE.ConeGeometry(0.05, 0.13, 4);
    const t = mesh(head, tuft, lam('#7d543d'), s * 0.13, 0.22, 0);
    t.rotation.z = -s * 0.35;
  }
  const beak = new THREE.ConeGeometry(0.035, 0.08, 4);
  beak.rotateX(Math.PI / 2 + 0.6);
  mesh(head, beak, lam('#f0a640'), 0, 0.0, 0.215);
  return { group: g, head, lids };
}
