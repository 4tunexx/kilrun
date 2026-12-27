/**
 * Monster parts for bosses: eyes, mouths, bones and claws. Head pieces are built
 * around the centre of the head (radius R, facing +Z), chest and back pieces
 * around the spine, and hand pieces around the palm with the fingers along +X.
 */
import * as THREE from 'three';
import { addSway } from '../effects/sway';
import { add, ball, cone, disc, ring, slab, taper, dome, rounded, R, type Build } from './kit-shapes';

const PI = Math.PI;
/** Where the front of the head is at height `y` and sideways offset `x`. */
const face = (x: number, y: number) => Math.sqrt(Math.max(0, R * R - x * x - y * y));
/** A cone whose tip points along `dir`, its base at `at`. */
function spike(g: THREE.Object3D, mat: THREE.Material, at: [number, number, number], dir: [number, number, number], length: number, radius: number) {
  const d = new THREE.Vector3(...dir).normalize();
  const mesh = add(g, cone(radius, length, 10), mat, [at[0] + (d.x * length) / 2, at[1] + (d.y * length) / 2, at[2] + (d.z * length) / 2]);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  return mesh;
}
function eye(g: THREE.Object3D, white: THREE.Material, pupil: THREE.Material, at: [number, number, number], r: number) {
  add(g, ball(r), white, at);
  add(g, ball(r * 0.45), pupil, [at[0], at[1], at[2] + r * 0.72], [0, 0, 0], [0.55, 1, 0.6]);
}

// ── Eyes ────────────────────────────────────────────────────────────────────

const glareEyes: Build = (g, p) => {
  for (const s of [-1, 1]) {
    const at: [number, number, number] = [0.082 * s, -0.035, face(0.082, 0.035) - 0.004];
    add(g, ball(0.048), p.dark, at, [0, 0.35 * s, 0], [1.15, 0.8, 0.5]);
    add(g, ball(0.034), p.glow, [at[0], at[1], at[2] + 0.014], [0, 0.35 * s, 0.35 * s], [1.2, 0.55, 0.5]);
    add(g, ball(0.01), p.dark, [at[0], at[1], at[2] + 0.033], [0, 0, 0], [0.45, 1.4, 0.5]);
    // Heavy brow, low in the middle.
    add(g, taper([[0.02 * s, 0.005, face(0.02, 0.005) + 0.012], [0.09 * s, 0.038, face(0.09, 0.038) + 0.022], [0.15 * s, 0.03, face(0.15, 0.03) + 0.008]], 0.022, 0.01), p.main);
  }
};

const cyclopsEye: Build = (g, p) => {
  const z = face(0, 0.01) - 0.03;
  eye(g, p.trim, p.dark, [0, -0.01, z], 0.082);
  add(g, ring(0.05, 0.012), p.glow, [0, -0.01, z + 0.071]);
  add(g, ring(0.086, 0.02), p.main, [0, -0.01, z + 0.03]);
  add(g, dome(0.094, 1.05), p.main, [0, -0.01, z], [0.55, 0, 0]);
};

const spiderEyes: Build = (g, p) => {
  for (const [x, y, r] of [[0.05, -0.04, 0.038], [0.12, -0.02, 0.026], [0.06, 0.04, 0.022], [0.13, 0.05, 0.017]] as const) {
    for (const s of [-1, 1]) {
      const at: [number, number, number] = [x * s, y, face(x, y)];
      add(g, ball(r * 1.25), p.dark, [at[0] * 0.97, at[1], at[2] * 0.95]);
      add(g, ball(r), p.glow, at);
      add(g, ball(r * 0.25), p.trim, [at[0] - r * 0.3, at[1] + r * 0.35, at[2] + r * 0.85]);
    }
  }
};

const stalkEyes: Build = (g, p) => {
  for (const s of [-1, 1]) {
    add(g, taper([[0.08 * s, 0.17, 0.08], [0.15 * s, 0.3, 0.11], [0.14 * s, 0.4, 0.17]], 0.038, 0.022), p.main);
    eye(g, p.trim, p.dark, [0.14 * s, 0.42, 0.18], 0.058);
    add(g, ring(0.03, 0.008), p.glow, [0.14 * s, 0.42, 0.226]);
  }
};

// ── Mouths ──────────────────────────────────────────────────────────────────

const fangGrin: Build = (g, p) => {
  const arc = (x: number) => -0.1 + x * x * 2.6;
  const lip: [number, number, number][] = [-0.11, -0.055, 0, 0.055, 0.11].map((x) => [x, arc(x), face(x, arc(x)) + 0.004]);
  add(g, taper(lip, 0.016, 0.016, 0.014), p.dark);
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.022;
    const fang = Math.abs(i) === 3;
    spike(g, p.trim, [x, arc(x) + 0.006, face(x, arc(x)) + 0.018], [0, -1, 0.15], fang ? 0.075 : 0.028, fang ? 0.014 : 0.009);
  }
  add(g, ball(0.011), p.glow, [0.066, -0.17, face(0.066, 0.17) + 0.03], [0, 0, 0], [0.8, 1.5, 0.8]);
};

const gapingJaw: Build = (g, p) => {
  const y = -0.1;
  const z = face(0, 0.1) - 0.012;
  add(g, ball(0.085), p.dark, [0, y, z], [0, 0, 0], [1.25, 0.95, 0.45]);
  add(g, ring(0.092, 0.02), p.main, [0, y, z + 0.022], [0, 0, 0], [1.2, 0.92, 1]);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2;
    const at: [number, number, number] = [Math.cos(a) * 0.1, y + Math.sin(a) * 0.075, z + 0.032];
    spike(g, p.trim, at, [-Math.cos(a), -Math.sin(a), 0.35], i % 2 ? 0.03 : 0.052, 0.012);
  }
  add(g, taper([[0, y - 0.03, z + 0.02], [0.01, y - 0.08, z + 0.07], [0.02, y - 0.16, z + 0.06]], 0.035, 0.01, 0.006), p.accent, [0, 0, 0], [0, 0, 0], [1, 1, 1]);
};

const tusks: Build = (g, p) => {
  const lip: [number, number, number][] = [-0.09, 0, 0.09].map((x) => [x, -0.11, face(x, 0.11) + 0.006]);
  add(g, taper(lip, 0.022, 0.022, 0.012), p.main);
  for (const s of [-1, 1]) {
    add(g, taper([[0.085 * s, -0.115, 0.18], [0.125 * s, -0.1, 0.25], [0.13 * s, -0.02, 0.26], [0.115 * s, 0.035, 0.235]], 0.03, 0.004), p.trim);
    add(g, ring(0.031, 0.007), p.accent, [0.1 * s, -0.11, 0.212], [0.2, 0.7 * s, 0]);
  }
};

const tentacleMaw: Build = (g, p) => {
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.038;
    const z = face(x, 0.09) - 0.01;
    const len = 0.3 - Math.abs(i) * 0.035;
    const bend = (i % 2 ? 1 : -1) * 0.03;
    add(g, taper([[x, -0.09, z], [x * 1.25, -0.09 - len * 0.35, z + 0.07], [x * 1.3 + bend, -0.09 - len * 0.75, z + 0.04], [x * 1.2 + bend * 2, -0.09 - len, z + 0.09]], 0.026, 0.006), p.main);
    add(g, ball(0.008), p.accent, [x * 1.25, -0.09 - len * 0.35, z + 0.092]);
  }
};

// ── Skulls and bones ────────────────────────────────────────────────────────

const skullMask: Build = (g, p) => {
  add(g, dome(R + 0.022, 1.75), p.main, [0, 0.008, 0], [0.45, 0, 0]);
  for (const s of [-1, 1]) {
    const x = 0.08 * s;
    add(g, ball(0.055), p.dark, [x, -0.02, face(0.08, 0.02) + 0.004], [0, 0.35 * s, -0.25 * s], [1.1, 0.95, 0.45]);
    add(g, ball(0.016), p.glow, [x, -0.02, face(0.08, 0.02) + 0.032]);
    add(g, taper([[0.15 * s, -0.04, 0.16], [0.13 * s, -0.11, 0.18], [0.07 * s, -0.13, 0.2]], 0.026, 0.018), p.main);
  }
  spike(g, p.dark, [0, -0.085, face(0, 0.085) + 0.016], [0, 1, 0], 0.035, 0.018);
  add(g, rounded(0.14, 0.04, 0.05, 0.012), p.main, [0, -0.135, 0.175]);
  for (let i = -3; i <= 3; i++) add(g, rounded(0.016, 0.036, 0.018, 0.005), p.trim, [i * 0.019, -0.17, 0.182 - Math.abs(i) * 0.006]);
  add(g, rounded(0.13, 0.028, 0.05, 0.01), p.main, [0, -0.205, 0.158]);
};

const beastSkull: Build = (g, p) => {
  add(g, dome(R + 0.03, 1.25), p.main, [0, 0.015, -0.005], [0.3, 0, 0]);
  add(g, taper([[0, 0.14, 0.16], [0, 0.07, 0.29], [0, -0.01, 0.34]], 0.07, 0.035), p.main);
  for (const s of [-1, 1]) {
    add(g, ball(0.035), p.dark, [0.085 * s, 0.11, 0.195], [0, 0, 0], [1, 0.8, 0.6]);
    add(g, ball(0.012), p.glow, [0.085 * s, 0.11, 0.218]);
    add(g, ball(0.012), p.dark, [0.022 * s, -0.005, 0.372]);
    add(g, taper([[0.17 * s, 0.13, 0], [0.33 * s, 0.2, -0.02], [0.4 * s, 0.08, 0.06], [0.33 * s, -0.04, 0.16], [0.26 * s, 0.0, 0.2]], 0.058, 0.006), p.trim);
    for (let i = 0; i < 3; i++) spike(g, p.trim, [0.035 * s, -0.01 + i * 0.008, 0.33 - i * 0.045], [0, -1, 0.1], 0.04, 0.01);
  }
};

const antlers: Build = (g, p) => {
  for (const s of [-1, 1]) {
    add(g, taper([[0.11 * s, 0.17, 0], [0.22 * s, 0.34, -0.02], [0.3 * s, 0.47, 0.01], [0.3 * s, 0.6, 0.07]], 0.035, 0.008), p.main);
    add(g, taper([[0.2 * s, 0.31, -0.01], [0.2 * s, 0.42, 0.08], [0.17 * s, 0.5, 0.11]], 0.022, 0.004), p.main);
    add(g, taper([[0.28 * s, 0.44, 0], [0.42 * s, 0.5, -0.02], [0.47 * s, 0.6, 0]], 0.022, 0.004), p.main);
    add(g, ring(0.042, 0.012), p.trim, [0.115 * s, 0.182, 0], [PI / 2, 0, -0.6 * s]);
  }
};

const openBrain: Build = (g, p) => {
  add(g, ring(0.165, 0.016), p.trim, [0, 0.135, 0], [PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -0.11 + i * 0.055;
      const w = 0.12 - Math.abs(i - 2) * 0.018;
      add(g, taper([[0.012 * s, 0.14, z], [w * 0.7 * s, 0.235, z + 0.02], [w * s, 0.16, z - 0.015]], 0.028, 0.026, 0.008), p.main);
    }
  }
  spike(g, p.accent, [0.11, 0.2, 0.05], [0.7, 1, 0.3], 0.12, 0.014);
  add(g, ball(0.022), p.glow, [0.195, 0.32, 0.086]);
};

const ribCage: Build = (g, p) => {
  add(g, taper([[0, 0.17, 0.165], [0, 0.0, 0.19], [0, -0.14, 0.16]], 0.022, 0.014), p.main);
  for (let i = 0; i < 5; i++) {
    const y = 0.14 - i * 0.07;
    const wide = 0.2 - i * 0.012;
    for (const s of [-1, 1]) {
      add(g, taper([[0.01 * s, y, 0.19], [wide * 0.7 * s, y + 0.012, 0.165], [wide * s, y - 0.01, 0.06], [wide * 0.85 * s, y - 0.035, -0.08]], 0.019, 0.01), p.main);
    }
  }
  add(g, ball(0.05), p.glow, [0, 0.02, 0.12]);
  add(g, ring(0.06, 0.008), p.accent, [0, 0.02, 0.13]);
};

const spineRidge: Build = (g, p) => {
  for (let i = 0; i < 8; i++) {
    const y = 0.22 - i * 0.075;
    const big = Math.sin(((i + 1) / 9) * PI);
    add(g, ball(0.035 + 0.012 * big), p.main, [0, y, -0.05], [0, 0, 0], [1.3, 0.8, 1]);
    spike(g, p.trim, [0, y, -0.07], [0, 0.45, -1], 0.08 + 0.17 * big, 0.022 + 0.012 * big);
  }
};

const boneWings: Build = (g, p) => {
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(0.05 * s, 0.08, -0.06);
    wing.scale.x = s;
    wing.rotation.y = 0.3 * s;
    g.add(wing);
    const elbow: [number, number, number] = [0.3, 0.3, -0.03];
    add(wing, taper([[0, 0, 0], [0.14, 0.2, -0.02], elbow], 0.035, 0.022), p.main);
    add(wing, ball(0.032), p.main, elbow);
    spike(wing, p.trim, elbow, [0.1, 1, 0], 0.11, 0.022);
    for (const tip of [[0.78, 0.4, -0.04], [0.72, 0.08, -0.05], [0.56, -0.16, -0.05], [0.34, -0.27, -0.04]] as [number, number, number][]) {
      add(wing, taper([elbow, [(elbow[0] + tip[0]) / 2, (elbow[1] + tip[1]) / 2 + 0.08, tip[2]], tip], 0.019, 0.003), p.main);
    }
    // Torn skin between the fingers.
    add(wing, slab([[0.3, 0.3], [0.7, 0.34], [0.52, 0.17], [0.66, 0.08], [0.43, 0.04], [0.5, -0.11], [0.3, -0.04], [0.31, -0.2], [0.14, 0.02]], 0.004), p.accent, [0, 0, -0.045]);
  }
};

const skullBelt: Build = (g, p) => {
  add(g, taper([[-0.19, 0.2, 0.03], [-0.12, 0.08, 0.16], [0, 0.02, 0.2], [0.12, 0.08, 0.16], [0.19, 0.2, 0.03]], 0.012, 0.012), p.trim);
  for (const [x, y, z, r] of [[-0.12, 0.05, 0.19, 0.04], [0, -0.02, 0.22, 0.058], [0.12, 0.05, 0.19, 0.04]] as const) {
    add(g, ball(r), p.main, [x, y, z], [0, 0, 0], [1, 0.95, 0.8]);
    add(g, rounded(r * 0.95, r * 0.5, r * 0.6, r * 0.12), p.main, [x, y - r * 0.85, z + r * 0.1]);
    for (const s of [-1, 1]) add(g, ball(r * 0.26), p.dark, [x + r * 0.38 * s, y - r * 0.05, z + r * 0.68]);
    add(g, ball(r * 0.1), p.glow, [x + r * 0.38, y - r * 0.05, z + r * 0.9]);
    add(g, ball(r * 0.1), p.glow, [x - r * 0.38, y - r * 0.05, z + r * 0.9]);
  }
};

// ── Claws ───────────────────────────────────────────────────────────────────

const boneClaws: Build = (g, p) => {
  add(g, ball(0.085), p.trim, [0, 0, 0], [0, 0, 0], [1.1, 0.8, 1]);
  for (const z of [-0.055, 0, 0.055]) {
    add(g, taper([[0.05, 0.01, z], [0.17, 0.035, z * 1.25], [0.29, -0.005, z * 1.4], [0.35, -0.095, z * 1.45]], 0.028, 0.002), p.main);
    add(g, ball(0.03), p.main, [0.07, 0.015, z]);
  }
  add(g, taper([[0, -0.02, 0.07], [0.08, -0.05, 0.14], [0.18, -0.11, 0.14]], 0.026, 0.002), p.main);
};

const bladeClaws: Build = (g, p) => {
  add(g, rounded(0.14, 0.1, 0.16, 0.03), p.trim, [0.01, 0.015, 0]);
  add(g, ring(0.075, 0.018), p.accent, [-0.075, 0, 0], [0, PI / 2, 0]);
  for (const z of [-0.052, 0, 0.052]) {
    add(g, slab([[0, 0.022], [0.3, 0.008], [0.42, -0.06], [0.27, -0.028], [0, -0.016]], 0.008), p.main, [0.07, 0.04, z]);
    add(g, disc(0.018, 0.03), p.dark, [0.075, 0.045, z], [PI / 2, 0, 0]);
  }
};

const pincers: Build = (g, p) => {
  add(g, ball(0.11), p.main, [0.05, 0, 0], [0, 0, 0], [1.25, 0.95, 0.85]);
  add(g, taper([[0.1, 0.05, 0], [0.26, 0.14, 0], [0.4, 0.09, 0], [0.45, 0.01, 0]], 0.062, 0.004), p.main);
  add(g, taper([[0.1, -0.05, 0], [0.23, -0.11, 0], [0.35, -0.07, 0], [0.41, -0.015, 0]], 0.045, 0.004), p.trim);
  for (let i = 0; i < 4; i++) {
    spike(g, p.accent, [0.2 + i * 0.055, 0.085 - i * 0.008, 0], [0, -1, 0], 0.038, 0.012);
  }
  add(g, ring(0.08, 0.02), p.accent, [-0.075, 0, 0], [0, PI / 2, 0]);
};

const spikedFists: Build = (g, p) => {
  add(g, ball(0.125), p.main, [0.07, 0, 0], [0, 0, 0], [1.05, 0.95, 1]);
  add(g, tubeCuff(), p.trim, [-0.07, 0, 0], [0, 0, PI / 2]);
  for (const [y, z] of [[0, 0], [0.6, 0.5], [0.6, -0.5], [-0.6, 0.5], [-0.6, -0.5], [0.95, 0], [0, 0.95], [0, -0.95]] as const) {
    const x = Math.sqrt(Math.max(0.08, 1 - y * y - z * z));
    spike(g, p.accent, [0.07 + x * 0.115, y * 0.105, z * 0.11], [x, y, z], 0.09, 0.024);
  }
};
const tubeCuff = () => new THREE.CylinderGeometry(0.085, 0.095, 0.09, 32);

export const BOSS_MODELS: Record<string, Build> = {
  glareeyes: glareEyes, cyclops: cyclopsEye, spidereyes: spiderEyes, stalkeyes: stalkEyes,
  fanggrin: fangGrin, gapingjaw: gapingJaw, tusks, tentaclemaw: tentacleMaw,
  skullmask: skullMask, beastskull: beastSkull, antlers, openbrain: openBrain,
  ribcage: ribCage, spineridge: spineRidge, bonewings: boneWings, skullbelt: skullBelt,
  boneclaws: boneClaws, bladeclaws: bladeClaws, pincers, spikedfists: spikedFists,
};

export const BOSS_MOTION: Record<string, (group: THREE.Group) => void> = {
  bonewings: (g) => addSway(g, { kind: 'flap', root: [0.05, 0, 0], rate: 0.5 }),
  tentaclemaw: (g) => addSway(g, { kind: 'trail', root: [0, -0.09, 0.19], length: 0.3, rate: 0.9, wag: 0.1 }),
  stalkeyes: (g) => addSway(g, { kind: 'bob', rate: 0.6 }),
};
