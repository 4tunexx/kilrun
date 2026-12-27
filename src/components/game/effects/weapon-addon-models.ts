/**
 * The add-on pieces and where they go. A gun is measured from its own vertices
 * (barrel along +X, up +Y), so every weapon finds its own muzzle, top rail and
 * underside without per-weapon numbers.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { weaponAddonDef, type WeaponAddon, type WeaponAddonType } from '@/lib/weapon-addons';
import { addSway } from './sway';
import { buildEffect, type WeaponEffect } from './weapon-addon-effects';
import { WEAPON_PACK_UNIT_SCALE } from '@shared/weapon-pack';

const GROUP = 'weapon_addons';

type V3 = [number, number, number];

interface Paints {
  main: THREE.Material;
  dark: THREE.Material;
  accent: THREE.Material;
  glow: THREE.Material;
}

function paints(a: WeaponAddon): Paints {
  const std = (color: string, metalness: number, roughness: number, emissive = false) =>
    new THREE.MeshStandardMaterial({
      color,
      metalness,
      roughness,
      emissive: emissive ? color : '#000000',
      emissiveIntensity: emissive ? 1.4 : 0,
    });
  return {
    main: std(a.color, 0.55, 0.4),
    dark: std('#111318', 0.3, 0.55),
    accent: std(a.accent, 0.5, 0.35),
    glow: std(a.accent, 0, 0.4, true),
  };
}

function add(g: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

const box = (x: number, y: number, z: number, r = Math.min(x, y, z) * 0.22) => new RoundedBoxGeometry(x, y, z, 2, r);
/** A cylinder lying along the barrel. */
const tube = (radius: number, length: number, open = false) => {
  const geo = new THREE.CylinderGeometry(radius, radius, length, 20, 1, open);
  geo.rotateZ(Math.PI / 2);
  return geo;
};
const rod = (radius: number, length: number) => new THREE.CylinderGeometry(radius, radius, length, 10);
const ring = (radius: number, thick: number) => {
  const geo = new THREE.TorusGeometry(radius, thick, 8, 24);
  geo.rotateY(Math.PI / 2);
  return geo;
};

/**
 * Each piece is built in metres with its origin where it touches the gun:
 * sights stand up from it, under pieces hang down, muzzle pieces point +X.
 */
const BUILD: Record<Exclude<WeaponAddonType, WeaponEffect>, (g: THREE.Group, p: Paints) => void> = {
  heart: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.024);
    shape.bezierCurveTo(-0.04, 0.004, -0.022, 0.032, 0, 0.012);
    shape.bezierCurveTo(0.022, 0.032, 0.04, 0.004, 0, -0.024);
    add(g, flat(shape, 0.01), p.main, [0, -0.064, -0.005]);
  },
  coin: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    add(g, ring(0.007, 0.0015), p.accent, [0, -0.046, 0]);
    add(g, new THREE.CylinderGeometry(0.022, 0.022, 0.005, 28), p.main, [0, -0.07, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.TorusGeometry(0.016, 0.0018, 8, 28), p.accent, [0, -0.07, 0.003]);
  },
  bullet: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    add(g, rod(0.01, 0.034), p.main, [0, -0.064, 0]);
    add(g, new THREE.ConeGeometry(0.01, 0.022, 14), p.accent, [0, -0.092, 0], [Math.PI, 0, 0]);
    add(g, rod(0.0115, 0.005), p.accent, [0, -0.046, 0]);
  },
  dogtag: (g, p) => {
    for (const [x, turn] of [[-0.009, -0.18], [0.01, 0.22]] as const) {
      add(g, rod(0.0009, 0.05), p.accent, [x / 2, -0.025, 0], [0, 0, x * 18]);
      add(g, box(0.022, 0.038, 0.003, 0.001), p.main, [x, -0.068, x * 0.3], [0, 0, turn]);
    }
  },
  crystal: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    add(g, ring(0.007, 0.0015), p.accent, [0, -0.048, 0]);
    const stone = add(g, new THREE.OctahedronGeometry(0.018), p.glow, [0, -0.078, 0]);
    stone.scale.set(0.75, 1.5, 0.75);
  },
  moon: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    const curve = new THREE.TorusGeometry(0.019, 0.006, 10, 24, Math.PI * 1.35);
    add(g, curve, p.main, [0, -0.066, 0], [0, 0, Math.PI * 0.62]);
  },
  bell: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    add(g, new THREE.CylinderGeometry(0.008, 0.022, 0.03, 18), p.main, [0, -0.062, 0]);
    add(g, new THREE.TorusGeometry(0.021, 0.0028, 8, 22), p.main, [0, -0.077, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.SphereGeometry(0.006, 10, 8), p.accent, [0, -0.082, 0]);
  },
  gem: (g, p) => {
    add(g, new THREE.TorusGeometry(0.019, 0.004, 8, 20), p.accent, [0, 0, 0.003]);
    const stone = add(g, new THREE.OctahedronGeometry(0.018), p.glow, [0, 0, 0.005]);
    stone.scale.z = 0.5;
  },
  wings: (g, p) => {
    add(g, new THREE.SphereGeometry(0.012, 12, 8), p.accent, [0, 0, 0.008]);
    for (let i = 0; i < 4; i++) {
      const feather = new THREE.Shape();
      const long = 0.11 - i * 0.018;
      feather.moveTo(0, 0);
      feather.quadraticCurveTo(-long * 0.5, 0.022, -long, 0.014);
      feather.quadraticCurveTo(-long * 0.55, -0.012, 0, -0.006);
      add(g, flat(feather, 0.004), i ? p.main : p.accent, [0.005, -i * 0.007, 0.004 + i * 0.001], [0, 0, -0.55 + i * 0.3]);
    }
  },
  horns: (g, p) => {
    for (const side of [-1, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0, side * 0.012),
        new THREE.Vector3(0.012, 0.05, side * 0.045),
        new THREE.Vector3(0.06, 0.07, side * 0.04)
      );
      add(g, new THREE.TubeGeometry(curve, 16, 0.008, 8), p.main);
      add(g, new THREE.ConeGeometry(0.008, 0.03, 8), p.accent, [0.071, 0.073, side * 0.038], [0, 0, -1.35]);
    }
    add(g, box(0.035, 0.01, 0.038), p.main, [0, 0.004, 0]);
  },
  chain: (g, p) => {
    for (let i = 0; i < 12; i++) {
      const link = new THREE.TorusGeometry(0.011, 0.0027, 6, 14);
      link.scale(1.35, 1, 1);
      add(g, link, i % 2 ? p.dark : p.main, [-0.11 + i * 0.02, -Math.sin((i / 11) * Math.PI) * 0.022, 0.006], [i % 2 ? Math.PI / 2 : 0, 0, 0]);
    }
  },
  reddot: (g, p) => {
    add(g, box(0.07, 0.014, 0.034), p.dark, [0, 0.007, 0]);
    add(g, tube(0.023, 0.05, true), p.main, [0, 0.037, 0]);
    add(g, ring(0.023, 0.004), p.main, [0.025, 0.037, 0]);
    add(g, ring(0.023, 0.004), p.main, [-0.025, 0.037, 0]);
    add(g, new THREE.SphereGeometry(0.005, 8, 8), p.glow, [0.01, 0.037, 0]);
    add(g, rod(0.007, 0.014), p.accent, [0, 0.064, 0]);
  },
  holosight: (g, p) => {
    add(g, box(0.085, 0.022, 0.042), p.main, [0, 0.011, 0]);
    for (const z of [-0.019, 0.019]) add(g, box(0.045, 0.046, 0.006), p.main, [0.012, 0.043, z]);
    add(g, box(0.045, 0.008, 0.044), p.main, [0.012, 0.067, 0]);
    const lens = new THREE.MeshStandardMaterial({ color: '#9fd8ff', transparent: true, opacity: 0.22, roughness: 0.05 });
    add(g, box(0.003, 0.036, 0.032, 0.001), lens, [0.018, 0.043, 0]);
    add(g, ring(0.008, 0.0016), p.glow, [0.019, 0.043, 0]);
    add(g, box(0.014, 0.01, 0.006), p.accent, [-0.028, 0.012, 0.023]);
  },
  scope: (g, p) => {
    for (const x of [-0.055, 0.055]) {
      add(g, box(0.02, 0.028, 0.026), p.dark, [x, 0.014, 0]);
      add(g, ring(0.022, 0.005), p.dark, [x, 0.044, 0]);
    }
    add(g, tube(0.02, 0.2), p.main, [0, 0.044, 0]);
    for (const [x, radius] of [[0.12, 0.03], [-0.115, 0.026]] as const) {
      add(g, tube(radius, 0.055), p.main, [x, 0.044, 0]);
      add(g, tube(radius * 0.78, 0.004), p.glow, [x + Math.sign(x) * 0.028, 0.044, 0]);
    }
    add(g, rod(0.012, 0.022), p.accent, [0, 0.072, 0]);
    add(g, rod(0.01, 0.02), p.accent, [0, 0.044, 0.028], [Math.PI / 2, 0, 0]);
  },
  suppressor: (g, p) => {
    add(g, tube(0.024, 0.19), p.main, [0.085, 0, 0]);
    for (const x of [0.005, 0.165]) add(g, tube(0.026, 0.016), p.accent, [x, 0, 0]);
    add(g, tube(0.01, 0.004), p.dark, [0.181, 0, 0]);
  },
  brake: (g, p) => {
    add(g, tube(0.02, 0.07), p.main, [0.03, 0, 0]);
    for (const x of [0.012, 0.032, 0.052]) add(g, box(0.008, 0.012, 0.046, 0.002), p.dark, [x, 0, 0]);
    add(g, ring(0.019, 0.004), p.accent, [0.066, 0, 0]);
  },
  bayonet: (g, p) => {
    add(g, ring(0.016, 0.005), p.accent, [-0.02, 0, 0]);
    add(g, box(0.07, 0.018, 0.016), p.accent, [-0.01, -0.028, 0]);
    add(g, box(0.014, 0.046, 0.022), p.dark, [0.03, -0.028, 0]);
    const blade = new THREE.Shape();
    blade.moveTo(0, -0.016);
    blade.lineTo(0.17, -0.012);
    blade.lineTo(0.22, 0.008);
    blade.lineTo(0, 0.016);
    const geo = new THREE.ExtrudeGeometry(blade, { depth: 0.004, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1 });
    add(g, geo, p.main, [0.036, -0.028, -0.002]);
  },
  foregrip: (g, p) => {
    add(g, box(0.06, 0.016, 0.03), p.dark, [0, -0.008, 0]);
    add(g, rod(0.017, 0.085), p.main, [-0.006, -0.056, 0], [0, 0, -0.18]);
    for (const y of [-0.042, -0.064]) {
      const band = new THREE.TorusGeometry(0.0175, 0.0028, 6, 18);
      band.rotateX(Math.PI / 2);
      add(g, band, p.accent, [-0.006 + (y + 0.056) * 0.18, y, 0]);
    }
    add(g, new THREE.SphereGeometry(0.019, 14, 8), p.dark, [-0.014, -0.1, 0]);
  },
  bipod: (g, p) => {
    add(g, box(0.05, 0.022, 0.05), p.main, [0, -0.011, 0]);
    for (const side of [-1, 1]) {
      add(g, rod(0.007, 0.17), p.main, [0.008, -0.095, side * 0.05], [-side * 0.45, 0, 0.08]);
      add(g, box(0.03, 0.012, 0.02), p.accent, [0.015, -0.172, side * 0.087]);
    }
  },
  drum: (g, p) => {
    add(g, box(0.035, 0.05, 0.03), p.dark, [0, -0.01, 0]);
    const can = new THREE.CylinderGeometry(0.07, 0.07, 0.052, 28);
    can.rotateX(Math.PI / 2);
    add(g, can, p.main, [0, -0.085, 0]);
    for (const z of [-0.028, 0.028]) {
      add(g, new THREE.TorusGeometry(0.052, 0.005, 8, 28), p.accent, [0, -0.085, z]);
      add(g, new THREE.SphereGeometry(0.012, 10, 8), p.dark, [0, -0.085, z]);
    }
  },
  flashlight: (g, p) => {
    add(g, box(0.03, 0.02, 0.012), p.dark, [0, 0, 0.006]);
    add(g, tube(0.017, 0.085), p.main, [0, 0, 0.028]);
    add(g, tube(0.022, 0.025), p.main, [0.05, 0, 0.028]);
    add(g, tube(0.018, 0.004), p.glow, [0.064, 0, 0.028]);
    add(g, tube(0.019, 0.008), p.accent, [-0.035, 0, 0.028]);
  },
  laser: (g, p) => {
    add(g, box(0.075, 0.03, 0.026), p.main, [0, 0, 0.013]);
    add(g, tube(0.006, 0.006), p.glow, [0.04, 0.004, 0.015]);
    const beam = new THREE.MeshBasicMaterial({ color: (p.glow as THREE.MeshStandardMaterial).color, transparent: true, opacity: 0.45, depthWrite: false });
    add(g, tube(0.0016, 0.16), beam, [0.12, 0.004, 0.015]);
  },
  shells: (g, p) => {
    add(g, box(0.13, 0.036, 0.008), p.main, [0, 0, 0.004]);
    for (let i = 0; i < 5; i++) {
      const x = -0.048 + i * 0.024;
      add(g, rod(0.009, 0.05), p.accent, [x, 0.004, 0.015]);
      add(g, rod(0.0095, 0.012), new THREE.MeshStandardMaterial({ color: "#c9a227", metalness: 0.9, roughness: 0.25 }), [x, -0.026, 0.015]);
    }
  },
  neon: (g, p) => {
    for (const side of [-1, 1]) {
      add(g, box(0.2, 0.012, 0.006, 0.002), p.dark, [0, 0, side * 0.002]);
      add(g, box(0.18, 0.005, 0.004, 0.0015), p.glow, [0, 0, side * 0.006]);
    }
  },
  spikes: (g, p) => {
    for (let i = 0; i < 5; i++) {
      const x = -0.08 + i * 0.04;
      add(g, rod(0.01, 0.006), p.main, [x, 0.003, 0]);
      add(g, new THREE.ConeGeometry(0.008, 0.038, 8), p.accent, [x, 0.022, 0]);
    }
  },
  dice: (g, p) => {
    add(g, ring(0.008, 0.0018), p.accent, [0, -0.006, 0]);
    for (const [x, y, z, turn] of [[-0.016, -0.066, 0.004, 0.5], [0.016, -0.084, -0.004, -0.3]] as const) {
      add(g, rod(0.0012, -y), p.accent, [x / 2, y / 2, z / 2], [0, 0, Math.atan2(x, -y)]);
      const die = add(g, box(0.024, 0.024, 0.024, 0.004), p.main, [x, y, z], [turn, turn, 0.2]);
      for (const [dx, dy] of [[-0.005, 0.005], [0, 0], [0.005, -0.005]] as const) {
        const pip = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 6, 6), p.accent);
        pip.position.set(dx, dy, 0.012);
        die.add(pip);
      }
    }
  },
  star: (g, p) => {
    add(g, rod(0.0012, 0.05), p.accent, [0, -0.025, 0]);
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.011 : 0.028;
      if (i) shape.lineTo(r * Math.cos(a), r * Math.sin(a));
      else shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1 });
    add(g, geo, p.main, [0, -0.072, -0.003]);
  },
  skull: (g, p) => {
    add(g, rod(0.0012, 0.045), p.accent, [0, -0.022, 0]);
    add(g, new THREE.SphereGeometry(0.021, 16, 12), p.main, [0, -0.062, 0]);
    add(g, box(0.022, 0.016, 0.022), p.main, [0, -0.082, 0]);
    for (const x of [-0.008, 0.008]) add(g, new THREE.SphereGeometry(0.0055, 8, 8), p.dark, [x, -0.062, 0.018]);
    for (const x of [-0.006, 0, 0.006]) add(g, box(0.003, 0.008, 0.002, 0.0008), p.dark, [x, -0.084, 0.012]);
  },
};

/** A thin bevelled plate from a 2D outline. */
function flat(shape: THREE.Shape, depth: number) {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 });
}

export interface Gun {
  /** Vertices in the weapon's own space. */
  points: THREE.Vector3[];
  /** Triangle edges, so the surface can be found between far-apart vertices. */
  edges: [THREE.Vector3, THREE.Vector3][];
  box: THREE.Box3;
  /** Model units per metre. */
  unit: number;
}

export function measureGun(root: THREE.Object3D): Gun | null {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const points: THREE.Vector3[] = [];
  const edges: Gun['edges'] = [];
  const bounds = new THREE.Box3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.addonPart) return;
    const pos = mesh.geometry.getAttribute('position');
    const rel = inv.clone().multiply(mesh.matrixWorld);
    const first = points.length;
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(rel);
      points.push(v);
      bounds.expandByPoint(v);
    }
    const index = mesh.geometry.index;
    const corners = index ? index.count : pos.count;
    for (let i = 0; i + 2 < corners; i += 3) {
      const tri = [0, 1, 2].map((k) => points[first + (index ? index.getX(i + k) : i + k)]!);
      for (let k = 0; k < 3; k++) edges.push([tri[k]!, tri[(k + 1) % 3]!]);
    }
  });
  if (!points.length) return null;
  const size = bounds.getSize(new THREE.Vector3());
  // Pack guns are authored in large FBX units; melee models are in metres.
  const unit = Math.max(size.x, size.y, size.z) > 20 ? 1 / WEAPON_PACK_UNIT_SCALE : 1;
  return { points, edges, box: bounds, unit };
}

/** The gun's extent within a stretch of its length (0 = stock end, 1 = muzzle). */
function slice(gun: Gun, from: number, to: number): THREE.Box3 {
  const length = gun.box.max.x - gun.box.min.x;
  const lo = gun.box.min.x + length * from;
  const hi = gun.box.min.x + length * to;
  const out = new THREE.Box3();
  for (const p of gun.points) if (p.x >= lo && p.x <= hi) out.expandByPoint(p);
  // Where the surface passes through the stretch without a vertex in it.
  const crossing = new THREE.Vector3();
  for (const at of [lo, (lo + hi) / 2, hi]) {
    for (const [a, b] of gun.edges) {
      if ((a.x - at) * (b.x - at) >= 0) continue;
      out.expandByPoint(crossing.lerpVectors(a, b, (at - a.x) / (b.x - a.x)));
    }
  }
  return out.isEmpty() ? gun.box.clone() : out;
}

function mount(gun: Gun, type: WeaponAddonType): { at: THREE.Vector3; out: V3 } {
  const x = (t: number) => THREE.MathUtils.lerp(gun.box.min.x, gun.box.max.x, t);
  const mid = (b: THREE.Box3) => (b.min.z + b.max.z) / 2;
  const top = (t: number, out: V3 = [0, 1, 0]) => {
    const b = slice(gun, t - 0.04, t + 0.04);
    return { at: new THREE.Vector3(x(t), b.max.y, mid(b)), out };
  };
  const under = (t: number) => {
    const b = slice(gun, t - 0.025, t + 0.025);
    return { at: new THREE.Vector3(x(t), b.min.y, mid(b)), out: [0, -1, 0] as V3 };
  };
  const side = (t: number, height: number) => {
    const b = slice(gun, t - 0.06, t + 0.06);
    return { at: new THREE.Vector3(x(t), THREE.MathUtils.lerp(b.min.y, b.max.y, height), b.max.z), out: [0, 0, 1] as V3 };
  };
  const muzzle = () => {
    const b = slice(gun, 0.985, 1);
    return { at: new THREE.Vector3(gun.box.max.x, (b.min.y + b.max.y) / 2, mid(b)), out: [1, 0, 0] as V3 };
  };
  switch (type) {
    case 'reddot':
    case 'holosight':
      return top(0.45);
    case 'scope':
      return top(0.47);
    case 'suppressor':
    case 'brake':
    case 'bayonet':
      return muzzle();
    case 'foregrip':
      return under(0.72);
    case 'bipod':
      return under(0.82);
    case 'drum':
      return under(0.5);
    case 'flashlight':
      return side(0.74, 0.55);
    case 'laser':
      return side(0.66, 0.7);
    case 'shells':
      return side(0.4, 0.6);
    case 'neon':
      return side(0.55, 0.62);
    case 'spikes':
      return top(0.68);
    case 'horns':
      return top(0.8);
    case 'wings':
      return side(0.42, 0.7);
    case 'gem':
      return side(0.46, 0.55);
    case 'chain':
      return side(0.62, 0.5);
    case 'fire':
      return top(0.7);
    case 'smoke':
      return muzzle();
    case 'sparks':
      return side(0.55, 0.6);
    case 'aura':
    case 'frost':
      return side(0.5, 0.5);
    case 'drip':
      return under(0.66);
    default:
      // Charms hang from the underside, towards the back.
      return under(0.3);
  }
}

export function removeAddonModels(root: THREE.Object3D): void {
  for (const child of [...root.children]) {
    if (child.name !== GROUP) continue;
    child.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh && !(o as THREE.Points).isPoints) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    root.remove(child);
  }
}

/** A single piece, in metres. */
export function buildAddonModel(addon: WeaponAddon): THREE.Group {
  const g = new THREE.Group();
  const d = weaponAddonDef(addon.type);
  if (d.group === 'Effects') {
    g.add(buildEffect(addon.type as WeaponEffect, addon));
  } else {
    const p = paints(addon);
    if (addon.glow > 0) {
      for (const material of [p.main, p.accent] as THREE.MeshStandardMaterial[]) {
        material.emissive.copy(material.color);
        material.emissiveIntensity = addon.glow * 0.45;
      }
      (p.glow as THREE.MeshStandardMaterial).emissiveIntensity = 1.4 + addon.glow;
    }
    BUILD[addon.type as keyof typeof BUILD](g, p);
    if (addon.glow > 0) g.add(halo(g, addon));
  }
  g.traverse((o) => {
    // Kept out of the gun's paint job and measurements.
    o.userData.addonPart = true;
    o.userData.keepFinish = true;
  });
  return g;
}

let haloMap: THREE.Texture | null = null;

/** A soft light around a glowing piece. */
function halo(piece: THREE.Group, addon: WeaponAddon): THREE.Sprite {
  if (!haloMap && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
    haloMap = new THREE.CanvasTexture(canvas);
  }
  const bounds = new THREE.Box3().setFromObject(piece);
  const size = bounds.getSize(new THREE.Vector3());
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloMap,
      color: addon.accent,
      transparent: true,
      opacity: Math.min(0.6, addon.glow * 0.14),
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  bounds.getCenter(sprite.position);
  sprite.scale.setScalar(Math.max(size.x, size.y, size.z) * 1.7);
  return sprite;
}

/** Keeps a piece moving. The first picture is always the built shape. */
function animate(body: THREE.Group, addon: WeaponAddon): void {
  if (addon.anim === 'none') return;
  if (addon.anim === 'swing') return addSway(body, { kind: 'swing', rate: addon.speed });
  let driver: THREE.Mesh | null = null;
  const materials = new Set<THREE.MeshStandardMaterial>();
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    driver ??= mesh;
    materials.add(mesh.material as THREE.MeshStandardMaterial);
  });
  if (!driver) return;
  const target = driver as THREE.Mesh;
  target.frustumCulled = false;
  const hues = [...materials].map((m) => ({ m, lit: m.emissiveIntensity > 0 }));
  let began = 0;
  target.onBeforeRender = () => {
    const now = performance.now() / 1000;
    began ||= now;
    const t = (now - began) * addon.speed;
    if (addon.anim === 'spin') body.rotation.y = t * 2.4;
    else if (addon.anim === 'float') body.position.y = Math.sin(t * 2.6) * 0.012;
    else if (addon.anim === 'pulse') {
      body.scale.setScalar(1 + Math.sin(t * 5) * 0.09);
    } else {
      for (const { m, lit } of hues) {
        m.color.setHSL((t * 0.18) % 1, 0.75, 0.55);
        if (lit) m.emissive.copy(m.color);
      }
    }
  };
}

/** One piece where it sits on this gun. `mirrored` builds the far-side copy. */
function placeAddon(gun: Gun, addon: WeaponAddon, mirrored: boolean): THREE.Group {
  const { at, out } = mount(gun, addon.type);
  const outward = new THREE.Vector3(...out);
  const origin = at.clone().addScaledVector(outward, addon.lift * gun.unit);
  const piece = new THREE.Group();
  const body = buildAddonModel(addon);
  piece.add(body);
  const size = addon.size * gun.unit;
  piece.scale.set(size * addon.stretch[0], size * addon.stretch[1], size * addon.stretch[2]);
  piece.rotation.set(...(addon.turn.map((v) => THREE.MathUtils.degToRad(v)) as V3));
  piece.position.copy(origin);
  piece.position.x += (addon.along + addon.move[0]) * gun.unit;
  piece.position.y += addon.move[1] * gun.unit;
  piece.position.z += addon.move[2] * gun.unit;
  if (mirrored) {
    const middle = (gun.box.min.z + gun.box.max.z) / 2;
    piece.position.z = middle * 2 - piece.position.z;
    // A piece on the middle line still needs to show as two.
    if (Math.abs(piece.position.z - middle) < 0.001 * gun.unit) piece.position.z -= (gun.box.max.z - gun.box.min.z) * 0.5;
    piece.rotation.x *= -1;
    piece.rotation.y *= -1;
    piece.scale.z *= -1;
  } else {
    piece.userData.addonId = addon.id;
    /** What the editor needs to turn a dragged position back into numbers. */
    piece.userData.mount = { origin: origin.toArray(), unit: gun.unit };
  }
  animate(body, addon);
  return piece;
}

export function addAddonModels(root: THREE.Object3D, addons: WeaponAddon[]): void {
  removeAddonModels(root);
  if (!addons.length) return;
  const gun = measureGun(root);
  if (!gun) return;
  const holder = new THREE.Group();
  holder.name = GROUP;
  for (const addon of addons) {
    holder.add(placeAddon(gun, addon, false));
    if (addon.mirror) holder.add(placeAddon(gun, addon, true));
  }
  root.add(holder);
}
