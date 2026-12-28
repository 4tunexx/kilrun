/** Named places on a map: what the minimap writes and what the editor adds. */
import type { MapArea, MapDocument } from './map-document';
import { blockOf } from './map-layout';

const MAX_AREAS = 60;
const MAX_NAME = 32;

/** Only whole, sane areas: imported files can hold anything. */
export function cleanAreas(raw: unknown): MapArea[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a): a is MapArea =>
      !!a && typeof a === 'object' && typeof a.name === 'string' &&
      [a.x, a.z, a.width, a.depth].every((n) => typeof n === 'number' && Number.isFinite(n)) && a.width > 0 && a.depth > 0)
    .slice(0, MAX_AREAS)
    .map(({ name, x, z, width, depth }) => ({ name: name.slice(0, MAX_NAME), x, z, width, depth }));
}

const round = (n: number) => Math.round(n * 10) / 10;

/** An area round the given pieces, or round the whole map when none are given. */
export function areaAround(doc: MapDocument, ids: string[], name: string): MapArea {
  const wanted = new Set(ids);
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const e of doc.entities) {
    if (wanted.size ? !wanted.has(e.id) : e.solid === false) continue;
    const b = blockOf(e);
    const rx = b ? Math.abs(b.cos) * b.hw + Math.abs(b.sin) * b.hd : 1;
    const rz = b ? Math.abs(b.sin) * b.hw + Math.abs(b.cos) * b.hd : 1;
    x0 = Math.min(x0, e.position[0] - rx);
    x1 = Math.max(x1, e.position[0] + rx);
    z0 = Math.min(z0, e.position[2] - rz);
    z1 = Math.max(z1, e.position[2] + rz);
  }
  if (x0 > x1) return { name, x: 0, z: 0, width: 10, depth: 10 };
  return { name, x: round((x0 + x1) / 2), z: round((z0 + z1) / 2), width: Math.max(2, round(x1 - x0)), depth: Math.max(2, round(z1 - z0)) };
}
