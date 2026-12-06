import * as THREE from 'three';
import { H } from './constants';
import { clamp, lerp, pick, rand } from './util';

export type SpecialKind = 'coin' | 'mushroom' | 'star' | 'energy';
export type Special = SpecialKind | null;
export const SPECIALS: SpecialKind[] = ['coin', 'mushroom', 'star', 'energy'];

export interface Platform {
  special: Special;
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
    special, s: 1, v: 0, K: 520, C: 12, dropY: 0, dropV: 0, dropping: false, held: false, used: false,
    x: 0, z: 0, energyT: 0, shape: 'box', hw: 1, hd: 1, r: 1, rEff: 1, group, body, emblem: null, glow: null, flyT: null,
    dir: new THREE.Vector3(1, 0, 0),
  };
}

const cyl = (r: number, seg: number) => (i: number, h: number) => new THREE.CylinderGeometry(r - i, r - i, h, seg);

/** lv: difficulty 0..1 — higher means smaller platforms. */
export function makePlat(scene: THREE.Scene, special: Special, lv: number): Platform {
  const p = basePlat(special);
  const B = p.body;
  if (special === 'coin') {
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
      const lo = lerp(1.7, 1.1, lv);
      const hi = lerp(2.6, 1.8, lv);
      const w = rand(lo, hi);
      const d = Math.random() < 0.7 ? w : rand(lo, hi);
      p.hw = w / 2;
      p.hd = d / 2;
      stack(B, (i, h) => new THREE.BoxGeometry(w - i, h, d - i), layers);
    } else {
      p.r = rand(lerp(0.85, 0.6, lv), lerp(1.3, 0.92, lv)) * (shape === 'hex' ? 1.12 : 1);
      stack(B, cyl(p.r, shape === 'hex' ? 6 : 44), layers);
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
