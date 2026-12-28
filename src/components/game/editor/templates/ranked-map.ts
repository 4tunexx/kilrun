/**
 * The ranked Competitive map: "LOWPOLY | FPS | TDM | GAME | MAP by ResoForge" by Space_One
 * (CC-BY-4.0, see public/game/maps/CREDITS.txt), scaled up, with its collision boxes baked
 * once into resoforge-collision.json.
 */
import type { CsgLocalPad, EditorEntity, MapDocument } from '../map-document';
import { createKit, finishTrainingMap, skyTexture } from './training-kit';
import collision from './resoforge-collision.json';

export const RANKED_COMPETITIVE_NAME = 'ResoForge TDM — Ranked (map by Space_One, CC-BY 4.0)';
const MODEL = '/game/maps/resoforge-tdm.glb';
const SCALE = 2.5;
// Clear floor spots at the two ends and near the middle, checked against the collision boxes.
const SPAWNS_A = [[-1.5, -19], [-3, -19], [-7.5, -19], [-4.5, -18.5]] as const;
const SPAWNS_B = [[0, 18.5], [-1.5, 18.5], [1.5, 18.5], [-3, 18.5]] as const;
const HILL = [-2, 4.5] as const;

export function createRankedCompetitiveMap(name = RANKED_COMPETITIVE_NAME): MapDocument {
  const kit = createKit();
  const { add, lamp } = kit;

  // The model's floor sits 0.05 units above its lowest point; sink it so that floor is at height 0.
  add('Map model', 'prop', [0, -0.05 * SCALE, 0], {
    layerId: 'trn_props',
    model: 'map-resoforge-tdm',
    customModelUrl: MODEL,
    collisionSize: [8.5, 4.05, 16.4],
    scale: [SCALE, SCALE, SCALE],
    solid: true,
    meshCollisionPads: (collision.pads as CsgLocalPad[]).map((p) => ({ ...p })),
    meshCollisionBakeKey: collision.key,
  } as Partial<EditorEntity>);

  const teams = [
    { team: 'team_a', color: '#3b82f6', spots: SPAWNS_A, yaw: 0 },
    { team: 'team_b', color: '#f59e0b', spots: SPAWNS_B, yaw: 180 },
  ] as const;
  for (const { team, color, spots, yaw } of teams) {
    spots.forEach(([x, z], i) =>
      add(`${team === 'team_a' ? 'Team A' : 'Team B'} spawn ${i + 1}`, `spawn_${team}` as const, [x, 0.2, z], {
        color,
        rotation: [0, yaw, 0],
      })
    );
    add('Flag', 'ctf_flag', [spots[1][0], 0.1, spots[1][1]], { color, ctfFlag: { team } });
    lamp([spots[0][0], 6, spots[0][1]], color, 1.2, 18);
  }
  add('Hill', 'control_point', [HILL[0], 0.1, HILL[1]], {
    color: '#38bdf8',
    controlPoint: { radius: 3, captureSec: 8, pointsPerSec: 1 },
  });
  lamp([0, 10, 0], '#fff4e0', 1.4, 34);

  return finishTrainingMap(
    name,
    'competitive',
    kit,
    { sky: 'custom', skyTextureUrl: skyTexture('void-amber'), particles: 'motes', skyColor: '#2a2018', fogColor: '#251d17', fogDensity: 0.004, horizonColor: '#4c3924', voidColor: '#0d0906' },
    { competitive: { buyTimeSec: 15, flagCaptureLimit: 3, hillScoreLimit: 100, maxPlayersPerTeam: 4, roundCount: 5, roundTimeSec: 180, warmupSec: 10 } }
  );
}
