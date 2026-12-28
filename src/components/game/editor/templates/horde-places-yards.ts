/** Assembly Line, Cargo Bay, Decommission Yard and Prisma Core. Survivors start in the south (-z). */
import type { MapDocument } from '../map-document';
import { finishPlace, paint, playable } from './horde-kit';
import { darkness, windowWall } from './training-architecture';
import { ACCENT, createKit, facing } from './training-kit';
import { arenaWalls, jumpPad } from './training-maps';

/** Assembly Line: two broken conveyor lines, presses between them and a mezzanine office. */
export function createHordeFactoryMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, prop } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Shop floor', 0, 0, HALF_X * 2, HALF_Z * 2, 'grey');
  arenaWalls(kit, HALF_X, HALF_Z, 6);
  for (const x of [-7, 7]) {
    for (const z of [-7, 4]) {
      box('Conveyor', [x, 0, z], [1.8, 0.9, 7], 'dark');
      paint(kit, 'Belt', [x, 0.9, z], [1.4, 0.05, 7], '#2f3236', false);
      for (const dz of [-2, 1.5]) box('Carton', [x, 0.95, z + dz], [0.9, 0.6, 0.9], 'brick');
    }
    for (const z of [-7, 4]) box('Conveyor guard', [x, 0.9, z + 3.6], [2, 0.25, 0.2], 'hazard');
  }
  for (const [x, z] of [[0, -3], [0, 8]] as const) {
    box('Press', [x, 0, z], [3.2, 2.4, 2.4], 'dark');
    box('Press collar', [x, 2.4, z], [3.6, 0.4, 2.8], 'hazard');
    box('Press ram', [x, 2.8, z], [1.2, 2, 1.2], 'white');
  }
  for (const side of [-1, 1]) {
    box('Furnace', [side * 19, 0, -4], [4, 3.6, 5], 'brick');
    neon('Furnace mouth', [side * 16.95, 0.6, -4], [0.1, 1.2, 2], '#b5713f');
    lamp([side * 15.5, 2, -4], '#e09a5c', 1.2, 14);
    floor('Catwalk', side * 19, 10, 6, 14, 'white', 3.2);
    box('Catwalk rail', [side * 16.1, 3.2, 8], [0.2, 0.9, 8], 'dark');
    stairs('Catwalk stairs', side * 19, -2.4 + 0, '+z', 3, 9, 'dark');
    jumpPad(kit, side * 13, 12, 13);
    for (const z of [-14, -12]) prop('pallet', [side * 14, 0, z], 90);
    prop('crate', [side * 14, 0.28, -13]);
  }
  floor('Mezzanine', 0, 20.5, 32, 7, 'white', 3.2);
  windowWall(kit, 0, 23.4, 18, 'x', 'brick', 2.6, 3.2);
  for (const x of [-10, -3.5, 3.5, 10]) box('Mezzanine post', [x, 0, 17.4], [0.5, 2.7, 0.5], 'dark');
  lamp([0, 6, 2], '#f0d2a6', 1, 22);

  playable(kit, [[-10, 21, 1], [10, 21, 1], [-12, 2, 3], [12, 2, 5]], -17, [[-11, -4], [11, -4]]);
  darkness(kit, HALF_X, HALF_Z);
  return finishPlace('Assembly Line', kit, 'void-amber', {
    fogDensity: 0.006, ambientIntensity: 1, sunIntensity: 1.3, sunColor: '#f0c29a',
  });
}

/** Cargo Bay: lanes between stacked containers and a loading deck on each side. */
export function createHordeDockyardMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, lamp, perch, prop } = kit;
  const HALF = 25;
  floor('Quay', 0, 0, HALF * 2, HALF * 2, 'grey');
  arenaWalls(kit, HALF, HALF, 5);
  for (const x of [-11, 11]) {
    prop('container-big', [x, 0, -6], 90);
    prop('container-big', [x, 0, 9], 90);
  }
  prop('container-big', [0, 0, 4], 0);
  prop('container-long', [-19, 0, 2], 0);
  prop('container-long', [19, 0, -3], 0);
  prop('container-small', [-4, 0, -8], 90);
  prop('container-small', [5, 0, 13], 0);
  prop('container-long', [-18, 0, 14], 90);
  prop('container-small', [18, 0, 14], 90);
  for (const side of [-1, 1]) {
    perch('Loading deck', side * 20, -12, 7, 6, 3.2, ACCENT);
    stairs('Deck stairs', side * 20, -3.6, '-z', 2.6, 9, 'grey');
    jumpPad(kit, side * 5.5, -3, 16);
    for (const z of [-22, -16, 20]) box('Bollard', [side * 23.5, 0, z], [0.8, 0.9, 0.8], 'hazard');
    prop('tyre', [side * 17, 0, 8]);
    prop('barrier-traffic', [side * 4, 0, -14], facing(side * 4, -14));
  }
  perch('Gantry', 0, 21, 14, 5, 3.2, ACCENT);
  stairs('Gantry stairs', -12.4, 21, '+x', 3, 9, 'grey');
  stairs('Gantry stairs', 12.4, 21, '-x', 3, 9, 'grey');
  for (const [x, z] of [[-6, 13], [-7.2, 13.6], [15, -18], [3, -10]] as const) prop('drum', [x, 0, z]);
  darkness(kit, HALF, HALF);
  for (const x of [-20, 20]) lamp([x, 6, 20], '#ffe7bd', 0.8, 20);

  playable(kit, [[-21, 22, 1], [21, 22, 1], [-22, -19, 3], [22, -19, 5]], -19, [[-6, 0], [7, 9]]);
  return finishPlace('Cargo Bay', kit, 'void-violet', {
    fogDensity: 0.006, ambientIntensity: 1, sunIntensity: 1.3, sunColor: '#ffedd0',
  });
}

/** Decommission Yard: rows of dead chips round a terminal, with two vault roofs to hold. */
export function createHordeGraveyardMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, prop } = kit;
  const HALF = 24;
  floor('Yard floor', 0, 0, HALF * 2, HALF * 2, 'dark');
  arenaWalls(kit, HALF, HALF, 3.8);
  for (const x of [-12, -8, 8, 12]) {
    for (const z of [-9, -4.5, 0, 4.5, 9]) {
      box('Chip slot', [x, 0, z], [1.2, 1.1, 0.35], 'grey');
      // A chip still glowing in one slot out of three.
      if ((x + z * 2 + 60) % 3 === 0) neon('Chip light', [x, 0.7, z - 0.19], [0.5, 0.08, 0.03], '#c46b5f');
    }
  }
  // Terminal: a raised floor under a roof on four piers, open all round.
  box('Terminal floor', [0, 0, 4], [8, 1.4, 8], 'white');
  stairs('Terminal steps', 0, -2.4, '+z', 3.4, 4, 'grey');
  stairs('Terminal steps', 0, 10.4, '-z', 3.4, 4, 'grey');
  for (const x of [-3.5, 3.5]) for (const z of [0.5, 7.5]) box('Terminal pier', [x, 1.4, z], [0.7, 3.2, 0.7], 'white');
  floor('Terminal roof', 0, 4, 8.6, 8.6, 'dark', 5.1);
  box('Terminal desk', [0, 1.4, 4], [2, 0.9, 1], 'dark');
  neon('Terminal light', [0, 2.3, 4], [1.2, 0.12, 0.3], '#d9a35f');
  lamp([0, 3.6, 4], '#e0a865', 1.6, 18);
  for (const side of [-1, 1]) {
    box('Vault', [side * 19, 0, 4], [6, 3.2, 8], 'brick');
    box('Vault lintel', [side * 19, 3.2, 8.1], [6.2, 0.5, 0.3], 'white');
    stairs('Vault stairs', side * 19, -5.4, '+z', 2.6, 9, 'grey');
    jumpPad(kit, side * 14, 12, 13);
    // Stone that has pushed up through the floor.
    prop('shard-b', [side * 17, -0.6, 17], side * 40, [1.8, 4.6, 2]);
    prop('shard-a', [side * 15, -0.6, -13], side * 70, [2.6, 3.2, 2.2]);
    prop('shard-b', [side * 5, -0.6, 17], side * 15, [1.6, 3.8, 1.8]);
    for (const z of [-20, 20]) {
      box('Beacon post', [side * 21, 0, z], [0.25, 2.8, 0.25], 'dark');
      neon('Beacon', [side * 21, 2.8, z], [0.45, 0.55, 0.45], '#d9a35f');
      lamp([side * 20, 3.2, z], '#e0a865', 0.9, 14);
    }
  }

  playable(kit, [[-10, 21, 1], [10, 21, 1], [-20, -8, 3], [20, -8, 5]], -17, [[-5, -5], [5, -5]]);
  darkness(kit, HALF, HALF);
  return finishPlace('Decommission Yard', kit, 'void-red', {
    fogDensity: 0.006, ambientIntensity: 1, sunIntensity: 1.3, sunColor: '#d8a8a0',
  });
}

/** Prisma Core: a reactor dais in the middle, glass test rooms and catwalks down both sides. */
export function createHordeLabMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp, reactive } = kit;
  const HALF_X = 22;
  const HALF_Z = 24;
  floor('Lab floor', 0, 0, HALF_X * 2, HALF_Z * 2, 'white');
  arenaWalls(kit, HALF_X, HALF_Z, 6);
  box('Reactor dais', [0, 0, 3], [9, 1.4, 9], 'dark');
  stairs('Dais steps', 0, -3.9, '+z', 3, 4, 'grey');
  stairs('Dais steps', 0, 9.9, '-z', 3, 4, 'grey');
  stairs('Dais steps', -6.9, 3, '+x', 3, 4, 'grey');
  stairs('Dais steps', 6.9, 3, '-x', 3, 4, 'grey');
  box('Reactor base', [0, 1.4, 3], [2.4, 0.6, 2.4], 'white');
  const core = neon('Reactor core', [0, 2, 3], [1.1, 3.4, 1.1], '#6fb3b8');
  core.glow = { enabled: true, color: '#6fb3b8', intensity: 0.9, bloom: 0.3, pulse: 'breathe', pulseSpeed: 0.4 };
  box('Reactor cap', [0, 5.4, 3], [2.4, 0.5, 2.4], 'dark');
  lamp([0, 4, 0.5], '#8fd0d4', 1.6, 20);

  for (const side of [-1, 1]) {
    // Glass test rooms you can shoot open.
    for (const z of [-8, 2, 12]) {
      reactive('Test glass', 'glass', [side * 14, 0, z - 2], [0.2, 2.4, 2.6], 'white');
      reactive('Test glass', 'glass', [side * 14, 0, z + 2], [0.2, 2.4, 2.6], 'white');
      box('Lab bench', [side * 18, 0, z], [2.6, 0.9, 1.2], 'grey');
      neon('Screen', [side * 18, 0.9, z], [1.2, 0.5, 0.1], '#6fb3b8');
    }
    for (const z of [-13, -3, 7, 17]) box('Room wall', [side * 18, 0, z], [8, 2.6, 0.3], 'white');
    floor('Catwalk', side * 19.5, 2, 5, 30, 'grey', 3.2);
    box('Catwalk rail', [side * 17.1, 3.2, 2], [0.2, 0.9, 18], 'dark');
    stairs('Catwalk stairs', side * 15.5, -11.5 - 0, '+x', 2.4, 9, 'dark');
    jumpPad(kit, side * 10.5, 10, 13);
    paint(kit, 'Floor line', [side * 9, 0.01, 0], [0.25, 0.03, 36], '#5f7d86', false);
    lamp([side * 14, 5, -6], '#dce8ec', 0.8, 18);
  }
  for (const x of [-6, 6]) box('Server rack', [x, 0, 17], [3, 2.6, 1.2], 'dark');
  for (const x of [-6, 6]) neon('Rack lights', [x, 1.6, 16.35], [2.4, 0.1, 0.05], '#6fb3b8');

  playable(kit, [[-9, 21, 1], [9, 21, 1], [-11, -4, 3], [11, -4, 5]], -18, [[-8, 14], [8, 14]]);
  darkness(kit, HALF_X, HALF_Z);
  return finishPlace('Prisma Core', kit, 'void-blue', {
    fogDensity: 0.006, ambientIntensity: 1, sunIntensity: 1.3, sunColor: '#cfe6ea',
  });
}
