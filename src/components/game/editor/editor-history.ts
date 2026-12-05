import type { MapDocument } from './map-document';

export function mapDocSnapshot(d: MapDocument): string {
  return JSON.stringify(d);
}

/**
 * Clicking / hovering a gizmo plate still fires onDocChange with the live
 * document. If that snapshot is pushed, the next Ctrl+Z is a no-op and the
 * user has to redo then undo again to reach the real prior state.
 */
export function isUsefulUndoSnapshot(snapshot: MapDocument, live: MapDocument): boolean {
  return mapDocSnapshot(snapshot) !== mapDocSnapshot(live);
}

/**
 * The viewport edits its entity objects in place. Whatever leaves it must be a
 * separate copy of each, or the history's "before" changes along with the edit
 * and undo skips it. One level is enough: fields are replaced, not mutated.
 */
export function detachDoc(d: MapDocument): MapDocument {
  return { ...d, entities: d.entities.map((e) => ({ ...e })) };
}
