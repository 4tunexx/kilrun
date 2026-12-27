/**
 * Fire, smoke, sparks, aura, frost and blood: each is one cloud of soft points
 * moved on the GPU. It runs off the render itself, so it burns the same in the
 * editors and in a match.
 */
import * as THREE from 'three';

export type WeaponEffect = 'fire' | 'smoke' | 'sparks' | 'aura' | 'frost' | 'drip';

/** count, point size (m), seconds per life, length covered along the gun (m). */
const SHAPE: Record<WeaponEffect, [number, number, number, number]> = {
  fire: [70, 0.05, 0.8, 0.22],
  smoke: [30, 0.075, 2, 0.16],
  sparks: [40, 0.016, 0.6, 0.18],
  aura: [70, 0.028, 2.6, 0.6],
  frost: [45, 0.018, 1.8, 0.4],
  drip: [22, 0.026, 1.1, 0.24],
};

const VERTEX = `
attribute vec4 seed;
uniform float uTime;
uniform float uLife;
uniform float uSize;
uniform float uLength;
uniform float uViewHeight;
uniform int uKind;
uniform vec3 uUp;
varying float vAge;
varying float vSeed;

void main() {
  float age = fract(uTime / (uLife * (0.7 + seed.x * 0.6)) + seed.y);
  float a = seed.z * 6.2831853;
  vec3 p = vec3((seed.w - 0.5) * uLength, 0.0, (seed.x - 0.5) * 0.03);
  float grow = 1.0 - age * 0.6;
  if (uKind == 0) {
    p += uUp * age * (0.06 + seed.x * 0.07);
    p.x += sin(age * 9.0 + a) * 0.012 * age;
    p.z += cos(age * 7.0 + a) * 0.012 * age;
    grow = 1.0 - age * 0.75;
  } else if (uKind == 1) {
    p += uUp * age * 0.16;
    p.x += sin(age * 3.0 + a) * 0.03 * age;
    grow = 0.5 + age;
  } else if (uKind == 2) {
    vec3 way = vec3(cos(a), sin(a) * (seed.x - 0.3), sin(a * 1.7));
    p += way * age * (0.04 + seed.x * 0.08) - uUp * age * age * 0.07;
    grow = 1.0 - age;
  } else if (uKind == 3) {
    float turn = a + uTime * (0.8 + seed.x);
    float radius = 0.075 + seed.y * 0.03;
    p.y += cos(turn) * radius;
    p.z += sin(turn) * radius;
    grow = 0.55 + 0.45 * sin(turn * 2.0 + a);
  } else if (uKind == 4) {
    p.y += 0.07;
    p -= uUp * age * 0.17;
    p.x += sin(age * 5.0 + a) * 0.015;
    grow = 0.6 + 0.4 * sin(uTime * 6.0 + a);
  } else {
    p -= uUp * age * age * 0.22;
    grow = 1.0 - age * 0.3;
  }
  vAge = age;
  vSeed = seed.x;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float scale = length(modelViewMatrix[0].xyz);
  gl_PointSize = uSize * scale * grow * uViewHeight * 0.5 * projectionMatrix[1][1] / max(0.05, -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = `
uniform vec3 uColor;
uniform vec3 uAccent;
uniform float uBright;
uniform int uKind;
varying float vAge;
varying float vSeed;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  // Blood falls as long thin drops.
  if (uKind == 5) q.x *= 2.8;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;
  float soft = smoothstep(1.0, uKind == 5 ? 0.6 : 0.0, d);
  float fade = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
  vec3 color;
  float alpha = soft * fade;
  if (uKind == 0) { color = mix(uAccent, uColor, smoothstep(0.0, 0.6, vAge)); alpha *= 0.55; }
  else if (uKind == 1) { color = mix(uColor, uAccent, vAge); alpha *= 0.55; }
  else if (uKind == 5) { color = mix(uColor, uAccent, vSeed); alpha = soft * (1.0 - smoothstep(0.8, 1.0, vAge)); }
  else color = mix(uColor, uAccent, step(0.7, vSeed));
  gl_FragColor = vec4(color * uBright, alpha);
  #include <colorspace_fragment>
}
`;

const KINDS: WeaponEffect[] = ['fire', 'smoke', 'sparks', 'aura', 'frost', 'drip'];

/** A repeatable scatter, so two copies of a skin look the same. */
function scatter(count: number): Float32Array {
  let state = 9301;
  return Float32Array.from({ length: count * 4 }, () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  });
}

export function buildEffect(
  kind: WeaponEffect,
  options: { color: string; accent: string; glow: number; speed: number }
): THREE.Points {
  const [count, size, life, length] = SHAPE[kind];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(scatter(count), 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.max(length, 0.25));
  const solid = kind === 'smoke' || kind === 'drip';
  const uniforms = {
    uTime: { value: 0.35 },
    uLife: { value: life / options.speed },
    uSize: { value: size },
    uLength: { value: length },
    uViewHeight: { value: 600 },
    uKind: { value: KINDS.indexOf(kind) },
    uUp: { value: new THREE.Vector3(0, 1, 0) },
    uColor: { value: new THREE.Color(options.color) },
    uAccent: { value: new THREE.Color(options.accent) },
    uBright: { value: 1 + options.glow * 0.5 },
  };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending,
    })
  );
  const buffer = new THREE.Vector2();
  const turn = new THREE.Quaternion();
  points.frustumCulled = false;
  points.onBeforeRender = (renderer) => {
    uniforms.uTime.value = performance.now() / 1000;
    uniforms.uViewHeight.value = renderer.getDrawingBufferSize(buffer).y;
    // Flames rise and blood falls in the world, however the gun is tilted.
    points.getWorldQuaternion(turn).invert();
    uniforms.uUp.value.set(0, 1, 0).applyQuaternion(turn);
  };
  return points;
}
