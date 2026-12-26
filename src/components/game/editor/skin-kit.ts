/**
 * Modelled skin pieces, built in code so every one can be recoloured. An
 * attachment uses one with `model: 'kit:<id>'`; its material gives the three
 * colours (color = main, patternColor = trim, emissive = accent).
 *
 * Head pieces are built around the centre of the head, back pieces around the
 * middle of the back and tails around the hips. Character faces +Z.
 */
import * as THREE from 'three';
import { addSway } from '../effects/sway';
import type { SkinMaterial } from '@/lib/player-skins';

export const KIT_PREFIX = 'kit:';

/** Radius of the default character's head. */
const R = 0.215;

interface Paint {
  main: THREE.Material;
  trim: THREE.Material;
  accent: THREE.Material;
  glow: THREE.Material;
  dark: THREE.Material;
  glass: THREE.Material;
}

type Build = (g: THREE.Group, p: Paint) => void;

function paint(src: Partial<SkinMaterial> | undefined): Paint {
  const metalness = src?.metalness ?? 0.2;
  const roughness = src?.roughness ?? 0.55;
  const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide, ...extra });
  const accent = src?.emissive && src.emissive !== '#000000' ? src.emissive : '#e8b23a';
  return {
    main: std(src?.color || '#2f3b4c'),
    trim: std(src?.patternColor || '#161a21'),
    accent: std(accent, { metalness: 0.7, roughness: 0.3 }),
    glow: std(accent, { emissive: new THREE.Color(accent), emissiveIntensity: 1.1, roughness: 0.4 }),
    dark: std('#0d0f13', { metalness: 0.2, roughness: 0.7 }),
    glass: std(accent, { metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.82 }),
  };
}

// ── Shapes ──────────────────────────────────────────────────────────────────

function add(
  g: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  // Authored finishes: the pack-model clean-up must not flatten the metal.
  mesh.userData.keepFinish = true;
  g.add(mesh);
  return mesh;
}

/** A box with rounded edges. */
function rounded(w: number, h: number, d: number, r = 0.02) {
  const s = new THREE.Shape();
  const x = w / 2 - r;
  const y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2, false);
  s.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
  s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2, false);
  const depth = Math.max(0.001, d - r * 2);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.6, bevelThickness: r, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** Top part of a sphere, down to `theta` radians from the crown. */
const dome = (r: number, theta: number) => new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, theta);

/** A band of a sphere across the front, `wide` radians to each side. */
const frontBand = (r: number, wide: number, from: number, to: number) =>
  new THREE.SphereGeometry(r, 40, 12, Math.PI / 2 - wide, wide * 2, from, to - from);

const ring = (r: number, tube: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 12, 56, arc);
const tubeWall = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 48, 1, true);
const disc = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 36);
const ball = (r: number) => new THREE.SphereGeometry(r, 20, 16);
const cone = (r: number, h: number, sides = 20) => new THREE.ConeGeometry(r, h, sides);

/** A tube through points that narrows from `r0` to `r1`. */
function taper(points: [number, number, number][], r0: number, r1: number, swell = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const segments = 32;
  const sides = 14;
  const geo = new THREE.TubeGeometry(curve, segments, 1, sides, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const centre = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, centre);
    const r = THREE.MathUtils.lerp(r0, r1, t) + swell * Math.sin(Math.PI * t);
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j;
      v.fromBufferAttribute(pos, n).sub(centre).multiplyScalar(r).add(centre);
      pos.setXYZ(n, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** A flat shape given depth, for feathers, crests and visors. */
function slab(points: [number, number][], depth: number) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: depth * 0.4, bevelThickness: depth * 0.4, bevelSegments: 2 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

const PI = Math.PI;

// ── Head ────────────────────────────────────────────────────────────────────

const cap: Build = (g, p) => {
  const hat = new THREE.Group();
  hat.position.set(0, 0.012, 0);
  hat.rotation.x = -0.14;
  g.add(hat);
  add(hat, dome(R + 0.014, 1.18), p.main);
  add(hat, ring(0.21, 0.012), p.trim, [0, 0.087, 0], [PI / 2, 0, 0]);
  // Peak: a sector of a flat disc, stretched forwards.
  add(hat, new THREE.CylinderGeometry(0.245, 0.245, 0.016, 40, 1, false, -0.95, 1.9), p.trim, [0, 0.086, 0.075], [0.1, 0, 0], [1, 1, 1.08]);
  add(hat, ball(0.022), p.trim, [0, R + 0.016, 0], [0, 0, 0], [1, 0.6, 1]);
  add(hat, disc(0.04, 0.008), p.accent, [0, 0.165, 0.158], [0.86, 0, 0]);
};

const beanie: Build = (g, p) => {
  add(g, dome(R + 0.018, 1.3), p.main, [0, 0.01, 0], [-0.18, 0, 0], [1, 1.08, 1]);
  add(g, tubeWall(0.226, 0.234, 0.075), p.trim, [0, 0.092, -0.004], [-0.18, 0, 0]);
  add(g, ring(0.228, 0.014), p.trim, [0, 0.06, 0.002], [PI / 2 - 0.18, 0, 0]);
  add(g, ball(0.055), p.accent, [0, R + 0.06, -0.05]);
};

const helmet: Build = (g, p) => {
  add(g, dome(R + 0.035, 1.42), p.main, [0, 0.012, -0.006], [-0.12, 0, 0]);
  add(g, ring(0.247, 0.017), p.trim, [0, 0.05, -0.012], [PI / 2 - 0.12, 0, 0]);
  add(g, rounded(0.085, 0.055, 0.03, 0.008), p.dark, [0, 0.135, 0.222], [-0.6, 0, 0]);
  add(g, ball(0.014), p.glow, [0, 0.14, 0.243]);
  for (const s of [-1, 1]) {
    add(g, rounded(0.03, 0.035, 0.19, 0.008), p.dark, [0.248 * s, 0.085, -0.01], [-0.12, 0, 0]);
    add(g, rounded(0.045, 0.085, 0.07, 0.015), p.trim, [0.235 * s, -0.01, -0.015]);
    add(g, taper([[0.215 * s, -0.02, 0.03], [0.17 * s, -0.16, 0.09], [0.06 * s, -0.215, 0.12]], 0.009, 0.009), p.dark);
  }
  add(g, rounded(0.1, 0.028, 0.03, 0.008), p.dark, [0, -0.215, 0.128]);
};

const knight: Build = (g, p) => {
  add(g, dome(R + 0.03, PI / 2), p.main, [0, 0.03, 0]);
  add(g, tubeWall(0.245, 0.235, 0.2), p.main, [0, -0.07, 0]);
  add(g, ring(0.246, 0.014), p.trim, [0, 0.032, 0], [PI / 2, 0, 0]);
  add(g, ring(0.237, 0.016), p.trim, [0, -0.17, 0], [PI / 2, 0, 0]);
  // Eye slit and breathing holes on the face side.
  add(g, new THREE.CylinderGeometry(0.247, 0.247, 0.028, 48, 1, true, -0.85, 1.7), p.dark, [0, -0.04, 0]);
  add(g, rounded(0.024, 0.19, 0.016, 0.006), p.trim, [0, -0.07, 0.245]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add(g, ball(0.009), p.dark, [(0.05 + i * 0.03) * s, -0.12, 0.236 - i * 0.01]);
  // Crest plume.
  add(g, taper([[0, R + 0.03, 0.1], [0, R + 0.14, 0.01], [0, R + 0.1, -0.13], [0, 0.08, -0.29]], 0.018, 0.008, 0.035), p.accent, [0, 0, 0], [0, 0, 0], [0.55, 1, 1]);
};

const crown: Build = (g, p) => {
  const y = 0.145;
  add(g, tubeWall(0.175, 0.162, 0.07), p.main, [0, y, 0]);
  add(g, ring(0.164, 0.011), p.trim, [0, y - 0.035, 0], [PI / 2, 0, 0]);
  add(g, ring(0.176, 0.008), p.trim, [0, y + 0.035, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const x = Math.sin(a) * 0.172;
    const z = Math.cos(a) * 0.172;
    add(g, cone(0.03, 0.09, 4), p.main, [x, y + 0.078, z], [0, a + PI / 4, 0]);
    add(g, ball(0.014), p.trim, [x, y + 0.128, z]);
    add(g, ball(0.02), p.glow, [x * 0.99, y, z * 0.99], [0, a, 0], [0.8, 1, 0.55]);
  }
};

const topHat: Build = (g, p) => {
  const hat = new THREE.Group();
  hat.rotation.set(-0.1, 0, -0.08);
  g.add(hat);
  add(hat, disc(0.29, 0.018), p.main, [0, 0.135, 0]);
  add(hat, ring(0.29, 0.01), p.main, [0, 0.135, 0], [PI / 2, 0, 0]);
  add(hat, new THREE.CylinderGeometry(0.175, 0.162, 0.25, 48), p.main, [0, 0.265, 0]);
  add(hat, tubeWall(0.168, 0.165, 0.055), p.trim, [0, 0.172, 0]);
  add(hat, ring(0.173, 0.006), p.main, [0, 0.388, 0], [PI / 2, 0, 0]);
  add(hat, rounded(0.045, 0.04, 0.014, 0.004), p.accent, [0, 0.172, 0.168]);
};

const cowboy: Build = (g, p) => {
  const hat = new THREE.Group();
  hat.rotation.x = -0.1;
  g.add(hat);
  // Brim: a turned profile, then the sides rolled up.
  const profile = [new THREE.Vector2(0.17, 0), new THREE.Vector2(0.3, 0.004), new THREE.Vector2(0.37, 0.022), new THREE.Vector2(0.375, 0.034), new THREE.Vector2(0.3, 0.02), new THREE.Vector2(0.17, 0.018)];
  const brim = new THREE.LatheGeometry(profile, 64);
  const pos = brim.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const r = Math.hypot(x, pos.getZ(i));
    const lift = Math.max(0, r - 0.2) * Math.pow(Math.abs(x) / (r || 1), 3);
    pos.setY(i, pos.getY(i) + lift * 0.75);
  }
  brim.computeVertexNormals();
  add(hat, brim, p.main, [0, 0.11, 0]);
  add(hat, new THREE.CylinderGeometry(0.15, 0.19, 0.16, 40), p.main, [0, 0.2, 0], [0, 0, 0], [0.95, 1, 1.05]);
  add(hat, dome(0.15, PI / 2), p.main, [0, 0.278, 0], [0, 0, 0], [0.95, 0.45, 1.05]);
  add(hat, tubeWall(0.181, 0.192, 0.035), p.trim, [0, 0.142, 0], [0, 0, 0], [0.96, 1, 1.06]);
  add(hat, disc(0.026, 0.01), p.accent, [0, 0.142, 0.202], [PI / 2, 0, 0]);
};

const viking: Build = (g, p) => {
  add(g, dome(R + 0.028, 1.4), p.main, [0, 0.015, 0], [-0.1, 0, 0]);
  add(g, ring(0.242, 0.02), p.trim, [0, 0.06, -0.008], [PI / 2 - 0.1, 0, 0]);
  add(g, ring(R + 0.03, 0.012, PI), p.trim, [0, 0.015, 0], [0, PI / 2, 0]);
  add(g, rounded(0.035, 0.12, 0.022, 0.008), p.trim, [0, 0.02, 0.238], [-0.1, 0, 0]);
  for (const s of [-1, 1]) {
    add(g, disc(0.055, 0.05), p.trim, [0.235 * s, 0.11, 0], [0, 0, PI / 2]);
    add(g, taper([[0.24 * s, 0.11, 0], [0.36 * s, 0.14, 0], [0.42 * s, 0.25, 0.01], [0.39 * s, 0.37, 0.03]], 0.047, 0.003), p.accent);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2 + 0.35;
    add(g, ball(0.012), p.accent, [Math.sin(a) * 0.255, 0.062, Math.cos(a) * 0.255 - 0.008]);
  }
};

const headset: Build = (g, p) => {
  add(g, ring(R + 0.028, 0.018, PI), p.main, [0, 0, -0.01]);
  add(g, ring(R + 0.028, 0.008, PI * 0.5), p.glow, [0, 0.019, -0.01], [0, 0, PI * 0.25]);
  for (const s of [-1, 1]) {
    add(g, disc(0.085, 0.06), p.main, [0.235 * s, -0.005, -0.01], [0, 0, PI / 2]);
    add(g, disc(0.07, 0.02), p.dark, [0.205 * s, -0.005, -0.01], [0, 0, PI / 2]);
    add(g, ring(0.05, 0.009), p.glow, [0.268 * s, -0.005, -0.01], [0, PI / 2, 0]);
  }
  add(g, taper([[-0.25, -0.03, 0], [-0.22, -0.13, 0.14], [-0.09, -0.12, 0.23]], 0.009, 0.007), p.dark);
  add(g, rounded(0.045, 0.028, 0.028, 0.01), p.trim, [-0.085, -0.12, 0.232]);
};

const hornsDemon: Build = (g, p) => {
  for (const s of [-1, 1]) {
    add(g, taper([[0.1 * s, 0.17, 0.08], [0.17 * s, 0.26, 0.09], [0.24 * s, 0.33, 0.02], [0.23 * s, 0.4, -0.07]], 0.05, 0.002), p.main);
    add(g, ring(0.048, 0.011), p.trim, [0.11 * s, 0.183, 0.083], [PI / 2 - 0.2, -0.62 * s, 0]);
  }
};

const halo: Build = (g, p) => {
  add(g, ring(0.16, 0.022), p.glow, [0, R + 0.11, -0.01], [PI / 2 - 0.22, 0, 0]);
};

const mohawk: Build = (g, p) => {
  for (let i = 0; i < 9; i++) {
    const a = THREE.MathUtils.lerp(0.75, -1.55, i / 8);
    const h = 0.09 + 0.07 * Math.sin((i / 8) * PI);
    add(g, cone(0.042, h, 8), i % 2 ? p.trim : p.main, [0, Math.cos(a) * (R + h * 0.38), Math.sin(a) * (R + h * 0.38)], [a, 0, 0], [0.45, 1, 1]);
  }
};

const spikyHair: Build = (g, p) => {
  add(g, dome(R + 0.008, 1.12), p.main, [0, 0, -0.008], [-0.35, 0, 0]);
  const up = new THREE.Vector3(0, 1, 0);
  const n = 46;
  for (let i = 0; i < n; i++) {
    // Spread over the crown with a golden-angle spiral.
    const y = 1 - (i / n) * 0.62;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.4).normalize();
    const lean = dir.clone().add(new THREE.Vector3(0, 0.25, -0.45)).normalize();
    const h = 0.085 + (i % 4) * 0.014;
    const mesh = add(g, cone(0.046, h, 7), i % 5 === 0 ? p.trim : p.main);
    mesh.position.copy(dir).multiplyScalar(R + h * 0.22);
    mesh.quaternion.setFromUnitVectors(up, lean);
  }
};

// ── Face ────────────────────────────────────────────────────────────────────

/** Arms of a pair of glasses, back to the ears. */
function temples(g: THREE.Object3D, mat: THREE.Material, y: number, x = 0.15) {
  for (const s of [-1, 1]) add(g, taper([[x * s, y, 0.186], [0.222 * s, y, 0.07], [0.22 * s, y - 0.02, -0.03]], 0.008, 0.008), mat);
}

/** Turns a face piece down the ball of the head to where the eyes and mouth are. */
function lowered(build: Build, angle: number): Build {
  return (g, p) => {
    const face = new THREE.Group();
    face.rotation.x = angle;
    g.add(face);
    build(face, p);
  };
}

const aviators: Build = (g, p) => {
  for (const s of [-1, 1]) {
    const lens = new THREE.Group();
    lens.position.set(0.078 * s, 0.015, 0.211);
    lens.rotation.y = 0.34 * s;
    g.add(lens);
    add(lens, disc(0.056, 0.008), p.glass, [0, 0, 0], [PI / 2, 0, 0], [1.1, 1, 0.92]);
    add(lens, ring(0.057, 0.006), p.main, [0, 0, 0], [0, 0, 0], [1.1, 0.92, 1]);
  }
  add(g, taper([[-0.025, 0.04, 0.222], [0, 0.052, 0.228], [0.025, 0.04, 0.222]], 0.005, 0.005), p.main);
  temples(g, p.main, 0.03, 0.135);
};

const shades: Build = (g, p) => {
  for (const s of [-1, 1]) {
    const lens = new THREE.Group();
    lens.position.set(0.078 * s, 0.018, 0.213);
    lens.rotation.y = 0.33 * s;
    g.add(lens);
    add(lens, rounded(0.125, 0.07, 0.012, 0.014), p.main);
    add(lens, rounded(0.103, 0.05, 0.004, 0.012), p.glass, [0, 0, 0.012]);
  }
  add(g, rounded(0.045, 0.016, 0.012, 0.004), p.main, [0, 0.038, 0.224]);
  temples(g, p.main, 0.033);
};

const visor: Build = (g, p) => {
  add(g, frontBand(R + 0.022, 1.15, 1.33, 1.72), p.glass);
  for (const t of [1.33, 1.72]) add(g, ring((R + 0.023) * Math.sin(t), 0.008, 2.3), p.main, [0, (R + 0.023) * Math.cos(t), 0], [PI / 2, 0, PI / 2 - 1.15]);
  for (const s of [-1, 1]) {
    add(g, disc(0.045, 0.035), p.main, [0.228 * s, 0.01, 0.055], [0, 0, PI / 2]);
    add(g, ball(0.012), p.glow, [0.248 * s, 0.01, 0.055]);
  }
  add(g, new THREE.CylinderGeometry(R + 0.004, R + 0.004, 0.035, 40, 1, true, 1.25, PI * 2 - 2.5), p.trim, [0, 0.01, 0]);
};

const goggles: Build = (g, p) => {
  add(g, tubeWall(R + 0.006, R + 0.006, 0.05), p.trim, [0, 0.02, 0]);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(0.082 * s, 0.022, 0.215);
    eye.rotation.y = 0.36 * s;
    g.add(eye);
    add(eye, tubeWall(0.062, 0.068, 0.045), p.main, [0, 0, 0], [PI / 2, 0, 0]);
    add(eye, ring(0.062, 0.01), p.accent, [0, 0, 0.022]);
    add(eye, dome(0.06, PI / 2), p.glass, [0, 0, 0.01], [PI / 2, 0, 0], [1, 0.45, 1]);
  }
  add(g, rounded(0.035, 0.02, 0.02, 0.006), p.main, [0, 0.022, 0.222]);
};

const bandana: Build = (g, p) => {
  add(g, frontBand(R + 0.012, 1.3, 1.75, 2.35), p.main);
  add(g, slab([[-0.13, 0], [0.13, 0], [0, -0.13]], 0.008), p.main, [0, -0.152, 0.17], [0.32, 0, 0]);
  add(g, ring((R + 0.014) * Math.sin(1.75), 0.008, 2.6), p.trim, [0, (R + 0.014) * Math.cos(1.75), 0], [PI / 2, 0, PI / 2 - 1.3]);
  add(g, new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.028, 40, 1, true, 1.3, PI * 2 - 2.6), p.trim, [0, -0.04, 0]);
  add(g, ball(0.028), p.main, [0, -0.04, -0.225]);
  for (const s of [-1, 1]) add(g, taper([[0, -0.05, -0.23], [0.04 * s, -0.11, -0.25], [0.06 * s, -0.18, -0.24]], 0.02, 0.004), p.main);
};

const respirator: Build = (g, p) => {
  add(g, frontBand(R + 0.016, 0.85, 1.78, 2.45), p.main);
  add(g, disc(0.05, 0.055), p.trim, [0, -0.115, 0.21], [PI / 2 + 0.45, 0, 0]);
  add(g, ring(0.032, 0.008), p.glow, [0, -0.128, 0.236], [0.45, 0, 0]);
  for (const s of [-1, 1]) {
    add(g, disc(0.05, 0.05), p.trim, [0.11 * s, -0.11, 0.185], [PI / 2 + 0.35, 0, -0.55 * s]);
    add(g, disc(0.032, 0.012), p.dark, [0.125 * s, -0.12, 0.212], [PI / 2 + 0.35, 0, -0.55 * s]);
    add(g, taper([[0.155 * s, -0.07, 0.15], [0.225 * s, -0.02, 0.02], [0.17 * s, 0.01, -0.14]], 0.01, 0.01), p.dark);
  }
};

const handlebar: Build = (g, p) => {
  for (const s of [-1, 1]) {
    add(g, taper([[0, -0.062, 0.218], [0.05 * s, -0.085, 0.212], [0.11 * s, -0.082, 0.19], [0.14 * s, -0.04, 0.175]], 0.022, 0.003), p.main);
  }
};

const beard: Build = (g, p) => {
  const blob = (x: number, y: number, z: number, r: number) => add(g, ball(r), p.main, [x, y, z]);
  for (const s of [-1, 1]) {
    add(g, taper([[0, -0.064, 0.217], [0.055 * s, -0.08, 0.212], [0.105 * s, -0.1, 0.185]], 0.02, 0.006), p.main);
    blob(0.165 * s, -0.07, 0.13, 0.038);
    blob(0.145 * s, -0.12, 0.13, 0.045);
    blob(0.105 * s, -0.16, 0.14, 0.05);
    blob(0.055 * s, -0.19, 0.145, 0.055);
  }
  blob(0, -0.2, 0.15, 0.062);
  add(g, cone(0.07, 0.11, 16), p.main, [0, -0.27, 0.14], [PI, 0, 0], [1, 1, 0.6]);
};

// ── Back ────────────────────────────────────────────────────────────────────

/** Shoulder straps running over to the front. */
function straps(g: THREE.Object3D, mat: THREE.Material) {
  for (const s of [-1, 1]) {
    add(g, taper([[0.085 * s, 0.09, 0.0], [0.1 * s, 0.185, 0.08], [0.105 * s, 0.14, 0.2], [0.11 * s, 0.0, 0.26]], 0.017, 0.017), mat);
  }
}

const backpack: Build = (g, p) => {
  add(g, rounded(0.28, 0.33, 0.14, 0.045), p.main, [0, -0.02, -0.085]);
  add(g, rounded(0.21, 0.13, 0.05, 0.022), p.trim, [0, -0.095, -0.175]);
  add(g, rounded(0.29, 0.07, 0.15, 0.025), p.trim, [0, 0.135, -0.085]);
  add(g, rounded(0.035, 0.045, 0.012, 0.005), p.accent, [0, 0.105, -0.165]);
  for (const s of [-1, 1]) add(g, rounded(0.05, 0.15, 0.09, 0.02), p.trim, [0.165 * s, -0.085, -0.085]);
  add(g, ring(0.04, 0.008, PI), p.trim, [0, 0.175, -0.085]);
  straps(g, p.trim);
};

const jetpack: Build = (g, p) => {
  add(g, rounded(0.14, 0.26, 0.07, 0.02), p.trim, [0, 0, -0.055]);
  for (const s of [-1, 1]) {
    add(g, new THREE.CapsuleGeometry(0.068, 0.22, 8, 24), p.main, [0.1 * s, 0.01, -0.12]);
    add(g, ring(0.07, 0.009), p.accent, [0.1 * s, 0.075, -0.12], [PI / 2, 0, 0]);
    add(g, ring(0.07, 0.009), p.accent, [0.1 * s, -0.055, -0.12], [PI / 2, 0, 0]);
    add(g, new THREE.CylinderGeometry(0.038, 0.055, 0.06, 24, 1, true), p.dark, [0.1 * s, -0.19, -0.12]);
    add(g, cone(0.038, 0.13, 16), p.glow, [0.1 * s, -0.27, -0.12], [PI, 0, 0]);
  }
  add(g, ball(0.022), p.glow, [0, 0.06, -0.095]);
  straps(g, p.trim);
};

function capeSheet(length: number, inset: number, z: number) {
  const geo = new THREE.PlaneGeometry(1, 1, 24, 24);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2; // -1..1 across
    const t = 0.5 - pos.getY(i); // 0 at the shoulders, 1 at the hem
    const half = THREE.MathUtils.lerp(0.17, 0.33, t) - inset;
    const folds = Math.sin(u * 9) * 0.022 * t;
    pos.setXYZ(i, u * half, 0.14 - t * length, z - t * 0.17 - folds + u * u * 0.055);
  }
  geo.computeVertexNormals();
  return geo;
}

const cape: Build = (g, p) => {
  add(g, capeSheet(0.92, 0, -0.045), p.main);
  add(g, capeSheet(0.9, 0.028, -0.038), p.trim);
  add(g, taper([[-0.17, 0.14, 0.01], [-0.09, 0.17, -0.04], [0.09, 0.17, -0.04], [0.17, 0.14, 0.01]], 0.02, 0.02), p.main);
  for (const s of [-1, 1]) add(g, disc(0.035, 0.018), p.accent, [0.14 * s, 0.155, 0.015], [PI / 2 - 0.5, 0, 0]);
};

const wings: Build = (g, p) => {
  const feather = (len: number, wide: number): [number, number][] => [
    [0, wide * 0.5], [len * 0.6, wide * 0.55], [len, 0], [len * 0.65, -wide * 0.45], [0, -wide * 0.5],
  ];
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(0.04 * s, 0.05, -0.04);
    wing.scale.x = s;
    wing.rotation.y = 0.32 * s;
    g.add(wing);
    add(wing, taper([[0, 0, 0], [0.19, 0.2, -0.02], [0.42, 0.27, -0.03], [0.6, 0.2, -0.03]], 0.035, 0.008), p.trim);
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const x = 0.07 + t * 0.5;
      const y = 0.07 + Math.sin(t * PI * 0.72) * 0.2;
      const len = 0.22 + t * 0.2;
      add(wing, slab(feather(len, 0.085), 0.009), p.main, [x, y, -0.03 - i * 0.002], [0, 0, -1.5 + t * 1.05]);
      add(wing, slab(feather(len * 0.55, 0.07), 0.009), i > 5 ? p.accent : p.trim, [x, y + 0.01, -0.047 - i * 0.002], [0, 0, -1.5 + t * 1.05]);
    }
  }
};

const katanas: Build = (g, p) => {
  for (const s of [-1, 1]) {
    const sword = new THREE.Group();
    sword.position.set(0, -0.02, -0.055 - (s > 0 ? 0.035 : 0));
    sword.rotation.z = 0.72 * s;
    g.add(sword);
    add(sword, rounded(0.042, 0.56, 0.028, 0.01), p.main, [0, -0.06, 0]);
    add(sword, rounded(0.046, 0.05, 0.034, 0.008), p.accent, [0, -0.33, 0]);
    add(sword, disc(0.045, 0.014), p.accent, [0, 0.228, 0]);
    add(sword, disc(0.019, 0.17), p.trim, [0, 0.32, 0]);
    for (let i = 0; i < 4; i++) add(sword, ring(0.02, 0.004), p.dark, [0, 0.265 + i * 0.037, 0], [PI / 2 + 0.35, 0, 0]);
    add(sword, ball(0.024), p.accent, [0, 0.41, 0]);
  }
  straps(g, p.trim);
};

// ── Tail ────────────────────────────────────────────────────────────────────

const foxTail: Build = (g, p) => {
  const path: [number, number, number][] = [[0, 0, 0.02], [0, -0.04, -0.14], [0, 0.02, -0.3], [0, 0.16, -0.39]];
  add(g, taper(path, 0.045, 0.055, 0.065), p.main);
  add(g, taper([[0, 0.12, -0.375], [0, 0.19, -0.405], [0, 0.27, -0.4]], 0.078, 0.003), p.trim);
};

const devilTail: Build = (g, p) => {
  add(g, taper([[0, 0, 0.02], [0, -0.16, -0.16], [0, -0.2, -0.34], [0, -0.04, -0.42], [0, 0.08, -0.4]], 0.03, 0.012), p.main);
  add(g, slab([[0, 0.12], [0.07, -0.02], [0, 0.015], [-0.07, -0.02]], 0.02), p.accent, [0, 0.085, -0.4], [0, 0, 0]);
};

const MODELS: Record<string, Build> = {
  cap, beanie, helmet, knight, crown, tophat: topHat, cowboy, viking, headset,
  horns: hornsDemon, halo, mohawk, spiky: spikyHair,
  aviators: lowered(aviators, 0.23), shades: lowered(shades, 0.25), visor: lowered(visor, 0.2), goggles: lowered(goggles, 0.26),
  bandana: lowered(bandana, 0.24), respirator: lowered(respirator, 0.16), handlebar: lowered(handlebar, 0.15), beard: lowered(beard, 0.22),
  backpack, jetpack, cape, wings, katanas, foxtail: foxTail, deviltail: devilTail,
};

export const KIT_MODEL_IDS = Object.keys(MODELS);

/** The model for `kit:<id>`, painted; null for an unknown id. */
/** Loose pieces move; everything else stays as built. */
const MOTION: Record<string, (group: THREE.Group) => void> = {
  cape: (g) => addSway(g, { kind: 'trail', root: [0, 0.14, 0], length: 0.92, rate: 0.55 }),
  foxtail: (g) => addSway(g, { kind: 'trail', length: 0.5, rate: 0.8, wag: 0.14 }),
  deviltail: (g) => addSway(g, { kind: 'trail', length: 0.55, rate: 0.9, wag: 0.17 }),
  wings: (g) => addSway(g, { kind: 'flap', root: [0.05, 0, 0], rate: 0.6 }),
  halo: (g) => addSway(g, { kind: 'bob', rate: 0.45 }),
  jetpack: (g) =>
    addSway(g, { kind: 'flicker', root: [0, -0.205, 0] }, (m) => m.geometry.type === 'ConeGeometry'),
};

export function buildKitModel(ref: string, material: Partial<SkinMaterial> | undefined): THREE.Group | null {
  const build = MODELS[ref.slice(KIT_PREFIX.length)];
  if (!build) return null;
  const group = new THREE.Group();
  build(group, paint(material));
  MOTION[ref.slice(KIT_PREFIX.length)]?.(group);
  return group;
}
