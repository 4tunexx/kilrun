/** Shopping Mall, Hospital, Subway and Sewers. Survivors start in the south (-z). */
import type { MapDocument } from '../map-document';
import { finishPlace, paint, playable } from './horde-kit';
import { skyline } from './training-architecture';
import { ACCENT, createKit, type Kit } from './training-kit';
import { arenaWalls, jumpPad } from './training-maps';

/** Mall: two shop galleries over an open atrium with a dry fountain. */
export function createHordeMallMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Atrium floor', 0, 0, HALF_X * 2, HALF_Z * 2, 'white');
  arenaWalls(kit, HALF_X, HALF_Z, 6);
  const signs = ['#8a6f4d', '#5f7d86', '#7a5f68', '#6f7d5c'];
  for (const side of [-1, 1]) {
    floor('Gallery', side * 18.5, 0, 7, 28, 'grey', 3.2);
    box('Gallery rail', [side * 15.15, 3.2, 0], [0.2, 0.9, 20], 'dark');
    stairs('Escalator', side * 18.5, -19.4, '+z', 3, 9, 'dark');
    stairs('Escalator', side * 18.5, 19.4, '-z', 3, 9, 'dark');
    for (let i = 0; i <= 4; i += 1) box('Shop wall', [side * 19.5, 0, -12 + i * 6], [5, 2.7, 0.4], 'white');
    for (let i = 0; i < 4; i += 1) {
      const z = -9 + i * 6;
      box('Counter', [side * 20.5, 0, z], [1, 1, 3], 'dark');
      neon('Shop sign', [side * 16.9, 2.35, z], [0.1, 0.35, 3.4], signs[(i + (side + 1)) % 4]!);
    }
    jumpPad(kit, side * 12.6, 2, 13);
    lamp([side * 16, 5, 0], '#f1ead8', 0.8, 18);
  }
  // Balconies reaching out from each gallery, with a gap to leap.
  for (const side of [-1, 1]) {
    floor('Balcony', side * 11, 8, 8, 3, 'grey', 3.2);
    for (const z of [6.6, 9.4]) box('Balcony rail', [side * 11, 3.2, z], [6, 0.6, 0.2], 'dark');
  }

  // The fountain: a low rim to vault round a shallow pool and a centre block.
  for (const [x, z, w, d] of [[0, -3.6, 5, 0.5], [0, 2.6, 5, 0.5], [-3.6, -0.5, 0.5, 5], [3.6, -0.5, 0.5, 5]] as const) {
    box('Fountain rim', [x, 0, z], [w, 0.6, d], 'white');
  }
  paint(kit, 'Water', [0, 0.02, -0.5], [6.4, 0.04, 5.6], '#4f6f7d', false);
  box('Fountain stem', [0, 0, -0.5], [1.4, 2.2, 1.4], 'white');
  for (const x of [-9, 9]) for (const z of [-9, 14]) {
    box('Planter', [x, 0, z], [2.6, 0.8, 2.6], 'brick');
    paint(kit, 'Shrub', [x, 0.8, z], [1.8, 1.2, 1.8], '#4d6348');
  }
  for (const x of [-9, 9]) box('Bench', [x, 0, 2], [0.8, 0.6, 3.2], 'dark');
  box('Kiosk', [0, 0, 15], [4, 1.1, 2], 'dark');
  neon('Kiosk sign', [0, 2.8, 15], [3.4, 0.4, 0.15], '#8a6f4d');

  playable(kit, [[-10, 21, 1], [10, 21, 1], [-12, -5, 3], [12, -5, 5]], -18);
  skyline(kit, HALF_X, HALF_Z, 14);
  return finishPlace('Shopping Mall', kit, 'clear-day', {
    skyColor: '#8fa3b5', fogColor: '#8a98a5', fogDensity: 0.005, horizonColor: '#b8c4ce', voidColor: '#1a1f26',
    ambientIntensity: 0.85, sunIntensity: 1.1, sunColor: '#fff2dc',
  });
}

/** A hospital bed with a pillow end. */
function bed(kit: Kit, x: number, z: number) {
  kit.box('Bed', [x, 0, z], [2.4, 0.6, 1.2], 'white');
  paint(kit, 'Blanket', [x + 0.3, 0.6, z], [1.7, 0.12, 1.25], '#6d8a91', false);
  kit.box('Headboard', [x - 1.25, 0, z], [0.15, 1.2, 1.2], 'dark');
}

/** Hospital: two wards of curtained bays, a nurse station and a helipad deck. */
export function createHordeHospitalMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, perch, prop } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Ward floor', 0, 0, HALF_X * 2, HALF_Z * 2, 'white');
  arenaWalls(kit, HALF_X, HALF_Z, 5);
  for (const side of [-1, 1]) {
    for (let z = -10; z <= 14; z += 6) {
      box('Bay wall', [side * 18.5, 0, z], [7, 2.4, 0.3], 'white');
      paint(kit, 'Stripe', [side * 18.5, 1.3, z], [7.02, 0.2, 0.32], '#5f7d86', false);
    }
    for (let z = -7; z <= 11; z += 6) {
      bed(kit, side * 19, z);
      neon('Bay light', [side * 21.7, 2.6, z], [0.06, 0.1, 1.6], '#dfe9ec');
    }
    lamp([side * 15, 4.5, 2], '#e3eef2', 0.8, 18);
  }

  // Nurse station: a counter ring with a gap on each side.
  for (const x of [-3.2, 3.2]) {
    box('Desk', [x, 0, -0.6], [0.8, 1.1, 2.4], 'grey');
    box('Desk', [x, 0, 4.6], [0.8, 1.1, 2.4], 'grey');
  }
  for (const z of [-1.4, 5.4]) box('Desk', [0, 0, z], [3, 1.1, 0.8], 'grey');
  paint(kit, 'Cross', [0, 3.6, 2], [2.4, 0.7, 0.2], '#8f4448', false);
  paint(kit, 'Cross', [0, 2.75, 2], [0.7, 2.4, 0.21], '#8f4448', false);
  box('Cross post', [0, 0, 2], [0.3, 2.8, 0.3], 'dark');

  // Operating theatre screens and the helipad deck at the north end.
  for (const x of [-9, 9]) {
    box('Screen', [x, 0, 8], [3, 2, 0.3], 'grey');
    box('Screen', [x, 0, -6], [3, 2, 0.3], 'grey');
    prop('weapon-crate-long', [x, 0, 1], 90);
    box('Trolley', [x * 0.75, 0, 13], [1.6, 0.9, 0.8], 'dark');
  }
  perch('Helipad', 0, 20, 12, 7, 3.2, ACCENT);
  paint(kit, 'Pad mark', [0, 3.21, 20], [4, 0.03, 0.6], '#b59a52', false);
  for (const x of [-1.7, 1.7]) paint(kit, 'Pad mark', [x, 3.21, 20], [0.6, 0.03, 4], '#b59a52', false);
  stairs('Helipad stairs', -11.4, 20, '+x', 3, 9, 'grey');
  stairs('Helipad stairs', 11.4, 20, '-x', 3, 9, 'grey');
  jumpPad(kit, 0, 12.5, 13);

  playable(kit, [[-13, 20, 1], [13, 20, 1], [-12, -3, 3], [12, -3, 5]], -17);
  skyline(kit, HALF_X, HALF_Z, 14);
  return finishPlace('Hospital', kit, 'moonlit', {
    skyColor: '#22303a', fogColor: '#2b3a42', fogDensity: 0.01, horizonColor: '#3c515c', voidColor: '#0b1013',
    ambientIntensity: 0.9, sunIntensity: 0.8, sunColor: '#d7e6ee',
  });
}

/** An open-ended carriage along z with three doors a side and a roof to stand on. */
function carriage(kit: Kit, x: number, z: number) {
  for (const side of [-1.55, 1.55]) {
    for (const dz of [-5, 0, 5]) paint(kit, 'Carriage side', [x + side, 0, z + dz], [0.3, 2.7, 2.2], '#8b939a');
    paint(kit, 'Carriage band', [x + side * 1.02, 1.5, z], [0.05, 0.3, 12.2], '#8f4448', false);
  }
  kit.floor('Carriage roof', x, z, 3.4, 12.2, 'grey', 3.2);
  kit.neon('Carriage light', [x, 2.65, z], [0.2, 0.05, 10], '#dfe0c8');
}

/** Subway: two platforms, signal decks and two stopped trains on the track bed. */
export function createHordeSubwayMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Track bed', 0, 0, HALF_X * 2, HALF_Z * 2, 'dark');
  arenaWalls(kit, HALF_X, HALF_Z, 6);
  for (const x of [-5, -3, 3, 5]) paint(kit, 'Rail', [x, 0, 0], [0.18, 0.08, HALF_Z * 2], '#7d8288', false);
  for (const side of [-1, 1]) {
    box('Platform', [side * 16, 0, 0], [10, 1.4, 32], 'white');
    paint(kit, 'Platform edge', [side * 11.2, 1.4, 0], [0.4, 0.03, 32], '#b59a52', false);
    for (const z of [-2, 9]) stairs('Platform steps', side * 8.6, z, side > 0 ? '+x' : '-x', 4, 4, 'grey');
    for (const z of [-12, 1, 12]) box('Platform column', [side * 17, 1.4, z], [0.9, 4.4, 0.9], 'brick');
    box('Bench', [side * 19.5, 1.4, 6], [0.8, 0.6, 3.4], 'dark');
    stairs('Bridge stairs', side * 12.5, -11.4, '+z', 2.4, 5, 'grey', 1.4);
    neon('Station sign', [side * 21.7, 4, 0], [0.1, 0.7, 8], '#5f7d86');
    for (const z of [-10, 10]) lamp([side * 14, 5, z], '#efe6cf', 0.9, 18);
  }
  // Two signal decks, not one bridge: enemy route-finding cannot pass under a span.
  for (const side of [-1, 1]) floor('Signal deck', side * 11.5, -7, 5, 2.8, 'grey', 3.2);
  carriage(kit, -4.2, 2);
  carriage(kit, 4.2, 11);
  jumpPad(kit, 0, 3, 13);

  playable(kit, [[-18, 21, 1], [18, 21, 1], [-8, 3, 3], [0, 21, 5]], -19, [[-8, -8], [8, 6]]);
  skyline(kit, HALF_X, HALF_Z, 14);
  return finishPlace('Subway', kit, 'moonlit', {
    skyColor: '#141a20', fogColor: '#1b2026', fogDensity: 0.016, horizonColor: '#222b33', voidColor: '#07090b',
    ambientIntensity: 0.75, sunIntensity: 0.6, sunColor: '#c4ced6',
  });
}

/** Sewers: ledges either side, two dirty channels and two walls with tunnel mouths. */
export function createHordeSewersMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, prop } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Sewer floor', 0, 0, HALF_X * 2, HALF_Z * 2, 'grey');
  arenaWalls(kit, HALF_X, HALF_Z, 6);
  for (const x of [-9, 9]) paint(kit, 'Sludge', [x, 0.02, 0], [4, 0.04, HALF_Z * 2], '#43533c', false);
  for (const z of [-8, 8]) {
    for (const [x, w] of [[-10, 6], [0, 5], [10, 6]] as const) {
      box('Tunnel wall', [x, 0, z], [w, 3.2, 1], 'brick');
      box('Wall lip', [x, 3.2, z], [w + 0.4, 0.3, 1.4], 'dark');
    }
  }
  for (const side of [-1, 1]) {
    box('Ledge', [side * 17.5, 0, 0], [8, 1.4, 28], 'brick');
    stairs('Ledge steps', side * 17.5, -16.4, '+z', 4, 4, 'grey');
    stairs('Ledge steps', side * 17.5, 16.4, '-z', 4, 4, 'grey');
    // Fat pipes high on the walls, and the outfalls under them.
    paint(kit, 'Pipe', [side * 20.8, 3.8, 0], [1.6, 1.6, HALF_Z * 2], '#5c4a3c', false);
    for (const z of [-10, 0, 10]) {
      paint(kit, 'Pipe collar', [side * 20.8, 3.7, z], [1.9, 1.8, 0.5], '#3f342c', false);
      neon('Outfall light', [side * 21.6, 2.8, z + 4], [0.1, 0.25, 0.8], '#8fa878');
    }
    lamp([side * 15, 4.5, -12], '#c9b98a', 0.9, 18);
    lamp([side * 15, 4.5, 12], '#a8bf96', 0.9, 18);
  }
  for (const z of [-18, 0, 18]) paint(kit, 'Cross pipe', [0, 5, z], [HALF_X * 2, 0.7, 0.7], '#5c4a3c', false);
  for (const [x, z] of [[-4, -3], [-2.8, -3], [4, 3], [-5, 13], [5, -14]] as const) prop('drum', [x, 0, z]);
  box('Pump', [0, 0, 1], [3, 1.6, 2], 'dark');
  neon('Pump light', [0, 1.6, 1], [1, 0.08, 1], '#c9b98a');
  jumpPad(kit, 0, 13, 13);
  kit.perch('Pump deck', 0, 20, 10, 6, 3.2, ACCENT);
  stairs('Deck stairs', -10.4, 20, '+x', 3, 9, 'grey');

  playable(kit, [[-17, 20, 1], [17, 20, 1], [-17, -21, 3], [17, -21, 5]], -17, [[-7, 1], [7, -1]]);
  return finishPlace('Sewers', kit, 'blood-moon', {
    skyColor: '#141a12', fogColor: '#222b1e', fogDensity: 0.022, horizonColor: '#26301f', voidColor: '#090c07',
    ambientIntensity: 0.85, sunIntensity: 0.6, sunColor: '#c6d2ae',
  });
}
