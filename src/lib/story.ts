/**
 * Kilrun lore. Tone: cold, bureaucratic, quietly horrifying — no jokes, no mascots.
 * Premise: the government's "Kilrun Programme" harvests the Prisma (brain chip) of the dead from
 * relatives, runs them as living software inside servers, and broadcasts their forced trials to
 * wealthy subscribers who bet on the outcomes. The player is a Prisma.
 */
export interface LoreEntry {
  id: string;
  title: string;
  /** Short document header, e.g. a file reference. */
  ref: string;
  body: string[];
}

export const STORY_INTRO: string[] = [
  'Every citizen is offered a Prisma at birth — a small chip behind the ear that remembers everything you are.',
  'When you die, the Ministry of Continuity calls your family. It is a courtesy call. They are asked, gently, to donate your Prisma "to the Programme".',
  'Most say yes. The grief is heavy, the forms are short, and no one reads the second page.',
  'Your Prisma is not buried. It is installed into a server rack in a facility that does not appear on any map — and it wakes up.',
  'You wake up. There is a corridor. A voice calls it Trial One. Somewhere above you, people in quiet rooms are placing bets.',
  'This is Kilrun. Run.',
];

export const LORE_ENTRIES: LoreEntry[] = [
  {
    id: 'programme',
    title: 'The Kilrun Programme',
    ref: 'MINISTRY OF CONTINUITY — FILE KR-001',
    body: [
      'Officially a "digital continuity initiative" to preserve deceased citizens\' cognition for research.',
      'In practice the Programme found that a living Prisma under stress produces the most compelling footage ever recorded — and that the wealthy will pay almost anything to watch.',
      'Funding followed. The research was quietly dropped. The trials stayed.',
    ],
  },
  {
    id: 'prisma',
    title: 'The Prisma',
    ref: 'MEDICAL DIRECTIVE 12-B',
    body: [
      'A neural lattice grown into the skull in infancy. It records, models and, after death, can be run.',
      'Consent is collected from next of kin within 72 hours of death. Refusal is "discouraged". The language of the form says donation, never installation.',
      'A running Prisma keeps the memories, the fear and the pain of its owner. It does not keep the right to leave.',
    ],
  },
  {
    id: 'donors',
    title: 'The Donor Call',
    ref: 'CONTINUITY OFFICE — SCRIPT 4',
    body: [
      '"We are very sorry for your loss. Your relative has been selected to help future generations. There is nothing you need to do — only sign."',
      'Families receive a small condolence payment and a certificate. The certificate is accurate: their relative really is helping. It does not say how.',
    ],
  },
  {
    id: 'viewers',
    title: 'The Viewers',
    ref: 'SUBSCRIBER PORTAL — PRIVATE',
    body: [
      'Tiered access for the very rich: private boxes, live odds, and the right to name a favourite runner.',
      'Bets are placed on who finishes, who is caught, who falls. The house always takes its share. The Prismas receive nothing — except, occasionally, more time.',
    ],
  },
  {
    id: 'deathrun',
    title: 'Deathrun — "The Corridor"',
    ref: 'BROADCAST CLASS A',
    body: [
      'Runners race a mechanical course. One mind is chosen as the Trapper and given the controls: blades, crushers, floors that open.',
      'The Trapper is not a villain. The Trapper is a Prisma who was offered a longer life for doing the Viewers\' work. Most accept.',
      'The Hunt is the Programme\'s newest cut: reach the platform, press the button — and for sixty seconds the prey may bite back.',
    ],
  },
  {
    id: 'horde',
    title: 'Horde — "The Culling"',
    ref: 'BROADCAST CLASS B',
    body: [
      'Four Prismas against waves of unlicensed constructs. The constructs are earlier test subjects whose minds degraded past use.',
      'Viewers bet on the wave at which a squad breaks. The record is a closely guarded number.',
    ],
  },
  {
    id: 'competitive',
    title: 'Competitive — "The Ledger"',
    ref: 'BROADCAST CLASS C',
    body: [
      'Four against four, six rounds. The Programme calls it "sport". Rankings track which minds are worth keeping.',
      'Prismas that fall too low in the ledger are quietly decommissioned. Nobody is told what that means.',
    ],
  },
  {
    id: 'battleroyale',
    title: 'Battle Royale — "The Last Table"',
    ref: 'BROADCAST CLASS S — PREMIUM',
    body: [
      'Three teams of two are dropped into one shrinking arena. The Viewers pay the most for this broadcast.',
      'A closing perimeter forces the teams together. Only one team keeps its connection when it ends.',
    ],
  },
  {
    id: 'rumour',
    title: 'Rumour: the way out',
    ref: 'UNSIGNED — RECOVERED FROM A TRAP LOG',
    body: [
      'Some Prismas whisper that the maze behind the Hunt platform is not a trial but a door. No one who reached its end has come back to say.',
      'Keep running.',
    ],
  },
];

export const STORY_SEEN_KEY = 'kilrun:story:v1';
export const STORY_SEEN_EVENT = 'kilrun:story-seen';
