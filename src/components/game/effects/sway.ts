/**
 * Life for loose pieces (capes, tails, wings, charms): an idle ripple that grows
 * and trails behind when the wearer moves. Driven by the render itself, so it
 * works the same in the editors, the shop and a match without a tick to call.
 *
 * The first frame is always the built shape, which keeps still pictures clean.
 */
import * as THREE from 'three';

export type SwayKind =
  /** Hangs from a point and streams backwards (-Z): capes and tails. */
  | 'trail'
  /** Beats about the middle of the back. */
  | 'flap'
  /** Floats up and down. */
  | 'bob'
  /** Flames: stretches and shrinks from the top. */
  | 'flicker'
  /** A charm on a string: swings as one piece about its origin. */
  | 'swing';

export interface SwayOptions {
  kind: SwayKind;
  /** Where it is held, in the group's own space. */
  root?: [number, number, number];
  /** How far from the root the loose end is. */
  length?: number;
  /** Strength of the idle movement. */
  amount?: number;
  /** Beats per second, roughly. */
  rate?: number;
  /** Sideways wag, for tails. */
  wag?: number;
}

/** How fast the wearer is moving, smoothed, plus the time the piece has lived. */
function motion() {
  const last = new THREE.Vector3();
  const now = new THREE.Vector3();
  let time = -1;
  let age = 0;
  let speed = 0;
  return (object: THREE.Object3D) => {
    const stamp = performance.now() / 1000;
    const dt = time < 0 ? 0 : stamp - time;
    // Several cameras can draw the same frame; advance once.
    if (time >= 0 && dt < 0.004) return null;
    time = stamp;
    object.getWorldPosition(now);
    if (dt > 0) {
      const raw = Math.min(8, now.distanceTo(last) / Math.max(dt, 1 / 120));
      // A teleport or respawn is not running.
      speed += ((raw >= 8 ? 0 : raw) - speed) * Math.min(1, dt * 5);
      age += Math.min(dt, 0.05);
    }
    last.copy(now);
    return { age, ease: Math.min(1, age / 0.8), run: Math.min(1, speed / 5) };
  };
}

export function addSway(group: THREE.Object3D, options: SwayOptions, filter?: (mesh: THREE.Mesh) => boolean): void {
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && (!filter || filter(mesh))) meshes.push(mesh);
  });
  const driver = meshes[0];
  if (!driver) return;
  const sample = motion();
  const { kind } = options;
  const amount = options.amount ?? 1;
  const rate = options.rate ?? 1;
  const root = new THREE.Vector3(...(options.root ?? [0, 0, 0]));
  const length = options.length ?? 0.5;

  if (kind === 'swing') {
    const phase = Math.random() * 6;
    driver.frustumCulled = false;
    driver.onBeforeRender = () => {
      const m = sample(group);
      if (!m) return;
      const k = amount * m.ease;
      group.rotation.z = Math.sin(m.age * 3.1 * rate + phase) * (0.16 + 0.35 * m.run) * k;
      group.rotation.x = (Math.sin(m.age * 2.3 * rate + phase) * 0.1 + Math.sin(m.age * 9) * 0.25 * m.run) * k;
    };
    return;
  }

  // Each mesh is bent in the group's space, then put back into its own.
  const parts = meshes.map((mesh) => {
    mesh.geometry = mesh.geometry.clone();
    mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    for (let o: THREE.Object3D | null = mesh; o && o !== group; o = o.parent) {
      o.updateMatrix();
      matrix.premultiply(o.matrix);
    }
    const attribute = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const inGroup = new Float32Array(attribute.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < attribute.count; i++) v.fromBufferAttribute(attribute, i).applyMatrix4(matrix).toArray(inGroup, i * 3);
    return { attribute, inGroup, back: matrix.clone().invert() };
  });

  const v = new THREE.Vector3();
  driver.onBeforeRender = () => {
    const m = sample(group);
    if (!m) return;
    const beat = m.age * Math.PI * 2 * rate;
    for (const part of parts) {
      for (let i = 0; i < part.attribute.count; i++) {
        v.fromArray(part.inGroup, i * 3);
        bend(v, m, beat);
        v.applyMatrix4(part.back);
        part.attribute.setXYZ(i, v.x, v.y, v.z);
      }
      part.attribute.needsUpdate = true;
    }
  };

  function bend(p: THREE.Vector3, m: { ease: number; run: number; age: number }, beat: number) {
    if (kind === 'bob') {
      p.y += Math.sin(beat) * 0.018 * amount * m.ease;
    } else if (kind === 'flicker') {
      const down = Math.max(0, root.y - p.y);
      p.y -= down * (Math.sin(m.age * 37) * 0.22 + Math.sin(m.age * 23) * 0.16 + m.run * 0.6) * amount * m.ease;
    } else if (kind === 'flap') {
      const out = Math.abs(p.x) - root.x;
      if (out <= 0) return;
      const angle = (Math.sin(beat) * (0.16 + 0.22 * m.run) - 0.12 * m.run) * amount * m.ease;
      p.x = Math.sign(p.x) * (root.x + out * Math.cos(angle));
      p.z -= out * Math.sin(angle);
    } else {
      // 0 where it is held, 1 at the loose end.
      const w = Math.min(1, p.distanceTo(root) / length);
      const free = w * w * m.ease;
      const ripple = Math.sin(beat - w * 4.2);
      // Only ever away from the body, so cloth does not cut into the legs.
      p.z -= free * (m.run * 0.42 + (0.5 + 0.5 * ripple) * (0.05 + 0.09 * m.run) * amount);
      p.y += free * m.run * 0.2;
      p.x += free * Math.sin(beat * 0.5 - w * 2.6) * (options.wag ?? 0.015) * (1 + m.run);
      // Tails also curl up and down.
      p.y += free * Math.sin(beat - w * 3) * (options.wag ?? 0) * 0.6;
    }
  }
}
