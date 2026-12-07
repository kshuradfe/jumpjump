import * as THREE from 'three';
import type { LevelDef, LevelView, ViewState } from '../types';
import {
  box, chain, clockFace, cloudSea, frustum, gear, halo, island, lam, lantern, mesh, paperBird, portalRing, rib, starPickup, wheel,
  type Bird, type Clock, type Lantern,
} from '../build';

/**
 * Level 1 「钟楼苏醒」: a sleeping clock tower on a twilight sea of clouds.
 * Beat 1 teaches turning and climbing on scattered brass gears; beat 2 winds a key that turns the tower
 * (and, at one quarter turn, completes a broken arch that only exists while it is whole); beat 3 sends
 * you through a pair of clock-face portals that keep your speed, up to the great bell.
 */

const V3 = THREE.Vector3;
const C = {
  moss: '#97d27f', moss2: '#74b866', stone: '#f1e4d0', stone2: '#e2cfb4', stone3: '#cbb193', rock: '#a3846f', rock2: '#8a6d5c',
  terra: '#e07a5f', brass: '#e2ac45', brass2: '#b8852f', ink: '#3a3046', wood: '#c58f5e', wood2: '#9c6b43', teal: '#3fd6c6', coral: '#ff7a6b',
};
const TOWER = { x: 9, z: -6.8 };

export function clocktower(): LevelDef {
  return {
    id: 'clocktower',
    num: 1,
    name: '钟楼苏醒',
    subtitle: '唤醒沉睡的钟楼',
    story: '黄昏的云海上，一座钟楼睡着了。爬上去，敲响大钟。',
    sky: 'linear-gradient(180deg, #4b4f8f 0%, #8f7bb5 30%, #e3a3ad 60%, #ffd3a5 84%, #fff0d1 100%)',
    skyWin: 'linear-gradient(180deg, #6f86e0 0%, #b9a3ee 28%, #ffc2b5 58%, #ffe39c 84%, #fff9e0 100%)',
    light: { sky: '#ffe8d6', ground: '#7a6aa0', sun: '#ffd8ae', sunI: 2.15, hemiI: 1.45 },
    start: { block: 'S', dir: 0 },
    blocks: [
      // beat 1 · scattered gears
      { id: 'S', shape: 'box', x: 0, z: 0, w: 2, d: 2, top: 1, bot: -0.5 },
      { id: 'G1', shape: 'cyl', x: 3.6, z: 0, w: 2, d: 2, top: 1.5, bot: 1.2 },
      { id: 'G2', shape: 'cyl', x: 3.6, z: -3.4, w: 2, d: 2, top: 2.5, bot: 2.2 },
      { id: 'G3', shape: 'cyl', x: 0.4, z: -3.4, w: 1.1, d: 1.1, top: 2, bot: 1.7 },
      { id: 'P', shape: 'box', x: 3.6, z: -6.8, w: 2, d: 2, top: 2.5, bot: 1.6, frame: { at: [9, 4.2, -6.8], zoom: 0.78 } },
      // beat 2 · wind-up key and the turning tower
      { id: 'K', shape: 'box', x: 3.6, z: -9.6, w: 2, d: 2, top: 2.5, bot: 1.6, control: 'tower', frame: { at: [8.2, 3.6, -8.6], zoom: 0.7 } },
      { id: 'F', shape: 'box', x: 6.2, z: -9.6, w: 1.2, d: 1.2, top: 3, bot: 2.65, solidWhen: { rotor: 'tower', k: 1 } },
      { id: 'T', shape: 'box', x: 0, z: 0, w: 1.8, d: 1.8, top: 4.6, bot: -1, rotor: 'tower', frame: { at: [13.4, 2.6, -6.8], zoom: 0.84 } },
      { id: 'L', shape: 'box', x: 2.8, z: 0, w: 1.2, d: 1.4, top: 3.6, bot: 3.3, rotor: 'tower' },
      { id: 'R2', shape: 'box', x: 9, z: -12.6, w: 1.2, d: 1.2, top: 3, bot: 2.1 },
      // beat 3 · the portals and the bell
      { id: 'D', shape: 'box', x: 13.4, z: -6.8, w: 2, d: 2, top: 2, bot: 1.7, frame: { at: [16.8, 7.4, -6.8], zoom: 0.64 } },
      { id: 'bell', shape: 'box', x: 18, z: -6.8, w: 2, d: 2, top: 7.4, bot: -1, goal: true },
    ],
    rotors: [{ id: 'tower', x: TOWER.x, z: TOWER.z }],
    portals: [
      { id: 'A', x: 14.55, y: 3.6, z: -6.8, n: [-1, 0], r: 0.8, to: 'B' },
      { id: 'B', x: 16, y: 8.2, z: -6.8, n: [1, 0], r: 0.8, to: 'A' },
    ],
    stars: [
      { x: 0.4, y: 2.55, z: -3.4 },
      { x: 9, y: 3.55, z: -12.6 },
      { x: 17.15, y: 8.95, z: -6.8 },
    ],
    hints: [
      { on: 'start', text: '点左下角方向键选方向，按住空白处蓄力，松开起跳' },
      { on: 'G1', text: '换个方向 ↖，跳上更高的齿轮' },
      { on: 'G2', text: '↙ 那边的小齿轮上有一颗星砂' },
      { on: 'P', text: '钟楼太高了，跳不上去……去 ↖ 的发条钥匙台看看' },
      { on: 'K', text: '站在钥匙台上，点「转动」拧动发条' },
      { on: 'rotate', text: '钟楼转动了！阳台跟着换了方向' },
      { on: 'illusion', text: '咦？断开的拱桥接上了！' },
      { on: 'L', text: '再往上一跳，就到塔顶了' },
      { on: 'T', text: '↗ 下方挂着一座吊台' },
      { on: 'D', text: '穿过钟面门速度不变：蓄力越足，飞得越远越高' },
    ],
    intro: { from: [17.5, 8.6, -6.8], zoom: 0.8 },
    outro: { at: [9.6, 3.8, -6.4], fit: 8.2 },
    lives: 3,
    build,
  };
}

// ---------- scene ----------
function build(): LevelView {
  const blocks: Record<string, THREE.Object3D> = {};
  const world: THREE.Object3D[] = [];
  const towerDecor: THREE.Object3D[] = [];
  const spinners: { o: THREE.Object3D; axis: 'y' | 'z'; speed: number }[] = [];
  const windows: THREE.MeshBasicMaterial[] = [];
  const lanterns: Record<string, Lantern> = {};
  const clocks: Clock[] = [];
  const birds: { b: Bird; home: THREE.Vector3; ry: number; v: THREE.Vector3; delay: number }[] = [];
  const isles: { o: THREE.Object3D; y: number; ph: number }[] = [];

  // ---- S: the mossy islet where you wake up
  {
    const g = island(2, 2, { cap: C.moss, capH: 0.22, trim: C.moss2, body: C.stone2, rock: C.rock, depth: 1.5, seed: 3 });
    for (const [x, z, c] of [[0.62, -0.7, '#ffffff'], [0.75, -0.45, '#ffb3c7'], [-0.3, 0.78, '#fff0a3'], [0.5, 0.72, '#ffffff']] as const) {
      mesh(g, new THREE.IcosahedronGeometry(0.06, 0), lam(c), x, 0.05, z);
    }
    for (const [x, z] of [[-0.78, -0.55], [0.8, 0.2], [-0.2, -0.82]]) {
      const tuft = new THREE.ConeGeometry(0.08, 0.2, 4);
      mesh(g, tuft, lam(C.moss2), x, 0.1, z);
    }
    const l = lantern();
    l.group.position.set(-0.72, 0, 0.72);
    g.add(l.group);
    lanterns.S = l;
    blocks.S = g;
  }

  // ---- brass gears on slender stone pillars
  const gearBlock = (r: number, teeth: number, pillar: number, seed: number) => {
    const g = new THREE.Group();
    const spin = gear(r, 0.3, teeth, C.brass, C.brass2);
    g.add(spin);
    spinners.push({ o: spin, axis: 'y', speed: 0.22 * (seed % 2 ? 1 : -1) });
    const col = new THREE.CylinderGeometry(r * 0.32, r * 0.38, pillar, 8);
    mesh(g, col, lam(C.stone2), 0, -0.3 - pillar / 2, 0);
    const tip = new THREE.ConeGeometry(r * 0.38, 0.9, 8);
    tip.rotateX(Math.PI);
    mesh(g, tip, lam(C.rock), 0, -0.3 - pillar - 0.45, 0);
    box(g, r * 0.9, 0.12, r * 0.9, C.stone3, 0, -0.36, 0).rotation.y = Math.PI / 4;
    return g;
  };
  blocks.G1 = gearBlock(1, 14, 1.2, 1);
  blocks.G2 = gearBlock(1, 14, 1.9, 2);
  blocks.G3 = gearBlock(0.55, 9, 1.4, 3);

  // ---- P: the tower plaza (checkpoint lantern)
  const plaza = (seed: number) => {
    const g = island(2, 2, { cap: C.stone, capH: 0.18, trim: C.terra, body: C.stone2, rock: C.rock, depth: 1.7, seed });
    for (let i = -1; i <= 1; i++) {
      box(g, 1.96, 0.006, 0.02, C.stone3, 0, 0.003, i * 0.5);
      box(g, 0.02, 0.006, 1.96, C.stone3, i * 0.5, 0.003, 0);
    }
    return g;
  };
  {
    const g = plaza(5);
    const l = lantern();
    l.group.position.set(-0.72, 0, 0.72);
    g.add(l.group);
    lanterns.P = l;
    blocks.P = g;
  }

  // ---- K: the wind-up key
  const key = new THREE.Group();
  {
    const g = plaza(11);
    const sock = new THREE.Group();
    sock.position.set(-0.55, 0, -0.55);
    g.add(sock);
    box(sock, 0.46, 0.22, 0.46, C.brass2, 0, 0.11, 0);
    box(sock, 0.36, 0.06, 0.36, C.brass, 0, 0.25, 0);
    sock.add(key);
    key.position.y = 0.26;
    const shaft = new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8);
    mesh(key, shaft, lam(C.brass), 0, 0.31, 0);
    // a three-lobed bow, like a toy's wind-up key
    for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      const lobe = new THREE.TorusGeometry(0.17, 0.045, 6, 16);
      const m = mesh(key, lobe, lam(C.brass), Math.sin(a) * 0.19, 0.78 + Math.cos(a) * 0.19, 0);
      m.rotation.z = -a;
    }
    mesh(key, new THREE.SphereGeometry(0.08, 10, 8), lam(C.brass2), 0, 0.78, 0);
    blocks.K = g;
  }

  // ---- F: the phantom half-arch (only solid when the tower completes it)
  const fMats = [new THREE.MeshLambertMaterial({ color: C.stone, flatShading: true, transparent: true }), new THREE.MeshLambertMaterial({ color: C.rock, flatShading: true, transparent: true })];
  const ghost = new THREE.Color('#c9d2ff');
  const solidCol = [new THREE.Color(C.stone), new THREE.Color(C.rock)];
  let fSolid = false;
  let fK = 0; // 0 ghost .. 1 solid
  {
    const g = new THREE.Group();
    mesh(g, new THREE.BoxGeometry(1.2, 0.32, 1.2), fMats[0], 0, -0.16, 0);
    mesh(g, frustum(1.1, 1.1, 0.55, 0.3), fMats[1], 0, -0.32, 0);
    g.add(rib([new V3(0.6, -0.17, 0), new V3(1.0, 0.6, 0), new V3(1.35, 0.95, 0)], 0.16, fMats[0]));
    blocks.F = g;
  }
  const seam = halo('#ffd34d', 1.2, 0);
  const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.26), new THREE.MeshBasicMaterial({ color: '#ffe08a' }));
  keystone.visible = false;

  // ---- the tower (rotor): stone body, four sleeping clocks, windows, ivy, roof with finials
  {
    const g = new THREE.Group(); // origin at the roof top
    box(g, 1.86, 0.15, 1.86, C.stone, 0, -0.075, 0);
    box(g, 2.04, 0.22, 2.04, C.terra, 0, -0.26, 0);
    box(g, 1.8, 4.3, 1.8, C.stone, 0, -0.37 - 2.15, 0);
    for (const y of [-1.85, -3.3]) box(g, 1.88, 0.1, 1.88, C.stone2, 0, y, 0);
    box(g, 2.12, 0.42, 2.12, C.stone3, 0, -4.67 - 0.21, 0);
    mesh(g, frustum(2.0, 2.0, 2.2, 0.12, 3), lam(C.rock), 0, -5.09, 0);
    for (const [x, z] of [[0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) {
      const fin = new THREE.ConeGeometry(0.1, 0.32, 4);
      mesh(g, fin, lam(C.terra), x, 0.16, z);
    }
    // four clock faces, stopped at twelve
    for (let i = 0; i < 4; i++) {
      const c = clockFace(0.5);
      const a = (i * Math.PI) / 2;
      c.group.position.set(Math.sin(a) * 0.905, -1.05, Math.cos(a) * 0.905);
      c.group.rotation.y = a;
      g.add(c.group);
      clocks.push(c);
    }
    // windows (light up in the finale)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      for (const [y, off] of [[-2.55, 0.32], [-2.55, -0.32], [-3.85, 0]] as const) {
        if (i === 3 && y === -3.85) continue; // the door side
        const wm = new THREE.MeshBasicMaterial({ color: '#5a4a72' });
        windows.push(wm);
        const w = new THREE.Group();
        w.position.set(Math.sin(a) * 0.905 + Math.cos(a) * off, y, Math.cos(a) * 0.905 - Math.sin(a) * off);
        w.rotation.y = a;
        mesh(w, new THREE.BoxGeometry(0.26, 0.36, 0.04), wm, 0, 0, 0.0, false);
        const arch = new THREE.CircleGeometry(0.13, 10, 0, Math.PI);
        mesh(w, arch, wm, 0, 0.18, 0.021, false);
        g.add(w);
      }
    }
    // an arched door on one side
    {
      const a = (3 * Math.PI) / 2;
      const d = new THREE.Group();
      d.position.set(Math.sin(a) * 0.905, -4.1, 0);
      d.rotation.y = a;
      mesh(d, new THREE.BoxGeometry(0.5, 0.7, 0.05), lam(C.wood2), 0, 0, 0, false);
      mesh(d, new THREE.CircleGeometry(0.25, 12, 0, Math.PI), lam(C.wood2), 0, 0.35, 0.026, false);
      g.add(d);
    }
    // ivy climbing one face, so its turning is easy to follow
    let s = 9;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const y = -4.4 + r() * 2.9;
      const x = -0.75 + r() * 1.1 + (y + 4.4) * 0.12;
      box(g, 0.16 + r() * 0.12, 0.14 + r() * 0.1, 0.05, r() < 0.5 ? C.moss : C.moss2, x, y, 0.92);
    }
    blocks.T = g;

    // the great base gear that turns with the tower
    const bg = gear(1.6, 0.26, 20, C.brass2, C.brass);
    bg.position.set(0, -0.3, 0);
    towerDecor.push(bg);
  }

  // ---- the balcony that the tower carries round
  {
    const g = new THREE.Group();
    box(g, 1.2, 0.28, 1.4, C.stone, 0, -0.14, 0);
    box(g, 1.1, 0.1, 1.3, C.terra, 0, -0.33, 0);
    // beam back to the tower face (tower face is 1.9 behind the balcony centre)
    box(g, 1.35, 0.2, 0.34, C.stone3, -1.25, -0.48, 0);
    const strut = box(g, 1.25, 0.14, 0.24, C.stone3, -1.35, -0.95, 0);
    strut.rotation.z = 0.62;
    for (const z of [-0.55, 0.55]) mesh(g, new THREE.IcosahedronGeometry(0.07, 0), lam('#ffb3c7'), 0.45, 0.06, z);
    blocks.L = g;
  }
  // the tower's half of the broken arch; at one quarter turn it meets the phantom half
  {
    const half = rib([new V3(2.8, 3.32, -0.7), new V3(2.8, 3.74, -1.1), new V3(2.8, 3.95, -1.45)], 0.16, lam(C.stone));
    towerDecor.push(half);
    keystone.position.set(2.8, 3.98, -1.47);
    seam.position.set(2.8, 3.98, -1.47);
    towerDecor.push(keystone, seam);
  }

  // ---- ★2 pedestal
  {
    const g = island(1.2, 1.2, { cap: C.stone, capH: 0.16, trim: C.terra, body: C.stone2, rock: C.rock, depth: 1.1, seed: 21 });
    const ped = new THREE.CylinderGeometry(0.34, 0.4, 0.12, 12);
    mesh(g, ped, lam(C.stone2), 0, 0.02, 0).scale.y = 0.5;
    blocks.R2 = g;
  }

  // ---- D: the hanging platform, its gantry, and portal A
  {
    const g = new THREE.Group();
    box(g, 2, 0.12, 2, C.wood, 0, -0.06, 0);
    for (let i = -3; i <= 3; i++) box(g, 0.02, 0.006, 1.96, C.wood2, i * 0.28, 0.003, 0);
    box(g, 2.06, 0.16, 2.06, C.brass2, 0, -0.2, 0);
    for (const [x, z] of [[0.92, 0.92], [-0.92, 0.92], [0.92, -0.92], [-0.92, -0.92]]) box(g, 0.14, 0.1, 0.14, C.brass, x, 0.03, z);
    for (const [x, z] of [[-0.85, -0.85], [-0.85, 0.85], [0.85, -0.85], [0.85, 0.85]]) g.add(chain(new V3(x, 0.05, z), new V3(x, 4.42, 0)));
    blocks.D = g;
    const gant = new THREE.Group();
    box(gant, 0.6, 7.6, 0.6, C.stone2, 13.4, 3.0, -9.6);
    box(gant, 0.74, 0.3, 0.74, C.terra, 13.4, 6.85, -9.6);
    const groot = frustum(0.6, 0.6, 1.3, 0.2);
    mesh(gant, groot, lam(C.rock), 13.4, -0.8, -9.6);
    box(gant, 0.3, 0.3, 3.1, C.stone3, 13.4, 6.55, -8.2);
    box(gant, 2.1, 0.22, 0.26, C.brass2, 13.4, 6.45, -6.8);
    world.push(gant);
    // portal A stands on the far edge
    const A = portalRing(0.8, C.teal, C.brass);
    A.group.position.set(14.55, 3.6, -6.8);
    A.group.rotation.y = -Math.PI / 2;
    world.push(A.group);
    spinners.push({ o: A.disc, axis: 'z', speed: 1.1 });
    for (const z of [-0.78, 0.78]) {
      const leg = box(new THREE.Group(), 0.08, 1.1, 0.08, C.brass2);
      leg.position.set(14.5, 2.5, -6.8 + z);
      leg.rotation.x = z > 0 ? -0.12 : 0.12;
      world.push(leg);
    }
  }

  // ---- the bell tower (goal), portal B hanging from its arm
  const bellPivot = new THREE.Group();
  {
    const g = new THREE.Group(); // origin at the deck top (7.4)
    box(g, 2, 0.16, 2, C.stone, 0, -0.08, 0);
    box(g, 2.16, 0.22, 2.16, C.terra, 0, -0.27, 0);
    box(g, 1.8, 7.4, 1.8, C.stone, 0, -0.38 - 3.7, 0);
    for (const y of [-2.2, -4.4, -6.4]) box(g, 1.88, 0.1, 1.88, C.stone2, 0, y, 0);
    box(g, 2.1, 0.4, 2.1, C.stone3, 0, -7.98, 0);
    mesh(g, frustum(1.9, 1.9, 2.0, 0.12, 3), lam(C.rock), 0, -8.18, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      for (const y of [-1.4, -3.4, -5.4]) {
        const wm = new THREE.MeshBasicMaterial({ color: '#5a4a72' });
        windows.push(wm);
        const w = new THREE.Group();
        w.position.set(Math.sin(a) * 0.905, y, Math.cos(a) * 0.905);
        w.rotation.y = a;
        mesh(w, new THREE.BoxGeometry(0.26, 0.4, 0.04), wm, 0, 0, 0, false);
        mesh(w, new THREE.CircleGeometry(0.13, 10, 0, Math.PI), wm, 0, 0.2, 0.021, false);
        g.add(w);
      }
    }
    // the frame: two posts, a beam and a little roof, on the far side of the deck
    for (const z of [-0.85, 0.85]) box(g, 0.16, 2.7, 0.16, C.wood2, 0.85, 1.35, z);
    box(g, 0.26, 0.2, 2.0, C.wood2, 0.85, 2.72, 0);
    const roof = new THREE.ConeGeometry(0.9, 0.55, 4);
    roof.rotateY(Math.PI / 4);
    roof.scale(0.55, 1, 1.25);
    mesh(g, roof, lam(C.terra), 0.85, 3.1, 0);
    // the bell
    bellPivot.position.set(0.85, 2.62, 0);
    g.add(bellPivot);
    const prof = [[0.04, 0], [0.16, -0.04], [0.26, -0.14], [0.3, -0.34], [0.33, -0.56], [0.42, -0.74], [0.5, -0.82], [0.46, -0.86], [0.36, -0.8]].map(([x, y]) => new THREE.Vector2(x, y));
    const bellGeo = new THREE.LatheGeometry(prof, 18);
    const bellMat = new THREE.MeshLambertMaterial({ color: '#d39a45', side: THREE.DoubleSide, flatShading: true });
    mesh(bellPivot, bellGeo, bellMat);
    mesh(bellPivot, new THREE.SphereGeometry(0.09, 8, 6), lam(C.brass2), 0, -0.78, 0);
    // the arm that holds portal B out over the void
    box(g, 2.95, 0.18, 0.22, C.wood2, -0.62, 2.9, 0);
    const brace = box(g, 1.3, 0.12, 0.16, C.wood2, -0.1, 2.35, 0);
    brace.rotation.z = 0.75;
    for (const z of [-0.42, 0.42]) g.add(chain(new V3(-2.0, 2.82, z * 0.6), new V3(-2.0, 1.62, z)));
    const l = lantern();
    l.group.position.set(-0.72, 0, 0.75);
    g.add(l.group);
    lanterns.bell = l;
    blocks.bell = g;
    const B = portalRing(0.8, C.coral, C.brass);
    B.group.position.set(16, 8.2, -6.8);
    B.group.rotation.y = Math.PI / 2;
    world.push(B.group);
    spinners.push({ o: B.disc, axis: 'z', speed: -1.1 });
  }

  // ---- a little gear that meshes with the tower's base gear
  const smallGear = gear(0.72, 0.24, 9, C.brass, C.brass2);
  smallGear.position.set(TOWER.x - 1.55, -0.32, TOWER.z + 1.55);
  world.push(smallGear);

  // ---- sleeping paper birds on the gantry beam and the bell arm
  for (const [x, y, z, ry] of [[13.4, 6.7, -7.6, 0.4], [13.4, 6.7, -8.5, -0.3], [12.7, 6.57, -6.8, 2.2], [16.6, 10.4, -6.8, 0.3], [17.3, 10.4, -6.8, 2.9], [18.85, 10.22, -7.5, 1.4]] as const) {
    const b = paperBird();
    b.group.position.set(x, y, z);
    b.group.rotation.y = ry;
    world.push(b.group);
    birds.push({ b, home: new V3(x, y, z), ry, v: new V3(), delay: 0 });
  }

  // ---- big gears half sunk in the clouds, distant islets, fireflies, the cloud sea
  for (const [x, y, z, r, ry, c] of [[-5, -0.4, -10, 2.2, 0.6, C.brass2], [5.5, -0.6, 4.5, 1.9, -0.5, C.brass], [24, -0.6, -13, 2.4, 0.2, C.brass2], [23, 0.8, -4, 2.6, 1.2, C.brass], [-2, -0.4, 5, 1.4, 0.9, C.brass2]] as const) {
    const w = wheel(r, 0.32, Math.round(r * 7), c);
    w.position.set(x, y, z);
    w.rotation.y = ry;
    const holder = new THREE.Group();
    holder.add(w);
    world.push(holder);
    spinners.push({ o: w, axis: 'z', speed: 0.12 * (r % 1 > 0.5 ? 1 : -1) });
  }
  for (const [x, y, z, s] of [[-5, 2.2, -3, 1.2], [-3.5, 4.2, -13, 1.0], [3, 6, -17, 1.4], [21, 3.4, -13, 1.1], [25, 6.2, -2, 0.9], [11, 9.5, -15, 1.0], [-7, 6.5, -8, 0.8]] as const) {
    const g = island(s, s, { cap: C.moss, capH: 0.14, body: C.stone2, rock: C.rock, depth: s * 0.9, seed: Math.round(x * 7 + z) });
    if (s > 1) {
      const tree = new THREE.ConeGeometry(0.22, 0.6, 5);
      mesh(g, tree, lam(C.moss2), 0.2, 0.3, -0.1);
    }
    g.position.set(x, y, z);
    world.push(g);
    isles.push({ o: g, y, ph: x * 0.7 });
  }
  const clouds = cloudSea(70, -16, 32, -21, 12, -3.1, -2.1);
  world.push(clouds.mesh);
  const flyN = 40;
  const flyGeo = new THREE.IcosahedronGeometry(0.045, 0);
  const flyMat = new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flies = new THREE.InstancedMesh(flyGeo, flyMat, flyN);
  flies.frustumCulled = false;
  const flyP = Array.from({ length: flyN }, () => ({ p: new V3(-3 + Math.random() * 24, 0.5 + Math.random() * 8, -14 + Math.random() * 16), ph: Math.random() * 6.28 }));
  world.push(flies);

  // ---- stars
  const stars = [starPickup(), starPickup(), starPickup()];

  // ---- animation state
  let hourA = 0;
  let minA = 0;
  let handFrom = [0, 0];
  let handT = -1;
  let handDur = 1;
  let keyT = -1;
  let keyDur = 1;
  let fSeen = 0;
  let won = false;
  const o3 = new THREE.Object3D();

  const setHands = (h: number, m: number) => {
    for (const c of clocks) {
      c.hour.rotation.z = h;
      c.minute.rotation.z = m;
    }
  };

  const view: LevelView = {
    blocks,
    rotorDecor: { tower: towerDecor },
    world,
    stars,
    rotate(_r, _from, _to, dur) {
      handFrom = [hourA, minA];
      hourA -= Math.PI / 2;
      minA -= Math.PI * 6;
      handT = 0;
      handDur = dur;
      keyT = 0;
      keyDur = dur;
    },
    illusion(_id, solid, instant) {
      fSolid = solid;
      if (instant) fK = solid ? 1 : 0;
      keystone.visible = solid;
      if (solid) fSeen = 0;
    },
    reach(id) {
      if (id === 'P') lanterns.P.set(1);
    },
    win() {
      won = true;
      birds.forEach((b, i) => {
        b.delay = 0.9 + i * 0.12;
        const out = new V3(b.home.x - 9, 0, b.home.z + 6.8).normalize();
        b.v.set(out.x * 1.6 + (Math.random() - 0.5), 2.2 + Math.random(), out.z * 1.6 + (Math.random() - 0.5));
      });
    },
    reset() {
      won = false;
      hourA = minA = 0;
      handT = -1;
      keyT = -1;
      setHands(0, 0);
      key.rotation.y = 0;
      for (const w of windows) w.color.set('#5a4a72');
      lanterns.S.set(0);
      lanterns.P.set(0);
      lanterns.bell.set(0);
      bellPivot.rotation.z = 0;
      for (const b of birds) {
        b.b.group.position.copy(b.home);
        b.b.group.rotation.set(0, b.ry, 0);
        b.b.group.visible = true;
      }
    },
    update(dt: number, t: number, s: ViewState) {
      const fin = s.winT >= 0 ? s.winT : -1;
      const boost = fin >= 0.3 ? Math.min(1, (fin - 0.3) / 1.2) : 0;
      for (const sp of spinners) sp.o.rotation[sp.axis] += dt * sp.speed * (1 + boost * 14);
      smallGear.rotation.y = -(s.rotors.tower ?? 0) * (1.6 / 0.72) + Math.PI / 9;

      // clock hands: jump three hours per turn; whirl in the finale
      if (handT >= 0) {
        handT += dt;
        const k = Math.min(1, handT / handDur);
        const e = k * k * (3 - 2 * k);
        setHands(handFrom[0] + (hourA - handFrom[0]) * e, handFrom[1] + (minA - handFrom[1]) * e);
        if (k >= 1) handT = -1;
      } else if (won) {
        hourA -= dt * 1.2 * boost;
        minA -= dt * 14 * boost;
        setHands(hourA, minA);
      }
      if (keyT >= 0) {
        keyT += dt;
        const k = Math.min(1, keyT / keyDur);
        key.rotation.y = Math.PI * 4 * (k * k * (3 - 2 * k));
        if (k >= 1) keyT = -1;
      }

      // the phantom arch fades in when completed, and shimmers while it isn't
      fK += ((fSolid ? 1 : 0) - fK) * (1 - Math.exp(-5 * dt));
      fMats.forEach((m, i) => {
        m.opacity = fSolid ? 0.3 + 0.7 * fK : 0.26 + 0.08 * Math.sin(t * 2.4);
        m.color.copy(ghost).lerp(solidCol[i], fK);
        m.transparent = m.opacity < 0.995;
        m.depthWrite = m.opacity > 0.6;
      });
      fSeen += dt;
      seam.material.opacity = fSolid ? (fSeen < 1 ? 1.6 - fSeen : 0.45 + 0.25 * Math.sin(t * 3)) * 0.9 : 0;
      seam.scale.setScalar(fSolid && fSeen < 1 ? 1.2 + fSeen * 2.5 : 1.2);

      clouds.update(dt);
      for (const il of isles) il.o.position.y = il.y + 0.15 * Math.sin(t * 0.7 + il.ph);
      flyP.forEach((f, i) => {
        o3.position.set(f.p.x + 0.3 * Math.sin(t * 0.5 + f.ph), f.p.y + 0.25 * Math.sin(t * 0.8 + f.ph * 2), f.p.z + 0.3 * Math.cos(t * 0.4 + f.ph));
        o3.scale.setScalar(0.6 + 0.5 * Math.max(0, Math.sin(t * 2 + f.ph * 3)) + boost * 0.8);
        o3.updateMatrix();
        flies.setMatrixAt(i, o3.matrix);
      });
      flies.instanceMatrix.needsUpdate = true;

      if (won && fin >= 0) {
        bellPivot.rotation.z = 0.45 * Math.sin(fin * 4.2) * Math.exp(-fin * 0.45);
        const lit = (i: number) => Math.min(1, Math.max(0, (fin - 0.8 - i * 0.07) / 0.3));
        windows.forEach((w, i) => w.color.set('#5a4a72').lerp(new THREE.Color('#ffd27a'), lit(i)));
        lanterns.S.set(lit(4));
        lanterns.bell.set(lit(0));
        for (const b of birds) {
          if (fin < b.delay) continue;
          const g = b.b.group;
          g.position.addScaledVector(b.v, dt);
          b.v.y += dt * 0.6;
          g.rotation.y = Math.atan2(-b.v.z, b.v.x);
          const flap = Math.sin(t * 16 + b.delay * 9) * 0.9;
          b.b.wingL.rotation.x = -flap;
          b.b.wingR.rotation.x = flap;
        }
      } else {
        // sleepy birds breathe
        birds.forEach((b, i) => (b.b.group.scale.y = 1 + 0.04 * Math.sin(t * 1.6 + i)));
      }
    },
  };
  return view;
}
