// The trial maps' own low-poly props: dark facets with a line of light, matching the chipped stone.
// Each comes out exactly as big as its entry in PROPS (templates/training-kit.ts) says.
// Run: node scripts/make-trial-props.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const OUT = 'public/game/props/trial';
const MATS = {
  dark: ['#2b323d'], mid: ['#475268'], light: ['#6d7c95'], stone: ['#566379'],
  gold: ['#ffd257', 0.9], red: ['#ff4b3e', 0.9], cyan: ['#6fd8ff', 0.9], green: ['#39e58c', 0.9], warm: ['#ffcf8a', 0.75],
};

/** Same numbers every run. */
let seed = 1;
const rnd = () => {
  seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
  return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296;
};

const model = () => {
  const parts = [];
  const add = (mat, geo, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    g.computeVertexNormals();
    parts.push([mat, g]);
  };
  /** A box with its edges cut off; y is its bottom. */
  const box = (mat, w, h, d, x = 0, y = 0, z = 0, cut = 0.06, turn) => {
    const c = Math.min(cut, w / 3, h / 3, d / 3);
    const pts = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const [a, b, e] = [(sx * w) / 2, (sy * h) / 2, (sz * d) / 2];
      pts.push(new THREE.Vector3(a - sx * c, b, e - 0 * c - sz * c), new THREE.Vector3(a, b - sy * c, e - sz * c), new THREE.Vector3(a - sx * c, b - sy * c, e));
    }
    add(mat, new ConvexGeometry(pts), [x, y + h / 2, z], turn);
  };
  const strip = (mat, w, h, d, x, y, z, turn) => add(mat, new THREE.BoxGeometry(w, h, d), [x, y + h / 2, z], turn);
  const prism = (mat, sides, low, high, h, x = 0, y = 0, z = 0, turn) => add(mat, new THREE.CylinderGeometry(high, low, h, sides), [x, y + h / 2, z], turn);
  /** A broken rock: points thrown on a stretched ball, wrapped. */
  const rock = (mat, w, h, d, x = 0, y = 0, z = 0, points = 22) => {
    const pts = Array.from({ length: points }, () => {
      const v = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      return new THREE.Vector3((v.x * w) / 2, (v.y * h) / 2, (v.z * d) / 2);
    });
    add(mat, new ConvexGeometry(pts), [x, y + h / 2, z]);
  };
  return { parts, add, box, strip, prism, rock };
};

/** A storage module: ribbed hull, a door at each end, one line of light. */
const module_ = (w, h, d) => (m) => {
  m.box('mid', w - 0.12, h - 0.1, d - 0.12, 0, 0.05, 0, 0.14);
  const ribs = Math.max(2, Math.round(w / 1.45));
  for (let i = 0; i <= ribs; i += 1) m.box('dark', 0.16, h, d, -w / 2 + 0.08 + ((w - 0.16) * i) / ribs, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    m.strip('gold', w - 0.5, 0.05, 0.02, 0, h * 0.72, s * (d / 2 - 0.05));
    m.box('light', w * 0.3, h * 0.24, 0.05, w * 0.2, h * 0.3, s * (d / 2 - 0.05), 0.02);
    m.box('dark', 0.05, h * 0.7, d * 0.36, s * (w / 2 - 0.02), h * 0.12, -d * 0.2, 0.02);
    m.box('dark', 0.05, h * 0.7, d * 0.36, s * (w / 2 - 0.02), h * 0.12, d * 0.2, 0.02);
  }
};
const shard = (w, h, d) => (m) => {
  m.rock('stone', w, h * 0.62, d, 0, h * 0.38, 0, 26);
  m.rock('dark', w * 0.7, h * 0.9, d * 0.7, 0, 0, 0, 18);
};

const PROPS = {
  'container-small': [[2.19, 2.13, 2.09], module_(2.19, 2.13, 2.09)],
  'container-long': [[4.36, 2.13, 2.09], module_(4.36, 2.13, 2.09)],
  'container-big': [[8.72, 4.26, 4.18], module_(8.72, 4.26, 4.18)],
  'barrier-concrete': [[2.62, 1.61, 1.2], (m) => {
    m.box('mid', 2.62, 0.5, 1.2, 0, 0, 0, 0.16);
    m.box('stone', 2.4, 1.31, 0.62, 0, 0.3, 0, 0.14);
    for (const s of [-1, 1]) m.strip('gold', 1.7, 0.05, 0.02, 0, 1.12, s * 0.315);
  }],
  'barrier-traffic': [[2.14, 1.71, 1.26], (m) => {
    for (const s of [-1, 1]) {
      m.box('dark', 0.34, 1.71, 0.5, s * 0.9, 0, 0, 0.1);
      m.box('mid', 0.34, 0.3, 1.26, s * 0.9, 0, 0, 0.1);
    }
    for (const y of [0.45, 0.85, 1.25]) m.box('light', 1.6, 0.2, 0.14, 0, y, 0, 0.04);
    m.strip('red', 1.5, 0.06, 0.16, 0, 1.1, 0);
  }],
  drum: [[1.1, 1.7, 1.1], (m) => {
    m.prism('dark', 8, 0.55, 0.5, 0.28, 0, 0);
    m.prism('mid', 8, 0.44, 0.44, 1.2, 0, 0.25);
    for (const y of [0.55, 1.0]) m.prism('red', 8, 0.465, 0.465, 0.12, 0, y);
    m.prism('dark', 8, 0.5, 0.36, 0.2, 0, 1.4);
    m.prism('light', 6, 0.14, 0.1, 0.1, 0, 1.6);
  }],
  tyre: [[3, 0.96, 3], (m) => {
    m.prism('dark', 6, 1.5, 1.42, 0.3, 0, 0);
    m.prism('mid', 6, 1.2, 1.1, 0.5, 0, 0.3);
    m.prism('cyan', 6, 1.0, 1.0, 0.06, 0, 0.78);
    m.prism('light', 6, 0.7, 0.6, 0.18, 0, 0.78);
  }],
  pallet: [[1.79, 0.28, 2.43], (m) => {
    m.box('dark', 1.79, 0.14, 2.43, 0, 0, 0, 0.05);
    for (let i = 0; i < 5; i += 1) m.box('mid', 1.7, 0.16, 0.36, 0, 0.12, -0.96 + i * 0.48, 0.04);
  }],
  crate: [[1, 1, 1], (m) => {
    m.box('mid', 0.92, 0.94, 0.92, 0, 0.03, 0, 0.08);
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.box('dark', 0.2, 1, 0.2, x * 0.4, 0, z * 0.4, 0.05);
    for (const s of [-1, 1]) {
      m.strip('gold', 0.52, 0.04, 0.02, 0, 0.68, s * 0.465);
      m.strip('gold', 0.02, 0.04, 0.52, s * 0.465, 0.68, 0);
      m.box('light', 0.3, 0.22, 0.04, 0, 0.3, s * 0.46, 0.02);
      m.box('light', 0.04, 0.22, 0.3, s * 0.46, 0.3, 0, 0.02);
    }
  }],
  // Where the Viewers sit: a lit box on a mast, far above the trial.
  'water-tower': [[12.84, 27.43, 12.84], (m) => {
    m.prism('dark', 6, 2.2, 1.1, 20, 0, 0);
    m.prism('mid', 6, 3, 6.42, 2.4, 0, 19);
    m.prism('warm', 6, 6, 6, 2.6, 0, 21.4);
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      m.box('dark', 0.5, 3, 0.5, Math.sin(a - Math.PI / 6) * 6, 21.2, Math.cos(a - Math.PI / 6) * 6, 0.1);
    }
    m.prism('dark', 6, 6.42, 5, 1.4, 0, 24);
    m.prism('mid', 6, 0.5, 0.1, 2.03, 0, 25.4);
  }],
  sandbags: [[1.15, 2.07, 6.45], (m) => {
    seed = 77;
    for (let i = 0; i < 5; i += 1) m.rock(i % 2 ? 'mid' : 'stone', 1.15, 1.5 + rnd() * 0.57, 1.9, 0, 0, -2.4 + i * 1.2, 24);
    m.box('dark', 1.05, 0.5, 6.3, 0, 0, 0, 0.16);
  }],
  'weapon-crate-long': [[1.02, 0.39, 0.71], (m) => {
    m.box('dark', 1.02, 0.24, 0.71, 0, 0, 0, 0.05);
    m.strip('gold', 0.96, 0.03, 0.66, 0, 0.225, 0);
    m.box('mid', 1.0, 0.145, 0.69, 0, 0.245, 0, 0.05);
    for (const s of [-1, 1]) m.box('light', 0.12, 0.16, 0.06, s * 0.3, 0.15, 0.335, 0.02);
    m.box('light', 0.3, 0.03, 0.12, 0, 0.36, 0, 0.01);
  }],
  // The Prisma racks: every light is somebody.
  rack: [[1.4, 3.2, 0.9], (m) => {
    seed = 5;
    m.box('dark', 1.4, 3.2, 0.9, 0, 0, 0, 0.12);
    for (let y = 0; y < 7; y += 1) for (const s of [-1, 1]) {
      m.box('mid', 1.08, 0.3, 0.06, 0, 0.3 + y * 0.39, s * 0.43, 0.02);
      for (let k = 0; k < 4; k += 1) if (rnd() > 0.35) m.strip(rnd() > 0.85 ? 'red' : 'cyan', 0.1, 0.05, 0.02, -0.36 + k * 0.2, 0.42 + y * 0.39, s * 0.455);
    }
  }],
  beacon: [[0.7, 1.3, 0.7], (m) => {
    m.prism('dark', 6, 0.35, 0.28, 0.24, 0, 0);
    m.prism('gold', 6, 0.12, 0.2, 0.62, 0, 0.3);
    for (let i = 0; i < 3; i += 1) m.box('mid', 0.08, 0.86, 0.08, Math.sin((i * Math.PI * 2) / 3) * 0.24, 0.2, Math.cos((i * Math.PI * 2) / 3) * 0.24, 0.02);
    m.prism('dark', 6, 0.3, 0.16, 0.24, 0, 1.06);
  }],
  spikes: [[2, 0.95, 2], (m) => {
    seed = 9;
    m.box('dark', 2, 0.12, 2, 0, 0, 0, 0.04);
    for (let i = 0; i < 5; i += 1) for (let j = 0; j < 5; j += 1) {
      const h = 0.55 + rnd() * 0.28;
      m.prism('gold', 4, 0.13, 0, h, -0.76 + i * 0.38 + (rnd() - 0.5) * 0.08, 0.12, -0.76 + j * 0.38 + (rnd() - 0.5) * 0.08);
    }
  }],
  // A doorway of light, as in the title art.
  gate: [[5, 4.6, 1.4], (m) => {
    for (const s of [-1, 1]) {
      m.box('mid', 0.9, 4.1, 1.4, s * 2.05, 0, 0, 0.18);
      m.strip('gold', 0.06, 3.4, 0.9, s * 1.58, 0.1, 0);
    }
    m.box('stone', 5, 0.95, 1.4, 0, 3.65, 0, 0.2);
    m.strip('gold', 3.1, 0.06, 0.9, 0, 3.6, 0);
  }],
  'shard-a': [[7, 5, 6], (m) => { seed = 21; shard(7, 5, 6)(m); }],
  'shard-b': [[4, 6, 4.4], (m) => { seed = 34; shard(4, 6, 4.4)(m); }],
  'shard-c': [[10, 6, 8], (m) => { seed = 55; shard(10, 6, 8)(m); }],
};

function write(name, target, build) {
  const m = model();
  build(m);
  const box = new THREE.Box3();
  for (const [, g] of m.parts) box.union(new THREE.Box3().setFromBufferAttribute(g.getAttribute('position')));
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const fit = new THREE.Matrix4().makeScale(target[0] / size.x, target[1] / size.y, target[2] / size.z).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  const byMat = new Map();
  for (const [mat, g] of m.parts) byMat.set(mat, [...(byMat.get(mat) ?? []), g.applyMatrix4(fit)]);

  const json = { asset: { version: '2.0', generator: 'make-trial-props' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }], meshes: [{ name, primitives: [] }], materials: [], accessors: [], bufferViews: [] };
  const chunks = [];
  let length = 0;
  const accessor = (data, extra = {}) => {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count: data.length / 3, type: 'VEC3', ...extra });
    chunks.push(bytes);
    length += bytes.length;
    return json.accessors.length - 1;
  };
  for (const [mat, list] of byMat) {
    const [hex, light = 0] = MATS[mat];
    const color = new THREE.Color(hex).toArray();
    const join = (key) => new Float32Array(list.flatMap((g) => Array.from(g.getAttribute(key).array)));
    const position = join('position');
    const b = new THREE.Box3().setFromArray(position);
    json.materials.push({
      name: mat,
      pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: light ? 0 : 0.15, roughnessFactor: 0.7 },
      ...(light ? { emissiveFactor: color.map((c) => Math.min(1, c * light)) } : {}),
    });
    json.meshes[0].primitives.push({ attributes: { POSITION: accessor(position, { min: b.min.toArray(), max: b.max.toArray() }), NORMAL: accessor(join('normal')) }, material: json.materials.length - 1 });
  }
  json.buffers = [{ byteLength: length }];
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  [0x46546c67, 2, 28 + text.length + length, text.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(length, 0);
  bin.writeUInt32LE(0x004e4942, 4);
  writeFileSync(`${OUT}/${name}.glb`, Buffer.concat([head, text, bin, ...chunks]));
  return Math.round(length / 1024);
}

mkdirSync(OUT, { recursive: true });
for (const [name, [size, build]] of Object.entries(PROPS)) console.log(name, size.join(' x '), `${write(name, size, build)} KB`);
writeFileSync(`${OUT}/CREDITS.txt`, 'Made for Kilrun by scripts/make-trial-props.mjs.\n');
