import * as THREE from 'three';
import { topY, type Platform } from './platforms';
import { lerp, pick, rand, smooth } from './util';

interface Particle {
  m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  alive: boolean;
  t: number;
  life: number;
  vel: THREE.Vector3;
  size: number;
  drag: number;
  grav: number;
  mode: 'fade' | 'in';
}
export interface EmitOpts {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  size: number;
  drag?: number;
  grav?: number;
  color?: string;
  /** 'in' particles fade in and shrink as they converge (used while charging) */
  mode?: 'fade' | 'in';
}
interface Ripple {
  m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  plat: Platform;
  t: number;
  maxR: number;
  life: number;
}
interface Floater {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  t: number;
  life: number;
}

const PGEO = new THREE.IcosahedronGeometry(1, 0);
const RGEO = new THREE.RingGeometry(0.86, 1, 64);
RGEO.rotateX(-Math.PI / 2);
const tmp = new THREE.Vector3();

/** Particles, perfect-landing ripples and floating score text. */
export class Effects {
  private parts: Particle[] = [];
  private ripples: Ripple[] = [];
  private floats: Floater[] = [];
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private layer: HTMLElement;

  constructor(scene: THREE.Scene, camera: THREE.Camera, layer: HTMLElement) {
    this.scene = scene;
    this.camera = camera;
    this.layer = layer;
  }

  emit(o: EmitOpts) {
    let p = this.parts.find((q) => !q.alive);
    if (!p) {
      if (this.parts.length >= 260) return;
      const m = new THREE.Mesh(PGEO, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      this.scene.add(m);
      p = { m, alive: false, t: 0, life: 1, vel: new THREE.Vector3(), size: 0.1, drag: 0, grav: 0, mode: 'fade' };
      this.parts.push(p);
    }
    p.alive = true;
    p.t = 0;
    p.life = o.life;
    p.vel.copy(o.vel);
    p.size = o.size;
    p.drag = o.drag ?? 0;
    p.grav = o.grav ?? 0;
    p.mode = o.mode ?? 'fade';
    p.m.visible = true;
    p.m.position.copy(o.pos);
    p.m.material.color.set(o.color ?? '#ffffff');
  }

  ripple(plat: Platform, delay: number, maxR: number, color: string) {
    const m = new THREE.Mesh(RGEO, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, opacity: 0 }));
    m.visible = false;
    this.scene.add(m);
    this.ripples.push({ m, plat, t: -delay, maxR, life: 0.75 });
  }

  floatText(text: string, pos: THREE.Vector3, cls = '', delay = 0) {
    const el = document.createElement('div');
    el.className = 'ft ' + cls;
    el.textContent = text;
    el.style.opacity = '0';
    this.layer.appendChild(el);
    this.floats.push({ el, pos: pos.clone(), t: -delay, life: cls === 'small' ? 1.6 : 1.05 });
  }

  dust(plat: Platform, pos: THREE.Vector3, n = 12, col = '#ffffff') {
    const y = topY(plat) + 0.05;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
      const sp = rand(2, 3.4);
      this.emit({
        pos: new THREE.Vector3(pos.x + Math.cos(a) * 0.25, y, pos.z + Math.sin(a) * 0.25),
        vel: new THREE.Vector3(Math.cos(a) * sp, rand(0.6, 1.6), Math.sin(a) * sp),
        life: rand(0.35, 0.55), size: rand(0.06, 0.11), drag: 5, grav: 4, color: col,
      });
    }
  }

  burst(pos: THREE.Vector3, cols: string[], n = 26) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = rand(0.2, 1);
      const sp = rand(2, 5);
      this.emit({
        pos: pos.clone(),
        vel: new THREE.Vector3(Math.cos(a) * sp * u, rand(3, 7), Math.sin(a) * sp * u),
        life: rand(0.6, 1), size: rand(0.06, 0.12), drag: 1.5, grav: 12, color: pick(cols),
      });
    }
  }

  update(dt: number) {
    for (const p of this.parts) {
      if (!p.alive) continue;
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) {
        p.alive = false;
        p.m.visible = false;
        continue;
      }
      p.vel.y -= p.grav * dt;
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.m.position.addScaledVector(p.vel, dt);
      const sc = p.mode === 'in' ? p.size * (1 - k * 0.75) : p.size * (1 - k * k);
      p.m.scale.setScalar(Math.max(sc, 0.001));
      p.m.material.opacity = p.mode === 'in' ? Math.min(1, k * 5) : 1 - k;
    }

    this.ripples = this.ripples.filter((r) => {
      r.t += dt;
      if (r.t < 0) return true;
      const k = r.t / r.life;
      if (k >= 1) {
        this.scene.remove(r.m);
        r.m.material.dispose();
        return false;
      }
      const s = lerp(0.2, r.maxR, 1 - (1 - k) ** 3);
      r.m.visible = true;
      r.m.scale.set(s, 1, s);
      r.m.position.set(r.plat.x, topY(r.plat) + 0.02, r.plat.z);
      r.m.material.opacity = 0.95 * (1 - k);
      return true;
    });

    const W = this.layer.clientWidth;
    const Hh = this.layer.clientHeight;
    this.floats = this.floats.filter((f) => {
      f.t += dt;
      if (f.t < 0) return true;
      if (f.t >= f.life) {
        f.el.remove();
        return false;
      }
      tmp.copy(f.pos);
      tmp.y += f.t * 1.1;
      tmp.project(this.camera);
      const x = (tmp.x * 0.5 + 0.5) * W;
      const y = (-tmp.y * 0.5 + 0.5) * Hh;
      const pop = f.t < 0.18 ? 0.4 + 1.0 * smooth(f.t / 0.18) + 0.25 * Math.sin((f.t / 0.18) * Math.PI) : 1;
      f.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${pop})`;
      f.el.style.opacity = String(1 - Math.max(0, (f.t - (f.life - 0.35)) / 0.35));
      return true;
    });
  }

  clear() {
    for (const r of this.ripples) {
      this.scene.remove(r.m);
      r.m.material.dispose();
    }
    this.ripples = [];
    for (const f of this.floats) f.el.remove();
    this.floats = [];
    for (const p of this.parts) {
      p.alive = false;
      p.m.visible = false;
    }
  }

  dispose() {
    this.clear();
    for (const p of this.parts) {
      this.scene.remove(p.m);
      p.m.material.dispose();
    }
    this.parts = [];
  }
}
