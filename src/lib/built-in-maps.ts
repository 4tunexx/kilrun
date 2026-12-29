/**
 * What a mode plays on until an admin makes a map MAIN for it. Without this a match
 * started on one empty pad. The match server and every player build the same map from
 * here, so both sides must come out identical (see built-in-maps.test.ts).
 */
import type { MapDocument } from '@/components/game/editor/map-document';
import {
  TRAINING_COMPETITIVE_NAME,
  createTrainingCompetitiveMap,
} from '@/components/game/editor/templates/arena-map';
import {
  TRAINING_ROYALE_NAME,
  createTrainingRoyaleMap,
} from '@/components/game/editor/templates/last-table-map';
import {
  TRAINING_DEATHRUN_NAME,
  createTrainingDeathrunMap,
} from '@/components/game/editor/templates/training-maps';

export interface BuiltInMap {
  id: string;
  name: string;
  document: MapDocument;
}

// Horde is not here: its places are built in already (see horde-place).
const BUILT_IN: Record<string, { name: string; create: () => MapDocument }> = {
  deathrun: { name: TRAINING_DEATHRUN_NAME, create: createTrainingDeathrunMap },
  competitive: { name: TRAINING_COMPETITIVE_NAME, create: createTrainingCompetitiveMap },
  battleroyale: { name: TRAINING_ROYALE_NAME, create: createTrainingRoyaleMap },
};

export function builtInMap(mode: string): BuiltInMap | null {
  const entry = BUILT_IN[mode];
  return entry ? { id: `built-in-${mode}`, name: entry.name, document: entry.create() } : null;
}
