/**
 * Battle Royale compound (2v2v2), 104 x 84 m: a fenced desert yard with courtyard walls,
 * two-storey houses, a central warehouse with a roof deck, watchtowers and container cover.
 * An original layout built from editor solids, in muted colours.
 */
import type { EditorEntity, MapDocument } from '../map-document';
import { createKit, facing, finishTrainingMap, skyTexture, turned, type PropName, type Vec3 } from './training-kit';

export const COMPOUND_ROYALE_NAME = 'Dry Yard — Battle Royale';

const SAND = '#c2ae8b';
const WALL = '#b59f7c';
const POST = '#8a745a';
const PLASTER = '#c9c2b4';
const SLATE = '#59606b';
const RUST = '#8d4f43';
const WOOD = '#8a6b47';
const STEEL = '#6b737d';

export function createCompoundRoyaleMap(name = COMPOUND_ROYALE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, box, stairs, lamp, reactive } = kit;

  const solid = (label: string, pos: Vec3, size: Vec3, color: string, extra: Partial<EditorEntity> = {}) =>
    box(label, pos, size, 'white', { textureUrl: undefined, textureWorldScale: undefined, color, ...extra });
  const trim = (label: string, pos: Vec3, size: Vec3, color: string, yaw = 0) =>
    solid(label, pos, size, color, { rotation: [0, yaw, 0], solid: false, collideMaterial: 'walkthrough' });
  /** Stairs in flat wood, matching the rest of the yard. */
  const flight = (label: string, x: number, z: number, dir: '+x' | '-x' | '+z' | '-z', width: number, steps: number) => {
    const from = kit.entities.length;
    stairs(label, x, z, dir, width, steps, 'white');
    for (const e of kit.entities.slice(from)) Object.assign(e, { textureUrl: undefined, textureWorldScale: undefined, color: WOOD });
  };

  solid('Ground', [0, -0.5, 0], [104, 0.5, 84], SAND, { layerId: 'trn_floor' });
  // Paving seams, so speed and distance read on the open sand.
  for (let x = -48; x <= 48; x += 8) trim('Seam', [x, 0, 0], [0.08, 0.01, 84], WALL);
  for (let z = -40; z <= 40; z += 8) trim('Seam', [0, 0.002, z], [104, 0.01, 0.08], WALL);

  // Perimeter fence with posts.
  for (const z of [-42, 42]) solid('Fence', [0, 0, z], [104.6, 3.6, 0.6], WALL);
  for (const x of [-52, 52]) solid('Fence', [x, 0, 0], [0.6, 3.6, 84], WALL);
  for (let x = -52; x <= 52; x += 6.5) for (const z of [-41.6, 41.6]) trim('Fence post', [x, 0, z], [0.35, 4.1, 0.35], POST);
  for (let z = -36; z <= 36; z += 6) for (const x of [-51.6, 51.6]) trim('Fence post', [x, 0, z], [0.35, 4.1, 0.35], POST);

  /** A courtyard wall running along x (`alongX`) or z, with a darker cap. */
  const wall = (x: number, z: number, length: number, alongX: boolean, height = 2.6) => {
    solid('Yard wall', [x, 0, z], alongX ? [length, height, 0.5] : [0.5, height, length], WALL);
    trim('Wall cap', [x, height, z], alongX ? [length + 0.1, 0.12, 0.6] : [0.6, 0.12, length + 0.1], POST);
  };

  /** A 9 x 8 m house with a door front and back, windows, an upper floor and outside stairs. */
  const house = (cx: number, cz: number, yaw: number, color: string) => {
    const at = (x: number, y: number, z: number): Vec3 => {
      const [wx, wz] = turned(cx, cz, yaw, x, z);
      return [wx, y, wz];
    };
    const spun: Partial<EditorEntity> = { rotation: [0, yaw, 0] };
    // Front and back: two leaves round a doorway, a lintel above it.
    for (const z of [-4, 4]) {
      for (const x of [-2.9, 2.9]) solid('House wall', at(x, 0, z), [3.2, 3.15, 0.35], color, spun);
      solid('Lintel', at(0, 2.4, z), [2.6, 0.75, 0.35], color, spun);
    }
    // Left side has a window: sill, header and two jambs.
    solid('Sill', at(-4.35, 0, 0), [0.35, 1.1, 7.65], color, spun);
    solid('Header', at(-4.35, 2.3, 0), [0.35, 0.85, 7.65], color, spun);
    for (const z of [-2.8, 2.8]) solid('Jamb', at(-4.35, 1.1, z), [0.35, 1.2, 2.05], color, spun);
    solid('House side', at(4.35, 0, 0), [0.35, 3.15, 7.65], color, spun);
    solid('Upper floor', at(0, 3.15, 0), [9.05, 0.35, 8.35], SLATE, spun);
    // Parapet, open on the stair side.
    for (const z of [-4, 4]) solid('Parapet', at(0, 3.5, z), [9.05, 0.9, 0.3], color, spun);
    solid('Parapet', at(-4.35, 3.5, 0), [0.3, 0.9, 7.7], color, spun);
    solid('Parapet', at(4.35, 3.5, -2.4), [0.3, 0.9, 2.9], color, spun);
    trim('Door step', at(0, 0, -4.4), [2.8, 0.06, 0.6], SLATE, yaw);
    lamp([cx, 2.6, cz], '#ffe9c4', 0.8, 9);
    reactive('Loot crate', 'breakable', at(3, 0, 2.6), [1, 1, 1], 'grey', {}, yaw);
  };

  /** Outside stairs to a house roof: the house sits square to the axes, so these do too. */
  const houseWithStairs = (cx: number, cz: number, side: 1 | -1, color: string) => {
    house(cx, cz, side > 0 ? 0 : 180, color);
    // Ten treads of 0.35 reach the 3.5 m upper floor, ending at the gap in the parapet.
    flight('House stairs', cx + side * 5.4, cz - side * 4.6, side > 0 ? '+z' : '-z', 1.7, 10);
  };

  houseWithStairs(-32, -14, 1, PLASTER);
  houseWithStairs(32, -14, -1, PLASTER);
  houseWithStairs(-30, 18, 1, '#8f96a0');
  houseWithStairs(30, 18, -1, '#9c7f72');
  houseWithStairs(-4, -30, 1, '#9c7f72');
  houseWithStairs(14, 24, -1, '#8f96a0');

  // Central warehouse, 22 x 14 m: wide openings on all four sides, a roof deck above.
  for (const z of [-7, 7]) {
    for (const x of [-8, 8]) solid('Warehouse wall', [x, 0, z], [6, 4.55, 0.5], STEEL);
    solid('Warehouse beam', [0, 3.4, z], [10, 1.15, 0.5], STEEL);
  }
  for (const x of [-11, 11]) {
    for (const z of [-4.75, 4.75]) solid('Warehouse end', [x, 0, z], [0.5, 4.55, 4], STEEL);
    solid('Warehouse beam', [x, 3.4, 0], [0.5, 1.15, 5.5], STEEL);
  }
  solid('Warehouse roof', [0, 4.55, 0], [22.5, 0.35, 14.5], SLATE);
  for (let x = -10; x <= 10; x += 2.5) trim('Roof rib', [x, 4.9, 0], [0.15, 0.06, 14.5], STEEL);
  for (const x of [-11.1, 11.1]) solid('Roof parapet', [x, 4.9, 0], [0.3, 0.8, 14.5], STEEL);
  // Fourteen treads reach the 4.9 m roof from the north and the south.
  flight('Roof stairs south', -7, -15.65, '+z', 2.4, 14);
  flight('Roof stairs north', 7, 15.65, '-z', 2.4, 14);
  for (const x of [-4, 4]) prop('crate', [x, 0, 0], x * 8, [1.3, 1.3, 1.3]);
  lamp([0, 3.8, 0], '#ffe9c4', 1.4, 18);
  for (const x of [-5, 5]) solid('Roof cover', [x, 4.9, 0], [1.6, 1, 3], WOOD);

  /** A watchtower: four legs, a deck at 4.2 m and a tin roof. */
  const tower = (x: number, z: number, dir: '+x' | '-x') => {
    const s = dir === '+x' ? 1 : -1;
    for (const dx of [-2, 2]) for (const dz of [-2, 2]) solid('Tower leg', [x + dx, 0, z + dz], [0.35, 3.85, 0.35], WOOD);
    solid('Tower deck', [x, 3.85, z], [4.6, 0.35, 4.6], WOOD);
    for (const dz of [-2.2, 2.2]) solid('Tower rail', [x, 4.2, z + dz], [4.6, 0.9, 0.2], WOOD);
    solid('Tower rail', [x + s * 2.2, 4.2, z], [0.2, 0.9, 4.2], WOOD);
    for (const dx of [-2, 2]) for (const dz of [-2, 2]) trim('Roof post', [x + dx, 4.2, z + dz], [0.2, 2.4, 0.2], WOOD);
    trim('Tin roof', [x, 6.6, z], [5.2, 0.25, 5.2], RUST);
    // Twelve treads of 0.35 reach the deck from its open side.
    flight('Tower stairs', x - s * 9.5, z, dir, 1.8, 12);
  };
  tower(-42, 4, '+x');
  tower(42, 4, '-x');

  // Courtyard walls, broken into lanes. Each piece has a twin across the yard.
  for (const s of [-1, 1]) {
    wall(s * 20, -26, 14, false);
    wall(s * 25.5, -33, 11, true);
    wall(s * 19, -2, 12, false);
    wall(s * 23.5, 4, 9, true);
    wall(s * 18, 30, 12, false);
    wall(s * 41, -18, 12, true);
    wall(s * 40, 27, 12, true);
    wall(s * 8, 19, 8, true, 1.3);
    wall(s * 11, -19, 8, false, 1.3);
  }
  wall(0, -16, 6, true, 1.3);
  wall(0, 33, 10, true);

  const piece = (kind: PropName, x: number, z: number, yaw: number, size?: Vec3) => prop(kind, [x, 0, z], yaw, size);
  for (const s of [-1, 1]) {
    piece('container-long', s * 14, -34, 0, [6, 2.6, 2.4]);
    piece('container-long', s * 36, -28, 90, [6, 2.6, 2.4]);
    piece('container-long', s * 12, 13, s * 35, [6, 2.6, 2.4]);
    piece('container-long', s * 44, 34, 0, [6, 2.6, 2.4]);
    piece('container-big', s * 46, -30, 90, [8.7, 4.2, 4.2]);
    piece('sandbags', s * 26, -6, 90);
    piece('sandbags', s * 6, 27, 0);
    piece('barrier-concrete', s * 15, -9, 90);
    piece('barrier-concrete', s * 36, 12, 0);
    piece('drum', s * 22, 12, 0);
    piece('pallet', s * 38, -8, s * 20);
    for (const [x, z] of [[16, -22], [34, 30], [27, -38], [9, 37]]) {
      // A stack you can climb: one crate, then two side by side.
      for (const dx of [0, 1.25]) piece('crate', s * (x + dx), z, 0, [1.2, 1.2, 1.2]);
      prop('crate', [s * x, 1.2, z], 0, [1.2, 1.2, 1.2]);
      reactive('Loot crate', 'breakable', [s * x, 0, z + 2.4], [1, 1, 1], 'grey', {}, facing(s * x, z));
    }
    reactive('Explosive barrel', 'explosive', [s * 24, 0, -20], [1, 1.3, 1], 'hazard');
    reactive('Explosive barrel', 'explosive', [s * 10, 0, 23], [1, 1.3, 1], 'hazard');
  }

  const bases = [
    { kind: 'spawn_team_a', label: 'Team A', x: -42, z: -36, color: '#3b82f6' },
    { kind: 'spawn_team_b', label: 'Team B', x: 42, z: -36, color: '#f59e0b' },
    { kind: 'spawn_team_c', label: 'Team C', x: 0, z: 38, color: '#a78bfa' },
  ] as const;
  for (const b of bases) {
    for (const [i, dx] of [-1.5, 1.5].entries()) add(`${b.label} spawn ${i + 1}`, b.kind, [b.x + dx, 0.1, b.z], { color: b.color });
    trim(`${b.label} mark`, [b.x, 0.004, b.z], [6, 0.02, 0.3], b.color);
    lamp([b.x, 5, b.z], b.color, 1, 14);
  }

  return finishTrainingMap(
    name,
    'battleroyale',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('clear-day'), particles: 'dust', skyColor: '#7f97a8', fogColor: '#9aa4a8', fogDensity: 0.003, horizonColor: '#c6c2b4', voidColor: '#1b1712',
      ambientIntensity: 0.9, sunIntensity: 1.6, sunColor: '#fff0d6',
    },
    {}
  );
}
