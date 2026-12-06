import * as THREE from 'three';

/** Platform top height. */
export const H = 1;
/** Gravity used for every jump arc. */
export const G = 42;
/** Seconds of holding until the charge is full. */
export const MAX_HOLD = 1.25;
/** Holds shorter than this are treated as an accidental tap and don't jump. */
export const MIN_HOLD = 0.08;
/** Distance of the shortest hop; charging adds SPEED per second on top (linear, never changes mid-run). */
export const MIN_DIST = 0.5;
/** Jump distance gained per second of holding. */
export const SPEED = 6.4;
/** Longest possible jump: MIN_DIST + MAX_HOLD * SPEED = 8.5. */
export const MAX_REACH = MIN_DIST + MAX_HOLD * SPEED;
/** Longest centre-to-centre distance the generator will ask for (leaves headroom below max reach). */
export const MAX_GAP_D = 7.4;
/** Character footprint radius, used for edge topple. */
export const BODY_R = 0.28;
/** Radius around a platform's centre that counts as a perfect landing. */
export const PERF_R = 0.1;

export const UP = new THREE.Vector3(0, 1, 0);
export const CAM_OFF = new THREE.Vector3(-10, 12.5, 10);
export const SUN_OFF = new THREE.Vector3(4, 14, 9);
