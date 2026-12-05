/**
 * Copy / paste, select-all and arrow-key nudging for the map editor. Pure
 * helpers: the viewport applies the results.
 */
import { copyEntityCluster } from './bulk-ops';
import { isEntityEditLocked, type EditorEntity, type MapDocument } from './map-document';

const STORAGE_KEY = 'kilrun.editor.clipboard';

type Vec3 = [number, number, number];

/** Kept in memory too: uploaded models can be too big for browser storage. */
let memory: EditorEntity[] = [];

export function copyToClipboard(entities: EditorEntity[]): number {
  const list = entities.filter((e) => e.kind !== 'player');
  if (!list.length) return 0;
  memory = structuredClone(list);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Too big or storage unavailable: pasting still works in this tab.
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  return list.length;
}

/** Shared between maps and editor tabs. */
export function readClipboard(): EditorEntity[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (e): e is EditorEntity =>
          !!e && typeof e.id === 'string' && Array.isArray(e.position) && Array.isArray(e.scale)
      );
    }
  } catch {
    /* fall back to memory */
  }
  return structuredClone(memory);
}

/**
 * New entities ready to add to `doc`: fresh ids, groups and wiring kept among
 * the pasted pieces, links to objects this map does not have dropped.
 */
export function prepareForPaste(
  source: EditorEntity[],
  doc: MapDocument,
  opts: { activeLayerId: string; step: number }
): EditorEntity[] {
  const copies = copyEntityCluster(source.filter((e) => e.kind !== 'player'));
  if (!copies.length) return [];
  const layers = new Set(doc.layers.map((l) => l.id));
  const known = new Set([...doc.entities.map((e) => e.id), ...copies.map((e) => e.id)]);
  const keep = (id: string | undefined) => (id && known.has(id) ? id : undefined);

  // Never paste exactly on top of something: step aside until the spot is free.
  const spot = (p: Vec3, shift: number) =>
    `${(p[0] + shift).toFixed(3)}|${p[1].toFixed(3)}|${(p[2] + shift).toFixed(3)}`;
  const taken = new Set(doc.entities.map((e) => spot(e.position, 0)));
  const step = opts.step > 0 ? opts.step : 1;
  let shift = 0;
  for (let i = 0; i < 200 && copies.some((c) => taken.has(spot(c.position, shift))); i++) {
    shift += step;
  }

  return copies.map((c) => ({
    ...c,
    layerId: layers.has(c.layerId) ? c.layerId : opts.activeLayerId,
    position: [c.position[0] + shift, c.position[1], c.position[2] + shift] as Vec3,
    animation: c.animation
      ? {
          ...c.animation,
          listenToEntityId: keep(c.animation.listenToEntityId),
          activatesEntityIds: c.animation.activatesEntityIds?.filter((id) => known.has(id)),
        }
      : c.animation,
    teleport: c.teleport
      ? { ...c.teleport, targetEntityId: keep(c.teleport.targetEntityId) }
      : c.teleport,
    pushBlock: c.pushBlock
      ? { ...c.pushBlock, railEntityId: keep(c.pushBlock.railEntityId) }
      : c.pushBlock,
  }));
}

/** Everything the user could click on: shown and not locked. */
export function selectableIds(doc: MapDocument): string[] {
  const hidden = new Set(doc.layers.filter((l) => l.visible === false).map((l) => l.id));
  return doc.entities
    .filter(
      (e) =>
        e.kind !== 'player' &&
        e.visible !== false &&
        !hidden.has(e.layerId) &&
        !isEntityEditLocked(e, doc.layers)
    )
    .map((e) => e.id);
}

/**
 * World offset for an arrow / page key. Arrows follow the screen: up is the
 * grid axis the camera is mostly looking along.
 */
export function nudgeOffset(
  key: string,
  camera: { position: Vec3; target: Vec3 },
  step: number
): Vec3 | null {
  if (key === 'PageUp') return [0, step, 0];
  if (key === 'PageDown') return [0, -step, 0];
  const dx = camera.target[0] - camera.position[0];
  const dz = camera.target[2] - camera.position[2];
  const forward: [number, number] =
    Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz) || -1];
  const right: [number, number] = [-forward[1], forward[0]];
  const along =
    key === 'ArrowUp'
      ? forward
      : key === 'ArrowDown'
        ? [-forward[0], -forward[1]]
        : key === 'ArrowRight'
          ? right
          : key === 'ArrowLeft'
            ? [-right[0], -right[1]]
            : null;
  if (!along) return null;
  // `|| 0` turns -0 into 0.
  return [along[0]! * step || 0, 0, along[1]! * step || 0];
}
