/** What the interact key would act on right now, so the game can say so. Sim space. */
import type { MapDocument } from '../editor/map-document';
import { mapDocToSimActions, mapDocToSimButtons } from '../editor/prefab-storage';

export interface InteractSpot {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Same reach as the server: see isPlayerInActivationRadius. */
const HEIGHT_REACH = 2.2;
const BODY = 0.35;
export const LOOT_REACH = 1.6;

export function interactSpots(doc: MapDocument): InteractSpot[] {
  const spots: InteractSpot[] = mapDocToSimButtons(doc).map((b) => ({ ...b, label: 'Press button' }));
  for (const a of mapDocToSimActions(doc)) if (a.trigger === 'interact') spots.push({ ...a, label: 'Use' });
  const known = new Set(spots.map((s) => s.id));
  for (const e of doc.entities) {
    if (known.has(e.id) || e.visible === false || e.animation?.trigger !== 'interact') continue;
    const [x, y, z] = e.position;
    spots.push({ id: e.id, label: e.kind === 'door' ? 'Open door' : 'Use', x: z, y: x, z: y, radius: e.animation.radius ?? 2 });
  }
  return spots;
}

/** The closest thing in reach, or null. */
export function nearestSpot(at: { x: number; y: number; z: number }, spots: InteractSpot[]): InteractSpot | null {
  let best: InteractSpot | null = null;
  let bestDist = Infinity;
  for (const s of spots) {
    const dist = Math.hypot(at.x - s.x, at.y - s.y);
    if (dist > s.radius + BODY || Math.abs(at.z - s.z) > HEIGHT_REACH || dist >= bestDist) continue;
    best = s;
    bestDist = dist;
  }
  return best;
}

/** Battle Royale cases float a little above the floor in the match state. */
export const lootSpots = (loot: { id: string; x: number; y: number; z: number }[]): InteractSpot[] =>
  loot.map((c) => ({ id: c.id, x: c.x, y: c.y, z: c.z - 0.6, label: 'Open case', radius: LOOT_REACH - BODY }));
