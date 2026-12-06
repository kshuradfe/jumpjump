import * as THREE from 'three';

const tmp = new THREE.Vector3();

/** A small DOM label pinned to a point in the 3D world (rabbit status, crumble countdown). */
export class Tag {
  private el: HTMLDivElement;
  private layer: HTMLElement;
  private html = '';

  constructor(layer: HTMLElement, cls: string) {
    this.layer = layer;
    this.el = document.createElement('div');
    this.el.className = 'tag3d ' + cls;
    this.el.style.opacity = '0';
    layer.appendChild(this.el);
  }

  set(html: string) {
    if (html === this.html) return;
    this.html = html;
    this.el.innerHTML = html;
  }

  /** Place above `pos`; opacity 0 hides it. */
  place(pos: THREE.Vector3, camera: THREE.Camera, opacity = 1, scale = 1) {
    tmp.copy(pos).project(camera);
    const x = (tmp.x * 0.5 + 0.5) * this.layer.clientWidth;
    const y = (-tmp.y * 0.5 + 0.5) * this.layer.clientHeight;
    this.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%) scale(${scale})`;
    this.el.style.opacity = String(opacity);
  }

  hide() {
    this.el.style.opacity = '0';
  }

  remove() {
    this.el.remove();
  }
}
