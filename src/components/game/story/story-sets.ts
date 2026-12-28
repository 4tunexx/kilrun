/** The places a story film is shot in: small built rooms, and the game's own maps. */
import * as THREE from 'three';
import type { StorySet, Vec3 } from '@/lib/story-films';
import { applyAuthoredEnvironment } from '../editor/map-scene-visuals';
import { READY_MAPS } from '../editor/templates/ready-maps';
import { CustomMapOverlay } from '../entities/custom-map-overlay';
import { loadAnimatedPrefab } from '../editor/model-scan';

export interface BuiltSet {
  scene: THREE.Scene;
  /** Small movements of the place itself: blinking lights, a turning chip. */
  tick?: (time: number) => void;
  dispose?: () => void;
}

const MAPS: Partial<Record<StorySet, string>> = {
  hunt: 'tpl-hunt',
  hospital: 'tpl-horde-hospital',
  graveyard: 'tpl-horde-graveyard',
  lab: 'tpl-horde-lab',
};

const paint = (color: number, glow = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, emissive: glow ? color : 0, emissiveIntensity: glow });

function box(parent: THREE.Object3D, size: Vec3, at: Vec3, color: number, glow = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), paint(color, glow));
  mesh.position.set(...at);
  mesh.castShadow = mesh.receiveShadow = !glow;
  parent.add(mesh);
  return mesh;
}

/** A flat picture drawn on a canvas: paper, screens, photographs. */
function picture(parent: THREE.Object3D, wide: number, tall: number, at: Vec3, glow: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * tall) / wide);
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: glow ? 0xffffff : 0, emissiveMap: glow ? map : null, emissiveIntensity: glow });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), material);
  mesh.position.set(...at);
  parent.add(mesh);
  return mesh;
}

function lights(scene: THREE.Scene, sky: number, ground: number, fill: number, sun: number, power: number, from: Vec3) {
  const hemi = new THREE.HemisphereLight(sky, ground, fill);
  const ambient = new THREE.AmbientLight(sky, fill * 0.3);
  const key = new THREE.DirectionalLight(sun, power);
  key.position.set(...from);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
  key.shadow.bias = -0.0006;
  scene.add(hemi, ambient, key, key.target);
  return { hemi, ambient, sun: key };
}

function lamp(scene: THREE.Scene, at: Vec3, color: number, power: number, reach: number) {
  const light = new THREE.PointLight(color, power, reach, 1.4);
  light.position.set(...at);
  scene.add(light);
  return light;
}

function telephone(parent: THREE.Object3D, at: Vec3, color: number) {
  const phone = new THREE.Group();
  box(phone, [0.34, 0.12, 0.26], [0, 0.06, 0], color);
  box(phone, [0.42, 0.07, 0.09], [0, 0.17, 0], color);
  box(phone, [0.09, 0.1, 0.11], [-0.18, 0.15, 0], color);
  box(phone, [0.09, 0.1, 0.11], [0.18, 0.15, 0], color);
  box(phone, [0.14, 0.02, 0.1], [0, 0.125, 0.09], 0xf1e6c8);
  phone.position.set(...at);
  parent.add(phone);
  return phone;
}

function table(parent: THREE.Object3D, wide: number, deep: number, at: Vec3, color: number) {
  box(parent, [wide, 0.08, deep], [at[0], at[1] + 0.8, at[2]], color);
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(parent, [0.08, 0.78, 0.08], [at[0] + x * (wide / 2 - 0.08), at[1] + 0.39, at[2] + z * (deep / 2 - 0.08)], color);
}

function chip(parent: THREE.Object3D, size: number, at: Vec3) {
  const root = new THREE.Group();
  box(root, [1, 0.12, 1], [0, 0, 0], 0x20283a);
  box(root, [0.8, 0.05, 0.8], [0, 0.08, 0], 0x334155);
  const core = box(root, [0.42, 0.06, 0.42], [0, 0.12, 0], 0x22d3ee, 1.3);
  for (let i = 0; i < 6; i++) {
    const along = -0.4 + i * 0.16;
    for (const s of [-1, 1]) {
      box(root, [0.07, 0.05, 0.22], [along, -0.02, s * 0.58], 0xeab308);
      box(root, [0.22, 0.05, 0.07], [s * 0.58, -0.02, along], 0xeab308);
      box(root, [0.02, 0.02, 0.18], [along, 0.11, s * 0.31], 0x22d3ee, 0.9);
    }
  }
  root.scale.setScalar(size);
  root.position.set(...at);
  parent.add(root);
  return { root, core };
}

function chipSet(): BuiltSet {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b2b3a);
  lights(scene, 0x9bdcf0, 0x14202e, 1.2, 0xfff1dc, 2.6, [3, 5, 4]);
  lamp(scene, [0, 1.2, 0.8], 0x22d3ee, 5, 6);
  const part = chip(scene, 1.5, [0, 0, 0]);
  const bits = Array.from({ length: 26 }, (_, i) => {
    const a = i * 2.4;
    const r = 2 + (i % 7) * 0.45;
    return box(scene, [0.09, 0.09, 0.09], [Math.cos(a) * r, ((i * 37) % 20) / 6 - 1.6, Math.sin(a) * r - 1.4], i % 4 ? 0x155e75 : 0x22d3ee, i % 4 ? 0 : 1);
  });
  return {
    scene,
    tick: (t) => {
      part.root.rotation.set(0.25 + Math.sin(t * 0.5) * 0.08, t * 0.28, 0);
      bits.forEach((b, i) => b.rotation.set(t * 0.6 + i, t * 0.4 + i, 0));
    },
  };
}

function homeSet(): BuiltSet {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141726);
  lights(scene, 0xaab4e0, 0x4a3020, 0.9, 0xffc98a, 1.7, [-3, 5, 4]);
  box(scene, [9, 0.2, 9], [0, -0.1, 0], 0x7a4a2b);
  for (let i = -4; i <= 4; i++) box(scene, [0.03, 0.01, 9], [i, 0.005, 0], 0x4a2b18);
  box(scene, [9, 4, 0.2], [0, 2, -3], 0x4d6b6a);
  box(scene, [0.2, 4, 9], [-4, 2, 0], 0x436060);
  box(scene, [9, 0.35, 0.26], [0, 0.17, -2.95], 0xe7dcc2);
  // The window, and the night behind it.
  box(scene, [1.7, 1.5, 0.1], [-1.9, 1.95, -2.88], 0xe7dcc2);
  box(scene, [1.45, 1.25, 0.1], [-1.9, 1.95, -2.84], 0x274690, 0.7);
  box(scene, [0.06, 1.3, 0.12], [-1.9, 1.95, -2.82], 0xe7dcc2);
  box(scene, [1.5, 0.06, 0.12], [-1.9, 1.95, -2.82], 0xe7dcc2);
  // A photograph of two children.
  box(scene, [1.05, 0.85, 0.06], [2.3, 2.05, -2.87], 0xb45309);
  picture(scene, 0.9, 0.7, [2.3, 2.05, -2.83], 0, (ctx, w, h) => {
    ctx.fillStyle = '#f3d9a4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6b8f5a';
    ctx.fillRect(0, h * 0.72, w, h);
    for (const [x, s, c] of [[0.36, 1, '#1d4ed8'], [0.64, 0.75, '#be185d']] as const) {
      ctx.fillStyle = c;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.roundRect(w * x - 80 * s, h * 0.86 - 300 * s, 160 * s, 300 * s, 70 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * x, h * 0.86 - 370 * s, 95 * s, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
  });
  table(scene, 1.9, 1.1, [0, 0, 0], 0x8a5a34);
  const phone = telephone(scene, [0, 0.84, 0.05], 0xb91c1c);
  box(scene, [0.36, 0.015, 0.5], [0.6, 0.85, 0.1], 0xf5efe0);
  box(scene, [0.03, 0.03, 0.26], [0.62, 0.87, 0.12], 0x1e293b);
  box(scene, [0.14, 0.16, 0.14], [-0.62, 0.92, -0.15], 0xe2e8f0);
  // Cupboards, the stove, the lamp over the table.
  box(scene, [2.6, 0.95, 0.7], [2.6, 0.47, -2.5], 0x9a6a3e);
  box(scene, [2.7, 0.08, 0.8], [2.6, 0.98, -2.5], 0xd6cfc0);
  box(scene, [0.04, 1.3, 0.04], [0, 3.35, 0], 0x1f2937);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 20, 1, true), paint(0xd97706, 0.35));
  shade.position.set(0, 2.65, 0);
  scene.add(shade);
  lamp(scene, [0, 2.4, 0.2], 0xffb566, 9, 8);
  // The phone rattles on its cradle while it rings.
  return { scene, tick: (t) => (phone.rotation.z = t % 2 < 0.9 ? Math.sin(t * 60) * 0.035 : 0) };
}

function officeSet(): BuiltSet {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c2624);
  lights(scene, 0xc2d8c8, 0x2a3330, 1, 0xf5ffe8, 1.7, [3, 6, 4]);
  box(scene, [12, 0.2, 10], [0, -0.1, 0], 0x5b6b62);
  for (let i = -5; i <= 5; i++) box(scene, [0.03, 0.01, 10], [i, 0.005, 0], 0x3e4a44);
  box(scene, [12, 4.4, 0.2], [0, 2.2, -4], 0x7c8f7d);
  box(scene, [12, 1.3, 0.24], [0, 0.65, -3.98], 0x4b5d50);
  // A wall of filing drawers.
  for (let x = 0; x < 9; x++)
    for (let y = 0; y < 5; y++) {
      if (x > 2 && x < 6 && y > 2) continue;
      box(scene, [1.05, 0.62, 0.6], [-4.6 + x * 1.14, 0.34 + y * 0.68, -3.5], (x + y) % 3 ? 0x8b9789 : 0x7d8a7c);
      box(scene, [0.3, 0.06, 0.05], [-4.6 + x * 1.14, 0.42 + y * 0.68, -3.18], 0xd6cfc0);
    }
  // The seal of the Ministry: an open eye that is also a chip.
  picture(scene, 1.5, 1.5, [0, 3.05, -3.86], 0.15, (ctx, w, h) => {
    ctx.fillStyle = '#7c8f7d';
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 34;
    ctx.strokeStyle = '#17201b';
    ctx.fillStyle = '#d8c98a';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.44, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#17201b';
    ctx.fillRect(w * 0.34, h * 0.34, w * 0.32, h * 0.32);
    for (let i = 0; i < 4; i++) {
      const p = 0.38 + i * 0.075;
      ctx.fillRect(w * p, h * 0.24, 24, h * 0.52);
      ctx.fillRect(w * 0.24, h * p, w * 0.52, 24);
    }
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(w * 0.42, h * 0.42, w * 0.16, h * 0.16);
  });
  table(scene, 3, 1.1, [0, 0, -0.3], 0x5f4a36);
  box(scene, [3, 0.7, 0.06], [0, 0.45, 0.2], 0x51402f);
  telephone(scene, [-0.95, 0.84, -0.35], 0x1f2937);
  for (let i = 0; i < 9; i++) box(scene, [0.44, 0.045, 0.58], [1 + (i % 3) * 0.02, 0.865 + i * 0.05, -0.35], i % 2 ? 0xf5efe0 : 0xe6dcc4).rotation.y = Math.sin(i * 5) * 0.12;
  box(scene, [0.42, 0.012, 0.56], [0.1, 0.85, -0.2], 0xf8f4e8);
  box(scene, [0.3, 0.004, 0.03], [0.1, 0.86, -0.34], 0x991b1b);
  for (let i = 0; i < 4; i++) box(scene, [0.3, 0.004, 0.015], [0.1, 0.86, -0.25 + i * 0.07], 0x475569);
  box(scene, [0.05, 0.42, 0.05], [0.62, 1.05, -0.55], 0x1f2937);
  box(scene, [0.44, 0.1, 0.2], [0.5, 1.3, -0.5], 0x166534, 0.4);
  lamp(scene, [0.4, 1.7, 0.2], 0xfff0c4, 3.5, 5);
  box(scene, [2.4, 0.06, 0.3], [0, 4.2, -0.5], 0xf1fff4, 0.9);
  return { scene };
}

function pageSet(): BuiltSet {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3b2410);
  lights(scene, 0xffe2b8, 0x3b2410, 1.3, 0xfff1dc, 1.4, [2, 4, 5]);
  const sheet = (at: Vec3, turn: number, first: boolean) => {
    const page = picture(scene, 1.5, 2.1, at, 0.12, (ctx, w, h) => {
      ctx.fillStyle = first ? '#fbf6e9' : '#efe8d6';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1b1712';
      ctx.lineWidth = 12;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = first ? '#1b1712' : '#a39b89';
      ctx.font = 'bold 62px Georgia, serif';
      ctx.fillText(first ? 'DONATION FORM' : 'TERMS OF INSTALLATION', 80, 150);
      ctx.font = '34px Georgia, serif';
      ctx.fillText('Ministry of Continuity', 80, 210);
      ctx.font = '40px Georgia, serif';
      const lines = first
        ? ['We are sorry for your loss.', 'Your relative has been selected to', 'help future generations.', '', 'There is nothing you need to do.', '', 'Only sign.']
        : ['The donor will remain aware.', 'The donor will retain memory, fear', 'and pain, for as long as required.', '', 'The donor may be shown.', 'The donor may be wagered upon.', '', 'The donor may not leave.'];
      lines.forEach((line, i) => ctx.fillText(line, 80, 340 + i * 72));
      if (first) {
        ctx.fillRect(80, h - 220, w - 460, 6);
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 9;
        ctx.beginPath();
        for (let i = 0; i < 60; i++) ctx.lineTo(110 + i * 7, h - 250 + Math.sin(i * 0.9) * 34 - i * 0.6);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#17120d';
        for (const [x, y, l] of [[430, 1010, 420], [80, 1080, 640], [80, 1150, 300], [520, 1150, 300]] as const) ctx.fillRect(x, y, l, 46);
      }
    });
    page.rotation.set(-0.06, turn, 0.03);
  };
  sheet([-0.95, 1.3, -0.35], 0.35, true);
  sheet([0.45, 1.25, 0], -0.08, false);
  return { scene };
}

async function vaultSet(): Promise<BuiltSet> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b18);
  scene.fog = new THREE.FogExp2(0x070b18, 0.045);
  lights(scene, 0x7aa2e8, 0x0c1222, 0.9, 0xbcd4ff, 1.3, [2, 7, 4]);
  box(scene, [9, 0.2, 40], [0, -0.1, -10], 0x26314a);
  box(scene, [0.12, 0.02, 40], [-0.95, 0.01, -10], 0x22d3ee, 0.8);
  box(scene, [0.12, 0.02, 40], [0.95, 0.01, -10], 0x22d3ee, 0.8);
  const { root } = await loadAnimatedPrefab('/game/props/trial/rack.glb');
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  const scale = 2.9 / Math.max(size.y, 0.01);
  for (let i = 0; i < 9; i++)
    for (const side of [-1, 1]) {
      const rack = root.clone(true);
      rack.scale.multiplyScalar(scale);
      rack.position.set(side * 2.1, 0, 3 - i * 2.1);
      rack.rotation.y = -side * (Math.PI / 2);
      scene.add(rack);
    }
  // One slot of the many, close up at the end of the aisle.
  box(scene, [1.1, 2.6, 0.7], [0, 1.3, -3.6], 0x1b2438);
  box(scene, [0.9, 0.7, 0.1], [0, 1.45, -3.22], 0x0b1120);
  const part = chip(scene, 0.34, [0, 1.45, -3.1]);
  part.root.rotation.x = Math.PI / 2;
  const leds = Array.from({ length: 14 }, (_, i) => box(scene, [0.05, 0.05, 0.03], [-0.4 + (i % 7) * 0.133, i < 7 ? 2.1 : 0.85, -3.23], i % 5 ? 0x22d3ee : 0xef4444, 1.2));
  lamp(scene, [0.5, 2.6, 2.4], 0xbfd4ff, 7, 9);
  const glow = lamp(scene, [0, 1.6, -2.4], 0x22d3ee, 5, 7);
  return {
    scene,
    tick: (t) => {
      leds.forEach((led, i) => (led.visible = Math.sin(t * (2 + (i % 4)) + i * 1.7) > -0.5));
      glow.intensity = 4.5 + Math.sin(t * 3) * 1.2;
    },
  };
}

function boxSet(): BuiltSet {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14060f);
  lights(scene, 0xe8a9c0, 0x2a0d18, 0.75, 0xffd9a0, 1.5, [3, 5, 3]);
  box(scene, [11, 0.2, 12], [0, -0.1, 0], 0x6d1530);
  box(scene, [0.3, 5, 12], [-4.6, 2.5, 0], 0x4a0f24);
  box(scene, [0.3, 5, 12], [4.6, 2.5, 0], 0x4a0f24);
  box(scene, [11, 5, 0.3], [0, 2.5, 6], 0x4a0f24);
  box(scene, [11, 6, 0.3], [0, 2.4, -6], 0x1b0a14);
  // Curtains and gold.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) box(scene, [0.34, 5, 0.34], [s * (3.35 + i * 0.32), 2.5, -4.9 + (i % 2) * 0.16], i % 2 ? 0x9d174d : 0x831843);
    box(scene, [0.12, 5, 0.3], [s * 4.4, 2.5, 1.5], 0xd4a017);
  }
  box(scene, [9, 0.12, 0.16], [0, 1.02, -0.3], 0xd4a017);
  for (let i = -8; i <= 8; i++) box(scene, [0.06, 1, 0.06], [i * 0.52, 0.5, -0.3], 0xb8860b);
  for (const x of [-2, 0.4, 2.4]) {
    box(scene, [0.9, 0.5, 0.8], [x, 0.25, 2], 0x7f1d1d);
    box(scene, [0.9, 0.7, 0.2], [x, 0.8, 2.35], 0x991b1b);
  }
  picture(scene, 6.4, 3.6, [0, 2.45, -5.7], 0.95, (ctx, w, h) => {
    ctx.fillStyle = '#0b1530';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#16264f';
    ctx.beginPath();
    ctx.moveTo(w * 0.3, h);
    ctx.lineTo(w * 0.47, h * 0.42);
    ctx.lineTo(w * 0.53, h * 0.42);
    ctx.lineTo(w * 0.72, h);
    ctx.fill();
    // The runner, seen from the drone.
    ctx.strokeStyle = '#2f6bff';
    ctx.lineCap = 'round';
    ctx.lineWidth = 40;
    const limb = (...p: number[]) => {
      ctx.beginPath();
      for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
      ctx.stroke();
    };
    limb(512, 270, 505, 360);
    ctx.lineWidth = 24;
    limb(505, 360, 550, 410, 530, 470);
    limb(505, 360, 465, 400, 430, 385);
    limb(512, 285, 565, 320, 590, 285);
    limb(512, 285, 462, 320, 470, 360);
    ctx.fillStyle = '#2f6bff';
    ctx.beginPath();
    ctx.arc(520, 215, 42, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(28, 26, 104, 44);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText('LIVE', 42, 59);
    ctx.fillText('RUNNER 8812', 150, 59);
    ctx.font = 'bold 34px sans-serif';
    ['FINISHES   9.4', 'CAUGHT   3.0', 'FALLS   1.6'].forEach((line, i) => {
      ctx.fillStyle = ['#166534', '#a16207', '#991b1b'][i]!;
      ctx.fillRect(w - 300, 150 + i * 84, 272, 64);
      ctx.fillStyle = '#fff';
      ctx.fillText(line, w - 284, 194 + i * 84);
    });
  });
  const flicker = lamp(scene, [0, 2.4, -3.6], 0x7ea6ff, 9, 10);
  lamp(scene, [0, 3.2, 3], 0xffb566, 5, 8);
  return { scene, tick: (t) => (flicker.intensity = 8 + Math.sin(t * 7) * 0.8 + Math.sin(t * 3.1) * 1.2) };
}

async function mapSet(command: string): Promise<BuiltSet> {
  const scene = new THREE.Scene();
  const rig = lights(scene, 0x9fb7e0, 0x2a2438, 0.9, 0xfff1dc, 2.4, [6, 10, 8]);
  const doc = READY_MAPS.find((m) => m.command === command)!.create();
  if (doc.environment) applyAuthoredEnvironment(scene, doc.environment, { lights: rig, maxFogDensity: 0.014 });
  const overlay = new CustomMapOverlay(scene);
  await overlay.load(doc);
  return { scene, dispose: () => overlay.destroy() };
}

export async function buildSet(name: StorySet): Promise<BuiltSet> {
  const map = MAPS[name];
  if (map) return mapSet(map);
  if (name === 'vault') return vaultSet();
  return { chip: chipSet, home: homeSet, office: officeSet, page: pageSet, box: boxSet }[name as 'chip' | 'home' | 'office' | 'page' | 'box']();
}
