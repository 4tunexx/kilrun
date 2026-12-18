import { describe, expect, it } from 'vitest';
import { stepSim, createCoreScratch, padTopZAt } from '../../shared/sim-core';
import { TICK_DT_MS } from '../../shared/sim-constants';
import { mapDocToSimPlatforms, rampModelToSlopePad } from '../components/game/editor/prefab-storage';
import type { EditorEntity } from '../components/game/editor/map-document';

const DT = TICK_DT_MS / 1000;
const ramp = (yaw: number) =>
  ({
    id: 'r', name: 'Ramp', kind: 'prop', model: 'synty-polygonprototype-buildings-ramp-45-1x1',
    layerId: 'l1', position: [0, 2, 0], rotation: [0, yaw, 0], scale: [3, 3, 6], solid: true,
  }) as unknown as EditorEntity;

describe('catalog ramps are one smooth slope, not stair treads', () => {
  it('exports a single analytic slope pad', () => {
    const pad = rampModelToSlopePad(ramp(0));
    expect(pad.slopeGradX).toBeGreaterThan(0);
  });

  for (const yaw of [0, 90, 180, 270, 37]) {
    it(`running up the ramp (yaw ${yaw}) never hops`, () => {
      const e = ramp(yaw);
      const pad = rampModelToSlopePad(e);
      const rad = (yaw * Math.PI) / 180;
      // uphill direction in sim space
      const ux = Math.cos(rad), uy = Math.sin(rad);
      const half = pad.width / 2;
      const base = { x: pad.x - ux * (half + 4), y: pad.y - uy * (half + 4) };
      const floorZ = padTopZAt(pad, pad.x - ux * half, pad.y - uy * half);
      const floorPad = { x: base.x + ux * 1, y: base.y + uy * 1, z: floorZ, width: 6, depth: 8, height: 0.25, topOnly: true, rotYaw: rad, kind: 'solid' };
      const pads = [floorPad, pad] as never[];
      const body = { x: base.x, y: base.y, z: floorZ, vz: 0, isGrounded: true, energy: 100 };
      const sc = createCoreScratch();
      let prevDz = 0, prevZ = body.z, maxJerk = 0, air = 0, onRamp = 0;
      for (let i = 0; i < 120; i++) {
        stepSim(body, { moveX: ux, moveY: uy, jumpPressed: false, sprint: true, crouch: false } as never, DT, pads, sc, { minX: -100, maxX: 100, minY: -100, maxY: 100 } as never, { nowMs: 1e12 + i * 33 });
        const along = (body.x - pad.x) * ux + (body.y - pad.y) * uy;
        const dz = body.z - prevZ;
        if (along > -half + 1 && along < half - 1) {
          onRamp++;
          maxJerk = Math.max(maxJerk, Math.abs(dz - prevDz));
          if (!body.isGrounded) air++;
          expect(Math.abs(body.z - padTopZAt(pad, body.x, body.y))).toBeLessThan(0.02);
        }
        prevDz = dz; prevZ = body.z;
      }
      expect(onRamp).toBeGreaterThan(10);
      expect(air).toBe(0);
      expect(maxJerk).toBeLessThan(0.01);
    });
  }
});
