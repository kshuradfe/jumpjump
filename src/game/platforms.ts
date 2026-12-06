import * as THREE from 'three';
import { H } from './constants';
import { clamp, pick, rand } from './util';

export type SpecialKind = 'coin' | 'mushroom' | 'star' | 'energy';
export type Special = SpecialKind | null;
export const SPECIALS: SpecialKind[] = ['coin', 'mushroom', 'star', 'energy'];
/** Trap platforms: crumble falls away 3 s after you land, mud slows the charge and shortens the jump, ice makes you slide. */
export type Trap = 'crumble' | 'mud' | 'ice';
export const TRAPS: Trap[] = ['crumble', 'mud', 'ice'];
export const CRUMBLE_TIME = 3;
export const MUD_DIST = 0.75;
export const MUD_CHARGE = 0.6;

export interface Platform {
  special: Special;
  trap: Trap | null;
  /** seconds since the player first landed on a crumble platform (null = not triggered) */
  crumbleT: number | null;
  /** collapsed crumble platform: no longer solid */
  gone: boolean;
  collapseT: number;
  /** vertical scale (1 = rest); squashed while charging, sprung afterwards */
  s: number;
  v: number;
  K: number;
  C: number;
  dropY: number;
  dropV: number;
  dropping: boolean;
  held: boolean;
  used: boolean;
  x: number;
  z: number;
  energyT: number;
  shape: 'box' | 'cyl' | 'hex';
  hw: number;
  hd: number;
  r: number;
  rEff: number;
  group: THREE.Group;
  body: THREE.Group;
  emblem: THREE.Object3D | null;
  glow: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null;
  flyT: number | null;
  dir: THREE.Vector3;
}

const matCache = new Map<string, THREE.MeshLambertMaterial>();
const cached = new Set<THREE.Material>();
export const mat = (c: string) => {
  let m = matCache.get(c);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: c });
    matCache.set(c, m);
    cached.add(m);
  }
  return m;
};

function addMesh(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material) {
  const me = new THREE.Mesh(geo, m);
  me.castShadow = true;
  me.receiveShadow = true;
  g.add(me);
  return me;
}

interface Layer {
  h: number;
  c: string;
  i?: number;
}
function stack(g: THREE.Object3D, geoFn: (i: number, h: number) => THREE.BufferGeometry, layers: Layer[]) {
  let y = 0;
  for (const L of layers) {
    const geo = geoFn(L.i ?? 0, L.h);
    geo.translate(0, y + L.h / 2, 0);
    addMesh(g, geo, mat(L.c));
    y += L.h;
  }
}

type Pal = readonly [string, string];
export const PALS: Pal[] = [
  ['#f5f5f3', '#cfd1d6'], ['#5d616d', '#c3c6cd'], ['#ef8a5b', '#fbd9c4'], ['#62b49c', '#e3f2eb'],
  ['#f2c14e', '#fff2cc'], ['#7c8ce0', '#e1e5fb'], ['#e36f8c', '#fadbe3'], ['#8cbf5a', '#eef6e1'], ['#4a90c8', '#d8ebf8'],
];
const STYLES: Record<string, (a: Pal) => Layer[]> = {
  solid: (a) => [{ h: 1, c: a[0] }],
  stripe: (a) => [{ h: 0.24, c: a[0] }, { h: 0.14, c: a[1], i: 0.05 }, { h: 0.2, c: a[0] }, { h: 0.14, c: a[1], i: 0.05 }, { h: 0.28, c: a[0] }],
  cap: (a) => [{ h: 0.7, c: a[1] }, { h: 0.3, c: a[0] }],
  band: (a) => [{ h: 0.55, c: a[0] }, { h: 0.15, c: a[1], i: 0.05 }, { h: 0.3, c: a[0] }],
};

function basePlat(special: Special): Platform {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  return {
    special, trap: null, crumbleT: null, gone: false, collapseT: 0, s: 1, v: 0, K: 520, C: 12, dropY: 0, dropV: 0, dropping: false, held: false, used: false,
    x: 0, z: 0, energyT: 0, shape: 'box', hw: 1, hd: 1, r: 1, rEff: 1, group, body, emblem: null, glow: null, flyT: null,
    dir: new THREE.Vector3(1, 0, 0),
  };
}

const cyl = (r: number, seg: number) => (i: number, h: number) => new THREE.CylinderGeometry(r - i, r - i, h, seg);

function flatDisc(B: THREE.Object3D, r: number, seg: number, c: string, y = H + 0.006) {
  const g = new THREE.CylinderGeometry(r, r, 0.012, seg);
  g.translate(0, y, 0);
  const m = new THREE.Mesh(g, mat(c));
  m.receiveShadow = true;
  B.add(m);
  return m;
}

function makeTrap(p: Platform, trap: Trap) {
  const B = p.body;
  p.trap = trap;
  if (trap === 'crumble') {
    // cracked sandstone block
    p.shape = 'box';
    const w = rand(1.3, 1.6);
    p.hw = p.hd = w / 2;
    stack(B, (i, h) => new THREE.BoxGeometry(w - i, h, w - i), [{ h: 0.45, c: '#b98a5e' }, { h: 0.12, c: '#8f6440', i: 0.05 }, { h: 0.43, c: '#d4a676' }]);
    const crack = mat('#6e4a2c');
    for (let k = 0; k < 4; k++) {
      let x = rand(-0.15, 0.15) * w;
      let z = rand(-0.15, 0.15) * w;
      let a = rand(0, Math.PI * 2);
      for (let s = 0; s < 3; s++) {
        const len = rand(0.16, 0.3) * w;
        const nx = clamp(x + Math.cos(a) * len, -w / 2 + 0.05, w / 2 - 0.05);
        const nz = clamp(z + Math.sin(a) * len, -w / 2 + 0.05, w / 2 - 0.05);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(nx - x, nz - z), 0.012, 0.035), crack);
        seg.position.set((x + nx) / 2, H + 0.006, (z + nz) / 2);
        seg.rotation.y = -Math.atan2(nz - z, nx - x);
        B.add(seg);
        x = nx;
        z = nz;
        a += rand(-0.9, 0.9);
      }
    }
  } else if (trap === 'mud') {
    // squat pot of glossy mud with bubbles
    p.shape = 'cyl';
    p.r = rand(0.92, 1.08);
    stack(B, cyl(p.r, 40), [{ h: 0.62, c: '#8a5a3c' }, { h: 0.1, c: '#6d4329', i: 0.04 }, { h: 0.28, c: '#9a6646' }]);
    flatDisc(B, p.r - 0.1, 40, '#5b3820');
    const bub = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const a = rand(0, Math.PI * 2);
      const rr = rand(0.25, p.r - 0.3);
      const b = new THREE.Mesh(new THREE.SphereGeometry(rand(0.05, 0.09), 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#7a4c2d'));
      b.position.set(Math.cos(a) * rr, H, Math.sin(a) * rr);
      bub.add(b);
    }
    B.add(bub);
    p.emblem = bub;
  } else {
    // pale ice slab with a frosty top
    p.shape = 'hex';
    p.r = rand(0.92, 1.05) * 1.12;
    stack(B, cyl(p.r, 6), [{ h: 0.55, c: '#8ccbec' }, { h: 0.12, c: '#d8f1ff', i: 0.05 }, { h: 0.33, c: '#a8dcf5' }]);
    flatDisc(B, p.r * 0.72, 6, '#eef9ff');
    const glint = mat('#ffffff');
    for (let k = 0; k < 3; k++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(rand(0.25, 0.45), 0.014, 0.04), glint);
      s.position.set(rand(-0.35, 0.35), H + 0.014, rand(-0.35, 0.35));
      s.rotation.y = Math.PI / 4;
      B.add(s);
    }
  }
}

/**
 * size: platform width for ordinary platforms (the planner picks it); specials and traps keep their own sizes.
 * Looks (shape, palette, stripes) are chosen separately from size.
 */
export function makePlat(scene: THREE.Scene, special: Special, size: number, trap: Trap | null = null): Platform {
  const p = basePlat(special);
  const B = p.body;
  if (trap) {
    makeTrap(p, trap);
  } else if (special === 'coin') {
    p.shape = 'cyl';
    p.r = 0.95;
    stack(B, cyl(p.r, 40), [
      { h: 0.32, c: '#e0a526' }, { h: 0.12, c: '#fbe7a1', i: 0.04 }, { h: 0.3, c: '#e0a526' }, { h: 0.12, c: '#fbe7a1', i: 0.04 }, { h: 0.14, c: '#f0b93a' },
    ]);
    const gm = new THREE.MeshStandardMaterial({ color: '#ffd447', metalness: 0.5, roughness: 0.28 });
    const coin = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 36), gm);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 8, 36), new THREE.MeshStandardMaterial({ color: '#e9a400', metalness: 0.5, roughness: 0.3 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.05;
    disc.castShadow = true;
    coin.add(disc, rim);
    coin.position.y = H + 0.045;
    B.add(coin);
    p.emblem = coin;
  } else if (special === 'mushroom') {
    p.shape = 'cyl';
    p.r = 1.05;
    p.K = 170;
    p.C = 4.5;
    stack(B, cyl(0.42, 24), [{ h: 0.6, c: '#f4ead8' }]);
    const cap = new THREE.CylinderGeometry(1.0, 1.18, 0.4, 44);
    cap.translate(0, 0.8, 0);
    addMesh(B, cap, mat('#e8503a'));
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + rand(-0.2, 0.2);
      const rr = rand(0.55, 0.82);
      const sp = new THREE.CylinderGeometry(0.13, 0.13, 0.025, 18);
      sp.translate(Math.cos(a) * rr, H + 0.012, Math.sin(a) * rr);
      addMesh(B, sp, mat('#fff8ef'));
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const sp = new THREE.SphereGeometry(0.11, 12, 8);
      sp.scale(1, 0.7, 0.5);
      sp.rotateY(-a + Math.PI / 2);
      sp.translate(Math.cos(a) * 1.1, 0.8, Math.sin(a) * 1.1);
      addMesh(B, sp, mat('#fff8ef'));
    }
  } else if (special === 'star') {
    p.shape = 'hex';
    p.r = 1.2;
    stack(B, cyl(p.r, 6), [{ h: 0.38, c: '#6c4fd1' }, { h: 0.12, c: '#cbbcff', i: 0.05 }, { h: 0.5, c: '#7b5ce0' }]);
    const sh = new THREE.Shape();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + Math.PI / 2;
      const rr = k % 2 ? 0.17 : 0.42;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (k) sh.lineTo(x, y);
      else sh.moveTo(x, y);
    }
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
    sg.rotateX(-Math.PI / 2);
    const star = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#ffd34d', metalness: 0.35, roughness: 0.35, emissive: '#5a3d00' }));
    star.castShadow = true;
    const sgp = new THREE.Group();
    sgp.add(star);
    sgp.position.y = H + 0.02;
    B.add(sgp);
    p.emblem = sgp;
  } else if (special === 'energy') {
    p.shape = 'box';
    p.hw = p.hd = 0.85;
    stack(B, (i, h) => new THREE.BoxGeometry(1.7 - i, h, 1.7 - i), [{ h: 0.62, c: '#2d3142' }, { h: 0.12, c: '#4fe3ff', i: 0.06 }, { h: 0.26, c: '#3a3f55' }]);
    const glow = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.68, 48), new THREE.MeshBasicMaterial({ color: '#4fe3ff', transparent: true, opacity: 0.95 }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = H + 0.012;
    B.add(glow);
    p.glow = glow;
  } else {
    const shape = Math.random() < 0.55 ? 'box' : Math.random() < 0.65 ? 'cyl' : 'hex';
    const pal = pick(PALS);
    const layers = STYLES[pick(['solid', 'stripe', 'cap', 'cap', 'band'])](pal);
    p.shape = shape;
    if (shape === 'box') {
      const w = size;
      const d = Math.random() < 0.7 ? w : clamp(w * rand(0.85, 1.15), 0.55, 2.05);
      p.hw = w / 2;
      p.hd = d / 2;
      stack(B, (i, h) => new THREE.BoxGeometry(w - i, h, d - i), layers);
    } else {
      // hex: corner radius chosen so its inscribed width matches `size`
      p.r = (size / 2) * (shape === 'hex' ? 1.12 : 1);
      stack(B, cyl(p.r, shape === 'hex' ? 6 : size < 1 ? 32 : 44), layers);
    }
  }
  p.rEff = p.shape === 'hex' ? p.r * 0.88 : p.r;
  scene.add(p.group);
  return p;
}

/** The tidy white cube every run starts on. */
export function makeStartPlat(scene: THREE.Scene): Platform {
  const p = basePlat(null);
  p.hw = p.hd = 1.1;
  p.rEff = 1.1;
  stack(p.body, (i, h) => new THREE.BoxGeometry(2.2 - i, h, 2.2 - i), STYLES.cap(PALS[0]));
  scene.add(p.group);
  return p;
}

export const half = (p: Platform, dir: THREE.Vector3) => (p.shape === 'box' ? (Math.abs(dir.x) > 0.5 ? p.hw : p.hd) : p.rEff);
export const topY = (p: Platform) => p.group.position.y + H * p.s;

export function contains(p: Platform, x: number, z: number, m: number) {
  if (p.shape === 'box') return Math.abs(x - p.x) <= p.hw + m && Math.abs(z - p.z) <= p.hd + m;
  return Math.hypot(x - p.x, z - p.z) <= p.rEff + m;
}

export function closest(p: Platform, x: number, z: number) {
  if (p.shape === 'box') return new THREE.Vector3(clamp(x, p.x - p.hw, p.x + p.hw), 0, clamp(z, p.z - p.hd, p.z + p.hd));
  const dx = x - p.x;
  const dz = z - p.z;
  const l = Math.hypot(dx, dz) || 1;
  const k = Math.min(1, p.rEff / l);
  return new THREE.Vector3(p.x + dx * k, 0, p.z + dz * k);
}

export function disposePlat(scene: THREE.Scene, p: Platform) {
  scene.remove(p.group);
  p.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mm of mats) if (!cached.has(mm)) mm.dispose();
  });
}
