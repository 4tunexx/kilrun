/** Typing an exact position / rotation / scale into many objects at once. */
import { isEntityEditLocked, type EditorEntity, type MapDocument } from './map-document';

export type TransformKey = 'position' | 'rotation' | 'scale';
export type Axis = 0 | 1 | 2;

/**
 * "4" sets the value. "+=2", "-=2", "*=2" and "/=2" change each object's own
 * value ("-2" alone is just minus two). Null if it makes no sense.
 */
export function applyFieldText(current: number, text: string): number | null {
  const match = /^\s*(\+=|-=|\*=|\/=)?\s*(-?(?:\d+(?:[.,]\d*)?|[.,]\d+))\s*$/.exec(text);
  if (!match) return null;
  const n = Number(match[2]!.replace(',', '.'));
  const next =
    match[1] === '+='
      ? current + n
      : match[1] === '-='
        ? current - n
        : match[1] === '*='
          ? current * n
          : match[1] === '/='
            ? current / n
            : n;
  return Number.isFinite(next) ? Math.round(next * 1e6) / 1e6 : null;
}

/** The value every object shares on this axis, or null when they differ. */
export function sharedValue(entities: EditorEntity[], key: TransformKey, axis: Axis): number | null {
  const first = entities[0]?.[key][axis];
  if (first === undefined) return null;
  return entities.every((e) => Math.abs(e[key][axis] - first) < 1e-4) ? first : null;
}

/** Locked objects are left alone. `changed` is 0 when nothing could be applied. */
export function batchTransform(
  doc: MapDocument,
  ids: Set<string>,
  key: TransformKey,
  axis: Axis,
  text: string
): { doc: MapDocument; changed: number } {
  let changed = 0;
  const entities = doc.entities.map((e) => {
    if (!ids.has(e.id) || isEntityEditLocked(e, doc.layers)) return e;
    const next = applyFieldText(e[key][axis], text);
    // A zero scale would make the object vanish and break its collision.
    if (next === null || (key === 'scale' && Math.abs(next) < 0.01)) return e;
    if (next === e[key][axis]) return e;
    const value = [...e[key]] as [number, number, number];
    value[axis] = next;
    changed++;
    return { ...e, [key]: value };
  });
  return { doc: changed ? { ...doc, entities } : doc, changed };
}
