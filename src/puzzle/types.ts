import type * as THREE from 'three';

/** The four isometric jump directions, in screen terms: 0 ↗ (+x), 1 ↖ (−z), 2 ↙ (−x), 3 ↘ (+z). */
export type Dir = 0 | 1 | 2 | 3;
export const DIR_VEC: readonly (readonly [number, number])[] = [[1, 0], [0, -1], [-1, 0], [0, 1]];
export const DIR_ARROW = ['↗', '↖', '↙', '↘'] as const;

/** Something you can stand on. Rotor blocks give x/z relative to the rotor's pivot at turn 0. */
export interface BlockDef {
  id: string;
  shape: 'box' | 'cyl';
  x: number;
  z: number;
  /** box size along x and z at turn 0; a cylinder uses w as its diameter */
  w: number;
  d: number;
  top: number;
  /** lowest point that still blocks a body moving sideways */
  bot: number;
  rotor?: string;
  /** an illusion: only solid while that rotor sits at this turn (mod 4) */
  solidWhen?: { rotor: string; k: number };
  /** standing here shows the 「转动」 button for this rotor */
  control?: string;
  goal?: boolean;
  /** while standing here the camera also frames this point (and zooms to show it) */
  frame?: { at: readonly [number, number, number]; zoom: number };
  /** a page-turn pad: standing here shows the 「翻页」 button that flips gravity (keep top + bot = level.mirror) */
  flip?: boolean;
  /** a rolling shelf: 「推动」 carries it (and you) between (x, z) and `to` */
  slider?: { to: readonly [number, number]; dur?: number };
  /** keeps flying round an ellipse (x, z are ignored); riders are carried, never a respawn point */
  path?: { cx: number; cz: number; a: number; b: number; period: number; phase?: number };
  /** landing here switches this switch on (it stays on) */
  switch?: string;
  /** only exists once this switch is on ('ink' = all pages found); slides in from `hide` */
  when?: string;
  hide?: readonly [number, number, number];
  /** seconds after the switch before it starts to appear, and how long it takes */
  delay?: number;
  dur?: number;
}

/** A group of blocks and decoration that turns 90° around a vertical axis each time its control is used. */
export interface RotorDef {
  id: string;
  x: number;
  z: number;
}

/** A pair of linked rings. Each ring faces along `n` (its front side); entering a front leaves the other's front. */
export interface PortalDef {
  id: string;
  x: number;
  y: number;
  z: number;
  n: readonly [number, number];
  r: number;
  to: string;
  /** which way is up for this ring (1 normal, -1 hanging); leaving through it sets gravity that way */
  up?: 1 | -1;
}

export interface StarDef {
  x: number;
  y: number;
  z: number;
}

export interface HintDef {
  /** shown when landing on this block (or 'start', 'rotate', 'illusion', 'flip', 'gflip', 'slide', 'page1'.., 'ink') */
  on: string;
  text: string;
}

/** Hooks the level's own scene answers to. Everything visual lives in the level, the rules in PuzzleGame. */
export interface LevelView {
  /** the visual root for each block id; rotor blocks are parented to the rotor group by the game */
  blocks: Record<string, THREE.Object3D>;
  /** decoration that turns with each rotor (local to the pivot) */
  rotorDecor: Record<string, THREE.Object3D[]>;
  /** static scenery */
  world: THREE.Object3D[];
  /** star pickups, matched to LevelDef.stars by index */
  stars: THREE.Object3D[];
  /** page pickups, matched to LevelDef.pages by index */
  pages?: THREE.Object3D[];
  /** called every frame */
  update(dt: number, t: number, s: ViewState): void;
  /** a switch was turned on (`instant` when restoring) */
  switched?(id: string, instant: boolean): void;
  /** a `when` block is appearing: 0 hidden .. 1 fully there (called every frame while it changes) */
  reveal?(id: string, k: number): void;
  /** a page was found (n = how many so far) */
  page?(n: number): void;
  /** a rotor starts turning from turn `from` to `to` over `dur` seconds */
  rotate?(rotor: string, from: number, to: number, dur: number): void;
  /** an illusion block became solid or faded; `instant` on reset */
  illusion?(id: string, solid: boolean, instant: boolean): void;
  /** the player reached a block for the first time */
  reach?(id: string): void;
  /** the goal was reached: play the finale */
  win?(): void;
  /** back to the level's starting look */
  reset?(): void;
  dispose?(): void;
}

export interface ViewState {
  /** id of the block the player stands on, or null */
  on: string | null;
  /** player feet position */
  pos: THREE.Vector3;
  /** seconds since the finale began, or -1 */
  winT: number;
  /** current visual angle of each rotor (radians) */
  rotors: Record<string, number>;
  /** the world's vertical scale: 1 normal, -1 flipped, in between while turning over */
  flip: number;
}

export interface LevelDef {
  id: string;
  num: number;
  name: string;
  subtitle: string;
  /** a line for the level card */
  story: string;
  /** CSS backgrounds behind the 3D scene, normally and after the finale */
  sky: string;
  skyWin: string;
  /** hemisphere and sun colours */
  light: { sky: string; ground: string; sun: string; sunI: number; hemiI: number };
  start: { block: string; dir: Dir };
  blocks: BlockDef[];
  rotors: RotorDef[];
  portals: PortalDef[];
  stars: StarDef[];
  hints: HintDef[];
  /** where the opening camera starts, and the finale's wide shot */
  intro: { from: readonly [number, number, number]; zoom: number };
  /** finale wide shot: centre, and the half-extent (world units) that must fit on screen */
  outro: { at: readonly [number, number, number]; fit: number };
  lives: number;
  /** floating text when the goal is reached (default 「当——」) */
  winCry?: string;
  /** gravity flips mirror the world about y = mirror / 2 */
  mirror?: number;
  /** falling below lo (normal) or above hi (flipped) loses a life */
  fall?: { lo: number; hi: number };
  /** the sky while flipped */
  skyFlip?: string;
  /** mandatory pickups; once all are found, blocks with when: 'ink' appear */
  pages?: StarDef[];
  /** camera shots: when a switch turns on, and when the ink bridge draws */
  shots?: Record<string, { at: readonly [number, number, number]; zoom: number; dur: number }>;
  build(): LevelView;
}

export interface LevelInfo {
  id: string;
  num: number;
  name: string;
  story: string;
  /** loads the level's code on demand; null until the level exists */
  load: (() => Promise<LevelDef>) | null;
  /** short teaser for levels still being built */
  teaser?: string;
  /** result card titles */
  winText?: string;
  loseText?: string;
  /** result-card line when some star sand was missed */
  missText?: string;
}
