import * as THREE from 'three';
import { UP } from './constants';
import { clamp, rand, smooth } from './util';
import { applyWobble, buildModel, disposeModel, type CharModel } from './characters';
import type { Effects } from './effects';

const V3 = THREE.Vector3;

/** The squash state the physics owns; the rig reads it every frame. */
export interface RigBody {
  /** vertical squash (1 = rest) and its velocity */
  s: number;
  sv: number;
  /** facing angle around Y */
  faceY: number;
  /** extra tilt (edge wobble, toppling, falling) */
  qTilt: THREE.Quaternion;
  /** softer, bouncier spring after a mushroom landing */
  landBounce: boolean;
}

/** idle breathes, charge strains, air flies, out = knocked out (eyes shut) */
export type RigPose = 'idle' | 'charge' | 'air' | 'out';

export interface PoseOpts {
  pose: RigPose;
  /** charge progress 0..1 */
  k: number;
  /** top of the surface being charged on (for the converging particles), null when not charging */
  chargeTop: number | null;
  accent: string;
  fx: Effects;
}

/**
 * The character's scene graph and all of its purely visual motion: volume-preserving squash & stretch,
 * spring sway of the wobbly part, blinking and straining eyes, and the charge particles.
 * Shared by the endless game and the puzzle mode so both feel identical.
 * Graph: root (feet) -> sq (squash) -> flip (body centre, for flips) -> hold -> model
 */
export class CharacterRig {
  readonly root = new THREE.Group();
  readonly sq = new THREE.Group();
  readonly flip = new THREE.Group();
  readonly hold = new THREE.Group();
  model: CharModel;
  private qFace = new THREE.Quaternion();
  private tx = 0;
  private tvx = 0;
  private tz = 0;
  private tvz = 0;
  private prevPos = new V3();
  private prevVel = new V3();
  private blink = 2.5;
  private emitAcc = 0;

  constructor(scene: THREE.Scene, id = 'doudou') {
    this.root.add(this.sq);
    this.sq.add(this.flip);
    this.flip.add(this.hold);
    scene.add(this.root);
    this.model = buildModel(id);
    this.mount();
  }

  setCharacter(id: string) {
    this.hold.remove(this.model.group);
    disposeModel(this.model);
    this.model = buildModel(id);
    this.mount();
  }

  private mount() {
    this.hold.add(this.model.group);
    this.flip.position.y = this.model.center;
    this.hold.position.y = -this.model.center;
  }

  /** Forget the previous position so a teleport or reset doesn't fling the wobbly bits. */
  settle() {
    this.prevPos.copy(this.root.position);
    this.prevVel.set(0, 0, 0);
    this.tx = this.tvx = this.tz = this.tvz = 0;
  }

  /** One physics step of the squash spring; `e` is the eased charge squeeze (0..1) or null when not charging. */
  static stepSquash(b: RigBody, h: number, e: number | null) {
    if (e !== null) {
      const cs = b.s;
      b.s += (1 - 0.45 * e - cs) * Math.min(1, 26 * h);
      b.sv = (b.s - cs) / h;
      return;
    }
    const K = b.landBounce ? 200 : 330;
    const Cd = b.landBounce ? 6 : 10.5;
    b.sv += (-K * (b.s - 1) - Cd * b.sv) * h;
    b.s += b.sv * h;
    if (b.landBounce && Math.abs(b.s - 1) < 0.01 && Math.abs(b.sv) < 0.1) b.landBounce = false;
  }

  /** Per-frame visuals. */
  pose(dt: number, time: number, b: RigBody, o: PoseOpts) {
    const { root, sq, model } = this;
    const k = o.pose === 'charge' ? o.k : 0;

    // squash & stretch with volume preservation
    let s = clamp(b.s, 0.42, 1.6);
    if (o.pose === 'idle') s += 0.014 * Math.sin(time * 3.3);
    const sx = 1 / Math.sqrt(s);
    sq.scale.set(sx, s, sx);
    if (k > 0.7) {
      const a = ((k - 0.7) / 0.3) * 0.035;
      sq.position.set(rand(-a, a), 0, rand(-a, a));
    } else sq.position.set(0, 0, 0);
    this.qFace.setFromAxisAngle(UP, b.faceY);
    root.quaternion.copy(b.qTilt).multiply(this.qFace);

    // secondary motion: springs driven by the body's acceleration
    const R = root.position;
    const vel = new V3().copy(R).sub(this.prevPos).divideScalar(Math.max(dt, 1e-4));
    const acc = vel.clone().sub(this.prevVel).divideScalar(Math.max(dt, 1e-4));
    this.prevPos.copy(R);
    this.prevVel.copy(vel);
    if (acc.length() > 400) acc.setLength(400);
    acc.applyAxisAngle(UP, -b.faceY);
    const sqA = -b.sv * 4;
    this.tvx += (-110 * this.tx - 7 * this.tvx - acc.x * 0.02 + (k > 0.7 ? rand(-30, 30) * k : 0)) * dt;
    this.tx = clamp(this.tx + this.tvx * dt, -1, 1);
    this.tvz += (-110 * this.tz - 7 * this.tvz - acc.z * 0.02 + (acc.y + sqA) * 0.012) * dt;
    this.tz = clamp(this.tz + this.tvz * dt, -1, 1);
    applyWobble(model, this.tx, this.tz);

    // eyes: blink, squint while straining, closed when knocked out
    this.blink -= dt;
    let ey = 1;
    if (this.blink < 0) {
      ey = 0.1;
      if (this.blink < -0.11) this.blink = rand(2, 4.5);
    }
    if (o.pose === 'charge') ey = Math.min(ey, 1 - 0.75 * smooth(Math.min(1, k * 1.6)));
    if (o.pose === 'out') ey = 0.12;
    for (const e of model.eyes) e.scale.y = ey * (e.userData.sy ?? 1);
    model.tick?.(time, k);

    // charge particles converging on the character
    if (o.pose === 'charge' && o.chargeTop !== null) {
      this.emitAcc += dt * (18 + 50 * k);
      while (this.emitAcc > 1) {
        this.emitAcc--;
        const a = Math.random() * Math.PI * 2;
        const r = rand(1.3, 2.2);
        const life = rand(0.38, 0.55);
        const top = o.chargeTop;
        const p0 = new V3(R.x + Math.cos(a) * r, top + rand(0.05, 1.3), R.z + Math.sin(a) * r);
        const tgt = new V3(R.x, top + 0.35, R.z);
        o.fx.emit({ pos: p0, vel: tgt.sub(p0).divideScalar(life), life, size: rand(0.035, 0.07), mode: 'in', color: Math.random() < 0.25 ? o.accent : '#ffffff' });
      }
    }
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.root);
    disposeModel(this.model);
  }
}
