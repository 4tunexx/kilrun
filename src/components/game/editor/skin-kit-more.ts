/**
 * More modelled pieces: hats, masks, back gear and monster parts. Same rules as
 * skin-kit.ts and boss-kit.ts: head pieces are built around the centre of the
 * head (radius R, facing +Z), back pieces behind the spine (-Z), hand pieces
 * around the palm with the fingers along +X.
 */
import * as THREE from 'three';
import { addSway } from '../effects/sway';
import { add, ball, cone, disc, dome, frontBand, ring, rounded, slab, taper, tubeWall, R, type Build } from './kit-shapes';

const PI = Math.PI;
type P3 = [number, number, number];
const SIDES = [-1, 1] as const;
/** Where the front of the head is at height `y` and sideways offset `x`. */
const face = (x: number, y: number) => Math.sqrt(Math.max(0, R * R - x * x - y * y));

function spike(g: THREE.Object3D, mat: THREE.Material, at: P3, dir: P3, length: number, radius: number, sides = 10) {
  const d = new THREE.Vector3(...dir).normalize();
  const mesh = add(g, cone(radius, length, sides), mat, [at[0] + (d.x * length) / 2, at[1] + (d.y * length) / 2, at[2] + (d.z * length) / 2]);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  return mesh;
}

// ── Hats ────────────────────────────────────────────────────────────────────

const wizard: Build = (g, p) => {
  const hat = new THREE.Group();
  hat.position.set(0, 0.1, -0.01);
  hat.rotation.x = -0.12;
  g.add(hat);
  add(hat, new THREE.CylinderGeometry(0.36, 0.38, 0.016, 48), p.main);
  add(hat, taper([[0, 0, 0], [0, 0.2, 0], [0.03, 0.38, -0.05], [0.13, 0.48, -0.11]], 0.215, 0.01), p.main);
  add(hat, tubeWall(0.196, 0.214, 0.055), p.trim, [0, 0.036, 0]);
  add(hat, rounded(0.075, 0.075, 0.02, 0.01), p.accent, [0, 0.036, 0.212]);
  for (const [x, y, z] of [[0.09, 0.16, 0.115], [-0.08, 0.24, 0.085], [0.02, 0.32, 0.07]] as P3[]) add(hat, ball(0.016), p.glow, [x, y, z]);
};

const pirate: Build = (g, p) => {
  add(g, dome(R + 0.02, 1.35), p.main, [0, 0.03, 0]);
  // Three sides turned up, the front one the tallest.
  for (const [turn, tall] of [[0, 0.17], [2.1, 0.12], [-2.1, 0.12]] as const) {
    const side = new THREE.Group();
    side.rotation.y = turn;
    g.add(side);
    const brim = slab([[-0.3, 0], [-0.2, tall * 0.75], [0, tall], [0.2, tall * 0.75], [0.3, 0]], 0.014);
    add(side, brim, p.main, [0, 0.08, 0.215], [0.18, 0, 0]);
    add(side, taper([[-0.3, 0.08, 0.215], [-0.2, 0.08 + tall * 0.75, 0.24], [0, 0.08 + tall, 0.247], [0.2, 0.08 + tall * 0.75, 0.24], [0.3, 0.08, 0.215]], 0.012, 0.012), p.trim);
  }
  add(g, ball(0.036), p.accent, [0, 0.175, 0.245], [0, 0, 0], [1, 1, 0.5]);
  add(g, rounded(0.036, 0.022, 0.016, 0.005), p.accent, [0, 0.14, 0.246]);
  for (const s of SIDES) {
    add(g, ball(0.009), p.dark, [0.014 * s, 0.178, 0.262]);
    add(g, disc(0.008, 0.12), p.accent, [0, 0.13, 0.243], [0, 0, 0.9 * s]);
  }
};

const astronaut: Build = (g, p) => {
  add(g, ball(R + 0.075), p.main, [0, 0, -0.022]);
  add(g, frontBand(R + 0.082, 1.0, 0.95, 2.05), p.glass, [0, 0, -0.012]);
  add(g, ring(0.2, 0.018), p.trim, [0, 0.006, 0.172], [0, 0, 0], [1.16, 0.82, 1]);
  add(g, ring(0.2, 0.034), p.trim, [0, -0.225, -0.015], [PI / 2, 0, 0]);
  for (const s of SIDES) {
    add(g, disc(0.062, 0.05), p.trim, [0.285 * s, 0, -0.02], [0, 0, PI / 2]);
    add(g, disc(0.03, 0.06), p.glow, [0.29 * s, 0, -0.02], [0, 0, PI / 2]);
  }
  add(g, disc(0.006, 0.14), p.trim, [0.2, 0.28, -0.06], [0, 0, -0.35]);
  add(g, ball(0.018), p.glow, [0.224, 0.35, -0.06]);
};

const pumpkin: Build = (g, p) => {
  // Ribs all the way round, then the carved face.
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * PI * 2 + PI / 12;
    add(g, ball(0.17), p.main, [Math.sin(a) * 0.105, 0, Math.cos(a) * 0.105], [0, a, 0], [0.62, 1.4, 1]);
  }
  add(g, taper([[0, 0.2, 0], [0.01, 0.28, -0.01], [0.06, 0.33, -0.03]], 0.036, 0.022), p.trim);
  for (const s of SIDES) add(g, slab([[-0.045, -0.03], [0.05, -0.03], [0.012 * s, 0.05]], 0.03), p.glow, [0.09 * s, 0.03, 0.245], [0, 0.35 * s, 0]);
  add(g, slab([[-0.018, 0], [0.018, 0], [0, 0.034]], 0.03), p.glow, [0, -0.045, 0.272]);
  add(g, slab([[-0.13, 0], [-0.09, -0.025], [-0.075, -0.005], [-0.045, -0.05], [-0.025, -0.022], [0.025, -0.022], [0.045, -0.05], [0.075, -0.005], [0.09, -0.025], [0.13, 0], [0.06, -0.078], [-0.06, -0.078]], 0.03), p.glow, [0, -0.07, 0.255], [0.12, 0, 0]);
};

const samurai: Build = (g, p) => {
  add(g, dome(R + 0.034, 1.42), p.main, [0, 0.02, 0]);
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * PI * 2;
    add(g, taper([[0, R + 0.055, 0], [Math.sin(a) * 0.18, 0.2, Math.cos(a) * 0.18], [Math.sin(a) * 0.253, 0.06, Math.cos(a) * 0.253]], 0.006, 0.008), p.trim);
  }
  // Neck guard in three laps, open at the face.
  for (let i = 0; i < 3; i += 1) {
    const top = 0.25 + i * 0.03;
    const lap = new THREE.CylinderGeometry(top, top + 0.04, 0.062, 40, 1, true, 0.85, PI * 2 - 1.7);
    add(g, lap, i % 2 ? p.trim : p.main, [0, 0.03 - i * 0.056, -0.005]);
  }
  add(g, new THREE.CylinderGeometry(0.25, 0.32, 0.03, 40, 1, true, -0.8, 1.6), p.trim, [0, 0.085, 0.01]);
  // Crescent crest.
  for (const s of SIDES) add(g, taper([[0.01 * s, 0.13, 0.25], [0.12 * s, 0.17, 0.26], [0.2 * s, 0.3, 0.23], [0.17 * s, 0.43, 0.2]], 0.024, 0.004), p.accent);
  add(g, disc(0.034, 0.018), p.accent, [0, 0.135, 0.258], [PI / 2, 0, 0]);
};

const catEars: Build = (g, p) => {
  add(g, ring(R + 0.012, 0.011, PI), p.trim, [0, 0.01, 0]);
  for (const s of SIDES) {
    add(g, cone(0.075, 0.15, 24), p.main, [0.125 * s, 0.232, 0], [0, 0, -0.42 * s], [1, 1, 0.45]);
    add(g, cone(0.045, 0.1, 24), p.accent, [0.123 * s, 0.22, 0.017], [0, 0, -0.42 * s], [1, 1, 0.45]);
  }
};

// ── Masks ───────────────────────────────────────────────────────────────────

const oni: Build = (g, p) => {
  add(g, frontBand(R + 0.02, 1.02, 0.95, 2.5), p.main, [0, 0, 0]);
  for (const s of SIDES) {
    add(g, ball(0.034), p.dark, [0.08 * s, -0.012, face(0.08, 0.012) + 0.012], [0, 0.35 * s, 0.3 * s], [1.3, 0.62, 0.5]);
    add(g, ball(0.015), p.glow, [0.08 * s, -0.012, face(0.08, 0.012) + 0.028]);
    add(g, taper([[0.02 * s, 0.018, 0.237], [0.09 * s, 0.05, 0.222], [0.155 * s, 0.09, 0.165]], 0.022, 0.012), p.trim);
    add(g, taper([[0.1 * s, 0.085, 0.2], [0.14 * s, 0.18, 0.22], [0.13 * s, 0.27, 0.2]], 0.034, 0.004), p.accent);
    spike(g, p.accent, [0.055 * s, -0.12, 0.2], [0.1 * s, 1, 0.25], 0.07, 0.014);
    spike(g, p.accent, [0.085 * s, -0.085, 0.2], [0.05 * s, -1, 0.2], 0.055, 0.012);
  }
  add(g, ball(0.03), p.main, [0, -0.045, 0.235], [0, 0, 0], [1, 0.9, 0.9]);
  add(g, taper([[-0.1, -0.09, 0.19], [0, -0.115, 0.215], [0.1, -0.09, 0.19]], 0.022, 0.022, 0.006), p.dark);
};

const plague: Build = (g, p) => {
  add(g, frontBand(R + 0.018, 1.25, 0.9, 2.45), p.main);
  add(g, taper([[0, -0.05, 0.19], [0, -0.045, 0.33], [0, -0.09, 0.46], [0, -0.16, 0.55]], 0.085, 0.008), p.main);
  add(g, taper([[0, -0.092, 0.24], [0, -0.09, 0.34], [0, -0.13, 0.45]], 0.006, 0.004), p.trim);
  for (const s of SIDES) {
    add(g, ring(0.046, 0.013), p.trim, [0.085 * s, 0.02, face(0.085, 0.02) + 0.02], [0, 0.4 * s, 0]);
    add(g, ball(0.043), p.glass, [0.085 * s, 0.02, face(0.085, 0.02) + 0.01], [0, 0.4 * s, 0], [1, 1, 0.5]);
    for (let i = 0; i < 3; i += 1) add(g, ball(0.008), p.accent, [0.055 * s, -0.05 - i * 0.006, 0.28 + i * 0.05]);
  }
  add(g, ring(R + 0.02, 0.012), p.trim, [0, 0.03, 0], [PI / 2, 0, 0]);
};

const hockey: Build = (g, p) => {
  add(g, frontBand(R + 0.026, 0.92, 0.8, 2.5), p.main);
  for (const s of SIDES) {
    add(g, ball(0.034), p.dark, [0.078 * s, 0.01, face(0.078, 0.01) + 0.018], [0, 0.35 * s, 0], [1.1, 0.85, 0.4]);
    add(g, slab([[0, 0.05], [0.028, -0.03], [-0.028, -0.03]], 0.006), p.accent, [0.12 * s, -0.06, 0.198], [0.05, 0.55 * s, 0.3 * s]);
    add(g, rounded(0.02, 0.05, 0.02, 0.005), p.trim, [0.205 * s, 0.02, 0.105], [0, 0.95 * s, 0]);
  }
  add(g, slab([[-0.03, 0.05], [0.03, 0.05], [0, -0.035]], 0.006), p.accent, [0, 0.115, 0.212], [-0.45, 0, 0]);
  for (let row = 0; row < 3; row += 1) {
    for (let i = -2 + (row % 2) * 0.5; i <= 2; i += 1) {
      const x = i * 0.032;
      const y = -0.085 - row * 0.03;
      add(g, ball(0.0075), p.dark, [x, y, Math.sqrt(Math.max(0, (R + 0.026) ** 2 - x * x - y * y))]);
    }
  }
  add(g, ring(R + 0.012, 0.01), p.trim, [0, 0.03, 0], [PI / 2, 0, 0]);
};

// ── Back and tail ───────────────────────────────────────────────────────────

const batWings: Build = (g, p) => {
  for (const s of SIDES) {
    const wing = new THREE.Group();
    wing.position.set(0.05 * s, 0.07, -0.05);
    wing.scale.x = s;
    wing.rotation.y = 0.28 * s;
    g.add(wing);
    const wrist: P3 = [0.34, 0.33, -0.03];
    add(wing, slab([[0.02, 0.02], [0.18, 0.24], [0.34, 0.33], [0.6, 0.36], [0.84, 0.2], [0.7, 0.13], [0.67, -0.03], [0.52, 0.0], [0.42, -0.2], [0.28, -0.08], [0.12, -0.24]], 0.006), p.main, [0, 0, -0.04]);
    add(wing, taper([[0, 0, 0], [0.18, 0.23, -0.02], wrist], 0.032, 0.02), p.trim);
    for (const tip of [[0.84, 0.2, -0.04], [0.67, -0.03, -0.045], [0.42, -0.2, -0.045]] as P3[]) {
      add(wing, taper([wrist, [(wrist[0] + tip[0]) / 2 + 0.02, (wrist[1] + tip[1]) / 2 + 0.05, tip[2]], tip], 0.017, 0.004), p.trim);
    }
    spike(wing, p.accent, wrist, [0.1, 1, 0.1], 0.1, 0.02);
  }
};

const shield: Build = (g, p) => {
  const back = new THREE.Group();
  back.position.set(0, -0.04, -0.09);
  back.rotation.y = PI;
  g.add(back);
  add(back, new THREE.SphereGeometry(0.62, 48, 16, 0, PI * 2, 0, 0.45), p.main, [0, 0, -0.55], [PI / 2, 0, 0]);
  add(back, ring(0.27, 0.022), p.trim, [0, 0, 0.012]);
  for (let i = 0; i < 4; i += 1) add(back, rounded(0.03, 0.22, 0.02, 0.008), p.trim, [Math.sin((i * PI) / 2) * 0.155, Math.cos((i * PI) / 2) * 0.155, 0.045], [-Math.cos((i * PI) / 2) * 0.24, Math.sin((i * PI) / 2) * 0.24, (-i * PI) / 2]);
  add(back, dome(0.075, PI / 2), p.accent, [0, 0, 0.055], [PI / 2, 0, 0]);
  for (let i = 0; i < 8; i += 1) add(back, ball(0.014), p.accent, [Math.sin((i * PI) / 4) * 0.27, Math.cos((i * PI) / 4) * 0.27, 0.034]);
};

const quiver: Build = (g, p) => {
  const q = new THREE.Group();
  q.position.set(0, -0.03, -0.07);
  q.rotation.z = 0.5;
  g.add(q);
  add(q, new THREE.CylinderGeometry(0.07, 0.055, 0.5, 28), p.main, [0, -0.02, 0]);
  add(q, ring(0.072, 0.012), p.trim, [0, 0.23, 0], [PI / 2, 0, 0]);
  add(q, ring(0.064, 0.01), p.trim, [0, -0.1, 0], [PI / 2, 0, 0]);
  add(q, ball(0.056), p.trim, [0, -0.27, 0], [0, 0, 0], [1, 0.45, 1]);
  for (const [x, z, h] of [[0.028, 0.02, 0.2], [-0.03, 0.015, 0.16], [0, -0.03, 0.24], [0.01, 0.045, 0.13], [-0.02, -0.02, 0.19]] as const) {
    add(q, disc(0.006, 0.3), p.dark, [x, 0.13 + h * 0.6, z]);
    for (let k = 0; k < 3; k += 1) add(q, slab([[0, 0], [0.026, 0.02], [0.026, 0.085], [0, 0.07]], 0.003), p.accent, [x, 0.2 + h * 0.6, z], [0, (k * PI * 2) / 3, 0]);
  }
  add(g, taper([[0.17, 0.16, 0.05], [0.05, 0.05, -0.02], [-0.12, -0.16, -0.01]], 0.014, 0.014), p.trim);
};

const turtleShell: Build = (g, p) => {
  add(g, ball(0.25), p.main, [0, -0.06, -0.045], [0, 0, 0], [0.95, 1.18, 0.66]);
  add(g, ring(0.243, 0.032), p.trim, [0, -0.06, -0.02], [0, 0, 0], [0.98, 1.2, 1]);
  const bump = (x: number, y: number, r: number) => {
    const z = -0.045 - 0.165 * Math.sqrt(Math.max(0, 1 - (x / 0.2375) ** 2 - ((y + 0.06) / 0.295) ** 2));
    add(g, new THREE.CylinderGeometry(r * 0.62, r, 0.034, 6), p.accent, [x, y, z - 0.004], [-PI / 2 + (y + 0.06) * 2.2, 0, 0]);
  };
  bump(0, -0.06, 0.075);
  bump(0, 0.09, 0.06);
  bump(0, -0.21, 0.06);
  for (const s of SIDES) {
    bump(0.12 * s, 0.02, 0.052);
    bump(0.12 * s, -0.14, 0.052);
  }
};

const dinoTail: Build = (g, p) => {
  const path: P3[] = [[0, 0.02, 0.03], [0, -0.1, -0.16], [0.02, -0.24, -0.34], [0.08, -0.3, -0.55], [0.18, -0.24, -0.7]];
  add(g, taper(path, 0.12, 0.012), p.main);
  const curve = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
  for (let i = 0; i < 8; i += 1) {
    const t = 0.08 + i * 0.115;
    const at = curve.getPointAt(t);
    const size = 1 - t * 0.75;
    add(g, slab([[-0.05, 0], [0.05, 0], [0, 0.1]], 0.014), i % 2 ? p.accent : p.trim, [at.x, at.y + 0.1 * size, at.z], [0.6, PI / 2, 0], [size, size, size]);
  }
};

const robotTail: Build = (g, p) => {
  const path: P3[] = [[0, 0, 0.02], [0, -0.12, -0.16], [0, -0.1, -0.34], [0, 0.08, -0.44], [0, 0.26, -0.4]];
  const curve = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
  add(g, taper(path, 0.018, 0.014), p.dark);
  for (let i = 0; i < 9; i += 1) {
    const at = curve.getPointAt(i / 9);
    const mesh = add(g, disc(0.046 - i * 0.0025, 0.036), i % 2 ? p.trim : p.main, [at.x, at.y, at.z]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangentAt(i / 9));
  }
  add(g, ball(0.038), p.trim, [0, 0.27, -0.4]);
  for (let i = 0; i < 3; i += 1) spike(g, p.glow, [0, 0.28, -0.4], [Math.sin((i * PI * 2) / 3) * 0.6, 1, Math.cos((i * PI * 2) / 3) * 0.6], 0.09, 0.015);
};

// ── Boss parts ──────────────────────────────────────────────────────────────

const crystalCrown: Build = (g, p) => {
  add(g, ring(0.185, 0.03), p.trim, [0, 0.115, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * PI * 2;
    const tall = [0.3, 0.17, 0.22][i % 3]!;
    const at: P3 = [Math.sin(a) * 0.185, 0.1, Math.cos(a) * 0.185];
    const dir: P3 = [Math.sin(a) * 0.45, 1, Math.cos(a) * 0.45];
    spike(g, i % 3 === 0 ? p.glow : p.main, at, dir, tall, 0.042, 5);
  }
  spike(g, p.glow, [0, 0.16, 0], [0, 1, 0], 0.26, 0.06, 5);
};

const flameHead: Build = (g, p) => {
  for (let ringNo = 0; ringNo < 2; ringNo += 1) {
    const many = ringNo ? 6 : 10;
    for (let i = 0; i < many; i += 1) {
      const a = (i / many) * PI * 2 + ringNo * 0.4;
      const r = ringNo ? 0.08 : 0.165;
      const tall = (ringNo ? 0.34 : 0.22) + ((i * 37) % 5) * 0.022;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r - 0.02;
      add(g, taper([[x, 0.1, z], [x * 1.3, 0.1 + tall * 0.45, z * 1.3], [x * 0.9 + 0.02, 0.1 + tall * 0.8, z * 0.9 - 0.03], [x * 0.7, 0.12 + tall, z * 0.7 - 0.05]], 0.05, 0.004, 0.012), ringNo ? p.glow : i % 2 ? p.main : p.trim);
    }
  }
};

const mushroomCap: Build = (g, p) => {
  add(g, new THREE.SphereGeometry(0.4, 48, 20, 0, PI * 2, 0, 1.35), p.main, [0, 0.03, 0], [0, 0, 0], [1, 0.82, 1]);
  add(g, new THREE.CylinderGeometry(0.39, 0.17, 0.075, 48, 1, true), p.trim, [0, 0.07, 0]);
  add(g, ring(0.388, 0.018), p.trim, [0, 0.105, 0], [PI / 2, 0, 0]);
  for (const [a, e, r] of [[0.2, 0.75, 0.06], [1.5, 0.5, 0.05], [2.7, 0.85, 0.07], [3.9, 0.55, 0.055], [5.2, 0.9, 0.05], [0.9, 1.05, 0.04], [4.6, 0.2, 0.06]] as const) {
    add(g, ball(r), p.accent, [Math.sin(a) * Math.sin(e) * 0.395, 0.03 + Math.cos(e) * 0.324, Math.cos(a) * Math.sin(e) * 0.395], [e * Math.cos(a), 0, -e * Math.sin(a)], [1, 0.4, 1]);
  }
};

const sharkJaw: Build = (g, p) => {
  for (const [y, up] of [[-0.02, -1], [-0.17, 1]] as const) {
    add(g, taper([[-0.17, -0.095, 0.1], [-0.11, y, 0.25], [0, y + 0.01 * up, 0.31], [0.11, y, 0.25], [0.17, -0.095, 0.1]], 0.024, 0.024, 0.014), p.main);
    for (let row = 0; row < 2; row += 1) {
      for (let i = -4; i <= 4; i += 1) {
        const x = (i + row * 0.5) * 0.027;
        const z = 0.3 - Math.abs(x) ** 1.6 * 1.9 - row * 0.022;
        spike(g, p.trim, [x, y + 0.01 * up, z], [0, up, 0.2 - row * 0.3], row ? 0.036 : 0.05, 0.012, 4);
      }
    }
  }
  add(g, ball(0.09), p.dark, [0, -0.095, 0.2], [0, 0, 0], [1.3, 0.7, 0.5]);
  add(g, ball(0.045), p.accent, [0, -0.125, 0.245], [0, 0, 0], [1.2, 0.4, 1.1]);
};

const mandibles: Build = (g, p) => {
  add(g, ball(0.06), p.trim, [0, -0.1, 0.19], [0, 0, 0], [1.6, 0.8, 0.6]);
  for (const s of SIDES) {
    add(g, taper([[0.07 * s, -0.09, 0.2], [0.17 * s, -0.1, 0.28], [0.17 * s, -0.12, 0.38], [0.05 * s, -0.13, 0.44]], 0.036, 0.005), p.main);
    for (let i = 0; i < 3; i += 1) spike(g, p.accent, [(0.165 - i * 0.03) * s, -0.115, 0.31 + i * 0.045], [-s, 0, 0.35], 0.036, 0.01);
    add(g, taper([[0.05 * s, -0.13, 0.2], [0.09 * s, -0.19, 0.27], [0.03 * s, -0.22, 0.31]], 0.016, 0.004), p.trim);
  }
};

const visorEye: Build = (g, p) => {
  add(g, frontBand(R + 0.02, 1.15, 1.32, 1.72), p.dark);
  add(g, frontBand(R + 0.026, 1.05, 1.46, 1.58), p.trim);
  add(g, ball(0.03), p.glow, [0, 0.01, R + 0.02], [0, 0, 0], [1.6, 0.8, 0.6]);
  for (const s of SIDES) {
    add(g, disc(0.05, 0.045), p.main, [0.222 * s, 0.01, 0.02], [0, 0, PI / 2]);
    add(g, slab([[0, 0], [0.06, 0.02], [0.02, 0.16]], 0.014), p.main, [0.228 * s, 0.03, 0.02], [0, PI / 2, 0]);
  }
};

const backTentacles: Build = (g, p) => {
  add(g, ball(0.09), p.trim, [0, 0.02, -0.05], [0, 0, 0], [1.3, 1.5, 0.6]);
  for (const [s, up, out] of [[-1, 0.34, 0.5], [1, 0.34, 0.5], [-1, 0.02, 0.62], [1, 0.02, 0.62], [-1, -0.28, 0.46], [1, -0.28, 0.46]] as const) {
    const path: P3[] = [[0.05 * s, up * 0.2, -0.06], [out * 0.5 * s, up * 0.7, -0.24], [out * s, up, -0.14], [out * 0.95 * s, up + 0.12, 0.1], [out * 0.78 * s, up + 0.06, 0.17]];
    add(g, taper(path, 0.048, 0.007), p.main);
    const curve = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
    for (let i = 0; i < 5; i += 1) {
      const at = curve.getPointAt(0.35 + i * 0.12);
      add(g, ball(0.017 - i * 0.0018), p.glow, [at.x - 0.022 * s, at.y - 0.014, at.z + 0.016]);
    }
  }
};

const hammerHands: Build = (g, p) => {
  add(g, ball(0.09), p.trim, [0, 0, 0], [0, 0, 0], [1.1, 0.95, 1]);
  add(g, disc(0.045, 0.2), p.trim, [0.12, 0, 0], [0, 0, PI / 2]);
  add(g, rounded(0.19, 0.2, 0.36, 0.035), p.main, [0.26, 0, 0]);
  for (const s of SIDES) {
    add(g, rounded(0.21, 0.22, 0.05, 0.02), p.accent, [0.26, 0, 0.18 * s]);
    for (const [x, y] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]] as const) spike(g, p.accent, [0.26 + x, y, 0.2 * s], [0, 0, s], 0.05, 0.02, 4);
  }
};

const crystalFists: Build = (g, p) => {
  add(g, ball(0.11), p.trim, [0.05, 0, 0]);
  for (const [dir, len, r, hot] of [
    [[1, 0.1, 0], 0.3, 0.06, true], [[0.9, 0.5, 0.4], 0.22, 0.048, false], [[0.9, 0.4, -0.5], 0.24, 0.05, false],
    [[0.9, -0.5, 0.3], 0.2, 0.044, false], [[0.8, -0.4, -0.5], 0.2, 0.044, true], [[0.3, 1, 0.1], 0.17, 0.042, false],
  ] as [P3, number, number, boolean][]) spike(g, hot ? p.glow : p.main, [0.05, 0, 0], dir, len + 0.08, r, 5);
};

export const MORE_MODELS: Record<string, Build> = {
  wizard, pirate, astronaut, pumpkin, samurai, catears: catEars, oni, plague, hockey,
  batwings: batWings, shield, quiver, turtleshell: turtleShell, dinotail: dinoTail, robottail: robotTail,
  crystalcrown: crystalCrown, flamehead: flameHead, mushroomcap: mushroomCap, sharkjaw: sharkJaw, mandibles, visoreye: visorEye,
  backtentacles: backTentacles, hammerhands: hammerHands, crystalfists: crystalFists,
};

export const MORE_MOTION: Record<string, (group: THREE.Group) => void> = {
  batwings: (g) => addSway(g, { kind: 'flap', root: [0.05, 0, 0], rate: 0.7 }),
  dinotail: (g) => addSway(g, { kind: 'trail', length: 0.75, rate: 0.6, wag: 0.16 }),
  robottail: (g) => addSway(g, { kind: 'trail', length: 0.55, rate: 1.1, wag: 0.1 }),
  backtentacles: (g) => addSway(g, { kind: 'flap', root: [0.05, 0, 0], rate: 0.45 }),
  flamehead: (g) => addSway(g, { kind: 'flicker', root: [0, 0.1, 0] }),
};
