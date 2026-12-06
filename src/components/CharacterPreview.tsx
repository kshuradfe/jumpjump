import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { applyWobble, buildModel, disposeModel, type CharModel } from '../game/characters';

/** A small turntable that shows one character, bouncing gently on a pedestal. */
export function CharacterPreview({ id }: { id: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ set: (id: string) => void } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    // looking slightly left of the model puts it right of centre, clear of the name and intro text
    camera.position.set(-0.45, 1.6, 5.2);
    camera.lookAt(-0.45, 0.62, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xaeb3c2, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 5, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.3, 48), new THREE.MeshLambertMaterial({ color: '#f5f5f3' }));
    ped.position.y = -0.15;
    ped.receiveShadow = true;
    scene.add(ped);

    const turn = new THREE.Group();
    const sq = new THREE.Group();
    turn.add(sq);
    scene.add(turn);
    let model: CharModel | null = null;

    api.current = {
      set(nid) {
        if (model) {
          sq.remove(model.group);
          disposeModel(model);
        }
        model = buildModel(nid);
        sq.add(model.group);
      },
    };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const t = (now - t0) / 1000;
      turn.rotation.y = Math.sin(t * 0.6) * 0.9;
      // a little hop every 2.4 s with squash on take-off and landing
      const ph = (t % 2.4) / 2.4;
      let y = 0;
      let s = 1 + 0.02 * Math.sin(t * 3.3);
      if (ph < 0.12) s = 1 - 0.25 * Math.sin((ph / 0.12) * Math.PI);
      else if (ph < 0.42) {
        const k = (ph - 0.12) / 0.3;
        y = 0.55 * 4 * k * (1 - k);
        s = 1 + 0.12 * (1 - Math.abs(k - 0.5) * 2) * 0.5;
      } else if (ph < 0.55) s = 1 - 0.2 * Math.sin(((ph - 0.42) / 0.13) * Math.PI);
      sq.position.y = y;
      const sx = 1 / Math.sqrt(s);
      sq.scale.set(sx, s, sx);
      if (model) {
        model.tick?.(t, 0);
        applyWobble(model, 0.15 * Math.sin(t * 2.1), 0.12 * Math.sin(t * 2.7));
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (model) disposeModel(model);
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.set(id);
  }, [id]);

  return <div className="preview" ref={hostRef} />;
}
