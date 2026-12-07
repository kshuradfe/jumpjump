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

/** Geometry of a puzzle level: where each block is, which ones are solid, and hit tests against them. */
export class World {
  readonly level: LevelDef;
  private k = new Map<string, number>();
  private byId = new Map<string, BlockDef>();

  constructor(level: LevelDef) {
    this.level = level;
    for (const b of level.blocks) this.byId.set(b.id, b);
    this.reset();
  }

  reset() {
    for (const r of this.level.rotors) this.k.set(r.id, 0);
  }

  turns(rotor: string) {
    return this.k.get(rotor) ?? 0;
  }

  setTurns(rotor: string, k: number) {
    this.k.set(rotor, k);
  }

  def(id: string) {
    const d = this.byId.get(id);
    if (!d) throw new Error('no block ' + id);
    return d;
  }

  solidNow(d: BlockDef) {
    const w = d.solidWhen;
    return !w || ((this.turns(w.rotor) % 4) + 4) % 4 === w.k;
  }

  place(d: BlockDef): Solid {
    let x = d.x;
    let z = d.z;
    let hw = d.w / 2;
    let hd = d.d / 2;
    if (d.rotor) {
      const r = this.level.rotors.find((q) => q.id === d.rotor)!;
      const k = this.turns(d.rotor);
      const [ox, oz] = turn(d.x, d.z, k);
      x = r.x + ox;
      z = r.z + oz;
      if (k % 2) [hw, hd] = [hd, hw];
    }
    return { def: d, x, z, hw, hd, r: d.w / 2, top: d.top, bot: d.bot };
  }

  get(id: string) {
    return this.place(this.def(id));
  }

  solids() {
    return this.level.blocks.filter((d) => this.solidNow(d)).map((d) => this.place(d));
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
