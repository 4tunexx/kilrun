import type * as THREE from 'three';

const MOST = 256;
const kept = new WeakMap<THREE.WebGLRenderer, WeakSet<object>>();

/**
 * three.js throws a shader away with the last material using it. Fights are full of short-lived
 * sparks, puffs and flashes, so the same few shaders were rebuilt over and over (5 to 100 ms each).
 * Call after drawing: every built-in shader seen stays until the renderer itself goes.
 */
export function keepPrograms(renderer: THREE.WebGLRenderer): void {
  const programs = renderer.info.programs;
  if (!programs || programs.length > MOST) return;
  let mine = kept.get(renderer);
  if (!mine) kept.set(renderer, (mine = new WeakSet()));
  for (const program of programs) {
    if (mine.has(program)) continue;
    mine.add(program);
    // A hand-written shader gets a new number each time, so its old program would never be found again.
    if (!/^\d/.test(program.cacheKey)) program.usedTimes += 1;
  }
}
