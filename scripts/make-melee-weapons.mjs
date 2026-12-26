/**
 * Writes the low-poly melee weapons as GLB files. Same conventions as the FBX
 * pack: pack units (metres / 0.0017), handle towards -X, up +Y.
 *
 *   node scripts/make-melee-weapons.mjs
 */
import { writeFileSync } from 'node:fs';

const UNIT = 1 / 0.0017;
const OUT = 'public/game/weapons/Weapons/Melee/';
const COLOURS = {
  steel: [0.55, 0.58, 0.62, 0.75, 0.35],
  edge: [0.8, 0.82, 0.85, 0.85, 0.25],
  dark: [0.05, 0.05, 0.06, 0.2, 0.6],
  wood: [0.23, 0.13, 0.06, 0.0, 0.7],
  pale: [0.52, 0.36, 0.18, 0.0, 0.6],
  red: [0.28, 0.035, 0.03, 0.5, 0.45],
};

/** A six-sided solid from two quads (a then b, matching corner order). */
function solid(a, b) {
  const faces = [
    [a[3], a[2], a[1], a[0]],
    [b[0], b[1], b[2], b[3]],
    ...[0, 1, 2, 3].map((i) => [a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]]),
  ];
  const centre = [0, 1, 2].map((k) => [...a, ...b].reduce((s, p) => s + p[k], 0) / 8);
  const tris = [];
  for (const [p, q, r, s] of faces) {
    for (let tri of [[p, q, r], [p, r, s]]) {
      const [u, v, w] = tri;
      const e1 = v.map((x, k) => x - u[k]);
      const e2 = w.map((x, k) => x - u[k]);
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const len = Math.hypot(...n);
      if (len < 1e-9) continue;
      n = n.map((x) => x / len);
      // Every face points away from the middle.
      if (n.reduce((s2, x, k) => s2 + x * (u[k] - centre[k]), 0) < 0) {
        tri = [u, w, v];
        n = n.map((x) => -x);
      }
      tris.push({ tri, n });
    }
  }
  return tris;
}

/** A tapered bar along X: [x, y centre, height, width] at each end. */
const bar = (from, to) => {
  const quad = ([x, y, h, w]) => [[x, y - h / 2, -w / 2], [x, y + h / 2, -w / 2], [x, y + h / 2, w / 2], [x, y - h / 2, w / 2]];
  return solid(quad(from), quad(to));
};

/** A round shaft along X through [x, radius] stations. */
function round(stations, sides = 10) {
  const out = [];
  const at = (x, r, i) => {
    const t = (i / sides) * Math.PI * 2;
    return [x, Math.sin(t) * r, Math.cos(t) * r];
  };
  for (let s = 0; s < stations.length - 1; s++) {
    const [x0, r0] = stations[s];
    const [x1, r1] = stations[s + 1];
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [at(x0, r0, i), at(x0, r0, i + 1), at(x1, r1, i + 1), at(x1, r1, i)];
      for (const tri of [[a, c, b], [a, d, c]]) {
        const e1 = tri[1].map((x, k) => x - tri[0][k]);
        const e2 = tri[2].map((x, k) => x - tri[0][k]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const len = Math.hypot(...n);
        if (len < 1e-9) continue;
        const unit = n.map((x) => x / len);
        const mid = [0, 1, 2].map((k) => (tri[0][k] + tri[1][k] + tri[2][k]) / 3);
        const outward = unit[1] * mid[1] + unit[2] * mid[2] >= 0;
        out.push({ tri: outward ? tri : [tri[0], tri[2], tri[1]], n: outward ? unit : unit.map((x) => -x) });
      }
    }
  }
  // Flat ends.
  for (const [index, sign] of [[0, -1], [stations.length - 1, 1]]) {
    const [x, r] = stations[index];
    for (let i = 0; i < sides; i++) {
      const tri = [[x, 0, 0], at(x, r, i), at(x, r, i + 1)];
      out.push({ tri: sign > 0 ? [tri[0], tri[2], tri[1]] : tri, n: [sign, 0, 0] });
    }
  }
  return out;
}

const WEAPONS = {
  // A fire axe: wooden haft, red head with a bright edge.
  Axe: [
    ['wood', bar([-0.35, 0, 0.045, 0.028], [0.3, 0, 0.038, 0.026])],
    ['dark', bar([-0.355, 0, 0.055, 0.036], [-0.2, 0, 0.05, 0.034])],
    ['red', solid(
      [[0.22, 0.025, -0.022], [0.33, 0.025, -0.022], [0.33, 0.025, 0.022], [0.22, 0.025, 0.022]],
      [[0.19, -0.11, -0.008], [0.36, -0.11, -0.008], [0.36, -0.11, 0.008], [0.19, -0.11, 0.008]]
    )],
    ['edge', solid(
      [[0.19, -0.11, -0.008], [0.36, -0.11, -0.008], [0.36, -0.11, 0.008], [0.19, -0.11, 0.008]],
      [[0.18, -0.14, -0.001], [0.37, -0.14, -0.001], [0.37, -0.14, 0.001], [0.18, -0.14, 0.001]]
    )],
    ['red', bar([0.23, 0.045, 0.04, 0.036], [0.32, 0.045, 0.04, 0.036])],
  ],
  Katana: [
    ['dark', bar([-0.45, 0, 0.034, 0.026], [-0.2, 0, 0.032, 0.026])],
    ['steel', bar([-0.2, 0, 0.085, 0.07], [-0.185, 0, 0.085, 0.07])],
    ['steel', bar([-0.185, 0, 0.036, 0.008], [0.12, 0.008, 0.034, 0.007])],
    ['steel', bar([0.12, 0.008, 0.034, 0.007], [0.4, 0.035, 0.03, 0.006])],
    ['edge', bar([0.4, 0.035, 0.03, 0.006], [0.5, 0.062, 0.002, 0.002])],
  ],
  Bat: [
    ['dark', round([[-0.4, 0.028], [-0.375, 0.028], [-0.37, 0.016], [-0.2, 0.016]])],
    ['pale', round([[-0.2, 0.016], [0.05, 0.022], [0.22, 0.034], [0.38, 0.036], [0.4, 0.026]])],
  ],
  Crowbar: [
    ['dark', bar([-0.33, -0.012, 0.012, 0.03], [-0.26, 0, 0.024, 0.026])],
    ['red', bar([-0.26, 0, 0.024, 0.024], [0.24, 0, 0.024, 0.024])],
    ['red', bar([0.24, 0, 0.024, 0.024], [0.31, -0.025, 0.024, 0.024])],
    ['red', bar([0.31, -0.025, 0.024, 0.024], [0.3, -0.085, 0.022, 0.024])],
    ['dark', bar([0.3, -0.085, 0.022, 0.024], [0.25, -0.11, 0.006, 0.026])],
  ],
};

function glb(parts) {
  const byColour = new Map();
  for (const [colour, tris] of parts) {
    if (!byColour.has(colour)) byColour.set(colour, []);
    byColour.get(colour).push(...tris);
  }
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const primitives = [];
  let offset = 0;
  const add = (values, extra = {}) => {
    const data = Buffer.from(new Float32Array(values).buffer);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, target: 34962 });
    accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count: values.length / 3, type: 'VEC3', ...extra });
    chunks.push(data);
    offset += data.length;
    return accessors.length - 1;
  };
  for (const [colour, tris] of byColour) {
    const positions = tris.flatMap((t) => t.tri.flatMap((p) => p.map((x) => Math.fround(x * UNIT))));
    const bounds = [0, 1, 2].map((k) => positions.filter((_, i) => i % 3 === k));
    const [r, g, b, metallic, rough] = COLOURS[colour];
    materials.push({ name: colour, pbrMetallicRoughness: { baseColorFactor: [r, g, b, 1], metallicFactor: metallic, roughnessFactor: rough } });
    primitives.push({
      attributes: {
        POSITION: add(positions, { min: bounds.map((v) => Math.min(...v)), max: bounds.map((v) => Math.max(...v)) }),
        NORMAL: add(tris.flatMap((t) => [...t.n, ...t.n, ...t.n])),
      },
      material: materials.length - 1,
    });
  }
  const json = {
    asset: { version: '2.0', generator: 'make-melee-weapons' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'weapon' }],
    meshes: [{ primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };
  const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const head = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const body = pad(Buffer.concat(chunks), 0);
  const chunk = (type, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  const rest = Buffer.concat([chunk(0x4e4f534a, head), chunk(0x004e4942, body)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + rest.length, 8);
  return Buffer.concat([header, rest]);
}

for (const [name, parts] of Object.entries(WEAPONS)) {
  writeFileSync(`${OUT}${name}.glb`, glb(parts));
  console.log(`wrote ${OUT}${name}.glb`);
}
