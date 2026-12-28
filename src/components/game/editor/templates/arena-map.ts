/**
 * "The Ledger", Competitive 4v4, 52 x 72 m, the same for both teams.
 * Three lanes: the running line in the west, high stones over spikes with a wall to run;
 * the Ledger stone with the hill in the middle; the rack hall in the east, tight and full
 * of cover. Below them a coolant tunnel runs from one side to the other.
 */
import type { MapDocument } from '../map-document';
import { cutHoles, TUNNEL_FLOOR, digKit } from './dig-kit';
import { jumpPad } from './jump-pad';
import { darkness } from './training-architecture';
import { ACCENT, AMBER, createKit, finishTrainingMap, skyTexture } from './training-kit';
import { trialKit } from './trial-kit';
import { ENERGY, LINE, STONE } from './trial-style';

export const TRAINING_COMPETITIVE_NAME = 'The Ledger — Competitive';

const HX = 26;
const HZ = 36;

export function createTrainingCompetitiveMap(name = TRAINING_COMPETITIVE_NAME): MapDocument {
  const kit = createKit();
  const { add, prop, neon, lamp, reactive, area } = kit;
  const { slab, hex, ramp, line, panel, gateway, saw, spikes, racks } = trialKit(kit);
  const dig = digKit(kit, (label, pos, size, color, extra) => kit.box(label, pos, size, 'grey', { primitive: 'slab', color, ...extra }));

  // The coolant tunnel: east of the hill, so walking it never counts as holding it.
  const wells = [dig.wellAt(7, 18, '+z'), dig.wellAt(7, -18, '-z'), dig.wellAt(13.9, 0, '+x')];
  dig.slabs('Arena floor', cutHoles([-HX, HX, -HZ, HZ], wells), 0, STONE.wall);
  dig.tunnel('Coolant tunnel', [[5.5, 8.5, -12.6, 12.6], ...wells], STONE.block, STONE.wall);
  dig.water('Coolant', [7.4, 8.5, -12.4, 12.4], TUNNEL_FLOOR);
  dig.well('Tunnel', 7, 18, '+z', STONE.path);
  dig.well('Tunnel', 7, -18, '-z', STONE.path);
  dig.well('Tunnel', 13.9, 0, '+x', STONE.path);
  for (const z of [-9, -3, 3, 9]) neon('Tunnel light', [5.53, -1.2, z], [0.06, 0.12, 2], z < 0 ? ACCENT : AMBER);
  for (const z of [-6, 6]) lamp([7, -0.9, z], '#9fd8e0', 1.2, 12);

  for (const s of [-1, 1]) {
    slab('Outer wall', 0, s * (HZ + 0.6), HX * 2 + 2.4, 1.2, 8, { base: -0.5, color: STONE.deep });
    slab('Outer wall', s * (HX + 0.6), 0, 1.2, HZ * 2, 8, { base: -0.5, color: STONE.deep });
    neon('Wall light', [0, 6.6, s * (HZ - 0.02)], [HX * 2 - 2, 0.08, 0.06], LINE);
    neon('Wall light', [s * (HX - 0.02), 6.6, 0], [0.06, 0.08, HZ * 2 - 2], LINE);
  }

  // The Ledger stone, with the hill on it.
  hex('Ledger stone', 0, 0, 5.2, 1.2, { yaw: 30, color: STONE.path });
  add('Hill', 'control_point', [0, 1.2, 0], { color: ACCENT, controlPoint: { radius: 3.5, captureSec: 8, pointsPerSec: 1 } });
  neon('Ledger light', [0, 1.21, 0], [2.4, 0.03, 2.4], LINE).primitive = 'hex';
  lamp([0, 8, 0], '#e6f0fa', 2, 26);
  area('The Ledger', 0, 0, 16, 26);

  for (const s of [-1, 1]) {
    const team = s < 0 ? 'team_a' : 'team_b';
    const label = s < 0 ? 'Team A' : 'Team B';
    const color = s < 0 ? ACCENT : AMBER;
    const light = s < 0 ? '#4cc3ff' : '#ff9d3c';
    /** Uphill towards this team's end, or away from it. */
    const home = s < 0 ? 180 : 0;
    const away = home + 180;

    // The dock: a raised deck, a gate into each lane.
    slab(`${label} dock`, 0, s * 31.8, 30, 8, 1.4, { color: STONE.block });
    for (const x of [-11, 0, 11]) ramp('Dock ramp', x, s * 25.6, home, 5, 5, 1.4);
    [-4.5, -1.5, 1.5, 4.5].forEach((x, i) =>
      add(`${label} spawn ${i + 1}`, `spawn_${team}` as const, [x, 1.4, s * 33], { color, rotation: [0, away, 0] })
    );
    add('Flag', 'ctf_flag', [7.6, 1.4, s * 32.4], { color, ctfFlag: { team } });
    add('Base heal', 'trigger_zone', [20.4, 0, s * 32], {
      color: ACCENT,
      triggerZone: { effect: 'heal', amount: 5, intervalMs: 500, durationMs: 4000, text: '', team, width: 4, depth: 4, height: 3 },
    });
    neon('Heal ring', [20.4, 0.01, s * 32], [4, 0.03, 4], ENERGY).primitive = 'hex';
    for (const x of [-12.8, -10.6]) prop('crate', [x, 1.4, s * 34.4], 14, [0.95, 0.95, 0.95]);
    racks(-20.4, s * 34.6, 0, 4);
    lamp([0, 6, s * 30], light, 1.4, 24);
    area(`${label} Dock`, 0, s * 29, HX * 2, 14);

    // The wall in front of it.
    for (const [x, w] of [[-23, 6], [-8.5, 11], [8.5, 11], [23, 6]] as const) slab('Lane wall', x, s * 21.4, w, 0.9, 4.2, { color: STONE.wall });
    for (const x of [-17, 0, 17]) gateway('Lane gate', x, s * 21.4, 0, 4, 0, light);
    for (const x of [-8.5, 8.5]) neon('Lane wall light', [x, 4.2, s * 21.4], [10.6, 0.06, 0.3], light);

    // Middle: a screen behind the gate, then cover in a ring round the stone.
    slab('Gate screen', 0, s * 15.4, 6.6, 0.9, 3.6, { color: STONE.wall });
    neon('Screen light', [0, 3.6, s * 15.4], [6, 0.06, 0.3], light);
    line([[0, 1.4, s * 29], [0, 1.4, s * 28.2]], light);
    ramp('Ledger ramp', 0, s * 6.6, away, 3.6, 4.4, 1.2);
    for (const x of [-1, 1]) slab('Ledger cover', x * 3.1, s * 2.1, 1.9, 0.6, 2.4, { base: 1.2, yaw: x * s * 30, color: STONE.deep });
    prop('barrier-concrete', [-5.6, 0, s * 11.6], s * 14, [3, 1.3, 1]);
    prop('barrier-traffic', [3.6, 0, s * 11], -s * 12);
    reactive('Breakable crate', 'breakable', [-1.4, 0, s * 11.4], [1.2, 1.2, 1.2], 'grey');

    // West: up a step, onto the line, past the saw and along the wall to the lookout.
    const w = -17;
    ramp('Line ramp', w, s * 17.7, away, 3.6, 4, 1.4);
    hex('Line stone', w, s * 12, 2.4, 2.7, { yaw: 30 });
    slab('Line beam', w, s * 6.9, 1.6, 4, 3.2);
    line([[w, 2.7, s * 13.8], [w, 2.7, s * 10.2]]);
    line([[w, 3.2, s * 8.7], [w, 3.2, s * 5.1]]);
    panel('Run wall', w - 3, s * 9.6, 0, 9, 6.4);
    for (const z of [14.6, 9.6]) spikes('Spike bed', w, s * z, 0);
    prop('container-small', [w + 5.4, 0, s * 12.8], 90);
    jumpPad(kit, w + 4, s * 7, 14.5);

    // East: racks across the hall, with gaps that swap sides.
    racks(20.4, s * 16.6, 0, 5);
    racks(14.6, s * 12.2, 0, 3);
    racks(20.2, s * 8, 0, 4);
    prop('container-long', [12.6, 0, s * 6.4], 0);
    prop('crate', [24.6, 0, s * 12.4], 20, [1.3, 1.3, 1.3]);
    reactive('Fuel canister', 'explosive', [16.8, 0, s * 4.6], [0.9, 1.4, 0.9], 'hazard');
    lamp([18, 5, s * 11], '#8fd8ff', 1, 18);
    lamp([w, 6, s * 11], ENERGY, 1, 18);
  }
  // The lookout half way down the line, and stones from it to the middle.
  hex('Lookout', -17, 0, 3.4, 3.8, { yaw: 30, color: STONE.wall });
  line([[-17, 3.8, -2.2], [-17, 3.8, 2.2]]);
  line([[-16.4, 3.8, 0], [-14.4, 3.8, 0]]);
  slab('Cross stone', -9.4, 0, 3.6, 2.6, 2.6);
  saw('Slot saw', -9.4, 0, 90, 1.8, 2.6, 1.2);
  // A bridge over the rack hall, from the crates by the wall.
  slab('Hall bridge', 20.6, 0, 3, 7.4, 3, { base: 2.5, color: STONE.path });
  for (const z of [-3, 3]) slab('Bridge leg', 20.6, z, 2.4, 0.8, 2.5, { color: STONE.deep });
  for (const s of [-1, 1]) ramp('Bridge ramp', 24.4, s * 4.4, s < 0 ? 0 : 180, 2.4, 7, 3);
  slab('Bridge landing', 23.6, 0, 3.6, 2.4, 3, { base: 2.5, color: STONE.path });
  slab('Bridge leg', 24.4, 0, 0.8, 1.6, 2.5, { color: STONE.deep });
  area('Running Line', -18.5, 0, 13, 42);
  area('Cross Stone', -10, 0, 4, 12);
  area('Rack Hall', 17, 0, 16, 42);

  darkness(kit, HX, HZ, 4);

  return finishTrainingMap(
    name,
    'competitive',
    kit,
    {
      sky: 'custom', skyTextureUrl: skyTexture('void-teal'), particles: 'motes', skyColor: '#16242c', fogColor: '#142029', fogDensity: 0.0045, horizonColor: '#24404a', voidColor: '#060c10',
      ambientIntensity: 1, sunIntensity: 1.5, sunColor: '#e2f1ff',
    },
    { competitive: { maxPlayersPerTeam: 4, hillScoreLimit: 100, flagCaptureLimit: 3, roundCount: 5, roundTimeSec: 180, buyTimeSec: 15, warmupSec: 10 } }
  );
}
