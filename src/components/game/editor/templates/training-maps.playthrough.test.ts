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
import { facing, turned } from './training-kit';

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
      if (ticks > 600 || body.z < -3) return at;
      const ux = dist > 0 ? dx / dist : 0;
      const uy = dist > 0 ? dy / dist : 0;
      const ahead = findSupportPad(body.x + ux * 0.45, body.y + uy * 0.45, body.z, pads, 0.05, 0.6);
      if (body.isGrounded) jumping = dist > 0.8 && !ahead;
      const jump: boolean = jumping && (body.isGrounded || body.vz > 0);
      const throttle = body.isGrounded ? Math.min(1, dist / 1.2) : Math.min(1, dist);
      now += TICK_DT_MS;
      stepSim(body, { moveX: ux * throttle, moveY: uy * throttle, jumpPressed: jump, sprint: false, crouch: false }, dt, pads, scratch, bounds, { nowMs: now });
    }
  }
  return 'ok';
}

describe('training courses can be traversed', () => {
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

  it('horde: deck and both sniper ledges', () => {
    const pads = padsOf(createTrainingHordeMap());
    expect(drive(pads, [1, -10, 0], [[0, -8, 0], [0, -2.5, 1.4], [0, 2.5, 1.4], [0, 8, 0]])).toBe('ok');
    for (const s of [-1, 1]) expect(drive(pads, [s * 11, 0, 0], [[s * 18, 0, 3]]), `ledge ${s}`).toBe('ok');
  });

  it('competitive: catwalk and both sniper ledges', () => {
    const pads = padsOf(createTrainingCompetitiveMap());
    expect(drive(pads, [-14, 0, 0], [[-7, 0, 2.8], [7, 0, 2.8], [14, 0, 0]])).toBe('ok');
    for (const s of [-1, 1]) for (const x of [-1, 1]) expect(drive(pads, [x * 8, s * 15, 0], [[x * 15.5, s * 15, 3]]), `ledge ${x} ${s}`).toBe('ok');
  });

  it('deathrun: both high lines', () => {
    const pads = padsOf(createTrainingDeathrunMap());
    expect(drive(pads, [4, 26.5, 0], [[4, 36, 5.5], [4, 42, 5.5], [4, 48.5, 5.5], [4, 55, 5.5], [0, 64.5, 4]])).toBe('ok');
    expect(drive(pads, [4.5, 106, 0], [[4.5, 116.5, 5], [4.5, 123, 5], [0, 128, 0]])).toBe('ok');
  });

  it('horde: ledge pads up to the upper floor', () => {
    const pads = padsOf(createTrainingHordeMap());
    for (const s of [-1, 1]) expect(drive(pads, [s * 18, 4.4, 3], [[s * 10, 3, 7], [0, 0, 7]]), `side ${s}`).toBe('ok');
  });

  it('competitive: ledge pads up to the sniper bridges', () => {
    const pads = padsOf(createTrainingCompetitiveMap());
    for (const s of [-1, 1]) for (const x of [-1, 1]) {
      expect(drive(pads, [x * 15.5, s * 17, 3], [[x * 11, s * 11, 7], [0, s * 11, 7]]), `${x} ${s}`).toBe('ok');
    }
  });

  it('battle royale: roofs to the crown, and the four lookouts', () => {
    const pads = padsOf(createTrainingRoyaleMap());
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * 22;
      const z = sz * 20;
      const [px, pz] = turned(x, z, facing(x, z), 0, 2.6);
      expect(drive(pads, [px, pz, 3.5], [[sx * 17, sz * 16, 9], [sx * 9.5, sz * 9, 9], [sx * 2, sz * 2, 9]]), `crown ${sx},${sz}`).toBe('ok');
    }
    for (const s of [-1, 1]) {
      expect(drive(pads, [s * 30, 12, 0], [[s * 30, 0, 6]]), `east-west ${s}`).toBe('ok');
      expect(drive(pads, [0, s * 14, 0], [[0, s * 27, 6]]), `north-south ${s}`).toBe('ok');
    }
  });

  it('battle royale: tower from four sides and every roof', () => {
    const pads = padsOf(createTrainingRoyaleMap());
    for (const [x, z] of [[0, -13], [0, 13], [-13, 0], [13, 0]] as const) {
      expect(drive(pads, [x, z, 0], [[x * 0.25, z * 0.25, 2.8]]), `tower ${x},${z}`).toBe('ok');
    }
    for (const [x, z] of [[-22, -20], [22, -20], [-22, 20], [22, 20]] as const) {
      const [fx, fz] = turned(x, z, facing(x, z), 0, -11);
      expect(drive(pads, [fx, fz, 0], [[x, z, 3.5]]), `roof ${x},${z}`).toBe('ok');
    }
  });
});
