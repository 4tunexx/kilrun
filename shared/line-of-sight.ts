/** Is there anything solid between two points? Used by bullets and by bot eyesight. */
import { padTopZAt, toPadLocal, type CorePad } from './sim-core.js';

export type SightPoint = { x: number; y: number; z: number };

/** Eye height above a player's feet, and the body points worth aiming at. */
export const EYE_HEIGHT = 1.5;
export const AIM_HEIGHTS = [1.0, 1.6];

function crosses(pad: CorePad, from: SightPoint, to: SightPoint): boolean {
  if (pad.open || pad.fxHidden) return false;
  const rot = pad.rotYaw || 0;
  const a = toPadLocal(from.x, from.y, pad.x, pad.y, rot);
  const b = toPadLocal(to.x, to.y, pad.x, pad.y, rot);
  const top = pad.slopeGradX || pad.slopeGradY ? padTopZAt(pad, pad.x, pad.y) : pad.z;
  const bottom = top - (pad.height || 0.2);
  // Slab test: the part of the segment inside the box on every axis.
  let enter = 0;
  let leave = 1;
  const axes: [number, number, number, number][] = [
    [a.lx, b.lx, -pad.width / 2, pad.width / 2],
    [a.ly, b.ly, -pad.depth / 2, pad.depth / 2],
    [from.z, to.z, bottom, top],
  ];
  for (const [start, end, min, max] of axes) {
    const d = end - start;
    if (Math.abs(d) < 1e-9) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const t1 = (min - start) / d;
    const t2 = (max - start) / d;
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
    if (enter >= leave) return false;
  }
  return true;
}

export function sightBlocked(pads: Iterable<CorePad>, from: SightPoint, to: SightPoint): boolean {
  for (const pad of pads) if (crosses(pad, from, to)) return true;
  return false;
}

/** Whether either the chest or the head of someone standing at `target` can be seen from `viewer`'s eyes. */
export function canSee(pads: ArrayLike<CorePad> & Iterable<CorePad>, viewer: SightPoint, target: SightPoint): boolean {
  const eye = { x: viewer.x, y: viewer.y, z: viewer.z + EYE_HEIGHT };
  return AIM_HEIGHTS.some((h) => !sightBlocked(pads, eye, { x: target.x, y: target.y, z: target.z + h }));
}
