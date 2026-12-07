import * as THREE from 'three';
import type { LevelView, ViewState } from '../types';
import { book, box, cloudSea, frustum, halo, island, lam, lantern, mesh, owl, pagePickup, paperPlane, starPickup } from '../build';
import {
  LC, bookDoor, bookcase, candle, flyingBook, inkStroke, inv, letterSprites, libBlock, pressBook, readingLamp, rng, smooth, stepEmblem, wrapA,
  type FlyBook,
} from './libraryKit';

/** Gravity flips mirror the level about y = MIR / 2. */
export const MIR = 10;

const V3 = THREE.Vector3;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const COVERS = ['#e07a5f', '#5b8fd6', '#7cc17a', '#f2c14e', '#b07ad6', '#e8a0b8', '#4fb3a9', '#6d6bd0'];

/** A great book pillar from the islets up into the library, with dark slots where steps hide. */
function pillar(w: number, d: number, h: number, seed: number) {
  const g = bookcase(w, d, h, seed, LC.wood2);
  box(g, w + 0.14, 0.12, d + 0.14, LC.gold, 0, -(8.2 - MIR / 2), 0); // the mirror line
  // a plaster crown and a torn rocky root at the library end (it points up, into the sky)
  box(g, w + 0.24, 0.16, d + 0.24, LC.plaster, 0, 0.08, 0);
  mesh(g, frustum(w, d, 1.1, 0.2, 2), lam(LC.rock), 0, 0.16, 0).scale.y = -1;
  // and a rocky foot at the islet end
  box(g, w + 0.16, 0.2, d + 0.16, LC.plaster2, 0, -h - 0.1, 0);
  mesh(g, frustum(w, d, 1.3, 0.18, 2), lam(LC.rock), 0, -h - 0.2, 0);
  return g;
}

function bookStep(w: number, d: number, cover: string, alongZ = false) {
  const g = new THREE.Group();
  const b = book(w, 0.3, d, cover);
  if (alongZ) b.rotation.y = Math.PI / 2;
  g.add(b);
  return g;
}

export function buildLibrary(): LevelView {
  const blocks: Record<string, THREE.Object3D> = {};
  const world: THREE.Object3D[] = [];
  const spinners: THREE.Object3D[] = [];
  const isles: { o: THREE.Object3D; y: number; ph: number }[] = [];
  const r = rng(29);

  // the library side: everything in here is modelled with the library's floor up (y = stand height when flipped)
  const lib = new THREE.Group();
  lib.scale.y = -1;
  lib.position.y = MIR;
  world.push(lib);

  // ---------- beat 1 · fallen-book islets ----------
  const lanternS = lantern();
  {
    const g = island(2, 2, { cap: LC.moss, capH: 0.2, body: '#e7d6bb', rock: LC.rock, depth: 1.4, seed: 3 });
    lanternS.group.position.set(-0.7, 0, -0.7);
    lanternS.set(1);
    g.add(lanternS.group);
    const b1 = book(0.62, 0.16, 0.46, '#e07a5f');
    b1.position.set(0.55, 0.16, 0.6);
    b1.rotation.y = 0.3;
    g.add(b1);
    const b2 = book(0.5, 0.12, 0.38, '#5b8fd6');
    b2.position.set(0.55, 0.28, 0.6);
    b2.rotation.y = -0.2;
    g.add(b2);
    blocks.S = g;
  }
  {
    const g = new THREE.Group();
    const cols = ['#5b8fd6', '#e07a5f', '#7cc17a'];
    [0, 0.12, -0.08].forEach((ry, i) => {
      const b = book(1.6 - (i === 1 ? 0.06 : 0), 0.36, 1.6, cols[i]);
      b.position.y = -i * 0.37;
      b.rotation.y = ry;
      g.add(b);
    });
    blocks.A = g;
  }
  const sw1 = pressBook('#6d6bd0');
  blocks.SW1 = sw1.group;
  {
    const g = pillar(1.4, 4.4, 8.0, 41);
    // slots on the −x face for the two steps
    for (const [z, y] of [[1.6, -5.35], [-0.3, -4.25]]) box(g, 0.05, 0.42, 1.2, '#1e1626', -0.73, y, z);
    blocks.BC1 = g;
  }
  blocks.B1 = bookStep(1.36, 1.06, '#e07a5f');
  blocks.B2 = bookStep(1.36, 1.06, '#5b8fd6');

  // ---------- beat 2 · the page-turn book, good from both sides ----------
  const leaves: THREE.Object3D[] = [];
  {
    const g = new THREE.Group();
    box(g, 1.8, 0.3, 1.8, '#6d4fa8', 0, -0.15, 0);
    for (const [x, z] of [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]]) box(g, 0.22, 0.34, 0.22, LC.gold, x, -0.15, z);
    const face = () => {
      const f = new THREE.Group();
      for (const s of [-1, 1]) box(f, 0.8, 0.03, 1.56, LC.parch, s * 0.43, 0.015, 0);
      box(f, 0.05, 0.035, 1.58, '#c9a86a', 0, 0.018, 0);
      const ring = new THREE.TorusGeometry(0.5, 0.025, 4, 36);
      ring.rotateX(Math.PI / 2);
      mesh(f, ring, new THREE.MeshBasicMaterial({ color: '#ffe08a' }), 0, 0.04, 0, false);
      const ring2 = new THREE.TorusGeometry(0.3, 0.018, 4, 6);
      ring2.rotateX(Math.PI / 2);
      mesh(f, ring2, new THREE.MeshBasicMaterial({ color: '#c9b6ff' }), 0, 0.042, 0, false);
      for (let i = 0; i < 3; i++) {
        const piv = new THREE.Group();
        piv.position.y = 0.035;
        f.add(piv);
        mesh(piv, new THREE.PlaneGeometry(0.76, 1.4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#fffaf0', side: THREE.DoubleSide }), 0.4, 0, 0, false);
        piv.scale.x = i === 1 ? -1 : 1;
        leaves.push(piv);
      }
      return f;
    };
    g.add(face());
    const back = face();
    back.position.y = -0.3;
    back.scale.y = -1;
    g.add(back);
    const h = halo('#c9b6ff', 2.8, 0.45);
    h.position.y = -0.15;
    g.add(h);
    blocks.P1 = g;
  }

  // ---------- beat 3 · the hanging stacks ----------
  const ow = owl();
  {
    const m = libBlock(1.8, 1.8, 2.0, 11);
    ow.group.position.set(-0.55, 0, 0.5);
    ow.group.scale.setScalar(1.25);
    m.add(ow.group);
    blocks.L1 = inv(m, 2.0);
  }
  {
    const m = libBlock(1.8, 1.8, 2.2, 12);
    const l = readingLamp();
    l.position.set(0.55, 0, -0.55);
    m.add(l);
    blocks.L2 = inv(m, 2.2);
  }
  {
    // the rolling shelf on its castors
    const m = bookcase(1.6, 1.6, 1.62, 13, '#a0603c');
    box(m, 1.7, 0.12, 1.7, LC.wood2, 0, -1.7, 0);
    for (const [x, z] of [[-0.62, -0.6], [0.62, -0.6], [-0.62, 0.6], [0.62, 0.6]]) {
      const w = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12);
      w.rotateX(Math.PI / 2);
      mesh(m, w, lam('#3a3046'), x, -1.86, z);
    }
    for (const z of [-0.6, 0.6]) box(m, 0.06, 0.55, 0.06, LC.gold2, -0.78, 0.27, z);
    box(m, 0.07, 0.07, 1.32, LC.gold, -0.78, 0.56, 0);
    blocks.CART = inv(m, 2.0);
    // the gold rails it rolls on
    for (const z of [-0.6, 0.6]) box(lib, 8.9, 0.06, 0.08, LC.gold, 14.25, 2.59, -11.6 + z);
    for (let x = 10.1; x < 18.6; x += 0.7) box(lib, 0.14, 0.06, 1.5, LC.wood2, x, 2.53, -11.6);
    for (const x of [9.8, 18.7]) box(lib, 0.1, 0.3, 1.5, LC.gold2, x, 2.75, -11.6);
  }
  {
    const m = libBlock(2.4, 2, 2.0, 14);
    box(m, 1.0, 0.06, 0.62, LC.wood, 0, 0.35, 0);
    for (const [x, z] of [[-0.44, -0.26], [0.44, -0.26], [-0.44, 0.26], [0.44, 0.26]]) box(m, 0.05, 0.32, 0.05, LC.wood2, x, 0.16, z);
    for (const s of [-1, 1]) box(m, 0.26, 0.02, 0.34, LC.parch, s * 0.14, 0.39, 0.02).rotation.z = s * 0.08;
    mesh(m, new THREE.CylinderGeometry(0.05, 0.06, 0.08, 8), lam('#2d2b6b'), 0.38, 0.42, -0.18);
    const l = readingLamp('#e8a0b8');
    l.position.set(0.85, 0, -0.65);
    m.add(l);
    blocks.N = inv(m, 2.0);
  }
  const sw2 = pressBook('#4fb3a9');
  {
    const m = new THREE.Group();
    m.add(sw2.group);
    const bc = bookcase(1.6, 1.6, 1.2, 15);
    bc.position.y = -0.5;
    m.add(bc);
    box(m, 1.9, 0.1, 1.9, LC.plaster, 0, -1.75, 0);
    mesh(m, frustum(1.6, 1.6, 1.0, 0.2, 2), lam(LC.rock), 0, -1.8, 0);
    blocks.SW2 = inv(m, 1.8);
  }
  // the book door U, upright in the library
  const U = bookDoor('#6d4fa8', LC.violet);
  U.door.position.set(21.05, 4.2, -11.6);
  U.door.rotation.y = -Math.PI / 2;
  lib.add(U.door);
  spinners.push(U.disc);

  // ---------- beat 5 · the dock and the paper plane ----------
  const lanternD = lantern();
  {
    const g = island(3, 2, { cap: '#c58f5e', capH: 0.16, body: LC.plaster2, bodyH: 0.5, rock: LC.rock, depth: 1.1, seed: 17 });
    for (let i = 1; i < 10; i++) box(g, 0.015, 0.004, 1.96, '#9c6b43', -1.5 + i * 0.3, 0.002, 0);
    box(g, 0.1, 1.2, 0.1, LC.wood2, 1.3, 0.6, 0.78);
    const sock = new THREE.ConeGeometry(0.12, 0.55, 8, 1, true);
    sock.rotateZ(Math.PI / 2);
    const sk = mesh(g, sock, new THREE.MeshLambertMaterial({ color: '#ff8c7a', side: THREE.DoubleSide }), 1.6, 1.12, 0.78);
    sk.rotation.y = 0.4;
    lanternD.group.position.set(1.3, 0, -0.75);
    lanternD.set(1);
    g.add(lanternD.group);
    blocks.D = g;
  }
  const V = bookDoor('#4fb3a9', LC.violet);
  V.door.position.set(12.65, 2.2, -1.6);
  V.door.rotation.y = Math.PI / 2;
  world.push(V.door);
  spinners.push(V.disc);

  const planeInner = new THREE.Group();
  {
    const g = new THREE.Group();
    g.add(planeInner);
    planeInner.add(paperPlane('#fffdf7', '#ff8c7a'));
    blocks.PL = g;
    // its flight path, dotted in the air
    const n = 44;
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: '#fff6e4', transparent: true, opacity: 0.55 }), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      o.position.set(19.9 + 3.2 * Math.cos(a), 1.75, -1.2 + 1.8 * Math.sin(a));
      o.updateMatrix();
      dots.setMatrixAt(i, o.matrix);
    }
    dots.frustumCulled = false;
    world.push(dots);
  }
  {
    const g = island(1.8, 1.8, { cap: LC.moss, capH: 0.2, body: '#e7d6bb', rock: LC.rock, depth: 1.0, seed: 19 });
    box(g, 0.08, 0.5, 0.08, LC.wood2, 0.5, 0.25, -0.5);
    box(g, 0.42, 0.03, 0.32, LC.wood, 0.5, 0.52, -0.5).rotation.x = -0.4;
    blocks.F = g;
  }
  blocks.Q = book(1.2, 0.4, 1.2, '#f2c14e');

  // ---------- beat 6 · the second pillar, its steps and the lectern ----------
  {
    const g = pillar(4.4, 1.2, 5.7, 43);
    for (const [x, y] of [[-1.0, -5.05], [1.2, -3.95]]) box(g, 1.3, 0.42, 0.05, '#1e1626', x, y, 0.63);
    blocks.BC2 = g;
  }
  blocks.C1 = bookStep(1.16, 1.16, '#7cc17a', true);
  blocks.C2 = bookStep(1.16, 1.16, '#e8a0b8', true);
  const inkGlow = halo('#c9b6ff', 2.4, 0);
  {
    const g = book(1.6, 0.3, 1.6, '#b07ad6');
    box(g, 0.8, 0.12, 0.8, LC.plaster, 0, -0.36, 0);
    mesh(g, new THREE.CylinderGeometry(0.26, 0.32, 1.6, 10), lam(LC.plaster2), 0, -1.22, 0);
    box(g, 0.9, 0.14, 0.9, LC.plaster, 0, -2.06, 0);
    mesh(g, frustum(0.9, 0.9, 0.9, 0.2), lam(LC.rock), 0, -2.13, 0);
    inkGlow.position.y = 0.3;
    g.add(inkGlow);
    blocks.H = g;
  }

  // ---------- beat 7 · the ink bridge and the sky door ----------
  const strokes: Record<string, ReturnType<typeof inkStroke>> = { I1: inkStroke(1.4, 1.4, 5), I2: inkStroke(1.4, 1.4, 8) };
  blocks.I1 = strokes.I1.group;
  blocks.I2 = strokes.I2.group;

  const doorL = new THREE.Group();
  const doorR = new THREE.Group();
  const doorGlow = halo('#fff1c4', 4.2, 0);
  const skyMat = new THREE.MeshBasicMaterial({ color: '#5a4a72', side: THREE.DoubleSide });
  const gems: THREE.MeshBasicMaterial[] = [];
  const lanternG = lantern();
  {
    const g = new THREE.Group();
    ['#6d6bd0', '#e07a5f', '#4fb3a9', '#f2c14e'].forEach((c, i) => {
      const b = book(2.4 - (i % 2) * 0.1, 0.65, 2.4, c);
      b.position.y = -i * 0.65;
      b.rotation.y = [0, 0.06, -0.05, 0.08][i];
      g.add(b);
    });
    mesh(g, frustum(2.2, 2.2, 1.4, 0.18, 2), lam(LC.rock), 0, -2.6, 0);
    const ax = 0.85;
    for (const z of [-1.08, 1.08]) box(g, 0.26, 2.5, 0.26, LC.plaster, ax, 1.25, z);
    const arch = new THREE.TorusGeometry(1.08, 0.13, 6, 18, Math.PI);
    arch.rotateY(Math.PI / 2);
    mesh(g, arch, lam(LC.plaster), ax, 2.5, 0);
    const pane = new THREE.PlaneGeometry(2.0, 2.5).rotateY(-Math.PI / 2);
    mesh(g, pane, skyMat, ax + 0.1, 1.25, 0, false);
    const top = new THREE.CircleGeometry(1.0, 16, 0, Math.PI).rotateY(-Math.PI / 2);
    mesh(g, top, skyMat, ax + 0.1, 2.5, 0, false);
    for (const [p, z, s] of [[doorL, -0.95, 1], [doorR, 0.95, -1]] as const) {
      p.position.set(ax, 0, z);
      g.add(p);
      box(p, 0.08, 2.4, 0.92, '#8a5a3c', 0, 1.2, s * 0.47);
      box(p, 0.1, 0.08, 0.7, LC.gold, -0.02, 1.9, s * 0.47);
      box(p, 0.1, 0.08, 0.7, LC.gold, -0.02, 0.5, s * 0.47);
    }
    doorGlow.position.set(ax + 0.2, 1.4, 0);
    g.add(doorGlow);
    [-0.45, 0, 0.45].forEach((z) => {
      const m = new THREE.MeshBasicMaterial({ color: '#5a4a72' });
      gems.push(m);
      mesh(g, new THREE.OctahedronGeometry(0.13, 0), m, ax, 2.5 + Math.sqrt(1.08 ** 2 - z * z) + 0.26, z, false);
    });
    lanternG.group.position.set(-0.75, 0, 0.8);
    g.add(lanternG.group);
    blocks.G = g;
  }

  // ---------- scenery ----------
  // distant chunks of the library, and candles that burn "downward" until the world turns over
  const libSpots: [number, number, number, number, number, number][] = [
    [-1, 4.6, -15.5, 2, 1.6, 2.4], [3.5, 5.6, -17.5, 2.2, 1.6, 2.8], [10, 5.0, -16, 1.8, 1.4, 2.2],
    [16.5, 6.0, -17.5, 2.4, 1.8, 3], [23, 5.2, -16, 2, 1.6, 2.4], [28.5, 4.4, -12.5, 1.8, 1.8, 2.2],
  ];
  libSpots.forEach(([x, y, z, w, d, h], i) => {
    const m = libBlock(w, d, h, 60 + i);
    m.position.set(x, y, z);
    lib.add(m);
  });
  const candles: { o: THREE.Object3D; y: number; ph: number }[] = [];
  for (const [x, y, z] of [[7.5, 6.2, -14.2], [13.5, 6.8, -14.6], [19, 6.4, -14.2], [2.5, 5.6, -13.5], [25.5, 6.0, -13.8]] as const) {
    const c = candle();
    c.position.set(x, y, z);
    lib.add(c);
    candles.push({ o: c, y, ph: x });
  }
  // fallen-book islets below
  for (const [x, y, z, s] of [[-5, 1.2, -5, 1.1], [-2, 3.5, -14, 1.0], [9, -0.2, 5, 1.2], [27, 0.6, 4, 1.0], [33, 3, -9, 1.3], [12, 3.2, -16, 0.9]] as const) {
    const g = island(s, s, { cap: LC.moss, capH: 0.14, body: '#e7d6bb', rock: LC.rock, depth: s * 0.9, seed: Math.round(x * 7 + z + 40) });
    const b = book(s * 0.5, 0.14, s * 0.4, COVERS[Math.floor(r() * COVERS.length)]);
    b.position.set(0.1, 0.14, -0.05);
    b.rotation.y = r() * 3;
    g.add(b);
    g.position.set(x, y, z);
    world.push(g);
    isles.push({ o: g, y, ph: x * 0.7 });
  }
  // two cloud seas: the one under your feet shows, the one overhead hides
  const cloudsLo = cloudSea(70, -14, 36, -24, 12, -3.1, -2.1);
  const cloudsHi = cloudSea(70, -14, 36, -24, 12, MIR + 2.1, MIR + 3.1);
  (cloudsHi.mesh.material as THREE.MeshLambertMaterial).emissive.set('#9fb0ff');
  cloudsHi.mesh.visible = false;
  world.push(cloudsLo.mesh, cloudsHi.mesh);
  // glowing letters drifting up
  const letters = letterSprites(34, 77);
  for (const l of letters) world.push(l.s);
  // a flock of books: some circle far away; the rest sleep in the library until the finale
  const flock: { b: FlyBook; ph: number; home: THREE.Vector3; v: THREE.Vector3; delay: number; circle: boolean }[] = [];
  for (let i = 0; i < 18; i++) {
    const b = flyingBook(COVERS[i % COVERS.length]);
    const circle = i < 6;
    const spot = libSpots[i % libSpots.length];
    const home = circle ? new V3() : new V3(spot[0] + (r() - 0.5) * 1.4, MIR - spot[1] - 0.3, spot[2] + (r() - 0.5) * 1.2);
    b.group.visible = circle;
    world.push(b.group);
    flock.push({ b, ph: (i / 6) * Math.PI * 2, home, v: new V3(), delay: 0, circle });
  }

  const stars = [starPickup(), starPickup(), starPickup()];
  const pages = [pagePickup(), pagePickup(), pagePickup()];

  // ---------- animation state ----------
  let won = false;
  let gemsLit = 0;
  let inkOn = false;
  let inkK = 0;
  let prevHd = 0;
  let roll = 0;
  let headY = 0;
  let lidK = 0.75;
  let blinkT = 2.5;
  const OWL = { x: 5.05, z: -11.1 };

  const resetLook = () => {
    won = false;
    gemsLit = 0;
    inkOn = false;
    inkK = 0;
    for (const e of [sw1.em, sw2.em]) {
      e.on = false;
      e.k = 0;
    }
    doorL.rotation.y = 0;
    doorR.rotation.y = 0;
    doorGlow.material.opacity = 0;
    skyMat.color.set('#5a4a72');
    lanternG.set(0);
    lidK = 0.75;
    for (const f of flock) {
      if (f.circle) continue;
      f.b.group.visible = false;
      f.b.group.position.copy(f.home);
    }
  };

  const view: LevelView = {
    blocks,
    rotorDecor: {},
    world,
    stars,
    pages,
    switched(id, instant) {
      const e = id === 'sw1' ? sw1.em : id === 'sw2' ? sw2.em : null;
      if (e) {
        e.on = true;
        if (instant) e.k = 1;
      }
      if (id === 'ink') {
        inkOn = true;
        if (instant) inkK = 1;
      }
    },
    reveal(id, k) {
      const s = strokes[id];
      if (!s) return;
      s.grow.visible = k > 0.001;
      s.grow.scale.x = Math.max(0.001, smooth(k));
      s.glow.material.opacity = Math.sin(Math.PI * k) * 0.9;
    },
    page(n) {
      gemsLit = n;
    },
    win() {
      won = true;
      flock.forEach((f, i) => {
        if (f.circle) return;
        f.b.group.visible = true;
        f.b.group.position.copy(f.home);
        f.delay = 1.0 + i * 0.1;
        f.v.set((r() - 0.3) * 1.6, 1.6 + r() * 1.2, 1.2 + r() * 1.4);
      });
    },
    reset: resetLook,
    update(dt: number, t: number, s: ViewState) {
      const fin = s.winT;
      for (const d of spinners) d.rotation.z += dt * 1.1;
      stepEmblem(sw1.em, dt, t);
      stepEmblem(sw2.em, dt, t);
      gems.forEach((m, i) => m.color.set(i < gemsLit ? '#c9b6ff' : '#5a4a72'));
      inkK += ((inkOn ? 1 : 0) - inkK) * (1 - Math.exp(-3 * dt));
      inkGlow.material.opacity = inkK * (0.45 + 0.15 * Math.sin(t * 2.5));

      // the page-turn book riffles its leaves
      leaves.forEach((p, i) => (p.rotation.z = (p.scale.x > 0 ? 1 : -1) * (0.08 + 0.3 * Math.max(0, Math.sin(t * 1.7 + i * 1.9)) ** 3)));

      // the paper plane leans into its turn
      const hd = blocks.PL.rotation.y;
      if (dt > 0) roll += (THREE.MathUtils.clamp((wrapA(hd - prevHd) / dt) * 0.35, -0.3, 0.3) - roll) * (1 - Math.exp(-4 * dt));
      prevHd = hd;
      planeInner.rotation.x = roll;

      // the owl librarian watches you, and blinks
      const want = Math.atan2(s.pos.x - OWL.x, s.pos.z - OWL.z);
      headY += THREE.MathUtils.clamp(wrapA(want - headY), -1.2, 1.2) * (1 - Math.exp(-3 * dt));
      ow.head.rotation.y = THREE.MathUtils.clamp(wrapA(headY), -1.3, 1.3);
      blinkT -= dt;
      if (blinkT < 0) blinkT = 3 + Math.random() * 3;
      const target = won && fin > 0.6 ? 0.12 : blinkT < 0.16 ? 1 : 0.75;
      lidK += (target - lidK) * (1 - Math.exp(-14 * dt));
      for (const l of ow.lids) l.scale.y = lidK;

      // whichever cloud sea is under your feet
      cloudsLo.mesh.visible = s.flip > 0;
      cloudsHi.mesh.visible = s.flip <= 0;
      if (cloudsLo.mesh.visible) cloudsLo.update(dt);
      else cloudsHi.update(dt);

      for (const il of isles) il.o.position.y = il.y + 0.15 * Math.sin(t * 0.7 + il.ph);
      for (const c of candles) c.o.position.y = c.y + 0.1 * Math.sin(t * 0.9 + c.ph);
      for (const l of letters) {
        l.p.y += l.v * dt;
        if (l.p.y > MIR + 1) l.p.y = -1;
        l.s.position.set(l.p.x + 0.3 * Math.sin(t * 0.5 + l.ph), l.p.y, l.p.z + 0.3 * Math.cos(t * 0.4 + l.ph));
      }

      // the book flock
      flock.forEach((f, i) => {
        const g = f.b.group;
        const flap = Math.sin(t * (f.circle ? 6 : 12) + i * 1.7);
        f.b.l.rotation.x = -(0.5 + 0.55 * flap);
        f.b.r.rotation.x = 0.5 + 0.55 * flap;
        if (f.circle) {
          const a = f.ph + t * 0.22;
          g.position.set(14 + 10 * Math.cos(a), 9 + 1.2 * Math.sin(t * 0.6 + i), -24 + 6 * Math.sin(a));
          g.rotation.y = Math.atan2(-6 * Math.cos(a), -10 * Math.sin(a));
          return;
        }
        if (!won || fin < f.delay) return;
        g.position.addScaledVector(f.v, dt);
        f.v.y += dt * 0.4;
        g.rotation.y = Math.atan2(-f.v.z, f.v.x);
      });

      // the sky door opens in the finale
      if (won && fin >= 0) {
        const open = smooth(clamp01((fin - 0.4) / 1.4));
        doorL.rotation.y = open * 1.5;
        doorR.rotation.y = -open * 1.5;
        doorGlow.material.opacity = open * 0.95;
        skyMat.color.set('#5a4a72').lerp(new THREE.Color('#fff1c4'), open);
        lanternG.set(clamp01((fin - 0.2) / 0.5));
      }
    },
  };
  resetLook();
  return view;
}
