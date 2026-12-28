'use client';

/**
 * Live preview of a skill-tree power's effect for the Power Editor. It plays
 * the same PowerFx the match uses, on a stand-in character, from the draft's
 * unsaved look, so colour / intensity / size edits show at once.
 */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { PowerFx } from '../effects/power-fx';
import type { PowerFxStyle } from '@shared/power-definitions';

/** The synced ability slot this draft plays through. */
export type PreviewSlot = 'slam' | 'thunder' | 'hook' | 'backflip' | 'berserk' | 'fly' | 'bullet' | 'visibility';

export function PowerFxPreview({
  slot,
  fx,
  radius,
  height = 210,
}: {
  slot: PreviewSlot;
  fx: PowerFxStyle | undefined;
  /** Damage radius in metres (slam / thunder). */
  radius: number;
  height?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const live = useRef({ slot, fx, radius });
  live.current = { slot, fx, radius };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      host.textContent = 'Preview needs WebGL.';
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setClearColor(0x0b1220, 1);
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b1220, 14, 40);
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1c2333, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(3, 6, 2);
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(30, 48),
      new THREE.MeshBasicMaterial({ color: 0x131c2e })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const grid = new THREE.GridHelper(40, 40, 0x2a3a58, 0x1b2740);
    grid.position.y = 0.01;
    scene.add(grid);

    // Stand-in character (1.75 m) and a few targets so shockwave falloff is readable.
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 1.1, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.6 })
    );
    body.position.y = 0.88;
    scene.add(body);
    const dummies: THREE.Mesh[] = [];
    const dummyMat = new THREE.MeshStandardMaterial({ color: 0xb4423a, roughness: 0.7 });
    for (const [x, z] of [[2, 0.6], [-3.2, 1.4], [0.5, -4.5]] as const) {
      const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.0, 5, 10), dummyMat);
      d.position.set(x, 0.8, z);
      scene.add(d);
      dummies.push(d);
    }

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const fxLayer = new PowerFx(scene);
    const origin = new THREE.Vector3(0, 0, 0);

    const resize = () => {
      const w = host.clientWidth || 300;
      const h = host.clientHeight || height;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    let last = performance.now();
    let cycleStart = 0;
    let primed = false;
    let cycleSlot: PreviewSlot | null = null;
    let impactDone = false;
    let armed = false;
    const ability: Record<string, number> = {};
    const zero = () => {
      for (const k of Object.keys(ability)) ability[k] = 0;
    };

    const frame = (nowMs: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (nowMs - last) / 1000);
      last = nowMs;
      const { slot: sl, fx: style, radius: rad } = live.current;
      const wall = Date.now();

      fxLayer.setOptions({ styleOverride: { [sl]: style ?? {} }, thunderRadius: rad || 5 });
      // Frame the whole area the effect covers.
      const reach = Math.max(4.5, (sl === 'slam' || sl === 'thunder' ? rad : 3) * 1.25) * (style?.size ?? 1);
      const dist = Math.max(5.5, reach * 1.5);
      camera.position.set(dist * 0.62, dist * 0.48 + 1, dist * 0.78);
      camera.lookAt(0, 0.9, 0);

      if (!primed || cycleSlot !== sl) {
        // First sighting only records the stamps, so nothing plays yet.
        fxLayer.pruneActors([]);
        zero();
        fxLayer.trackActor('preview', ability, origin);
        primed = true;
        cycleSlot = sl;
        cycleStart = wall + 400;
        impactDone = false;
        armed = false;
      }
      const since = wall - cycleStart;
      if (since > 0 && !armed) {
        armed = true;
        // Activate.
        const dur = sl === 'slam' ? 900 : sl === 'berserk' || sl === 'fly' || sl === 'bullet' || sl === 'visibility' ? 2600 : 700;
        ability[`${sl}EndsAt`] = wall + dur;
        impactDone = false;
      }
      if (sl === 'slam') {
        const k = since / 900;
        body.position.y = 0.88 + (k > 0 && k < 1 ? Math.sin(k * Math.PI) * 2.6 : 0);
        if (since >= 900 && !impactDone) {
          impactDone = true;
          ability.slamEndsAt = 0;
          ability.slamImpactAt = wall;
          ability.slamImpactX = 0;
          ability.slamImpactY = 0;
          ability.slamImpactRadius = rad || 5;
        }
      } else {
        body.position.y = 0.88;
      }
      if (sl === 'backflip' || sl === 'hook') {
        // The character darts, so the streak has somewhere to go.
        const k = since / 400;
        body.position.z = k > 0 && k < 1 ? k * 2.5 : since >= 400 ? 2.5 : 0;
        origin.z = body.position.z;
      } else {
        body.position.z = 0;
        origin.z = 0;
      }
      // Shockwave visibly shoves the dummies a little, scaled by distance.
      for (const d of dummies) d.rotation.z = 0;
      const total = sl === 'slam' ? 4200 : sl === 'berserk' || sl === 'fly' || sl === 'bullet' || sl === 'visibility' ? 4800 : 3000;
      if (since > total) {
        // Next loop: release everything, then re-arm.
        if (since > total + 300) {
          zero();
          fxLayer.trackActor('preview', ability, origin);
          cycleStart = wall + 200;
          impactDone = false;
          armed = false;
          body.position.z = 0;
          origin.z = 0;
        } else {
          zero();
        }
      }
      const speed = new THREE.Vector3();
      fxLayer.trackActor('preview', ability, origin, speed.set(0, 0, 0));
      fxLayer.update(dt);
      fxLayer.consumeShake();
      renderInked(renderer, scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      fxLayer.dispose();
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      renderer.domElement.remove();
    };
  }, [height]);

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden rounded-lg border border-white/10 bg-black/40"
      style={{ height }}
    />
  );
}
