import * as THREE from 'three';

export type SkillId = 'none' | 'rescue' | 'focus' | 'shield' | 'aim' | 'slow' | 'fortune' | 'dash';

export interface SkillDef {
  id: SkillId;
  name: string;
  /** Short label of the skill type shown as a tag. */
  kind: string;
  desc: string;
  /** Uses per run for limited skills. */
  uses?: number;
}

export interface CharacterDef {
  id: string;
  name: string;
  price: number;
  color: string;
  accent: string;
  intro: string;
  skill: SkillDef;
}

/** A character's 3D model; feet at y=0, facing +z. */
export interface CharModel {
  group: THREE.Group;
  eyes: THREE.Object3D[];
  /** Part that sways on a spring when the body accelerates (sprout, ribbon, antenna…). */
  wobble: THREE.Object3D;
  wobbleAmp: number;
  /** Height of the body's middle: the pivot for flips. */
  center: number;
  tick?: (t: number, charge: number) => void;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'doudou', name: '豆豆', price: 0, color: '#a58cf7', accent: '#7bd88f',
    intro: '头顶小芽的薰衣草果冻豆，最初的伙伴。',
    skill: { id: 'none', name: '无技能', kind: '普通', desc: '朴实无华，全靠手感。' },
  },
  {
    id: 'tuanzi', name: '团子', price: 200, color: '#ffc2d4', accent: '#ff6f9c',
    intro: '软软糯糯的樱花团子，摔不疼。',
    skill: { id: 'rescue', name: '软糯回弹', kind: '保命', desc: '每局 1 次：落在平台边缘外不远处时，会自动弹回平台上。', uses: 1 },
  },
  {
    id: 'aqi', name: '阿企', price: 350, color: '#2b3142', accent: '#ff9f1c',
    intro: '走路一摇一摆，落脚却特别稳。',
    skill: { id: 'focus', name: '企鹅步伐', kind: '被动', desc: '中心判定范围永久扩大到 1.5 倍，更容易跳出完美。' },
  },
  {
    id: 'yanyan', name: '焰焰', price: 500, color: '#ff6b2c', accent: '#ffd23f',
    intro: '一团停不下来的小火苗。',
    skill: { id: 'shield', name: '火焰护盾', kind: '连击', desc: '连击中第一次没跳中中心不会断连；之后再连续跳中 3 次中心，护盾恢复。' },
  },
  {
    id: 'volt', name: '伏特', price: 700, color: '#ffc83d', accent: '#5ff3ff',
    intro: '自带计算芯片的方块机器人。',
    skill: { id: 'aim', name: '落点预测', kind: '主动', desc: '每局 2 次：点技能按钮后的 3 跳内，蓄力时会显示飞行轨迹和落点。', uses: 2 },
  },
  {
    id: 'xingzai', name: '星仔', price: 900, color: '#f4f6fb', accent: '#4dabf7',
    intro: '刚从月球度假回来的小宇航员。',
    skill: { id: 'slow', name: '低重力', kind: '主动', desc: '每局 2 次：点技能按钮后的 3 跳内，蓄力速度减慢 40%，力道更好控制。', uses: 2 },
  },
  {
    id: 'fufu', name: '福福', price: 1200, color: '#fffaf2', accent: '#e03131',
    intro: '一直在招手的招财猫。',
    skill: { id: 'fortune', name: '招财进宝', kind: '收益', desc: '特殊站点出现概率翻倍，站点奖励分翻倍，幸运星持续 6 跳。' },
  },
  {
    id: 'ying', name: '影', price: 1600, color: '#232a4a', accent: '#e03131',
    intro: '来无影去无踪的小忍者。',
    skill: { id: 'dash', name: '凌空急停', kind: '空中', desc: '每局 3 次：跳在空中时再点一下屏幕，立刻停止前冲、垂直落下。跳过头时救命用。', uses: 3 },
  },
];

export const getCharacter = (id: string) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];

// ---------- model helpers ----------
type Vec = [number, number, number];
const std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.04, ...o });
const lam = (color: string) => new THREE.MeshLambertMaterial({ color });
const basic = (color: string, o: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, ...o });

function add<T extends THREE.BufferGeometry>(parent: THREE.Object3D, geo: T, m: THREE.Material, pos: Vec = [0, 0, 0], cast = true) {
  const me = new THREE.Mesh(geo, m);
  me.position.set(...pos);
  me.castShadow = cast;
  parent.add(me);
  return me;
}
function eye(parent: THREE.Object3D, pos: Vec, color = '#141628', size = 1) {
  const e = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.055 * size, 14, 10), basic(color));
  ball.scale.set(1, 1.3, 0.6);
  const gl = new THREE.Mesh(new THREE.SphereGeometry(0.018 * size, 8, 6), basic('#ffffff'));
  gl.position.set(0.018 * size, 0.03 * size, 0.03 * size);
  e.add(ball, gl);
  e.position.set(...pos);
  parent.add(e);
  return e;
}
function cheek(parent: THREE.Object3D, pos: Vec, color = '#ff9bb8') {
  const ck = add(parent, new THREE.SphereGeometry(0.045, 12, 8), basic(color, { transparent: true, opacity: 0.75 }), pos, false);
  ck.scale.set(1.3, 0.7, 0.3);
}

// ---------- the eight characters ----------
/** A chubby lavender jelly bean: cream belly, peach cheeks, a little smile and a green sprout. */
function doudou(): CharModel {
  const g = new THREE.Group();
  // body: radius 0.32, straight part 0.34 → 0.98 tall, centre 0.49
  add(g, new THREE.CapsuleGeometry(0.32, 0.34, 12, 32), std('#a58cf7', { roughness: 0.28 }), [0, 0.49, 0]);
  const belly = add(g, new THREE.SphereGeometry(0.2, 22, 16), std('#fff1e0', { roughness: 0.55 }), [0, 0.37, 0.225], false);
  belly.scale.set(1.05, 1.1, 0.5);
  for (const sx of [-1, 1]) {
    const foot = add(g, new THREE.SphereGeometry(0.08, 14, 10), std('#8b6ff0', { roughness: 0.4 }), [sx * 0.13, 0.04, 0.14]);
    foot.scale.set(1, 0.55, 1.3);
  }
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.1, 0.69, 0.3], '#2a2140'));
  cheek(g, [-0.2, 0.58, 0.245], '#ff9eb8');
  cheek(g, [0.2, 0.58, 0.245], '#ff9eb8');
  const mouth = add(g, new THREE.TorusGeometry(0.03, 0.009, 6, 14, Math.PI), basic('#6b3a5a'), [0, 0.6, 0.318], false);
  mouth.rotation.z = Math.PI;
  // jelly highlight on the upper-left of the head
  const shine = add(g, new THREE.SphereGeometry(0.06, 12, 8), basic('#ffffff', { transparent: true, opacity: 0.55 }), [-0.14, 0.82, 0.24], false);
  shine.scale.set(0.7, 1, 0.35);
  shine.rotation.z = 0.5;

  const sprout = new THREE.Group();
  sprout.position.y = 0.97;
  g.add(sprout);
  add(sprout, new THREE.CylinderGeometry(0.018, 0.024, 0.18, 6), lam('#4fb86a'), [0, 0.09, 0]);
  const leaf = lam('#7bd88f');
  for (const sx of [-1, 1]) {
    const lf = add(sprout, new THREE.SphereGeometry(0.1, 12, 8), leaf, [sx * 0.085, 0.19, 0]);
    lf.scale.set(1, 0.32, 0.55);
    lf.rotation.z = sx * 0.5;
  }
  return { group: g, eyes, wobble: sprout, wobbleAmp: 1, center: 0.49 };
}

function tuanzi(): CharModel {
  const g = new THREE.Group();
  const body = add(g, new THREE.SphereGeometry(0.42, 36, 26), std('#ffd6e0', { roughness: 0.6 }), [0, 0.33, 0]);
  body.scale.set(1, 0.78, 1);
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.12, 0.38, 0.39]));
  cheek(g, [-0.25, 0.3, 0.32]);
  cheek(g, [0.25, 0.3, 0.32]);
  const mouth = add(g, new THREE.TorusGeometry(0.035, 0.011, 6, 14, Math.PI), basic('#7a3348'), [0, 0.325, 0.405], false);
  mouth.rotation.z = Math.PI;
  const blossom = new THREE.Group();
  blossom.position.set(0, 0.64, 0);
  g.add(blossom);
  const pm = lam('#ff8fb1');
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const pt = add(blossom, new THREE.SphereGeometry(0.07, 10, 8), pm, [Math.cos(a) * 0.07, 0.03, Math.sin(a) * 0.07]);
    pt.scale.set(1, 0.3, 0.6);
    pt.rotation.y = -a;
  }
  add(blossom, new THREE.SphereGeometry(0.032, 10, 8), lam('#ffd43b'), [0, 0.05, 0]);
  return { group: g, eyes, wobble: blossom, wobbleAmp: 1.3, center: 0.33 };
}

function aqi(): CharModel {
  const g = new THREE.Group();
  const dark = std('#2b3142', { roughness: 0.45 });
  add(g, new THREE.CapsuleGeometry(0.31, 0.42, 10, 28), dark, [0, 0.52, 0]);
  const belly = add(g, new THREE.SphereGeometry(0.25, 22, 16), std('#ffffff', { roughness: 0.5 }), [0, 0.44, 0.17], false);
  belly.scale.set(1, 1.3, 0.62);
  const beak = add(g, new THREE.ConeGeometry(0.055, 0.14, 12), lam('#ff9f1c'), [0, 0.66, 0.33]);
  beak.rotation.x = Math.PI / 2;
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.11, 0.77, 0.27], '#141628', 0.9));
  for (const sx of [-1, 1]) {
    const ft = add(g, new THREE.SphereGeometry(0.08, 12, 8), lam('#ff9f1c'), [sx * 0.12, 0.03, 0.14]);
    ft.scale.set(1, 0.35, 1.4);
    const fl = add(g, new THREE.SphereGeometry(0.16, 14, 10), dark, [sx * 0.31, 0.5, 0]);
    fl.scale.set(0.28, 1, 0.6);
    fl.rotation.z = sx * 0.3;
  }
  cheek(g, [-0.2, 0.62, 0.23], '#ff9bb8');
  cheek(g, [0.2, 0.62, 0.23], '#ff9bb8');
  const tuft = new THREE.Group();
  tuft.position.y = 1.0;
  g.add(tuft);
  for (const [x, rz] of [[-0.04, 0.35], [0, 0], [0.04, -0.35]] as const) {
    const c = add(tuft, new THREE.ConeGeometry(0.025, 0.16, 6), dark, [x, 0.08, 0]);
    c.rotation.z = rz;
  }
  return { group: g, eyes, wobble: tuft, wobbleAmp: 1.4, center: 0.52 };
}

function yanyan(): CharModel {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = i / 24;
    const r = 0.37 * Math.sin(Math.PI * Math.pow(a, 0.62)) * (1 - 0.12 * a);
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), a * 1.02));
  }
  const bodyMat = std('#ff6b2c', { emissive: '#ff3d00', emissiveIntensity: 0.35, roughness: 0.4 });
  add(g, new THREE.LatheGeometry(pts, 40), bodyMat);
  const face = add(g, new THREE.SphereGeometry(0.2, 22, 16), std('#ffd23f', { emissive: '#ffb000', emissiveIntensity: 0.4 }), [0, 0.37, 0.27], false);
  face.scale.set(1.05, 1.15, 0.5);
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.075, 0.41, 0.36]));
  const wisp = new THREE.Group();
  wisp.position.y = 0.9;
  g.add(wisp);
  const tip = add(wisp, new THREE.ConeGeometry(0.08, 0.3, 16), std('#ffa94d', { emissive: '#ff8c00', emissiveIntensity: 0.6 }), [0, 0.13, 0]);
  return {
    group: g, eyes, wobble: wisp, wobbleAmp: 1.8, center: 0.45,
    tick: (t, charge) => {
      bodyMat.emissiveIntensity = 0.3 + 0.1 * Math.sin(t * 13) + 0.05 * Math.sin(t * 29) + charge * 0.5;
      tip.scale.y = 1 + 0.18 * Math.sin(t * 11) + charge * 0.6;
    },
  };
}

function volt(): CharModel {
  const g = new THREE.Group();
  const yel = std('#ffc83d', { roughness: 0.45 });
  const darkM = std('#3b3f4f', { roughness: 0.6 });
  for (const sx of [-1, 1]) add(g, new THREE.BoxGeometry(0.16, 0.1, 0.24), darkM, [sx * 0.13, 0.05, 0]);
  add(g, new THREE.BoxGeometry(0.5, 0.42, 0.4), yel, [0, 0.31, 0]);
  add(g, new THREE.BoxGeometry(0.12, 0.08, 0.02), basic('#5ff3ff'), [0, 0.34, 0.205], false);
  add(g, new THREE.BoxGeometry(0.58, 0.42, 0.46), yel, [0, 0.73, 0]);
  add(g, new THREE.BoxGeometry(0.46, 0.26, 0.02), std('#1e2433', { roughness: 0.2 }), [0, 0.74, 0.231], false);
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.1, 0.75, 0.245], '#5ff3ff', 0.95));
  for (const sx of [-1, 1]) {
    const b = add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), darkM, [sx * 0.3, 0.73, 0]);
    b.rotation.z = Math.PI / 2;
  }
  const ant = new THREE.Group();
  ant.position.y = 0.94;
  g.add(ant);
  add(ant, new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), darkM, [0, 0.11, 0]);
  const bulb = add(ant, new THREE.SphereGeometry(0.05, 12, 10), std('#ff4d4d', { emissive: '#ff2020', emissiveIntensity: 0.6 }), [0, 0.24, 0]);
  return {
    group: g, eyes, wobble: ant, wobbleAmp: 1.6, center: 0.5,
    tick: (t, charge) => {
      (bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + 0.4 * Math.max(0, Math.sin(t * (4 + charge * 18)));
    },
  };
}

function xingzai(): CharModel {
  const g = new THREE.Group();
  const white = std('#f4f6fb', { roughness: 0.4 });
  add(g, new THREE.CapsuleGeometry(0.29, 0.22, 10, 28), white, [0, 0.4, 0]);
  add(g, new THREE.BoxGeometry(0.38, 0.42, 0.16), std('#ced4da', { roughness: 0.5 }), [0, 0.45, -0.28]);
  add(g, new THREE.BoxGeometry(0.2, 0.12, 0.03), std('#4dabf7', { emissive: '#1971c2', emissiveIntensity: 0.4 }), [0, 0.42, 0.285], false);
  const collar = add(g, new THREE.TorusGeometry(0.25, 0.045, 10, 30), std('#adb5bd'), [0, 0.66, 0]);
  collar.rotation.x = Math.PI / 2;
  add(g, new THREE.SphereGeometry(0.31, 30, 22), std('#ffffff', { roughness: 0.18 }), [0, 0.9, 0]);
  const visor = add(g, new THREE.SphereGeometry(0.23, 26, 18), std('#1d2b53', { roughness: 0.1, metalness: 0.6 }), [0, 0.9, 0.2], false);
  visor.scale.set(1.15, 0.82, 0.55);
  const shine = add(g, new THREE.SphereGeometry(0.04, 10, 8), basic('#ffffff', { transparent: true, opacity: 0.8 }), [0.12, 0.98, 0.3], false);
  shine.scale.set(1.6, 0.6, 0.4);
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.085, 0.89, 0.315], '#bfe9ff', 0.9));
  const ant = new THREE.Group();
  ant.position.y = 1.19;
  g.add(ant);
  add(ant, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), std('#adb5bd'), [0, 0.08, 0]);
  const star = add(ant, new THREE.OctahedronGeometry(0.06), std('#ffd43b', { emissive: '#f59f00', emissiveIntensity: 0.6 }), [0, 0.18, 0]);
  return {
    group: g, eyes, wobble: ant, wobbleAmp: 1.5, center: 0.6,
    tick: (t) => {
      star.rotation.y = t * 2;
    },
  };
}

function fufu(): CharModel {
  const g = new THREE.Group();
  const white = std('#fffaf2', { roughness: 0.45 });
  add(g, new THREE.CapsuleGeometry(0.32, 0.3, 10, 28), white, [0, 0.47, 0]);
  const patch = add(g, new THREE.SphereGeometry(0.15, 16, 12), std('#ffa94d', { roughness: 0.5 }), [-0.11, 0.9, 0.04], false);
  patch.scale.set(1, 0.4, 1);
  patch.rotation.z = 0.45;
  for (const sx of [-1, 1]) {
    const ear = add(g, new THREE.ConeGeometry(0.1, 0.2, 16), white, [sx * 0.17, 0.93, 0]);
    ear.rotation.z = -sx * 0.35;
    const inner = add(g, new THREE.ConeGeometry(0.055, 0.12, 12), basic('#ffb3c6'), [sx * 0.165, 0.92, 0.045], false);
    inner.rotation.z = -sx * 0.35;
    const wh = add(g, new THREE.BoxGeometry(0.13, 0.008, 0.008), basic('#868e96'), [sx * 0.21, 0.6, 0.27], false);
    wh.rotation.z = sx * 0.12;
  }
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.11, 0.69, 0.29]));
  add(g, new THREE.SphereGeometry(0.026, 10, 8), basic('#ff8fab'), [0, 0.625, 0.318], false);
  cheek(g, [-0.2, 0.61, 0.25]);
  cheek(g, [0.2, 0.61, 0.25]);
  const collar = add(g, new THREE.TorusGeometry(0.315, 0.035, 10, 32), std('#e03131'), [0, 0.5, 0]);
  collar.rotation.x = Math.PI / 2;
  const bell = new THREE.Group();
  bell.position.set(0, 0.48, 0.33);
  g.add(bell);
  add(bell, new THREE.SphereGeometry(0.06, 14, 10), std('#ffd43b', { metalness: 0.6, roughness: 0.25 }), [0, -0.05, 0.02]);
  const paw = new THREE.Group();
  paw.position.set(0.3, 0.58, 0.08);
  g.add(paw);
  const pw = add(paw, new THREE.SphereGeometry(0.1, 14, 10), white, [0, 0.11, 0]);
  pw.scale.set(1, 1.2, 0.9);
  const pad = add(paw, new THREE.SphereGeometry(0.04, 10, 8), basic('#ff8fab'), [0, 0.12, 0.085], false);
  pad.scale.z = 0.4;
  return {
    group: g, eyes, wobble: bell, wobbleAmp: 2.2, center: 0.5,
    tick: (t) => {
      paw.rotation.z = 0.35 * Math.sin(t * 5);
    },
  };
}

function ying(): CharModel {
  const g = new THREE.Group();
  add(g, new THREE.CapsuleGeometry(0.3, 0.45, 10, 28), std('#232a4a', { roughness: 0.5 }), [0, 0.525, 0]);
  add(g, new THREE.CylinderGeometry(0.303, 0.303, 0.17, 32, 1, true, -1.15, 2.3), std('#ffe0bd', { side: THREE.DoubleSide, roughness: 0.6 }), [0, 0.75, 0], false);
  const eyes = [-1, 1].map((sx) => eye(g, [sx * 0.1, 0.75, 0.29]));
  for (const e of eyes) {
    e.scale.set(1.1, 0.75, 1);
    e.userData.sy = 0.75; // narrow, determined eyes; blinking scales from this
  }
  const red = std('#e03131', { roughness: 0.5 });
  const band = add(g, new THREE.TorusGeometry(0.305, 0.03, 8, 32), red, [0, 0.88, 0]);
  band.rotation.x = Math.PI / 2;
  add(g, new THREE.SphereGeometry(0.05, 10, 8), red, [0, 0.88, -0.31]);
  const belt = add(g, new THREE.TorusGeometry(0.3, 0.025, 8, 32), std('#868e96'), [0, 0.3, 0]);
  belt.rotation.x = Math.PI / 2;
  const ribbon = new THREE.Group();
  ribbon.position.set(0, 0.88, -0.33);
  g.add(ribbon);
  for (const sx of [-1, 1]) {
    const piv = new THREE.Group();
    piv.rotation.set(0.6, 0, sx * 0.28);
    ribbon.add(piv);
    add(piv, new THREE.BoxGeometry(0.05, 0.32, 0.012), red, [0, -0.16, 0]);
  }
  return { group: g, eyes, wobble: ribbon, wobbleAmp: 2.4, center: 0.53 };
}

const BUILDERS: Record<string, () => CharModel> = { doudou, tuanzi, aqi, yanyan, volt, xingzai, fufu, ying };

export function buildModel(id: string): CharModel {
  const m = (BUILDERS[id] ?? doudou)();
  m.wobble.userData.base = m.wobble.rotation.clone();
  return m;
}

export function disposeModel(m: CharModel) {
  m.group.traverse((o) => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    me.geometry.dispose();
    const mats = Array.isArray(me.material) ? me.material : [me.material];
    for (const mm of mats) mm.dispose();
  });
}

/** Applies spring sway to the wobble part (keeps its authored base rotation). */
export function applyWobble(m: CharModel, tx: number, tz: number) {
  const b = m.wobble.userData.base as THREE.Euler;
  m.wobble.rotation.set(b.x + tz * m.wobbleAmp, b.y, b.z - tx * m.wobbleAmp);
}
