import * as THREE from 'three';
import { pick, rand } from './util';

/**
 * Scenery themes. Each biome has a sky gradient, lighting, an ambient effect,
 * an occasional event and a set of low-poly props scattered beside the path.
 * Props are muted and short near the camera side so they never hide the jump.
 */

export const WATER_Y = 0.1;

export type BiomeId = 'forest' | 'ocean' | 'desert' | 'ranch' | 'snow' | 'night';
export type AmbientId = 'leaves' | 'sparkles' | 'sand' | 'butterflies' | 'snow' | 'fireflies';
export type EventId = 'fish' | 'tumbleweed' | null;

export interface DecorItem {
  obj: THREE.Group;
  /** footprint radius on the ground */
  r: number;
  /** tall props are only placed on the far side of the path */
  tall: boolean;
  /** animation; only touches obj.position or children, never obj.scale */
  update?: (t: number) => void;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  /** first score of this biome */
  from: number;
  sky: [string, string];
  /** HUD text colour */
  ink: string;
  hemi: [string, string, number];
  sun: [string, number];
  shadow: number;
  water: boolean;
  ambient: AmbientId;
  event: EventId;
  decor: [() => DecorItem, number][];
  patches: string[];
}

// ---------- shared geometry / material caches (props are created often) ----------
const geos = new Map<string, THREE.BufferGeometry>();
function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geos.get(key) as T | undefined;
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g;
}
const mats = new Map<string, THREE.Material>();
interface MatOpts {
  emissive?: string;
  ei?: number;
  opacity?: number;
  side?: THREE.Side;
  wire?: boolean;
}
export function mat(color: string, o: MatOpts = {}) {
  const key = [color, o.emissive, o.ei, o.opacity, o.side, o.wire].join('|');
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color, flatShading: true, emissive: o.emissive ?? '#000000', emissiveIntensity: o.ei ?? 1,
      transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, wireframe: o.wire ?? false,
    });
    mats.set(key, m);
  }
  return m;
}
/** Cylinder/cone with its base at y=0. */
const cyl = (rt: number, rb: number, h: number, s = 7) =>
  geo(`cyl${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s).translate(0, h / 2, 0));
const cone = (r: number, h: number, s = 7) => geo(`cone${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s).translate(0, h / 2, 0));
const ico = (r: number, d = 0) => geo(`ico${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
const sph = (r: number, w = 10, h = 7) => geo(`sph${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const box = (x: number, y: number, z: number) => geo(`box${x},${y},${z}`, () => new THREE.BoxGeometry(x, y, z));
const dodec = (r: number) => geo(`dod${r}`, () => new THREE.DodecahedronGeometry(r, 0));
const octa = (r: number) => geo(`oct${r}`, () => new THREE.OctahedronGeometry(r, 0));
const ring = (a: number, b: number, s = 20) => geo(`ring${a},${b},${s}`, () => new THREE.RingGeometry(a, b, s).rotateX(-Math.PI / 2));
const disc = (r: number, s = 10) => geo(`disc${r},${s}`, () => new THREE.CircleGeometry(r, s).rotateX(-Math.PI / 2));

function part(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const me = new THREE.Mesh(g, m);
  me.position.set(x, y, z);
  me.castShadow = shadow;
  parent.add(me);
  return me;
}
const TAU = Math.PI * 2;
const phase = () => rand(0, TAU);

// ---------- forest ----------
function roundTree(col = pick(['#6fbf73', '#5aa96a', '#86c97a'])): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.85, 1.2);
  part(g, cyl(0.07, 0.1, 0.55, 6), mat('#8d6748'));
  const crown = new THREE.Group();
  crown.position.y = 0.5;
  g.add(crown);
  part(crown, ico(0.5), mat(col), 0, 0.38, 0).scale.set(1, 1.1, 1);
  part(crown, ico(0.3), mat(col), 0.22, 0.75, 0.08);
  g.scale.setScalar(s);
  g.rotation.y = phase();
  const ph = phase();
  return {
    obj: g, r: 0.5 * s, tall: true,
    update: (t) => {
      crown.rotation.z = 0.035 * Math.sin(t * 1.3 + ph);
      crown.rotation.x = 0.025 * Math.sin(t * 1.05 + ph * 1.7);
    },
  };
}
function pineTree(col = '#4f9a6a', snowy = false, sc = rand(0.85, 1.15)): DecorItem {
  const g = new THREE.Group();
  part(g, cyl(0.07, 0.09, 0.35, 6), mat('#7a5a3f'));
  const tiers = new THREE.Group();
  tiers.position.y = 0.3;
  g.add(tiers);
  const T: [number, number, number][] = [[0.5, 0.7, 0], [0.38, 0.6, 0.4], [0.26, 0.5, 0.75]];
  for (const [r, h, y] of T) {
    part(tiers, cone(r, h), mat(col), 0, y, 0);
    if (snowy) part(tiers, cone(r * 0.64, h * 0.46), mat('#f7fbff'), 0, y + h * 0.56, 0, false);
  }
  g.scale.setScalar(sc);
  g.rotation.y = phase();
  const ph = phase();
  return { obj: g, r: 0.5 * sc, tall: sc > 0.8, update: (t) => { tiers.rotation.z = 0.03 * Math.sin(t * 1.2 + ph); } };
}
function bush(cols = ['#6db86a', '#5aa96a', '#8ccf7e']): DecorItem {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  g.add(inner);
  part(inner, ico(0.26), mat(cols[0]), 0, 0.2, 0);
  part(inner, ico(0.21), mat(cols[1]), 0.24, 0.15, 0.05);
  part(inner, ico(0.19), mat(cols[2]), -0.18, 0.14, 0.12);
  g.rotation.y = phase();
  const ph = phase();
  return { obj: g, r: 0.42, tall: false, update: (t) => { inner.scale.y = 1 + 0.035 * Math.sin(t * 1.8 + ph); } };
}
function mushrooms(): DecorItem {
  const g = new THREE.Group();
  for (const [x, z, s] of [[0, 0, 1], [0.2, 0.1, 0.7]] as const) {
    const m = new THREE.Group();
    m.position.set(x, 0, z);
    m.scale.setScalar(s);
    part(m, cyl(0.05, 0.06, 0.16, 6), mat('#f3ead8'));
    part(m, sph(0.14, 10, 6), mat('#e8503a'), 0, 0.17, 0).scale.set(1, 0.6, 1);
    part(m, sph(0.03, 6, 4), mat('#ffffff'), 0.06, 0.23, 0.04, false);
    part(m, sph(0.025, 6, 4), mat('#ffffff'), -0.05, 0.22, -0.05, false);
    g.add(m);
  }
  g.rotation.y = phase();
  return { obj: g, r: 0.25, tall: false };
}
function rock(col = '#b6bcc6'): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.7, 1.2);
  const r = part(g, dodec(0.28), mat(col), 0, 0.1 * s, 0);
  r.scale.set(s, 0.65 * s, 0.9 * s);
  r.rotation.set(rand(0, 1), rand(0, TAU), 0);
  return { obj: g, r: 0.3 * s, tall: false };
}
function flowers(cols = ['#ff8fab', '#ffd43b', '#ffffff', '#b197fc']): DecorItem {
  const g = new THREE.Group();
  const heads: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    const a = (i / 4) * TAU + rand(-0.4, 0.4);
    f.position.set(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
    part(f, cyl(0.012, 0.012, 0.22, 4), mat('#5aa96a'), 0, 0, 0, false);
    part(f, sph(0.05, 6, 4), mat(pick(cols)), 0, 0.23, 0, false);
    g.add(f);
    heads.push(f);
  }
  const ph = phase();
  return {
    obj: g, r: 0.25, tall: false,
    update: (t) => heads.forEach((h, i) => (h.rotation.z = 0.12 * Math.sin(t * 2 + ph + i))),
  };
}

// ---------- ocean ----------
function buoy(): DecorItem {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  part(body, cyl(0.13, 0.16, 0.14, 10), mat('#f03e3e'), 0, -0.1, 0);
  part(body, cyl(0.11, 0.13, 0.12, 10), mat('#fff5f5'), 0, 0.04, 0);
  part(body, cyl(0.09, 0.11, 0.1, 10), mat('#f03e3e'), 0, 0.16, 0);
  part(body, sph(0.05, 8, 6), mat('#ffe066', { emissive: '#ffd43b', ei: 0.5 }), 0, 0.3, 0);
  const ph = phase();
  return {
    obj: g, r: 0.22, tall: false,
    update: (t) => {
      g.position.y = WATER_Y + 0.05 * Math.sin(t * 2 + ph);
      body.rotation.z = 0.12 * Math.sin(t * 1.6 + ph);
      body.rotation.x = 0.08 * Math.sin(t * 1.3 + ph * 2);
    },
  };
}
const sailGeo = () =>
  geo('sail', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0, 0.62);
    s.lineTo(0.38, 0.02);
    s.lineTo(0, 0);
    return new THREE.ShapeGeometry(s);
  });
function sailboat(): DecorItem {
  const g = new THREE.Group();
  const boat = new THREE.Group();
  g.add(boat);
  part(boat, box(0.72, 0.16, 0.3), mat('#f8f9fa'), 0, 0.02, 0);
  part(boat, box(0.74, 0.05, 0.31), mat('#4dabf7'), 0, -0.04, 0, false);
  part(boat, cyl(0.015, 0.015, 0.78, 5), mat('#8d6748'), -0.05, 0.1, 0);
  part(boat, sailGeo(), mat(pick(['#ff8787', '#ffd43b', '#ffffff']), { side: THREE.DoubleSide }), -0.04, 0.16, 0);
  g.rotation.y = phase();
  const ph = phase();
  return {
    obj: g, r: 0.42, tall: true,
    update: (t) => {
      g.position.y = WATER_Y + 0.04 * Math.sin(t * 1.5 + ph);
      boat.rotation.x = 0.07 * Math.sin(t * 1.2 + ph);
      boat.rotation.z = 0.04 * Math.sin(t * 0.9 + ph);
    },
  };
}
function palmIsle(): DecorItem {
  const g = new THREE.Group();
  part(g, sph(0.7, 12, 6), mat('#f3dca0'), 0, 0, 0, false).scale.set(1, 0.28, 1);
  const trunk = new THREE.Group();
  trunk.position.set(-0.1, 0.12, 0);
  g.add(trunk);
  let y = 0;
  let node: THREE.Object3D = trunk;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.y = y;
    seg.rotation.z = -0.12;
    node.add(seg);
    part(seg, cyl(0.06 - i * 0.008, 0.07 - i * 0.008, 0.28, 6), mat(i % 2 ? '#a47148' : '#b5835a'));
    node = seg;
    y = 0.27;
  }
  const crown = new THREE.Group();
  crown.position.y = 0.3;
  node.add(crown);
  for (let k = 0; k < 6; k++) {
    const lf = new THREE.Group();
    lf.rotation.y = (k / 6) * TAU;
    crown.add(lf);
    const leaf = part(lf, sph(0.22, 8, 5), mat(k % 2 ? '#56b870' : '#4aa463'), 0.2, -0.05, 0);
    leaf.scale.set(1.2, 0.12, 0.35);
    leaf.rotation.z = -0.45;
  }
  part(crown, sph(0.05, 6, 5), mat('#7a5230'), 0.05, -0.06, 0.04);
  const ph = phase();
  return { obj: g, r: 0.72, tall: true, update: (t) => { crown.rotation.y = 0.15 * Math.sin(t * 0.8 + ph); crown.rotation.z = 0.06 * Math.sin(t * 1.4 + ph); } };
}
function seaRock(): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.8, 1.2);
  const r = part(g, dodec(0.32), mat('#8a95a5'), 0, 0.05, 0);
  r.scale.set(s, 0.7 * s, 0.9 * s);
  r.rotation.y = phase();
  const foam = part(g, ring(0.38 * s, 0.5 * s, 18), mat('#ffffff', { opacity: 0.75 }), 0, WATER_Y + 0.02, 0, false);
  const ph = phase();
  return { obj: g, r: 0.45 * s, tall: false, update: (t) => { const k = 1 + 0.08 * Math.sin(t * 2.4 + ph); foam.scale.set(k, 1, k); } };
}
function lilyPad(): DecorItem {
  const g = new THREE.Group();
  const pad = new THREE.Group();
  g.add(pad);
  part(pad, disc(0.22, 9), mat('#69b85c'), 0, WATER_Y + 0.03, 0, false);
  if (Math.random() < 0.5) part(pad, ico(0.06), mat('#ffa8c5'), 0.05, WATER_Y + 0.07, 0, false);
  const ph = phase();
  return { obj: g, r: 0.25, tall: false, update: (t) => { pad.position.y = 0.025 * Math.sin(t * 1.7 + ph); pad.rotation.y = 0.2 * Math.sin(t * 0.5 + ph); } };
}

// ---------- desert ----------
function cactus(): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.85, 1.15);
  const green = mat('#5fa564');
  const sway = new THREE.Group();
  g.add(sway);
  part(sway, cyl(0.13, 0.14, 0.85, 8), green);
  part(sway, sph(0.13, 8, 5), green, 0, 0.85, 0);
  for (const [sx, y, h] of [[1, 0.35, 0.3], [-1, 0.5, 0.22]] as const) {
    part(sway, cyl(0.07, 0.07, 0.17, 6), green, sx * 0.11, y, 0).rotation.z = (-sx * Math.PI) / 2;
    part(sway, cyl(0.07, 0.07, h, 6), green, sx * 0.27, y - 0.04, 0);
    part(sway, sph(0.07, 6, 4), green, sx * 0.27, y - 0.04 + h, 0);
  }
  const fl = part(sway, sph(0.05, 6, 4), mat('#ff8fab'), 0, 0.98, 0, false);
  g.scale.setScalar(s);
  g.rotation.y = phase();
  const ph = phase();
  return { obj: g, r: 0.3 * s, tall: true, update: (t) => { fl.position.y = 0.98 + 0.015 * Math.sin(t * 3 + ph); sway.rotation.z = 0.015 * Math.sin(t * 1.1 + ph); } };
}
function barrel(): DecorItem {
  const g = new THREE.Group();
  part(g, sph(0.2, 8, 6), mat('#6bb56f'), 0, 0.16, 0).scale.set(1, 0.85, 1);
  for (let i = 0; i < 3; i++) part(g, sph(0.035, 5, 4), mat('#ffd43b'), Math.cos(i * 2.1) * 0.06, 0.32, Math.sin(i * 2.1) * 0.06, false);
  return { obj: g, r: 0.22, tall: false };
}
function dune(): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.8, 1.3);
  part(g, sph(0.8, 12, 5), mat(pick(['#f0cf8e', '#e9c47f'])), 0, 0, 0, false).scale.set(1.4 * s, 0.3 * s, s);
  g.rotation.y = phase();
  return { obj: g, r: 0.9 * s, tall: false };
}
function mesa(): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.8, 1.1);
  part(g, box(0.9, 0.35, 0.7), mat('#d9895b'), 0, 0.175, 0);
  part(g, box(0.75, 0.3, 0.58), mat('#e6a274'), 0.04, 0.5, 0.02);
  part(g, box(0.5, 0.22, 0.42), mat('#c9744a'), -0.05, 0.76, 0);
  g.scale.setScalar(s);
  g.rotation.y = phase();
  return { obj: g, r: 0.55 * s, tall: true };
}
function pebbles(col = ['#c7a77c', '#b08d62', '#d6bc94']): DecorItem {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const p = part(g, dodec(0.08 + Math.random() * 0.05), mat(pick(col)), rand(-0.2, 0.2), 0.04, rand(-0.2, 0.2));
    p.rotation.set(rand(0, 3), rand(0, 3), 0);
  }
  return { obj: g, r: 0.28, tall: false };
}

// ---------- ranch ----------
function fence(): DecorItem {
  const g = new THREE.Group();
  const wood = mat('#c79a6b');
  for (const x of [-0.6, 0, 0.6]) part(g, box(0.07, 0.5, 0.07), wood, x, 0.25, 0);
  part(g, box(1.3, 0.06, 0.04), wood, 0, 0.36, 0);
  part(g, box(1.3, 0.06, 0.04), wood, 0, 0.18, 0);
  g.rotation.y = phase();
  return { obj: g, r: 0.68, tall: false };
}
function sheep(): DecorItem {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const wool = mat('#fbfbf7');
  const dark = mat('#3d3d46');
  for (const [x, y, z, r] of [[0, 0.32, 0, 0.2], [0.14, 0.34, 0.06, 0.15], [-0.14, 0.33, -0.04, 0.16], [0.02, 0.44, 0, 0.14]] as const)
    part(body, ico(r, 1), wool, x, y, z);
  for (const [x, z] of [[0.1, 0.08], [-0.1, 0.08], [0.1, -0.08], [-0.1, -0.08]]) part(body, cyl(0.025, 0.025, 0.18, 5), dark, x, 0, z, false);
  const head = new THREE.Group();
  head.position.set(0.25, 0.36, 0);
  body.add(head);
  part(head, box(0.14, 0.14, 0.12), dark, 0.06, 0, 0);
  for (const z of [-0.08, 0.08]) part(head, box(0.04, 0.03, 0.08), dark, 0.02, 0.04, z, false);
  const ph = phase();
  let home: THREE.Vector3 | null = null;
  return {
    obj: g, r: 0.35, tall: false,
    update: (t) => {
      home ??= g.position.clone();
      const a = t * 0.18 + ph;
      g.position.x = home.x + Math.cos(a) * 0.35;
      g.position.z = home.z + Math.sin(a) * 0.35;
      g.rotation.y = -a - Math.PI;
      const graze = Math.max(0, Math.sin(t * 0.7 + ph));
      head.rotation.z = -0.7 * graze * graze;
      body.position.y = 0.012 * Math.abs(Math.sin(t * 3.2 + ph));
    },
  };
}
function hay(): DecorItem {
  const g = new THREE.Group();
  const b = part(g, cyl(0.26, 0.26, 0.4, 12), mat('#f2c94c'), 0, 0.26, -0.2);
  b.rotation.x = Math.PI / 2;
  part(g, cyl(0.27, 0.27, 0.04, 12), mat('#e0b23a'), 0, 0.26, 0.02).rotation.x = Math.PI / 2;
  g.rotation.y = phase();
  return { obj: g, r: 0.32, tall: false };
}
function windmill(): DecorItem {
  const g = new THREE.Group();
  part(g, cyl(0.2, 0.3, 1.3, 8), mat('#f8f4ea'));
  part(g, cone(0.3, 0.35, 8), mat('#e8590c'), 0, 1.3, 0);
  const hub = new THREE.Group();
  hub.position.set(0, 1.15, 0.24);
  g.add(hub);
  part(hub, sph(0.05, 6, 4), mat('#8d6748'));
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group();
    arm.rotation.z = (k / 4) * TAU;
    hub.add(arm);
    part(arm, box(0.07, 0.6, 0.02), mat('#d9c7a4'), 0, 0.33, 0);
  }
  g.rotation.y = rand(-0.9, 0.3);
  const ph = phase();
  return { obj: g, r: 0.38, tall: true, update: (t) => { hub.rotation.z = t * 0.9 + ph; } };
}
const ranchTree = () => roundTree(pick(['#9bd57e', '#86c97a']));

// ---------- snow ----------
const snowPine = () => pineTree('#3f7d6b', true);
const smallPine = () => pineTree('#3f7d6b', true, rand(0.5, 0.65));
function snowman(): DecorItem {
  const g = new THREE.Group();
  const w = mat('#f7fbff');
  part(g, sph(0.26, 12, 8), w, 0, 0.22, 0);
  part(g, sph(0.19, 12, 8), w, 0, 0.55, 0);
  const head = new THREE.Group();
  head.position.y = 0.8;
  g.add(head);
  part(head, sph(0.14, 12, 8), w);
  part(head, cone(0.03, 0.14, 6), mat('#ff922b'), 0, 0, 0.13, false).rotation.x = Math.PI / 2;
  for (const x of [-0.05, 0.05]) part(head, sph(0.018, 5, 4), mat('#2b2d42'), x, 0.04, 0.125, false);
  part(head, cyl(0.1, 0.1, 0.1, 10), mat('#2b2d42'), 0, 0.1, 0);
  part(g, box(0.36, 0.05, 0.05), mat('#e03131'), 0, 0.68, 0.05, false).rotation.y = 0.3;
  g.rotation.y = rand(-0.6, 0.9);
  const ph = phase();
  return { obj: g, r: 0.3, tall: false, update: (t) => { head.rotation.z = 0.08 * Math.sin(t * 0.9 + ph); } };
}
function iceCrystal(): DecorItem {
  const g = new THREE.Group();
  const c = new THREE.Group();
  g.add(c);
  const m = mat('#bfe3ff', { emissive: '#74c0fc', ei: 0.25, opacity: 0.85 });
  part(c, octa(0.16), m, 0, 0.2, 0).scale.set(0.7, 1.6, 0.7);
  part(c, octa(0.1), m, 0.15, 0.12, 0.05).scale.set(0.7, 1.4, 0.7);
  part(c, octa(0.08), m, -0.12, 0.1, -0.06).scale.set(0.7, 1.4, 0.7);
  const ph = phase();
  return { obj: g, r: 0.22, tall: false, update: (t) => { c.rotation.y = t * 0.3 + ph; c.position.y = 0.02 * Math.sin(t * 1.5 + ph); } };
}
function snowMound(): DecorItem {
  const g = new THREE.Group();
  const s = rand(0.7, 1.2);
  part(g, sph(0.55, 12, 5), mat('#f4f8fd'), 0, 0, 0, false).scale.set(1.2 * s, 0.32 * s, s);
  return { obj: g, r: 0.6 * s, tall: false };
}

// ---------- night ----------
function glowShroom(): DecorItem {
  const g = new THREE.Group();
  const col = pick([['#63e6be', '#20c997'], ['#e599f7', '#cc5de8'], ['#74c0fc', '#339af0']]);
  const caps: THREE.Object3D[] = [];
  for (const [x, z, s] of [[0, 0, 1], [0.16, 0.08, 0.7], [-0.12, 0.12, 0.55]] as const) {
    const m = new THREE.Group();
    m.position.set(x, 0, z);
    m.scale.setScalar(s);
    part(m, cyl(0.04, 0.05, 0.2, 6), mat('#dee2e6'));
    part(m, sph(0.15, 10, 6), mat(col[0], { emissive: col[1], ei: 0.9 }), 0, 0.2, 0, false).scale.set(1, 0.55, 1);
    g.add(m);
    caps.push(m);
  }
  const ph = phase();
  return { obj: g, r: 0.28, tall: false, update: (t) => caps.forEach((c, i) => (c.position.y = 0.01 * Math.sin(t * 1.5 + ph + i))) };
}
function crystals(): DecorItem {
  const g = new THREE.Group();
  const c = new THREE.Group();
  g.add(c);
  const m = mat('#b197fc', { emissive: '#7048e8', ei: 0.7 });
  for (const [x, z, h, rz] of [[0, 0, 1.5, 0], [0.13, 0.05, 1.1, -0.4], [-0.12, -0.04, 1.0, 0.45]] as const) {
    const p = part(c, octa(0.12), m, x, 0.15 * h, z, false);
    p.scale.set(0.7, h * 1.4, 0.7);
    p.rotation.z = rz;
  }
  const ph = phase();
  return { obj: g, r: 0.25, tall: false, update: (t) => { c.rotation.y = 0.2 * Math.sin(t * 0.6 + ph); } };
}
function lantern(): DecorItem {
  const g = new THREE.Group();
  part(g, cyl(0.035, 0.045, 1.0, 6), mat('#495057'));
  part(g, box(0.28, 0.03, 0.03), mat('#495057'), 0.1, 0.98, 0);
  const lamp = new THREE.Group();
  lamp.position.set(0.22, 0.96, 0);
  g.add(lamp);
  part(lamp, sph(0.09, 10, 8), mat('#ffe8a3', { emissive: '#ffd43b', ei: 1 }), 0, -0.1, 0, false);
  g.rotation.y = phase();
  const ph = phase();
  return { obj: g, r: 0.25, tall: true, update: (t) => { lamp.rotation.x = 0.12 * Math.sin(t * 1.3 + ph); } };
}
const nightTree = () => roundTree(pick(['#2f5d62', '#345b73']));

// ---------- flat ground patches ----------
export function makePatch(color: string): THREE.Group {
  const g = new THREE.Group();
  const m = part(g, disc(1, 7), mat(color), 0, 0.004, 0, false);
  m.receiveShadow = true;
  m.scale.set(rand(0.6, 1.3), 1, rand(0.4, 0.9));
  g.rotation.y = phase();
  return g;
}

export const BIOMES: BiomeDef[] = [
  {
    id: 'forest', name: '森林', from: 0, sky: ['#e6f2dc', '#b4d5a4'], ink: '#2f3a2c',
    hemi: ['#ffffff', '#a9c79d', 1.55], sun: ['#fff6e0', 2.3], shadow: 0.18, water: false, ambient: 'leaves', event: null,
    decor: [[() => roundTree(), 3], [() => pineTree(), 2], [() => bush(), 2], [mushrooms, 1], [() => rock(), 1], [() => flowers(), 1.5]],
    patches: ['#a9cf98', '#c6e2b6'],
  },
  {
    id: 'ocean', name: '海洋', from: 101, sky: ['#dff3fb', '#94cde6'], ink: '#23415a',
    hemi: ['#ffffff', '#9fc9da', 1.55], sun: ['#ffffff', 2.3], shadow: 0.16, water: true, ambient: 'sparkles', event: 'fish',
    decor: [[buoy, 2], [sailboat, 1.5], [palmIsle, 1.5], [seaRock, 2], [lilyPad, 1.5]],
    patches: [],
  },
  {
    id: 'desert', name: '沙漠', from: 301, sky: ['#fcefd2', '#e9cb92'], ink: '#5a3d1e',
    hemi: ['#fff8ec', '#d9b98a', 1.5], sun: ['#ffe8c2', 2.5], shadow: 0.2, water: false, ambient: 'sand', event: 'tumbleweed',
    decor: [[cactus, 3], [barrel, 2], [dune, 2], [mesa, 1.2], [() => pebbles(), 1.5]],
    patches: ['#efd59f', '#f8e6bd'],
  },
  {
    id: 'ranch', name: '牧场', from: 501, sky: ['#eef7da', '#c4e19c'], ink: '#33461f',
    hemi: ['#ffffff', '#b7d48f', 1.55], sun: ['#fff6df', 2.3], shadow: 0.17, water: false, ambient: 'butterflies', event: null,
    decor: [[sheep, 2.5], [fence, 2], [hay, 1.5], [windmill, 0.8], [() => flowers(), 2], [ranchTree, 1.2]],
    patches: ['#b5d98c', '#d6ecb4'],
  },
  {
    id: 'snow', name: '雪原', from: 1001, sky: ['#f3f7fc', '#cbdaea'], ink: '#2c3e57',
    hemi: ['#f4f8ff', '#b9cadf', 1.6], sun: ['#f0f5ff', 2.1], shadow: 0.16, water: false, ambient: 'snow', event: null,
    decor: [[snowPine, 3], [smallPine, 1.5], [snowman, 1.2], [iceCrystal, 1.5], [snowMound, 2]],
    patches: ['#e3edf7', '#d5e3f1'],
  },
  {
    id: 'night', name: '星夜', from: 2001, sky: ['#424878', '#1e2145'], ink: '#eef0ff',
    hemi: ['#8e9bd6', '#2c2f55', 1.05], sun: ['#c7d0ff', 1.45], shadow: 0.3, water: false, ambient: 'fireflies', event: null,
    decor: [[glowShroom, 2.5], [crystals, 2], [lantern, 1.2], [nightTree, 2], [() => rock('#5c6385'), 1]],
    patches: ['#2f3463', '#383e72'],
  },
];

/** 0–100 forest, 101–300 ocean, 301–500 desert, 501–1000 ranch, 1001–2000 snow, 2001–3000 night, then every 1000 points the cycle continues. */
export function biomeForScore(score: number): BiomeDef {
  if (score <= 3000) {
    let b = BIOMES[0];
    for (const x of BIOMES) if (score >= x.from) b = x;
    return b;
  }
  const k = Math.floor((score - 3001) / 1000);
  return BIOMES[k % BIOMES.length];
}

export function pickDecor(b: BiomeDef): () => DecorItem {
  const total = b.decor.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [f, w] of b.decor) {
    r -= w;
    if (r <= 0) return f;
  }
  return b.decor[0][0];
}
