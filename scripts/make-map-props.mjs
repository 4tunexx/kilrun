// Cuts single props for the training maps out of public/game/Map-assets, sets each
// one's origin at the middle of its base and repaints it in the maps' palette.
// Run: node scripts/make-map-props.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import * as THREE from 'three';

const OUT = 'public/game/props/training';
const ROOMS = 'public/game/Map-assets/source/rooms_pack.glb';
const CRATES = 'public/game/Map-assets/free_pack_-_weapon_crate.glb';

/** Flat colours of the rooms pack → the maps' greys, one steel blue and a muted wood. */
const PALETTE = {
  RED: '#4d6178', ORANGE: '#8a919c', YELLOW: '#c6ccd4', BLUE: '#3d566e',
  WOOD: '#8f7d63', 'WHITE-EF': '#b3b6b8', 'DARK-2': '#20252e', DARK: '#323945', 'D-W-50': '#777f8b',
};

/** file name → [source, node name] */
const PROPS = {
  'container-small': [ROOMS, 'Container_Small.001'],
  'container-long': [ROOMS, 'Container_Long.001'],
  'container-big': [ROOMS, 83],
  'barrier-concrete': [ROOMS, 79],
  'barrier-traffic': [ROOMS, 2],
  drum: [ROOMS, 42],
  tyre: [ROOMS, 35],
  pallet: [ROOMS, 30],
  crate: [ROOMS, 64],
  'water-tower': [ROOMS, 3],
  sandbags: [ROOMS, 45],
  'weapon-crate-long': [CRATES, 'SM_WeaponCrate_03'],
};

function readGlb(path) {
  const buf = readFileSync(path);
  const jsonLength = buf.readUInt32LE(12);
  return { json: JSON.parse(buf.subarray(20, 20 + jsonLength)), bin: buf.subarray(28 + jsonLength) };
}

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPES = { 5121: [Uint8Array, 'readUInt8'], 5123: [Uint16Array, 'readUInt16LE'], 5125: [Uint32Array, 'readUInt32LE'], 5126: [Float32Array, 'readFloatLE'] };

function readAccessor({ json, bin }, index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const [Array_, read] = TYPES[a.componentType];
  const size = SIZES[a.type];
  const stride = view.byteStride ?? size * Array_.BYTES_PER_ELEMENT;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Array_(a.count * size);
  for (let i = 0; i < a.count; i += 1) {
    for (let c = 0; c < size; c += 1) out[i * size + c] = bin[read](start + i * stride + c * Array_.BYTES_PER_ELEMENT);
  }
  return out;
}

/** World-space triangles of one node's subtree, grouped by material. */
function collect(glb, root) {
  const { json } = glb;
  const parent = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const local = (n) =>
    n.matrix
      ? new THREE.Matrix4().fromArray(n.matrix)
      : new THREE.Matrix4().compose(
          new THREE.Vector3(...(n.translation ?? [0, 0, 0])),
          new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])),
          new THREE.Vector3(...(n.scale ?? [1, 1, 1]))
        );
  const world = (i) => (parent.has(i) ? world(parent.get(i)).multiply(local(json.nodes[i])) : local(json.nodes[i]));
  const groups = new Map();
  const walk = (i) => {
    const node = json.nodes[i];
    if (node.mesh != null) {
      const matrix = world(i);
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
      for (const prim of json.meshes[node.mesh].primitives) {
        const group = groups.get(prim.material) ?? { position: [], normal: [], uv: [], index: [] };
        groups.set(prim.material, group);
        const base = group.position.length / 3;
        const position = readAccessor(glb, prim.attributes.POSITION);
        const normal = readAccessor(glb, prim.attributes.NORMAL);
        const uv = prim.attributes.TEXCOORD_0 != null ? readAccessor(glb, prim.attributes.TEXCOORD_0) : null;
        const v = new THREE.Vector3();
        for (let k = 0; k < position.length; k += 3) {
          group.position.push(...v.fromArray(position, k).applyMatrix4(matrix).toArray());
          group.normal.push(...v.fromArray(normal, k).applyMatrix3(normalMatrix).normalize().toArray());
          if (uv) group.uv.push(uv[(k / 3) * 2], uv[(k / 3) * 2 + 1]);
        }
        const count = position.length / 3;
        const index = prim.indices != null ? readAccessor(glb, prim.indices) : Array.from({ length: count }, (_, k) => k);
        for (const k of index) group.index.push(base + k);
      }
    }
    (node.children ?? []).forEach(walk);
  };
  walk(root);
  return groups;
}

async function writeProp(name, [source, ref]) {
  const glb = readGlb(source);
  const root = typeof ref === 'number' ? glb.json.scenes[0].nodes[ref] : glb.json.nodes.findIndex((n) => n.name === ref);
  if (root == null || root < 0) throw new Error(`${name}: no node ${ref}`);
  const groups = collect(glb, root);

  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const g of groups.values()) for (let k = 0; k < g.position.length; k += 3) box.expandByPoint(p.fromArray(g.position, k));
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  const chunks = [];
  let length = 0;
  const json = { asset: { version: '2.0', generator: 'make-map-props' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }], meshes: [{ primitives: [] }], materials: [], accessors: [], bufferViews: [] };
  const view = (data) => {
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.byteLength });
    const pad = (4 - (data.byteLength % 4)) % 4;
    chunks.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength), Buffer.alloc(pad));
    length += data.byteLength + pad;
    return json.bufferViews.length - 1;
  };
  const accessor = (data, type, componentType, extra = {}) => {
    json.accessors.push({ bufferView: view(data), componentType, count: data.length / SIZES[type], type, ...extra });
    return json.accessors.length - 1;
  };

  let imageView = null;
  for (const [materialIndex, g] of groups) {
    for (let k = 0; k < g.position.length; k += 3) {
      g.position[k] -= center.x;
      g.position[k + 1] -= box.min.y;
      g.position[k + 2] -= center.z;
    }
    const src = glb.json.materials[materialIndex];
    const texture = src.pbrMetallicRoughness?.baseColorTexture;
    const material = { name: src.name, doubleSided: src.doubleSided, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.85 } };
    if (texture && source === CRATES) {
      if (imageView == null) {
        const image = glb.json.images[glb.json.textures[texture.index].source];
        const bv = glb.json.bufferViews[image.bufferView];
        const bytes = glb.bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
        imageView = view(new Uint8Array(await sharp(bytes).resize(512, 512, { fit: 'inside' }).png().toBuffer()));
        json.images = [{ bufferView: imageView, mimeType: 'image/png' }];
        json.textures = [{ source: 0 }];
      }
      material.pbrMetallicRoughness.baseColorTexture = { index: 0 };
    } else {
      const hex = PALETTE[src.name.replace(/\.\d+$/, '')];
      const color = hex ? new THREE.Color(hex).toArray() : (src.pbrMetallicRoughness?.baseColorFactor ?? [0.5, 0.5, 0.5]).slice(0, 3);
      material.pbrMetallicRoughness.baseColorFactor = [...color, 1];
    }
    const bounds = new THREE.Box3();
    const positions = new Float32Array(g.position);
    for (let k = 0; k < positions.length; k += 3) bounds.expandByPoint(p.fromArray(positions, k));
    const attributes = {
      POSITION: accessor(positions, 'VEC3', 5126, { min: bounds.min.toArray(), max: bounds.max.toArray() }),
      NORMAL: accessor(new Float32Array(g.normal), 'VEC3', 5126),
    };
    if (material.pbrMetallicRoughness.baseColorTexture) attributes.TEXCOORD_0 = accessor(new Float32Array(g.uv), 'VEC2', 5126);
    json.materials.push(material);
    json.meshes[0].primitives.push({ attributes, indices: accessor(new Uint32Array(g.index), 'SCALAR', 5125), material: json.materials.length - 1 });
  }

  json.buffers = [{ byteLength: length }];
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  writeFileSync(`${OUT}/${name}.glb`, Buffer.concat([head, text, binHead, ...chunks]));
  return size.toArray().map((v) => Math.round(v * 100) / 100);
}

mkdirSync(OUT, { recursive: true });
for (const [name, spec] of Object.entries(PROPS)) console.log(`'${name}':`, JSON.stringify(await writeProp(name, spec)) + ',');
writeFileSync(
  `${OUT}/CREDITS.txt`,
  'weapon-crate*.glb: "Free Pack - Weapon Crate" by PolyOne Studio (https://sketchfab.com/polyone), CC-BY-4.0.\nhttps://sketchfab.com/3d-models/free-pack-weapon-crate-456c961cee2240ba99deccfdf97e1bcb\nOther pieces: cut from rooms_pack.glb (no author or licence recorded in the file).\n'
);
