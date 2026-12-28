/**
 * What stands round a map and inside its walls: window walls, the towers the Viewers
 * watch from, and broken stone drifting in the dark.
 */
import type { EditorEntity } from '../map-document';
import type { Kit, Tex, Vec3 } from './training-kit';

/** An opening in a wall. `at` is measured from the middle of the wall. No sill makes it a doorway. */
export interface Gap {
  at: number;
  width: number;
  sill?: number;
  /** Height of the opening's top; the wall goes on above it. */
  head?: number;
}

const THICK = 0.35;

/** A block in a plain colour. */
export const solid = (kit: Kit, name: string, pos: Vec3, size: Vec3, color: string, extra: Partial<EditorEntity> = {}) =>
  kit.box(name, pos, size, 'grey', { color, ...extra });

/** A straight wall along x or z, centred on (x, z), with openings cut into it. */
export const wall = (kit: Kit, name: string, axis: 'x' | 'z', x: number, z: number, length: number, height: number, color: string, gaps: Gap[] = [], base = 0, thick = THICK) => {
  const piece = (from: number, to: number, low: number, high: number) => {
    if (to - from < 0.05 || high - low < 0.05) return;
    const mid = (from + to) / 2;
    solid(kit, name, axis === 'x' ? [x + mid, base + low, z] : [x, base + low, z + mid], axis === 'x' ? [to - from, high - low, thick] : [thick, high - low, to - from], color);
  };
  let at = -length / 2;
  for (const g of [...gaps].sort((a, b) => a.at - b.at)) {
    piece(at, g.at - g.width / 2, 0, height);
    piece(g.at - g.width / 2, g.at + g.width / 2, 0, g.sill ?? 0);
    piece(g.at - g.width / 2, g.at + g.width / 2, g.head ?? height, height);
    at = g.at + g.width / 2;
  }
  piece(at, length / 2, 0, height);
};

const LOOSE = { solid: false, collideMaterial: 'walkthrough' as const };

/** A wall with window openings, running along x or z. Shoot through it, or vault the sill. */
export function windowWall(kit: Kit, x: number, z: number, length: number, axis: 'x' | 'z', tex: Tex = 'white', height = 3.2, base = 0) {
  const bays = Math.max(1, Math.round(length / 2.2));
  const step = length / bays;
  const along = (offset: number, y: number): Vec3 => (axis === 'x' ? [x + offset, base + y, z] : [x, base + y, z + offset]);
  const size = (run: number, h: number, thick = 0.4): Vec3 => (axis === 'x' ? [run, h, thick] : [thick, h, run]);
  for (let i = 0; i <= bays; i += 1) kit.box('Wall pier', along(-length / 2 + i * step, 0), size(0.5, height, 0.5), tex);
  kit.box('Window sill', along(0, 0), size(length, 1), tex);
  kit.box('Window lintel', along(0, height - 0.55), size(length, 0.55), tex);
  kit.box('Coping', along(0, height), size(length + 0.5, 0.12, 0.62), 'dark', LOOSE);
}

/** A lit box on a mast, far above the trial, where the Viewers sit. */
export const viewers = (kit: Kit, x: number, z: number, yaw = 0, base = -8) =>
  kit.prop('water-tower', [x, base, z], yaw, undefined, { ...LOOSE, name: 'Viewers' });

const SHARDS = [['shard-a', [7, 5, 6]], ['shard-b', [4, 6, 4.4]], ['shard-c', [10, 6, 8]]] as const;

/** `out` metres outside a rectangle, in direction `a`. */
const outside = (rx: number, rz: number, a: number, out: number, middle: number): [number, number] => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const edge = 1 / Math.max(Math.abs(c), Math.abs(s));
  return [c * (rx * edge + out), middle + s * (rz * edge + out)];
};

/** Drifting stone all round a map that reaches `rx` across and `rz` along from its middle, with `seats` towers. */
export function darkness(kit: Kit, rx: number, rz: number, seats = 4, middle = 0) {
  for (let i = 0; i < seats; i += 1) {
    const a = ((i + 0.5) / seats) * Math.PI * 2;
    viewers(kit, ...outside(rx, rz, a, 20, middle), (i * 360) / seats);
  }
  const count = Math.round(14 + (rx + rz) / 6);
  for (let i = 0; i < count; i += 1) {
    const a = ((i + ((i * 7) % 5) * 0.12) / count) * Math.PI * 2;
    const [x, z] = outside(rx, rz, a, 14 + ((i * 17) % 30), middle);
    const [name, native] = SHARDS[i % 3]!;
    const grow = 0.6 + ((i * 7) % 5) * 0.2;
    kit.prop(name, [x, -9 + ((i * 11) % 24), z], (i * 53) % 360, native.map((v) => v * grow) as Vec3, {
      ...LOOSE, name: 'Drifting stone', ambient: { bob: 0.8 + (i % 3) * 0.4, periodMs: 9000 + (i % 5) * 1700, phase: (i % 10) / 10 },
    });
  }
}
