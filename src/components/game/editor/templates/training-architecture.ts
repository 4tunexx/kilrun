/**
 * The buildings of the training maps: walls with windows, lofts with a floor to
 * fight from, tower cranes and the skyline that rises out of the void.
 */
import { VOID_DEPTH, type Kit, type Tex, type Vec3 } from './training-kit';

/** A plain painted box: scenery detail with no light of its own. */
const paint = (kit: Kit, name: string, pos: Vec3, size: Vec3, color: string, yaw = 0) =>
  kit.box(name, pos, size, 'white', {
    rotation: [0, yaw, 0],
    textureUrl: undefined,
    textureWorldScale: undefined,
    color,
    solid: false,
    collideMaterial: 'walkthrough',
  });

/** A wall with window openings, running along x or z. Shoot through it, or vault the sill. */
export function windowWall(kit: Kit, x: number, z: number, length: number, axis: 'x' | 'z', tex: Tex = 'white', height = 3.2, base = 0) {
  const bays = Math.max(1, Math.round(length / 2.2));
  const step = length / bays;
  const along = (offset: number, y: number): Vec3 => (axis === 'x' ? [x + offset, base + y, z] : [x, base + y, z + offset]);
  const size = (run: number, h: number, thick = 0.4): Vec3 => (axis === 'x' ? [run, h, thick] : [thick, h, run]);
  for (let i = 0; i <= bays; i += 1) kit.box('Wall pier', along(-length / 2 + i * step, 0), size(0.5, height, 0.5), tex);
  kit.box('Window sill', along(0, 0), size(length, 1), tex);
  kit.box('Window lintel', along(0, height - 0.55), size(length, 0.55), tex);
  paint(kit, 'Coping', along(0, height), size(length + 0.5, 0.12, 0.62), '#3a3d42');
}

/**
 * Two storeys: an open ground floor between pillars and an upper floor reached
 * by stairs from the `side` given, with a waist-high parapet round the far edges.
 */
export function loft(kit: Kit, x: number, z: number, side: '+x' | '-x', w = 8, d = 6) {
  const top = 2.8;
  const dir = side === '+x' ? 1 : -1;
  kit.floor('Loft floor', x, z, w, d, 'grey', top);
  for (const dx of [-w / 2 + 0.3, w / 2 - 0.3]) {
    for (const dz of [-d / 2 + 0.3, d / 2 - 0.3]) kit.box('Loft pillar', [x + dx, 0, z + dz], [0.6, top - 0.5, 0.6], 'dark');
  }
  // Ground floor: a windowed back wall, open on the other three sides.
  windowWall(kit, x + dir * (w / 2 - 0.2), z, d - 1.2, 'z', 'brick', top - 0.5);
  kit.stairs('Loft stairs', x - dir * (w / 2 + 8 * 0.6), z, side, 3, 8, 'grey');
  kit.box('Parapet', [x + dir * (w / 2 - 0.15), top, z], [0.3, 1, d], 'brick');
  for (const dz of [-d / 2 + 0.15, d / 2 - 0.15]) kit.box('Parapet', [x + dir * (w / 4), top, z + dz], [w / 2, 1, 0.3], 'brick');
  paint(kit, 'Floor edge', [x, top - 0.58, z - d / 2 - 0.02], [w, 0.1, 0.06], '#b59a52');
  paint(kit, 'Floor edge', [x, top - 0.58, z + d / 2 + 0.02], [w, 0.1, 0.06], '#b59a52');
}

/** A tower crane standing in the void, its jib swinging slowly round the mast. */
export function crane(kit: Kit, x: number, z: number, height: number, yaw: number, spin = 2) {
  const steel = '#9a8448';
  paint(kit, 'Crane mast', [x, -VOID_DEPTH, z], [1.1, VOID_DEPTH + height, 1.1], steel);
  const rad = (yaw * Math.PI) / 180;
  /** A part `reach` metres out along the jib, turning with it. */
  const part = (name: string, reach: number, y: number, size: Vec3, color: string) => {
    const piece = paint(kit, name, [x + reach * Math.cos(rad), y, z - reach * Math.sin(rad)], size, color, yaw);
    piece.ambient = { spin, pivot: [x, z] };
  };
  part('Crane jib', 7, height, [19, 0.55, 0.55], steel);
  part('Crane counterweight', -4, height - 0.5, [2.4, 1.5, 1.4], '#3a3d42');
  part('Crane cable', 14, height - 6, [0.07, 6, 0.07], '#22252a');
  part('Crane load', 14, height - 7.2, [2.6, 1.2, 1.4], '#6d4a3c');
  part('Crane cab', 0.9, height - 1.2, [1.5, 1.2, 1.3], '#c3c6c8');
}

/** One building of the skyline: a block with rows of windows, a few of them lit. */
function tower(kit: Kit, x: number, z: number, w: number, d: number, top: number, i: number) {
  kit.box('Skyline block', [x, -VOID_DEPTH, z], [w, VOID_DEPTH + top, d], i % 3 === 0 ? 'brick' : 'dark', {
    solid: false,
    collideMaterial: 'walkthrough',
  });
  paint(kit, 'Skyline roof', [x, top, z], [w + 0.4, 0.3, d + 0.4], '#2c2f34');
  for (let row = 0; row < 3; row += 1) {
    const y = top - 1.6 - row * 2.4;
    const lit = (i + row) % 4 === 0;
    paint(kit, 'Skyline windows', [x, y, z], [w + 0.06, 0.8, d + 0.06], lit ? '#a8966f' : '#1b2129');
  }
}

/** Buildings all round a `halfX` × `halfZ` map, `gap` metres out from its edge. */
export function skyline(kit: Kit, halfX: number, halfZ: number, gap = 14) {
  let i = 0;
  const place = (x: number, z: number) => {
    i += 1;
    tower(kit, x, z, 6 + (i % 3) * 2.5, 6 + ((i + 1) % 3) * 2.5, 3 + ((i * 7) % 11), i);
  };
  const stepX = Math.max(14, halfX / 2);
  const stepZ = Math.max(14, halfZ / 3);
  for (let x = -halfX; x <= halfX + 0.1; x += stepX) {
    place(x, -halfZ - gap - (i % 3) * 3);
    place(x, halfZ + gap + (i % 3) * 3);
  }
  for (let z = -halfZ + stepZ / 2; z <= halfZ - stepZ / 2 + 0.1; z += stepZ) {
    place(-halfX - gap - (i % 3) * 3, z);
    place(halfX + gap + (i % 3) * 3, z);
  }
}
