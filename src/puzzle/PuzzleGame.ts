import * as THREE from 'three';
import { BODY_R, CAM_OFF, G, MIN_DIST, MIN_HOLD, SPEED, SUN_OFF, UP } from '../game/constants';
import { clamp, rand, smooth } from '../game/util';
import { Sfx, buzz } from '../game/audio';
import { Effects } from '../game/effects';
import { CharacterRig, type RigBody } from '../game/rig';
import { getCharacter } from '../game/characters';
import { DIR_VEC, type Dir, type LevelDef, type LevelView, type PortalDef } from './types';
import { World, closest, contains, edgeDist, outward, portalHit, type Solid } from './world';
import { disposeTree } from './build';

const V3 = THREE.Vector3;
type Vec3 = THREE.Vector3;

/** Longest jump in puzzle levels (keeps puzzles from being skipped in one leap). */
export const PZ_REACH = 5;
/** Seconds of holding for a full charge: same rate as the endless mode, just capped sooner. */
const PZ_HOLD = (PZ_REACH - MIN_DIST) / SPEED;
/** Highest step up a jump can land on. */
const CLIMB = 1.25;
const GRACE = 0.06;
const WOBBLE = 0.16;
const TEETER = 0.4;
const DEATH_Y = -1.6;
/** Body centre above the feet (used for portals and stars). */
const BODY_C = 0.45;
const STAR_R = 0.55;
/** How close the body may get to a wall before it bonks. */
const WALL_R = 0.18;
const TURN_TIME = 0.9;
const INTRO_TIME = 3.6;
const WIN_TIME = 4.6;

type Mode = 'intro' | 'idle' | 'charge' | 'turn' | 'fly' | 'topple' | 'dead' | 'won' | 'lost';
export type PzPhase = 'intro' | 'play' | 'won' | 'lost';

export interface PzHud {
  title: string;
  stars: boolean[];
  lives: number;
  maxLives: number;
  dir: Dir;
  canRotate: boolean;
  busy: boolean;
  hint: string;
  hintId: number;
  phase: PzPhase;
}
export interface PzResult {
  cleared: boolean;
  stars: boolean[];
  time: number;
  lives: number;
}
export interface PzCallbacks {
  onHud(h: PzHud): void;
  onEnd(r: PzResult): void;
}

interface Seg {
  p0: Vec3;
  v: Vec3;
  t: number;
  /** knocked out of the jump: no flip, tumbling */
  bonked: boolean;
}

/**
 * Puzzle mode engine: a hand-built level with rotating architecture, illusion bridges and portals.
 * The character, squash and charge feel are shared with the endless game (CharacterRig + same charge formula).
 */
export class PuzzleGame {
  private host: HTMLElement;
  private cb: PzCallbacks;
  private level: LevelDef;
  private world: World;
  private view: LevelView;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private shadowPlane: THREE.Mesh;
  private fx: Effects;
  private sfx = new Sfx();
  private rig: CharacterRig;
  private accent: string;
  private glow: HTMLDivElement;

  private rotorGroups = new Map<string, THREE.Group>();
  private dips = new Map<string, { y: number; v: number }>();
  private arrow: THREE.Group;

  private mode: Mode = 'intro';
  private dir: Dir;
  private on: string | null = null;
  private body: RigBody = { s: 1, sv: 0, faceY: 0, qTilt: new THREE.Quaternion(), landBounce: false };
  private faceT = 0;
  private holdT = 0;
  private holdReal = 0;
  private seg: Seg | null = null;
  private flipAxis = new V3(1, 0, 0);
  private flipT = 0;
  private flipDur = 0.5;
  private tumble = 0;
  private tumbleAxis = new V3(1, 0, 0);
  private topple = { piv: new V3(), p0: new V3(), axis: new V3(), th: 0, om: 0, n: new V3() };
  private teeterT = 0;
  private teeterN = new V3();
  private turnAnim: { rotor: string; from: number; to: number; t: number; clicks: number } | null = null;
  private lives: number;
  private got: boolean[];
  private lastStable: string;
  private reached = new Set<string>();
  private seenHints = new Set<string>();
  private hint = '';
  private hintId = 0;
  private playTime = 0;
  private introT = 0;
  private deadT = 0;
  private winT = -1;
  private ended = false;

  private focus = new V3();
  private zoom = 1;
  private shake = 0;
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private off: (() => void)[] = [];
  private hudKey = '';

  constructor(host: HTMLElement, fxLayer: HTMLElement, level: LevelDef, charId: string, cb: PzCallbacks) {
    this.host = host;
    this.cb = cb;
    this.level = level;
    this.world = new World(level);
    this.dir = level.start.dir;
    this.lives = level.lives;
    this.got = level.stars.map(() => false);
    this.lastStable = level.start.block;
    this.accent = getCharacter(charId).accent;

    host.style.background = level.sky;
    this.glow = document.createElement('div');
    this.glow.className = 'pz-glow';
    this.glow.style.background = level.skyWin;
    host.appendChild(this.glow);

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(r.domElement);

    const s = this.scene;
    const L = level.light;
    this.hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemiI);
    s.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(L.sun, L.sunI));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    s.add(sun, sun.target);
    this.shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.1 }));
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.position.y = -1.7;
    this.shadowPlane.receiveShadow = true;
    s.add(this.shadowPlane);

    // the level's scene
    this.view = level.build();
    for (const rd of level.rotors) {
      const g = new THREE.Group();
      g.position.set(rd.x, 0, rd.z);
      for (const o of this.view.rotorDecor[rd.id] ?? []) g.add(o);
      s.add(g);
      this.rotorGroups.set(rd.id, g);
    }
    for (const b of level.blocks) {
      const o = this.view.blocks[b.id];
      this.dips.set(b.id, { y: 0, v: 0 });
      if (!o) continue;
      o.position.set(b.x, b.top, b.z);
      (b.rotor ? this.rotorGroups.get(b.rotor)! : s).add(o);
    }
    for (const o of this.view.world) s.add(o);
    this.view.stars.forEach((o, i) => {
      const st = level.stars[i];
      o.position.set(st.x, st.y, st.z);
      s.add(o);
    });
    for (const b of level.blocks) if (b.solidWhen) this.view.illusion?.(b.id, this.world.solidNow(b), true);

    this.arrow = this.makeArrow();
    s.add(this.arrow);

    this.rig = new CharacterRig(s, charId);
    this.fx = new Effects(s, this.camera, fxLayer);
    this.bindInput();
    this.resize();
    this.placeAtStart();
    const f = level.intro.from;
    this.focus.set(f[0], f[1], f[2]);
    this.zoom = level.intro.zoom;
    this.raf = requestAnimationFrame(this.frame);
    this.emitHud();
  }

  // ---------- public API ----------
  setDir(d: Dir) {
    if (this.mode === 'charge' || this.mode === 'fly' || this.mode === 'won' || this.mode === 'lost') return;
    if (this.dir === d) return;
    this.dir = d;
    this.faceT = this.faceFor(d);
    this.sfx.init();
    this.sfx.tone('sine', 660, 0, 0.06, 0.05);
    this.emitHud();
  }

  /** The 「转动」 button. */
  rotate() {
    if (this.mode !== 'idle' || !this.on) return;
    const c = this.world.def(this.on).control;
    if (!c) return;
    this.sfx.init();
    const from = this.world.turns(c);
    this.turnAnim = { rotor: c, from, to: from + 1, t: 0, clicks: 0 };
    this.mode = 'turn';
    this.view.rotate?.(c, from, from + 1, TURN_TIME);
    this.emitHud();
  }

  /** Start the level over from the beginning. */
  restart() {
    this.sfx.chargeStop();
    this.world.reset();
    for (const [id, g] of this.rotorGroups) g.rotation.y = this.world.turns(id) * (Math.PI / 2);
    for (const b of this.level.blocks) if (b.solidWhen) this.view.illusion?.(b.id, this.world.solidNow(b), true);
    this.view.reset?.();
    this.view.stars.forEach((o) => (o.visible = true));
    this.fx.clear();
    this.lives = this.level.lives;
    this.got = this.level.stars.map(() => false);
    this.lastStable = this.level.start.block;
    this.reached.clear();
    this.seenHints.clear();
    this.playTime = 0;
    this.winT = -1;
    this.ended = false;
    this.turnAnim = null;
    this.glow.style.opacity = '0';
    this.dir = this.level.start.dir;
    this.placeAtStart();
    this.mode = 'idle';
    this.showHint('start');
    this.emitHud();
  }

  skipIntro() {
    if (this.mode !== 'intro') return;
    this.introT = INTRO_TIME;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.off.forEach((f) => f());
    this.view.dispose?.();
    // effects first: their particle geometry is shared with the endless game
    this.fx.dispose();
    this.rig.dispose(this.scene);
    for (const o of [...this.scene.children]) disposeTree(o);
    this.sfx.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.glow.remove();
  }

  // ---------- setup ----------
  private makeArrow() {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
    const s = new THREE.Shape();
    s.moveTo(0, 0.2);
    s.lineTo(0.17, -0.02);
    s.lineTo(0.06, -0.02);
    s.lineTo(0.06, -0.18);
    s.lineTo(-0.06, -0.18);
    s.lineTo(-0.06, -0.02);
    s.lineTo(-0.17, -0.02);
    s.closePath();
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(-Math.PI / 2);
    const a = new THREE.Mesh(geo, m);
    a.position.z = -0.86;
    a.scale.setScalar(1.35);
    g.add(a);
    g.renderOrder = 2;
    return g;
  }

  private faceFor(d: Dir) {
    const [dx, dz] = DIR_VEC[d];
    return Math.atan2(dx - 0.8, dz + 0.8);
  }

  private placeAtStart() {
    const s = this.world.get(this.level.start.block);
    this.on = s.def.id;
    this.rig.root.position.set(s.x, s.top, s.z);
    this.rig.root.visible = true;
    this.seg = null;
    this.holdT = 0;
    this.teeterT = 0;
    this.tumble = 0;
    this.body.qTilt.identity();
    this.body.s = 1;
    this.body.sv = 0;
    this.rig.flip.quaternion.identity();
    this.faceT = this.faceFor(this.dir);
    this.body.faceY = this.faceT;
    this.rig.settle();
    this.reached.add(s.def.id);
  }

  private resize = () => {
    const w = this.host.clientWidth || innerWidth;
    const h = this.host.clientHeight || innerHeight;
    const a = w / h;
    const vh = a < 0.8 ? 14.5 : 11.5;
    const c = this.camera;
    c.left = (-vh * a) / 2;
    c.right = (vh * a) / 2;
    c.top = vh / 2;
    c.bottom = -vh / 2;
    c.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindInput() {
    const isUi = (e: Event) => !!(e.target as Element | null)?.closest?.('[data-ui], button, a, input, select, textarea');
    const down = (e: PointerEvent) => {
      if (isUi(e) || e.button > 0) return;
      this.press();
    };
    const up = () => this.release();
    const KEYS: Record<string, Dir> = { ArrowRight: 0, KeyD: 0, ArrowUp: 1, KeyW: 1, ArrowLeft: 2, KeyA: 2, ArrowDown: 3, KeyS: 3 };
    const kd = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.press();
      } else if (e.code in KEYS) {
        e.preventDefault();
        this.setDir(KEYS[e.code]);
      } else if (e.code === 'KeyE' || e.code === 'Enter') this.rotate();
    };
    const ku = (e: KeyboardEvent) => {
      if (e.code === 'Space') this.release();
    };
    addEventListener('pointerdown', down);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', up);
    addEventListener('keydown', kd);
    addEventListener('keyup', ku);
    addEventListener('resize', this.resize);
    this.off.push(() => {
      removeEventListener('pointerdown', down);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('blur', up);
      removeEventListener('keydown', kd);
      removeEventListener('keyup', ku);
      removeEventListener('resize', this.resize);
    });
  }

  // ---------- hud ----------
  private emitHud() {
    const def = this.on ? this.world.def(this.on) : null;
    const h: PzHud = {
      title: `第${'一二三四五六七八九十'[this.level.num - 1] ?? this.level.num}关 · ${this.level.name}`,
      stars: [...this.got],
      lives: this.lives,
      maxLives: this.level.lives,
      dir: this.dir,
      canRotate: !!def?.control && (this.mode === 'idle' || this.mode === 'turn'),
      busy: this.mode === 'turn',
      hint: this.hint,
      hintId: this.hintId,
      phase: this.mode === 'intro' ? 'intro' : this.mode === 'won' ? 'won' : this.mode === 'lost' ? 'lost' : 'play',
    };
    const key = JSON.stringify(h);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.cb.onHud(h);
  }

  private showHint(on: string, force = false) {
    const h = this.level.hints.find((x) => x.on === on);
    if (!h || (!force && this.seenHints.has(on))) return;
    this.seenHints.add(on);
    this.hint = h.text;
    this.hintId++;
  }

  // ---------- input ----------
  private press() {
    if (this.mode === 'intro') {
      this.skipIntro();
      return;
    }
    if (this.mode !== 'idle' || !this.on) return;
    this.sfx.init();
    this.mode = 'charge';
    this.holdT = 0;
    this.holdReal = 0;
    this.sfx.chargeStart(PZ_HOLD);
  }

  private release() {
    if (this.mode !== 'charge') return;
    this.sfx.chargeStop();
    if (this.holdReal < MIN_HOLD) {
      this.mode = 'idle';
      this.holdT = 0;
      return;
    }
    this.jump(MIN_DIST + Math.min(this.holdT, PZ_HOLD) * SPEED);
  }

  private jump(dist: number) {
    if (!this.on) return;
    const R = this.rig.root.position;
    const from = this.world.get(this.on);
    R.y = from.top; // take off from the resting top, not the pressed-down one
    const [dx, dz] = DIR_VEC[this.dir];
    const tx = R.x + dx * dist;
    const tz = R.z + dz * dist;
    // aim the arc at the height of whatever is under the landing point (if it isn't too high to reach)
    let landY = R.y;
    let best = -Infinity;
    for (const s of this.world.solids()) {
      if (s.top <= R.y + CLIMB + 1e-6 && s.top > best && contains(s, tx, tz, BODY_R)) best = s.top;
    }
    if (best > -Infinity) landY = best;
    const T = clamp(0.4 + dist * 0.034, 0.42, 0.72);
    const vy = (landY - R.y + 0.5 * G * T * T) / T;
    this.seg = { p0: R.clone(), v: new V3((dx * dist) / T, vy, (dz * dist) / T), t: 0, bonked: false };
    this.flipT = 0;
    this.flipDur = T;
    const dl = new V3(dx, 0, dz).applyAxisAngle(UP, -this.body.faceY);
    this.flipAxis.crossVectors(UP, dl).normalize();
    const dip = this.dips.get(this.on)!;
    dip.v += 1.6;
    this.on = null;
    this.mode = 'fly';
    this.body.sv += 5.5;
    this.teeterT = 0;
    this.body.qTilt.identity();
    this.sfx.tone('sine', 240, 640, 0.16, 0.16);
    this.sfx.noise(0.07, 0.12, 1800);
    this.emitHud();
  }

  // ---------- physics ----------
  private step(h: number) {
    const R = this.rig.root.position;
    const charging = this.mode === 'charge' && this.on;
    const k = charging ? Math.min(this.holdT / PZ_HOLD, 1) : 0;
    const e = 1 - (1 - k) ** 2.2;

    // islands bob when pressed or landed on
    for (const [id, d] of this.dips) {
      if (charging && id === this.on) {
        const py = d.y;
        d.y += (-0.12 * e - d.y) * Math.min(1, 20 * h);
        d.v = (d.y - py) / h;
      } else {
        d.v += (-170 * d.y - 9 * d.v) * h;
        d.y += d.v * h;
      }
    }
    CharacterRig.stepSquash(this.body, h, charging ? e : null);
    if (this.mode === 'charge') {
      this.holdT += h;
      this.holdReal += h;
    }

    switch (this.mode) {
      case 'intro':
        this.introT += h;
        if (this.introT >= INTRO_TIME) {
          this.mode = 'idle';
          this.showHint('start');
          this.emitHud();
        }
        break;
      case 'charge':
      case 'idle':
      case 'turn':
      case 'won': {
        if (this.on) {
          const s = this.world.get(this.on);
          R.y = s.top + this.dips.get(this.on)!.y;
        }
        let d = this.faceT - this.body.faceY;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        if (this.mode !== 'charge') this.body.faceY += d * Math.min(1, 8 * h);
        if (this.teeterT > 0) {
          this.teeterT = Math.max(0, this.teeterT - h);
          const kk = 1 - this.teeterT / TEETER;
          const ang = 0.34 * Math.sin(kk * Math.PI * 3) * (1 - kk);
          this.body.qTilt.setFromAxisAngle(new V3().crossVectors(UP, this.teeterN).normalize(), ang);
          if (this.teeterT === 0) this.body.qTilt.identity();
        }
        if (this.mode === 'turn') this.stepTurn(h);
        if (this.mode === 'won') this.stepWin(h);
        else if (this.mode !== 'turn') this.playTime += h;
        break;
      }
      case 'fly':
        this.playTime += h;
        this.stepFly(h);
        break;
      case 'topple': {
        this.playTime += h;
        const t = this.topple;
        t.om += 20 * Math.sin(t.th + 0.2) * h;
        t.th += t.om * h;
        R.copy(t.p0).sub(t.piv).applyAxisAngle(t.axis, t.th).add(t.piv);
        this.body.qTilt.setFromAxisAngle(t.axis, t.th);
        if (t.th > 1.05) {
          this.mode = 'fly';
          this.tumble = t.th;
          this.tumbleAxis.copy(t.axis);
          this.seg = { p0: R.clone(), v: t.n.clone().multiplyScalar(1.4).setY(-1.5), t: 0, bonked: true };
        }
        break;
      }
      case 'dead':
        this.deadT += h;
        if (this.deadT > 1.2) {
          if (this.lives > 0) this.respawn();
          else if (!this.ended) {
            this.ended = true;
            this.mode = 'lost';
            this.emitHud();
            this.cb.onEnd({ cleared: false, stars: [...this.got], time: this.playTime, lives: 0 });
          }
        }
        break;
      case 'lost':
        break;
    }
  }

  private stepTurn(h: number) {
    const a = this.turnAnim!;
    a.t += h;
    const p = Math.min(1, a.t / TURN_TIME);
    // a wind-up ratchet: three clicks, each a quick eased notch
    const n = 3;
    const i = Math.min(n - 1, Math.floor(p * n));
    if (i >= a.clicks && p < 1) {
      a.clicks = i + 1;
      this.sfx.noise(0.05, 0.25, 2600, 'highpass');
      this.sfx.tone('square', 1300, 800, 0.05, 0.04);
      this.shake = Math.max(this.shake, 0.08);
    }
    const frac = p * n - i;
    const q = p >= 1 ? 1 : (i + smooth(Math.min(1, frac * 1.6))) / n;
    const g = this.rotorGroups.get(a.rotor)!;
    g.rotation.y = (a.from + q) * (Math.PI / 2);
    if (p >= 1) {
      this.world.setTurns(a.rotor, a.to);
      g.rotation.y = a.to * (Math.PI / 2);
      this.turnAnim = null;
      this.mode = 'idle';
      this.sfx.tone('sine', 140, 70, 0.25, 0.2);
      this.sfx.noise(0.2, 0.25, 500);
      this.shake = 0.18;
      buzz(20);
      this.showHint('rotate');
      for (const b of this.level.blocks) {
        if (b.solidWhen?.rotor !== a.rotor) continue;
        const was = this.world.solidNow(b);
        // solidNow already reflects the new turn; compare against the previous one
        const wasBefore = ((a.from % 4) + 4) % 4 === b.solidWhen.k;
        if (was !== wasBefore) {
          this.view.illusion?.(b.id, was, false);
          const s = this.world.get(b.id);
          if (was) {
            this.fx.burst(new V3(s.x, s.top + 0.3, s.z), ['#ffe08a', '#ffffff', '#ffd34d'], 30);
            [784, 988, 1319, 1568].forEach((f, j) => this.sfx.tone('triangle', f, 0, 0.5, 0.07, j * 0.08));
            this.showHint('illusion');
          } else this.sfx.tone('sine', 880, 440, 0.3, 0.05);
        }
      }
      this.emitHud();
    }
  }

  private stepFly(h: number) {
    const sg = this.seg!;
    const R = this.rig.root.position;
    const prev = R.clone();
    sg.t += h;
    const t = sg.t;
    R.set(sg.p0.x + sg.v.x * t, sg.p0.y + sg.v.y * t - 0.5 * G * t * t, sg.p0.z + sg.v.z * t);
    const vy = sg.v.y - G * t;

    if (sg.bonked) {
      this.tumble = Math.min(Math.PI / 2, this.tumble + 4 * h);
      this.body.qTilt.setFromAxisAngle(this.tumbleAxis, this.tumble);
    } else {
      this.flipT += h;
      const kk = clamp((this.flipT / this.flipDur - 0.06) / 0.8, 0, 1);
      this.rig.flip.quaternion.setFromAxisAngle(this.flipAxis, Math.PI * 2 * smooth(kk));
    }

    // portals: the body's centre crossing a ring's front
    const ca = prev.clone().setY(prev.y + BODY_C);
    const cb = R.clone().setY(R.y + BODY_C);
    for (const p of this.level.portals) {
      const hit = portalHit(p, ca, cb, p.r);
      if (hit) {
        this.teleport(p, hit, new V3(sg.v.x, vy, sg.v.z));
        return;
      }
    }

    // star sand
    this.level.stars.forEach((st, i) => {
      if (this.got[i]) return;
      if (Math.hypot(cb.x - st.x, cb.y - st.y, cb.z - st.z) < STAR_R) this.collectStar(i);
    });

    const solids = this.world.solids();
    // landing: crossing a top surface on the way down
    if (vy <= 0) {
      let hit: Solid | null = null;
      let edge: Solid | null = null;
      for (const s of solids) {
        if (prev.y < s.top - 1e-4 || R.y > s.top) continue;
        if (contains(s, R.x, R.z, GRACE)) {
          if (!hit || s.top > hit.top) hit = s;
        } else if (contains(s, R.x, R.z, BODY_R)) edge = s;
      }
      if (hit) return this.land(hit);
      if (edge) return this.startTopple(edge);
    }
    // walls and ceilings
    for (const s of solids) {
      if (contains(s, R.x, R.z, WALL_R) && R.y < s.top - 0.05 && R.y + 0.85 > s.bot) {
        this.bonk(s, prev, vy);
        return;
      }
    }
    if (R.y < DEATH_Y) this.die();
  }

  private teleport(p: PortalDef, hit: { side: number; up: number }, v: Vec3) {
    const q = this.level.portals.find((x) => x.id === p.to)!;
    const ang = (n: readonly [number, number]) => Math.atan2(-n[1], n[0]);
    const a = ang(q.n) - ang([-p.n[0], -p.n[1]]);
    // offset inside the ring plane: sideways along the ring's local "right" (perpendicular to n), and up
    const side = new V3(-p.n[1], 0, p.n[0]).multiplyScalar(hit.side).applyAxisAngle(UP, a);
    const c = new V3(q.x, q.y + hit.up, q.z).add(side).add(new V3(q.n[0], 0, q.n[1]).multiplyScalar(0.05));
    const nv = v.applyAxisAngle(UP, a);
    const R = this.rig.root.position;
    const at = R.clone().setY(R.y + BODY_C);
    R.set(c.x, c.y - BODY_C, c.z);
    this.seg = { p0: R.clone(), v: nv, t: 0, bonked: false };
    this.rig.settle();
    this.fx.burst(at, ['#7ff3e8', '#ffffff', '#3fd6c6'], 22);
    this.fx.burst(c, ['#ffb3a6', '#ffffff', '#ff7a6b'], 22);
    this.sfx.tone('sine', 300, 1400, 0.35, 0.12);
    this.sfx.noise(0.3, 0.18, 2500, 'highpass');
    buzz(15);
  }

  private collectStar(i: number) {
    this.got[i] = true;
    const st = this.level.stars[i];
    const o = this.view.stars[i];
    if (o) o.visible = false;
    const at = new V3(st.x, st.y, st.z);
    this.fx.burst(at, ['#ffd34d', '#fff2b0', '#ffffff'], 26);
    this.fx.floatText(`星砂 ${this.got.filter(Boolean).length}/${this.got.length}`, at.clone().add(new V3(0, 0.9, 0)), 'small');
    [1175, 1568, 2093].forEach((f, j) => this.sfx.tone('triangle', f, 0, 0.3, 0.08, j * 0.07));
    buzz(12);
    this.emitHud();
  }

  private land(s: Solid) {
    const R = this.rig.root.position;
    const id = s.def.id;
    const wasTumbling = this.seg?.bonked;
    this.mode = 'idle';
    this.on = id;
    this.seg = null;
    R.y = s.top;
    this.rig.flip.quaternion.identity();
    this.body.qTilt.identity();
    this.tumble = 0;
    this.body.sv = -7.5;
    this.dips.get(id)!.v -= 1.4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2);
      const sp = rand(2, 3.4);
      this.fx.emit({
        pos: new V3(R.x + Math.cos(a) * 0.25, s.top + 0.05, R.z + Math.sin(a) * 0.25),
        vel: new V3(Math.cos(a) * sp, rand(0.6, 1.6), Math.sin(a) * sp), life: rand(0.35, 0.55), size: rand(0.06, 0.11), drag: 5, grav: 4,
      });
    }
    this.sfx.noise(0.12, 0.35, 420);
    this.sfx.tone('sine', 150, 70, 0.14, 0.22);
    buzz(15);
    if (wasTumbling) this.fx.floatText('晕…', R.clone().add(new V3(0, 1.6, 0)), 'small');
    const ed = edgeDist(s, R.x, R.z);
    if (ed < WOBBLE) {
      this.teeterT = TEETER;
      this.teeterN.copy(outward(s, R.x, R.z));
      this.fx.floatText('好险！', R.clone().add(new V3(0, 2, 0)), 'small');
      this.sfx.tone('triangle', 520, 380, 0.18, 0.06);
    }
    this.lastStable = id;
    if (!this.reached.has(id)) {
      this.reached.add(id);
      this.view.reach?.(id);
    }
    this.showHint(id);
    if (s.def.goal) this.win();
    this.emitHud();
  }

  private startTopple(s: Solid) {
    const R = this.rig.root.position;
    const c = closest(s, R.x, R.z);
    const n = new V3(R.x - c.x, 0, R.z - c.z);
    if (n.lengthSq() < 1e-6 && this.seg) n.set(this.seg.v.x, 0, this.seg.v.z);
    n.normalize();
    const t = this.topple;
    t.piv.set(c.x, s.top, c.z);
    t.p0.copy(R).setY(s.top);
    t.axis.crossVectors(UP, n).normalize();
    t.th = 0;
    t.om = 0.6;
    t.n.copy(n);
    this.mode = 'topple';
    this.seg = null;
    this.rig.flip.quaternion.identity();
    this.sfx.tone('sawtooth', 420, 90, 0.55, 0.07);
  }

  /** Hit a wall or a ceiling: stop, get pushed clear of it, and tumble down. */
  private bonk(s: Solid, prev: Vec3, vy: number) {
    const R = this.rig.root.position;
    const sg = this.seg!;
    const ceiling = prev.y + 0.85 <= s.bot + 1e-3;
    let push: Vec3;
    if (ceiling) {
      R.y = s.bot - 0.86;
      push = new V3(sg.v.x, 0, sg.v.z).multiplyScalar(0.3);
    } else {
      // out through the nearest side, just past the body's reach
      const n = outward(s, R.x, R.z);
      if (s.def.shape === 'box') {
        if (n.x) R.x = s.x + n.x * (s.hw + WALL_R + 0.01);
        else R.z = s.z + n.z * (s.hd + WALL_R + 0.01);
      } else {
        R.x = s.x + n.x * (s.r + WALL_R + 0.01);
        R.z = s.z + n.z * (s.r + WALL_R + 0.01);
      }
      push = n.multiplyScalar(0.7);
    }
    this.tumbleAxis.crossVectors(UP, push.lengthSq() > 1e-6 ? push.clone().normalize() : new V3(1, 0, 0)).normalize();
    this.tumble = 0;
    this.seg = { p0: R.clone(), v: new V3(push.x, Math.min(vy, 0), push.z), t: 0, bonked: true };
    this.rig.flip.quaternion.identity();
    if (sg.bonked) return; // already tumbling: just slide clear
    this.shake = 0.25;
    this.fx.floatText('咚！', R.clone().add(new V3(0, 1.5, 0)), 'small');
    this.sfx.tone('square', 220, 110, 0.12, 0.08);
    this.sfx.noise(0.1, 0.3, 600);
    buzz(30);
  }

  private die() {
    const R = this.rig.root.position;
    this.mode = 'dead';
    this.deadT = 0;
    this.lives--;
    this.rig.root.visible = false;
    this.seg = null;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(0.8, 2.6);
      this.fx.emit({
        pos: new V3(R.x + Math.cos(a) * 0.3, DEATH_Y + 0.2, R.z + Math.sin(a) * 0.3),
        vel: new V3(Math.cos(a) * sp, rand(1, 3), Math.sin(a) * sp), life: rand(0.6, 1), size: rand(0.12, 0.24), drag: 2.5, grav: 2, color: '#ffffff',
      });
    }
    this.fx.floatText(this.lives > 0 ? `掉进云海了 · 还剩 ${this.lives} 条命` : '没有生命了…', new V3(R.x, DEATH_Y + 1.6, R.z), 'small');
    this.sfx.noise(0.5, 0.35, 600);
    this.sfx.tone('sine', 400, 120, 0.4, 0.12);
    buzz(40);
    this.emitHud();
  }

  private respawn() {
    const s = this.world.get(this.lastStable);
    const R = this.rig.root.position;
    R.set(s.x, s.top + 2.6, s.z);
    this.rig.root.visible = true;
    this.body.qTilt.identity();
    this.tumble = 0;
    this.rig.flip.quaternion.identity();
    this.rig.settle();
    this.seg = { p0: R.clone(), v: new V3(0, 0, 0), t: 0, bonked: false };
    this.flipT = this.flipDur = 1; // no flip on the way down
    this.mode = 'fly';
    this.fx.burst(R.clone().add(new V3(0, 0.4, 0)), ['#ffffff', '#ffe08a'], 16);
    [523, 659, 784].forEach((f, j) => this.sfx.tone('triangle', f, 0, 0.2, 0.06, j * 0.06));
    this.emitHud();
  }

  private win() {
    this.mode = 'won';
    this.winT = 0;
    this.view.win?.();
    this.glow.style.opacity = '1';
    const g = this.world.solids().find((s) => s.def.goal)!;
    const at = new V3(g.x, g.top + 2.6, g.z);
    // the bell: a deep strike with inharmonic partials
    const bell: [number, number, number][] = [[196, 0.24, 3.2], [392, 0.12, 2.6], [466, 0.06, 2], [588, 0.08, 2.2], [784, 0.05, 1.6], [1175, 0.03, 1.1]];
    for (const [f, v, d] of bell) this.sfx.tone('sine', f, 0, d, v, 0.25);
    this.sfx.noise(0.15, 0.3, 1200);
    this.fx.floatText('当——', at, 'perfect', 0.3);
    this.shake = 0.3;
    buzz(60);
  }

  private stepWin(h: number) {
    this.winT += h;
    if (this.winT > 0.6 && this.winT - h <= 0.6) {
      const g = this.world.solids().find((s) => s.def.goal)!;
      for (let i = 0; i < 3; i++) this.fx.burst(new V3(g.x + rand(-1, 1), g.top + 1.5, g.z + rand(-1, 1)), ['#ffd34d', '#ffffff', '#ff9eb8', '#7ff3e8'], 30);
      [523, 659, 784, 1047, 1319].forEach((f, j) => this.sfx.tone('triangle', f, 0, 0.5, 0.07, j * 0.09));
    }
    if (this.winT >= WIN_TIME && !this.ended) {
      this.ended = true;
      this.cb.onEnd({ cleared: true, stars: [...this.got], time: this.playTime, lives: this.lives });
    }
  }

  // ---------- frame ----------
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.tick(dt);
  };

  /** Advance dt seconds and render (also driven by the debug hook). */
  tick(dt: number) {
    this.time += dt;
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n; i++) this.step(dt / n);

    const R = this.rig.root.position;
    const charging = this.mode === 'charge';
    const k = charging ? Math.min(this.holdT / PZ_HOLD, 1) : 0;
    const pose = this.mode === 'idle' || this.mode === 'turn' || this.mode === 'won' ? 'idle' : charging ? 'charge' : this.mode === 'fly' && !this.seg?.bonked ? 'air' : 'out';
    this.rig.pose(dt, this.time, this.body, { pose, k, chargeTop: charging && this.on ? this.world.get(this.on).top : null, accent: this.accent, fx: this.fx });

    // block bob offsets
    for (const b of this.level.blocks) {
      const o = this.view.blocks[b.id];
      if (o) o.position.y = b.top + this.dips.get(b.id)!.y;
    }

    // facing arrow
    const showArrow = (this.mode === 'idle' || this.mode === 'charge') && !!this.on;
    this.arrow.visible = showArrow;
    if (showArrow) {
      const [dx, dz] = DIR_VEC[this.dir];
      this.arrow.position.set(R.x, R.y + 0.025, R.z);
      this.arrow.rotation.y = Math.atan2(-dx, -dz);
      const m = (this.arrow.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.opacity = charging ? 0.35 + 0.5 * k : 0.55 + 0.3 * Math.sin(this.time * 4);
      const sc = 1 + (charging ? 0.25 * k : 0);
      this.arrow.scale.set(sc, 1, sc);
    }

    // star bobbing
    this.view.stars.forEach((o, i) => {
      o.position.y = this.level.stars[i].y + 0.08 * Math.sin(this.time * 2.2 + i);
      const spin = o.children[0];
      if (spin) spin.rotation.y += dt * 1.8;
    });

    const rotors: Record<string, number> = {};
    for (const [id, g] of this.rotorGroups) rotors[id] = g.rotation.y;
    this.view.update(dt, this.time, { on: this.on, pos: R, winT: this.winT, rotors });
    this.fx.update(dt);
    this.updateCamera(dt);
    this.emitHud();
    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(dt: number) {
    const R = this.rig.root.position;
    const c = this.camera;
    let tgt = new V3();
    let zt = 1;
    let rate = 4;
    if (this.mode === 'intro') {
      const f = this.level.intro.from;
      const p = smooth(clamp((this.introT - 0.6) / (INTRO_TIME - 1.1), 0, 1));
      tgt.set(f[0], f[1], f[2]).lerp(new V3(R.x, R.y + 0.6, R.z), p);
      zt = this.level.intro.zoom + (1 - this.level.intro.zoom) * p;
      this.focus.copy(tgt);
      this.zoom = zt;
    } else if (this.mode === 'won') {
      const o = this.level.outro;
      const k = smooth(clamp((this.winT - 0.5) / 2.2, 0, 1));
      const fit = Math.min(1, c.right / o.fit, c.top / (o.fit * 0.85));
      tgt.set(R.x, R.y + 0.6, R.z).lerp(new V3(o.at[0], o.at[1], o.at[2]), k);
      zt = 1 + (fit - 1) * k;
      rate = 6;
    } else {
      const [dx, dz] = DIR_VEC[this.dir];
      tgt.set(R.x + dx * 1.1, R.y + 0.6, R.z + dz * 1.1);
      const def = this.on ? this.world.def(this.on) : null;
      if (this.mode === 'turn' && this.turnAnim) {
        const rd = this.level.rotors.find((r) => r.id === this.turnAnim!.rotor)!;
        tgt.lerp(new V3(rd.x, 3.2, rd.z), 0.55);
        zt = 0.72;
      } else if (def?.frame && (this.mode === 'idle' || this.mode === 'charge')) {
        const a = def.frame.at;
        tgt = new V3(R.x, R.y + 0.6, R.z).lerp(new V3(a[0], a[1], a[2]), 0.5);
        zt = def.frame.zoom;
      } else if (this.mode === 'fly' && this.seg && !this.seg.bonked) {
        // look ahead a little along the flight
        tgt.set(R.x + this.seg.v.x * 0.12, R.y + 0.6, R.z + this.seg.v.z * 0.12);
      } else if (this.mode === 'dead' || this.mode === 'topple' || (this.mode === 'fly' && this.seg?.bonked)) {
        tgt.set(R.x, Math.max(R.y, 0) + 0.6, R.z);
      }
    }
    if (this.mode !== 'intro') {
      const f = 1 - Math.exp(-rate * dt);
      this.focus.lerp(tgt, f);
      this.zoom += (zt - this.zoom) * (1 - Math.exp(-3 * dt));
    }
    this.shake *= Math.exp(-6 * dt);
    const look = this.focus.clone().add(new V3(rand(-this.shake, this.shake) * 0.4, 0, rand(-this.shake, this.shake) * 0.4));
    if (Math.abs(c.zoom - this.zoom) > 1e-4) {
      c.zoom = this.zoom;
      c.updateProjectionMatrix();
    }
    c.position.copy(look).add(CAM_OFF);
    c.lookAt(look);
    this.sun.position.copy(look).add(SUN_OFF);
    this.sun.target.position.copy(look);
    this.shadowPlane.position.x = look.x;
    this.shadowPlane.position.z = look.z;
  }

  // ---------- debug ----------
  /** Jump in a direction with an exact distance (test hook). */
  debugJump(d: Dir, dist: number) {
    if (this.mode !== 'idle') return false;
    this.dir = d;
    this.faceT = this.faceFor(d);
    this.body.faceY = this.faceT;
    this.jump(dist);
    return true;
  }

  debugState() {
    const R = this.rig.root.position;
    return {
      mode: this.mode, on: this.on, dir: this.dir, lives: this.lives, got: [...this.got], last: this.lastStable,
      pos: R.toArray().map((v) => +v.toFixed(2)), turns: Object.fromEntries(this.level.rotors.map((r) => [r.id, this.world.turns(r.id)])),
      time: +this.playTime.toFixed(1), zoom: +this.zoom.toFixed(2),
    };
  }
}
