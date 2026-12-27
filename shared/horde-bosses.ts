/** The fifty Horde bosses. Boss N arrives on the Nth boss wave, each tougher than the one before. */

export type BossAttack = 'slam' | 'charge' | 'summon' | 'storm' | 'acid' | 'fissure' | 'leap';

export const BOSS_ATTACKS: BossAttack[] = ['slam', 'charge', 'summon', 'storm', 'acid', 'fissure', 'leap'];

export interface BossDef {
  name: string;
  /** The line under the name when the boss is introduced. */
  title: string;
  /** A silly line of backstory, shown under the title. */
  story: string;
  color: number;
  attacks: BossAttack[];
  /** Multiply the base boss's health and damage. */
  hp: number;
  damage: number;
  /** Multiplies the pause between moves (lower is busier). */
  pace: number;
  /** Fireballs per storm. */
  fireballs: number;
  /** Multiplies the boss body's size. */
  size: number;
  spikes: number;
  /** Which introduction pose (index into BOSS_POSES); -1 = none. */
  pose: number;
  /** A custom .glb for this boss; empty = the standard body. */
  modelUrl: string;
  /** Shop skins the boss wears (StoreItem ids). */
  skins: string[];
}

const NAMES = [
  'Ravager', 'Spitjaw', 'Emberlord', 'Behemoth', 'Gravemaw', 'Stormcaller', 'Bilefang', 'Warlord', 'Cinderback', 'Colossus',
  'Rotking', 'Blightmother', 'Ashreaver', 'Skullcrusher', 'Venomtide', 'Pyrewalker', 'Ironhide', 'Plaguebearer', 'Doomherald', 'Magmaul',
  'Sludgeborn', 'Hellstride', 'Bonegrinder', 'Corroder', 'Infernal Jarl', 'Dreadmarch', 'Mireking', 'Scorchfist', 'Grimtitan', 'Toxarch',
  'Meteor Sage', 'Nightbulk', 'Acid Regent', 'Furnace Heart', 'Earthsplitter', 'Murkqueen', 'Cataclysm', 'Gorehulk', 'Sulphur Prince', 'World Eater',
  'Ashen Tyrant', 'Bile Emperor', 'Starfall', 'Riftbreaker', 'The Devourer', 'Obsidian King', 'Pestilence', 'Armageddon', 'The Last Warden', 'Oblivion',
];

const TITLES = [
  'The Arm Breaker', 'He Who Drools', 'Burns For Nothing', 'The Walking Mountain', 'Hungry Ground',
  'Thunder With Legs', 'Do Not Lick', 'Undefeated, Allegedly', 'Back On Fire', 'Too Big To Miss',
  'Smells Like A Crown', 'Mother Of Rot', 'Leaves Only Ashes', 'Headache Guaranteed', 'The Green Wave',
  'Never Stops Walking', 'Skin Like A Vault', 'Bring Your Own Mask', 'Bad News First', 'Liquid Hot Temper',
  'Born In A Drain', 'Longest Legs In Hell', 'Chews Gravel', 'Melts Your Plans', 'Royalty, Unpleasant',
  'Marches Over You', 'Swamp Landlord', 'Warm Handshakes', 'Sad Big Man', 'Professor Of Poison',
  'Reads The Sky', 'Blocks The Exit', 'Corrosive Personality', 'Runs Very Hot', 'Personal Earthquake',
  'Do Not Swim', 'End Of Days, Early', 'All Fists', 'Stinks Magnificently', 'Still Hungry',
  'Rules The Cinders', 'Spits With Purpose', 'Falls On You', 'Breaks The Rules', 'Skips The Starter',
  'Glass Teeth', 'Catch It All', 'The Big Finish', 'Nobody Passes', 'Nothing After This',
];

const STORIES = [
  "Broke 40 arms. Says 39 were accidents.",
  "Hasn't closed their mouth since birth. The floor has complaints.",
  "Sneezed in a library once. There is no library.",
  "Takes one step. Three villages file noise reports.",
  "Ate a whole graveyard and asked for the dessert menu.",
  "Yells the weather so loudly the weather obeys.",
  "Brushes their teeth with old socks. It shows.",
  "Has never lost a fight they remembered to write down.",
  "Sat on a campfire in 2009. Still pretending it was on purpose.",
  "Can't fit through doors, so they remove the doors.",
  "Crown found in a bin. Smell included at no extra charge.",
  "Raised nine hundred children. Washed none of them.",
  "Burned the dinner, the kitchen and then the postcode.",
  "Offers free head massages. Nobody survives the first one.",
  "Surfed a sewage wave to work. Every single day.",
  "Forgot how to stop walking sometime last spring.",
  "Bathes in engine oil and calls it skincare.",
  "Coughs on the buffet. Licks the serving spoon.",
  "Only ever arrives with terrible news and worse breath.",
  "Lost an argument with soup. Has been angry ever since.",
  "Born in a shower drain. Still has the hair to prove it.",
  "Skipped arm day for leg day. For eleven years.",
  "Chews rocks to relax. Spits gravel to say hello.",
  "Their hugs dissolve furniture. Their handshakes dissolve you.",
  "Insists on being called Jarl. Cannot spell it.",
  "Marched in a parade alone. Stamped on the band.",
  "Charges rent to frogs. The frogs are behind on payments.",
  "High-fives at 900 degrees. Wonders why friends leave.",
  "Just wanted to be small. Takes it out on you.",
  "Has a degree in poison. Printed it themself, in poison.",
  "Calls down meteors because their TV signal is bad.",
  "Blocks the fridge, the hallway and your only way out.",
  "Says something nasty, then the floor melts. Every time.",
  "Sweats lava. Refuses to discuss deodorant.",
  "Stomps when the Wi-Fi drops. Which is always.",
  "The bog queen. Smells like a gym bag left in July.",
  "Scheduled the apocalypse early to avoid traffic.",
  "Has fists for hands, fists for feet and a fist for a brain.",
  "One fart cleared a continent. Still proud of it.",
  "Ate the last world. Kept the receipt. Wants a refund.",
  "Rules a pile of ash with a very serious face.",
  "Practised spitting for years. Won three county medals.",
  "Cannot jump well. Falls incredibly well.",
  "Read the rules once, got bored, tore reality instead.",
  "Skips the starter and goes straight to eating you.",
  "Made of black glass. Cries if you leave fingerprints.",
  "Never washed their hands. Not once. Not ever.",
  "Saved every bad mood for one very big Tuesday.",
  "Guarded a door for 900 years. Nobody said which door.",
  "The final boss. Also the reason the bathroom is closed.",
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
  title: TITLES[i]!,
  story: STORIES[i]!,
  color: COLORS[i % COLORS.length]!,
  // Every boss roars and leaps; the rest of the kit grows with its number.
  attacks: [...KITS[i % KITS.length]!.slice(0, Math.min(6, 2 + Math.floor(i / 8))), 'leap'],
  hp: 1 + i * 0.12,
  damage: 1 + i * 0.03,
  pace: Math.max(0.5, 1 - i * 0.01),
  fireballs: 3 + Math.floor(i / 6),
  size: 1,
  spikes: 6,
  pose: i % 7,
  modelUrl: '',
  skins: [],
}));

/** The boss for this wave; past the fiftieth, the last one keeps coming (and wave scaling still grows it). */
export function bossForWave(wave: number, bossEvery = 5): BossDef {
  const n = Math.max(1, Math.ceil(wave / Math.max(1, bossEvery || 5)));
  return BOSSES[Math.min(BOSSES.length, n) - 1]!;
}
