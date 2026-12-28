/** Drives a runner over the training courses with the same physics live matches use. */
import { describe, expect, it } from 'vitest';
import { createCoreScratch, findSupportPad, stepSim, type CoreGameplayPad } from '@shared/sim-core';
import { TICK_DT_MS } from '@shared/sim-constants';
import type { MapDocument } from '../map-document';
import { mapDocToSimPlatforms } from '../prefab-storage';
import {
  createTrainingCompetitiveMap,
  createTrainingDeathrunMap,
  createTrainingHordeMap,
  createTrainingRoyaleMap,
} from './training-maps';
import { turned } from './training-kit';
import { SPIRAL, spiralTop, createCompoundRoyaleMap } from './compound-map';
import { createDustfallOutpostMap } from './dustfall-outpost-map';

/** Editor-space waypoint: [x, z, expected floor height when reached]. */
type Point = [number, number, number];

function padsOf(doc: MapDocument, without: string[] = []): CoreGameplayPad[] {
  const skip = new Set(doc.entities.filter((e) => without.includes(e.name)).map((e) => e.id));
  return mapDocToSimPlatforms(doc).filter((p) => !skip.has(p.entityId ?? '')) as CoreGameplayPad[];
}

/** Run at each point in turn, jumping when the floor ahead runs out. */
function drive(pads: CoreGameplayPad[], from: Point, route: Point[]) {
  const body = { x: from[1], y: from[0], z: from[2] + 0.05, vz: 0, isGrounded: false, energy: 100 };
  const scratch = createCoreScratch();
  const dt = TICK_DT_MS / 1000;
  const bounds = { minX: -500, maxX: 500, minY: -500, maxY: 500 };
  let now = 0;
  /** Only hold Space for jumps the driver started: a press mid-launch is a double jump. */
  let jumping = false;
  for (const [px, pz, py] of route) {
    let ticks = 0;
    for (;;) {
      const dx = pz - body.x;
      const dy = px - body.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.6 && body.isGrounded && Math.abs(body.z - py) < 0.3) break;
      ticks += 1;
      const at = `${px},${pz},${py} (stuck at x=${body.y.toFixed(1)} z=${body.x.toFixed(1)} h=${body.z.toFixed(1)})`;
      if (ticks > 600 || body.z < -3.6) return at;
      const ux = dist > 0 ? dx / dist : 0;
      const uy = dist > 0 ? dy / dist : 0;
      const below = (z: number) => findSupportPad(body.x + ux * 0.45, body.y + uy * 0.45, z, pads, 0.05, 0.6);
      // Stairs down count as floor too.
      const ahead = below(body.z) ?? below(body.z - 0.4);
      // A gap, or a block too high to step onto.
      if (body.isGrounded) jumping = (dist > 0.8 && !ahead) || (dist < 2 && py - body.z > 1);
      const jump: boolean = jumping && (body.isGrounded || body.vz > 0);
      const throttle = body.isGrounded ? Math.min(1, dist / 1.2) : Math.min(1, dist);
      now += TICK_DT_MS;
      stepSim(body, { moveX: ux * throttle, moveY: uy * throttle, jumpPressed: jump, sprint: false, crouch: false }, dt, pads, scratch, bounds, { nowMs: now });
    }
  }
  return 'ok';
}

describe('training courses can be traversed', { timeout: 20_000 }, () => {
  it('deathrun: start to finish', () => {
    const doc = createTrainingDeathrunMap();
    // The button door stands open here; the moving platform is ridden in two halves.
    const pads = padsOf(doc, ['Test door']);
    expect(
      drive(pads, [0, -2, 0], [
        [0, 5, 0], [0, 9.5, 0], [0, 15.5, 0], [0, 22, 0], [0, 29, 0], [0, 33.5, 0], [0, 42, 2.1], [0, 47, 0],
        [0, 52, 0], [0, 64.5, 4], [0, 73, 0], [0, 75, 0],
      ])
    ).toBe('ok');
    expect(
      drive(pads, [0, 92, 0], [
        [0, 109, 0], [0, 126, 0], [0, 134, 0], [0, 145, 0], [0, 149, 0], [0, 153, 0], [0, 157, 0], [0, 162, 0], [0, 174, 0], [0, 180, 0.12],
      ])
    ).toBe('ok');
  });

  it('deathrun: the trapper can walk the whole walkway', () => {
    expect(drive(padsOf(createTrainingDeathrunMap()), [-11, 3, 0], [[-11, 97, 0], [-11, 107, 0], [-11, 182, 0]])).toBe('ok');
  });

  it('deathrun: both high lines', () => {
    const pads = padsOf(createTrainingDeathrunMap());
    expect(drive(pads, [4, 26.5, 0], [[4, 36, 5.5], [4, 42, 5.5], [4, 48.5, 5.5], [4, 55, 5.5], [0, 64.5, 4]])).toBe('ok');
    expect(drive(pads, [4.5, 106, 0], [[4.5, 116.5, 5], [4.5, 123, 5], [0, 128, 0]])).toBe('ok');
  });

  it('horde: control room, both galleries and every cell', () => {
    const pads = padsOf(createTrainingHordeMap());
    expect(drive(pads, [1, -11, 0], [[0, -8, 0], [0, -2.5, 1.4], [0, 2.5, 1.4], [0, 8, 0]])).toBe('ok');
    for (const s of [-1, 1]) {
      expect(drive(pads, [s * 18, -10.6, 0], [[s * 18, 0, 2.8], [s * 18, 10.6, 0]]), `gallery ${s}`).toBe('ok');
      for (const z of [-1, 1]) expect(drive(pads, [s * 16, z * 16, 0], [[s * 16, z * 10.9, 0]]), `cell ${s} ${z}`).toBe('ok');
      for (const z of [-1, 1]) expect(drive(pads, [s * 16, z * 16, 0], [[s * 10.4, z * 15.4, 0]]), `cell side door ${s} ${z}`).toBe('ok');
    }
  });

  it.each([0, 1, 2])('the last table, dock %i: spur, loop, ramps and the pool under the Table', (k) => {
    const pads = padsOf(createTrainingRoyaleMap());
    {
      const at = (u: number, v: number, h: number): Point => [...turned(0, 0, k * 120, u, v), h];
      const out = (u: number, v: number, h: number): Point => [...turned(0, 0, k * 120 + 60, u, v), h];
      expect(drive(pads, at(48, 0, 3), [at(42, 0, 3), at(33.2, 0, 3), at(24.3, 0, 3.8), at(16.4, 0, 4.4), at(7.5, 0, 4.8)]), `spur ${k}`).toBe('ok');
      for (const s of [-1, 1]) {
        expect(drive(pads, at(46.4, s * 8.6, 3), [at(46.4, s * 21, 0)]), `dock ramp ${k} ${s}`).toBe('ok');
        const [du, dv] = [-13.2 / 37.07, (s * 34.64) / 37.07];
        const step = (t: number, h: number) => at(33.2 + du * t, dv * t, h);
        expect(drive(pads, at(33.2, 0, 3), [step(8.7, 3.3), step(16.6, 3.9), step(24.4, 3.4), step(31, 3)]), `loop ${k} ${s}`).toBe('ok');
      }
      expect(drive(pads, out(24.3, 0, 0), [out(35.5, 0, 3)]), `outpost ramp ${k}`).toBe('ok');
      expect(drive(pads, out(20.4, 0, 0), [out(7.4, 0, 4.8)]), `table ramp ${k}`).toBe('ok');
      expect(drive(pads, at(12, 0, 0), [at(5, 0, 0), at(0, 0, 0.05)]), `under the table ${k}`).toBe('ok');
    }
  });

  it.each([-1, 1])('the ledger, end %i: three lanes, the hill and the coolant tunnel', (s) => {
    const pads = padsOf(createTrainingCompetitiveMap());
    const D = -3.15;
    expect(drive(pads, [0, s * 32, 1.4], [[0, s * 20, 0], [-7.6, s * 17, 0], [-7.6, s * 9.4, 0], [0, s * 9.4, 0], [0, s * 1, 1.2]]), 'hill').toBe('ok');
    expect(drive(pads, [-11, s * 30, 1.4], [[-11, s * 23, 0], [-17, s * 20.2, 0], [-17, s * 16.1, 1.4], [-17, s * 12, 2.7], [-17, s * 6.9, 3.2], [-17, 0, 3.8]]), 'running line').toBe('ok');
    expect(drive(pads, [-17, 0, 3.8], [[-9.4, 0.9, 2.6], [-1.6, 0.6, 1.2]]), 'cross stone').toBe('ok');
    expect(drive(pads, [11, s * 30, 1.4], [[11, s * 23, 0], [17, s * 20, 0], [14, s * 16.6, 0], [18.6, s * 12.4, 0], [16.8, s * 8, 0], [16, 0, 0]]), 'rack hall').toBe('ok');
    expect(drive(pads, [24.4, s * 8.6, 0], [[24.4, 0, 3], [20.6, 0, 3]]), 'bridge').toBe('ok');
    expect(drive(pads, [7, s * 18.6, 0], [[7, s * 12, D], [7, 0, D], [14.6, 0, 0]]), 'tunnel').toBe('ok');
  });

  it.each([-1, 1])('the loop, end %i: all the way round, over the middle and through the pit', (s) => {
    const pads = padsOf(createDustfallOutpostMap());
    for (const x of [-1, 1]) {
      // Past the spikes on the left, past the saws on the right.
      expect(drive(pads, [x * 6, s * 21.4, 3], [[x * 20, s * 21.4, 3.4], [x * 20, s * 10.8, 3], [x * 20, 0, 3.8], [x * 20, -s * 10.8, 3], [x * 20, -s * 21.4, 3.4], [x * 9, -s * 21.4, 3]]), `loop ${x}`).toBe('ok');
      expect(drive(pads, [x * 7.6, s * 21.4, 3], [[x * 7.6, s * 11.4, 0], [x * 14.4, 0, 0], [x * 5.4, x * 2.4, 3.4]]), `pit ${x}`).toBe('ok');
    }
    expect(drive(pads, [0, s * 21.6, 3], [[0, s * 13.7, 3.2], [0, s * 4.4, 3.4], [0, -s * 4.4, 3.4]]), 'middle').toBe('ok');
  });

  it.each([0, 1, 2])('the overflow, dock %i: aqueduct, channel, winding stones, pump and Spire', (k) => {
    const pads = padsOf(createCompoundRoyaleMap());
    const at = (u: number, v: number, h: number, a = 0): Point => [...turned(0, 0, k * 120 + a, u, v), h];
    expect(drive(pads, at(38.4, 0, 3), [at(23, 0.9, 3.2), at(8, 1.6, 3)]), 'aqueduct').toBe('ok');
    expect(drive(pads, at(34, 0, 0), [at(23, 0, 0.05), at(11.6, 0, 0)]), 'channel').toBe('ok');
    expect(drive(pads, at(38.8, 3.2, 3), [...SPIRAL.map(([r, a], i) => at(r, 0, spiralTop(i), a)), at(8.8, 0, 3, 92)]), 'winding stones').toBe('ok');
    for (const s of [-1, 1]) expect(drive(pads, at(45, s * 6, 3), [at(45, s * 17, 0)]), `dock ramp ${s}`).toBe('ok');
    expect(drive(pads, at(23.2, 0, 0, 60), [at(35, 0, 3.4, 60)]), 'pump').toBe('ok');
    expect(drive(pads, at(17.4, 0, 0, 60), [at(7.6, 0, 3, 60)]), 'Spire ramp').toBe('ok');
    expect(drive(pads, at(6.55, -4, 3), [at(6.5, 3.1, 6), at(4.6, 0, 6, 60), at(3.5, 0, 7.2, 60), at(1.8, 0, 8.4, 60)]), 'Spire top').toBe('ok');
  });
});
