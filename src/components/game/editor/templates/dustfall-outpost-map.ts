/**
 * "The Loop", Competitive 4v4, 56 x 62 m, the same for both teams.
 * The course of the title art: a raised loop round a dark pit, a stone in the middle with
 * a lit doorway, saws down one side of the loop and spikes down the other. The pit is
 * the quiet way, full of cover, with ramps up at both ends.
 */
import type { MapDocument } from '../map-document';
import { jumpPad } from './jump-pad';
import { darkness } from './training-architecture';
import { ACCENT, AMBER, createKit, finishTrainingMap, skyTexture } from './training-kit';
import { trialKit } from './trial-kit';
import { ENERGY, LINE, STONE, VIOLET_LIGHT } from './trial-style';

export const DUSTFALL_NAME = 'The Loop — Competitive';

const HX = 28;
const HZ = 31;

export function createDustfallOutpostMap(name = DUSTFALL_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, neon, lamp, reactive, area } = kit;
  const { slab, hex, ramp, line, panel, gateway, saw, spikes, racks, water } = trialKit(kit);

  slab('Pit floor', 0, 0, HX * 2, HZ * 2, 0, { base: -0.5, color: STONE.wall });
  for (const s of [-1, 1]) {
    slab('Outer wall', 0, s * (HZ + 0.6), HX * 2 + 2.4, 1.2, 9, { base: -0.5, color: STONE.deep });
    slab('Outer wall', s * (HX + 0.6), 0, 1.2, HZ * 2, 9, { base: -0.5, color: STONE.deep });
    neon('Wall light', [0, 7.4, s * (HZ - 0.02)], [HX * 2 - 2, 0.08, 0.06], LINE);
    neon('Wall light', [s * (HX - 0.02), 7.4, 0], [0.06, 0.08, HZ * 2 - 2], LINE);
  }

  // The stone in the middle and its doorway of light.
  hex('Middle stone', 0, 0, 7, 3.4, { color: STONE.path });
  gateway('Doorway', 0, 0, 0, 2.6, 3.4);
  for (const s of [-1, 1]) {
    ramp('Middle ramp', s * 9.4, 0, s > 0 ? -90 : 90, 4, 7, 3.4);
    slab('Middle cover', s * 4.6, 0, 0.7, 2.6, 4.6, { base: 3.4, color: STONE.wall });
    line([[s * 14.6, 0, 0], [s * 13.2, 0, 0]]);
  }
  lamp([0, 9, 0], LINE, 2, 26);
  area('The Doorway', 0, 0, 16, 16);

  for (const s of [-1, 1]) {
    const team = s < 0 ? 'team_a' : 'team_b';
    const label = s < 0 ? 'Team A' : 'Team B';
    const color = s < 0 ? ACCENT : AMBER;
    const light = s < 0 ? '#4cc3ff' : '#ff9d3c';
    const home = s < 0 ? 180 : 0;

    slab(`${label} dock`, 0, s * 25, 24, 9.6, 3, { color: STONE.block });
    for (const [x, w] of [[0, 6.6], [-7, 4], [7, 4]] as const) {
      slab('Dock shield', x, s * 24.4, w, 0.7, 5.4, { base: 3, color: STONE.wall });
      neon('Shield light', [x, 5.4, s * 24.4], [w - 0.4, 0.06, 0.3], light);
    }
    [-6, -2, 2, 6].forEach((x, i) => add(`${label} spawn ${i + 1}`, `spawn_${team}` as const, [x, 3, s * 27], { color, rotation: [0, home + 180, 0] }));
    for (const x of [-10, 10]) prop('crate', [x, 3, s * 28.8], 14, [0.95, 0.95, 0.95]);
    racks(0, s * 29.2, 0, 4, 3);
    for (const x of [-7.6, 7.6]) ramp('Pit ramp', x, s * 16.5, home, 4, 7.6, 3);
    lamp([0, 7.6, s * 25], light, 1.5, 24);
    area(`${label} Dock`, 0, s * 25, 26, 12);

    // Straight ahead: one stone between the dock and the middle.
    hex('Middle step', 0, s * 13.7, 2.8, 3.2, { yaw: 30 });
    line([[0, 3, s * 23.6], [0, 3, s * 20.6]], light);
    line([[0, 3.2, s * 15.6], [0, 3.2, s * 11.8]]);

    // The loop: a corner each side, then the long runs.
    for (const x of [-1, 1]) {
      hex('Corner stone', x * 20, s * 21.4, 4.4, 3.4, { yaw: 30 });
      line([[x * 9, 3, s * 21.4], [x * 11.6, 3, s * 21.4]]);
      line([[x * 17.4, 3.4, s * 21.4], [x * 20, 3.4, s * 21.4], [x * 20, 3.4, s * 18.4]]);
      slab('Loop stone', x * 20, s * 10.8, 4, 7, 3, { color: STONE.path });
      line([[x * 20, 3, s * 14], [x * 20, 3, s * 7.6]]);
      lamp([x * 20, 7, s * 16], x < 0 ? ENERGY : VIOLET_LIGHT, 1.1, 18);
    }
    saw('Loop saw', 18.8, s * 10.8, 90, 2.2, 3, 1.1, VIOLET_LIGHT);
    saw('Loop saw', 21.4, s * 8.6, 90, 2.2, 3, -1.1);
    spikes('Loop spikes', -21, s * 12, 3);
    spikes('Loop spikes', -19, s * 9, 3);
    panel('Run wall', -23.4, s * 6.4, 0, 9, 7);

    // The pit.
    water('Spill', [-13.6, -10.4, Math.min(s * 4.4, s * 13.4), Math.max(s * 4.4, s * 13.4)], 0);
    racks(12.6, s * 9.6, 90, 4);
    prop('container-long', [-6.2, 0, s * 9.4], 20 * s);
    prop('container-small', [4.8, 0, s * 9.6], 70);
    prop('barrier-concrete', [15.6, 0, s * 4.4], 90, [3, 1.3, 1]);
    prop('crate', [-15.6, 0, s * 15.4], 15, [1.4, 1.4, 1.4]);
    reactive('Fuel canister', 'explosive', [14.6, 0, s * 16], [0.9, 1.4, 0.9], 'hazard');
    jumpPad(kit, s * -16, s * 7.5, 14.5);
    lamp([-11, 3, s * 9], '#7fe0ff', 0.9, 14);
  }
  for (const x of [-1, 1]) {
    hex('Loop lookout', x * 20, 0, 3.6, 3.8, { yaw: 30, color: STONE.wall });
    line([[x * 20, 3.8, -2.4], [x * 20, 3.8, 2.4]]);
  }
  area('Saw Run', 20, 0, 12, 34);
  area('Spike Run', -20, 0, 12, 34);

  darkness(kit, HX, HZ, 4);

  return finishTrainingMap(
    name,
    'competitive',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('void-blue'), particles: 'motes', skyColor: '#141c2c', fogColor: '#121a28', fogDensity: 0.0045, horizonColor: '#263552', voidColor: '#05080f',
      ambientIntensity: 1, sunIntensity: 1.5, sunColor: '#e2eaff',
    },
    { competitive: { maxPlayersPerTeam: 4 } }
  );
}
