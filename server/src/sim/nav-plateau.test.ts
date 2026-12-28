import { describe, expect, it } from 'vitest';
import { astarPadPath, buildPadNavGraph, navCellKey, type NavPad } from './horde-nav';

const floor: NavPad = { x: 0, y: 0, z: 0, width: 40, depth: 40, height: 0.5 };
const at = (g: ReturnType<typeof buildPadNavGraph>, x: number, y: number) => g.heightAt.get(navCellKey(x, y));

describe('raised stone courses', () => {
  it('a turned block covers the cells it is drawn over', () => {
    const g = buildPadNavGraph([{ x: 0, y: 0, z: 0, width: 20, depth: 4, height: 0.5, rotYaw: Math.PI / 4 }]);
    expect(at(g, 6, 6)).toBe(0);
    expect(at(g, 6, -6)).toBeUndefined();
    expect(at(g, 8, 0)).toBeUndefined();
  });

  it('a path climbs a ramp onto a plateau, turned or not', () => {
    for (const yaw of [0, Math.PI / 3, Math.PI / 2, 2.4]) {
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      const plateau: NavPad = { x: 8 * c, y: 8 * s, z: 3, width: 6, depth: 6, height: 3, rotYaw: yaw };
      const ramp: NavPad = { x: 1.5 * c, y: 1.5 * s, z: 1.5, width: 7, depth: 3, height: 3, rotYaw: yaw, slopeGradX: 3 / 7, slopeGradY: 0 };
      const from = { x: -5 * c, y: -5 * s };
      const to = { x: 8 * c, y: 8 * s };
      const path = (pads: NavPad[]) => {
        const g = buildPadNavGraph(pads);
        return astarPadPath(g.walkable, from, to, g.heightAt, g.links);
      };
      const last = path([floor, plateau, ramp]).at(-1);
      expect(last, `yaw ${yaw}`).toBeDefined();
      expect(Math.hypot(last!.x - to.x, last!.y - to.y), `yaw ${yaw}`).toBeLessThan(2);
      const without = path([floor, plateau]).at(-1);
      expect(without ? Math.hypot(without.x - to.x, without.y - to.y) : 99, 'no way up without the ramp').toBeGreaterThan(2);
    }
  });
});
