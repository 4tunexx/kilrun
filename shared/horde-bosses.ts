/** The fifty Horde bosses. Boss N arrives on the Nth boss wave, each tougher than the one before. */

export type BossAttack = 'slam' | 'charge' | 'summon' | 'storm' | 'acid' | 'fissure' | 'leap';

export interface BossDef {
  name: string;
  color: number;
  attacks: BossAttack[];
  /** Multiply the base boss's health and damage. */
  hp: number;
  damage: number;
  /** Multiplies the pause between moves (lower is busier). */
  pace: number;
  /** Fireballs per storm. */
  fireballs: number;
}

const NAMES = [
  'Ravager', 'Spitjaw', 'Emberlord', 'Behemoth', 'Gravemaw', 'Stormcaller', 'Bilefang', 'Warlord', 'Cinderback', 'Colossus',
  'Rotking', 'Blightmother', 'Ashreaver', 'Skullcrusher', 'Venomtide', 'Pyrewalker', 'Ironhide', 'Plaguebearer', 'Doomherald', 'Magmaul',
  'Sludgeborn', 'Hellstride', 'Bonegrinder', 'Corroder', 'Infernal Jarl', 'Dreadmarch', 'Mireking', 'Scorchfist', 'Grimtitan', 'Toxarch',
  'Meteor Sage', 'Nightbulk', 'Acid Regent', 'Furnace Heart', 'Earthsplitter', 'Murkqueen', 'Cataclysm', 'Gorehulk', 'Sulphur Prince', 'World Eater',
  'Ashen Tyrant', 'Bile Emperor', 'Starfall', 'Riftbreaker', 'The Devourer', 'Obsidian King', 'Pestilence', 'Armageddon', 'The Last Warden', 'Oblivion',
];

/** Signature move first; later bosses carry more of the others. */
const KITS: BossAttack[][] = [
  ['slam', 'charge', 'summon', 'fissure', 'storm', 'acid'],
  ['acid', 'summon', 'slam', 'charge', 'storm', 'fissure'],
  ['storm', 'slam', 'charge', 'summon', 'acid', 'fissure'],
  ['charge', 'slam', 'fissure', 'acid', 'summon', 'storm'],
  ['fissure', 'acid', 'summon', 'storm', 'slam', 'charge'],
  ['summon', 'storm', 'charge', 'acid', 'fissure', 'slam'],
];

const COLORS = [0x6d28d9, 0x4d7c0f, 0xc2410c, 0x9f1239, 0x475569, 0x1d4ed8, 0x0f766e, 0x92400e, 0x7f1d1d, 0x3730a3];

export const BOSSES: BossDef[] = NAMES.map((name, i) => ({
  name,
  color: COLORS[i % COLORS.length]!,
  // Every boss roars and leaps; the rest of the kit grows with its number.
  attacks: [...KITS[i % KITS.length]!.slice(0, Math.min(6, 2 + Math.floor(i / 8))), 'leap'],
  hp: 1 + i * 0.12,
  damage: 1 + i * 0.03,
  pace: Math.max(0.5, 1 - i * 0.01),
  fireballs: 3 + Math.floor(i / 6),
}));

/** The boss for this wave; past the fiftieth, the last one keeps coming (and wave scaling still grows it). */
export function bossForWave(wave: number, bossEvery = 5): BossDef {
  const n = Math.max(1, Math.ceil(wave / Math.max(1, bossEvery || 5)));
  return BOSSES[Math.min(BOSSES.length, n) - 1]!;
}
