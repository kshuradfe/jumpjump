import * as THREE from 'three';
import { WATER_Y, type AmbientId } from './biomes';
import { pick, rand } from './util';

const V3 = THREE.Vector3;

/** A layer of small drifting things around the camera. Its weight fades it in and out between biomes. */
export interface Ambient {
  w: number;
  target: number;
  update(dt: number, t: number, focus: THREE.Vector3): void;
  snap(): void;
}

interface Mote {
  p: THREE.Vector3;
  v: THREE.Vector3;
  ph: number;
  s: number;
  age: number;
  life: number;
}
interface MoteCfg {
  n: number;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  colors?: string[];
  spawn(m: Mote, f: THREE.Vector3, first: boolean): void;
  /** returns false when the mote should respawn */
  step(m: Mote, dt: number, t: number): boolean;
  pose(m: Mote, t: number, o: THREE.Object3D): void;
}

const RANGE = 11;
const around = (f: THREE.Vector3, r = 10) => new V3(f.x + rand(-r, r), 0, f.z + rand(-r, r));

class Motes implements Ambient {
  w = 0;
  target = 0;
  private mesh: THREE.InstancedMesh;
  private ms: Mote[] = [];
  private o = new THREE.Object3D();
  private inited = false;
  private cfg: MoteCfg;

  constructor(scene: THREE.Scene, cfg: MoteCfg) {
    this.cfg = cfg;
    this.mesh = new THREE.InstancedMesh(cfg.geo, cfg.mat, cfg.n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color();
    for (let i = 0; i < cfg.n; i++) {
      this.ms.push({ p: new V3(), v: new V3(), ph: rand(0, Math.PI * 2), s: 1, age: 0, life: 1 });
      if (cfg.colors) this.mesh.setColorAt(i, c.set(pick(cfg.colors)));
    }
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  snap() {
    this.w = this.target;
  }

  update(dt: number, t: number, f: THREE.Vector3) {
    this.w += (this.target - this.w) * (1 - Math.exp(-1.2 * dt));
    const n = this.cfg.n;
    const vis = Math.round(this.w * n);
    if (vis === 0) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const o = this.o;
    for (let i = 0; i < n; i++) {
      const m = this.ms[i];
      if (!this.inited) this.cfg.spawn(m, f, true);
      if (i >= vis) {
        o.scale.setScalar(0);
      } else {
        const far = Math.abs(m.p.x - f.x) > RANGE || Math.abs(m.p.z - f.z) > RANGE;
        if (!this.cfg.step(m, dt, t) || far) this.cfg.spawn(m, f, false);
        o.position.copy(m.p);
        o.rotation.set(0, 0, 0);
        o.scale.setScalar(m.s);
        this.cfg.pose(m, t, o);
      }
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.inited = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Butterflies need two flapping wings, so they get their own pair of instanced meshes. */
class Butterflies implements Ambient {
  w = 0;
  target = 0;
  private n = 9;
  private left: THREE.InstancedMesh;
  private right: THREE.InstancedMesh;
  private bs: { p: THREE.Vector3; v: THREE.Vector3; ph: number }[] = [];
  private inited = false;
  private m = new THREE.Matrix4();
  private wing = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private one = new V3(1, 1, 1);
  private mirror = new THREE.Matrix4().makeScale(-1, 1, 1);

  constructor(scene: THREE.Scene) {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.16, 0.12, 0.15, -0.02);
    s.quadraticCurveTo(0.1, -0.1, 0, 0);
    const g = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.left = new THREE.InstancedMesh(g, mat, this.n);
    this.right = new THREE.InstancedMesh(g, mat, this.n);
    const c = new THREE.Color();
    for (let i = 0; i < this.n; i++) {
      c.set(pick(['#ffd43b', '#ffa8c5', '#a5d8ff', '#ffffff', '#ffc078']));
      this.left.setColorAt(i, c);
      this.right.setColorAt(i, c);
      this.bs.push({ p: new V3(), v: new V3(), ph: rand(0, 6.28) });
    }
    for (const m of [this.left, this.right]) {
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
    }
  }

  snap() {
    this.w = this.target;
  }

  private spawn(b: { p: THREE.Vector3; v: THREE.Vector3 }, f: THREE.Vector3) {
    b.p.copy(around(f, 8));
    b.p.y = rand(0.4, 1.4);
    b.v.set(rand(-1, 1), 0, rand(-1, 1)).setLength(0.6);
  }

  update(dt: number, t: number, f: THREE.Vector3) {
    this.w += (this.target - this.w) * (1 - Math.exp(-1.2 * dt));
    const vis = Math.round(this.w * this.n);
    this.left.visible = this.right.visible = vis > 0;
    if (!vis) return;
    for (let i = 0; i < this.n; i++) {
      const b = this.bs[i];
      if (!this.inited) this.spawn(b, f);
      let scale = 1;
      if (i >= vis) scale = 0;
      else {
        b.v.x += Math.sin(t * 1.3 + b.ph * 3) * dt * 1.2;
        b.v.z += Math.cos(t * 1.1 + b.ph * 2) * dt * 1.2;
        b.v.setLength(0.6);
        b.p.addScaledVector(b.v, dt);
        b.p.y = 0.9 + 0.45 * Math.sin(t * 0.9 + b.ph) + 0.08 * Math.sin(t * 7 + b.ph);
        if (Math.abs(b.p.x - f.x) > RANGE || Math.abs(b.p.z - f.z) > RANGE) this.spawn(b, f);
      }
      this.q.setFromEuler(this.e.set(0, Math.atan2(b.v.x, b.v.z), 0));
      this.m.compose(b.p, this.q, this.one.setScalar(scale));
      const flap = 0.95 * Math.sin(t * 15 + b.ph);
      this.wing.makeRotationZ(flap).premultiply(this.m);
      this.left.setMatrixAt(i, this.wing);
      this.wing.makeRotationZ(flap).premultiply(this.mirror).premultiply(this.m);
      this.right.setMatrixAt(i, this.wing);
    }
    this.inited = true;
    this.left.instanceMatrix.needsUpdate = true;
    this.right.instanceMatrix.needsUpdate = true;
  }
}

export function makeAmbients(scene: THREE.Scene): Record<AmbientId, Ambient> {
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.07);
  leafShape.quadraticCurveTo(0.06, 0, 0, 0.07);
  leafShape.quadraticCurveTo(-0.06, 0, 0, -0.07);

  return {
    leaves: new Motes(scene, {
      n: 24,
      geo: new THREE.ShapeGeometry(leafShape),
      mat: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
      colors: ['#7fc46e', '#a5d16c', '#f2b84b', '#e9864a'],
      spawn: (m, f, first) => {
        m.p.copy(around(f));
        m.p.y = first ? rand(0, 6) : rand(5, 7);
        m.v.set(0.25, -rand(0.3, 0.5), -0.12);
        m.s = rand(0.8, 1.3);
      },
      step: (m, dt, t) => {
        m.p.addScaledVector(m.v, dt);
        m.p.x += Math.sin(t * 1.6 + m.ph) * 0.45 * dt;
        m.p.z += Math.cos(t * 1.3 + m.ph) * 0.3 * dt;
        return m.p.y > 0.02;
      },
      pose: (m, t, o) => o.rotation.set(t * 1.4 + m.ph, t * 0.8 + m.ph, Math.sin(t * 2 + m.ph) * 0.8),
    }),
    snow: new Motes(scene, {
      n: 60,
      geo: new THREE.IcosahedronGeometry(0.045, 0),
      mat: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      spawn: (m, f, first) => {
        m.p.copy(around(f));
        m.p.y = first ? rand(0, 8) : rand(6, 8);
        m.v.set(0.15, -rand(0.6, 0.95), -0.08);
        m.s = rand(0.7, 1.3);
      },
      step: (m, dt, t) => {
        m.p.addScaledVector(m.v, dt);
        m.p.x += Math.sin(t * 1.2 + m.ph) * 0.25 * dt;
        return m.p.y > 0;
      },
      pose: () => {},
    }),
    sand: new Motes(scene, {
      n: 20,
      geo: new THREE.BoxGeometry(0.5, 0.012, 0.012),
      mat: new THREE.MeshBasicMaterial({ color: '#fff4d6', transparent: true, opacity: 0.85 }),
      spawn: (m, f) => {
        m.p.copy(around(f));
        m.p.y = rand(0.05, 0.7);
        m.v.set(1, 0, 1).setLength(rand(2.5, 4));
        m.age = 0;
        m.life = rand(1, 1.8);
      },
      step: (m, dt) => {
        m.age += dt;
        m.p.addScaledVector(m.v, dt);
        return m.age < m.life;
      },
      pose: (m, _t, o) => {
        o.rotation.y = -Math.PI / 4;
        const k = Math.sin((Math.PI * m.age) / m.life);
        o.scale.set(Math.max(0.001, k), 1, 1);
      },
    }),
    sparkles: new Motes(scene, {
      n: 18,
      geo: new THREE.OctahedronGeometry(0.06, 0),
      mat: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      spawn: (m, f) => {
        m.p.copy(around(f, 9));
        m.p.y = WATER_Y + 0.08;
        m.age = -rand(0, 1.5);
        m.life = rand(0.6, 1);
      },
      step: (m, dt) => {
        m.age += dt;
        return m.age < m.life;
      },
      pose: (m, _t, o) => {
        const k = m.age < 0 ? 0 : Math.sin((Math.PI * m.age) / m.life);
        o.scale.set(k * 0.8, k * 1.4, k * 0.8);
      },
    }),
    fireflies: new Motes(scene, {
      n: 24,
      geo: new THREE.SphereGeometry(0.045, 6, 4),
      mat: new THREE.MeshBasicMaterial({ color: '#d8ff7a' }),
      spawn: (m, f) => {
        m.p.copy(around(f, 9));
        m.p.y = rand(0.3, 2);
        m.v.set(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).setLength(0.3);
        m.age = 0;
        m.life = rand(6, 10);
      },
      step: (m, dt, t) => {
        m.age += dt;
        m.v.x += Math.sin(t * 0.9 + m.ph * 4) * dt * 0.5;
        m.v.z += Math.cos(t * 0.7 + m.ph * 3) * dt * 0.5;
        m.v.y = Math.sin(t * 0.8 + m.ph) * 0.15;
        m.v.setLength(0.3);
        m.p.addScaledVector(m.v, dt);
        return m.age < m.life;
      },
      pose: (m, t, o) => {
        const fade = Math.min(1, m.age, m.life - m.age);
        const blink = 0.55 + 0.45 * Math.sin(t * 2.4 + m.ph * 5);
        o.scale.setScalar(Math.max(0.001, fade * blink));
      },
    }),
    butterflies: new Butterflies(scene),
  };
}
