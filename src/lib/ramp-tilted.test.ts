import { describe, expect, it } from 'vitest';
import { stepSim, createCoreScratch, padTopZAt } from '../../shared/sim-core';
import { TICK_DT_MS } from '../../shared/sim-constants';
import { rampEntityToSimPads } from '../components/game/editor/prefab-storage';

const DT = TICK_DT_MS / 1000;

describe('a plain block tilted into a ramp: running up it is one smooth climb', () => {
  for (const pitch of [-12, -20, -30, 20]) {
    it(`pitch ${pitch}deg: height rises steadily, no hop`, () => {
      const e = { id: 'r', name: 'B', kind: 'prop', model: '__hammer_solid__', primitive: 'box', collisionSize: [4, 0.5, 10], layerId: 'l', position: [0, 0, 0], rotation: [pitch, 0, 0], scale: [1, 1, 1], solid: true } as never;
      const pads = rampEntityToSimPads(e) as never[] as Array<ReturnType<typeof rampEntityToSimPads>[number]>;
      const slope = pads[0];
      const uphill = Math.sign(slope.slopeGradX ?? 0) || 1;
      const body = { x: slope.x - uphill * 4, y: slope.y, z: 0, vz: 0, isGrounded: true, energy: 100 };
      body.z = padTopZAt(slope, body.x, body.y);
      const sc = createCoreScratch();
      const dzs: number[] = [];
      let prev = body.z;
      let air = 0;
      for (let i = 0; i < 30; i++) {
        stepSim(body, { moveX: uphill, moveY: 0, jumpPressed: false, sprint: true, crouch: false } as never, DT, pads, sc, { minX: -100, maxX: 100, minY: -100, maxY: 100 } as never, { nowMs: 1e12 + i * 33 });
        dzs.push(body.z - prev);
        prev = body.z;
        if (!body.isGrounded) air++;
        expect(Math.abs(body.z - padTopZAt(slope, body.x, body.y))).toBeLessThan(0.02);
      }
      expect(air).toBe(0);
      expect(Math.max(...dzs) - Math.min(...dzs)).toBeLessThan(0.02);
    });
  }
});
