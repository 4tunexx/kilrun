import type * as THREE from 'three';
import { disposeInk } from './cel-shading';

/** Release the WebGL context so editor / match remounts don't black out avatars. */
export function disposeRendererHard(renderer: THREE.WebGLRenderer | null | undefined) {
  if (!renderer) return;
  disposeInk(renderer);
  try {
    renderer.dispose();
  } catch {
    /* ignore */
  }
  try {
    renderer.forceContextLoss();
  } catch {
    /* ignore — some platforms / OffscreenCanvas */
  }
}
