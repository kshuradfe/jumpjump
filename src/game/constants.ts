import * as THREE from 'three';

/** Platform top height. */
export const H = 1;
/** Gravity used for every jump arc. */
export const G = 42;
/** Seconds of holding until the charge is full. */
export const MAX_HOLD = 1.5;
/** Jump distance gained per second of holding. */
export const SPEED = 5.6;
/** Character footprint radius, used for edge topple. */
export const BODY_R = 0.28;
/** Radius around a platform's centre that counts as a perfect landing. */
export const PERF_R = 0.15;

export const UP = new THREE.Vector3(0, 1, 0);
export const CAM_OFF = new THREE.Vector3(-10, 12.5, 10);
export const SUN_OFF = new THREE.Vector3(4, 14, 9);
