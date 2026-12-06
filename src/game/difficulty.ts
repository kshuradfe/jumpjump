import { clamp, lerp, rand } from './util';

/**
 * Platform generation: difficulty tiers by successful jumps (not score, so perfect streaks don't
 * rush players into hard layouts), weighted size classes, and streak limits so randomness never
 * stacks up into an unfair run. Sizes and distances are in world units (max jump ≈ 8.5).
 */
interface Tier {
  /** last successful-jump count this tier covers */
  upTo: number;
  /** empty space between the two platforms' facing edges (not centre distance, so big platforms never crowd together) */
  gap: readonly [number, number];
  /** platform width range */
  size: readonly [number, number];
  /** chance of a trap platform */
  trap: number;
}

export const TIERS: readonly Tier[] = [
  { upTo: 5, gap: [1.3, 2.3], size: [1.42, 2.0], trap: 0 }, // tutorial
  { upTo: 15, gap: [1.5, 3.0], size: [1.14, 2.0], trap: 0 }, // easy
  { upTo: 30, gap: [1.6, 3.6], size: [1.0, 1.85], trap: 0.08 }, // normal
  { upTo: 60, gap: [1.7, 4.2], size: [0.85, 1.7], trap: 0.12 }, // medium
  { upTo: 100, gap: [1.8, 4.7], size: [0.71, 1.7], trap: 0.16 }, // hard
  { upTo: 200, gap: [1.9, 5.1], size: [0.57, 1.56], trap: 0.2 }, // very hard
  { upTo: Infinity, gap: [1.9, 5.3], size: [0.57, 1.56], trap: 0.22 }, // limit: stops growing here
];

/** width, weight — big and close platforms keep turning up late in the run, so difficulty rises and falls */
const CLASSES: readonly (readonly [number, number])[] = [
  [2.0, 10], [1.7, 20], [1.42, 40], [1.14, 18], [0.85, 9], [0.57, 3],
];
const TOTAL = CLASSES.reduce((s, c) => s + c[1], 0);

/** below this width a platform counts as tiny */
export const TINY_W = 0.9;
/** minimum empty space between platform edges */
export const MIN_EDGE_GAP = 0.3;

export function tierFor(jump: number) {
  return TIERS.find((t) => jump <= t.upTo) ?? TIERS[TIERS.length - 1];
}

export interface Plan {
  /** true = along +x, false = along -z */
  alongX: boolean;
  size: number;
  /** edge-to-edge gap */
  gap: number;
  trapChance: number;
  /** gap from which a jump counts as far */
  farFrom: number;
  recovery: boolean;
}

export class Planner {
  private lastX: boolean | null = null;
  private dirRun = 0;
  private tinyRun = 0;
  private farRun = 0;
  private hardRun = 0;

  reset() {
    this.lastX = null;
    this.dirRun = this.tinyRun = this.farRun = this.hardRun = 0;
  }

  /** Plan the platform for the given (1-based) jump number. */
  plan(jump: number): Plan {
    const t = tierFor(jump);
    const recovery = this.hardRun >= 3;

    let alongX = Math.random() < 0.5;
    if (this.lastX !== null && this.dirRun >= 4) alongX = !this.lastX;

    let r = Math.random() * TOTAL;
    let size = CLASSES[CLASSES.length - 1][0];
    for (const [w, wt] of CLASSES) {
      if ((r -= wt) < 0) {
        size = w;
        break;
      }
    }
    size = clamp(size * rand(0.95, 1.05), t.size[0], t.size[1]);
    if (this.tinyRun >= 2 || recovery) size = Math.max(size, Math.min(1.42, t.size[1]));

    const [lo, hi] = t.gap;
    const farFrom = hi >= 3.5 ? lerp(lo, hi, 0.75) : Infinity;
    let gap = rand(lo, hi);
    if (this.farRun >= 3 || recovery) gap = rand(lo, lerp(lo, hi, 0.5));

    return { alongX, size, gap, trapChance: recovery ? 0 : t.trap, farFrom, recovery };
  }

  /** Record what was actually built, for the streak limits. */
  note(alongX: boolean, tiny: boolean, far: boolean, trap: boolean) {
    this.dirRun = alongX === this.lastX ? this.dirRun + 1 : 1;
    this.lastX = alongX;
    this.tinyRun = tiny ? this.tinyRun + 1 : 0;
    this.farRun = far ? this.farRun + 1 : 0;
    this.hardRun = tiny || far || trap ? this.hardRun + 1 : 0;
  }
}
