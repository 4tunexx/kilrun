/** Horde levels: five waves and a boss each, a new place every five levels. */
export interface HordePlace {
  id: string;
  name: string;
}

/** In play order. After the last one they come round again. */
export const HORDE_PLACES: readonly HordePlace[] = [
  { id: 'prison', name: 'Cell Block' },
  { id: 'construction', name: 'Unfinished Level' },
  { id: 'mall', name: 'Viewers’ Atrium' },
  { id: 'hospital', name: 'Donor Ward' },
  { id: 'subway', name: 'Transit Line' },
  { id: 'sewers', name: 'Coolant Drains' },
  { id: 'factory', name: 'Assembly Line' },
  { id: 'dockyard', name: 'Cargo Bay' },
  { id: 'graveyard', name: 'Decommission Yard' },
  { id: 'lab', name: 'Prisma Core' },
];

export const LEVELS_PER_PLACE = 5;
export const MAX_LEVEL = 50;
/** The break after a level: the "cleared" screen, healing, shopping, moving on. */
export const LEVEL_BREAK_MS = 14_000;
/** How far into the break the squad is moved to a new place. */
export const PLACE_SWAP_AT_MS = 4_000;
/** Credits a checkpoint start is given for each wave it skips. */
export const CREDITS_PER_SKIPPED_WAVE = 150;

export const levelOfWave = (wave: number, every = 5) => Math.max(1, Math.ceil(wave / Math.max(1, every)));
/** "Level 2 · Wave 3 of 5", from the match's running wave number. */
export const levelLabel = (wave: number, wavesPerLevel = LEVELS_PER_PLACE) => {
  const w = Math.max(1, wave);
  return `Level ${levelOfWave(w, wavesPerLevel)} · Wave ${((w - 1) % wavesPerLevel) + 1} of ${wavesPerLevel}`;
};

export const firstWaveOfLevel = (level: number, every = 5) => (Math.max(1, level) - 1) * Math.max(1, every) + 1;

export const placeOfLevel = (level: number): HordePlace =>
  HORDE_PLACES[Math.floor((Math.max(1, level) - 1) / LEVELS_PER_PLACE) % HORDE_PLACES.length]!;

/** The last level of every place is fought with the lights down. */
export const isDarkLevel = (level: number) => level % LEVELS_PER_PLACE === 0;

export const placeKeyOf = (level: number) => `${placeOfLevel(level).id}${isDarkLevel(level) ? ':dark' : ''}`;

export const parsePlaceKey = (key: string) => {
  const [id, mood] = key.split(':');
  return { id: id ?? '', dark: mood === 'dark' };
};

/** Levels a match may start at: the first level of every place already reached. */
export function checkpoints(highestLevelCleared: number): number[] {
  const out: number[] = [1];
  for (let level = 1 + LEVELS_PER_PLACE; level <= Math.min(MAX_LEVEL, highestLevelCleared + 1); level += LEVELS_PER_PLACE) {
    out.push(level);
  }
  return out;
}
