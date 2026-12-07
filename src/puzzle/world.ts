import * as THREE from 'three';
import type { BlockDef, LevelDef, PortalDef } from './types';

/** A block where it is right now: rotors applied, axis-aligned footprint in world space. */
export interface Solid {
  def: BlockDef;
  x: number;
  z: number;
  hw: number;
  hd: number;
  /** radius for cylinders */
  r: number;
  top: number;
  bot: number;
}

/** Rotate an offset by k quarter turns (counter-clockwise seen from above: +x turns towards −z). */
export function turn(x: number, z: number, k: number): [number, number] {
  const q = ((k % 4) + 4) % 4;
  if (q === 0) return [x, z];
  if (q === 1) return [z, -x];
  if (q === 2) return [-x, -z];
  return [-z, x];
}

/** Geometry of a puzzle level: where each block is, which ones are solid, and hit tests against them.
 * Everything it returns is in frame space: when gravity is flipped, heights are mirrored (y -> mirror - y). */
export class World {
  readonly level: LevelDef;
  readonly mir: number;
  /** 1 normal gravity, -1 flipped */
  gs: 1 | -1 = 1;
  /** clock for moving blocks */
  t = 0;
  private k = new Map<string, number>();
  private byId = new Map<string, BlockDef>();
  /** when each switch turned on (world clock) */
  private sw = new Map<string, number>();
  /** slider positions, 0 at (x, z) .. 1 at `to` */
  private sl = new Map<string, number>();

  constructor(level: LevelDef) {
    this.level = level;
    this.mir = level.mirror ?? 0;
    for (const b of level.blocks) this.byId.set(b.id, b);
    this.reset();
  }

  reset() {
    for (const r of this.level.rotors) this.k.set(r.id, 0);
    this.gs = 1;
    this.sw.clear();
    for (const b of this.level.blocks) if (b.slider) this.sl.set(b.id, 0);
  }

  /** a level height in frame space */
  fy(y: number) {
    return this.gs > 0 ? y : this.mir - y;
  }

  turns(rotor: string) {
    return this.k.get(rotor) ?? 0;
  }

  setTurns(rotor: string, k: number) {
    this.k.set(rotor, k);
  }

  isOn(sw: string) {
    return this.sw.has(sw);
  }

  /** turn a switch on; `instant` makes its blocks appear at once */
  switchOn(sw: string, instant = false) {
    if (!this.sw.has(sw)) this.sw.set(sw, instant ? -1e9 : this.t);
  }

  slider(id: string) {
    return this.sl.get(id) ?? 0;
  }

  setSlider(id: string, v: number) {
    this.sl.set(id, v);
  }

  def(id: string) {
    const d = this.byId.get(id);
    if (!d) throw new Error('no block ' + id);
    return d;
  }

  /** how far a `when` block has appeared, 0..1 */
  shown(d: BlockDef) {
    if (!d.when) return 1;
    const t0 = this.sw.get(d.when);
    if (t0 === undefined) return 0;
    return Math.max(0, Math.min(1, (this.t - t0 - (d.delay ?? 0)) / (d.dur ?? 0.6)));
  }

  solidNow(d: BlockDef) {
    const w = d.solidWhen;
    if (w && ((this.turns(w.rotor) % 4) + 4) % 4 !== w.k) return false;
    return this.shown(d) >= 1;
  }

  /** level-space x, z of a block (rotors, sliders and flight paths applied), and its heading for paths */
  xz(d: BlockDef, t = this.t): [number, number, number] {
    if (d.path) {
      const p = d.path;
      const a = ((t / p.period + (p.phase ?? 0)) % 1) * Math.PI * 2;
      // heading along the tangent, as a rotation about y for a model facing +x
      return [p.cx + p.a * Math.cos(a), p.cz + p.b * Math.sin(a), Math.atan2(-p.b * Math.cos(a), -p.a * Math.sin(a))];
    }
    if (d.slider) {
      const v = this.slider(d.id);
      return [d.x + (d.slider.to[0] - d.x) * v, d.z + (d.slider.to[1] - d.z) * v, 0];
    }
    if (d.rotor) {
      const r = this.level.rotors.find((q) => q.id === d.rotor)!;
      const [ox, oz] = turn(d.x, d.z, this.turns(d.rotor));
      return [r.x + ox, r.z + oz, 0];
    }
    return [d.x, d.z, 0];
  }

  place(d: BlockDef, t = this.t): Solid {
    const [x, z] = this.xz(d, t);
    let hw = d.w / 2;
    let hd = d.d / 2;
    if (d.rotor && this.turns(d.rotor) % 2) [hw, hd] = [hd, hw];
    const top = this.gs > 0 ? d.top : this.mir - d.bot;
    const bot = this.gs > 0 ? d.bot : this.mir - d.top;
    return { def: d, x, z, hw, hd, r: d.w / 2, top, bot };
  }

  get(id: string) {
    return this.place(this.def(id));
  }

  /** solid blocks at time t (defaults to now) */
  solids(t = this.t) {
    return this.level.blocks.filter((d) => this.solidNow(d)).map((d) => this.place(d, t));
  }
}

export function contains(s: Solid, x: number, z: number, m: number) {
  if (s.def.shape === 'box') return Math.abs(x - s.x) <= s.hw + m && Math.abs(z - s.z) <= s.hd + m;
  return Math.hypot(x - s.x, z - s.z) <= s.r + m;
}

/** Nearest point of the footprint to (x, z). */
export function closest(s: Solid, x: number, z: number) {
  if (s.def.shape === 'box') {
    return new THREE.Vector3(Math.max(s.x - s.hw, Math.min(s.x + s.hw, x)), s.top, Math.max(s.z - s.hd, Math.min(s.z + s.hd, z)));
  }
  const dx = x - s.x;
  const dz = z - s.z;
  const l = Math.hypot(dx, dz) || 1;
  const k = Math.min(1, s.r / l);
  return new THREE.Vector3(s.x + dx * k, s.top, s.z + dz * k);
}

/** Distance from (x, z) inside the footprint to its nearest edge. */
export function edgeDist(s: Solid, x: number, z: number) {
  if (s.def.shape === 'box') return Math.min(s.hw - Math.abs(x - s.x), s.hd - Math.abs(z - s.z));
  return s.r - Math.hypot(x - s.x, z - s.z);
}

/** Outward direction from the footprint's centre towards (x, z), snapped to a side for boxes. */
export function outward(s: Solid, x: number, z: number) {
  const dx = x - s.x;
  const dz = z - s.z;
  if (s.def.shape === 'box') {
    return s.hw - Math.abs(dx) < s.hd - Math.abs(dz) ? new THREE.Vector3(Math.sign(dx) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(dz) || 1);
  }
  return new THREE.Vector3(dx, 0, dz).normalize();
}

/**
 * Where the segment a→b crosses the front of a portal ring, or null.
 * The crossing must go from the front side (along n) to the back, inside radius r (body centre).
 */
export function portalHit(p: PortalDef, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const [nx, nz] = p.n;
  const da = (a.x - p.x) * nx + (a.z - p.z) * nz;
  const db = (b.x - p.x) * nx + (b.z - p.z) * nz;
  if (!(da > 0 && db <= 0)) return null;
  const t = da / (da - db);
  const hit = a.clone().lerp(b, t);
  // offset inside the ring plane: sideways (perpendicular to n) and up
  const side = (hit.x - p.x) * -nz + (hit.z - p.z) * nx;
  const up = hit.y - p.y;
  if (Math.hypot(side, up) > r) return null;
  return { t, side, up };
}
