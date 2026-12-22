/**
 * The things that keep a map moving without touching gameplay: scenery that
 * spins, orbits, floats or rises, and drifting particles. Play Test and the
 * live match both use this, so a map looks the same in each.
 */
import * as THREE from 'three';
import type { AmbientParticles, EditorEntity, MapEnvironment } from './map-document';

/** Where an ambient entity is at `ms`. Pure, so it can be tested. */
export function ambientPose(ent: EditorEntity, ms: number) {
  const a = ent.ambient ?? {};
  const t = ms / 1000;
  const period = Math.max(0.2, (a.periodMs ?? 4000) / 1000);
  const phase = a.phase ?? 0;
  const u = (((t / period + phase) % 1) + 1) % 1;
  const turn = (a.spin ?? 0) * t;
  let [x, y, z] = ent.position;
  if (a.pivot) {
    const rad = THREE.MathUtils.degToRad(turn % 360);
    const dx = x - a.pivot[0];
    const dz = z - a.pivot[1];
    x = a.pivot[0] + dx * Math.cos(rad) + dz * Math.sin(rad);
    z = a.pivot[1] - dx * Math.sin(rad) + dz * Math.cos(rad);
  }
  if (a.bob) y += Math.sin(u * Math.PI * 2) * a.bob;
  if (a.rise) y += u * a.rise;
  return {
    position: [x, y, z] as [number, number, number],
    yaw: (ent.rotation[1] + turn) % 360,
    /** A rising piece narrows as it climbs, so it fades out instead of popping. */
    scale: a.rise ? 1 - 0.75 * u : 1,
  };
}

/**
 * Move one entity's visual. Scenery only: anything that can be stood on or
 * walked into is left alone, because its collision would not move with it.
 */
export function tickAmbientMotion(root: THREE.Object3D, ent: EditorEntity, ms: number) {
  if (!ent.ambient || ent.solid !== false || ent.motion?.enabled) return;
  const pose = ambientPose(ent, ms);
  root.position.set(...pose.position);
  root.rotation.y = THREE.MathUtils.degToRad(pose.yaw);
  root.scale.set(ent.scale[0] * pose.scale, ent.scale[1], ent.scale[2] * pose.scale);
}

const PARTICLES: Record<Exclude<AmbientParticles, 'none'>, { color: string; count: number; size: number; drift: [number, number, number]; sway: number }> = {
  motes: { color: '#aab8c4', count: 300, size: 0.06, drift: [0.12, 0.18, 0.08], sway: 0.6 },
  embers: { color: '#b8714a', count: 350, size: 0.07, drift: [0.25, 0.9, 0.1], sway: 0.8 },
  dust: { color: '#bfae99', count: 450, size: 0.05, drift: [1.1, 0.05, 0.35], sway: 0.35 },
};

/** The box of air around the camera that the particles wrap inside. */
const AIR = new THREE.Vector3(56, 28, 56);

export function createAmbientParticles(env: MapEnvironment): { points: THREE.Points; dispose: () => void } | null {
  const kind = env.particles ?? 'none';
  if (kind === 'none' || !PARTICLES[kind]) return null;
  const spec = PARTICLES[kind];

  const seeds = new Float32Array(spec.count * 3);
  const extra = new Float32Array(spec.count);
  // A fixed sequence, so the same map looks the same every time.
  let s = 7;
  const next = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < spec.count; i += 1) {
    seeds.set([next() * AIR.x, next() * AIR.y, next() * AIR.z], i * 3);
    extra[i] = next();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(extra, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(env.particleColor || spec.color) },
      uSize: { value: spec.size },
      uDrift: { value: new THREE.Vector3(...spec.drift) },
      uSway: { value: spec.sway },
      uAir: { value: AIR.clone() },
      uHeight: { value: 720 },
    },
    vertexShader: `
      uniform float uTime, uSize, uSway, uHeight;
      uniform vec3 uDrift, uAir;
      attribute float seed;
      varying float vAlpha;
      void main() {
        vec3 p = position + uDrift * uTime * (0.6 + seed * 0.8);
        p.x += sin(uTime * (0.4 + seed) + seed * 31.0) * uSway;
        p.z += cos(uTime * (0.3 + seed) + seed * 17.0) * uSway;
        // Wrap around the camera, so any size of map is filled.
        p = mod(p - cameraPosition + uAir * 0.5, uAir) - uAir * 0.5 + cameraPosition;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (0.5 + seed) * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z, 1.0, 14.0);
        float dist = -mv.z;
        float twinkle = 0.65 + 0.35 * sin(uTime * (1.0 + seed * 3.0) + seed * 57.0);
        vAlpha = twinkle * smoothstep(0.8, 4.0, dist) * (1.0 - smoothstep(uAir.x * 0.3, uAir.x * 0.5, dist));
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.2, 1.0, d)) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a * 0.45);
      }`,
  });

  const points = new THREE.Points(geometry, material);
  points.name = '__ambient_particles';
  points.userData.skipBloom = true;
  points.frustumCulled = false;
  points.raycast = () => {};
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    material.uniforms.uTime!.value = (performance.now() / 1000) % 3600;
    material.uniforms.uHeight!.value = renderer.getDrawingBufferSize(size).y;
  };
  return {
    points,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
