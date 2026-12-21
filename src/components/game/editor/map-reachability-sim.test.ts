/**
 * Calibrates the editor's reachability limits against the real movement sim:
 * the analyser must never be so strict that a jump a player can make is flagged,
 * and never so loose that it calls an impossible gap fine.
 */
import { describe, expect, it } from 'vitest';
import { createSimScratch, stepPlatformer, type SimPad } from '@/lib/platformer-sim';
import { MAX_GAP, MAX_RISE } from './map-reachability';

const DT = 1 / 30;
const bounds = { minX: -50, maxX: 200, minY: -20, maxY: 20, minZ: -10, maxZ: 60 } as never;

function pad(x: number, z: number): SimPad {
  return { x, y: 0, z, width: 4, depth: 4, kind: 'solid', height: 1 } as SimPad;
}

/** Tries many jump / double-jump timings; true if any lands on the far pad. */
function someTimingCrosses(gap: number, rise: number): boolean {
  const far = pad(4 + gap, rise);
  const pads = [pad(0, 0), far];
  for (let edge = 0; edge <= 1.2; edge += 0.15) {
    for (let second = 4; second <= 18; second += 2) {
      for (const doubleJump of [false, true]) {
        const body = { x: -1, y: 0, z: 0.05, vx: 0, vy: 0, vz: 0, isGrounded: true, energy: 100 };
        const scratch = createSimScratch();
        let jumped = false;
        let airTicks = 0;
        let doubled = false;
        for (let i = 0; i < 150; i++) {
          let jumpPressed = false;
          if (!jumped && body.x >= 2 - edge) {
            jumpPressed = true;
            jumped = true;
          } else if (jumped && !body.isGrounded) {
            airTicks++;
            if (doubleJump && !doubled && airTicks === second) {
              jumpPressed = true;
              doubled = true;
            }
          }
          stepPlatformer(body, { moveX: 1, moveY: 0, jumpPressed, sprint: true, crouch: false } as never, DT, pads, scratch, bounds, { nowMs: i * 33 });
          if (jumped && body.isGrounded && body.x > far.x - far.width / 2 && body.z >= rise - 0.3) return true;
          if (body.z < -3) break;
        }
      }
    }
  }
  return false;
}

describe('reachability limits match the movement sim', () => {
  it('a player can cross a modest gap on the same level', () => {
    expect(someTimingCrosses(3, 0)).toBe(true);
  });

  it('a player can climb a one-metre step with a gap', () => {
    expect(someTimingCrosses(2, 1)).toBe(true);
  });

  it('the analyser limits are never stricter than what the sim lets a perfect player do', () => {
    // Measured: the sim clears about 11 m of gap and 4 m of rise.
    expect(someTimingCrosses(10.5, 0)).toBe(true);
    expect(MAX_GAP).toBeGreaterThanOrEqual(10.5);
    expect(someTimingCrosses(1, 3.75)).toBe(true);
    expect(MAX_RISE).toBeGreaterThanOrEqual(3.75);
  });

  it('nobody crosses a gap far beyond the analyser limit', () => {
    expect(someTimingCrosses(MAX_GAP * 1.6, 0)).toBe(false);
  });

  it('nobody climbs far beyond the analyser rise limit', () => {
    expect(someTimingCrosses(1, MAX_RISE + 2.5)).toBe(false);
  });
});
