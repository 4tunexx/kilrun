/**
 * "Dustfall Outpost" — 4v4 competitive arena built from the Synty POLYGON Starter pieces converted in
 * public/game/synty (scripts/blender/convert_synty.py). Every visible piece is a real GLB; collision comes
 * from `collisionSize` (the measured model size in public/game/synty/_sizes.json), so what you see is what
 * blocks you. Layout: Team A north, Team B south, a ruined farmhouse in the middle, two raised watchtowers
 * on the flanks reached by crate stairs, wrecks and crate stacks as cover. Editor coords: x lateral,
 * y up, z forward (models are bottom-aligned).
 */
import { createEmptyMap, defaultAnimation, generateId, type EditorEntity, type MapDocument } from '../map-document';

export const DUSTFALL_NAME = 'Dustfall Outpost';
const U = (n: string) => `/game/synty/SM_${n}.glb`;

/** Measured sizes [w, h, d] (metres) from the Blender conversion. */
const SIZE: Record<string, [number, number, number]> = {
  Generic_Ground_Flat_01: [15.85, 0.46, 14.7],
  PolygonApocalypse_Bld_House_01: [14.17, 6.36, 11.96],
  PolygonCity_Veh_Car_Small_01: [2.07, 1.73, 4.08],
  PolygonPrototype_Buildings_Column_2x3_01P: [0.4, 3, 0.4],
  PolygonPrototype_Buildings_Floor_5x5_01P: [5, 0.1, 5],
  PolygonPrototype_Buildings_WallDoor_2x3_01P: [2, 3, 0.17],
  PolygonPrototype_Buildings_WallWindow_2x3_01P: [2, 3, 0.17],
  PolygonPrototype_Buildings_Block_1x1_01P: [1, 1, 1],
  PolygonPrototype_Prop_Crate_03: [1, 1, 1],
  PolygonPrototype_Prop_Cone_01: [0.45, 0.82, 0.45],
  Generic_Tree_01: [1.81, 3.3, 1.7],
  Generic_Tree_02: [1.39, 3.51, 1.47],
  Generic_Tree_03: [1.73, 3.49, 1.54],
  Generic_Tree_04: [1.82, 3.22, 1.54],
  Generic_TreeDead_01: [2.03, 5.24, 3],
  Generic_TreeStump_01: [0.78, 0.5, 0.82],
  Generic_Small_Rocks_01: [1.31, 0.09, 1.63],
  Generic_Small_Rocks_02: [2.04, 0.09, 1.97],
  Generic_Mountains_Soft_01: [36.92, 2.39, 21.06],
  Generic_Mountains_Grass_02: [14.49, 5.54, 14.48],
};

export function createDustfallOutpostMap(name = DUSTFALL_NAME): MapDocument {
  const doc = createEmptyMap(name, 'competitive');
  const spawnLayer = doc.layers.find((l) => /spawn/i.test(l.name))?.id ?? doc.layers[0]!.id;
  const floorLayer = doc.layers.find((l) => /floor/i.test(l.name))?.id ?? spawnLayer;
  const propLayer = doc.layers.find((l) => /prop/i.test(l.name))?.id ?? floorLayer;
  doc.entities = doc.entities.filter((e) => e.kind.startsWith('spawn') || e.kind === 'light');

  /** Place a Synty GLB. `solid` pieces get exact collision from the measured size × scale. */
  const put = (
    key: string,
    pos: [number, number, number],
    opts: { yaw?: number; s?: number | [number, number, number]; solid?: boolean; layer?: string } = {}
  ) => {
    const sc = opts.s === undefined ? [1, 1, 1] : typeof opts.s === 'number' ? [opts.s, opts.s, opts.s] : opts.s;
    const solid = opts.solid ?? false;
    const e: EditorEntity = {
      id: generateId(), name: key.replace(/_01P?$/, ''), kind: 'prop', layerId: opts.layer ?? (solid ? floorLayer : propLayer),
      customModelUrl: U(key), position: pos, rotation: [0, opts.yaw ?? 0, 0], scale: sc as [number, number, number],
      solid, animation: defaultAnimation(),
      ...(solid ? { collisionSize: SIZE[key] } : { collideMaterial: 'walkthrough' as const }),
    };
    doc.entities.push(e);
  };

  // ── Ground: 4×4 tiles, top surface at y = 0 ─────────────────────────────
  const GX = 15.8, GZ = 14.6;
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      put('Generic_Ground_Flat_01', [(i - 1.5) * GX, -0.46, (j - 1.5) * GZ], { solid: true, yaw: ((i + j) % 4) * 0 });
    }
  }

  // ── Central farmhouse (solid landmark) with a courtyard wall line ───────
  put('PolygonApocalypse_Bld_House_01', [0, 0, 0], { solid: true });
  const wall = (x: number, z: number, yaw: number, win = false) =>
    put(win ? 'PolygonPrototype_Buildings_WallWindow_2x3_01P' : 'PolygonPrototype_Buildings_WallDoor_2x3_01P', [x, 0, z], { yaw, solid: true, s: [1.5, 1, 1] });
  // Courtyard walls: broken segments leaving gaps to flow through.
  [[-12, -9], [-9, -9], [9, -9], [12, -9], [-12, 9], [-9, 9], [9, 9], [12, 9]].forEach(([x, z], i) => wall(x!, z!, 0, i % 2 === 0));
  [[-13.5, -6], [-13.5, 6], [13.5, -6], [13.5, 6]].forEach(([x, z]) => wall(x!, z!, 90, true));

  // ── Watchtowers on the flanks (x = ±24): 6×6 deck at 3 m on 4 columns, crate stairs up ──
  const tower = (sx: number) => {
    const cx = sx * 24;
    [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]].forEach(([dx, dz]) =>
      put('PolygonPrototype_Buildings_Column_2x3_01P', [cx + dx!, 0, dz!], { solid: true }));
    put('PolygonPrototype_Buildings_Floor_5x5_01P', [cx, 3, 0], { solid: true, s: [1.25, 1, 1.25] });
    // Stairs of crates (1 m, 2 m) + a block; approach from the centre side.
    const dir = -sx;
    put('PolygonPrototype_Prop_Crate_03', [cx + dir * 5.2, 0, 0.6], { solid: true });
    put('PolygonPrototype_Prop_Crate_03', [cx + dir * 4.1, 0, 0.6], { solid: true, s: [1, 2, 1] });
    put('PolygonPrototype_Buildings_Block_1x1_01P', [cx + dir * 3.3, 0, 0.6], { solid: true, s: [1, 2.9, 1] });
    // Low parapet on the outer edge.
    put('PolygonPrototype_Buildings_WallWindow_2x3_01P', [cx - dir * 3.1, 3.1, 0], { solid: true, yaw: 90, s: [3, 0.45, 1] });
  };
  tower(-1);
  tower(1);

  // ── Cover: wrecks, crate stacks, cones ───────────────────────────────────
  [[-10, -18, 20], [10, -18, -20], [-10, 18, -15], [10, 18, 15], [0, -13, 90], [0, 13, 90]].forEach(([x, z, yaw]) =>
    put('PolygonCity_Veh_Car_Small_01', [x!, 0, z!], { solid: true, yaw: yaw! }));
  const stack = (x: number, z: number, h: number) => {
    for (let k = 0; k < h; k += 1) put('PolygonPrototype_Prop_Crate_03', [x + (k % 2) * 0.15, k, z], { solid: true, yaw: k * 11 });
  };
  [[-17, -14, 2], [17, -14, 2], [-17, 14, 2], [17, 14, 2], [-4, -6.5, 1], [4, 6.5, 1], [-6, 15, 2], [6, -15, 2]].forEach(([x, z, h]) =>
    stack(x!, z!, h!));
  [[-3, -20], [3, -20], [-3, 20], [3, 20]].forEach(([x, z]) => put('PolygonPrototype_Prop_Cone_01', [x!, 0, z!], { solid: false, s: 1.4 }));

  // ── Scenery (walk-through): tree line, stumps, rocks, mountain backdrop ──
  const trees = ['Generic_Tree_01', 'Generic_Tree_02', 'Generic_Tree_03', 'Generic_Tree_04'];
  for (let i = 0; i < 46; i += 1) {
    const a = (i / 46) * Math.PI * 2;
    const rx = 36 + (i % 3) * 2.2, rz = 33 + (i % 4) * 1.6;
    put(i % 11 === 0 ? 'Generic_TreeDead_01' : trees[i % 4]!, [Math.cos(a) * rx, 0, Math.sin(a) * rz], { yaw: i * 53, s: 1.5 + (i % 5) * 0.22 });
  }
  [[-28, -10], [27, 12], [-26, 14], [28, -13], [-8, 27], [9, -28]].forEach(([x, z], i) => put('Generic_TreeStump_01', [x!, 0, z!], { yaw: i * 70, s: 1.4 }));
  [[-14, 3], [15, -4], [-5, -25], [6, 24], [-22, 20], [22, -21]].forEach(([x, z], i) =>
    put(i % 2 ? 'Generic_Small_Rocks_01' : 'Generic_Small_Rocks_02', [x!, 0.02, z!], { yaw: i * 40, s: 1.6 }));
  put('Generic_Mountains_Soft_01', [0, 0, -56], { s: 2.2 });
  put('Generic_Mountains_Soft_01', [0, 0, 56], { yaw: 180, s: 2.2 });
  put('Generic_Mountains_Soft_01', [-64, 0, 0], { yaw: 90, s: 2.2 });
  put('Generic_Mountains_Soft_01', [64, 0, 0], { yaw: -90, s: 2.2 });
  [[-48, -48], [48, -48], [-48, 48], [48, 48]].forEach(([x, z], i) => put('Generic_Mountains_Grass_02', [x!, 0, z!], { yaw: i * 90, s: 2.4 }));

  // ── Spawns: Team A north, Team B south, on the ground ───────────────────
  // 4v4: the blank competitive map ships 3 spawns a side, so top each team up to 4.
  for (const kind of ['spawn_team_a', 'spawn_team_b'] as const) {
    const own = doc.entities.filter((e) => e.kind === kind);
    while (own.length < 4 && own.length > 0) {
      const copy = { ...own[0]!, id: generateId(), name: `${own[0]!.name.replace(/\d+$/, '').trim()} ${own.length + 1}` };
      doc.entities.push(copy);
      own.push(copy);
    }
  }
  doc.modeSettings = { ...doc.modeSettings, competitive: { ...doc.modeSettings?.competitive, maxPlayersPerTeam: 4 } };
  const spawns = doc.entities.filter((e) => e.kind === 'spawn_team_a' || e.kind === 'spawn_team_b');
  const xs = [-6, -2, 2, 6];
  let a = 0, b = 0;
  for (const sp of spawns) {
    if (sp.kind === 'spawn_team_a') sp.position = [xs[a++ % 4]!, 0, -26];
    else sp.position = [xs[b++ % 4]!, 0, 26];
  }

  // ── Atmosphere: overcast dusk, no grid, soft fog ────────────────────────
  doc.environment = {
    ...doc.environment,
    sky: 'dusk', skyColor: '#3c4654', fogColor: '#4a5360', fogDensity: 0.011,
    floor: 'solid', floorColor: '#2c3228', gridVisible: false,
    ambientIntensity: 0.7, sunIntensity: 0.95, sunColor: '#ffe2b8',
  };
  return doc;
}
