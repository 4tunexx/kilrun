/** Factory, Dockyard, Graveyard and Secret Lab. Survivors start in the south (-z). */
import type { MapDocument } from '../map-document';
import { finishPlace, paint, playable } from './horde-kit';
import { crane, skyline, windowWall } from './training-architecture';
import { ACCENT, createKit, facing, type Kit } from './training-kit';
import { arenaWalls, jumpPad } from './training-maps';

/** Factory: two broken conveyor lines, presses between them and a mezzanine office. */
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
  // Chimneys out in the void.
  for (const [x, z] of [[-34, 16], [-38, -4], [35, 24]] as const) {
    paint(kit, 'Chimney', [x, -16, z], [3.4, 34, 3.4], '#6a4e45', false);
    paint(kit, 'Chimney band', [x, 15, z], [3.8, 1, 3.8], '#c9c2b6', false);
  }
  lamp([0, 6, 2], '#f0d2a6', 1, 22);

  playable(kit, [[-10, 21, 1], [10, 21, 1], [-12, 2, 3], [12, 2, 5]], -17, [[-11, -4], [11, -4]]);
  skyline(kit, HALF_X, HALF_Z, 16);
  return finishPlace('Factory', kit, 'sunset', {
    skyColor: '#3d332e', fogColor: '#3b332f', fogDensity: 0.016, horizonColor: '#6e5141', voidColor: '#100c0a',
    ambientIntensity: 0.8, sunIntensity: 0.8, sunColor: '#f0c29a', particles: 'motes',
  });
}

/** Dockyard: lanes between stacked containers, a quay deck and two cranes over the water. */
export function createHordeDockyardMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, lamp, perch, prop } = kit;
  const HALF = 25;
  floor('Quay', 0, 0, HALF * 2, HALF * 2, 'grey');
  arenaWalls(kit, HALF, HALF, 1.2);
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
  crane(kit, -34, -6, 22, 10, 1.5);
  crane(kit, 34, 12, 18, 190, -2);
  prop('water-tower', [36, 0, -32], 0, undefined, { solid: false, collideMaterial: 'walkthrough' });
  for (const x of [-20, 20]) lamp([x, 6, 20], '#ffe7bd', 0.8, 20);

  playable(kit, [[-21, 22, 1], [21, 22, 1], [-22, -19, 3], [22, -19, 5]], -19, [[-6, 0], [7, 9]]);
  return finishPlace('Dockyard', kit, 'clear-day', {
    skyColor: '#6f879c', fogColor: '#73869a', fogDensity: 0.007, horizonColor: '#a9bac8', voidColor: '#122230',
    ambientIntensity: 0.8, sunIntensity: 1.25, sunColor: '#ffedd0',
  });
}

/** A bare tree: a trunk and two boughs. */
function deadTree(kit: Kit, x: number, z: number) {
  const bark = '#3a302a';
  paint(kit, 'Trunk', [x, 0, z], [0.6, 4, 0.6], bark);
  paint(kit, 'Bough', [x + 0.9, 2.9, z], [1.8, 0.22, 0.22], bark, false);
  paint(kit, 'Bough', [x - 0.6, 3.7, z], [1.2, 0.18, 0.18], bark, false);
  paint(kit, 'Twig', [x + 1.7, 3.1, z], [0.16, 0.9, 0.16], bark, false);
}

/** Graveyard: rows of headstones round a chapel, with two tomb roofs to hold. */
export function createHordeGraveyardMap(): MapDocument {
  const kit = createKit();
  const { box, floor, stairs, neon, lamp } = kit;
  const HALF = 24;
  floor('Burial ground', 0, 0, HALF * 2, HALF * 2, 'dark');
  arenaWalls(kit, HALF, HALF, 2.4);
  for (const x of [-12, -8, 8, 12]) {
    for (const z of [-9, -4.5, 0, 4.5, 9]) {
      box('Headstone', [x, 0, z], [1.2, 1.1, 0.35], 'grey');
      paint(kit, 'Grave', [x, 0.01, z - 1.2], [1, 0.05, 2], '#3b332c', false);
    }
  }
  // Chapel: a raised floor under a roof on four piers, open all round.
  box('Chapel floor', [0, 0, 4], [8, 1.4, 8], 'white');
  stairs('Chapel steps', 0, -2.4, '+z', 3.4, 4, 'grey');
  stairs('Chapel steps', 0, 10.4, '-z', 3.4, 4, 'grey');
  for (const x of [-3.5, 3.5]) for (const z of [0.5, 7.5]) box('Chapel pier', [x, 1.4, z], [0.7, 3.2, 0.7], 'white');
  floor('Chapel roof', 0, 4, 8.6, 8.6, 'dark', 5.1);
  for (const [w, y] of [[5.6, 5.1], [3, 5.8]] as const) paint(kit, 'Spire', [0, y, 4], [w, 0.7, w], '#2b2d33', false);
  box('Altar', [0, 1.4, 4], [2, 0.9, 1], 'dark');
  neon('Candles', [0, 2.3, 4], [1.2, 0.12, 0.3], '#d9a35f');
  lamp([0, 3.6, 4], '#e0a865', 1.6, 18);
  for (const side of [-1, 1]) {
    box('Tomb', [side * 19, 0, 4], [6, 3.2, 8], 'brick');
    box('Tomb lintel', [side * 19, 3.2, 8.1], [6.2, 0.5, 0.3], 'white');
    stairs('Tomb stairs', side * 19, -5.4, '+z', 2.6, 9, 'grey');
    jumpPad(kit, side * 14, 12, 13);
    deadTree(kit, side * 17, 17);
    deadTree(kit, side * 15, -13);
    deadTree(kit, side * 5, 17);
    for (const z of [-20, 20]) {
      box('Lantern post', [side * 21, 0, z], [0.25, 2.8, 0.25], 'dark');
      neon('Lantern', [side * 21, 2.8, z], [0.45, 0.55, 0.45], '#d9a35f');
      lamp([side * 20, 3.2, z], '#e0a865', 0.9, 14);
    }
  }

  playable(kit, [[-10, 21, 1], [10, 21, 1], [-20, -8, 3], [20, -8, 5]], -17, [[-5, -5], [5, -5]]);
  skyline(kit, HALF, HALF, 20);
  return finishPlace('Graveyard', kit, 'blood-moon', {
    skyColor: '#2a1618', fogColor: '#2a1d20', fogDensity: 0.02, horizonColor: '#4a262a', voidColor: '#0c0607',
    ambientIntensity: 0.85, sunIntensity: 0.8, sunColor: '#d8a8a0', particles: 'motes',
  });
}

/** Secret Lab: a reactor dais in the middle, glass test rooms and catwalks down both sides. */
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
  skyline(kit, HALF_X, HALF_Z, 16);
  return finishPlace('Secret Lab', kit, 'moonlit', {
    skyColor: '#101c22', fogColor: '#172a30', fogDensity: 0.012, horizonColor: '#1f3a42', voidColor: '#050b0d',
    ambientIntensity: 0.85, sunIntensity: 0.7, sunColor: '#cfe6ea',
  });
}
