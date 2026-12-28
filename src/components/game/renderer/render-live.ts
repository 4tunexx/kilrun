import type * as THREE from 'three';
import { gatherDrawn } from './bloom-composer';
import { inkFor } from './cel-shading';
import { ShaderGate, withoutObjects } from './shader-gate';

const gates = new WeakMap<THREE.WebGLRenderer, ShaderGate>();

/**
 * `renderInked` for a view that is drawn again and again. New things join the picture once the
 * graphics card is ready for them, so opening a studio never freezes the page.
 * False: nothing was drawn yet. For a single picture use `renderInked`, which waits.
 */
export function renderLive(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): boolean {
  const ink = inkFor(renderer);
  let gate = gates.get(renderer);
  if (!gate) gates.set(renderer, (gate = new ShaderGate(renderer, ink.target)));
  const { drawn, lights } = gatherDrawn(scene);
  const unready = gate.check(scene, camera, drawn, JSON.stringify(lights));
  if (!unready) return false;
  withoutObjects(unready, () => ink.render(scene, camera));
  return unready.length === 0;
}

/** One picture, taken when everything in it is ready, without holding up the page. */
export async function renderWhenReady(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  while (!renderLive(renderer, scene, camera)) await new Promise((again) => setTimeout(again, 30));
}
