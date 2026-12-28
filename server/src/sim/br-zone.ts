/** Room past the farthest spawn, so nobody starts right on the edge. */
const SPAWN_MARGIN = 4;

/** The first Battle Royale ring: half the arena's longer side, or more when a team spawns out in a corner. */
export function firstZone(
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  spawns: { x: number; y: number }[]
): { x: number; y: number; radius: number } {
  const x = (bounds.minX + bounds.maxX) / 2;
  const y = (bounds.minY + bounds.maxY) / 2;
  const radius = Math.max(
    4,
    Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 2,
    ...spawns.map((s) => Math.hypot(s.x - x, s.y - y) + SPAWN_MARGIN)
  );
  return { x, y, radius };
}
