/**
 * "The Overflow", Battle Royale (2v2v2), 116 m from corner to corner.
 * Water from the cooling plant runs from every dock to the Spire in the middle, under an
 * aqueduct: wade through it unseen, or run along its roof in plain sight. A second way
 * winds round from each dock on single stones. Between the docks stand three pump
 * stations. The Spire has three tiers and the best view of everything.
 */
import type { MapDocument } from '../map-document';
import { jumpPad } from './jump-pad';
import { darkness } from './training-architecture';
import { ACCENT, AMBER, VIOLET, createKit, finishTrainingMap, skyTexture, turned, type Vec3 } from './training-kit';
import { trialKit } from './trial-kit';
import { ENERGY, LINE, STONE, VIOLET_LIGHT } from './trial-style';

export const COMPOUND_ROYALE_NAME = 'The Overflow — Battle Royale';

const R = 58;
const EDGE = R * Math.cos(Math.PI / 6);

const TEAMS = [
  { kind: 'spawn_team_a', team: 'Team A', color: ACCENT, light: '#4cc3ff' },
  { kind: 'spawn_team_b', team: 'Team B', color: AMBER, light: '#ff9d3c' },
  { kind: 'spawn_team_c', team: 'Team C', color: VIOLET, light: VIOLET_LIGHT },
] as const;

/** Stones along a spiral from a dock to the Spire: [out, round] in metres and degrees, evenly spaced. */
export const SPIRAL: [number, number][] = (() => {
  const out: [number, number][] = [];
  const at = (t: number): [number, number] => [34.5 - 20.8 * t ** 0.6, 10 + 90 * t];
  const flat = ([r, a]: [number, number]) => [r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)] as const;
  for (let t = 0; t <= 1; t += 0.002) {
    const last = out[out.length - 1];
    const [x, z] = flat(at(t));
    if (last && Math.hypot(x - flat(last)[0], z - flat(last)[1]) < 6.6) continue;
    out.push(at(t));
  }
  return out;
})();
export const spiralTop = (i: number) => 3.1 + (i % 2) * 0.5;

export function createCompoundRoyaleMap(name = COMPOUND_ROYALE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, neon, lamp, reactive, area } = kit;
  const { stone, slab, hex, ramp, line, panel, saw, spikes, racks } = trialKit(kit);

  hex('Plant floor', 0, 0, R, 0, { base: -0.5, yaw: 30, color: STONE.wall });

  // The Spire.
  hex('Spire, first tier', 0, 0, 10, 3, { color: STONE.block });
  hex('Spire, second tier', 0, 0, 6.4, 6, { base: 3, color: STONE.wall });
  hex('Spire, top', 0, 0, 3, 8.4, { base: 6, color: STONE.path });
  neon('Spire light', [0, 8.41, 0], [2.6, 0.03, 2.6], LINE).primitive = 'hex';
  for (const [r, y] of [[10.03, 2.5], [6.43, 5.5], [3.03, 7.9]] as const) neon('Tier light', [0, y, 0], [r * 2, 0.08, r * 2], ENERGY).primitive = 'hex';
  lamp([0, 12, 0], '#dfeaff', 2.2, 34);
  area('The Spire', 0, 0, 20, 20);

  TEAMS.forEach(({ kind, team, color, light }, k) => {
    const turn = k * 120;
    const inward = turn - 90;
    const at = (u: number, v: number) => turned(0, 0, turn, u, v);
    const on = (u: number, y: number, v: number): Vec3 => [at(u, v)[0], y, at(u, v)[1]];

    // The dock, with shields that hide it from the other two.
    hex(`${team} dock`, ...at(45, 0), 9, 3, { yaw: turn, color: STONE.block });
    slab('Dock shield', ...at(41, 0), 0.7, 3.8, 5.6, { base: 3, yaw: turn, color: STONE.wall });
    for (const s of [-1, 1]) {
      slab('Dock shield', ...at(41, s * 5.4), 0.7, 3.8, 5.6, { base: 3, yaw: turn, color: STONE.wall });
      neon('Shield light', on(41, 5.6, s * 5.4), [0.3, 0.06, 3.4], light, turn);
      add(`${team} spawn ${s > 0 ? 2 : 1}`, kind, on(47.4, 3, s * 2.5), { color, rotation: [0, inward, 0] });
      prop('crate', on(50.4, 3, s * 1.4), inward + s * 12, [0.95, 0.95, 0.95]);
      const [rx, rz] = at(45, s * 11.4);
      ramp('Dock ramp', rx, rz, turn + (s > 0 ? 180 : 0), 4.4, 8, 3);
    }
    lamp(on(46, 7, 0), light, 1.4, 22);
    area(`${team} Dock`, ...at(45, 0), 20, 20);

    // The aqueduct: water below, a running line above.
    stone('Channel', 'box', on(22.6, -0.4, 0), [20.6, 0.45, 3], '#2c6f86', turn, { collideMaterial: 'water' });
    stone('Channel surface', 'box', on(22.6, 0.12, 0), [20.6, 0.03, 3], '#5fb9d2', turn, { solid: false, collideMaterial: 'walkthrough', opacity: 0.5 });
    slab('Aqueduct', ...at(23.1, 0), 19, 4.2, 3.2, { base: 2.6, yaw: turn, color: STONE.path });
    for (const s of [-1, 1]) for (const u of [15.6, 23.1, 30.6]) slab('Aqueduct wall', ...at(u, s * 1.85), 4, 0.5, 2.6, { yaw: turn, color: STONE.wall });
    for (const u of [19, 27]) neon('Channel light', on(u, 2.54, 0), [0.2, 0.04, 2.6], ENERGY, turn);
    lamp(on(23, 1.8, 0), '#7fe0ff', 1, 13);
    line([on(37, 3, 0), on(40, 3, 0)], light);
    line([on(14, 3.2, 0), on(32.2, 3.2, 0)]);
    line([on(6.8, 3, 0), on(8.4, 3, 0)]);
    saw('Slot saw', ...at(23.1, 0), turn + 90, 1.8, 3.2, 1.2);

    // The winding way.
    SPIRAL.forEach(([r, a], i) => {
      const [x, z] = turned(0, 0, turn + a, r, 0);
      hex('Winding stone', x, z, 2.3, spiralTop(i), { yaw: turn + a, color: i % 2 ? STONE.wall : STONE.block });
      neon('Stone light', [x, spiralTop(i) + 0.005, z], [1, 0.025, 1], LINE, turn + a).primitive = 'hex';
    });
    const [px, pz] = turned(0, 0, turn + 34, 32.6, 0);
    panel('Run wall', px, pz, turn + 24, 9, 6.6);

    // Round the Spire: a ramp up to the first tier between two docks, then one along its face.
    const out = turn + 60;
    const o = (u: number, v: number) => turned(0, 0, out, u, v);
    const oo = (u: number, y: number, v: number): Vec3 => [o(u, v)[0], y, o(u, v)[1]];
    ramp('Spire ramp', ...o(12.4, 0), out - 90, 4, 8, 3);
    ramp('Tier ramp', ...at(6.55, 0.4), turn, 2, 6, 3, 3);
    slab('Tier step', ...o(3.5, 0), 1.6, 2, 7.2, { base: 6, yaw: out, color: STONE.block });

    // The pump station: two tanks on a stone, water at its foot.
    const pump = ['Pump One', 'Pump Two', 'Pump Three'][k]!;
    hex(pump, ...o(38, 0), 6.6, 3.4, { yaw: out });
    for (const s of [-1, 1]) {
      hex('Tank', ...o(39.4, s * 3), 1.9, 6.4, { base: 3.4, yaw: out, color: STONE.deep });
      for (const y of [4.4, 5.6]) neon('Tank light', oo(39.4, y, s * 3), [3.86, 0.1, 3.86], y < 5 ? ENERGY : LINE, out).primitive = 'hex';
      prop('barrier-concrete', oo(27.4, 0, s * 7.6), out + 90 + s * 24);
      prop('crate', oo(31.6, 0, s * 8.6), out + s * 30, [1.4, 1.4, 1.4]);
      reactive('Fuel canister', 'explosive', oo(36, 0, s * 8.6), [0.9, 1.4, 0.9], 'hazard');
      prop('container-long', oo(44.6, 0, s * 8), out + 90 + s * 30);
    }
    ramp('Pump ramp', ...o(28.4, 0), out + 90, 4, 8.6, 3.4);
    line([oo(24, 0, 0), oo(17, 0, 0)]);
    jumpPad(kit, ...o(46, 0), 15, 0, out);
    lamp(oo(38, 8, 0), ENERGY, 1.5, 22);
    area(pump, ...o(38, 0), 15, 15);

    // On the floor between them.
    for (const side of [24, 96]) {
      const f = (u: number, v: number) => turned(0, 0, turn + side, u, v);
      racks(...f(44, 0), turn + side + 90, 4);
      racks(...f(40, 0), turn + side + 90, 2);
      const [lx, lz] = f(42, 0);
      lamp([lx, 5, lz], '#8fd8ff', 0.9, 16);
    }
    for (const a of [18, 100]) {
      const [x, z] = turned(0, 0, turn + a, 21, 0);
      if (a === 18) spikes('Spike bed', x, z, 0, turn + a);
      else prop('sandbags', [x, 0, z], turn + a + 14, [1.15, 1.7, 4.6]);
    }

    for (const side of [turn + 30, turn + 90]) {
      const [wx, wz] = turned(0, 0, side, EDGE + 0.7, 0);
      slab('Outer wall', wx, wz, 1.4, R - 3.4, 10, { base: -0.5, yaw: side, color: STONE.deep });
      const [nx, nz] = turned(0, 0, side, EDGE - 0.02, 0);
      for (const y of [3.4, 8.6]) neon('Wall light', [nx, y, nz], [0.06, 0.08, R - 4], y < 5 ? ENERGY : LINE, side);
      const [qx, qz] = turned(0, 0, side + 30, R - 0.2, 0);
      hex('Corner tower', qx, qz, 2, 12.5, { base: -0.5, yaw: side, color: STONE.deep });
    }
  });

  darkness(kit, R + 4, R + 4, 6);

  return finishTrainingMap(
    name,
    'battleroyale',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('void-teal'), particles: 'motes', skyColor: '#13252b', fogColor: '#11212a', fogDensity: 0.0045, horizonColor: '#20434b', voidColor: '#050b0e',
      ambientIntensity: 0.95, sunIntensity: 1.5, sunColor: '#e2f6ff',
    },
    {}
  );
}
