import * as THREE from 'three';
import { half, topY, type Platform } from './platforms';
import type { Effects } from './effects';
import { Tag } from './tag';
import { clamp, lerp, rand } from './util';

const V3 = THREE.Vector3;
type Vec3 = THREE.Vector3;

export type RabbitPhase = 'off' | 'chase' | 'caught' | 'escape';

interface Hop {
  from: Vec3;
  /** landing platform (null = hop off into the distance) */
  plat: Platform | null;
  off: Vec3;
  abs: Vec3;
  t: number;
  T: number;
  delay: number;
  h: number;
}

const lam = (c: string) => new THREE.MeshLambertMaterial({ color: c });

/** A small white rabbit with a pink bow. Root sits at her feet, facing +z. */
function buildRabbit() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const white = lam('#fdfcfb');
  const pink = lam('#ffb6c8');
  const dark = lam('#2b2f3a');
  const bow = lam('#ff5d8f');
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const me = new THREE.Mesh(geo, m);
    me.position.set(x, y, z);
    me.castShadow = true;
    parent.add(me);
    return me;
  };
  add(body, new THREE.SphereGeometry(0.24, 20, 14), white, 0, 0.24, -0.03).scale.set(1, 0.92, 1.12);
  add(body, new THREE.SphereGeometry(0.085, 12, 8), white, 0, 0.27, -0.3);
  for (const sx of [-1, 1]) add(body, new THREE.SphereGeometry(0.07, 12, 8), white, sx * 0.11, 0.035, 0.13).scale.set(1, 0.5, 1.6);

  const head = new THREE.Group();
  head.position.set(0, 0.5, 0.12);
  body.add(head);
  add(head, new THREE.SphereGeometry(0.19, 20, 14), white, 0, 0, 0);
  const ears: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(sx * 0.075, 0.13, -0.03);
    ear.rotation.z = -sx * 0.2;
    head.add(ear);
    add(ear, new THREE.CapsuleGeometry(0.055, 0.24, 6, 12), white, 0, 0.17, 0);
    add(ear, new THREE.CapsuleGeometry(0.03, 0.18, 6, 10), pink, 0, 0.17, 0.035);
    ears.push(ear);
    add(head, new THREE.SphereGeometry(0.032, 10, 8), dark, sx * 0.085, 0.03, 0.16);
    add(head, new THREE.SphereGeometry(0.035, 10, 8), pink, sx * 0.12, -0.05, 0.125).scale.set(1, 0.6, 0.4);
    add(head, new THREE.ConeGeometry(0.055, 0.11, 10), bow, sx * 0.06, 0.17, 0.05).rotation.z = sx * Math.PI / 2;
  }
  add(head, new THREE.SphereGeometry(0.03, 10, 8), bow, 0, 0.17, 0.05);
  add(head, new THREE.SphereGeometry(0.024, 10, 8), pink, 0, -0.03, 0.185);
  return { root, body, head, ears };
}

/** overall size of the rabbit model */
const SIZE = 1.3;

const elastic = (k: number) => (k >= 1 ? 1 : 1 - Math.cos(k * Math.PI * 2.5) * Math.exp(-6 * k));

/**
 * The rabbit of the chase easter egg: she rides one platform ahead and hops on each time a new platform appears.
 * Game owns the rules (jumps left, score needed, reward); this class only shows and animates her.
 */
export class Rabbit {
  phase: RabbitPhase = 'off';
  jumpsLeft = 0;
  need = 0;
  private m = buildRabbit();
  private tag: Tag;
  private fx: Effects;
  private plat: Platform | null = null;
  private off = new V3();
  private pos = new V3();
  private hop: Hop | null = null;
  private t = 0;
  private appear = 0;
  private faceY = 0;
  private s = 1;
  private sv = 0;
  private twitch = 1;

  constructor(scene: THREE.Scene, layer: HTMLElement, fx: Effects) {
    this.fx = fx;
    this.m.root.visible = false;
    scene.add(this.m.root);
    this.tag = new Tag(layer, 'rabbit-tag');
  }

  get chasing() {
    return this.phase === 'chase';
  }

  /** A spot on the platform's far side, out of the way of the landing centre. */
  private spot(p: Platform, dir: Vec3) {
    const perp = Math.abs(dir.x) > 0.5 ? new V3(0, 0, -1) : new V3(1, 0, 0);
    return perp.multiplyScalar(half(p, perp) * 0.55).addScaledVector(dir, half(p, dir) * 0.3);
  }

  start(p: Platform, dir: Vec3, jumps: number, need: number) {
    this.phase = 'chase';
    this.jumpsLeft = jumps;
    this.need = need;
    this.plat = p;
    this.off.copy(this.spot(p, dir));
    this.pos.set(p.x + this.off.x, topY(p), p.z + this.off.z);
    this.hop = null;
    this.appear = 0;
    this.t = 0;
    this.s = 1;
    this.sv = 0;
    this.faceY = Math.atan2(-dir.x, -dir.z);
    this.m.root.visible = true;
    this.m.root.rotation.set(0, this.faceY, 0);
  }

  /** Hop on to the freshly spawned platform. */
  hopTo(p: Platform, dir: Vec3) {
    this.hop = { from: this.pos.clone(), plat: p, off: this.spot(p, dir), abs: new V3(), t: 0, T: 0.62, delay: 0.1, h: 1.5 };
  }

  caught() {
    this.phase = 'caught';
    this.t = 0;
    this.tag.hide();
    this.fx.burst(this.pos.clone().add(new V3(0, 0.5, 0)), ['#ff8fb1', '#ffd6e0', '#ffffff', '#ffd34d'], 34);
  }

  escape(dir: Vec3) {
    this.phase = 'escape';
    this.t = 0;
    this.tag.hide();
    const abs = this.pos.clone().addScaledVector(dir, 5.5);
    abs.y = this.pos.y + 0.5;
    this.hop = { from: this.pos.clone(), plat: null, off: new V3(), abs, t: 0, T: 0.75, delay: 0.15, h: 2.4 };
  }

  reset() {
    this.phase = 'off';
    this.plat = null;
    this.hop = null;
    this.m.root.visible = false;
    this.tag.hide();
  }

  dispose() {
    this.reset();
    this.m.root.parent?.remove(this.m.root);
    this.m.root.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      me.geometry.dispose();
      (me.material as THREE.Material).dispose();
    });
    this.tag.remove();
  }

  private vanish() {
    this.fx.burst(this.pos.clone().add(new V3(0, 0.4, 0)), ['#ffffff', '#ffe3ec'], 20);
    this.reset();
  }

  update(dt: number, time: number, camera: THREE.Camera, player: Vec3) {
    if (this.phase === 'off') return;
    const { root, body, head, ears } = this.m;
    this.t += dt;
    this.appear = Math.min(1, this.appear + dt / 0.5);
    let air = false;

    const h = this.hop;
    if (h) {
      h.t += dt;
      if (h.t < h.delay) {
        this.s += (0.8 - this.s) * Math.min(1, 20 * dt); // crouch before the leap
      } else {
        const k = Math.min(1, (h.t - h.delay) / h.T);
        const to = h.plat ? new V3(h.plat.x + h.off.x, topY(h.plat), h.plat.z + h.off.z) : h.abs;
        this.pos.set(lerp(h.from.x, to.x, k), lerp(h.from.y, to.y, k) + h.h * 4 * k * (1 - k), lerp(h.from.z, to.z, k));
        const dx = to.x - h.from.x;
        const dz = to.z - h.from.z;
        if (dx * dx + dz * dz > 1e-4) this.faceY = Math.atan2(dx, dz);
        this.s = lerp(1.18, 1, Math.abs(k - 0.5) * 2);
        air = true;
        if (!h.plat && k > 0.55) root.scale.setScalar(SIZE * Math.max(0.001, 1 - (k - 0.55) / 0.45));
        if (k >= 1) {
          this.hop = null;
          if (h.plat) {
            this.plat = h.plat;
            this.off.copy(h.off);
            this.sv = -4;
            this.s = 1;
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2;
              this.fx.emit({ pos: this.pos.clone().add(new V3(0, 0.03, 0)), vel: new V3(Math.cos(a) * 1.6, rand(0.4, 1), Math.sin(a) * 1.6), life: 0.35, size: 0.05, drag: 5, grav: 3 });
            }
          } else {
            this.vanish();
            return;
          }
        }
      }
    } else if (this.plat) {
      this.pos.set(this.plat.x + this.off.x, topY(this.plat), this.plat.z + this.off.z);
    }

    if (!air) {
      this.sv += (-180 * (this.s - 1) - 9 * this.sv) * dt;
      this.s += this.sv * dt;
      if (this.phase === 'chase') {
        // keep an eye on the player
        const want = Math.atan2(player.x - this.pos.x, player.z - this.pos.z);
        let d = want - this.faceY;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.faceY += d * Math.min(1, 6 * dt);
      }
    }

    let spin = 0;
    let bounce = 0;
    let scale = elastic(this.appear);
    if (this.phase === 'caught') {
      // happy spin-hop, then a puff
      spin = this.t * 14;
      bounce = this.t < 0.9 ? 0.45 * Math.abs(Math.sin(this.t * 7)) : 0;
      if (this.t > 0.9) scale *= Math.max(0.001, 1 - (this.t - 0.9) / 0.35);
      if (this.t > 1.25) {
        this.vanish();
        return;
      }
    }

    root.position.set(this.pos.x, this.pos.y + bounce, this.pos.z);
    root.rotation.y = this.faceY + spin;
    if (this.phase !== 'escape') root.scale.setScalar(SIZE * Math.max(0.001, scale));
    const s = clamp(this.s, 0.6, 1.4);
    body.scale.set(1 / Math.sqrt(s), s + 0.02 * Math.sin(time * 4), 1 / Math.sqrt(s));
    head.rotation.z = 0.08 * Math.sin(time * 1.7);

    // ears: a soft sway with the odd quick twitch
    this.twitch -= dt;
    if (this.twitch < -0.18) this.twitch = rand(1.2, 3);
    const tw = this.twitch < 0 ? Math.sin((-this.twitch / 0.18) * Math.PI) * 0.5 : 0;
    ears[0].rotation.x = -0.1 + 0.06 * Math.sin(time * 2.1) - tw + (air ? 0.5 : 0);
    ears[1].rotation.x = -0.1 + 0.06 * Math.sin(time * 2.1 + 1) - tw * 0.4 + (air ? 0.5 : 0);

    if (this.phase === 'chase') {
      this.tag.set(`<span>剩 <b>${this.jumpsLeft}</b> 跳</span><span>差 <b>${Math.max(0, this.need)}</b> 分</span>`);
      this.tag.place(root.position.clone().add(new V3(0, 1.25 * SIZE * scale, 0)), camera, Math.min(1, this.appear * 2));
    }
  }
}
