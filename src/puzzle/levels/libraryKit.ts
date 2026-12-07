import * as THREE from 'three';
import { book, bookWall, box, frustum, halo, lam, mesh, portalRing, type Ring } from '../build';

/** Pieces only the upside-down library uses: bookcases, page doors, ink strokes, flying books. */

export const LC = {
  wood: '#8a5a3c', wood2: '#6b4430', dark: '#3e2c48', plaster: '#efe4d2', plaster2: '#d8c7b0', rock: '#a08a9e', rock2: '#857089',
  gold: '#e2ac45', gold2: '#b8852f', moss: '#97d27f', moss2: '#74b866', parch: '#fff3d6', ink: '#2d2b6b', violet: '#9f8cff', cream: '#fff6e4',
};

export function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
export const smooth = (k: number) => k * k * (3 - 2 * k);
export const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Mount a model built library-side up (its stand surface at y = 0, reaching down to −h) under a block whose
 * level-space origin is its top: the library side becomes the block's underside.
 */
export function inv(obj: THREE.Object3D, h: number) {
  const g = new THREE.Group();
  const m = new THREE.Group();
  m.position.y = -h;
  m.scale.y = -1;
  m.add(obj);
  g.add(m);
  return g;
}

/** A bookcase whose top board is at y = 0, h deep; spines face +z and −x (the camera's side). */
export function bookcase(w: number, d: number, h: number, seed: number, wood = LC.wood) {
  const g = new THREE.Group();
  box(g, w + 0.08, 0.1, d + 0.08, wood, 0, -0.05, 0);
  // the back body, inset where the books are
  box(g, w - 0.28, h - 0.1, d - 0.28, LC.dark, 0.14, -0.05 - (h - 0.1) / 2, -0.14);
  const front = bookWall(w - 0.1, h - 0.2, seed);
  front.position.set(0, -0.1, d / 2);
  g.add(front);
  const side = bookWall(d - 0.1, h - 0.2, seed + 7);
  side.position.set(-w / 2, -0.1, 0);
  side.rotation.y = -Math.PI / 2;
  g.add(side);
  for (const [x, z] of [[-w / 2, d / 2], [w / 2, d / 2], [-w / 2, -d / 2]]) box(g, 0.12, h, 0.12, wood, x, -h / 2, z);
  box(g, w + 0.06, 0.14, d + 0.06, wood, 0, -h + 0.07, 0);
  return g;
}

/**
 * A chunk of the library: a bookcase you stand on (library side up), hanging from a torn-off piece of
 * the plaster ceiling with a rocky root beyond it.
 */
export function libBlock(w: number, d: number, h: number, seed: number) {
  const g = new THREE.Group();
  // parquet on top
  box(g, w + 0.08, 0.06, d + 0.08, '#c58f5e', 0, -0.03, 0);
  for (let i = 1; i < Math.round(w / 0.3); i++) box(g, 0.015, 0.004, d + 0.06, '#9c6b43', -w / 2 + i * 0.3, 0.002, 0);
  const bc = bookcase(w, d, h - 0.42, seed);
  bc.position.y = -0.06;
  g.add(bc);
  const y = -h + 0.36;
  box(g, w + 0.24, 0.12, d + 0.24, LC.plaster, 0, y - 0.06, 0);
  box(g, w + 0.1, 0.24, d + 0.1, LC.plaster2, 0, y - 0.24, 0);
  const root = mesh(g, frustum(w, d, 1.2, 0.2, 2), lam(LC.rock), 0, y - 0.36, 0);
  root.castShadow = true;
  return g;
}

export function readingLamp(shade = '#7cc17a') {
  const g = new THREE.Group();
  mesh(g, new THREE.CylinderGeometry(0.12, 0.14, 0.05, 10), lam(LC.gold2), 0, 0.025, 0);
  box(g, 0.035, 0.42, 0.035, LC.gold2, 0, 0.25, 0);
  const sh = new THREE.ConeGeometry(0.17, 0.16, 10, 1, true);
  mesh(g, sh, new THREE.MeshLambertMaterial({ color: shade, side: THREE.DoubleSide }), 0, 0.48, 0);
  mesh(g, new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff1b8' }), 0, 0.42, 0, false);
  const h = halo('#ffd27a', 0.9, 0.7);
  h.position.y = 0.42;
  g.add(h);
  return g;
}

/** A floating candle: its flame points up in its own frame (so in the library it burns downward). */
export function candle() {
  const g = new THREE.Group();
  mesh(g, new THREE.CylinderGeometry(0.16, 0.18, 0.06, 10), lam(LC.gold2), 0, 0.03, 0);
  mesh(g, new THREE.CylinderGeometry(0.08, 0.08, 0.34, 10), lam(LC.cream), 0, 0.23, 0);
  const flame = new THREE.ConeGeometry(0.05, 0.14, 8);
  mesh(g, flame, new THREE.MeshBasicMaterial({ color: '#ffcf6b' }), 0, 0.47, 0, false);
  const h = halo('#ffc46b', 0.8, 0.75);
  h.position.y = 0.47;
  g.add(h);
  return g;
}

export interface Emblem {
  mat: THREE.MeshBasicMaterial;
  glow: THREE.Sprite;
  k: number;
  on: boolean;
}
/** The pressure book: a fat closed book with a gilt ring and an emblem that lights when pressed. */
export function pressBook(cover: string): { group: THREE.Group; em: Emblem } {
  const g = book(1.8, 0.5, 1.8, cover);
  const ring = new THREE.TorusGeometry(0.42, 0.04, 6, 28);
  ring.rotateX(Math.PI / 2);
  mesh(g, ring, lam(LC.gold), 0.08, 0.01, 0, false);
  const mat = new THREE.MeshBasicMaterial({ color: '#6b5a7e' });
  const disc = new THREE.CircleGeometry(0.3, 6);
  disc.rotateX(-Math.PI / 2);
  mesh(g, disc, mat, 0.08, 0.012, 0, false);
  // a ribbon bookmark hanging out of the pages
  box(g, 0.08, 0.006, 0.5, '#e05a6b', 0.5, -0.24, 0.98).rotation.x = 0.5;
  const glow = halo('#ffe08a', 1.8, 0);
  glow.position.set(0.08, 0.2, 0);
  g.add(glow);
  return { group: g, em: { mat, glow, k: 0, on: false } };
}
export function stepEmblem(e: Emblem, dt: number, t: number) {
  e.k += ((e.on ? 1 : 0) - e.k) * (1 - Math.exp(-4 * dt));
  e.mat.color.set('#6b5a7e').lerp(new THREE.Color('#ffe08a'), e.k);
  e.glow.material.opacity = e.k * (0.55 + 0.2 * Math.sin(t * 3));
}

/**
 * A pop-up book lying open on y = 0 (spine along x): the portal ring (facing +z, centre at y 1.6) springs up
 * out of its gutter on paper struts, between two paper towers. Nothing stands behind the ring, so it reads
 * from either side.
 */
export function bookDoor(cover: string, ringCol: string): Ring & { door: THREE.Group } {
  const door = new THREE.Group();
  const r = portalRing(0.8, ringCol, LC.gold);
  r.group.position.y = 1.6;
  door.add(r.group);
  const paper = new THREE.MeshLambertMaterial({ color: LC.parch, side: THREE.DoubleSide, flatShading: true });
  for (const s of [-1, 1]) {
    const half = new THREE.Group();
    half.rotation.x = s * 0.07; // the halves lift a little towards their edges
    door.add(half);
    box(half, 2.5, 0.06, 0.66, cover, 0, 0.03, s * 0.35);
    box(half, 2.38, 0.08, 0.6, LC.parch, 0, 0.1, s * 0.33);
    box(half, 2.52, 0.065, 0.05, LC.gold, 0, 0.035, s * 0.67);
    // paper struts that hold the ring up
    for (const x of [-0.42, 0.42]) {
      const st = mesh(door, new THREE.PlaneGeometry(0.34, 0.86), paper, x, 0.56, s * 0.13, false);
      st.rotation.x = -s * 0.32;
    }
    // paper towers either side, capped in the cover colour
    const tw = box(door, 0.22, 1.9, 0.22, LC.parch, s * 1.12, 1.07, 0);
    tw.rotation.y = 0.785;
    const roof = new THREE.ConeGeometry(0.2, 0.34, 4);
    mesh(door, roof, lam(cover), s * 1.12, 2.19, 0);
    box(door, 0.05, 0.05, 0.4, LC.gold, s * 1.12, 1.6, 0).rotation.y = 0.785;
  }
  // a paper arch round the ring and a ribbon hanging out of the gutter
  mesh(door, new THREE.TorusGeometry(1.08, 0.035, 4, 30, Math.PI), paper, 0, 1.6, -0.06, false);
  box(door, 0.1, 0.01, 0.7, '#e05a6b', 0.7, 0.15, 0.55).rotation.x = 0.25;
  return { ...r, door };
}

/** An ink-stroke stepping stone (top at 0, 0.3 thick) that is drawn from −x to +x: scale `grow.scale.x`. */
export function inkStroke(w: number, d: number, seed: number) {
  const g = new THREE.Group();
  const grow = new THREE.Group();
  grow.position.x = -w / 2;
  g.add(grow);
  const r = rng(seed);
  const s = new THREE.Shape();
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rx = (w / 2) * (1 + (r() - 0.5) * 0.12);
    const rz = (d / 2) * (1 + (r() - 0.5) * 0.16);
    const k = 0.62; // squarish blob
    const cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** k * rx;
    const cz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** k * rz;
    if (i === 0) s.moveTo(cx, cz);
    else s.lineTo(cx, cz);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(w / 2, -0.3, 0);
  const m = new THREE.MeshLambertMaterial({ color: LC.ink, emissive: '#3b2f8a', emissiveIntensity: 0.45 });
  mesh(grow, geo, m);
  // gold flecks and a drip
  for (let i = 0; i < 7; i++) box(grow, 0.07, 0.02, 0.07, LC.gold, 0.15 + r() * (w - 0.3), 0.04, (r() - 0.5) * (d - 0.3)).rotation.y = r() * 3;
  const drip = new THREE.ConeGeometry(0.1, 0.5, 6);
  drip.rotateX(Math.PI);
  mesh(grow, drip, m, w * 0.6, -0.5, d * 0.1);
  const glow = halo('#b9a6ff', 2.4, 0);
  glow.position.set(w / 2, 0.2, 0);
  g.add(glow);
  return { group: g, grow, glow };
}

/** Glowing glyphs that drift in the air. */
export function letterSprites(n: number, seed: number) {
  const glyphs = '书页天星墨云梦字光';
  const r = rng(seed);
  const mats = [...glyphs].map((ch) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.font = '44px serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(ch, 32, 34);
    return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: '#ffe7a8', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
  });
  return Array.from({ length: n }, (_, i) => {
    const s = new THREE.Sprite(mats[i % mats.length]);
    s.scale.setScalar(0.3 + r() * 0.2);
    return { s, p: new THREE.Vector3(-4 + r() * 34, -1 + r() * 12, -17 + r() * 17), ph: r() * 6.28, v: 0.12 + r() * 0.18 };
  });
}

export interface FlyBook {
  group: THREE.Group;
  l: THREE.Object3D;
  r: THREE.Object3D;
}
/** A small book that flies like a bird, flapping its covers (spine along x, heading +x). */
export function flyingBook(cover: string): FlyBook {
  const g = new THREE.Group();
  box(g, 0.46, 0.06, 0.06, cover);
  const leaf = (s: number) => {
    const p = new THREE.Group();
    g.add(p);
    box(p, 0.44, 0.025, 0.32, cover, 0, 0, s * 0.17);
    box(p, 0.4, 0.04, 0.29, LC.parch, 0, -0.03, s * 0.16);
    return p;
  };
  return { group: g, l: leaf(1), r: leaf(-1) };
}
