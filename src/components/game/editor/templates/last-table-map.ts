/**
 * "The Last Table", Battle Royale (2v2v2), 120 m from corner to corner.
 * Six sides, the same from each team's dock. Two ways to everywhere: the canyon floor,
 * slow and full of cover, and the running line above it, a loop of stones past three
 * outposts with a spur from every dock to the Table in the middle. Miss a jump and you
 * land in the canyon; ramps and jump pads bring you back up.
 */
import type { MapDocument } from '../map-document';
import { ACCENT, AMBER, VIOLET, createKit, finishTrainingMap, skyTexture, turned, type Vec3 } from './training-kit';
import { darkness } from './training-architecture';
import { trialKit } from './trial-kit';
import { ENERGY, LINE, SAW, STONE, VIOLET_LIGHT } from './trial-style';
import { jumpPad } from './jump-pad';

export const TRAINING_ROYALE_NAME = 'The Last Table — Battle Royale';

const R = 62;
const EDGE = R * Math.cos(Math.PI / 6);
const TABLE = 4.8;

const TEAMS = [
  { kind: 'spawn_team_a', team: 'Team A', color: ACCENT, light: '#4cc3ff' },
  { kind: 'spawn_team_b', team: 'Team B', color: AMBER, light: '#ff9d3c' },
  { kind: 'spawn_team_c', team: 'Team C', color: VIOLET, light: VIOLET_LIGHT },
] as const;
const OUTPOSTS = ['Saw Works', 'Spike Garden', 'Relay'] as const;
const STACKS = ['Rack Hall A', 'Rack Hall B', 'Rack Hall C'] as const;

export function createTrainingRoyaleMap(name = TRAINING_ROYALE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, neon, lamp, reactive, area } = kit;
  const { slab, hex, ramp, line, panel, gateway, saw, spikes, racks, water } = trialKit(kit);

  hex('Canyon floor', 0, 0, R, 0, { base: -0.5, color: STONE.wall });

  // The Table: a stone roof on six walls. Climb it, or go in under it.
  hex('The Table', 0, 0, 11, TABLE, { base: TABLE - 0.8, color: STONE.path });
  water('Coolant pool', [-3, 3, -3, 3], 0);
  for (let i = 0; i < 6; i += 1) {
    const at = (u: number, v: number) => turned(0, 0, i * 60, u, v);
    const [px, pz] = turned(0, 0, i * 60 + 30, 10.2, 0);
    slab('Table pillar', px, pz, 1.4, 1.4, TABLE - 0.8, { yaw: i * 60 + 30, color: STONE.deep });
    if (i % 2) {
      const [wx, wz] = at(8.9, 0);
      slab('Table wall', wx, wz, 0.9, 8.6, TABLE - 0.8, { yaw: i * 60, color: STONE.wall });
    } else {
      for (const s of [-1, 1]) {
        const [wx, wz] = at(8.9, s * 3.5);
        slab('Table wall', wx, wz, 0.9, 2.2, TABLE - 0.8, { yaw: i * 60, color: STONE.wall });
      }
      const [cx, cz] = at(5.4, 0);
      neon('Under light', [cx, TABLE - 0.86, cz], [0.3, 0.05, 3], ENERGY, i * 60);
    }
    // On top: a ring of stones to fight round.
    if (i % 2 === 0) {
      const [cx, cz] = turned(0, 0, i * 60 + 60, 5.4, 0);
      slab('Table cover', cx, cz, 0.8, 3.6, TABLE + 1.3, { base: TABLE, yaw: i * 60 + 60, color: STONE.wall });
    }
  }
  hex('Beacon stone', 0, 0, 1.3, TABLE + 3.4, { base: TABLE, color: STONE.deep });
  for (const y of [0.6, 1.6, 2.6]) neon('Beacon band', [0, TABLE + y, 0], [2.7, 0.1, 2.7], LINE).primitive = 'hex';
  lamp([0, TABLE + 5, 0], LINE, 2, 30);
  lamp([0, 2.6, 0], ENERGY, 1.4, 14);
  area('The Table', 0, 0, 20, 20);

  TEAMS.forEach(({ kind, team, color, light }, k) => {
    const turn = k * 120;
    /** `u` metres out from the middle towards this dock, `v` to its side. */
    const at = (u: number, v: number) => turned(0, 0, turn, u, v);
    const inward = turn - 90;
    const on = (u: number, y: number, v: number): Vec3 => [at(u, v)[0], y, at(u, v)[1]];

    // The dock: a deck with a blast wall, one gate onto the line and a ramp at each end.
    slab(`${team} dock`, ...at(46.4, 0), 13, 22, 3, { yaw: turn, color: STONE.block });
    for (const s of [-1, 1]) {
      slab('Blast wall', ...at(40.5, s * 6.9), 0.7, 7.4, 5.8, { base: 3, yaw: turn, color: STONE.wall });
      neon('Blast wall light', on(40.5, 5.8, s * 6.9), [0.3, 0.06, 7], light, turn);
      ramp('Dock ramp', ...at(46.4, s * 15.4), turn + (s > 0 ? 180 : 0), 5, 9, 3);
      prop('crate', on(51.2, 3, s * 8.4), inward + s * 12, [0.95, 0.95, 0.95]);
      racks(...at(44, s * 9.8), turn, 2, 3);
      add(`${team} spawn ${s > 0 ? 2 : 1}`, kind, on(48, 3, s * 8.2), { color, rotation: [0, inward, 0] });
      lamp(on(46, 6.4, s * 6), light, 1.1, 18);
    }
    gateway(`${team} gate`, ...at(40.5, 0), inward, 5, 3, light);
    area(`${team} Dock`, ...at(46, 0), 24, 24);

    // The spur: three stones, each a little higher, to the Table.
    hex('Fork stone', ...at(33.2, 0), 3.6, 3, { yaw: turn });
    hex('Spur stone', ...at(24.3, 0), 3, 3.8, { yaw: turn });
    hex('Spur stone', ...at(16.4, 0), 2.6, 4.4, { yaw: turn });
    line([on(48, 3, 0), on(40, 3, 0)], light);
    line([on(36, 3, 0), on(30.4, 3, 0)]);
    line([on(26.6, 3.8, 0), on(22, 3.8, 0)]);
    line([on(18.4, 4.4, 0), on(14.4, 4.4, 0)]);
    line([on(9.2, TABLE, 0), on(1.4, TABLE, 0)]);

    // Both ways round from the fork stone to the outposts.
    const [fu, fv] = [33.2, 0];
    for (const s of [-1, 1]) {
      const [ou, ov] = [20, s * 34.64];
      const span = Math.hypot(ou - fu, ov - fv);
      const [du, dv] = [(ou - fu) / span, (ov - fv) / span];
      const step = (t: number, side = 0) => [fu + du * t - dv * side, fv + dv * t + du * side] as const;
      const heading = turn + (Math.atan2(du, dv) * 180) / Math.PI;
      const stones: [number, number, number, number][] = [[8.7, 3.6, 4.6, 3.3], [16.6, s > 0 ? 1.5 : 3.6, 4.6, 3.9], [24.4, 3.6, 4.6, 3.4]];
      for (const [t, wide, long, top] of stones) {
        slab('Runner stone', ...at(...step(t)), wide, long, top, { yaw: heading });
        line([on(step(t - 1.9)[0], top, step(t - 1.9)[1]), on(step(t + 1.9)[0], top, step(t + 1.9)[1])]);
      }
      if (s > 0) panel('Run wall', ...at(...step(16.6, -2.6)), heading, 10, 7, 0);
      else saw('Slot saw', ...at(...step(16.6)), heading, 2.4, 3.9, 1.1);
    }

    // Canyon floor: cover between the stones, and a pad back up to the fork stone.
    for (const s of [-1, 1]) {
      jumpPad(kit, ...at(28.8, s * 6.4), 14, 0, turn);
      prop('container-long', on(35.4, 0, s * 9.4), turn + s * 24);
      prop('barrier-concrete', on(20.6, 0, s * 7.4), turn + 90 + s * 18);
      prop('crate', on(24.6, 0, s * 11.6), turn + 20, [1.4, 1.4, 1.4]);
      prop('crate', on(26.2, 0, s * 12.2), turn + 48);
      reactive('Fuel canister', 'explosive', on(38, 0, s * 13.4), [0.9, 1.4, 0.9], 'hazard');
    }
    lamp(on(28, 7, 0), '#dfe8ff', 1, 24);

    // The outpost between this dock and the next one.
    const out = turn + 60;
    const o = (u: number, v: number) => turned(0, 0, out, u, v);
    const oo = (u: number, y: number, v: number): Vec3 => [o(u, v)[0], y, o(u, v)[1]];
    hex(OUTPOSTS[k]!, ...o(40, 0), 8, 3, { yaw: out });
    hex('Lookout', ...o(40.8, 0), 3, 5.6, { base: 3, yaw: out, color: STONE.wall });
    slab('Lookout step', ...o(40.8, 3.6), 2.2, 1.7, 4.3, { base: 3, yaw: out, color: STONE.wall });
    neon('Lookout light', oo(40.8, 5.61, 0), [1.6, 0.03, 1.6], LINE, 45 + out);
    ramp('Outpost ramp', ...o(29.2, 0), out + 90, 4.4, 8, 3);
    ramp('Table ramp', ...o(14.4, 0), out - 90, 4.4, 10, TABLE);
    line([oo(25, 0, 0), oo(19.6, 0, 0)]);
    line([oo(33.4, 3, 0), oo(36.6, 3, 0)]);
    lamp(oo(40, 8, 0), [SAW, LINE, ENERGY][k]!, 1.6, 24);
    area(OUTPOSTS[k]!, ...o(40, 0), 16, 16);
    for (const s of [-1, 1]) {
      if (k === 0) saw('Slot saw', ...o(36.6, s * 4.4), out + s * 30, 2.6, 3, 1.3);
      if (k === 1) spikes('Spike bed', ...o(36.4, s * 3.9), 3, out + s * 30);
      if (k === 2) panel('Relay screen', ...o(36.4, s * 4.4), out + s * 28, 3.4, 2.4, 3, ENERGY);
      // Below: a screen each side of the ramp.
      prop('barrier-traffic', oo(24, 0, s * 6.4), out + 90 - s * 20);
      prop('sandbags', oo(24.6, 0, s * 11), out + s * 34, [1.15, 1.7, 5]);
    }

    // The corner beyond it: a hall of Prisma racks to hide in.
    const c = (u: number, v: number) => turned(0, 0, turn + 30, u, v);
    for (const u of [44.5, 49, 53.5]) racks(...c(u, 0), turn + 30 + 90, u > 50 ? 5 : 3);
    const c2 = (u: number, v: number) => turned(0, 0, turn + 90, u, v);
    prop('container-big', [c2(50, 0)[0], 0, c2(50, 0)[1]], turn + 90);
    prop('container-small', [c2(43.6, 2.4)[0], 0, c2(43.6, 2.4)[1]], turn + 70);
    for (const f of [c, c2]) lamp([f(47, 0)[0], 4.6, f(47, 0)[1]], '#8fd8ff', 0.9, 16);
    area(STACKS[k]!, ...c(50, 0), 14, 14);

    // Two sides of the outer wall.
    for (const side of [turn, out]) {
      const [wx, wz] = turned(0, 0, side, EDGE + 0.7, 0);
      slab('Outer wall', wx, wz, 1.4, R - 3.4, 10, { base: -0.5, yaw: side, color: STONE.deep });
      const [nx, nz] = turned(0, 0, side, EDGE - 0.02, 0);
      for (const y of [3.4, 8.6]) neon('Wall light', [nx, y, nz], [0.06, 0.08, R - 4], y < 5 ? light : LINE, side);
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
      sky: 'custom', skyTextureUrl: skyTexture('void-violet'), particles: 'motes', skyColor: '#1a2030', fogColor: '#161c2a', fogDensity: 0.0045, horizonColor: '#2a3346', voidColor: '#070a11',
      ambientIntensity: 0.95, sunIntensity: 1.5, sunColor: '#dce6ff',
    },
    {}
  );
}
