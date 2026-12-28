/**
 * Pieces for the trial courses: chipped platforms at any angle, ramps, the line of
 * light runners follow, wall-run panels, saws and spikes, and the Programme around
 * them. Editor space as in training-kit; `yaw` is in degrees, and 0 faces +z.
 */
import { digKit } from './dig-kit';
import { turned, type Kit, type Vec3 } from './training-kit';
import { ENERGY, LINE, SAW, STONE } from './trial-style';
import type { EditorEntity } from '../map-document';

const LIP = 0.8;

interface Shape {
  base?: number;
  yaw?: number;
  color?: string;
}

export function trialKit(kit: Kit) {
  const { box, prop, neon, add } = kit;

  const stone = (name: string, primitive: 'slab' | 'hex' | 'ramp' | 'box', pos: Vec3, size: Vec3, color: string, yaw = 0, extra: Partial<EditorEntity> = {}) =>
    box(name, pos, size, 'grey', { primitive, collisionSize: size, scale: [1, 1, 1], color, rotation: [0, yaw, 0], ...extra });

  /** A block of stone `w` across and `d` deep, walked on at `top`. */
  const slab = (name: string, x: number, z: number, w: number, d: number, top: number, { base = 0, yaw = 0, color = STONE.block }: Shape = {}) =>
    stone(name, 'slab', [x, base, z], [w, top - base, d], color, yaw);

  /** Six sides, `r` from middle to corner. Two sides face along `yaw` + 90. */
  const hex = (name: string, x: number, z: number, r: number, top: number, { base = 0, yaw = 0, color = STONE.block }: Shape = {}) =>
    stone(name, 'hex', [x, base, z], [r * 2, top - base, r * 2], color, yaw);

  /** A slope climbing `rise` metres over `length`, uphill towards `yaw`. */
  const ramp = (name: string, x: number, z: number, yaw: number, width: number, length: number, rise: number, base = 0) => {
    // The last stretch is a flat lip: nobody steps onto a tall block that stands even a hand higher.
    const slope = length - LIP;
    const [rx, rz] = turned(x, z, yaw, 0, -LIP / 2);
    stone(name, 'ramp', [rx, base, rz], [width, rise, slope], STONE.path, yaw);
    const [ex, ez] = turned(x, z, yaw, 0, slope / 2);
    stone(`${name} lip`, 'box', [ex, base + rise - 0.3, ez], [width, 0.3, LIP], STONE.path, yaw);
    // Lit edges, laid along the slope.
    const tilt = (Math.atan2(rise, slope) * 180) / Math.PI;
    for (const s of [-1, 1]) {
      const [lx, lz] = turned(x, z, yaw, s * (width / 2 - 0.12), -LIP / 2);
      const edge = neon(`${name} light`, [lx, base + rise / 2 + 0.01, lz], [0.08, 0.03, Math.hypot(rise, slope) - 0.5], LINE);
      edge.rotation = [-tilt, yaw, 0];
    }
  };

  /** The line of light on the ground, corner to corner. */
  const line = (points: Vec3[], color: string = LINE) => {
    points.slice(1).forEach(([x, y, z], i) => {
      const [px, , pz] = points[i]!;
      const length = Math.hypot(x - px, z - pz);
      neon('Runner line', [(x + px) / 2, y + 0.005, (z + pz) / 2], [0.12, 0.025, length + 0.12], color, (Math.atan2(x - px, z - pz) * 180) / Math.PI);
    });
  };

  /** A sheet of light to run along: solid, `length` along `yaw`. */
  const panel = (name: string, x: number, z: number, yaw: number, length: number, height: number, base = 0, color: string = ENERGY) => {
    box(name, [x, base, z], [0.16, height, length], 'white', { rotation: [0, yaw, 0], textureUrl: undefined, textureWorldScale: undefined, color, opacity: 0.34 });
    neon(`${name} rim`, [x, base + height, z], [0.2, 0.08, length], color, yaw);
    for (const s of [-1, 1]) {
      const [px, pz] = turned(x, z, yaw, 0, s * (length / 2 + 0.12));
      slab(`${name} post`, px, pz, 0.36, 0.36, base + height + 0.2, { base, yaw, color: STONE.deep });
    }
  };

  /** Two posts and a lintel round a lit opening. */
  const gateway = (name: string, x: number, z: number, yaw: number, width: number, base = 0, color: string = LINE) => {
    for (const s of [-1, 1]) {
      const [px, pz] = turned(x, z, yaw, s * (width / 2 + 0.5), 0);
      slab(`${name} post`, px, pz, 1, 1.3, base + 3.6, { base, yaw, color: STONE.wall });
      const [lx, lz] = turned(x, z, yaw, s * (width / 2 - 0.02), 0);
      neon(`${name} light`, [lx, base + 0.1, lz], [0.06, 3.3, 0.7], color, yaw);
    }
    slab(`${name} lintel`, x, z, width + 2.4, 1.5, base + 4.5, { base: base + 3.6, yaw, color: STONE.wall });
  };

  /** An upright saw standing half out of a slot. It hurts; it does not block. */
  const saw = (name: string, x: number, z: number, yaw: number, across: number, floor = 0, speed = 1.2, color: string = SAW) => {
    add(name, 'spinner', [x, floor - across * 0.42, z], {
      color, rotation: [0, yaw, 0],
      spinHazard: { enabled: true, speed, axis: 'z', shape: 'disc', size: [across, across, 0.24], damageOnTouch: true, damage: 25, intervalMs: 500, instantKill: false },
    });
    neon(`${name} slot`, [x, floor + 0.005, z], [across * 1.05, 0.02, 0.5], color, yaw);
  };

  /** A 2 m bed of spikes. */
  const spikes = (name: string, x: number, z: number, floor = 0, yaw = 0) =>
    prop('spikes', [x, floor, z], yaw, undefined, {
      name, solid: false, collideMaterial: 'walkthrough',
      hazard: { enabled: true, damage: 20, intervalMs: 500, instantKill: false, mode: 'always', obstacleKind: 'spike' },
    });

  /** A row of Prisma racks along `yaw`. */
  const racks = (x: number, z: number, yaw: number, count: number, base = 0) => {
    for (let i = 0; i < count; i += 1) {
      const [px, pz] = turned(x, z, yaw, (i - (count - 1) / 2) * 1.46, 0);
      prop('rack', [px, base, pz], yaw);
    }
  };

  const { water } = digKit(kit, (name, pos, size, color, extra) => box(name, pos, size, 'grey', { color, ...extra }));

  return { stone, slab, hex, ramp, line, panel, gateway, saw, spikes, racks, water };
}

export type TrialKit = ReturnType<typeof trialKit>;
