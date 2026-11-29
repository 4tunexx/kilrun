/**
 * Measure the true local AABB of GLB models (node transforms applied) without a
 * browser: reads POSITION accessor min/max and walks the scene graph.
 * Usage: node scripts/measure-glb-bounds.mjs [dir] [--json]
 * Exported `measureGlbBounds(buffer)` is reused by tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function mat4Mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function mat4FromTRS(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
function applyPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

export function measureGlbBounds(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a GLB');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const visit = (idx, parent) => {
    const n = gltf.nodes[idx];
    const local = n.matrix ? n.matrix : mat4FromTRS(n.translation, n.rotation, n.scale);
    const world = mat4Mul(parent, local);
    if (n.mesh != null) {
      for (const prim of gltf.meshes[n.mesh].primitives) {
        const acc = gltf.accessors[prim.attributes.POSITION];
        if (!acc?.min || !acc?.max) continue;
        for (const cx of [acc.min[0], acc.max[0]])
          for (const cy of [acc.min[1], acc.max[1]])
            for (const cz of [acc.min[2], acc.max[2]]) {
              const p = applyPoint(world, [cx, cy, cz]);
              for (let i = 0; i < 3; i++) {
                if (p[i] < min[i]) min[i] = p[i];
                if (p[i] > max[i]) max[i] = p[i];
              }
            }
      }
    }
    for (const c of n.children ?? []) visit(c, world);
  };
  const scene = gltf.scenes[gltf.scene ?? 0];
  for (const r of scene.nodes) visit(r, mat4Identity());
  return { size: [0, 1, 2].map((i) => max[i] - min[i]), min, max };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'public/game/prototype/glb';
  const out = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.glb')).sort()) {
    try {
      out[f.replace(/\.glb$/, '')] = measureGlbBounds(fs.readFileSync(path.join(dir, f))).size.map((v) => Math.round(v * 1000) / 1000);
    } catch (e) {
      console.error('skip', f, e.message);
    }
  }
  console.log(JSON.stringify(out, null, 2));
}
