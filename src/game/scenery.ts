import * as THREE from 'three';
import { BIOMES, WATER_Y, biomeForScore, makePatch, mat, pickDecor, type AmbientId, type BiomeDef, type DecorItem } from './biomes';
import { makeAmbients, type Ambient } from './ambient';
import type { Effects } from './effects';
import type { Platform } from './platforms';
import { pick, rand, smooth } from './util';

const V3 = THREE.Vector3;
const CAM_SIDE = new V3(-1, 0, 1).normalize();

interface Placed extends DecorItem {
  plat: Platform;
  flat: boolean;
  age: number;
  delay: number;
  dying: number;
  scale0: THREE.Vector3;
}

interface Lights {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  ground: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
}

const footprint = (p: Platform) => (p.shape === 'box' ? Math.hypot(p.hw, p.hd) : p.rEff);
function distToSeg(px: number, pz: number, a: Platform, b: Platform) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz || 1;
  const k = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2));
  return Math.hypot(px - (a.x + dx * k), pz - (a.z + dz * k));
}

/**
 * Owns everything that is scenery rather than gameplay: sky colours, lighting mood,
 * props beside the path, the ocean surface, ambient particles and little events.
 */
export class Scenery {
  biome: BiomeDef = BIOMES[0];
  private scene: THREE.Scene;
  private host: HTMLElement;
  private L: Lights;
  private fx: Effects;
  private getPlats: () => Platform[];
  private items: Placed[] = [];
  private ambients: Record<AmbientId, Ambient>;

  // colours that ease toward the biome's targets
  private skyTop = new THREE.Color();
  private skyBot = new THREE.Color();
  private tmp = new THREE.Color();
  private lastBg = '';

  // ocean
  private water: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private waterBase: Float32Array;
  waterW = 0;
  private foams = new Map<Platform, THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>();

  // events
  private eventT = 3;
  private fish: THREE.Group;
  private fishJump: { a: THREE.Vector3; b: THREE.Vector3; t: number } | null = null;
  private weed: THREE.Group;
  private weedRun: { a: THREE.Vector3; dir: THREE.Vector3; t: number } | null = null;

  constructor(scene: THREE.Scene, host: HTMLElement, lights: Lights, fx: Effects, getPlats: () => Platform[]) {
    this.scene = scene;
    this.host = host;
    this.L = lights;
    this.fx = fx;
    this.getPlats = getPlats;
    this.ambients = makeAmbients(scene);

    const wg = new THREE.PlaneGeometry(64, 64, 48, 48).rotateX(-Math.PI / 2);
    this.waterBase = Float32Array.from(wg.attributes.position.array as Float32Array);
    this.water = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: '#5ec4e6', transparent: true, opacity: 0, flatShading: true, depthWrite: false }));
    this.water.receiveShadow = true;
    this.water.visible = false;
    this.water.renderOrder = 1;
    scene.add(this.water);

    this.fish = new THREE.Group();
    const fm = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat('#ff922b'));
    fm.scale.set(0.55, 0.65, 1.3);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 4), mat('#ff922b'));
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = -0.22;
    tail.scale.set(0.3, 1, 1);
    this.fish.add(fm, tail);
    this.fish.visible = false;
    scene.add(this.fish);

    this.weed = new THREE.Group();
    const w1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), mat('#b48a5a', { wire: true }));
    const w2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), mat('#9c7446', { wire: true }));
    w2.rotation.set(0.6, 0.3, 0.9);
    this.weed.add(w1, w2);
    this.weed.visible = false;
    scene.add(this.weed);

    this.applyBiome(true);
  }

  /** Returns true when the score moved the run into a new biome. */
  setScore(score: number) {
    const b = biomeForScore(score);
    if (b.id === this.biome.id) return false;
    this.biome = b;
    this.applyBiome(false);
    return true;
  }

  reset() {
    for (const it of this.items) this.scene.remove(it.obj);
    this.items = [];
    for (const f of this.foams.values()) {
      this.scene.remove(f);
      f.material.dispose();
    }
    this.foams.clear();
    this.biome = BIOMES[0];
    this.fishJump = null;
    this.weedRun = null;
    this.fish.visible = this.weed.visible = false;
    this.applyBiome(true);
  }

  private applyBiome(instant: boolean) {
    const b = this.biome;
    for (const [id, a] of Object.entries(this.ambients) as [AmbientId, Ambient][]) {
      a.target = id === b.ambient ? 1 : 0;
      if (instant) a.snap();
    }
    if (instant) {
      this.skyTop.set(b.sky[0]);
      this.skyBot.set(b.sky[1]);
      this.L.hemi.color.set(b.hemi[0]);
      this.L.hemi.groundColor.set(b.hemi[1]);
      this.L.hemi.intensity = b.hemi[2];
      this.L.sun.color.set(b.sun[0]);
      this.L.sun.intensity = b.sun[1];
      this.L.ground.material.opacity = b.shadow;
      this.waterW = b.water ? 1 : 0;
    }
    document.documentElement.style.setProperty('--hud-ink', b.ink);
    this.eventT = rand(2, 4);
  }

  // ---------- props ----------
  /** Called when a new platform appears: clears props in its way and decorates around it. */
  onSpawn(cur: Platform, next: Platform) {
    for (const it of this.items) {
      if (it.flat || it.dying > 0) continue;
      const x = it.obj.position.x;
      const z = it.obj.position.z;
      if (Math.hypot(x - next.x, z - next.z) < footprint(next) + it.r + 0.5 || distToSeg(x, z, cur, next) < it.r + 0.8) it.dying = 0.0001;
    }
    this.decorate(next, next.dir, cur, 5, false);
    if (this.biome.water) {
      this.addFoam(next);
      if (!this.foams.has(cur)) this.addFoam(cur);
    }
  }

  /** Extra props around the very first platform so the opening screen is full. */
  decorateStart(start: Platform, next: Platform) {
    this.decorate(start, next.dir, null, 9, true);
    this.decorateFar(start, next.dir);
  }

  onRemove(p: Platform) {
    this.items = this.items.filter((it) => {
      if (it.plat !== p) return true;
      this.scene.remove(it.obj);
      return false;
    });
    const f = this.foams.get(p);
    if (f) {
      this.scene.remove(f);
      f.material.dispose();
      this.foams.delete(p);
    }
  }

  private clear(x: number, z: number, r: number, from: Platform | null, to: Platform) {
    for (const p of this.getPlats()) if (Math.hypot(x - p.x, z - p.z) < footprint(p) + r + 0.5) return false;
    if (from && distToSeg(x, z, from, to) < r + 0.8) return false;
    for (const it of this.items) {
      if (it.flat || it.dying > 0) continue;
      if (Math.hypot(x - it.obj.position.x, z - it.obj.position.z) < (r + it.r) * 0.95 + 0.1) return false;
    }
    return true;
  }

  private add(item: DecorItem, plat: Platform, x: number, z: number, flat: boolean) {
    item.obj.position.x = x;
    item.obj.position.z = z;
    const placed: Placed = { ...item, plat, flat, age: 0, delay: rand(0, 0.35), dying: 0, scale0: item.obj.scale.clone() };
    item.obj.scale.setScalar(0.0001);
    this.scene.add(item.obj);
    this.items.push(placed);
  }

  private decorate(p: Platform, dir: THREE.Vector3, from: Platform | null, count: number, start: boolean) {
    const b = this.biome;
    const perp = new V3(-dir.z, 0, dir.x);
    if (perp.dot(CAM_SIDE) < 0) perp.negate(); // perp now points toward the camera side
    for (let i = 0; i < 2 && b.patches.length; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(1.5, 4);
      this.add({ obj: makePatch(pick(b.patches)), r: 0, tall: false }, p, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, true);
    }
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 10; tries++) {
      const near = Math.random() < 0.4;
      const item = pickDecor(b)();
      if (near && item.tall) continue;
      const L = near ? rand(3.3, 6.2) : rand(2.5, 7.5);
      const along = rand(-2, 2) + (start ? rand(-4, 0) : 0);
      const x = p.x + dir.x * along + perp.x * L * (near ? 1 : -1);
      const z = p.z + dir.z * along + perp.z * L * (near ? 1 : -1);
      if (!this.clear(x, z, item.r, from, p)) continue;
      this.add(item, p, x, z, false);
      placed++;
    }
    this.decorateFar(p, dir);
  }

  /** One prop well away from the path, to fill the screen's corners. */
  private decorateFar(p: Platform, dir: THREE.Vector3) {
    for (let tries = 0; tries < 6; tries++) {
      const item = pickDecor(this.biome)();
      const perp = new V3(-dir.z, 0, dir.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
      const L = rand(7.5, 10);
      const x = p.x + perp.x * L + dir.x * rand(-2, 2);
      const z = p.z + perp.z * L + dir.z * rand(-2, 2);
      if (!this.clear(x, z, item.r, null, p)) continue;
      this.add(item, p, x, z, false);
      return;
    }
  }

  private addFoam(p: Platform) {
    const r = footprint(p) * (p.shape === 'box' ? 0.92 : 1);
    const m = new THREE.Mesh(
      new THREE.RingGeometry(r + 0.02, r + 0.16, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }),
    );
    m.renderOrder = 2;
    m.userData.ph = rand(0, 6.28);
    this.scene.add(m);
    this.foams.set(p, m);
  }

  // ---------- per frame ----------
  update(dt: number, t: number, focus: THREE.Vector3, cur: Platform, next: Platform) {
    const b = this.biome;
    const k = 1 - Math.exp(-1.1 * dt);

    // sky + lighting ease toward the biome
    this.skyTop.lerp(this.tmp.set(b.sky[0]), k);
    this.skyBot.lerp(this.tmp.set(b.sky[1]), k);
    const bg = `linear-gradient(#${this.skyTop.getHexString()},#${this.skyBot.getHexString()})`;
    if (bg !== this.lastBg) {
      this.host.style.background = bg;
      this.lastBg = bg;
    }
    const L = this.L;
    L.hemi.color.lerp(this.tmp.set(b.hemi[0]), k);
    L.hemi.groundColor.lerp(this.tmp.set(b.hemi[1]), k);
    L.hemi.intensity += (b.hemi[2] - L.hemi.intensity) * k;
    L.sun.color.lerp(this.tmp.set(b.sun[0]), k);
    L.sun.intensity += (b.sun[1] - L.sun.intensity) * k;
    L.ground.material.opacity += (b.shadow - L.ground.material.opacity) * k;

    // ocean surface: low-poly waves computed in world space so moving the plane never shows
    this.waterW += ((b.water ? 1 : 0) - this.waterW) * k;
    const wv = this.waterW > 0.005;
    this.water.visible = wv;
    if (wv) {
      const step = 64 / 48;
      const ox = Math.round(focus.x / step) * step;
      const oz = Math.round(focus.z / step) * step;
      this.water.position.set(ox, WATER_Y, oz);
      const pos = this.water.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const base = this.waterBase;
      for (let i = 0; i < arr.length; i += 3) {
        const wx = base[i] + ox;
        const wz = base[i + 2] + oz;
        arr[i + 1] = 0.06 * Math.sin(wx * 0.9 + t * 1.4) + 0.045 * Math.sin(wz * 1.2 - t * 1.1) + 0.025 * Math.sin((wx + wz) * 2.1 + t * 2.2);
      }
      pos.needsUpdate = true;
      this.water.material.opacity = 0.8 * this.waterW;
    }
    for (const [p, m] of this.foams) {
      const s = 1 + 0.05 * Math.sin(t * 2.2 + m.userData.ph);
      m.scale.set(s, 1, s);
      m.position.set(p.x, WATER_Y + 0.04 + 0.03 * Math.sin(t * 1.4 + p.x), p.z);
      m.material.opacity = 0.7 * this.waterW * Math.min(1, 1 - p.group.position.y / 7);
    }

    // props: gentle grow-in, sink-out, idle animation
    this.items = this.items.filter((it) => {
      it.age += dt;
      if (it.dying > 0) {
        it.dying += dt;
        const s = Math.max(0, 1 - it.dying / 0.35);
        it.obj.scale.copy(it.scale0).multiplyScalar(Math.max(s * s, 0.0001));
        if (s <= 0) {
          this.scene.remove(it.obj);
          return false;
        }
        return true;
      }
      const g = Math.min(1, Math.max(0, (it.age - it.delay) / 0.5));
      if (g < 1) {
        const e = 1 + 0.12 * Math.sin(g * Math.PI) - (1 - smooth(g));
        it.obj.scale.copy(it.scale0).multiplyScalar(Math.max(e, 0.0001));
      } else if (it.obj.scale.x !== it.scale0.x) it.obj.scale.copy(it.scale0);
      it.update?.(t);
      return true;
    });

    for (const a of Object.values(this.ambients)) a.update(dt, t, focus);
    this.updateEvents(dt, t, focus, cur, next);
  }

  private freeSpot(focus: THREE.Vector3, r: number) {
    for (let i = 0; i < 10; i++) {
      const x = focus.x + rand(-6, 6);
      const z = focus.z + rand(-6, 6);
      if (this.getPlats().every((p) => Math.hypot(x - p.x, z - p.z) > footprint(p) + r)) return new V3(x, 0, z);
    }
    return null;
  }

  private updateEvents(dt: number, t: number, focus: THREE.Vector3, cur: Platform, next: Platform) {
    const b = this.biome;
    this.eventT -= dt;

    // ocean: a fish leaps out of the water now and then
    if (this.fishJump) {
      const j = this.fishJump;
      j.t += dt / 0.9;
      const k = Math.min(1, j.t);
      const p = new V3().lerpVectors(j.a, j.b, k);
      p.y = WATER_Y + 1.1 * 4 * k * (1 - k) - 0.1;
      const p2 = new V3().lerpVectors(j.a, j.b, Math.min(1, k + 0.02));
      p2.y = WATER_Y + 1.1 * 4 * (k + 0.02) * (1 - k - 0.02) - 0.1;
      this.fish.position.copy(p);
      this.fish.lookAt(p2);
      if (k >= 1) {
        this.splash(j.b);
        this.fish.visible = false;
        this.fishJump = null;
      }
    } else if (b.event === 'fish' && this.waterW > 0.8 && this.eventT < 0) {
      const a = this.freeSpot(focus, 1.4);
      if (a) {
        const d = new V3(rand(-1, 1), 0, rand(-1, 1)).setLength(1.7);
        const end = a.clone().add(d);
        if (this.getPlats().every((p) => Math.hypot(end.x - p.x, end.z - p.z) > footprint(p) + 0.6)) {
          this.fishJump = { a, b: end, t: 0 };
          this.fish.visible = true;
          this.splash(a);
        }
      }
      this.eventT = rand(2.5, 5);
    }

    // desert: a tumbleweed rolls past on the near side of the path
    if (this.weedRun) {
      const w = this.weedRun;
      w.t += dt;
      const p = w.a.clone().addScaledVector(w.dir, w.t * 2.4);
      p.y = 0.24 + Math.abs(Math.sin(w.t * 3.2)) * 0.35;
      this.weed.position.copy(p);
      this.weed.rotateOnWorldAxis(new V3(w.dir.z, 0, -w.dir.x), dt * 6);
      if (w.t > 6) {
        this.weed.visible = false;
        this.weedRun = null;
      }
    } else if (b.event === 'tumbleweed' && this.eventT < 0) {
      const dir = new V3(next.x - cur.x, 0, next.z - cur.z).normalize();
      const perp = new V3(-dir.z, 0, dir.x);
      if (perp.dot(CAM_SIDE) < 0) perp.negate();
      this.weedRun = { a: new V3(cur.x, 0, cur.z).addScaledVector(perp, rand(3.4, 4.4)).addScaledVector(dir, -6), dir, t: 0 };
      this.weed.visible = true;
      this.eventT = rand(5, 9);
    }
    void t;
  }

  private splash(at: THREE.Vector3) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.emit({
        pos: new V3(at.x, WATER_Y + 0.05, at.z),
        vel: new V3(Math.cos(a) * rand(0.6, 1.4), rand(1.5, 3), Math.sin(a) * rand(0.6, 1.4)),
        life: rand(0.4, 0.6), size: rand(0.04, 0.07), grav: 9, color: pick(['#ffffff', '#c5f6fa']),
      });
    }
  }

  /** Splash or dust for the character hitting the ground. */
  impact(at: THREE.Vector3) {
    if (this.waterW > 0.5) this.splash(at);
  }
}
