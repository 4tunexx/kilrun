/** Test-play match bots: what they notice, where they go, when they fire. */
import { astarPadPath, navCellKey, nextNavWaypoint, NAV_CELL, type NavGraph, type NavPoint } from './horde-nav.js';

export type BotSkill = 'easy' | 'normal' | 'hard' | 'elite';

export interface SkillSpec {
  /** Aim error in radians. */
  jitter: number;
  /** Time from first seeing someone to the first shot. */
  reactMs: number;
  /** Multiplies how far a sound carries to this bot. */
  hearing: number;
  /** Half-angle of what is seen without turning. */
  halfFov: number;
  burstMs: number;
  cycleMs: number;
  /** Backs off when badly hurt. */
  cautious: boolean;
  /** Jumps while trading shots. */
  jumpy: boolean;
}

export const BOT_SKILLS: Record<BotSkill, SkillSpec> = {
  easy: { jitter: 0.3, reactMs: 700, hearing: 0.6, halfFov: 1.3, burstMs: 500, cycleMs: 1800, cautious: false, jumpy: false },
  normal: { jitter: 0.16, reactMs: 400, hearing: 1, halfFov: 1.75, burstMs: 700, cycleMs: 1500, cautious: true, jumpy: false },
  hard: { jitter: 0.07, reactMs: 220, hearing: 1.3, halfFov: 2.1, burstMs: 900, cycleMs: 1300, cautious: true, jumpy: true },
  elite: { jitter: 0.02, reactMs: 100, hearing: 1.7, halfFov: 2.7, burstMs: 1000, cycleMs: 1100, cautious: true, jumpy: true },
};

export const SIGHT_RANGE = 45;
/** Close enough to be noticed even from behind. */
const NEAR_SENSE = 4;
/** How long a lost enemy's last position is worth checking. */
const MEMORY_MS = 9000;

/** A sound: how far it carries, and who made it. */
export interface Noise {
  x: number;
  y: number;
  z: number;
  team: string;
  radius: number;
  at: number;
}

export interface Lead {
  x: number;
  y: number;
  at: number;
}

export interface BotMemory {
  path: NavPoint[];
  pathAt: number;
  goalKey: string;
  lastX: number;
  lastY: number;
  checkedAt: number;
  stuck: number;
  facing: number;
  seenId: string;
  seenSince: number;
  /** Last place an enemy was seen, heard or reported by a teammate. */
  lead: Lead | null;
  patrol: NavPoint | null;
  health: number;
}

export const newBotMemory = (): BotMemory => ({
  path: [], pathAt: 0, goalKey: '', lastX: 0, lastY: 0, checkedAt: 0, stuck: 0,
  facing: 0, seenId: '', seenSince: 0, lead: null, patrol: null, health: 0,
});

type Actor = { x: number; y: number; z: number };

export interface BotBody extends Actor {
  team: string;
  health: number;
  maxHealth: number;
  range: number;
  melee: boolean;
}

export type BotEnemy = Actor & { sessionId: string; health: number };

export interface BotPlan {
  moveX: number;
  moveY: number;
  aimAngle: number;
  aimPitch: number;
  sprint: boolean;
  jump: boolean;
  shoot: boolean;
  /** Set when this bot has eyes on an enemy, for its teammates. */
  spotted: Lead | null;
}

export interface BotSenses {
  enemies: BotEnemy[];
  /** Line-of-sight test supplied by the room. */
  canSee: (enemy: BotEnemy) => boolean;
  noises: Noise[];
  /** What a teammate is looking at right now. */
  callout: Lead | null;
  objective: { x: number; y: number } | null;
  nav: NavGraph | null;
}

/** The walkable map with trap cells taken out, so paths go round them. */
export function avoidHazards(nav: NavGraph, hazards: { x: number; y: number; width: number; depth: number }[]): NavGraph {
  if (!hazards.length) return nav;
  const walkable = new Set(nav.walkable);
  for (const h of hazards) {
    const hx = h.width / 2 + 0.4;
    const hy = (h.depth || h.width) / 2 + 0.4;
    for (let ix = Math.ceil((h.x - hx) / NAV_CELL); ix <= Math.floor((h.x + hx) / NAV_CELL); ix++) {
      for (let iy = Math.ceil((h.y - hy) / NAV_CELL); iy <= Math.floor((h.y + hy) / NAV_CELL); iy++) walkable.delete(`${ix}:${iy}`);
    }
  }
  return { ...nav, walkable };
}

const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function randomCell(nav: NavGraph, random: () => number): NavPoint | null {
  const cells = Array.from(nav.walkable);
  if (!cells.length) return null;
  const [ix, iy] = cells[Math.floor(random() * cells.length)]!.split(':').map(Number) as [number, number];
  return { x: ix * NAV_CELL, y: iy * NAV_CELL };
}

export function planBot(
  bot: BotBody,
  senses: BotSenses,
  memory: BotMemory,
  now: number,
  skill: BotSkill,
  random: () => number = Math.random
): BotPlan {
  const spec = BOT_SKILLS[skill];
  const plan: BotPlan = { moveX: 0, moveY: 0, aimAngle: memory.facing, aimPitch: 0, sprint: false, jump: false, shoot: false, spotted: null };
  const hurt = memory.health > 0 && bot.health < memory.health;
  memory.health = bot.health;

  // Eyes: the nearest enemy in view and not behind anything.
  let target: BotEnemy | null = null;
  let dist = Infinity;
  for (const enemy of senses.enemies) {
    const d = Math.hypot(enemy.x - bot.x, enemy.y - bot.y);
    if (d >= dist || d > SIGHT_RANGE) continue;
    const off = Math.abs(turnTo(memory.facing, Math.atan2(enemy.y - bot.y, enemy.x - bot.x)));
    // Being shot makes it look around.
    if (d > NEAR_SENSE && off > spec.halfFov && !hurt) continue;
    if (!senses.canSee(enemy)) continue;
    target = enemy;
    dist = d;
  }

  if (target) {
    if (memory.seenId !== target.sessionId) {
      memory.seenId = target.sessionId;
      memory.seenSince = now;
    }
    memory.lead = { x: target.x, y: target.y, at: now };
    plan.spotted = memory.lead;
  } else {
    memory.seenId = '';
    // Ears: the freshest enemy sound within earshot, else what a teammate sees.
    for (const n of senses.noises) {
      if (n.team === bot.team || (memory.lead && n.at <= memory.lead.at)) continue;
      if (Math.hypot(n.x - bot.x, n.y - bot.y) <= n.radius * spec.hearing) memory.lead = { x: n.x, y: n.y, at: n.at };
    }
    if (senses.callout && (!memory.lead || senses.callout.at > memory.lead.at)) memory.lead = senses.callout;
  }
  if (memory.lead && (now - memory.lead.at > MEMORY_MS || (!target && Math.hypot(memory.lead.x - bot.x, memory.lead.y - bot.y) < 1.5))) {
    memory.lead = null;
  }

  const reach = bot.melee ? 1.5 : Math.min(18, bot.range * 0.85);
  const fighting = !!target && dist <= reach && Math.abs(target.z - bot.z) < 4;
  const retreating = spec.cautious && !!target && !bot.melee && bot.health < bot.maxHealth * 0.35 && dist < 14;

  let goal: { x: number; y: number } | null = null;
  if (!fighting) {
    goal = target ?? memory.lead ?? senses.objective;
    if (!goal) {
      if (!memory.patrol || Math.hypot(memory.patrol.x - bot.x, memory.patrol.y - bot.y) < 1.5 || memory.stuck > 4) {
        memory.patrol = senses.nav ? randomCell(senses.nav, random) : null;
        memory.stuck = 0;
      }
      goal = memory.patrol;
    }
  }

  if (goal) {
    const goalKey = navCellKey(goal.x, goal.y);
    if (goalKey !== memory.goalKey || now - memory.pathAt > 900 || !memory.path.length) {
      memory.goalKey = goalKey;
      memory.pathAt = now;
      memory.path = senses.nav ? astarPadPath(senses.nav.walkable, bot, goal, senses.nav.heightAt, senses.nav.links) : [];
    }
    const next = nextNavWaypoint(memory.path, bot.x, bot.y) ?? goal;
    const dx = next.x - bot.x;
    const dy = next.y - bot.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.3) {
      plan.moveX = dx / len;
      plan.moveY = dy / len;
      plan.aimAngle = Math.atan2(dy, dx);
      // Sprinting is loud: skilled bots creep the last stretch to a sound.
      const near = Math.hypot(goal.x - bot.x, goal.y - bot.y);
      plan.sprint = near > (spec.cautious ? 12 : 6);
    }
    if (now - memory.checkedAt > 500) {
      const moved = Math.hypot(bot.x - memory.lastX, bot.y - memory.lastY);
      memory.stuck = memory.checkedAt && moved < 0.35 ? memory.stuck + 1 : 0;
      memory.checkedAt = now;
      memory.lastX = bot.x;
      memory.lastY = bot.y;
    }
    if (memory.stuck > 0) {
      plan.jump = now % 800 < 250;
      if (memory.stuck > 2) {
        const side = memory.stuck % 4 < 2 ? 1 : -1;
        const { moveX, moveY } = plan;
        plan.moveX = -moveY * side;
        plan.moveY = moveX * side;
      }
    }
  }

  if (target) {
    const toward = Math.atan2(target.y - bot.y, target.x - bot.x);
    plan.aimAngle = toward + (random() - 0.5) * spec.jitter;
    plan.aimPitch = Math.max(-0.7, Math.min(0.7, Math.atan2(target.z - bot.z - 0.3, Math.max(0.5, dist))));
    plan.shoot = fighting && now - memory.seenSince >= spec.reactMs && now % spec.cycleMs < spec.burstMs;
    if (fighting && !bot.melee) {
      const side = Math.sin(now / 450 + bot.x + bot.y) > 0 ? 0.8 : -0.8;
      plan.moveX = -Math.sin(toward) * side - (retreating ? Math.cos(toward) : 0);
      plan.moveY = Math.cos(toward) * side - (retreating ? Math.sin(toward) : 0);
      plan.sprint = false;
      plan.jump = spec.jumpy && now % 1700 < 120;
    }
  } else if (memory.lead && !plan.moveX && !plan.moveY) {
    plan.aimAngle = Math.atan2(memory.lead.y - bot.y, memory.lead.x - bot.x);
  }
  memory.facing = plan.aimAngle;
  return plan;
}
