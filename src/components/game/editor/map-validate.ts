import { resolveModeBase } from '@/lib/game-modes';
import { MAP_PUBLISH_MAX_BYTES } from '@/lib/map-publish-limits';
import type { MapDocument } from './map-document';
import { unwiredTargets, type PublishFix } from './publish-fixes';
import { analyseReachability } from './map-reachability';
import { mapDocToSimFinishes, mapDocToSimPlatforms, mapDocToSimTeleports } from './prefab-storage';
import {
  entityExportsAsPlatform,
  ensureCompetitiveSettings,
  ensureHordeSettings,
  getEntityWarnings,
  getMapGameMode,
} from './map-document';

export interface MapValidationIssue {
  level: 'error' | 'warn';
  message: string;
  /** Set when the editor can add what's missing in one click. */
  fix?: PublishFix;
}

/**
 * Mirrors the server's actual publish cap (`game-map-core.ts`, via the
 * shared `MAP_PUBLISH_MAX_BYTES` constant) against the FULL serialized
 * document — not just embedded data: URL bytes, which is all the
 * Deathrun-specific check below covers. A map with modest embedded assets
 * but a huge entity count could pass that check and still get rejected on
 * publish with a much less actionable server error. Runs for every mode —
 * Horde/Competitive had no size check of any kind before this.
 */
function checkTotalPublishSize(doc: MapDocument): MapValidationIssue[] {
  const bytes = JSON.stringify(doc).length;
  const mb = bytes / (1024 * 1024);
  const capMb = MAP_PUBLISH_MAX_BYTES / (1024 * 1024);
  if (bytes > MAP_PUBLISH_MAX_BYTES) {
    return [
      {
        level: 'error',
        message: `Map is ~${mb.toFixed(1)} MB total — over the ${capMb.toFixed(1)} MB publish limit. Upload custom GLBs/textures to the live site instead of embedding them, or simplify the map.`,
      },
    ];
  }
  if (bytes > MAP_PUBLISH_MAX_BYTES * 0.85) {
    return [
      {
        level: 'warn',
        message: `Map is ~${mb.toFixed(1)} MB total — close to the ${capMb.toFixed(1)} MB publish limit.`,
      },
    ];
  }
  return [];
}

export function validateMapForPublish(doc: MapDocument): MapValidationIssue[] {
  const base = resolveModeBase(getMapGameMode(doc));
  const modeIssues =
    base === 'horde'
      ? validateHordeMap(doc)
      : getMapGameMode(doc) === 'battleroyale'
        ? validateBattleRoyaleMap(doc)
      : base === 'competitive'
        ? validateCompetitiveMap(doc)
        : validateDeathrunMap(doc);
  return [...modeIssues, ...checkSpawns(doc), ...checkTriggerZones(doc), ...checkTotalPublishSize(doc)];
}

const SPAWN_KINDS = new Set<string>(['start', 'spawn_runner', 'spawn_trapper', 'spawn_team_a', 'spawn_team_b', 'spawn_team_c', 'spawn_monster']);

/** Spawns with nothing to stand on, or two on the same spot. */
function checkSpawns(doc: MapDocument): MapValidationIssue[] {
  const spawns = (doc.entities ?? []).filter((e) => SPAWN_KINDS.has(e.kind));
  const out: MapValidationIssue[] = [];
  const stacked = spawns.filter((a, i) =>
    spawns.some((b, j) => j < i && a.kind !== 'spawn_monster' && b.kind !== 'spawn_monster' && Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) < 0.8)
  );
  if (stacked.length) {
    out.push({ level: 'warn', message: `${stacked.length} spawn(s) sit on top of another (e.g. “${stacked[0]!.name}”). Players would start inside each other.` });
  }
  let pads: ReturnType<typeof mapDocToSimPlatforms>;
  try {
    pads = mapDocToSimPlatforms(doc);
  } catch {
    return out;
  }
  if (!pads.length) return out;
  // Sim space is Z-up: editor (x, y, z) is sim (y, z, x).
  const floating = spawns.filter((e) => {
    const [ex, ey, ez] = e.position;
    return !pads.some((p) => {
      const yaw = (p as { rotYaw?: number }).rotYaw ?? 0;
      const dx = ez - p.x;
      const dy = ex - p.y;
      const lx = dx * Math.cos(-yaw) - dy * Math.sin(-yaw);
      const ly = dx * Math.sin(-yaw) + dy * Math.cos(-yaw);
      return Math.abs(lx) <= p.width / 2 + 0.3 && Math.abs(ly) <= p.depth / 2 + 0.3 && p.z <= ey + 1;
    });
  });
  if (floating.length) {
    out.push({ level: 'warn', message: `${floating.length} spawn(s) have no floor under them (e.g. “${floating[0]!.name}”). Players would fall out of the map.` });
  }
  return out;
}

function checkTriggerZones(doc: MapDocument): MapValidationIssue[] {
  const out: MapValidationIssue[] = [];
  const zones = (doc.entities ?? []).filter((e) => e.kind === 'trigger_zone');
  for (const e of zones) {
    const z = e.triggerZone;
    if (!z) continue;
    if (z.effect === 'message' && !z.text?.trim()) {
      out.push({ level: 'warn', message: `Trigger zone "${e.name}" shows a message but the text is empty.` });
    } else if (z.effect !== 'message' && !(z.amount > 0)) {
      out.push({ level: 'warn', message: `Trigger zone "${e.name}" has an amount of 0, so it does nothing.` });
    }
    if ((z.team === 'team_a' || z.team === 'team_b') && resolveModeBase(getMapGameMode(doc)) !== 'competitive') {
      out.push({ level: 'warn', message: `Trigger zone "${e.name}" is limited to a team, but only Competitive and Battle Royale have teams.` });
    }
  }
  if (zones.length > 64) out.push({ level: 'warn', message: 'Only the first 64 trigger zones are used.' });
  return out;
}

function validateDeathrunMap(doc: MapDocument): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];
  const ents = doc.entities ?? [];

  const starts = ents.filter((e) => e.kind === 'start' || e.kind === 'spawn_runner');
  const finishes = ents.filter((e) => e.kind === 'finish');
  const trappers = ents.filter((e) => e.kind === 'spawn_trapper');
  const solids = ents.filter(entityExportsAsPlatform);

  if (starts.length === 0) {
    issues.push({
      level: 'error',
      message: 'Add a Start entity (player spawn point).',
      fix: 'start',
    });
  }
  if (finishes.length === 0) {
    issues.push({
      level: 'error',
      message: 'Add a Finish entity — runners win by touching it.',
      fix: 'finish',
    });
  }
  if (solids.length < 3) {
    issues.push({
      level: 'error',
      message: `Need at least 3 solid / floor pieces for collision (found ${solids.length}).`,
    });
  }
  if (trappers.length === 0) {
    issues.push({ level: 'warn', message: 'No Trapper Spawn — optional but recommended.', fix: 'spawn_trapper' });
  }

  const buttons = ents.filter((e) => e.kind === 'button');
  for (const b of buttons) {
    const targets = b.animation?.activatesEntityIds ?? [];
    if (targets.length === 0 && !b.animation?.signalChannel) {
      issues.push({
        level: 'warn',
        message: `Button “${b.name}” has no trap/door linked.`,
      });
    }
  }

  const loose = unwiredTargets(ents);
  if (loose.length) {
    const names = loose.slice(0, 3).map((t) => `“${t.name}”`).join(', ');
    issues.push({
      level: 'warn',
      message: `${loose.length} trap(s) or door(s) have no button, so the trapper cannot use them (${names}${loose.length > 3 ? '…' : ''}).`,
      fix: 'wire_traps',
    });
  }

  pushOrphanWarnings(ents, issues);
  pushReachabilityWarnings(doc, starts, issues);
  pushCreatorEngineChecks(doc, issues);
  return issues;
}

/** Warn (never block) when Finish looks out of reach for normal jumping. */
function pushReachabilityWarnings(doc: MapDocument, starts: MapDocument['entities'], issues: MapValidationIssue[]): void {
  const start = starts[0];
  if (!start) return;
  try {
    const [tx, ty, tz] = start.position;
    const result = analyseReachability({
      pads: mapDocToSimPlatforms(doc),
      start: { x: tz, y: tx, z: ty },
      finishes: mapDocToSimFinishes(doc),
      teleports: mapDocToSimTeleports(doc),
    });
    if (!result.analysed) return;
    if (!result.finishReachable) {
      issues.push({
        level: 'warn',
        message: 'Finish looks unreachable from Start with normal running and jumping (gap too wide or wall too tall). Wall-run, grapple and fly are not counted, so test it in Play Test.',
      });
    } else if (result.unreachablePads > 0 && result.unreachablePads >= Math.max(3, result.totalPads * 0.3)) {
      issues.push({
        level: 'warn',
        message: `${result.unreachablePads} of ${result.totalPads} platforms cannot be reached from Start by jumping. They may be decoration, or a gap is too wide.`,
      });
    }
  } catch {
    // A weird document must never break publishing; the check is advisory.
  }
}

function validateHordeMap(doc: MapDocument): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];
  const ents = doc.entities ?? [];
  const starts = ents.filter((e) => e.kind === 'start' || e.kind === 'spawn_runner');
  const monsters = ents.filter((e) => e.kind === 'spawn_monster');
  const solids = ents.filter(entityExportsAsPlatform);
  const health = ents.filter((e) => e.kind === 'health_floor');
  const revives = ents.filter((e) => e.kind === 'revive_pad');

  if (starts.length === 0) {
    issues.push({
      level: 'error',
      message: 'Add at least one player Start spawn (Horde supports up to 4).',
      fix: 'horde_starts',
    });
  } else if (starts.length < 4) {
    issues.push({
      level: 'warn',
      message: `Only ${starts.length} player spawn(s) — Horde is designed for 4 players.`,
      fix: 'horde_starts',
    });
  }
  if (monsters.length === 0) {
    issues.push({
      level: 'error',
      message: 'Add at least one Monster Spawn for waves.',
      fix: 'spawn_monster',
    });
  }
  if (solids.length < 1) {
    issues.push({
      level: 'error',
      message: 'Need a solid arena floor for players to stand on.',
    });
  }
  if (health.length === 0) {
    issues.push({ level: 'warn', message: 'No Health Floor — recommended for longer waves.', fix: 'health_floor' });
  }
  if (revives.length === 0) {
    issues.push({ level: 'warn', message: 'No Revive Pad — teammates cannot revive without one.', fix: 'revive_pad' });
  }

  if (monsters.length > 0) {
    const totalWaves = ensureHordeSettings(doc).totalWaves;
    // waveMax: 0 means "infinite" (no upper bound) — see defaultMonsterSpawn().
    // A spawn where waveMax is set but below waveMin is permanently inactive;
    // that gap is otherwise invisible to the author since nothing errors at
    // runtime, HordeRoom just silently falls back to spawning from every
    // point once wave-filtering produces zero eligible spawns.
    const deadSpawns = monsters.filter((e) => {
      const ms = e.monsterSpawn;
      if (!ms) return false;
      return ms.waveMax !== 0 && ms.waveMax < ms.waveMin;
    });
    if (deadSpawns.length > 0) {
      issues.push({
        level: 'warn',
        message: `${deadSpawns.length} monster spawn(s) have Last Wave < First Wave — they'll never activate.`,
      });
    }

    const coveredWaves = new Set<number>();
    for (const e of monsters) {
      const ms = e.monsterSpawn;
      if (!ms) continue;
      const max = ms.waveMax === 0 ? totalWaves : Math.min(ms.waveMax, totalWaves);
      for (let w = Math.max(1, ms.waveMin); w <= max; w++) coveredWaves.add(w);
    }
    const uncovered: number[] = [];
    for (let w = 1; w <= totalWaves; w++) {
      if (!coveredWaves.has(w)) uncovered.push(w);
    }
    if (uncovered.length > 0) {
      issues.push({
        level: 'warn',
        message: `Wave(s) ${uncovered.join(', ')} have no eligible monster spawn — HordeRoom will fall back to spawning from every point on those waves instead of respecting your wave gating.`,
      });
    }
  }

  pushOrphanWarnings(ents, issues);
  pushCreatorEngineChecks(doc, issues);
  return issues;
}

function validateBattleRoyaleMap(doc: MapDocument): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];
  const ents = doc.entities ?? [];
  const teams: Array<['team_a' | 'team_b' | 'team_c', string, string]> = [
    ['team_a', 'spawn_team_a', 'Team A'],
    ['team_b', 'spawn_team_b', 'Team B'],
    ['team_c', 'spawn_team_c', 'Team C'],
  ];
  for (const [fix, kind, label] of teams) {
    const n = ents.filter((e) => e.kind === kind).length;
    if (n === 0) {
      issues.push({ level: 'error', message: `Add ${label} spawns (2 per team).`, fix } as MapValidationIssue);
    } else if (n < 2) {
      issues.push({ level: 'warn', message: `${label} has ${n} spawn — Battle Royale is 2v2v2.`, fix } as MapValidationIssue);
    }
  }
  if (ents.filter(entityExportsAsPlatform).length < 1) {
    issues.push({ level: 'error', message: 'Need a solid arena floor for the Battle Royale.' });
  }
  return issues;
}

function validateCompetitiveMap(doc: MapDocument): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];
  const rules = ensureCompetitiveSettings(doc);
  const flags = (doc.entities ?? []).filter((e) => e.kind === 'ctf_flag');
  const flagsA = flags.filter((e) => e.ctfFlag?.team !== 'team_b').length;
  const flagsB = flags.length - flagsA;
  if (flags.length > 0 && (flagsA !== 1 || flagsB !== 1)) {
    issues.push({ level: 'warn', message: `Capture the Flag needs exactly one flag per team (found ${flagsA} for Team A, ${flagsB} for Team B); otherwise it is ignored.` });
  }
  if (flags.length > 0 && !((rules.flagCaptureLimit ?? 0) > 0)) {
    issues.push({ level: 'warn', message: 'CTF flags are placed but the Flag capture limit is off, so captures win nothing. Set it in Settings.' });
  }
  if ((rules.flagCaptureLimit ?? 0) > 0 && flags.length === 0) {
    issues.push({ level: 'warn', message: 'A Flag capture limit is set but the map has no CTF flags.' });
  }
  const zones = (doc.entities ?? []).filter((e) => e.kind === 'control_point').length;
  if (zones > 0 && !(rules.hillScoreLimit && rules.hillScoreLimit > 0)) {
    issues.push({
      level: 'warn',
      message: `${zones} control point(s) placed but the Hill score limit is off, so holding them wins nothing. Set a King of the Hill score limit in Settings.`,
    });
  }
  if ((rules.hillScoreLimit ?? 0) > 0 && zones === 0) {
    issues.push({ level: 'warn', message: 'A Hill score limit is set but the map has no Control point. Place one, or turn the limit off.' });
  }
  if ((rules.killLimit ?? 0) > 0 && !rules.respawnInRound) {
    issues.push({
      level: 'warn',
      message: `Kill limit is ${rules.killLimit} but Respawn mid-round is off, so players stay dead and the match stalls. Turn respawn on (Team Deathmatch).`,
    });
  }
  const ents = doc.entities ?? [];
  const teamA = ents.filter((e) => e.kind === 'spawn_team_a');
  const teamB = ents.filter((e) => e.kind === 'spawn_team_b');
  const solids = ents.filter(entityExportsAsPlatform);

  if (teamA.length === 0) {
    issues.push({ level: 'error', message: 'Add Team A spawns (up to 4).', fix: 'team_a' });
  } else if (teamA.length < 4) {
    issues.push({
      level: 'warn',
      message: `Team A has ${teamA.length} spawn(s) — Competitive is 4v4.`,
      fix: 'team_a',
    });
  }
  if (teamB.length === 0) {
    issues.push({ level: 'error', message: 'Add Team B spawns (up to 4).', fix: 'team_b' });
  } else if (teamB.length < 4) {
    issues.push({
      level: 'warn',
      message: `Team B has ${teamB.length} spawn(s) — Competitive is 4v4.`,
      fix: 'team_b',
    });
  }
  if (solids.length < 1) {
    issues.push({
      level: 'error',
      message: 'Need a solid arena floor for the 4v4 match.',
    });
  }

  // Payload push blocks silently fall back to alive-count team-elimination
  // scoring server-side if unwired — warn the author so a map that was meant
  // to be a payload match doesn't ship without anyone noticing it never
  // actually pushes.
  const pushRails = ents.filter((e) => e.kind === 'push_rail');
  const pushBlocks = ents.filter((e) => e.kind === 'push_block');
  if (pushBlocks.length > 0 && pushRails.length === 0) {
    issues.push({
      level: 'error',
      message: 'Push block(s) present with no push_rail — the payload has nothing to ride on.',
    });
  } else if (pushBlocks.length > 0) {
    const railIds = new Set(pushRails.map((r) => r.id));
    const unlinked = pushBlocks.filter(
      (b) => !b.pushBlock?.railEntityId || !railIds.has(b.pushBlock.railEntityId)
    );
    if (unlinked.length > 0) {
      issues.push({
        level: 'warn',
        message: `${unlinked.length} push block(s) aren't linked to a push_rail — they'll auto-attach to the nearest rail at match start, which may not be the one you intended.`,
      });
    }
  }

  pushOrphanWarnings(ents, issues);
  pushCreatorEngineChecks(doc, issues);
  return issues;
}

function pushOrphanWarnings(
  ents: MapDocument['entities'],
  issues: MapValidationIssue[]
) {
  // Flag anything sitting far from the play area on any axis, not just Y —
  // the message says "far from origin", so a prop 500 units away on X/Z
  // (but at ground level) needs the same warning as one floating high up.
  // Also don't limit this to `kind === 'prop'`: hazards, doors, spinners,
  // and other placeable entities can be misplaced the same way.
  // Arenas and courses run well past 100 m; only flag what is clearly a slip.
  const ORPHAN_DISTANCE = 300;
  const orphans = ents.filter((e) => {
    // The player avatar is a settings holder, parked far under the map on purpose.
    if (e.kind === 'player') return false;
    if (e.kind === 'prop' && e.model?.includes('floor')) return false;
    const [x, y, z] = e.position;
    return (
      Math.abs(x) > ORPHAN_DISTANCE ||
      Math.abs(y) > ORPHAN_DISTANCE ||
      Math.abs(z) > ORPHAN_DISTANCE
    );
  });
  if (orphans.length > 0) {
    issues.push({
      level: 'warn',
      message: `${orphans.length} entity(ies) are very far from origin — check positions.`,
    });
  }
}

const SELF_DRAWN_KINDS = new Set<string>([
  'button', 'hazard', 'finish', 'jump_pad', 'red_zone', 'revive_pad',
  'health_floor', 'door', 'spinner', 'push_rail', 'push_block',
]);

/** Shared creator-engine checks for every mode before publish. */
function pushCreatorEngineChecks(doc: MapDocument, issues: MapValidationIssue[]) {
  const ents = doc.entities ?? [];
  if (!doc.name?.trim()) {
    issues.push({ level: 'error', message: 'Map needs a name before publish.' });
  }
  if (ents.length === 0) {
    issues.push({ level: 'error', message: 'Map is empty — place at least one piece.' });
  }
  if (ents.length > 2500) {
    issues.push({
      level: 'error',
      message: `Too many entities (${ents.length}). Cap is 2500 for stable play — split into levels or simplify.`,
    });
  } else if (ents.length > 1200) {
    issues.push({
      level: 'warn',
      message: `Large map (${ents.length} entities) — may hitch on weaker devices.`,
    });
  }

  let embeddedBytes = 0;
  for (const e of ents) {
    if (e.customModelUrl?.startsWith('data:')) embeddedBytes += e.customModelUrl.length;
    if (e.textureUrl?.startsWith('data:')) embeddedBytes += e.textureUrl.length;
  }
  const mb = embeddedBytes / (1024 * 1024);
  if (mb > 4) {
    issues.push({
      level: 'error',
      message: `Embedded models/textures are ~${mb.toFixed(1)} MB — too large to publish from browser storage. Use smaller GLBs or external URLs.`,
    });
  } else if (mb > 1.5) {
    issues.push({
      level: 'warn',
      message: `Embedded assets ~${mb.toFixed(1)} MB — close to browser save limits.`,
    });
  }

  const layers = doc.layers ?? [];
  if (layers.length > 0 && layers.every((l) => !l.visible)) {
    issues.push({
      level: 'warn',
      message: 'All build levels are hidden — show at least one before playtesting.',
    });
  }

  // "Invisible wall" trap: an entity authored as solid collision (collideMaterial
  // 'solid' or solid === true) with no model/customModelUrl assigned. The
  // runtime falls back to a plain gray placeholder box for these (see
  // shouldUseGameplayFallback in map-scene-visuals.ts), but that's a cosmetic
  // band-aid — warn the author here so it gets caught before publish instead
  // of discovered as an unexpected box in a live match.
  // Pads, finishes, doors and the like draw their own look without a model.
  const invisibleSolids = ents.filter(
    (e) =>
      e.visible !== false &&
      !SELF_DRAWN_KINDS.has(e.kind) &&
      (e.collideMaterial === 'solid' || e.solid === true) &&
      !e.model &&
      !e.customModelUrl
  );
  if (invisibleSolids.length > 0) {
    issues.push({
      level: 'warn',
      message: `${invisibleSolids.length} solid entity(ies) have no model assigned — they'll render as a plain gray placeholder box in-game (e.g. “${invisibleSolids[0].name || invisibleSolids[0].kind}”). Assign a model or texture.`,
    });
  }

  // Dangling cross-entity references: a teleporter target or button/trap
  // wiring that points at an id no longer in the map (e.g. from an older
  // imported save, or a JSON edit). The editor scrubs these on delete, but
  // this catches anything that slipped through another path — a dangling
  // teleport target is silently dropped by mapDocToSimTeleports with no
  // other warning, so it'd otherwise ship as a dead, unusable pad.
  const idSet = new Set(ents.map((e) => e.id));
  const danglingTeleports = ents.filter(
    (e) => e.teleport?.enabled && e.teleport.targetEntityId && !idSet.has(e.teleport.targetEntityId)
  );
  if (danglingTeleports.length > 0) {
    issues.push({
      level: 'warn',
      message: `${danglingTeleports.length} teleporter(s) target a deleted entity and won't work (e.g. “${danglingTeleports[0].name}”). Re-link them.`,
    });
  }
  const danglingWiring = ents.filter(
    (e) =>
      (e.animation?.listenToEntityId && !idSet.has(e.animation.listenToEntityId)) ||
      e.animation?.activatesEntityIds?.some((id) => !idSet.has(id))
  );
  if (danglingWiring.length > 0) {
    issues.push({
      level: 'warn',
      message: `${danglingWiring.length} button/trap wiring reference(s) point at a deleted entity (e.g. “${danglingWiring[0].name}”). Re-link them.`,
    });
  }

  // Same "looks configured, does nothing" checks the Properties panel shows
  // live while editing (getEntityWarnings) — surfaced again here as a
  // safety net for anything placed/imported without ever being reselected.
  const entityWarningCount = ents.reduce(
    (sum, e) => sum + getEntityWarnings(e, ents).length,
    0
  );
  if (entityWarningCount > 0) {
    issues.push({
      level: 'warn',
      message: `${entityWarningCount} entity(ies) have a setup warning (⚠ icon in the Outliner or Properties panel) — disabled damage, an unwired button/trigger, a moving platform with no offset, or a teleporter with no destination.`,
    });
  }
}

export function formatValidationSummary(issues: MapValidationIssue[]): string {
  if (!issues.length) return 'Map looks good to publish.';
  return issues.map((i) => `${i.level === 'error' ? '✗' : '⚠'} ${i.message}`).join('\n');
}
