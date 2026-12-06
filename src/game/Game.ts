import * as THREE from 'three';
import { BODY_R, CAM_OFF, G, H, MAX_GAP_D, MAX_HOLD, MAX_REACH, MIN_DIST, MIN_HOLD, PERF_R, SPEED, SUN_OFF, UP } from './constants';
import { MIN_EDGE_GAP, Planner, TINY_W } from './difficulty';
import { clamp, lerp, pick, rand, smooth } from './util';
import { Sfx, buzz } from './audio';
import { Effects } from './effects';
import {
  CRUMBLE_TIME, MUD_CHARGE, MUD_DIST, SPECIALS, TRAPS, closest, contains, disposePlat, half, makePlat, makeStartPlat, topY,
  type Platform, type Special, type Trap,
} from './platforms';
import { Scenery } from './scenery';
import { Rabbit } from './rabbit';
import { Tag } from './tag';
import { applyWobble, buildModel, disposeModel, getCharacter, type CharModel, type CharacterDef } from './characters';

const V3 = THREE.Vector3;
type Vec3 = THREE.Vector3;

export type GameState = 'menu' | 'play' | 'over';
type Mode = 'idle' | 'charge' | 'fly' | 'topple' | 'fall' | 'dead';

export interface SkillHud {
  name: string;
  kind: string;
  status: string;
  color: string;
  /** Label of the in-game button, or null for skills without one. */
  button: string | null;
  usable: boolean;
}
export interface HudState {
  score: number;
  combo: number;
  luck: number;
  jumps: number;
  skill: SkillHud | null;
  /** name of the current scenery biome */
  biome: string;
  /** timed skill won from the rabbit chase */
  buff: { name: string; left: number; color: string } | null;
  /** score multiplier from the rabbit's 胡萝卜盛宴 (applied after the perfect cap, so a capped perfect can give 64) */
  mult: number;
}

type BuffId = 'aim' | 'focus' | 'double';
const BUFFS: Record<BuffId, { name: string; desc: string; color: string }> = {
  aim: { name: '兔兔的眼力', desc: '显示落点预测', color: '#4dabf7' },
  focus: { name: '月兔护佑', desc: '中心判定 ×2.5', color: '#ffd34d' },
  double: { name: '胡萝卜盛宴', desc: '所有得分 ×2', color: '#ff922b' },
};
/** Points for the Nth perfect in a row: 2, 4, 8, 16, then 32 every time after. */
export const PERFECT_CAP = 32;
export const perfectPoints = (combo: number) => Math.min(2 ** combo, PERFECT_CAP);

const BUFF_TIME = 25;
/** hidden landing grace beyond a platform's visible edge */
const EDGE_GRACE = 0.06;
/** landings closer than this to the edge wobble */
const EDGE_WOBBLE = 0.16;
const TEETER_TIME = 0.4;
const RABBIT_FROM = 1000;
const RABBIT_JUMPS = 5;
const RABBIT_NEED = 60;
const RABBIT_REWARD = 200;

const TRAP_HINT: Record<Trap, string> = {
  crumble: '崩塌台！3 秒内必须跳走',
  mud: '泥沼台：蓄力变慢，跳不远',
  ice: '冰面台：落地会打滑',
};
export interface GameCallbacks {
  onHud(h: HudState): void;
  onGameOver(score: number): void;
}

interface Flight {
  p0: Vec3;
  v: Vec3;
  T: number;
  t: number;
  dir: Vec3;
  axis: Vec3;
  /** flip angle at the start of this flight segment (a mid-air dash keeps the flip going) */
  a0: number;
  flip: boolean;
  /** set when the landing platform is already decided (rescue bounce) */
  forced: Platform | null;
}

interface SkillState {
  uses: number;
  rescue: number;
  shield: boolean;
  shieldCount: number;
  aimJumps: number;
  slowJumps: number;
}

/**
 * The whole 3D game: scene, physics, scoring, special platforms and character skills.
 * React only renders menus/HUD and talks to this class through its public methods and callbacks.
 */
export class Game {
  state: GameState = 'menu';

  private host: HTMLElement;
  private cb: GameCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  private sun = new THREE.DirectionalLight(0xffffff, 2.3);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xaeb3c2, 1.55);
  private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private scenery: Scenery;
  private fx: Effects;
  private sfx = new Sfx();

  private plats: Platform[] = [];
  private cur!: Platform;
  private next!: Platform;
  private score = 0;
  private combo = 0;
  private luck = 0;
  private jumps = 0;
  private shake = 0;
  private focus = new V3();
  private look = new V3();
  private luckRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  /** debug: force the next platform type */
  forceSpecial: Special = null;
  forceTrap: Trap | null = null;
  forceRabbit = false;

  private rabbit: Rabbit;
  /** jumps to wait before another rabbit may appear */
  private rabbitCool = 0;
  private rabbitGain = 0;
  private rabbitTarget = 0;
  /** seconds until the rabbit escapes after the last allowed jump (-1 = not pending) */
  private escapeT = -1;
  private buff: { id: BuffId; t: number } | null = null;
  private buffShown = -1;
  private seenTraps = new Set<Trap>();
  private planner = new Planner();
  /** successful landings on the next platform this run (drives difficulty) */
  private landed = 0;
  private crumbleTag: Tag;
  private zoom = 1;

  // character rig: root (feet) -> sq (squash) -> flip (body centre) -> hold -> model
  private rig = { root: new THREE.Group(), sq: new THREE.Group(), flip: new THREE.Group(), hold: new THREE.Group() };
  private model: CharModel;
  private def: CharacterDef;
  private qFace = new THREE.Quaternion();
  private ch = {
    mode: 'idle' as Mode, s: 1, sv: 0, holdT: 0, faceY: 0, faceT: 0, qTilt: new THREE.Quaternion(),
    vel: new V3(), axis: new V3(), th: 0, om: 0, piv: new V3(), p0: new V3(), fallN: new V3(), deadT: 0,
    tx: 0, tvx: 0, tz: 0, tvz: 0, prevPos: new V3(), prevVel: new V3(), blink: 2.5, landBounce: false,
    on: null as Platform | null,
    /** sliding velocity after landing on ice */
    slide: new V3(),
    /** real seconds the current press has been held (holdT is scaled by charge rate) */
    holdReal: 0,
    /** edge-landing wobble: time left and the outward direction */
    teeterT: 0,
    teeterN: new V3(),
  };
  private fl: Flight | null = null;
  private sk: SkillState = { uses: 0, rescue: 0, shield: false, shieldCount: 0, aimJumps: 0, slowJumps: 0 };

  // Volt's trajectory preview
  private aimDots: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
  private aimRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

  private raf = 0;
  private last = performance.now();
  private time = 0;
  private emitAcc = 0;
  private off: (() => void)[] = [];

  constructor(host: HTMLElement, fxLayer: HTMLElement, cb: GameCallbacks) {
    this.host = host;
    this.cb = cb;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(r.domElement);

    const s = this.scene;
    s.add(this.hemi);
    const sun = this.sun;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    s.add(sun, sun.target);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({ opacity: 0.17 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    s.add(this.ground);

    const { root, sq, flip, hold } = this.rig;
    root.add(sq);
    sq.add(flip);
    flip.add(hold);
    s.add(root);
    this.def = getCharacter('doudou');
    this.model = buildModel('doudou');
    this.mountModel();

    const dotGeo = new THREE.SphereGeometry(0.05, 8, 6);
    for (let i = 0; i < 14; i++) {
      const d = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: '#5ff3ff', transparent: true, opacity: 0.9, depthWrite: false }));
      d.visible = false;
      s.add(d);
      this.aimDots.push(d);
    }
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 32), new THREE.MeshBasicMaterial({ color: '#5ff3ff', transparent: true, opacity: 0.95, depthWrite: false }));
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.visible = false;
    s.add(this.aimRing);

    this.fx = new Effects(s, this.camera, fxLayer);
    this.scenery = new Scenery(s, host, { hemi: this.hemi, sun, ground: this.ground }, this.fx, () => this.plats);
    this.rabbit = new Rabbit(s, fxLayer, this.fx);
    this.crumbleTag = new Tag(fxLayer, 'crumble-tag');
    this.bindInput();
    this.resize();
    this.resetWorld();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- public API ----------
  setCharacter(id: string) {
    if (this.def.id === id) return;
    this.def = getCharacter(id);
    this.rig.hold.remove(this.model.group);
    disposeModel(this.model);
    this.model = buildModel(id);
    this.mountModel();
    this.resetSkills();
    this.emitHud();
  }

  start() {
    this.sfx.init();
    this.resetWorld();
    this.state = 'play';
    this.sfx.tone('triangle', 523, 0, 0.12, 0.1);
    this.sfx.tone('triangle', 784, 0, 0.18, 0.1, 0.08);
  }

  toMenu() {
    this.resetWorld();
    this.state = 'menu';
  }

  /** In-game skill button. */
  useSkill() {
    if (this.state !== 'play') return;
    const id = this.def.skill.id;
    const at = this.rig.root.position.clone().add(new V3(0, 2.2, 0));
    if ((id === 'aim' || id === 'slow') && this.sk.uses > 0 && this.sk.aimJumps === 0 && this.sk.slowJumps === 0) {
      this.sk.uses--;
      if (id === 'aim') {
        this.sk.aimJumps = 3;
        this.fx.floatText('落点预测启动', at, 'small');
      } else {
        this.sk.slowJumps = 3;
        this.fx.floatText('低重力启动', at, 'small');
      }
      this.fx.burst(this.rig.root.position.clone().add(new V3(0, 0.6, 0)), [this.def.accent, '#ffffff'], 18);
      [660, 880, 1320].forEach((f, i) => this.sfx.tone('sine', f, 0, 0.18, 0.08, i * 0.05));
      this.emitHud();
    } else if (id === 'dash') {
      this.dash();
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.off.forEach((f) => f());
    for (const p of this.plats) disposePlat(this.scene, p);
    this.scenery.reset();
    this.rabbit.dispose();
    this.crumbleTag.remove();
    this.fx.dispose();
    disposeModel(this.model);
    this.sfx.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------- setup ----------
  private mountModel() {
    const { flip, hold } = this.rig;
    hold.add(this.model.group);
    flip.position.y = this.model.center;
    hold.position.y = -this.model.center;
  }

  private resize = () => {
    const w = this.host.clientWidth || innerWidth;
    const h = this.host.clientHeight || innerHeight;
    const a = w / h;
    const vh = a < 0.8 ? 13.5 : 10.5;
    const c = this.camera;
    c.left = (-vh * a) / 2;
    c.right = (vh * a) / 2;
    c.top = vh / 2;
    c.bottom = -vh / 2;
    c.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindInput() {
    // any real control must keep its default touch behaviour, or mobile browsers never fire its click
    const isUi = (e: Event) => !!(e.target as Element | null)?.closest?.('[data-ui], button, a, input, select, textarea');
    const down = (e: PointerEvent) => {
      if (isUi(e) || e.button > 0) return;
      this.press();
    };
    const up = () => this.release();
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.press();
      }
    };
    const ku = (e: KeyboardEvent) => {
      if (e.code === 'Space') this.release();
    };
    const ctx = (e: Event) => e.preventDefault();
    const ts = (e: TouchEvent) => {
      if (!isUi(e)) e.preventDefault();
    };
    addEventListener('pointerdown', down);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', up);
    addEventListener('keydown', kd);
    addEventListener('keyup', ku);
    addEventListener('contextmenu', ctx);
    addEventListener('resize', this.resize);
    document.addEventListener('touchstart', ts, { passive: false });
    this.off.push(() => {
      removeEventListener('pointerdown', down);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('blur', up);
      removeEventListener('keydown', kd);
      removeEventListener('keyup', ku);
      removeEventListener('contextmenu', ctx);
      removeEventListener('resize', this.resize);
      document.removeEventListener('touchstart', ts);
    });
  }

  private resetSkills() {
    const sk = this.def.skill;
    this.sk = { uses: sk.uses ?? 0, rescue: sk.id === 'rescue' ? 1 : 0, shield: sk.id === 'shield', shieldCount: 0, aimJumps: 0, slowJumps: 0 };
  }

  private resetWorld() {
    this.sfx.chargeStop();
    for (const p of this.plats) disposePlat(this.scene, p);
    this.plats = [];
    this.fx.clear();
    this.scenery.reset();
    this.luckRing = null;
    this.score = 0;
    this.combo = 0;
    this.luck = 0;
    this.jumps = 0;
    this.resetSkills();
    this.rabbit.reset();
    this.rabbitCool = 0;
    this.escapeT = -1;
    this.buff = null;
    this.buffShown = -1;
    this.seenTraps.clear();
    this.planner.reset();
    this.landed = 0;
    this.crumbleTag.hide();
    this.ch.slide.set(0, 0, 0);
    this.cur = makeStartPlat(this.scene);
    this.plats.push(this.cur);
    this.spawnNext();
    this.scenery.decorateStart(this.cur, this.next);
    const ch = this.ch;
    Object.assign(ch, { mode: 'idle', s: 1, sv: 0, holdT: 0, holdReal: 0, teeterT: 0, deadT: 0, tx: 0, tvx: 0, tz: 0, tvz: 0, on: this.cur, landBounce: false });
    ch.qTilt.identity();
    this.rig.flip.quaternion.identity();
    this.rig.root.position.set(0, H, 0);
    ch.faceY = ch.faceT;
    ch.prevPos.copy(this.rig.root.position);
    ch.prevVel.set(0, 0, 0);
    this.fl = null;
    this.focus.set((this.cur.x + this.next.x) / 2, 0, (this.cur.z + this.next.z) / 2);
    this.emitHud();
  }

  private spawnNext() {
    const sc = this.score;
    // difficulty follows successful jumps, not score (see difficulty.ts)
    const plan = this.planner.plan(this.landed + 1);
    const dir = plan.alongX ? new V3(1, 0, 0) : new V3(0, 0, -1);
    const chance = this.def.skill.id === 'fortune' ? 0.4 : 0.2;
    let sp: Special = null;
    if (this.jumps >= 2 && !this.cur.special && Math.random() < chance) sp = pick(SPECIALS);
    if (this.forceSpecial) sp = this.forceSpecial;
    let trap: Trap | null = null;
    if (!sp && !this.cur.trap && Math.random() < plan.trapChance) trap = pick(TRAPS);
    if (this.forceTrap) {
      trap = this.forceTrap;
      sp = null;
    }
    const p = makePlat(this.scene, sp, plan.size, trap);
    p.dir = dir;
    const near = half(this.cur, dir) + half(p, dir);
    // mud shortens the jump, so the next platform must stay within the reduced reach
    const maxD = this.cur.trap === 'mud' ? MAX_REACH * MUD_DIST * 0.88 : MAX_GAP_D;
    const minD = near + MIN_EDGE_GAP;
    const d = clamp(near + plan.gap, minD, Math.max(minD, maxD));
    p.x = this.cur.x + dir.x * d;
    p.z = this.cur.z + dir.z * d;
    const width = p.shape === 'box' ? Math.min(p.hw, p.hd) * 2 : p.rEff * 2;
    this.planner.note(plan.alongX, !sp && !trap && width < TINY_W, d - near >= plan.farFrom, !!trap);
    p.group.position.set(p.x, 7, p.z);
    p.dropping = true;
    p.dropV = 0;
    this.plats.push(p);
    this.scenery.onSpawn(this.cur, p);
    this.next = p;
    this.ch.faceT = Math.atan2(dir.x - 0.8, dir.z + 0.8);
    if (this.state === 'play') {
      if (this.rabbit.chasing) this.rabbit.hopTo(p, dir);
      else if (this.rabbit.phase === 'off' && (this.forceRabbit || (sc >= RABBIT_FROM && this.rabbitCool <= 0 && Math.random() < 0.15))) this.startChase(p, dir);
    }
    if (this.luck > 0) {
      const zr = this.perfectRadius(true);
      const ring = new THREE.Mesh(new THREE.RingGeometry(zr - 0.07, zr, 48), new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.9 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = H + 0.03;
      p.body.add(ring);
      this.luckRing = ring;
    }
    while (this.plats.length > 7) {
      const old = this.plats.shift();
      if (old) {
        disposePlat(this.scene, old);
        this.scenery.onRemove(old);
      }
    }
  }

  private perfectRadius(withLuck = this.luck > 0) {
    return PERF_R * (withLuck ? 2 : 1) * (this.def.skill.id === 'focus' ? 1.5 : 1) * (this.buff?.id === 'focus' ? 2.5 : 1);
  }

  // ---------- rabbit chase ----------
  private startChase(p: Platform, dir: Vec3) {
    this.forceRabbit = false;
    this.rabbitGain = 0;
    this.rabbitTarget = RABBIT_NEED;
    this.escapeT = -1;
    this.rabbit.start(p, dir, RABBIT_JUMPS, this.rabbitTarget);
    const at = new V3(p.x, topY(p) + 2.4, p.z);
    this.fx.floatText(`兔子出现了！${RABBIT_JUMPS} 跳内再拿 ${this.rabbitTarget} 分就能抓住她`, at, 'small');
    this.fx.burst(at.clone().add(new V3(0, -1.6, 0)), ['#ffffff', '#ffd6e0', '#ffe066'], 20);
    [880, 1175, 1568].forEach((f, i) => this.sfx.tone('triangle', f, 0, 0.16, 0.07, i * 0.07));
  }

  private catchRabbit() {
    this.rabbit.caught();
    this.rabbitCool = 15;
    this.escapeT = -1;
    const id = pick(Object.keys(BUFFS) as BuffId[]);
    const b = BUFFS[id];
    const at = this.rig.root.position.clone().add(new V3(0, 2.6, 0));
    this.fx.floatText('抓到兔子啦！', at, 'perfect');
    this.fx.floatText(`获得限时技能「${b.name}」· ${b.desc} ${BUFF_TIME} 秒`, at.clone().add(new V3(0, -0.9, 0)), 'small', 0.25);
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this.sfx.tone('triangle', f, 0, 0.3, 0.08, i * 0.07));
    buzz(30);
    this.buff = { id, t: BUFF_TIME };
    this.buffShown = -1;
    setTimeout(() => this.state === 'play' && this.addScore(RABBIT_REWARD, at.clone().add(new V3(0, 0.8, 0)), 'perfect'), 450);
  }

  private escapeRabbit() {
    this.escapeT = -1;
    this.rabbitCool = 15;
    this.rabbit.escape(this.next.dir);
    this.fx.floatText('兔子逃走了…', new V3(this.next.x, topY(this.next) + 2.2, this.next.z), 'small');
    this.sfx.tone('sine', 700, 300, 0.3, 0.07);
  }

  private skillHud(): SkillHud | null {
    const d = this.def;
    const sk = this.sk;
    const base = { name: d.skill.name, kind: d.skill.kind, color: d.color, button: null as string | null, usable: false };
    switch (d.skill.id) {
      case 'none':
        return null;
      case 'rescue':
        return { ...base, status: sk.rescue > 0 ? '待命中 · 本局还能救 1 次' : '本局已用完' };
      case 'focus':
        return { ...base, status: '中心判定 ×1.5' };
      case 'shield':
        return { ...base, status: sk.shield ? '护盾就绪' : `护盾充能 ${sk.shieldCount}/3` };
      case 'fortune':
        return { ...base, status: '特殊站点概率和奖励 ×2' };
      case 'aim':
      case 'slow': {
        const active = d.skill.id === 'aim' ? sk.aimJumps : sk.slowJumps;
        return {
          ...base,
          status: active > 0 ? `生效中 · 还剩 ${active} 跳` : `本局剩余 ${sk.uses} 次`,
          button: '发动',
          usable: active === 0 && sk.uses > 0,
        };
      }
      case 'dash':
        return { ...base, status: sk.uses > 0 ? `空中点屏幕急停 · 剩 ${sk.uses} 次` : '本局已用完' };
    }
  }

  private emitHud() {
    const b = this.buff;
    this.cb.onHud({
      score: this.score, combo: this.combo, luck: this.luck, jumps: this.jumps, skill: this.skillHud(), biome: this.scenery.biome.name,
      buff: b ? { name: `${BUFFS[b.id].name} · ${BUFFS[b.id].desc}`, left: Math.ceil(b.t), color: BUFFS[b.id].color } : null,
      mult: b?.id === 'double' ? 2 : 1,
    });
  }

  private addScore(pts: number, pos: Vec3, cls = '') {
    if (this.buff?.id === 'double') pts *= 2;
    this.score += pts;
    this.scenery.setScore(this.score);
    this.fx.floatText('+' + pts, pos, cls);
    if (this.rabbit.chasing) {
      this.rabbitGain += pts;
      this.rabbit.need = this.rabbitTarget - this.rabbitGain;
      if (this.rabbit.need <= 0) this.catchRabbit();
    }
    this.emitHud();
  }

  // ---------- input ----------
  private press() {
    if (this.state !== 'play') return;
    const ch = this.ch;
    if (ch.mode === 'fly' && this.def.skill.id === 'dash') {
      this.dash();
      return;
    }
    if (ch.mode !== 'idle' || !ch.on) return;
    this.sfx.init();
    ch.mode = 'charge';
    ch.holdT = 0;
    ch.holdReal = 0;
    ch.on.held = true;
    if (ch.on.special === 'energy' && !ch.on.used) ch.on.energyT = 0;
    this.sfx.chargeStart(MAX_HOLD / this.chargeRate());
  }

  private chargeRate() {
    return (this.sk.slowJumps > 0 ? 0.6 : 1) * (this.ch.on?.trap === 'mud' ? MUD_CHARGE : 1);
  }

  /** Jump distance for the current charge (mud cuts it short). */
  private chargeDist() {
    return (MIN_DIST + Math.min(this.ch.holdT, MAX_HOLD) * SPEED) * (this.ch.on?.trap === 'mud' ? MUD_DIST : 1);
  }

  private jumpDir(from: Vec3) {
    const dir = new V3(this.next.x - from.x, 0, this.next.z - from.z);
    if (dir.lengthSq() < 1e-4) dir.copy(this.next.dir);
    return dir.normalize();
  }

  private release() {
    const ch = this.ch;
    if (ch.mode !== 'charge' || !ch.on) return;
    this.sfx.chargeStop();
    if (ch.holdReal < MIN_HOLD) {
      // an accidental tap: let go without jumping
      ch.mode = 'idle';
      ch.on.held = false;
      ch.holdT = 0;
      this.hideAim();
      return;
    }
    const dist = this.chargeDist();
    ch.teeterT = 0;
    ch.qTilt.identity();
    const from = this.rig.root.position.clone();
    const dir = this.jumpDir(from);
    const T = clamp(0.4 + dist * 0.034, 0.42, 0.72);
    const vy = (H - from.y + 0.5 * G * T * T) / T;
    const dl = dir.clone().applyAxisAngle(UP, -ch.faceY);
    const axis = new V3().crossVectors(UP, dl).normalize();
    this.fl = { p0: from, v: new V3((dir.x * dist) / T, vy, (dir.z * dist) / T), T, t: 0, dir, axis, a0: 0, flip: true, forced: null };
    ch.mode = 'fly';
    ch.sv += 5.5;
    ch.on.held = false;
    ch.on.v += 1.5;
    this.jumps++;
    ch.slide.set(0, 0, 0);
    if (this.rabbitCool > 0) this.rabbitCool--;
    if (this.rabbit.chasing && this.rabbit.jumpsLeft > 0) this.rabbit.jumpsLeft--;
    if (this.sk.aimJumps > 0) this.sk.aimJumps--;
    if (this.sk.slowJumps > 0) this.sk.slowJumps--;
    this.hideAim();
    this.sfx.tone('sine', 240, 640, 0.16, 0.16);
    this.sfx.noise(0.07, 0.12, 1800);
    this.emitHud();
  }

  private flipAngle(f: Flight, t: number) {
    if (!f.flip) return 0;
    const k = clamp((t / f.T - 0.06) / 0.8, 0, 1);
    return f.a0 + (Math.PI * 2 - f.a0) * smooth(k);
  }

  /** Ninja: stop forward motion mid-air and drop straight down. */
  private dash() {
    const f = this.fl;
    if (this.ch.mode !== 'fly' || !f || f.forced || this.sk.uses <= 0) return;
    const R = this.rig.root.position;
    const dh = R.y - H;
    if (dh < 0.15) return;
    const v0 = -4;
    const T = (v0 + Math.sqrt(v0 * v0 + 2 * G * dh)) / G;
    this.fl = { p0: R.clone(), v: new V3(0, v0, 0), T, t: 0, dir: f.dir, axis: f.axis, a0: this.flipAngle(f, f.t), flip: true, forced: null };
    this.sk.uses--;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.emit({
        pos: R.clone().add(new V3(0, 0.5, 0)),
        vel: new V3(Math.cos(a) * rand(1, 2.5), rand(-0.5, 1), Math.sin(a) * rand(1, 2.5)),
        life: rand(0.4, 0.6), size: rand(0.08, 0.14), drag: 3, color: pick(['#495057', '#868e96', '#343a40']),
      });
    }
    this.fx.floatText('急停！', R.clone().add(new V3(0, 1.6, 0)), 'small');
    this.sfx.noise(0.18, 0.25, 2500, 'highpass');
    this.sfx.tone('square', 520, 260, 0.12, 0.05);
    this.ch.sv = -2;
    this.emitHud();
  }

  // ---------- landing / failing ----------
  private resolveLanding() {
    const p = this.rig.root.position;
    const f = this.fl;
    if (f?.forced) return this.landOn(f.forced, f.forced === this.next);
    // a little hidden grace past the visible edge makes "just made it" landings possible
    if (contains(this.next, p.x, p.z, EDGE_GRACE)) return this.landOn(this.next, true);
    if (!this.cur.gone && contains(this.cur, p.x, p.z, EDGE_GRACE)) return this.landOn(this.cur, false);
    const solid = [this.next, this.cur].filter((q) => !q.gone);

    if (this.sk.rescue > 0 && f) {
      let best: { q: Platform; c: Vec3; d: number } | null = null;
      for (const q of solid) {
        const c = closest(q, p.x, p.z);
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d < 0.65 && (!best || d < best.d)) best = { q, c, d };
      }
      if (best) return this.rescue(best.q, best.c);
    }

    let edge: { q: Platform; c: Vec3; d: number } | null = null;
    for (const q of solid) {
      const c = closest(q, p.x, p.z);
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < BODY_R && (!edge || d < edge.d)) edge = { q, c, d };
    }
    this.sfx.tone('sawtooth', 420, 90, 0.55, 0.07);
    if (edge) this.startTopple(edge.q, edge.c);
    else this.startFall();
  }

  /** Mochi: bounce back onto the nearest platform. */
  private rescue(q: Platform, c: Vec3) {
    const p = this.rig.root.position;
    const toC = new V3(q.x - c.x, 0, q.z - c.z);
    const len = toC.length();
    const tgt = len > 1e-4 ? c.clone().addScaledVector(toC, Math.min(1, 0.3 / len)) : c.clone();
    const T = 0.34;
    const f = this.fl;
    const dir = f ? f.dir : new V3(1, 0, 0);
    this.fl = {
      p0: p.clone(), v: new V3((tgt.x - p.x) / T, (H - p.y + 0.5 * G * T * T) / T, (tgt.z - p.z) / T),
      T, t: 0, dir, axis: f ? f.axis : new V3(1, 0, 0), a0: 0, flip: false, forced: q,
    };
    this.rig.flip.quaternion.identity();
    this.sk.rescue--;
    this.ch.sv = 6;
    this.fx.burst(p.clone().add(new V3(0, 0.3, 0)), ['#ff8fb1', '#ffd6e0', '#ffffff'], 22);
    this.fx.floatText('团子护体！', p.clone().add(new V3(0, 2, 0)), 'small');
    this.sfx.tone('sine', 300, 900, 0.22, 0.14);
    this.emitHud();
  }

  private landOn(plat: Platform, isNext: boolean) {
    const p = this.rig.root.position;
    const ch = this.ch;
    const fx = this.fx;
    const sfx = this.sfx;
    const f = this.fl;
    ch.mode = 'idle';
    ch.on = plat;
    this.fl = null;
    this.rig.flip.quaternion.identity();
    const mush = plat.special === 'mushroom';
    ch.sv = mush ? -11 : plat.trap === 'mud' ? -9 : -7.5;
    plat.v -= mush ? 6 : 2.4;
    ch.landBounce = mush;
    fx.dust(plat, p, mush ? 16 : 12, plat.trap === 'mud' ? '#7a4c2d' : plat.trap === 'ice' ? '#e3f6ff' : '#ffffff');
    sfx.noise(0.12, 0.35, 420);
    sfx.tone('sine', 150, 70, 0.14, 0.22);
    buzz(15);
    this.trapLanding(plat, f);
    if (isNext) this.landed++;
    // near the edge: wobble on the brink before settling
    const dx = p.x - plat.x;
    const dz = p.z - plat.z;
    const edgeD = plat.shape === 'box' ? Math.min(plat.hw - Math.abs(dx), plat.hd - Math.abs(dz)) : plat.rEff - Math.hypot(dx, dz);
    if (edgeD < EDGE_WOBBLE && plat.trap !== 'ice') {
      const n = plat.shape === 'box'
        ? plat.hw - Math.abs(dx) < plat.hd - Math.abs(dz) ? new V3(Math.sign(dx), 0, 0) : new V3(0, 0, Math.sign(dz))
        : new V3(dx, 0, dz).normalize();
      ch.teeterT = TEETER_TIME;
      ch.teeterN.copy(n);
      fx.floatText('好险！', p.clone().add(new V3(0, 2, 0)), 'small');
      sfx.tone('triangle', 520, 380, 0.18, 0.06);
    }
    if (this.rabbit.chasing && this.rabbit.jumpsLeft <= 0) this.escapeT = plat.special === 'energy' && !plat.used ? 1.8 : 0.45;
    if (!isNext) {
      this.emitHud();
      return;
    }

    const off = Math.hypot(p.x - plat.x, p.z - plat.z);
    const at = new V3(p.x, topY(plat) + 1.5, p.z);
    if (off <= this.perfectRadius()) {
      this.combo++;
      this.addScore(perfectPoints(this.combo), at, 'perfect');
      for (let k = 0; k < Math.min(this.combo, 4); k++) fx.ripple(plat, k * 0.12, 1.1 + k * 0.35, '#ffffff');
      const base = 523.25 * 2 ** ((Math.min(this.combo - 1, 10) / 12) * 2);
      sfx.tone('sine', base, 0, 0.35, 0.16);
      sfx.tone('sine', base * 1.5, 0, 0.4, 0.12, 0.08);
      if (this.def.skill.id === 'shield' && !this.sk.shield) {
        this.sk.shieldCount++;
        if (this.sk.shieldCount >= 3) {
          this.sk.shield = true;
          this.sk.shieldCount = 0;
          fx.floatText('火焰护盾恢复', at.clone().add(new V3(0, 0.9, 0)), 'small', 0.2);
        }
      }
    } else if (this.sk.shield && this.combo > 0) {
      this.sk.shield = false;
      this.sk.shieldCount = 0;
      this.addScore(1, at);
      fx.floatText(`火焰护盾！连击 ×${this.combo} 保住了`, at.clone().add(new V3(0, 0.9, 0)), 'small', 0.15);
      fx.burst(p.clone().add(new V3(0, 0.5, 0)), ['#ff6b2c', '#ffd23f', '#ffa94d'], 20);
      sfx.tone('triangle', 440, 880, 0.25, 0.1);
    } else {
      this.combo = 0;
      this.addScore(1, at);
    }
    if (this.luck > 0) this.luck--;
    if (this.luckRing) {
      this.luckRing.parent?.remove(this.luckRing);
      this.luckRing.geometry.dispose();
      this.luckRing.material.dispose();
      this.luckRing = null;
    }

    const mult = this.def.skill.id === 'fortune' ? 2 : 1;
    const top = new V3(plat.x, topY(plat) + 0.2, plat.z);
    const above = () => top.clone().add(new V3(0, 2.3, 0));
    if (plat.special && !plat.used) {
      if (plat.special === 'coin') {
        plat.used = true;
        plat.flyT = 0;
        setTimeout(() => this.state === 'play' && this.addScore(10 * mult, above()), 180);
        fx.burst(top, ['#ffd447', '#fff2b0', '#f0a800']);
        sfx.tone('square', 988, 0, 0.09, 0.07);
        sfx.tone('square', 1319, 0, 0.25, 0.07, 0.09);
      } else if (plat.special === 'mushroom') {
        plat.used = true;
        setTimeout(() => this.state === 'play' && this.addScore(5 * mult, above()), 180);
        fx.burst(top, ['#ff6b5a', '#fff8ef'], 18);
        sfx.tone('sine', 300, 900, 0.25, 0.12);
      } else if (plat.special === 'star') {
        plat.used = true;
        plat.flyT = 0;
        this.luck = 3 * mult;
        fx.burst(top, ['#ffd34d', '#cbbcff', '#ffffff']);
        fx.floatText(`幸运星！之后 ${this.luck} 跳中心判定 ×2`, top.clone().add(new V3(0, 2.4, 0)), 'small', 0.15);
        [784, 988, 1175, 1568].forEach((f, i) => sfx.tone('triangle', f, 0, 0.25, 0.08, i * 0.07));
      } else if (plat.special === 'energy') {
        plat.energyT = 0;
        fx.floatText('站稳别动，充能中…', top.clone().add(new V3(0, 2.4, 0)), 'small', 0.15);
      }
    }
    this.cur = plat;
    this.spawnNext();
    this.emitHud();
  }

  private trapLanding(plat: Platform, f: Flight | null) {
    const trap = plat.trap;
    if (!trap) return;
    const top = new V3(plat.x, topY(plat) + 2.3, plat.z);
    if (!this.seenTraps.has(trap)) {
      this.seenTraps.add(trap);
      this.fx.floatText(TRAP_HINT[trap], top, 'small', 0.2);
    }
    if (trap === 'crumble' && plat.crumbleT === null) {
      plat.crumbleT = 0;
      this.sfx.noise(0.25, 0.2, 260);
    } else if (trap === 'mud') {
      this.sfx.noise(0.2, 0.3, 220);
      this.sfx.tone('sine', 120, 60, 0.18, 0.18);
    } else if (trap === 'ice' && f) {
      // keep part of the flight's momentum and skid across the ice; the cap keeps the skid ≤ ~0.5,
      // so a centre landing always holds but landing past the centre slides off the far edge
      const hs = Math.hypot(f.v.x, f.v.z);
      this.ch.slide.set(f.dir.x, 0, f.dir.z).multiplyScalar(Math.min(2.05, hs * 0.33));
      this.sfx.noise(0.35, 0.12, 4000, 'highpass');
    }
  }

  /** A crumble platform gives way. Whoever stands on it falls. */
  private collapse(p: Platform) {
    p.gone = true;
    p.collapseT = 0;
    p.held = false;
    const top = new V3(p.x, topY(p), p.z);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(0, half(p, p.dir));
      this.fx.emit({
        pos: new V3(p.x + Math.cos(a) * r, rand(0.2, H), p.z + Math.sin(a) * r),
        vel: new V3(Math.cos(a) * rand(0.5, 2), rand(0.5, 2.5), Math.sin(a) * rand(0.5, 2)),
        life: rand(0.5, 0.9), size: rand(0.08, 0.16), drag: 1, grav: 14, color: pick(['#b98a5e', '#d4a676', '#8f6440']),
      });
    }
    this.sfx.noise(0.45, 0.5, 180);
    this.sfx.tone('sine', 90, 40, 0.35, 0.25);
    this.shake = 0.25;
    const ch = this.ch;
    if (ch.on === p && (ch.mode === 'idle' || ch.mode === 'charge') && this.state === 'play') {
      this.sfx.chargeStop();
      this.hideAim();
      ch.on = null;
      ch.mode = 'fall';
      ch.vel.set(0, 0, 0);
      const n = new V3(rand(-1, 1), 0, rand(-1, 1)).normalize();
      ch.axis.crossVectors(UP, n).normalize();
      ch.fallN.copy(n);
      ch.th = 0;
      ch.om = 2.5;
      this.fx.floatText('站台塌了！', top.clone().add(new V3(0, 1.8, 0)), 'small');
    }
  }

  private startTopple(q: Platform, c: Vec3) {
    const p = this.rig.root.position;
    const ch = this.ch;
    const n = new V3(p.x - c.x, 0, p.z - c.z);
    if (n.lengthSq() < 1e-6 && this.fl) n.copy(this.fl.dir);
    n.normalize();
    ch.mode = 'topple';
    ch.piv.set(c.x, topY(q), c.z);
    ch.p0.copy(p);
    ch.p0.y = ch.piv.y;
    ch.axis.crossVectors(UP, n).normalize();
    ch.th = 0;
    ch.om = 0.6;
    ch.fallN.copy(n);
    this.rig.flip.quaternion.identity();
  }

  private startFall() {
    const f = this.fl;
    const ch = this.ch;
    if (!f) return;
    const p = this.rig.root.position;
    ch.vel.set(f.v.x, f.v.y - G * f.T, f.v.z);
    const rel = new V3(p.x - this.next.x, 0, p.z - this.next.z);
    const short = rel.dot(f.dir) < 0;
    const n = f.dir.clone();
    if (short) {
      n.set(-f.dir.z, 0, f.dir.x);
      if (n.dot(new V3(-1, 0, 1)) < 0) n.negate();
    }
    ch.axis.crossVectors(UP, n).normalize();
    ch.th = 0;
    ch.om = 4.2;
    ch.mode = 'fall';
    this.rig.flip.quaternion.identity();
  }

  private gameOver() {
    this.state = 'over';
    this.cb.onGameOver(this.score);
  }

  // ---------- fixed-step physics (1/120 s) ----------
  private step(h: number) {
    const ch = this.ch;
    const R = this.rig.root.position;
    for (const p of this.plats) {
      if (p.crumbleT !== null && !p.gone && this.state === 'play') {
        p.crumbleT += h;
        if (p.crumbleT >= CRUMBLE_TIME) this.collapse(p);
      }
      if (p.dropping) {
        p.dropV -= 60 * h;
        p.dropY = p.group.position.y + p.dropV * h;
        if (p.dropY <= 0) {
          p.dropY = 0;
          p.dropping = false;
          p.v -= 2.6;
          this.sfx.noise(0.08, 0.12, 300);
        }
        p.group.position.y = p.dropY;
      }
      if (!p.held) {
        const a = -p.K * (p.s - 1) - p.C * p.v;
        p.v += a * h;
        p.s += p.v * h;
      }
    }

    if (ch.mode === 'charge' && ch.on) {
      ch.holdT += h * this.chargeRate();
      ch.holdReal += h;
      const k = Math.min(ch.holdT / MAX_HOLD, 1);
      const e = 1 - (1 - k) ** 2.2;
      const ps = ch.on.s;
      ch.on.s += (1 - 0.3 * e - ps) * Math.min(1, 22 * h);
      ch.on.v = (ch.on.s - ps) / h;
      const cs = ch.s;
      ch.s += (1 - 0.45 * e - cs) * Math.min(1, 26 * h);
      ch.sv = (ch.s - cs) / h;
    } else {
      const K = ch.landBounce ? 200 : 330;
      const Cd = ch.landBounce ? 6 : 10.5;
      ch.sv += (-K * (ch.s - 1) - Cd * ch.sv) * h;
      ch.s += ch.sv * h;
      if (ch.landBounce && Math.abs(ch.s - 1) < 0.01 && Math.abs(ch.sv) < 0.1) ch.landBounce = false;
    }

    if ((ch.mode === 'idle' || ch.mode === 'charge') && ch.on) {
      const p = ch.on;
      R.y = topY(p) - (p.trap === 'mud' ? 0.09 : 0); // feet sink into the mud
      if (ch.teeterT > 0) {
        ch.teeterT = Math.max(0, ch.teeterT - h);
        const k = 1 - ch.teeterT / TEETER_TIME;
        const ang = 0.34 * Math.sin(k * Math.PI * 3) * (1 - k);
        ch.qTilt.setFromAxisAngle(new V3().crossVectors(UP, ch.teeterN).normalize(), ang);
        if (ch.teeterT === 0) ch.qTilt.identity();
      }
      if (ch.slide.lengthSq() > 1e-6) {
        const sp = ch.slide.length();
        R.x += ch.slide.x * h;
        R.z += ch.slide.z * h;
        ch.slide.setLength(Math.max(0, sp - 4.2 * h));
        if (!contains(p, R.x, R.z, 0)) {
          // skidded off the edge
          ch.slide.set(0, 0, 0);
          this.sfx.chargeStop();
          this.hideAim();
          p.held = false;
          ch.on = null;
          this.sfx.tone('sawtooth', 420, 90, 0.55, 0.07);
          this.startTopple(p, closest(p, R.x, R.z));
          return;
        }
      }
      if (ch.mode === 'idle') {
        let d = ch.faceT - ch.faceY;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        ch.faceY += d * Math.min(1, 8 * h);
      }
      if (ch.mode === 'idle' && p.special === 'energy' && !p.used && this.state === 'play') {
        p.energyT += h;
        if (p.energyT >= 1.5) {
          p.used = true;
          const t = new V3(p.x, topY(p) + 0.3, p.z);
          const mult = this.def.skill.id === 'fortune' ? 2 : 1;
          this.addScore(20 * mult, t.clone().add(new V3(0, 2, 0)));
          this.fx.burst(t, ['#4fe3ff', '#7dffb0', '#ffffff'], 30);
          [523, 659, 784, 1047].forEach((f, i) => this.sfx.tone('triangle', f, 0, 0.3, 0.08, i * 0.06));
          p.glow?.material.color.set('#7dffb0');
        }
      }
    } else if (ch.mode === 'fly' && this.fl) {
      const f = this.fl;
      f.t = Math.min(f.t + h, f.T);
      const t = f.t;
      R.set(f.p0.x + f.v.x * t, f.p0.y + f.v.y * t - 0.5 * G * t * t, f.p0.z + f.v.z * t);
      this.rig.flip.quaternion.setFromAxisAngle(f.axis, this.flipAngle(f, t));
      if (t >= f.T) this.resolveLanding();
    } else if (ch.mode === 'topple') {
      ch.om += 20 * Math.sin(ch.th + 0.2) * h;
      ch.th += ch.om * h;
      R.copy(ch.p0).sub(ch.piv).applyAxisAngle(ch.axis, ch.th).add(ch.piv);
      ch.qTilt.setFromAxisAngle(ch.axis, ch.th);
      if (ch.th > 1.05) {
        ch.mode = 'fall';
        ch.vel.copy(ch.fallN).multiplyScalar(1.4);
        ch.vel.y = -1.5;
        ch.om = Math.max(ch.om, 3.5);
      }
    } else if (ch.mode === 'fall') {
      ch.vel.y -= G * h;
      const nx = R.x + ch.vel.x * h;
      const nz = R.z + ch.vel.z * h;
      let blocked = false;
      for (const q of this.plats) if (!q.gone && R.y < topY(q) - 0.02 && contains(q, nx, nz, BODY_R * 0.7)) blocked = true;
      if (blocked) {
        ch.vel.x = 0;
        ch.vel.z = 0;
      } else {
        R.x = nx;
        R.z = nz;
      }
      R.y += ch.vel.y * h;
      ch.th = Math.min(Math.PI / 2, ch.th + ch.om * h);
      ch.qTilt.setFromAxisAngle(ch.axis, ch.th);
      const gl = 0.3 * Math.sin(ch.th);
      if (R.y <= gl) {
        R.y = gl;
        if (ch.vel.y < -4) {
          ch.vel.y *= -0.22;
          ch.vel.x *= 0.4;
          ch.vel.z *= 0.4;
          this.shake = 0.35;
          this.scenery.impact(R);
          this.sfx.noise(0.18, 0.5, 300);
          this.sfx.tone('sine', 110, 50, 0.2, 0.25);
          buzz(40);
          for (let i = 0; i < 10; i++) {
            const a = Math.random() * Math.PI * 2;
            this.fx.emit({ pos: new V3(R.x, 0.05, R.z), vel: new V3(Math.cos(a) * 2.5, rand(0.5, 1.5), Math.sin(a) * 2.5), life: 0.5, size: 0.1, drag: 4, grav: 3, color: '#e9ebf1' });
          }
        } else {
          ch.vel.set(0, 0, 0);
          ch.mode = 'dead';
          ch.deadT = 0;
        }
      }
    } else if (ch.mode === 'dead') {
      ch.th = Math.min(Math.PI / 2, ch.th + 3 * h);
      ch.qTilt.setFromAxisAngle(ch.axis, ch.th);
      R.y = Math.max(R.y, 0.3 * Math.sin(ch.th));
      ch.deadT += h;
      if (ch.deadT > 0.9 && this.state === 'play') this.gameOver();
    }
  }

  private hideAim() {
    for (const d of this.aimDots) d.visible = false;
    this.aimRing.visible = false;
  }

  /** Volt: draw the predicted arc and landing point while charging. */
  private updateAim() {
    const ch = this.ch;
    if (ch.mode !== 'charge' || (this.sk.aimJumps <= 0 && this.buff?.id !== 'aim')) {
      this.hideAim();
      return;
    }
    const from = this.rig.root.position;
    const dist = this.chargeDist();
    const dir = this.jumpDir(from);
    const T = clamp(0.4 + dist * 0.034, 0.42, 0.72);
    const vy = (H - from.y + 0.5 * G * T * T) / T;
    const n = this.aimDots.length;
    this.aimDots.forEach((d, i) => {
      const tt = (T * (i + 1)) / (n + 1);
      d.visible = true;
      d.position.set(from.x + dir.x * dist * (tt / T), from.y + 0.5 + vy * tt - 0.5 * G * tt * tt, from.z + dir.z * dist * (tt / T));
      d.material.opacity = 0.35 + 0.6 * (i / n);
    });
    this.aimRing.visible = true;
    this.aimRing.position.set(from.x + dir.x * dist, H + 0.04, from.z + dir.z * dist);
    const pulse = 1 + 0.15 * Math.sin(this.time * 12);
    this.aimRing.scale.set(pulse, 1, pulse);
  }

  // ---------- per-frame visuals ----------
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.tick(dt);
  };

  /** Advances the game by dt seconds and renders one frame (also used by the debug hook). */
  tick(dt: number) {
    this.time += dt;
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n; i++) this.step(dt / n);

    const ch = this.ch;
    const { root, sq } = this.rig;
    const model = this.model;

    // squash & stretch with volume preservation
    let s = clamp(ch.s, 0.42, 1.6);
    if (ch.mode === 'idle') s += 0.014 * Math.sin(this.time * 3.3);
    const sx = 1 / Math.sqrt(s);
    sq.scale.set(sx, s, sx);
    const k = ch.mode === 'charge' ? Math.min(ch.holdT / MAX_HOLD, 1) : 0;
    if (k > 0.7) {
      const a = ((k - 0.7) / 0.3) * 0.035;
      sq.position.set(rand(-a, a), 0, rand(-a, a));
    } else sq.position.set(0, 0, 0);
    this.qFace.setFromAxisAngle(UP, ch.faceY);
    root.quaternion.copy(ch.qTilt).multiply(this.qFace);

    // secondary motion: springs driven by the body's acceleration
    const R = root.position;
    const vel = new V3().copy(R).sub(ch.prevPos).divideScalar(Math.max(dt, 1e-4));
    const acc = vel.clone().sub(ch.prevVel).divideScalar(Math.max(dt, 1e-4));
    ch.prevPos.copy(R);
    ch.prevVel.copy(vel);
    if (acc.length() > 400) acc.setLength(400);
    acc.applyAxisAngle(UP, -ch.faceY);
    const sqA = -ch.sv * 4;
    ch.tvx += (-110 * ch.tx - 7 * ch.tvx - acc.x * 0.02 + (k > 0.7 ? rand(-30, 30) * k : 0)) * dt;
    ch.tx = clamp(ch.tx + ch.tvx * dt, -1, 1);
    ch.tvz += (-110 * ch.tz - 7 * ch.tvz - acc.z * 0.02 + (acc.y + sqA) * 0.012) * dt;
    ch.tz = clamp(ch.tz + ch.tvz * dt, -1, 1);
    applyWobble(model, ch.tx, ch.tz);

    // eyes: blink, squint while straining, closed when knocked out
    ch.blink -= dt;
    let ey = 1;
    if (ch.blink < 0) {
      ey = 0.1;
      if (ch.blink < -0.11) ch.blink = rand(2, 4.5);
    }
    if (ch.mode === 'charge') ey = Math.min(ey, 1 - 0.75 * smooth(Math.min(1, k * 1.6)));
    if (ch.mode === 'fall' || ch.mode === 'dead' || ch.mode === 'topple') ey = 0.12;
    for (const e of model.eyes) e.scale.y = ey * (e.userData.sy ?? 1);
    model.tick?.(this.time, k);

    // charge particles converging on the character
    if (ch.mode === 'charge' && ch.on) {
      this.emitAcc += dt * (18 + 50 * k);
      while (this.emitAcc > 1) {
        this.emitAcc--;
        const a = Math.random() * Math.PI * 2;
        const r = rand(1.3, 2.2);
        const life = rand(0.38, 0.55);
        const top = topY(ch.on);
        const p0 = new V3(R.x + Math.cos(a) * r, top + rand(0.05, 1.3), R.z + Math.sin(a) * r);
        const tgt = new V3(R.x, top + 0.35, R.z);
        this.fx.emit({ pos: p0, vel: tgt.sub(p0).divideScalar(life), life, size: rand(0.035, 0.07), mode: 'in', color: Math.random() < 0.25 ? this.def.accent : '#ffffff' });
      }
    }
    this.updateAim();

    // platforms squash with their spring (bulging a little, like the character), crumble shakes, then collapses
    let crumbleOn: Platform | null = null;
    for (const p of this.plats) {
      const ps = clamp(p.s, 0.5, 1.5);
      const bulge = 1 + (1 / Math.sqrt(ps) - 1) * 0.6;
      if (p.gone) {
        p.collapseT += dt;
        const k = Math.min(1, p.collapseT / 0.4);
        p.body.scale.set(bulge * (1 + 0.15 * k), Math.max(0.001, ps * (1 - k)), bulge * (1 + 0.15 * k));
        if (k >= 1) p.group.visible = false;
        continue;
      }
      p.body.scale.set(bulge, ps, bulge);
      if (p.crumbleT !== null) {
        const k = p.crumbleT / CRUMBLE_TIME;
        const a = 0.012 + 0.05 * k * k;
        p.body.position.set(rand(-a, a), 0, rand(-a, a));
        if (Math.random() < dt * (4 + 20 * k)) {
          this.fx.emit({
            pos: new V3(p.x + rand(-0.6, 0.6), rand(0.2, 0.9), p.z + rand(-0.6, 0.6)),
            vel: new V3(rand(-0.4, 0.4), rand(0, 0.6), rand(-0.4, 0.4)), life: 0.6, size: rand(0.04, 0.08), grav: 8, color: '#a77b52',
          });
        }
        if (ch.on === p) crumbleOn = p;
      }
      if (p.trap === 'mud' && p.emblem) {
        p.emblem.children.forEach((b, i) => b.scale.setScalar(0.7 + 0.35 * Math.max(0, Math.sin(this.time * 2.2 + i * 1.9))));
      }
    }
    if (crumbleOn && crumbleOn.crumbleT !== null && this.state === 'play') {
      const left = Math.max(0, CRUMBLE_TIME - crumbleOn.crumbleT);
      this.crumbleTag.set(left.toFixed(1));
      this.crumbleTag.place(new V3(crumbleOn.x, topY(crumbleOn) + 1.75, crumbleOn.z), this.camera, 1, 1 + 0.12 * Math.max(0, Math.sin(this.time * 14)) * (1 - left / CRUMBLE_TIME));
    } else this.crumbleTag.hide();

    // ice skid sparkles
    if (ch.slide.lengthSq() > 0.05 && ch.on && Math.random() < dt * 40) {
      this.fx.emit({ pos: new V3(R.x, topY(ch.on) + 0.05, R.z), vel: new V3(rand(-0.6, 0.6), rand(0.3, 1), rand(-0.6, 0.6)), life: 0.4, size: 0.05, drag: 3, grav: 4, color: '#e3f6ff' });
    }

    // rabbit chase and the timed skill it rewards
    if (this.state === 'play') {
      this.rabbit.update(dt, this.time, this.camera, R);
      if (this.escapeT >= 0 && this.rabbit.chasing && ch.mode === 'idle') {
        this.escapeT -= dt;
        if (this.escapeT < 0) this.escapeRabbit();
      }
      if (this.buff) {
        this.buff.t -= dt;
        if (this.buff.t <= 0) {
          this.buff = null;
          this.fx.floatText('限时技能结束', R.clone().add(new V3(0, 2.2, 0)), 'small');
          this.emitHud();
        } else if (Math.ceil(this.buff.t) !== this.buffShown) {
          this.buffShown = Math.ceil(this.buff.t);
          this.emitHud();
        }
      }
    }

    // special platform idle animation
    for (const p of this.plats) {
      if (p.special === 'star' && p.emblem && !p.used) p.emblem.rotation.y += dt * 1.4;
      if (p.special === 'energy' && p.glow && !p.used) {
        const pr = p === ch.on && ch.mode === 'idle' ? p.energyT / 1.5 : 0;
        p.glow.material.opacity = 0.6 + 0.35 * Math.sin(this.time * 5);
        if (pr > 0) {
          const sc = 1 + 0.25 * pr;
          p.glow.scale.set(sc, sc, sc);
          p.glow.material.color.setHSL(lerp(0.52, 0.38, pr), 1, 0.6);
        } else p.glow.scale.set(1, 1, 1);
      }
      if (p.flyT !== null && p.emblem) {
        p.flyT += dt;
        const t = p.flyT;
        p.emblem.position.y = H + 0.05 + t * 4.5 - t * t * 3;
        p.emblem.rotation.x += dt * 10;
        p.emblem.scale.setScalar(Math.max(0.001, 1 - t * 1.4));
        if (t > 0.7) {
          p.body.remove(p.emblem);
          p.emblem = null;
        }
      }
    }
    if (this.luckRing) this.luckRing.material.opacity = 0.55 + 0.35 * Math.sin(this.time * 6);

    this.fx.update(dt);

    // camera follows the midpoint between the two platforms
    const tx = (this.cur.x + this.next.x) / 2;
    const tz = (this.cur.z + this.next.z) / 2;
    const f = 1 - Math.exp(-5 * dt); // settles in roughly 0.4 s
    this.focus.x += (tx - this.focus.x) * f;
    this.focus.z += (tz - this.focus.z) * f;
    this.shake *= Math.exp(-6 * dt);
    this.look.set(this.focus.x + rand(-this.shake, this.shake) * 0.5, 1.3, this.focus.z + rand(-this.shake, this.shake) * 0.5);
    // zoom out a little when a long gap would push a platform off the side of a narrow screen
    const sep = Math.abs(this.next.x - this.cur.x + (this.next.z - this.cur.z)) / Math.SQRT2; // spread along screen-right (1,0,1)/√2
    const needHalf = sep / 2 + 1.5;
    const zt = Math.min(1, this.camera.right / needHalf);
    this.zoom += (zt - this.zoom) * f;
    if (Math.abs(this.camera.zoom - this.zoom) > 1e-4) {
      this.camera.zoom = this.zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(this.look).add(CAM_OFF);
    this.camera.lookAt(this.look);
    this.sun.position.copy(this.look).add(SUN_OFF);
    this.sun.target.position.copy(this.look);
    this.ground.position.set(this.focus.x, 0, this.focus.z);

    // biome sky, lighting, props, ambient particles
    this.scenery.update(dt, this.time, this.focus, this.cur, this.next);

    this.renderer.render(this.scene, this.camera);
  }

  /** Debug: start a rabbit chase on the current next platform. */
  debugRabbit() {
    if (this.state === 'play' && this.rabbit.phase === 'off') this.startChase(this.next, this.next.dir);
  }

  /** Debug: jump the score (and scenery) to a value. */
  debugSetScore(n: number) {
    this.score = n;
    this.scenery.setScore(n);
    this.emitHud();
  }

  /** Debug snapshot used by the ?debug test hook. */
  debugState() {
    return {
      mode: this.ch.mode, score: this.score, combo: this.combo, luck: this.luck, sk: { ...this.sk },
      pos: this.rig.root.position.toArray().map((v) => +v.toFixed(2)),
      next: [this.next.x, this.next.z], nextSp: this.next.special, half: [half(this.cur, this.next.dir), half(this.next, this.next.dir)],
      curTrap: this.cur.trap, nextTrap: this.next.trap, rabbit: { phase: this.rabbit.phase, left: this.rabbit.jumpsLeft, need: this.rabbit.need },
      buff: this.buff, zoom: +this.zoom.toFixed(3),
    };
  }
}
