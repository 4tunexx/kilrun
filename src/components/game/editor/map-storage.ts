import { cleanAreas } from './map-areas';
import { packWeaponDef } from './map-document';
import type { EditorEntity, MapDocument, MapEnvironment } from './map-document';
import { createEmptyMap, defaultAnimation, ensureEnvironment, generateId, getMapGameMode, inheritDeathrunDefaults } from './map-document';
import type { KilrunMode } from '@/lib/game-modes';
import { KILRUN_MODES, normalizeKilrunMode, resolveModeBase } from '@/lib/game-modes';
import { getActivePlayMapIdForMode } from './prefab-storage';
import { healLegacyCatalogFootprints } from './prototype-catalog';
import { isQuotaError, shrinkStoredText, unpackText, writeStoredText } from './map-text-store';
import { deleteMapOnDesktop, syncMapToDesktop } from '@/lib/engine/desktop-bridge';

const INDEX_KEY = 'kilrun.mapIndex.v1';
const DOC_PREFIX = 'kilrun.mapDoc.v1.';
const THUMB_PREFIX = 'kilrun.mapThumb.v1.';
const CORRUPT_SUFFIX = '.corrupt';

export interface MapListItem {
  id: string;
  name: string;
  updatedAt: string;
  createdAt?: string;
  gameMode?: KilrunMode;
  entityCount?: number;
  floorCount?: number;
  trapCount?: number;
  hazardCount?: number;
  sizeBytes?: number;
  hasThumbnail?: boolean;
  /** Set when the stored JSON could not be parsed. The raw text is kept for recovery. */
  corrupt?: boolean;
  corruptError?: string;
}

export interface MapStats {
  entityCount: number;
  floorCount: number;
  trapCount: number;
  hazardCount: number;
  buttonCount: number;
  spawnCount: number;
  sizeBytes: number;
  createdAt?: string;
  updatedAt?: string;
  gameMode: KilrunMode;
}

function isIndexRow(v: unknown): v is MapListItem {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as MapListItem).id === 'string' &&
    (v as MapListItem).id.length > 0 &&
    typeof (v as MapListItem).name === 'string' &&
    typeof (v as MapListItem).updatedAt === 'string'
  );
}

/**
 * Rebuild the index from the stored map documents. Used when the index key is
 * unparseable or not an array, so one bad write can never orphan every map.
 */
function rebuildIndexFromDocs(): MapListItem[] {
  const rows: MapListItem[] = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(DOC_PREFIX) || key.endsWith(CORRUPT_SUFFIX)) continue;
      const id = key.slice(DOC_PREFIX.length);
      const stored = localStorage.getItem(key);
      if (!stored) continue;
      try {
        const raw = unpackText(stored);
        const doc = normalizeMapDocument(JSON.parse(raw) as MapDocument);
        rows.push(indexEntryFromDoc(id, doc, raw));
      } catch {
        // Unreadable doc: leave it out of the index; loadMapDetailed keeps a .corrupt copy.
      }
    }
  } catch {
    return [];
  }
  return rows;
}

function readIndex(): MapListItem[] {
  if (typeof window === 'undefined') return [];
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Map index is not an array');
    // Drop malformed rows and duplicate ids instead of crashing list/save.
    const seen = new Set<string>();
    return parsed.filter(isIndexRow).filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
  } catch {
    // Keep the damaged index for recovery, then rebuild from the docs.
    if (raw) {
      try {
        localStorage.setItem(INDEX_KEY + CORRUPT_SUFFIX, raw);
      } catch {
        /* quota */
      }
    }
    const rebuilt = rebuildIndexFromDocs();
    try {
      localStorage.setItem(INDEX_KEY, JSON.stringify(rebuilt));
    } catch {
      /* quota — in-memory rebuild is still returned */
    }
    return rebuilt;
  }
}

function writeIndex(items: MapListItem[]) {
  try {
    writeStoredText(INDEX_KEY, JSON.stringify(items), DOC_PREFIX);
  } catch (err) {
    if (isQuotaError(err)) {
      throw new Error(
        'Browser storage is full — the map was saved but could not be added to the map list. Delete unused maps or large embeds and save again.'
      );
    }
    throw err;
  }
}

export function computeMapStats(doc: MapDocument, json?: string): MapStats {
  const ents = doc.entities ?? [];
  const serialized = json ?? JSON.stringify(doc);
  return {
    entityCount: ents.length,
    floorCount: ents.filter((e) => e.model?.includes('floor')).length,
    trapCount: ents.filter((e) => e.kind === 'trap').length,
    hazardCount: ents.filter(
      (e) => e.kind === 'hazard' || e.hazard?.enabled || e.kind === 'red_zone'
    ).length,
    buttonCount: ents.filter((e) => e.kind === 'button').length,
    spawnCount: ents.filter(
      (e) =>
        e.kind === 'start' ||
        e.kind === 'finish' ||
        e.kind === 'spawn_runner' ||
        e.kind === 'spawn_trapper' ||
        e.kind === 'spawn_monster' ||
        e.kind === 'spawn_team_a' ||
        e.kind === 'spawn_team_b' ||
        e.kind === 'spawn_team_c'
    ).length,
    sizeBytes: new Blob([serialized]).size,
    createdAt: doc.meta?.createdAt,
    updatedAt: doc.meta?.updatedAt,
    gameMode: getMapGameMode(doc),
  };
}

function indexEntryFromDoc(id: string, doc: MapDocument, serialized: string): MapListItem {
  const stats = computeMapStats(doc, serialized);
  return {
    id,
    name: doc.name,
    gameMode: stats.gameMode,
    updatedAt: doc.meta?.updatedAt ?? new Date().toISOString(),
    createdAt: doc.meta?.createdAt,
    entityCount: stats.entityCount,
    floorCount: stats.floorCount,
    trapCount: stats.trapCount,
    hazardCount: stats.hazardCount,
    sizeBytes: stats.sizeBytes,
    hasThumbnail: !!localStorage.getItem(THUMB_PREFIX + id),
  };
}

/** Rebuild missing stats on older index rows (in-memory only — safe in React render). */
export function listMaps(filterMode?: KilrunMode): MapListItem[] {
  const index = readIndex();
  const enriched = index.map((item) => {
    if (
      item.entityCount != null &&
      item.sizeBytes != null &&
      item.createdAt &&
      item.gameMode
    ) {
      return {
        ...item,
        hasThumbnail: !!localStorage.getItem(THUMB_PREFIX + item.id),
      };
    }
    const detailed = loadMapDetailed(item.id);
    if (!detailed.ok) {
      return {
        ...item,
        corrupt: true,
        corruptError: detailed.error,
        hasThumbnail: !!localStorage.getItem(THUMB_PREFIX + item.id),
      };
    }
    return indexEntryFromDoc(item.id, detailed.doc, JSON.stringify(detailed.doc));
  });
  const sorted = enriched.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (!filterMode) return sorted;
  return sorted.filter((m) => normalizeKilrunMode(m.gameMode) === filterMode);
}

export function saveMap(
  id: string,
  doc: MapDocument,
  opts?: { thumbnailDataUrl?: string | null; skipDesktopSync?: boolean }
): void {
  const updatedAt = new Date().toISOString();
  const next: MapDocument = {
    ...doc,
    gameMode: getMapGameMode(doc),
    environment: ensureEnvironment(doc),
    meta: { ...doc.meta, updatedAt, createdAt: doc.meta?.createdAt ?? updatedAt },
  };
  const serialized = JSON.stringify(next);
  try {
    writeStoredText(DOC_PREFIX + id, serialized, DOC_PREFIX);
  } catch (err) {
    if (isQuotaError(err)) {
      throw new Error(
        'This browser has no room left for "' + (next.name || 'this map') + '". Delete local maps you no longer need.'
      );
    }
    throw err;
  }
  if (opts?.thumbnailDataUrl) {
    try {
      localStorage.setItem(THUMB_PREFIX + id, opts.thumbnailDataUrl);
    } catch {
      // quota — skip thumb
    }
  }
  const index = readIndex().filter((m) => m.id !== id);
  index.push(indexEntryFromDoc(id, next, serialized));
  writeIndex(index);
  if (!opts?.skipDesktopSync) {
    const thumb =
      opts?.thumbnailDataUrl ??
      (typeof window !== 'undefined' ? localStorage.getItem(THUMB_PREFIX + id) : null);
    syncMapToDesktop({ id, serialized, thumbnail: thumb });
  }
}

const finiteVec = (v: unknown, fallback: [number, number, number], nonZero = false): [number, number, number] => {
  if (!Array.isArray(v)) return [...fallback];
  return [0, 1, 2].map((i) => {
    const n = Number(v[i]);
    return Number.isFinite(n) && !(nonZero && n === 0) ? n : fallback[i]!;
  }) as [number, number, number];
};

/** Files from older versions or other tools: make every entity safe to load. */
function sanitizeEntities(entities: EditorEntity[]): EditorEntity[] {
  const seen = new Set<string>();
  return entities.map((e) => {
    let id = e.id;
    if (seen.has(id)) id = generateId();
    seen.add(id);
    return {
      ...e,
      id,
      name: typeof e.name === 'string' ? e.name : String(e.kind ?? 'Object'),
      position: finiteVec(e.position, [0, 0, 0]),
      rotation: finiteVec(e.rotation, [0, 0, 0]),
      scale: finiteVec(e.scale, [1, 1, 1], true),
      animation: e.animation && typeof e.animation === 'object' ? e.animation : defaultAnimation(),
    };
  });
}

function normalizeMapDocument(doc: MapDocument): MapDocument {
  doc.gameMode = getMapGameMode(doc);
  doc.environment = ensureEnvironment(doc) as MapEnvironment;
  if (!Array.isArray(doc.layers) || doc.layers.length === 0) {
    doc.layers = [
      { id: 'layer_floor', name: 'Floor', visible: true, locked: false, order: 0 },
      { id: 'layer_props', name: 'Props', visible: true, locked: false, order: 1 },
      { id: 'layer_spawns', name: 'Spawns', visible: true, locked: false, order: 2 },
    ];
  }
  if (Array.isArray(doc.entities)) {
    doc.entities = doc.entities.filter(
      (e) => !!e && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string'
    );
    doc.entities = sanitizeEntities(doc.entities);
  }
  const floorId = doc.layers[0]?.id;
  if (floorId && Array.isArray(doc.entities)) {
    doc.entities = doc.entities.map((e) => ({
      ...e,
      layerId: e.layerId || floorId,
    }));
  }
  // Old maps persisted the (wrong) hand-written catalog footprint as each
  // prop's collisionSize at placement time — heal to the exact GLB bounds so
  // collision matches the visible mesh even before the editor re-measures.
  if (Array.isArray(doc.entities)) {
    doc.entities = healLegacyCatalogFootprints(doc.entities);
  }
  if (typeof doc.gridSize !== 'number' || !(doc.gridSize > 0)) {
    doc.gridSize = 1;
  }
  if (!Array.isArray(doc.entities)) doc.entities = [];
  if (doc.areas !== undefined) doc.areas = cleanAreas(doc.areas);
  if (doc.weaponDef) doc.weaponDef = packWeaponDef(doc.weaponDef);
  return doc;
}

export function loadMap(id: string): MapDocument | null {
  const result = loadMapDetailed(id);
  return result.ok ? result.doc : null;
}

export type LoadMapResult =
  | { ok: true; doc: MapDocument }
  | { ok: false; error: string; raw: string | null };

/** Load a map and, on parse failure, keep the raw text so the entry can be recovered. */
export function loadMapDetailed(id: string): LoadMapResult {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(DOC_PREFIX + id);
    if (!raw) return { ok: false, error: 'Map not found', raw: null };
    raw = unpackText(raw);
    const doc = JSON.parse(raw) as MapDocument;
    return { ok: true, doc: normalizeMapDocument(doc) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid map data';
    if (raw) {
      try {
        writeStoredText(DOC_PREFIX + id + CORRUPT_SUFFIX, raw, DOC_PREFIX);
      } catch {
        /* quota */
      }
    }
    return { ok: false, error: message, raw };
  }
}

export function getCorruptMapRaw(id: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DOC_PREFIX + id + CORRUPT_SUFFIX);
    return raw && unpackText(raw);
  } catch {
    return null;
  }
}

export function getMapThumbnail(id: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(THUMB_PREFIX + id);
}

/** Store a remote/cloud thumbnail URL (or data URL) into local thumb cache. */
export function setMapThumbnail(id: string, url: string | null | undefined) {
  if (typeof window === 'undefined' || !url) return;
  try {
    localStorage.setItem(THUMB_PREFIX + id, url);
  } catch {
    /* quota */
  }
}

/** Missing here, or saved later in the cloud. Reads only the map list, not the maps. */
export function isCloudMapNewer(row: { localId: string | null; id: string; updatedAt: string }): boolean {
  const localId = row.localId?.trim() || row.id;
  const local = readIndex().find((m) => m.id === localId);
  if (!local?.updatedAt || localStorage.getItem(DOC_PREFIX + localId) === null) return true;
  return row.updatedAt.localeCompare(local.updatedAt) > 0;
}

/**
 * Merge cloud maps into localStorage so another device sees the same drafts
 * and Active MAIN. Cloud wins when it is newer (or local is missing).
 */
export function hydrateCloudMapsIntoLocal(
  rows: Array<{
    localId: string | null;
    id: string;
    name: string;
    isActive: boolean;
    updatedAt: string;
    thumbnailUrl: string | null;
    /** Absent when the caller knows this browser's copy is current. */
    document?: MapDocument;
  }>,
  mode: KilrunMode,
  setActive: (mode: KilrunMode, mapId: string | null) => void,
  opts?: { force?: boolean }
): { pulled: number; activeLocalId: string | null; failed: string[] } {
  let pulled = 0;
  const failed: string[] = [];
  let activeLocalId: string | null = null;
  shrinkStoredText(DOC_PREFIX);
  for (const row of rows) {
    const localId = row.localId?.trim() || row.id;
    if (row.document && (opts?.force === true || isCloudMapNewer(row))) {
      const doc: MapDocument = {
        ...row.document,
        name: row.name || row.document.name || 'Untitled map',
        gameMode: mode,
      };
      try {
        saveMap(localId, doc);
        setMapThumbnail(localId, row.thumbnailUrl);
        pulled += 1;
      } catch (err) {
        // One map that doesn't fit must not keep the others from arriving.
        console.warn('[map cloud sync]', doc.name, err);
        failed.push(doc.name);
        continue;
      }
    } else if (row.thumbnailUrl && !getMapThumbnail(localId)) {
      setMapThumbnail(localId, row.thumbnailUrl);
    }
    if (row.isActive) {
      activeLocalId = localId;
      setActive(mode, localId);
    }
  }
  return { pulled, activeLocalId, failed };
}

export function shouldAdoptCloudMapDocument(
  openDoc: MapDocument,
  savedSnapshot: string,
  cloudUpdatedAt: string
): boolean {
  if (JSON.stringify(openDoc) !== savedSnapshot) return false;
  const localUpdatedAt = openDoc.meta?.updatedAt ?? '';
  return !localUpdatedAt || cloudUpdatedAt.localeCompare(localUpdatedAt) > 0;
}

export function deleteMap(id: string): void {
  localStorage.removeItem(DOC_PREFIX + id);
  localStorage.removeItem(THUMB_PREFIX + id);
  localStorage.removeItem(DOC_PREFIX + id + CORRUPT_SUFFIX);
  writeIndex(readIndex().filter((m) => m.id !== id));
  deleteMapOnDesktop(id);
}

export function duplicateMap(id: string, newName?: string): string | null {
  const doc = loadMap(id);
  if (!doc) return null;
  // Timestamp-only id — a fast double-click on "Duplicate" could produce
  // the same id twice within one millisecond, and saveMap() would silently
  // overwrite the first copy. generateId() adds a random component so this
  // can't happen (prefab-storage.ts's savePrefab fixed the identical bug).
  const newId = generateId('map');
  const now = new Date().toISOString();
  const copy: MapDocument = {
    ...doc,
    name: newName ?? `${doc.name} Copy`,
    gameMode: getMapGameMode(doc),
    meta: { createdAt: now, updatedAt: now },
  };
  const thumb = getMapThumbnail(id);
  saveMap(newId, copy, { thumbnailDataUrl: thumb });
  return newId;
}

/** Two maps with one name make "live still uses X, not X" and the map picker unreadable. */
export function uniqueMapName(name: string): string {
  const taken = new Set(readIndex().map((m) => m.name));
  let unique = name;
  for (let n = 2; taken.has(unique); n += 1) unique = `${name} ${n}`;
  return unique;
}

export function createNewMap(
  name = 'Untitled Map',
  gameMode: KilrunMode = 'deathrun'
): { id: string; doc: MapDocument } {
  const id = generateId('map');
  const doc = withDeathrunDefaults(createEmptyMap(uniqueMapName(name), gameMode));
  saveMap(id, doc);
  return { id, doc };
}

/** The local copy of the Active Deathrun map — the studio's look-and-feel reference. */
export function loadDeathrunReferenceMap(): MapDocument | null {
  try {
    const id = getActivePlayMapIdForMode('deathrun');
    return id ? loadMap(id) : null;
  } catch {
    return null;
  }
}

/**
 * New maps (any mode) start with the Deathrun map's camera, HUD, combat feel and environment.
 * Pass keepEnvironment for templates that ship their own atmosphere.
 */
export function withDeathrunDefaults(doc: MapDocument, opts: { keepEnvironment?: boolean } = {}): MapDocument {
  return inheritDeathrunDefaults(doc, loadDeathrunReferenceMap(), { force: true, skipEnvironment: opts.keepEnvironment });
}

/** Ensure older maps without floors get starter pads so Deathrun + thumbs work. */
export function ensureStarterFloors(doc: MapDocument): MapDocument {
  const mode = getMapGameMode(doc);
  // Horde / competitive templates already ship with arena floors.
  if (resolveModeBase(mode) !== 'deathrun') return doc;

  const hasFloor = (doc.entities ?? []).some((e) => e.model?.includes('floor'));
  if (hasFloor) return doc;

  const floorLayer =
    doc.layers.find((l) => /floor/i.test(l.name))?.id ?? doc.layers[0]?.id ?? 'layer_floor';

  const mkFloor = (name: string, z: number, scale: [number, number, number]) => ({
    id: `ent_floor_${Math.random().toString(36).slice(2, 9)}`,
    name,
    kind: 'prop' as const,
    model: 'floor-square',
    layerId: floorLayer,
    position: [0, 0, z] as [number, number, number],
    rotation: [0, 0, 0] as [number, number, number],
    scale,
    color: '#3d5a80',
  });

  return {
    ...doc,
    gameMode: mode,
    entities: [
      mkFloor('Start Floor', 0, [2, 1, 2]),
      mkFloor('Course Floor', 8, [1.5, 1, 1.5]),
      mkFloor('End Floor', 16, [2, 1, 2]),
      ...(doc.entities ?? []),
    ],
  };
}

/** Load map and backfill floors if needed (persists when mutated). */
export function loadMapPlayable(id: string): MapDocument | null {
  const doc = loadMap(id);
  if (!doc) return null;
  const next = ensureStarterFloors(doc);
  if (next !== doc) {
    saveMap(id, next);
    return next;
  }
  return doc;
}

export function exportJson(doc: MapDocument): string {
  return JSON.stringify(doc, null, 2);
}

export function importJson(text: string): MapDocument {
  let parsed: MapDocument;
  try {
    parsed = JSON.parse(text) as MapDocument;
  } catch {
    throw new Error('Invalid map JSON (file is not valid JSON)');
  }
  if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !Array.isArray(parsed.entities)) {
    throw new Error('Invalid map JSON');
  }
  return normalizeMapDocument(parsed);
}

export function formatBytes(n?: number): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function ensureStarterMap(): { id: string; doc: MapDocument } {
  // Prefer the locally marked Active/MAIN map so opening the editor without
  // an id doesn't resurrect an older prototype sitting first in the index.
  for (const mode of KILRUN_MODES) {
    const activeId = getActivePlayMapIdForMode(mode);
    if (!activeId) continue;
    const activeDoc = loadMap(activeId);
    if (activeDoc) return { id: activeId, doc: activeDoc };
  }
  const existing = listMaps()[0];
  if (existing) {
    const doc = loadMap(existing.id);
    if (doc) return { id: existing.id, doc };
  }
  return createNewMap('Deathrun Prototype 1', 'deathrun');
}

/** Mood / sky+fog+floor packages for World tab. */
export const MOOD_PRESETS: {
  id: string;
  label: string;
  env: Partial<MapEnvironment>;
}[] = [
  {
    id: 'cavern',
    label: 'Cavern',
    env: {
      sky: 'cavern',
      skyColor: '#0a1220',
      fogColor: '#0c1830',
      fogDensity: 0.022,
      floor: 'grid',
      floorColor: '#1a2740',
    },
  },
  {
    id: 'neon',
    label: 'Neon Arena',
    env: {
      sky: 'custom',
      skyColor: '#050510',
      fogColor: '#1a0530',
      fogDensity: 0.018,
      floor: 'solid',
      floorColor: '#120820',
    },
  },
  {
    id: 'dusk',
    label: 'Dusk',
    env: {
      sky: 'dusk',
      skyColor: '#1a1028',
      fogColor: '#2a1838',
      fogDensity: 0.015,
      floor: 'solid',
      floorColor: '#2a2030',
    },
  },
  {
    id: 'bright',
    label: 'Bright',
    env: {
      sky: 'bright',
      skyColor: '#87b8e8',
      fogColor: '#c8d8e8',
      fogDensity: 0.006,
      floor: 'grid',
      floorColor: '#4a6080',
    },
  },
  {
    id: 'void',
    label: 'Void',
    env: {
      sky: 'void',
      skyColor: '#000000',
      fogColor: '#000000',
      fogDensity: 0.04,
      floor: 'void',
      floorColor: '#000000',
    },
  },
];
