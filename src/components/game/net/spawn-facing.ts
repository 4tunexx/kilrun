/** Which way to look after being put on a team spawn: at the middle of the arena, not at the wall behind it. */
type Point = { x: number; y: number };

/** Further than anyone moves between two frames: the server put us somewhere else. */
const JUMP = 5;
const ON_SPAWN = 1.5;

/** Angle to face when `now` is a fresh arrival on one of `spawns`, otherwise null. */
export function facingOnSpawn(prev: Point | null, now: Point, spawns: readonly Point[]): number | null {
  if (prev && Math.hypot(now.x - prev.x, now.y - prev.y) < JUMP) return null;
  if (!spawns.some((s) => Math.hypot(now.x - s.x, now.y - s.y) < ON_SPAWN)) return null;
  const midX = spawns.reduce((sum, s) => sum + s.x, 0) / spawns.length;
  const midY = spawns.reduce((sum, s) => sum + s.y, 0) / spawns.length;
  if (Math.hypot(midX - now.x, midY - now.y) < 1) return null;
  return Math.atan2(midY - now.y, midX - now.x);
}
