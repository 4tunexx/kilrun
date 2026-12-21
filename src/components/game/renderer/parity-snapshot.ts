import type * as THREE from 'three';

export interface ParityParts {
  label: 'play-test' | 'live';
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ambient: THREE.AmbientLight;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  tps: () => unknown;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const vec = (v: THREE.Vector3) => [r3(v.x), r3(v.y), r3(v.z)];

/**
 * Everything that decides how a frame looks and feels, in one JSON object, so Play Test and live
 * can be diffed value by value instead of by eye. Call `__kilrunParity()` in the browser console.
 */
export function parityValues(p: ParityParts): Record<string, unknown> {
  const { renderer, scene, camera, ambient, sun, hemi } = p;
  const fog = scene.fog as THREE.FogExp2 | null;
  const size = renderer.getSize({ x: 0, y: 0 } as THREE.Vector2);
  return {
    where: p.label,
    viewport: [size.x, size.y],
    pixelRatio: renderer.getPixelRatio(),
    shadows: { enabled: renderer.shadowMap.enabled, type: renderer.shadowMap.type },
    toneMapping: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
    camera: { fov: r3(camera.fov), aspect: r3(camera.aspect), near: camera.near, far: camera.far, pos: vec(camera.position) },
    fog: fog ? { color: fog.color.getHexString(), density: fog.density } : null,
    background: scene.background && 'getHexString' in scene.background ? (scene.background as THREE.Color).getHexString() : 'texture-or-none',
    ambient: { color: ambient.color.getHexString(), intensity: r3(ambient.intensity) },
    hemi: { sky: hemi.color.getHexString(), ground: hemi.groundColor.getHexString(), intensity: r3(hemi.intensity) },
    sun: {
      color: sun.color.getHexString(),
      intensity: r3(sun.intensity),
      pos: vec(sun.position),
      bias: sun.shadow.bias,
      normalBias: sun.shadow.normalBias,
      map: [sun.shadow.mapSize.x, sun.shadow.mapSize.y],
    },
    tps: p.tps(),
  };
}

export function registerParity(p: ParityParts): () => void {
  if (typeof window === 'undefined') return () => {};
  const w = window as unknown as { __kilrunParity?: () => Record<string, unknown> };
  w.__kilrunParity = () => parityValues(p);
  return () => {
    delete w.__kilrunParity;
  };
}
