/** One-click answers to publish checks: adds whatever a map is missing. */
import { defaultMonsterSpawn, defaultRevive, defaultHealthFloor, type EditorEntity, type MapDocument } from './map-document';
import { marker, type BuildContext, type Vec3 } from './structure-builders';

export type PublishFix =
  | 'start'
  | 'horde_starts'
  | 'finish'
  | 'spawn_trapper'
  | 'spawn_monster'
  | 'health_floor'
  | 'revive_pad'
  | 'wire_traps'
  | 'team_a'
  | 'team_b'
  | 'team_c';

export const PUBLISH_FIX_LABELS: Record<PublishFix, string> = {
  start: 'Add Start',
  horde_starts: 'Fill to 4 spawns',
  finish: 'Add Finish',
  spawn_trapper: 'Add Trapper Spawn',
  spawn_monster: 'Add Enemy Spawn',
  health_floor: 'Add Health Floor',
  revive_pad: 'Add Revive Pad',
  wire_traps: 'Add buttons for them',
  team_a: 'Fill Team A to 4',
  team_b: 'Fill Team B to 4',
  team_c: 'Fill Team C to 2',
};

/** Tops a spawn kind up to four, lined up beside any that already exist. */
function fillSpawns(
  doc: MapDocument,
  ctx: BuildContext,
  kinds: EditorEntity['kind'][],
  kind: EditorEntity['kind'],
  name: string,
  color: string,
  fallback: Vec3
): EditorEntity[] {
  const have = doc.entities.filter((e) => kinds.includes(e.kind));
  const last = have[have.length - 1];
  const from: Vec3 = last ? [last.position[0] + 1.5, last.position[1], last.position[2]] : fallback;
  return Array.from({ length: Math.max(0, 4 - have.length) }, (_, i) =>
    marker({ ...ctx, at: from }, kind, `${name} ${have.length + i + 1}`, [i * 1.5, 0, 0], color)
  );
}

/** Traps and solid doors that no button works. */
export function unwiredTargets(entities: EditorEntity[]): EditorEntity[] {
  const driven = new Set(
    entities.flatMap((e) => (e.kind === 'button' || e.kind === 'action' ? e.animation?.activatesEntityIds ?? [] : []))
  );
  return entities.filter((e) => {
    const listens = e.animation?.listenToEntityId;
    if (driven.has(e.id) || listens || e.animation?.trigger === 'interact') return false;
    if (e.kind === 'trap') return true;
    return e.kind === 'door' && (e.solid === true || e.collideMaterial === 'solid');
  });
}

/**
 * A button for every unwired trap or door, beside it in the trapper's lane, so
 * the trapper walks the course and finds each one level with what it fires.
 */
function wireTraps(doc: MapDocument, ctx: BuildContext): EditorEntity[] {
  const find = (...kinds: EditorEntity['kind'][]) => doc.entities.find((e) => kinds.includes(e.kind));
  const start = find('start', 'spawn_runner');
  const finish = find('finish');
  const trapper = find('spawn_trapper');
  // The course runs along whichever ground axis Start and Finish differ most on.
  const along = start && finish && Math.abs(finish.position[0] - start.position[0]) > Math.abs(finish.position[2] - start.position[2]) ? 0 : 2;
  const across = along === 0 ? 2 : 0;
  return unwiredTargets(doc.entities).map((target) => {
    const at: Vec3 = [target.position[0], trapper?.position[1] ?? target.position[1], target.position[2]];
    at[across] = trapper ? trapper.position[across]! : target.position[across]! + 6;
    const button = marker({ ...ctx, at }, 'button', `${target.name} button`, [0, 0, 0], '#f59e0b');
    return { ...button, animation: { ...button.animation!, activatesEntityIds: [target.id] } };
  });
}

export function buildPublishFix(doc: MapDocument, fix: PublishFix, ctx: BuildContext): EditorEntity[] {
  const [x, y, z] = ctx.at;
  const one = (kind: EditorEntity['kind'], name: string, color: string, extra?: Partial<EditorEntity>) => [
    marker(ctx, kind, name, [0, 0, 0], color, extra),
  ];
  const pad = { scale: [2, 1, 2] as Vec3, solid: true, collideMaterial: 'solid' as const };
  switch (fix) {
    case 'wire_traps':
      return wireTraps(doc, ctx);
    case 'start':
      return one('start', 'Runner Spawn 1', '#22c55e');
    case 'horde_starts':
      return fillSpawns(doc, ctx, ['start', 'spawn_runner'], 'start', 'Player Spawn', '#22c55e', ctx.at);
    case 'finish':
      return one('finish', 'Finish', '#fbbf24', { scale: [2.2, 1, 2.2], solid: true });
    case 'spawn_trapper':
      return one('spawn_trapper', 'Trapper Spawn', '#ef4444');
    case 'spawn_monster':
      return one('spawn_monster', 'Enemy Spawn', '#f43f5e', { monsterSpawn: defaultMonsterSpawn() });
    case 'health_floor':
      return one('health_floor', 'Health Floor', '#34d399', {
        ...pad,
        model: 'floor-square',
        healthFloor: defaultHealthFloor(),
      });
    case 'revive_pad':
      return one('revive_pad', 'Revive Pad', '#60a5fa', { ...pad, revive: defaultRevive() });
    case 'team_a':
      return fillSpawns(doc, ctx, ['spawn_team_a'], 'spawn_team_a', 'Player A Spawn', '#38bdf8', [x, y, z - 6]);
    case 'team_b':
      return fillSpawns(doc, ctx, ['spawn_team_b'], 'spawn_team_b', 'Player B Spawn', '#ef4444', [x, y, z + 6]);
    case 'team_c':
      return fillSpawns(doc, ctx, ['spawn_team_c'], 'spawn_team_c', 'Player C Spawn', '#22c55e', [x + 6, y, z]);
  }
}
