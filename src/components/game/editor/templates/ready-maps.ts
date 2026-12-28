/** Every ready-made map there is, for the engine's start screen, menus and command search. */
import { HORDE_PLACES } from '@shared/horde-levels';
import type { MapDocument } from '../map-document';
import { createDeathrunHuntMap } from './deathrun-hunt-map';
import { createDustfallOutpostMap, DUSTFALL_NAME } from './dustfall-outpost-map';
import { createHordePlaceMap } from './horde-places';
import { TRAINING_MAPS } from './training-maps';

export interface ReadyMap {
  command: string;
  label: string;
  create: () => MapDocument;
}

export const READY_MAPS: readonly ReadyMap[] = [
  ...TRAINING_MAPS.map(({ command, label, create }) => ({ command, label, create: () => create() })),
  { command: 'tpl-isle', label: DUSTFALL_NAME, create: () => createDustfallOutpostMap() },
  { command: 'tpl-hunt', label: 'Deathrun Hunt — Deathrun', create: () => createDeathrunHuntMap() },
  ...HORDE_PLACES.map(({ id, name }) => ({ command: `tpl-horde-${id}`, label: `${name} — Horde`, create: () => createHordePlaceMap(id) })),
];
