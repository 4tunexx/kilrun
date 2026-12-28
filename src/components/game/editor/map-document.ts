import type { HudSettings } from '../ui/hud-settings';
import type { CelLook, ObjectInk } from '../renderer/cel-shading';
import type { WeatherSettings } from './weather';
import { DEFAULT_BOSS_EVERY, type MonsterSpawnType } from '@shared/horde-waves';
import {
  packWeaponFor,
  packWeaponId,
  packWeaponUrl,
  RETIRED_WEAPON_ALIASES,
  weaponPackModelUrl,
} from '@shared/weapon-pack';
import type { SkinAttachment } from '@/lib/player-skins';
import type { KilrunMode } from '@/lib/game-modes';
import { getKilrunModeInfo, isCoreKilrunMode, normalizeKilrunMode, resolveModeBase } from '@/lib/game-modes';
import type { MapPluginBundle } from '@/lib/engine/plugin-runtime-store';
import { CATALOG_WEAPONS, resolveCatalogCombat } from '@/lib/weapon-catalog';
import { defaultCombatForKind, type AimOverlayConfig } from '@/lib/weapons';
import { findWeaponPackDef, isWeaponPackModelUrl } from '@shared/weapon-pack';
import { sanitizeWeaponSkinDesign, type WeaponSkinDesign } from '@/lib/weapon-skin-design';
import type {
  TpsCameraSettings,
  TpsCrosshairSettings,
  TpsPlayerViewSettings,
} from '../tps/tps-view-settings';
import type { HammerPrimitive } from './hammer-shapes';
import { isHammerPrimitive } from './hammer-shapes';
import type { CustomMoveDef } from '@shared/custom-moves';
import {
  defaultSolidFx as defaultSolidFxShared,
  ensureSolidFx as ensureSolidFxShared,
  type SolidFxConfig,
} from '@shared/solid-fx';

import { ensureReactive as ensureReactiveShared, type ReactiveConfig } from '@shared/reactive-material';

export type { SolidFxConfig, ReactiveConfig };
export type EntitySolidFx = SolidFxConfig;

export type { CustomMoveDef } from '@shared/custom-moves';
export { defaultCustomMove } from '@shared/custom-moves';

export type { KilrunMode };
export type { HammerPrimitive } from './hammer-shapes';

export type EditorEntityKind =
  | 'prop'
  | 'spawn_runner'
  | 'spawn_trapper'
  | 'start'
  | 'finish'
  | 'checkpoint'
  | 'hazard'
  | 'trap'
  | 'group'
  | 'player'
  | 'button'
  | 'light'
  | 'door'
  | 'jump_pad'
  | 'action'
  /** Spinning damaging prop (saw / blade / crushing bar). */
  | 'spinner'
  // Horde
  | 'spawn_monster'
  | 'red_zone'
  | 'revive_pad'
  | 'health_floor'
  | 'wave_anchor'
  // Competitive
  | 'spawn_team_a'
  | 'spawn_team_b'
  | 'spawn_team_c'
  | 'push_rail'
  | 'push_block'
  /** King of the Hill capture zone (Competitive). */
  | 'control_point'
  /** Capture the Flag flag + home base (Competitive). */
  | 'ctf_flag'
  /** Box that heals / hurts / boosts / messages whoever stands in it (every mode). */
  | 'trigger_zone';

/** Built-in Hammer++ solid (no GLB) — resize with Scale, paint textures. */
export const HAMMER_SOLID_MODEL = 'hammer-solid';

/**
 * Invisible gameplay markers — shown as flags/cones in the editor only.
 * Never rendered in Play Test or live match.
 */
export const INVISIBLE_MARKER_KINDS: EditorEntityKind[] = [
  'start',
  'spawn_runner',
  'spawn_trapper',
  'spawn_monster',
  'spawn_team_a',
  'spawn_team_b',
  'spawn_team_c',
  'wave_anchor',
  'action',
  'checkpoint',
];

export function isInvisibleMarkerKind(kind: EditorEntityKind): boolean {
  return INVISIBLE_MARKER_KINDS.includes(kind);
}

/** Hammer++ solid (no catalog GLB) — material + size authoring only. */
export function isHammerSolidEntity(ent: Pick<EditorEntity, 'model' | 'primitive'>): boolean {
  if (ent.model === HAMMER_SOLID_MODEL) return true;
  return isHammerPrimitive(ent.primitive);
}

/** Entity is locked by its own flag or by its build level. */
export function isEntityEditLocked(
  ent: Pick<EditorEntity, 'locked' | 'layerId'>,
  layers: EditorLayer[]
): boolean {
  if (ent.locked) return true;
  return Boolean(layers.find((l) => l.id === ent.layerId)?.locked);
}

/** Expand a selection to include every member of any selected group. */
export function expandIdsWithGroups(entities: EditorEntity[], ids: string[]): string[] {
  const idSet = new Set(ids);
  const groupIds = new Set<string>();
  for (const e of entities) {
    if (idSet.has(e.id) && e.groupId) groupIds.add(e.groupId);
  }
  if (!groupIds.size) return [...idSet];
  for (const e of entities) {
    if (e.groupId && groupIds.has(e.groupId)) idSet.add(e.id);
  }
  return [...idSet];
}

/**
 * Player avatar is platform-wide look/settings (Player Model studio), not a placeable map prop.
 * Kept in the document for Play Test / match, but never shown as a mesh in the map viewport.
 */
export function isPlatformPlayerKind(kind: EditorEntityKind): boolean {
  return kind === 'player';
}

export function entityModelFieldsChanged(
  previous: Pick<EditorEntity, 'model' | 'customModelUrl'> | undefined,
  patch: Partial<Pick<EditorEntity, 'model' | 'customModelUrl'>>
): boolean {
  return (
    (Object.prototype.hasOwnProperty.call(patch, 'model') && patch.model !== previous?.model) ||
    (Object.prototype.hasOwnProperty.call(patch, 'customModelUrl') &&
      patch.customModelUrl !== previous?.customModelUrl)
  );
}

/** Whether Properties should offer Model / GLB upload for this entity. */
export function entityShowsModelPicker(ent: Pick<EditorEntity, 'kind' | 'model' | 'primitive'>): boolean {
  if (isPlatformPlayerKind(ent.kind)) return false;
  if (isInvisibleMarkerKind(ent.kind)) return false;
  if (isHammerSolidEntity(ent)) return false;
  if (ent.kind === 'light') return false;
  if (ent.kind === 'action' || ent.kind === 'checkpoint' || ent.kind === 'wave_anchor') return false;
  if (ent.kind === 'push_rail') return false;
  return true;
}

/** Whether Properties should offer Material / jump pad / conveyor gameplay block. */
export function entityShowsGameplayMaterial(
  ent: Pick<EditorEntity, 'kind' | 'model' | 'primitive'>
): boolean {
  if (isPlatformPlayerKind(ent.kind)) return false;
  if (isInvisibleMarkerKind(ent.kind)) return false;
  if (ent.kind === 'light') return false;
  if (
    ent.kind === 'spawn_team_a' ||
    ent.kind === 'spawn_team_b' ||
    ent.kind === 'spawn_team_c' ||
    ent.kind === 'spawn_monster'
  ) {
    return false;
  }
  // Button is a pure interact trigger — it isn't stood on or collided with,
  // so Material (Solid/Water/Sand/Ice/Walkthrough) and Jump Pad boost never
  // apply and only added noise to its Properties panel.
  if (ent.kind === 'button') return false;
  return true;
}

/** Monster spawn authoring for Horde maps (Enemy Editor). */
export interface EntityMonsterSpawn {
  /** `mixed` sends grunts, then adds runners and brutes as waves climb. */
  monsterType: MonsterSpawnType;
  /** Body size relative to a player; 0 = automatic (grows with level and wave). */
  size?: number;
  /** Display name in Enemy Editor. */
  displayName?: string;
  /** Optional custom GLB / uploaded model for this enemy. */
  modelUrl?: string;
  /** Catalog prototype model id (optional). */
  modelId?: string;
  /** Combat level — scales HP / damage when > 0. */
  level?: number;
  /** Override HP (0 = use type default × level). */
  hp?: number;
  /** Override touch damage. */
  damage?: number;
  /** Override move speed. */
  speed?: number;
  /** Override hit radius. */
  radius?: number;
  /** First wave this spawn is active (1-based). */
  waveMin: number;
  /** Last wave inclusive; 0 = infinite. */
  waveMax: number;
  /** How many monsters from this point each eligible wave. */
  countPerWave: number;
  /** Seconds between spawns within a wave pulse. */
  spawnIntervalSec: number;
}

/** Red / kill zone — damages players standing inside (Horde). */
export interface EntityRedZone {
  damagePerTick: number;
  intervalMs: number;
  instantKill: boolean;
}

/** Revive pad — downed teammates can be revived here. */
export interface EntityRevive {
  reviveTimeMs: number;
  /** Max simultaneous revives. */
  capacity: number;
}

/** Health floor — standing here regenerates HP. */
export interface EntityHealthFloor {
  healPerTick: number;
  intervalMs: number;
  /** Optional cap — stop healing above this HP percent (0–100). 0 = no cap. */
  maxHealPercent: number;
}

/** Wave anchor — region used for wave scripting / difficulty scaling. */
export interface EntityWaveAnchor {
  waveNumber: number;
  difficultyMultiplier: number;
  label?: string;
}

export function defaultMonsterSpawn(): EntityMonsterSpawn {
  return {
    monsterType: 'mixed',
    size: 0,
    level: 1,
    hp: 0,
    damage: 0,
    speed: 0,
    radius: 0,
    waveMin: 1,
    waveMax: 0,
    countPerWave: 2,
    spawnIntervalSec: 1.5,
  };
}

export function ensureMonsterSpawn(ent: EditorEntity): EntityMonsterSpawn {
  return { ...defaultMonsterSpawn(), ...ent.monsterSpawn };
}

export function defaultRedZone(): EntityRedZone {
  return { damagePerTick: 15, intervalMs: 500, instantKill: false };
}

export function ensureRedZone(ent: EditorEntity): EntityRedZone {
  return { ...defaultRedZone(), ...ent.redZone };
}

export function defaultRevive(): EntityRevive {
  return { reviveTimeMs: 4000, capacity: 1 };
}

export function ensureRevive(ent: EditorEntity): EntityRevive {
  return { ...defaultRevive(), ...ent.revive };
}

export function defaultHealthFloor(): EntityHealthFloor {
  return { healPerTick: 8, intervalMs: 500, maxHealPercent: 100 };
}

export function ensureHealthFloor(ent: EditorEntity): EntityHealthFloor {
  return { ...defaultHealthFloor(), ...ent.healthFloor };
}

export function defaultWaveAnchor(): EntityWaveAnchor {
  return { waveNumber: 1, difficultyMultiplier: 1 };
}

export function ensureWaveAnchor(ent: EditorEntity): EntityWaveAnchor {
  return { ...defaultWaveAnchor(), ...ent.waveAnchor };
}

export type SkyPreset = 'cavern' | 'dusk' | 'bright' | 'void' | 'custom';
export type FloorPreset = 'grid' | 'void' | 'solid' | 'water';

/** How a prop/door/button animation starts. */
export type AnimTrigger =
  | 'none'
  | 'always'
  | 'proximity'
  | 'interact'
  | 'collide'
  | 'signal';

/**
 * Player locomotion / life slots → clip names from the model's animation list.
 * Leave a slot empty to fall back / stay on idle.
 */
export type PlayerAnimSlot =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'crouch'
  | 'slide'
  | 'flip'
  | 'strafe_left'
  | 'strafe_right'
  | 'crouch_left'
  | 'crouch_right'
  | 'wall_run_left'
  | 'wall_run_right'
  | 'wall_climb'
  | 'wall_kick'
  | 'wall_jump'
  | 'powerup'
  | 'back'
  | 'die'
  | 'attack'
  | 'punch'
  | 'punch_left'
  | 'punch_right'
  | 'punch_heavy'
  | 'reload'
  | 'aim'
  | 'equip'
  | 'crouch_walk'
  | 'crouch_enter'
  | 'crouch_exit'
  | 'to_stop'
  | 'jump_attack'
  | 'fly'
  | 'fly_land'
  | 'grapple'
  | 'grapple_land'
  | 'inspect'
  | 'crouch_sprint'
  | 'heavy_land'
  | 'pistol_idle'
  | 'pistol_walk'
  | 'pistol_run'
  | 'rifle_idle'
  | 'rifle_walk'
  | 'rifle_run'
  | 'melee_idle'
  | 'melee_attack'
  | 'rifle_reload'
  | 'pistol_aim'
  | 'rifle_aim'
  | 'hit';

export const PLAYER_ANIM_SLOTS: { id: PlayerAnimSlot; label: string; hint?: string }[] = [
  { id: 'idle', label: 'Idle', hint: 'Standing still' },
  { id: 'walk', label: 'Walk', hint: 'Moving without the Run key' },
  { id: 'jog', label: 'Run', hint: 'Run key held' },
  { id: 'run', label: 'Sprint', hint: 'Run key tapped, then held' },
  { id: 'jump', label: 'Jump', hint: 'Leaving the ground' },
  { id: 'fall', label: 'Fall / Air', hint: 'In air, not jumping up' },
  { id: 'land', label: 'Land', hint: 'Touching down after a fall' },
  { id: 'crouch', label: 'Crouch Idle', hint: 'C held, standing still' },
  { id: 'crouch_walk', label: 'Crouch Walk', hint: 'Moving while crouched' },
  { id: 'crouch_enter', label: 'Crouch Down', hint: 'Plays once when crouching from standing' },
  { id: 'crouch_exit', label: 'Stand Up', hint: 'Plays once when releasing crouch' },
  { id: 'inspect', label: 'Inspect Weapon', hint: 'Plays when you press F standing still: look the weapon over' },
  { id: 'fly', label: 'Fly', hint: 'Plays when the Fly power starts and holds while you are flying' },
  { id: 'fly_land', label: 'Fly Landing', hint: 'Hard touchdown after flying' },
  { id: 'grapple', label: 'Grapple Swing', hint: 'Plays when the Grapple Hook pulls you and holds until you touch down' },
  { id: 'grapple_land', label: 'Grapple Landing', hint: 'Touchdown after a grapple swing' },
  { id: 'jump_attack', label: 'Jump Attack', hint: 'Plays through the Slam power: the leap and the strike on the way down' },
  { id: 'to_stop', label: 'To Stop', hint: 'Plays once when walking, running or sprinting comes to a stop' },
  { id: 'crouch_sprint', label: 'Crouch → Sprint', hint: 'Plays once when sprinting out of a crouch' },
  { id: 'heavy_land', label: 'Heavy Landing', hint: 'Touching down after a long fall' },
  { id: 'slide', label: 'Slide', hint: 'Slide key / crouch while sprinting' },
  { id: 'flip', label: 'Back Flip', hint: 'V key — grounded acrobatic hop, costs energy' },
  { id: 'strafe_left', label: 'Strafe Left (A)' },
  { id: 'strafe_right', label: 'Strafe Right (D)' },
  { id: 'crouch_left', label: 'Crouch Strafe Left', hint: 'Aiming, crouched, moving left' },
  { id: 'crouch_right', label: 'Crouch Strafe Right', hint: 'Aiming, crouched, moving right' },
  { id: 'wall_run_left', label: 'Wall Run (wall on left)', hint: 'Hold jump against a wall' },
  { id: 'wall_run_right', label: 'Wall Run (wall on right)', hint: 'Hold jump against a wall' },
  { id: 'wall_climb', label: 'Wall Climb', hint: 'Sprint into a wall you can get up' },
  { id: 'wall_kick', label: 'Wall Flip Kick', hint: 'Facing a wall too tall to climb, press jump' },
  { id: 'wall_jump', label: 'Jump From Wall', hint: 'Kicking off a wall run or off the climb' },
  { id: 'powerup', label: 'Power-up Cast', hint: 'Plays when a shop power-up is activated' },
  { id: 'back', label: 'Walk Back (S)' },
  { id: 'attack', label: 'Attack / Swing', hint: 'Weapon swing or shoot pose' },
  { id: 'punch', label: 'Punch / Unarmed', hint: 'Fallback when no weapon' },
  { id: 'punch_left', label: 'Punch Left', hint: 'Bare hands, alternates with Punch Right' },
  { id: 'punch_right', label: 'Punch Right', hint: 'Bare hands, alternates with Punch Left' },
  { id: 'punch_heavy', label: 'Heavy Punch', hint: 'Bare hands: hold right click, let go' },
  {
    id: 'reload',
    label: 'Reload',
    hint: 'Upper-body only — plays over locomotion while reloading',
  },
  { id: 'rifle_reload', label: 'Rifle · Reload', hint: 'Long guns; falls back to Reload when empty' },
  { id: 'hit', label: 'Hit Reaction', hint: 'Torso flinch layered on whatever is playing' },
  {
    id: 'aim',
    label: 'Aim / ADS',
    hint: 'Upper-body only — held while aiming, blends with legs',
  },
  {
    id: 'equip',
    label: 'Equip / Draw',
    hint: 'Upper-body only — plays once when switching weapons',
  },
  { id: 'pistol_idle', label: 'Pistol · Idle', hint: 'Pistols and SMGs, standing' },
  { id: 'pistol_walk', label: 'Pistol · Move', hint: 'Pistols and SMGs, normal movement' },
  { id: 'pistol_run', label: 'Pistol · Sprint', hint: 'Legs while sprinting; arms stay on Pistol Move' },
  { id: 'pistol_aim', label: 'Pistol · Aim', hint: 'Pistols and SMGs, arms raised while zoomed in' },
  { id: 'rifle_aim', label: 'Rifle · Aim', hint: 'Long guns, brought up to the face while zoomed in' },
  { id: 'rifle_idle', label: 'Rifle · Idle', hint: 'Rifles, shotguns and snipers, standing' },
  { id: 'rifle_walk', label: 'Rifle · Walk', hint: 'Slow movement; its arms are used at every speed' },
  { id: 'rifle_run', label: 'Rifle · Sprint', hint: 'Legs while sprinting; arms stay on Rifle Walk' },
  { id: 'melee_idle', label: 'Melee · Idle', hint: 'Knife / blade held, standing' },
  { id: 'melee_attack', label: 'Melee · Attack', hint: 'Stab / swing with a melee weapon' },
  { id: 'die', label: 'Die / Eliminated', hint: 'Plays once on death' },
];

/**
 * Slots filled purely by name. Unlike locomotion these never fall back to a
 * generic clip — without a matching take the behaviour is simply skipped.
 */
export const OPTIONAL_ANIM_SLOTS: PlayerAnimSlot[] = [
  'crouch_left',
  'crouch_right',
  'wall_run_left',
  'wall_run_right',
  'wall_climb',
  'wall_kick',
  'wall_jump',
  'powerup',
  'punch_left',
  'punch_right',
  'punch_heavy',
  'jog',
  'reload',
  'crouch_walk',
  'crouch_enter',
  'crouch_exit',
  'to_stop',
  'jump_attack',
  'fly',
  'fly_land',
  'grapple',
  'grapple_land',
  'inspect',
  'crouch_sprint',
  'heavy_land',
  'pistol_idle',
  'pistol_walk',
  'pistol_run',
  'rifle_idle',
  'rifle_walk',
  'rifle_run',
  'melee_idle',
  'melee_attack',
  'rifle_reload',
  'pistol_aim',
  'rifle_aim',
  'hit',
];

export type PlayerAnimBindings = Partial<Record<PlayerAnimSlot, string>>;

/** Per-mesh / per-bone visual tweaks from Player Model studio. */
export interface PlayerMeshEdits {
  /** Mesh object name → hex color */
  meshColors?: Record<string, string>;
  /** Mesh object name → local scale xyz */
  meshScales?: Record<string, [number, number, number]>;
  /** Bone name → local scale xyz (round / squeeze body parts) */
  boneScales?: Record<string, [number, number, number]>;
}

export interface PlayerExtraBone {
  name: string;
  parentName: string;
  position: [number, number, number];
}

export interface PlayerAuthoredTrack {
  boneName: string;
  property: 'quaternion' | 'position' | 'scale';
  times: number[];
  values: number[];
}

/** Bone-recorded animation clip (Player Model studio timeline). */
export interface PlayerAuthoredClip {
  name: string;
  duration: number;
  tracks: PlayerAuthoredTrack[];
}

const DEATH_CLIP_MARKERS = ['death', 'dead'];

/** Per-slot fuzzy match keys + names to skip so "Jump run end" cannot steal Run. */
export const PLAYER_ANIM_MATCH: Record<
  PlayerAnimSlot,
  { keys: string[]; exclude?: string[] }
> = {
  idle: {
    keys: ['idle', 'stand', 'breath'],
    exclude: ['jump', 'dance', 'win', 'attack', 'damage', 'fight', 'crouch', 'pistol', 'rifle', 'knife'],
  },
  walk: {
    keys: ['walk', 'walking', 'jog'],
    exclude: ['jump', 'attack', 'dance', 'crouch', 'pistol', 'rifle'],
  },
  jog: {
    keys: ['jog', 'jogging'],
    exclude: ['jump', 'attack', 'dance', 'crouch', 'pistol', 'rifle'],
  },
  run: {
    keys: ['sprint', 'run', 'running'],
    exclude: ['jump', 'boost', 'slide', 'start', 'end', 'middle', 'crouch', 'pistol', 'rifle', 'tumble', 'wall'],
  },
  jump: { keys: ['jump', 'hop', 'leap'], exclude: ['end', 'middle', 'down', 'attack', 'wall'] },
  fall: { keys: ['fall', 'falling', 'air'], exclude: ['idle', 'attack'] },
  land: { keys: ['land', 'landing'], exclude: ['hard', 'fly', 'grapple'] },
  crouch: {
    keys: ['crouch', 'sneak', 'duck'],
    exclude: ['walk', 'enter', 'exit', 'sprint', 'to ', 'strafe'],
  },
  slide: { keys: ['slide', 'sliding', 'slid'], exclude: ['strafe'] },
  flip: { keys: ['back flip', 'backflip', 'back_flip', 'flip'], exclude: ['front'] },
  strafe_left: {
    keys: ['strafe left', 'strafe_l', 'left'],
    exclude: ['attack', 'hand', 'punch', 'damage'],
  },
  strafe_right: {
    keys: ['strafe right', 'strafe_r', 'right'],
    exclude: ['attack', 'hand', 'punch', 'damage', 'heavy'],
  },
  back: { keys: ['back', 'backward', 'reverse'], exclude: ['flip'] },
  crouch_left: { keys: ['crouch strafe left'] },
  crouch_right: { keys: ['crouch strafe right'] },
  wall_run_left: { keys: ['wall run left'] },
  wall_run_right: { keys: ['wall run right'] },
  wall_climb: { keys: ['wall climb'] },
  wall_kick: { keys: ['wall kick', 'flip kick'] },
  wall_jump: { keys: ['wall jump', 'jump from wall'] },
  powerup: { keys: ['power up', 'powerup', 'power-up'] },
  attack: { keys: ['attack', 'slash', 'swing', 'shoot', 'fire'], exclude: ['jump'] },
  punch: { keys: ['punch', 'jab', 'melee', 'hit'], exclude: ['idle', 'reaction'] },
  punch_left: { keys: ['attack_hand_1', 'punch left', 'left jab'] },
  punch_right: { keys: ['attack_hand_2', 'punch right', 'right jab'] },
  punch_heavy: { keys: ['attack_heavy_hand', 'heavy punch', 'heavy hand'] },
  die: { keys: ['die', 'death', 'dead', 'elim'] },
  reload: { keys: ['reload'], exclude: ['rifle'] },
  aim: { keys: ['aim', 'ads'], exclude: ['pistol', 'rifle'] },
  equip: { keys: ['equip', 'draw'] },
  crouch_walk: { keys: ['crouch walk', 'crouched walking', 'crouchwalk'] },
  crouch_enter: { keys: ['crouch enter', 'standing to crouched'] },
  crouch_exit: { keys: ['crouch exit', 'crouched to standing'] },
  to_stop: { keys: ['to stop', 'running stop', 'braking'] },
  fly: { keys: ['fly', 'flying'] },
  fly_land: { keys: ['fly land', 'hard landing'] },
  grapple: { keys: ['grapple', 'rope swing'] },
  grapple_land: { keys: ['grapple land', 'swing to land'] },
  jump_attack: { keys: ['jump attack', 'slam', 'leap attack'] },
  inspect: { keys: ['inspect', 'inspecting'] },
  crouch_sprint: { keys: ['crouch to sprint', 'crouched to sprinting'] },
  heavy_land: { keys: ['heavy impact'] },
  pistol_idle: { keys: ['pistol idle'] },
  pistol_walk: { keys: ['pistol run', 'pistol walk'] },
  pistol_run: { keys: ['pistol sprint', 'sprint'], exclude: ['crouch', 'rifle'] },
  rifle_idle: { keys: ['rifle idle'] },
  rifle_walk: { keys: ['rifle walk', 'walk with rifle'] },
  rifle_run: { keys: ['rifle sprint', 'sprint'], exclude: ['crouch', 'pistol'] },
  melee_idle: { keys: ['knife idle', 'melee idle', 'sword idle'] },
  melee_attack: { keys: ['knife stab', 'stabbing', 'stab'] },
  rifle_reload: { keys: ['rifle reload', 'long gun reload'] },
  pistol_aim: { keys: ['pistol aim', 'pistol aiming'] },
  rifle_aim: { keys: ['rifle aim', 'rifle aiming'] },
  hit: { keys: ['hit reaction', 'damage_body', 'damage'] },
};

/**
 * Score-based clip picker. Prefers exact / whole-word hits and skips excluded
 * substrings so pack names like "Jump run end" do not bind as the Run slot.
 */
export function pickBestClipName(
  clips: string[],
  keys: string[],
  opts?: { exclude?: string[]; allowDeath?: boolean }
): string | undefined {
  if (!clips.length || !keys.length) return undefined;
  const exclude = (opts?.exclude ?? []).map((e) => e.toLowerCase());
  const keysLower = keys.map((k) => k.toLowerCase()).filter(Boolean);
  const allowDeath =
    opts?.allowDeath ?? keysLower.some((k) => DEATH_CLIP_MARKERS.includes(k) || k === 'die');

  let bestName: string | undefined;
  let bestScore = -1;

  for (const raw of clips) {
    const l = raw.toLowerCase();
    if (!allowDeath && DEATH_CLIP_MARKERS.some((m) => l.includes(m))) continue;
    if (exclude.some((e) => l.includes(e))) continue;

    for (let i = 0; i < keysLower.length; i++) {
      const key = keysLower[i]!;
      let score = -1;
      if (l === key) {
        score = 10000 - i;
      } else {
        const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const word = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`);
        if (word.test(l)) score = 8000 - i * 10 - l.length;
        else if (l.includes(key)) score = 1000 - i * 10 - l.length;
      }
      if (score > bestScore) {
        bestScore = score;
        bestName = raw;
      }
    }
  }
  return bestName;
}

/** Fuzzy-match clip names into locomotion / life slots. */
export function suggestPlayerBindings(clips: string[]): PlayerAnimBindings {
  if (!clips.length) return {};
  const pick = (slot: PlayerAnimSlot) => {
    const spec = PLAYER_ANIM_MATCH[slot];
    return pickBestClipName(clips, spec.keys, {
      exclude: spec.exclude,
      allowDeath: slot === 'die',
    });
  };
  const idle = pick('idle') ?? clips[0];
  const walk = pick('walk') ?? pick('run') ?? clips[1] ?? clips[0];
  const jump = pick('jump') ?? idle;
  return {
    idle,
    walk,
    run: pick('run') ?? walk,
    jump,
    fall: pick('fall') ?? jump,
    land: pick('land'),
    crouch: pick('crouch'),
    // Never fall back to idle/crouch — sharing that clip with the mixer
    // (and LoopOnce land/flip) is what made sprint hitch after slide/flip.
    slide: pick('slide'),
    flip: pick('flip'),
    strafe_left: pick('strafe_left'),
    strafe_right: pick('strafe_right'),
    back: pick('back'),
    attack: pick('attack') ?? pick('punch') ?? idle,
    punch: pick('punch') ?? pick('attack') ?? idle,
    die: pick('die') ?? idle,
    ...(Object.fromEntries(
      OPTIONAL_ANIM_SLOTS.map((slot) => [slot, pick(slot)] as const).filter(([, clip]) => clip)
    ) as PlayerAnimBindings),
  };
}

/**
 * Bindings saved before the weapon / movement set existed carry the old
 * auto-picks. Move those onto the new takes and fill the new slots; anything
 * the author chose by hand is left alone.
 */
function upgradeLegacyBindings(
  bindings: PlayerAnimBindings,
  suggested: PlayerAnimBindings
): PlayerAnimBindings {
  if (!suggested.pistol_idle || bindings.pistol_idle) return { ...bindings };
  const next: PlayerAnimBindings = { ...bindings };
  if (next.run === 'Run') next.run = suggested.run;
  const refill: PlayerAnimSlot[] = [
    ...OPTIONAL_ANIM_SLOTS,
    'crouch',
    'fall',
    'flip',
    'strafe_left',
    'strafe_right',
  ];
  for (const slot of refill) {
    const current = next[slot];
    // Stale auto-binds parked Idle (or the jump take) in slots with no clip.
    const placeholder = !current || current === next.idle || current === next.jump;
    if (placeholder && suggested[slot]) next[slot] = suggested[slot];
  }
  return next;
}

/** Fix stale auto-binds (Jump run end as Run, Idle stuffed into Slide, etc.). */
export function sanitizePlayerBindings(
  bindings: PlayerAnimBindings,
  clipNames: string[]
): PlayerAnimBindings {
  const suggested = suggestPlayerBindings(clipNames);
  const next = upgradeLegacyBindings(bindings, suggested);
  // Maps saved before a movement / weapon take existed have nothing in its
  // slot (hand combo, wall run, fly, grapple, ...): bind it when the model has
  // a matching clip. Hit reactions stay opt-in.
  for (const slot of OPTIONAL_ANIM_SLOTS) {
    if (slot === 'hit') continue;
    if (!next[slot] && suggested[slot]) next[slot] = suggested[slot];
  }
  // Maps saved before walking and running were separate used the jog take
  // as their walk.
  if (!bindings.jog && suggested.jog && next.walk === 'Jog') {
    next.walk = suggested.walk;
    next.jog = suggested.jog;
  }
  (['idle', 'walk', 'run', 'jump'] as const).forEach((slot) => {
    const name = next[slot];
    const spec = PLAYER_ANIM_MATCH[slot];
    if (!name) {
      if (suggested[slot]) next[slot] = suggested[slot];
      return;
    }
    const l = name.toLowerCase();
    if (spec.exclude?.some((e) => l.includes(e)) && suggested[slot]) {
      next[slot] = suggested[slot];
    }
  });
  if (next.slide && !/slid/i.test(next.slide)) delete next.slide;
  if (next.flip && !/flip/i.test(next.flip)) delete next.flip;
  if (next.back && /flip/i.test(next.back)) {
    if (suggested.back) next.back = suggested.back;
    else delete next.back;
  }
  return next;
}

/** Slots whose take plays once and holds, rather than looping. */
export const ONE_SHOT_SLOTS: PlayerAnimSlot[] = [
  'die',
  'land',
  'heavy_land',
  'fly',
  'fly_land',
  'grapple',
  'grapple_land',
  'jump',
  'flip',
  'crouch_enter',
  'crouch_exit',
  'to_stop',
  'jump_attack',
  'inspect',
  'crouch_sprint',
  'hit',
  'rifle_reload',
  'wall_climb',
  'wall_kick',
  'wall_jump',
  'powerup',
];

/**
 * Bindings the game actually plays: the author's valid picks over fresh
 * suggestions. Used by the live match, Play Test and the Player Model studio.
 */
export function resolvePlayerBindings(
  authored: PlayerAnimBindings | undefined,
  clipNames: string[]
): PlayerAnimBindings {
  const next = suggestPlayerBindings(clipNames);
  if (!authored || Object.keys(authored).length === 0) return next;
  const clean = sanitizePlayerBindings(authored, clipNames);
  const locomotion = [clean.idle, clean.walk, clean.run];
  for (const slot of Object.keys(clean) as PlayerAnimSlot[]) {
    const name = clean[slot];
    if (!name || !clipNames.includes(name)) continue;
    // Stale auto-binds stuffed Idle/Walk/Run into one-shot and crouch slots;
    // sharing that action with locomotion hitches the run after the burst.
    const oneOff = slot === 'slide' || slot === 'flip' || slot === 'land' || slot === 'crouch';
    if (oneOff && locomotion.includes(name)) continue;
    next[slot] = name;
  }
  return next;
}

export type ArmPart = 'rightUpper' | 'rightLower' | 'rightHand' | 'leftUpper' | 'leftLower' | 'leftHand';

/** Degrees added on top of the animation: [raise, outward, twist]. */
export type ArmPose = Partial<Record<ArmPart, [number, number, number]>>;

/** One moment of an authored weapon animation, relative to the normal hold. */
export interface WeaponMoveKey {
  /** 0..1 through the move. */
  t: number;
  pos: [number, number, number];
  rot: [number, number, number];
  arms?: ArmPose;
  /** Free (left) hand shift from where it would be, avatar space. */
  hand?: [number, number, number];
}

export interface WeaponMove {
  /** Length of the whole move. */
  ms: number;
  keys: WeaponMoveKey[];
}

/** What plays a move: F, F F, reloading, a shot or swing, drawing the weapon. */
export type WeaponMoveKind = 'inspect' | 'flourish' | 'reload' | 'fire' | 'equip';
export type WeaponMoves = Partial<Record<WeaponMoveKind, WeaponMove>>;

/** How one weapon model sits on the avatar, on top of the automatic grip. */
export interface MapWeaponGrip {
  /** Shift from the palm (avatar space, metres). */
  offset: [number, number, number];
  /** Which built-in seat `offset` is measured from; missing = placed before weapons sat on their real grips. */
  seat?: 2;
  /** Model rotation in the hand (degrees). */
  rotation: [number, number, number];
  scale: number;
  /** Holstered placement; omit to keep the weapon in hand when not drawn. */
  backPosition?: [number, number, number];
  backRotation?: [number, number, number];
  /** Arm adjustment while holding this weapon; the clips stay as they are. */
  arms?: ArmPose;
  /** Own inspect / flourish animations; omit to use the built-in ones. */
  moves?: WeaponMoves;
  /** Animation set; omit to derive it from the model. */
  stance?: import('@shared/weapon-stance').WeaponStanceSetting;
}

/** First player avatar entity on the map (if any). */
export function findPlayerEntity(doc: MapDocument): EditorEntity | undefined {
  return doc.entities.find((e) => e.kind === 'player');
}

export interface EntityAnimation {
  /** Clip names discovered from the GLB (auto-filled when model loads). */
  availableClips: string[];
  /** Rest / closed / idle clip */
  defaultClip?: string;
  /** Clip played when triggered (open, activate, etc.) */
  activeClip?: string;
  trigger: AnimTrigger;
  /** For proximity / collide / interact range (world units) */
  radius: number;
  /** Loop the active clip (doors often false = play once & hold) */
  loopActive: boolean;
  /** Loop the default clip when idle */
  loopDefault: boolean;
  /** If trigger === 'signal', which button entity id fires us */
  listenToEntityId?: string;
  /** If this is a button, entities that listen can reference this id */
  signalChannel?: string;
  /**
   * Button → traps/doors: entity ids this button activates when pressed.
   * Also auto-wires their listenToEntityId when set from the UI.
   */
  activatesEntityIds?: string[];
  /**
   * Button / Action: cooldown between presses (ms). Omitted = 600 (button) or 500 (action).
   */
  cooldownMs?: number;
  /** Player only: crossfade time (ms) between locomotion/combat clips. Default 120. */
  blendMs?: number;
}

/** Touch / death-zone damage (kind hazard, or any entity with hazard enabled). */
export interface EntityHazard {
  enabled: boolean;
  /** HP removed each interval while touching */
  damage: number;
  /**
   * Always-on: cooldown between damage ticks.
   * Timed: ms the trap stays OFF before next pulse.
   */
  intervalMs: number;
  /** If true, touching instantly kills / max damage */
  instantKill: boolean;
  /**
   * always = permanent damage volume
   * timed = auto pulse on/off
   * button = starts off; activated by a wired Button
   */
  mode?: 'always' | 'timed' | 'button';
  /** Timed / button: how long the trap stays ON (ms). */
  activeMs?: number;
  /** Visual / net obstacle kind */
  obstacleKind?: 'spike' | 'saw' | 'laser' | 'crusher' | 'damage';
}

/** Launch player upward when they land / stand on this pad. */
export interface EntityJumpPad {
  enabled: boolean;
  /** Vertical launch speed (sim vz). Default ~14. */
  boost: number;
}

/** How the player collides / moves on this mesh (properties Material dropdown). */
export type EntityCollideMaterial =
  | 'solid'
  | 'water'
  | 'sand'
  | 'ice'
  | 'walkthrough';

/** Walkable surface modifiers (ice / conveyor). */
export interface EntitySurface {
  /** Low friction — slippery. */
  ice?: boolean;
  /** Push the player while standing on this pad. */
  conveyor?: boolean;
  /** Push speed in world units / second. */
  conveyorSpeed?: number;
}

/**
 * Kinematic moving platform — pad oscillates between rest pose and rest+offset.
 * Exported into match sim; player is carried while grounded on it.
 */
export interface EntityPlatformMotion {
  enabled: boolean;
  /** Offset from entity.position to the far end (Three.js Y-up). */
  offset: [number, number, number];
  /** Full round-trip duration (A→B→A) in ms. */
  periodMs: number;
  /** Phase offset so multiple platforms can stagger. */
  phaseMs: number;
}

/** Teleport pad — touching sends the player to the linked target. */
export interface EntityTeleport {
  enabled: boolean;
  /** Other entity id (teleporter exit / marker). */
  targetEntityId?: string;
  cooldownMs?: number;
}

/**
 * Prop interaction — play animation + optional damage / push when the player touches.
 * Shown on props / traps / doors so rotating hazards can hurt or shove.
 *
 * Every field here is a convenience MIRROR, not its own simulated behavior: the
 * Interaction checkboxes in the Properties panel write both this object and the
 * canonical field the runtime actually reads (playAnimationOnTouch →
 * `animation.trigger = 'collide'`, damageOnTouch → `hazard.enabled`, pushPlayer /
 * pushStrength → `surface.conveyor` / `surface.conveyorSpeed`, which
 * mapDocToSimPlatforms exports as a `conveyor` pad and server/src/sim/movement.ts
 * applies). Nothing reads `interact` outside that panel, and nothing should —
 * treat the canonical fields as the source of truth and keep this in sync with
 * them, rather than adding a second simulation path.
 */
export interface EntityInteract {
  /** Mirror of `animation.trigger === 'collide'`. */
  playAnimationOnTouch?: boolean;
  /** Mirror of `hazard.enabled`. */
  damageOnTouch?: boolean;
  /** Mirror of `surface.conveyor`. */
  pushPlayer?: boolean;
  /** Mirror of `surface.conveyorSpeed` — world units / second. */
  pushStrength?: number;
}

/** Point / spot / flashlight / beam for map atmosphere (client visual; not simulated). */
export type EntityLightType = 'point' | 'spot' | 'flashlight' | 'beam';

export interface EntityLight {
  type?: EntityLightType;
  color: string;
  intensity: number;
  /** Attenuation distance in world units */
  distance: number;
  castShadow?: boolean;
  /** Spot / flashlight / beam cone angle in degrees. */
  angleDeg?: number;
  /** Spot penumbra 0–1. */
  penumbra?: number;
  /** Beam length override (defaults to distance). */
  beamLength?: number;
  /** Flashlight / beam aim pitch in degrees (down = negative). */
  pitchDeg?: number;
  /**
   * Render a small visible lamp-fixture mesh at this light's position in
   * Play Test and the live match (in addition to the actual illumination,
   * which always renders regardless of this flag). Off by default — most
   * lights are meant to be an invisible light source, not a visible prop.
   */
  showFixture?: boolean;
}

/** Rotating damaging material (spinner entity or prop with spinHazard enabled). */
export interface EntitySpinHazard {
  enabled: boolean;
  /** Revolutions per second (visual). Damage uses a sweep AABB of the spin plane. */
  speed: number;
  /** Local axis to spin around. */
  axis: 'y' | 'x' | 'z';
  /** Visual primitive when no custom model. */
  shape: 'blade' | 'bar' | 'disc' | 'cross' | 'box';
  /** Size [W,H,D] for the built-in shape. */
  size: [number, number, number];
  /** Optional texture URL. */
  textureUrl?: string;
  /** Optional uploaded / catalog model overrides shape. */
  modelUrl?: string;
  modelId?: string;
  /** Damages on touch. */
  damageOnTouch: boolean;
  damage: number;
  intervalMs: number;
  instantKill?: boolean;
}

/** Competitive payload rail — block slides between Team A and Team B ends. */
export interface EntityPushRail {
  /** World length of the rail. */
  length: number;
  /** Width of the travel corridor. */
  width: number;
  /** Starting t (0 = Team A end, 1 = Team B end). Default 0.5. */
  startT: number;
}

/** Competitive pushable block / model riding a rail. */
export interface EntityPushBlock {
  /** Linked push_rail entity id. */
  railEntityId?: string;
  /** Push force applied per nearby teammate (units / sec²). */
  pushStrength: number;
  /** How close a player must be to shove. */
  pushRadius: number;
  /** Optional custom model. */
  modelUrl?: string;
  modelId?: string;
  /** Win when |t - goal| <= this epsilon. */
  winEpsilon: number;
}

export function defaultLight(color = '#ffe9a8'): EntityLight {
  return {
    type: 'point',
    color,
    intensity: 1.4,
    distance: 18,
    castShadow: false,
    angleDeg: 40,
    penumbra: 0.35,
    beamLength: 18,
    pitchDeg: -12,
  };
}

export function ensureLight(ent: EditorEntity): EntityLight {
  return {
    ...defaultLight(ent.color ?? '#ffe9a8'),
    ...ent.light,
  };
}

export function defaultSpinHazard(): EntitySpinHazard {
  return {
    enabled: true,
    speed: 0.8,
    axis: 'y',
    shape: 'blade',
    size: [2.4, 0.15, 0.35],
    damageOnTouch: true,
    damage: 20,
    intervalMs: 400,
    instantKill: false,
  };
}

export function ensureSpinHazard(ent: EditorEntity): EntitySpinHazard {
  return { ...defaultSpinHazard(), ...ent.spinHazard };
}

export function defaultPushRail(): EntityPushRail {
  return { length: 16, width: 2.5, startT: 0.5 };
}

export function ensurePushRail(ent: EditorEntity): EntityPushRail {
  return { ...defaultPushRail(), ...ent.pushRail };
}

/** King of the Hill capture zone settings. */
export interface EntityControlPoint {
  /** Capture radius (metres). */
  radius: number;
  /** Seconds for one team standing alone to capture it. */
  captureSec: number;
  /** Points per second the owning team scores. */
  pointsPerSec: number;
}

/** Trigger zone settings; the box sits on the entity position (its floor) and is sized in metres. */
export interface EntityTriggerZone {
  effect: 'heal' | 'damage' | 'shield' | 'energy' | 'speed' | 'jump' | 'message';
  /** HP / shield / energy per tick, or the speed / jump multiplier (1.1 to 3). */
  amount: number;
  intervalMs: number;
  durationMs: number;
  text: string;
  team: 'any' | 'team_a' | 'team_b';
  width: number;
  depth: number;
  height: number;
}

export function defaultTriggerZone(): EntityTriggerZone {
  return { effect: 'heal', amount: 5, intervalMs: 500, durationMs: 4000, text: '', team: 'any', width: 4, depth: 4, height: 3 };
}

export function ensureTriggerZone(ent: EditorEntity): EntityTriggerZone {
  return { ...defaultTriggerZone(), ...ent.triggerZone };
}

/** Capture the Flag: which team owns this flag (its position is also that team's home base). */
export interface EntityCtfFlag {
  team: 'team_a' | 'team_b';
}

export function defaultCtfFlag(): EntityCtfFlag {
  return { team: 'team_a' };
}

export function ensureCtfFlag(ent: EditorEntity): EntityCtfFlag {
  return { ...defaultCtfFlag(), ...ent.ctfFlag };
}

export function defaultControlPoint(): EntityControlPoint {
  return { radius: 4, captureSec: 8, pointsPerSec: 1 };
}

export function ensureControlPoint(ent: EditorEntity): EntityControlPoint {
  return { ...defaultControlPoint(), ...ent.controlPoint };
}

export function defaultPushBlock(): EntityPushBlock {
  return {
    pushStrength: 3.2,
    pushRadius: 1.8,
    winEpsilon: 0.08,
  };
}

export function ensurePushBlock(ent: EditorEntity): EntityPushBlock {
  return { ...defaultPushBlock(), ...ent.pushBlock };
}

/** Drifting particles around the camera. */
export type AmbientParticles = 'none' | 'motes' | 'embers' | 'dust';

/** Motion for scenery (`solid: false`) only — see ambient-fx.ts. */
export interface EntityAmbient {
  /** Degrees per second, about the piece itself or about `pivot`. */
  spin?: number;
  /** World x/z the piece circles. */
  pivot?: [number, number];
  /** Metres it floats up and down. */
  bob?: number;
  /** Metres it climbs before starting again. */
  rise?: number;
  /** One bob or climb. Default 4000. */
  periodMs?: number;
  /** 0–1 offset into the cycle. */
  phase?: number;
}

export type GlowPulseMode = 'none' | 'breathe' | 'pulse' | 'flicker' | 'flash';

export interface EntityGlow {
  enabled: boolean;
  /** Emissive glow color (hex, e.g. '#00f0ff') */
  color?: string;
  /** Surface brightness (0.1–3, default 1). How lit the mesh itself looks. */
  intensity?: number;
  /** Halo / bloom amount (0–1, default 0.35). Bleed around the mesh, independent of brightness. */
  bloom?: number;
  /** Dynamic pulse animation mode */
  pulse?: GlowPulseMode;
  /** Pulse speed in Hz (cycles per second, default 1.0) */
  pulseSpeed?: number;
  /** 0–1 offset into the pulse, so a row of lights can chase. */
  pulsePhase?: number;
  /** Min intensity fraction during pulse (0.0 - 1.0, default 0.25) */
  pulseMin?: number;
  /** Cast dynamic point light into surrounding scene */
  castLight?: boolean;
  /** Cast light reach / distance in world units (default 6) */
  lightDistance?: number;
  /** Cast light intensity / brightness (default 1.0) */
  lightIntensity?: number;
}

export function defaultEntityGlow(color = '#00f0ff'): EntityGlow {
  return {
    enabled: false,
    color,
    intensity: 1.0,
    bloom: 0.35,
    pulse: 'none',
    pulseSpeed: 1.0,
    pulseMin: 0.25,
    castLight: false,
    lightDistance: 6,
    lightIntensity: 1.0,
  };
}

export function ensureEntityGlow(ent: Pick<EditorEntity, 'glow' | 'color'>): EntityGlow {
  const fallback = ent.color && ent.color !== '#ffffff' && ent.color !== '#64748b' ? ent.color : '#00f0ff';
  return { ...defaultEntityGlow(fallback), ...ent.glow };
}

/** A single baked collision box from the Subtract/Union tool — see `EditorEntity.csgPads`. */
export interface CsgLocalPad {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  yaw?: number;
  /**
   * A baked walkable slope (see mesh-ramps.ts): the pad's top surface rises `slopeGradX` metres per metre
   * along its local z axis. The box fields give the footprint; cy is the slab's centre, its top is the
   * surface height at the footprint centre.
   */
  slopeGradX?: number;
}

export interface EditorEntity {
  id: string;
  name: string;
  kind: EditorEntityKind;
  /** Emissive glowing material and illumination settings */
  glow?: EntityGlow;
  /** This object's own outline and shine, on top of the map's. Unset = like everything else. */
  ink?: Partial<ObjectInk>;
  model?: string;
  /** Custom uploaded model URL (data URL or /uploads path) */
  customModelUrl?: string;
  layerId: string;
  /** Shared id for grouped entities — selecting one selects the whole group. */
  groupId?: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color?: string;
  /** Drop the model's texture and paint it with `color` only (flat colour). */
  flatColor?: boolean;
  opacity?: number;
  /** When false, hidden in the editor viewport (still listed in Outliner). */
  visible?: boolean;
  /**
   * When true, this entity cannot be moved / rotated / scaled / deleted
   * until unlocked (separate from layer lock).
   */
  locked?: boolean;
  textureUrl?: string;
  /**
   * UV tiling for entity texture (default [1,1]). Prefer `textureWorldScale`
   * for size-independent alignment — this field stores the resolved UV repeat.
   */
  textureRepeat?: [number, number];
  /**
   * World units covered by one full texture tile. When set, UV repeat is
   * derived from entity world size so the same scale looks identical on any
   * block size (Hammer++ / Source-style).
   */
  textureWorldScale?: number;
  /** UV offset in texture units (default [0,0]). */
  textureOffset?: [number, number];
  /** UV rotation in radians (default 0). */
  textureRotation?: number;
  /**
   * Built-in Hammer++ solid — no GLB. Shape from `primitive`, size from
   * `collisionSize` (× scale) for visual + match export.
   */
  primitive?: HammerPrimitive;
  /**
   * Cached local-space mesh half-extents / size from the loaded GLB (editor).
   * Used for collision pad export so stairs/walls match visual size.
   * `[sizeX, sizeY, sizeZ]` in local units before entity.scale.
   */
  collisionSize?: [number, number, number];
  /**
   * Baked result of a Subtract/Union (CSG) tool run — a real geometry (GLB in
   * `customModelUrl`) plus pre-computed collision boxes so the carved/merged
   * shape collides exactly like it looks, without re-deriving CSG at runtime.
   * `csgPads` are in local three-space (world units at entity.scale === 1),
   * relative to this entity's own position; `yaw` on each pad is *additional*
   * rotation beyond entity.rotation[1] (0 for Subtract's axis-aligned slabs,
   * the source's own absolute yaw for Union members).
   */
  csgOp?: 'subtract' | 'union' | 'intersect';
  csgPads?: CsgLocalPad[];
  /**
   * Snapshots of the Hammer solids (or prior bakes) that produced this CSG
   * result. Restoring them puts the original brushes back in the map so the
   * bake can be re-edited instead of remaining a dead GLB.
   */
  csgSources?: EditorEntity[];
  /** Set when collision could only be approximated (e.g. non-aligned Subtract). */
  csgWarning?: string;
  /**
   * "Bake mesh collision" result for a catalog/library prop (Model Editor →
   * Properties → Material = Solid → Bake mesh collision). The engine has no
   * general triangle-mesh physics solver, so a Solid prop otherwise collides
   * as a single box matching its visual bounding box — fine for a crate, but
   * wrong for anything concave (an arch, a curved wall segment): the box
   * covers the hollow/open part too and reads as an invisible wall. This is
   * a voxel-approximated multi-box collision fit to the ACTUAL mesh geometry
   * (see mesh-voxelize.ts) so hollow/open regions stay open. Same local-space
   * convention as `csgPads` (world units at entity.scale === 1, relative to
   * this entity's position) so it reuses the exact same runtime pad export.
   */
  meshCollisionPads?: CsgLocalPad[];
  /**
   * Fingerprint of the inputs that produced `meshCollisionPads` — see
   * `meshCollisionBakeKeyFor` in mesh-voxelize.ts. Play Test re-bakes only
   * entities whose key is missing or stale instead of re-voxelizing the whole
   * map on every entry. Bumping VOXELIZER_VERSION invalidates every key, so
   * maps baked by an older voxelizer self-heal.
   */
  meshCollisionBakeKey?: string;
  animation?: EntityAnimation;
  /** Vanish / unveil / glitch FX for walkable solids. */
  solidFx?: SolidFxConfig;
  /** Reaction material: breaks, explodes, burns, shoves… when shot or touched. */
  reactive?: ReactiveConfig;
  /** Only for kind === 'player' */
  playerAnims?: PlayerAnimBindings;
  /**
   * Model Editor skin attachments (hat, pants, weapon, …) authored against
   * this player mesh — shown in Play Test / match when set on the avatar.
   */
  playerSkins?: SkinAttachment[];
  /** Body mesh color / scale tweaks from Player Model studio. */
  playerMeshEdits?: PlayerMeshEdits;
  /** Extra helper bones added in Player Model studio. */
  playerExtraBones?: PlayerExtraBone[];
  /** Authored animation clips recorded from bone posing. */
  playerAuthoredClips?: PlayerAuthoredClip[];
  /** Death zone / damage on touch */
  hazard?: EntityHazard;
  /** Spinning damaging material (spinner entity). */
  spinHazard?: EntitySpinHazard;
  /** Competitive push rail. */
  pushRail?: EntityPushRail;
  /** Competitive push block. */
  pushBlock?: EntityPushBlock;
  controlPoint?: EntityControlPoint;
  ctfFlag?: EntityCtfFlag;
  triggerZone?: EntityTriggerZone;
  /**
   * Explicit standable collider for match export.
   * When true, entity becomes a server platform pad (top-plane AABB).
   */
  solid?: boolean;
  /**
   * Material dropdown — solid / water / sand / ice / walkthrough.
   * When set, drives collision export (wins over bare `solid` heuristics).
   */
  collideMaterial?: EntityCollideMaterial;
  /** Bounce / launch pad gameplay */
  jumpPad?: EntityJumpPad;
  /** Ice / conveyor surface */
  surface?: EntitySurface;
  /** Moving platform path (ping-pong). */
  motion?: EntityPlatformMotion;
  ambient?: EntityAmbient;
  /** Teleport pad */
  teleport?: EntityTeleport;
  /** kind === 'light' settings */
  light?: EntityLight;
  /** kind === 'spawn_monster' */
  monsterSpawn?: EntityMonsterSpawn;
  /** kind === 'red_zone' */
  redZone?: EntityRedZone;
  /** kind === 'revive_pad' */
  revive?: EntityRevive;
  /** kind === 'health_floor' */
  healthFloor?: EntityHealthFloor;
  /** kind === 'wave_anchor' */
  waveAnchor?: EntityWaveAnchor;
  /** Prop / trap / door touch interaction (damage, push, anim). */
  interact?: EntityInteract;
  /** Installed Engine plugin script id, e.g. `kilrun-example.pulse`. */
  pluginScript?: string;
}

export interface EditorLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  order: number;
}

export interface MapEnvironment {
  /** Cartoon look of the whole map: outlines, folds, pen ticks and shine. Unset = house style. */
  look?: Partial<CelLook>;
  /** Rain, snow, storm, clouds, sun and moon… (Weather tab). */
  weather?: WeatherSettings;
  sky: SkyPreset;
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  floor: FloorPreset;
  floorColor: string;
  defaultTextureUrl?: string;
  /** Equirectangular / panoramic sky image (data URL or http). */
  skyTextureUrl?: string;
  /** Soft horizon tint blended into fog. */
  horizonColor?: string;
  /** Hemisphere / ambient fill (0–2). */
  ambientIntensity?: number;
  /** Key light strength (0–4). */
  sunIntensity?: number;
  sunColor?: string;
  /** Optional ground texture repeat tiling. */
  floorTextureScale?: number;
  /** Editor helper: show/hide the grid overlay plane. Independent of floor
   *  preset so users can preview the in-game floor style (e.g. void / solid)
   *  without the distracting editing grid on top. */
  gridVisible?: boolean;
  /** Base tint to use when the floor preset is 'void'. When set, the floor
   *  plane renders as this solid colour so void maps still have visual context
   *  in the editor / preview; leave unset to render void as truly invisible
   *  (pure sky / no floor plane). */
  voidColor?: string;
  /** Controls the solid floor disc tint used in void preset. Alias for
   *  `voidColor` but surfaced in the UI as "void floor color" so users can
   *  set it independently of the sky-hue void tint above. */
  voidFloorColor?: string;
  /** 0–1 opacity of the solid void floor disc. 1 = opaque painted floor;
   *  lower values let the sky / void fog show through and feel more "abyss". */
  voidFloorOpacity?: number;
  /** Override fog colour ONLY when floor === 'void' (the Minecraft-style
   *  "green foggy shadow void" look). Falls back to global `fogColor` when
   *  not set. */
  voidFogColor?: string;
  /** Override exponential fog density ONLY when floor === 'void'. Controls how
   *  thick the "green glowing shadow" feels as you look down into the
   *  abyss. */
  voidFogDensity?: number;
  /** 0–2 intensity of the radial glowing void shadow halo drawn under the
   *  floor disc (the "green fog falling down" effect). */
  voidShadowIntensity?: number;
  /** Optional shadow halo tint for the void abyss — normally matches the void
   *  fog color but can be set to a brighter / neon accent to make the glow
   *  below the platforms more dramatic. */
  voidShadowColor?: string;
  /** Metres down to the floor of a void map. Above 0 draws a deep shadow abyss with mist layers. */
  voidDepth?: number;
  particles?: AmbientParticles;
  particleColor?: string;
}

/** Embedded 3rd-person view override (from 3rd View tool). Shape matches tps-view-settings. */
export type MapTpsView = {
  version?: 1;
  camera?: Partial<TpsCameraSettings>;
  crosshair?: Partial<TpsCrosshairSettings>;
  player?: Partial<TpsPlayerViewSettings>;
};

/** Deathrun match timing / flow (Settings tab). */
export interface DeathrunModeSettings {
  warmupSec: number;
  roundTimeSec: number;
  /** Max runners that can spawn (place that many Runner Spawn entities). */
  maxRunners: number;
  trapperEnabled: boolean;
  /** Lives each runner gets before elimination (0 = infinite). */
  livesPerRunner: number;
  /** Seconds between trap activations (trapper cooldown). */
  trapCooldownSec: number;
  /** Respawn runners at last checkpoint when they die (true = checkpoint respawn). */
  checkpointRespawn: boolean;
  /** Let players use the Fly power (it can skip the whole course). */
  allowFly: boolean;
  /** Deathrun Hunt round flow + anchors (see shared/deathrun-hunt.ts parseHuntSettings). Absent = classic deathrun. */
  hunt?: Record<string, unknown>;
}

/** Horde match timing / wave flow (Settings tab). */
export interface HordeModeSettings {
  warmupSec: number;
  waveTimeSec: number;
  /** Seconds between waves (intermission / buy phase). */
  intermissionSec: number;
  maxPlayers: number;
  startingWave: number;
  /** Total wave count (0 = endless until all die). */
  totalWaves: number;
  /** Seconds of the intermission that act as a weapon-buy window (≤ intermissionSec). */
  waveBuyTimeSec: number;
  /** Respawn downed players when a wave clears. */
  respawnOnWaveClear: boolean;
  /** Difficulty scale per wave (higher = faster difficulty ramp). */
  difficultyScale: number;
  /** A boss joins every Nth wave and the last one (0 = no automatic bosses). */
  bossEvery: number;
}

/** Competitive match timing / rounds (Settings tab). */
export interface CompetitiveModeSettings {
  warmupSec: number;
  /** Buy phase duration at round start (weapon shop window). */
  buyTimeSec: number;
  roundTimeSec: number;
  roundCount: number;
  overtimeSec: number;
  /** Max players per team (determines how many team spawns to place). */
  maxPlayersPerTeam: number;
  /** Allow friendly fire between teammates. */
  friendlyFire: boolean;
  /** Players respawn mid-round (false = elimination mode). */
  respawnInRound: boolean;
  /** Team Deathmatch: first team to this many kills wins the round (0 = off, normal rounds). */
  killLimit?: number;
  /** King of the Hill: first team to this many hill points wins the round (0 = off). */
  hillScoreLimit?: number;
  /** Capture the Flag: first team to this many captures wins the round (0 = off). */
  flagCaptureLimit?: number;
}

/** Battle Royale 2v2v2 (Settings tab). */
export interface BattleRoyaleModeSettings extends CompetitiveModeSettings {
  /** Loot crates kept on the map at once. */
  lootCount: number;
  /** Seconds before a collected crate slot is refilled. */
  lootRespawnSec: number;
  /** Queue: seconds to wait for more players before starting with whoever is in (min 2). */
  queueFillSec: number;
  /** Per-player contracts (missions) that pay credits. */
  contracts: boolean;
  /** Closing death-zone schedule. */
  zonePhases: Array<{ holdSec: number; shrinkSec: number; endScale: number; dps: number }>;
}

export interface MapModeSettings {
  battleroyale?: Partial<BattleRoyaleModeSettings>;
  deathrun?: Partial<DeathrunModeSettings>;
  horde?: Partial<HordeModeSettings>;
  competitive?: Partial<CompetitiveModeSettings>;
}

export const DEFAULT_DEATHRUN_SETTINGS: DeathrunModeSettings = {
  warmupSec: 10,
  roundTimeSec: 180,
  maxRunners: 8,
  trapperEnabled: true,
  livesPerRunner: 3,
  trapCooldownSec: 5,
  checkpointRespawn: true,
  allowFly: false,
};

export const DEFAULT_HORDE_SETTINGS: HordeModeSettings = {
  warmupSec: 8,
  waveTimeSec: 90,
  intermissionSec: 15,
  maxPlayers: 4,
  startingWave: 1,
  totalWaves: 250,
  waveBuyTimeSec: 10,
  respawnOnWaveClear: true,
  difficultyScale: 1.0,
  bossEvery: DEFAULT_BOSS_EVERY,
};

export const DEFAULT_COMPETITIVE_SETTINGS: CompetitiveModeSettings = {
  warmupSec: 15,
  buyTimeSec: 20,
  roundTimeSec: 120,
  roundCount: 6,
  overtimeSec: 60,
  maxPlayersPerTeam: 3,
  friendlyFire: false,
  respawnInRound: false,
};

export const DEFAULT_BATTLEROYALE_SETTINGS: BattleRoyaleModeSettings = {
  ...DEFAULT_COMPETITIVE_SETTINGS,
  warmupSec: 20,
  buyTimeSec: 15,
  roundTimeSec: 1200,
  roundCount: 1,
  overtimeSec: 0,
  maxPlayersPerTeam: 2,
  friendlyFire: false,
  respawnInRound: false,
  lootCount: 14,
  lootRespawnSec: 15,
  queueFillSec: 20,
  contracts: true,
  zonePhases: [
    { holdSec: 60, shrinkSec: 30, endScale: 0.6, dps: 3 },
    { holdSec: 45, shrinkSec: 25, endScale: 0.35, dps: 6 },
    { holdSec: 35, shrinkSec: 20, endScale: 0.18, dps: 10 },
    { holdSec: 25, shrinkSec: 15, endScale: 0.08, dps: 16 },
    { holdSec: 20, shrinkSec: 12, endScale: 0, dps: 25 },
  ],
};

export function ensureBattleRoyaleSettings(doc: MapDocument): BattleRoyaleModeSettings {
  return { ...DEFAULT_BATTLEROYALE_SETTINGS, ...doc.modeSettings?.battleroyale };
}

/** A plugin mode's shipped rule preset for this map's mode (empty for core modes). */
function presetFor(doc: MapDocument, base: 'deathrun' | 'horde' | 'competitive'): Record<string, number | boolean> {
  const mode = doc.gameMode;
  if (!mode || isCoreKilrunMode(mode)) return {};
  return getKilrunModeInfo(mode).rules?.[base] ?? {};
}

export function ensureDeathrunSettings(doc: MapDocument): DeathrunModeSettings {
  return { ...DEFAULT_DEATHRUN_SETTINGS, ...presetFor(doc, 'deathrun'), ...doc.modeSettings?.deathrun };
}

export function ensureHordeSettings(doc: MapDocument): HordeModeSettings {
  return { ...DEFAULT_HORDE_SETTINGS, ...presetFor(doc, 'horde'), ...doc.modeSettings?.horde };
}

export function ensureCompetitiveSettings(doc: MapDocument): CompetitiveModeSettings {
  return { ...DEFAULT_COMPETITIVE_SETTINGS, ...presetFor(doc, 'competitive'), ...doc.modeSettings?.competitive };
}

export function defaultInteract(): EntityInteract {
  return {
    playAnimationOnTouch: false,
    damageOnTouch: false,
    pushPlayer: false,
    pushStrength: 8,
  };
}

export function ensureInteract(ent: EditorEntity): EntityInteract {
  return { ...defaultInteract(), ...ent.interact };
}

// ─── Combat / Physics Settings ───────────────────────────────────────────────

/** Per-map combat and physics overrides. All fields optional; defaults fill gaps. */
export interface CombatSettings {
  // ── Movement ──────────────────────────────────────────────────────────────
  /** Base walk speed (units/sec). Default 5. */
  walkSpeed: number;
  /** Sprint multiplier applied to walkSpeed. Default 1.35. */
  sprintMult: number;
  /** Crouch speed multiplier. Default 0.55. */
  crouchMult: number;

  // ── Jump ──────────────────────────────────────────────────────────────────
  /** First jump vertical velocity. Default 10. */
  jumpVelocity: number;
  /** Double-jump velocity. Default 8. */
  doubleJumpVelocity: number;
  /** Enable double jump. Default true. */
  doubleJumpEnabled: boolean;
  /** Coyote time (ms) — can still jump after walking off edge. Default 167. */
  coyoteMs: number;
  /** Jump input buffer (ms) — queued jump before landing. Default 200. */
  jumpBufferMs: number;
  /** Jump-cut multiplier when jump is released early. Default 0.5. */
  jumpCutMult: number;

  // ── Slide ─────────────────────────────────────────────────────────────────
  /** Enable slide mechanic (dedicated slide key, default G, held while sprinting). Default true. */
  slideEnabled: boolean;
  /** Slide speed multiplier (over walkSpeed). Default 2.2. */
  slideMult: number;
  /** Slide duration (ms). Default 600. */
  slideDurationMs: number;
  /** Slide cooldown (ms). Default 1000. */
  slideCooldownMs: number;

  // ── Wall-jump ──────────────────────────────────────────────────────────────
  /** Enable wall-jump (grab wall + jump). Default true. */
  wallJumpEnabled: boolean;
  /** Horizontal velocity away from wall on wall-jump. Default 5. */
  wallJumpHorizVel: number;
  /** Vertical velocity on wall-jump. Default 9. */
  wallJumpVertVel: number;
  /** Wall slide gravity multiplier (slow fall on wall). Default 0.35. */
  wallSlideGravMult: number;

  // ── Gravity ───────────────────────────────────────────────────────────────
  /** Downward gravity acceleration (units/s²). Default 20. */
  gravity: number;
  /** Max fall speed. Default 40. */
  maxFallSpeed: number;
  /** Gravity multiplier at jump apex (lower = floatier). Default 1.0. */
  apexGravMult: number;

  // ── Visual Recoil ─────────────────────────────────────────────────────────
  /** Camera pitch kick on fire (degrees). Default 2. */
  recoilKickDeg: number;
  /** Camera recoil recovery speed (deg/s). Default 140. */
  recoilRecoverySpeed: number;
  /** Weapon model kick (local Z push-back on fire, units). Default 0.06. */
  weaponKickZ: number;

  // ── Weapon Sway ───────────────────────────────────────────────────────────
  /** Enable idle weapon sway. Default true. */
  swayEnabled: boolean;
  /** Idle sway amplitude (degrees). Default 1.2. */
  swayAmplitudeDeg: number;
  /** Idle sway speed (Hz). Default 0.8. */
  swaySpeedHz: number;
  /** Movement sway multiplier (extra sway while moving). Default 2.5. */
  swayMoveMult: number;

  // ── Camera Shake ──────────────────────────────────────────────────────────
  /** Camera shake amplitude on fire. Default 0.015. */
  shakeOnFire: number;
  /** Camera shake on taking damage. Default 0.04. */
  shakeOnHit: number;
  /** Camera shake on hard landing. Default 0.025. */
  shakeOnLand: number;

  // ── Shot effects ──────────────────────────────────────────────────────────
  /** How far the crosshair spreads on each shot (pixels). */
  crosshairBloomPx: number;
  tracerEnabled: boolean;
  tracerColor: string;
  /** Impact spark size (metres); 0 turns impacts off. */
  impactSize: number;
  /** Blast at the barrel on each shot (1 = normal, 0 = off). */
  muzzleFlash: number;
  /** Heavier weapons slow the player and cut the jump. */
  weaponWeight: boolean;
  /** How much the camera leans and bobs with movement (0 = off). */
  cameraSway: number;

  // ── Deathrun arms-only / power-ups ────────────────────────────────────────
  /** Show arms only (no full body) in first-person arms mode. Default false. */
  armsOnlyMode: boolean;
  /** Power-ups available in deathrun shop (comma-separated ids). Default ''. */
  powerUpPool: string;
}

export const DEFAULT_COMBAT_SETTINGS: CombatSettings = {
  walkSpeed: 5,
  sprintMult: 1.35,
  crouchMult: 0.275,
  jumpVelocity: 10,
  doubleJumpVelocity: 8,
  doubleJumpEnabled: true,
  coyoteMs: 167,
  jumpBufferMs: 200,
  jumpCutMult: 0.5,
  slideEnabled: true,
  slideMult: 2.2,
  slideDurationMs: 900,
  slideCooldownMs: 800,
  wallJumpEnabled: true,
  wallJumpHorizVel: 5,
  wallJumpVertVel: 9,
  wallSlideGravMult: 0.35,
  gravity: 20,
  maxFallSpeed: 40,
  apexGravMult: 1.0,
  recoilKickDeg: 2,
  recoilRecoverySpeed: 140,
  weaponKickZ: 0.06,
  swayEnabled: true,
  swayAmplitudeDeg: 1.2,
  swaySpeedHz: 0.8,
  swayMoveMult: 2.5,
  shakeOnFire: 0.006,
  shakeOnHit: 0.04,
  shakeOnLand: 0.04,
  crosshairBloomPx: 10,
  tracerEnabled: true,
  tracerColor: '#ffd27a',
  impactSize: 0.05,
  muzzleFlash: 1,
  weaponWeight: true,
  cameraSway: 1,
  armsOnlyMode: false,
  powerUpPool: '',
};

export function ensureCombatSettings(doc: MapDocument): CombatSettings {
  return { ...DEFAULT_COMBAT_SETTINGS, ...doc.combatSettings };
}

// ─── Extended weapon definition (for Weapon Editor) ──────────────────────────

/** Extended weapon definition stored on the map for the Weapon Editor. */
export interface MapWeaponDef {
  /** Display name for the weapon. */
  name: string;
  /** Catalog model id or undefined for custom. */
  model?: string;
  /** Custom uploaded GLB data URL. */
  customModelUrl?: string;
  /** Combat stats. */
  kind: 'melee' | 'hitscan' | 'cosmetic';
  damage: number;
  range: number;
  cooldownMs: number;
  coneRadians: number;
  attackStyle: 'attack' | 'punch';
  muzzleOffset: [number, number, number];
  /** Spread pattern (only for hitscan). */
  bulletsPerShot: number;
  /** auto / semi / bolt trigger. */
  fireMode?: 'auto' | 'semi' | 'bolt';
  /** ADS FOV zoom (sniper). */
  adsZoomFov?: number;
  adsConeScale?: number;
  hipfireConeScale?: number;
  /** Aim (RMB) screen overlay — scope / edge blur strength. */
  aimOverlay?: AimOverlayConfig;
  /** Shop price in game currency (0 = free). */
  shopPrice: number;
  /** Optional texture painted on the weapon mesh (data URL or path). */
  textureUrl?: string;
  /** Active/hand position on player (character-local). */
  holdPosition: [number, number, number];
  holdRotation: [number, number, number];
  holdScale: [number, number, number];
  /** Back-carry position when holstered. */
  backPosition: [number, number, number];
  backRotation: [number, number, number];
  backScale: [number, number, number];
  /** Recoil overrides (uses combatSettings defaults if absent). */
  recoilKickDeg?: number;
  weaponKickZ?: number;
  /** Idle anim clip name on weapon mesh (if custom GLB has clips). */
  idleClip?: string;
  /** Fire/attack anim clip name. */
  fireClip?: string;
  /** Reload anim clip name. */
  reloadClip?: string;
  /** Equip/draw anim clip name (played on weapon mesh when switching to it). */
  equipClip?: string;
  /** Body animation set while this weapon is held (default: from the model). */
  stance?: import('@shared/weapon-stance').WeaponStanceSetting;
  /** Procedural recoil / swing / reload / draw for weapons without clips. */
  procAnim?: Partial<import('../entities/weapon-procedural-anim').WeaponProcAnimSettings>;
}

export const DEFAULT_WEAPON_DEF: MapWeaponDef = {
  name: 'Weapon',
  model: 'pack_bayonet',
  kind: 'melee',
  damage: 20,
  range: 2.4,
  cooldownMs: 500,
  coneRadians: 0.5,
  attackStyle: 'attack',
  muzzleOffset: [0, 0.35, 0],
  bulletsPerShot: 1,
  shopPrice: 0,
  // Right hand of the default pack player (DEF-handR sits at ≈[-0.30, 0.79,
  // 0.12] at bind pose; the body faces +Z so its right side is -X).
  holdPosition: [-0.3, 0.74, 0.14],
  holdRotation: [0, 0, 25],
  holdScale: [1, 1, 1],
  backPosition: [0, 1.0, -0.18],
  backRotation: [45, 0, 0],
  backScale: [1, 1, 1],
};

/**
 * Hand-weapon attachment for a map's Weapon Editor def (model + combat +
 * texture). Used by Play Test when the avatar has no Model Editor weapon
 * skin, so a weapon built only in the Weapon Editor is still held + usable.
 */
/**
 * A map weapon saved against a retired or uploaded model, moved onto the
 * weapon pack. Returns the same object when nothing needs to change.
 */
export function packWeaponDef<T extends Partial<MapWeaponDef>>(def: T): T {
  const ref = def.customModelUrl || def.model;
  if (!ref) return def;
  const wanted = packWeaponId(ref);
  const listed = CATALOG_WEAPONS.find((w) => w.id === wanted || w.modelUrl === ref);
  if (listed && def.model === listed.id && def.customModelUrl === listed.modelUrl) return def;
  if (listed) return { ...def, model: listed.id, customModelUrl: listed.modelUrl };
  const pack = packWeaponFor(ref, def.kind);
  return { ...def, model: pack.id, customModelUrl: packWeaponUrl(ref, def.kind) };
}

export function weaponDefAttachment(raw: MapWeaponDef): SkinAttachment | null {
  const def = packWeaponDef(raw);
  const customModelUrl = def.customModelUrl;
  if (!customModelUrl) return null;
  const extra = def as MapWeaponDef & { magSize?: number; reserveAmmo?: number; reloadMs?: number };
  const kind = def.kind === 'cosmetic' ? 'cosmetic' : def.kind === 'hitscan' ? 'hitscan' : 'melee';
  return {
    id: 'map_weapon',
    slot: 'weapon',
    customModelUrl,
    textureUrl: def.textureUrl,
    attachMode: 'body',
    position: def.holdPosition,
    rotation: def.holdRotation,
    scale: def.holdScale,
    weapon: {
      ...defaultCombatForKind(kind),
      kind,
      damage: def.damage,
      range: def.range,
      cooldownMs: def.cooldownMs,
      coneRadians: def.coneRadians,
      attackStyle: def.attackStyle,
      fireMode: def.fireMode,
      pellets: Math.max(1, def.bulletsPerShot || 1),
      adsZoomFov: def.adsZoomFov,
      adsConeScale: def.adsConeScale,
      hipfireConeScale: def.hipfireConeScale,
      aimOverlay: def.aimOverlay,
      ...(typeof extra.magSize === 'number' ? { magSize: extra.magSize } : {}),
      ...(typeof extra.reserveAmmo === 'number' ? { reserveAmmo: extra.reserveAmmo } : {}),
      ...(typeof extra.reloadMs === 'number' ? { reloadMs: extra.reloadMs } : {}),
      fireClip: def.fireClip,
      reloadClip: def.reloadClip,
      equipClip: def.equipClip,
    },
  };
}

/** Pre-fix default hold: on the character's LEFT side, never at the hand. */
export const LEGACY_DEFAULT_HOLD_POSITION: [number, number, number] = [0.42, 0.92, 0.18];
const LEGACY_DEFAULT_HOLD_ROTATION: [number, number, number] = [0, 0, -25];
/** Gun hold: barrel (+X in every catalog / pack model) → character forward (+Z). */
export const GUN_HOLD_ROTATION: [number, number, number] = [0, -90, 0];

function sameVec3(a: readonly number[] | undefined, b: readonly number[]): boolean {
  return !!a && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]!) < 1e-4);
}

/** Guns and the whole FBX pack (incl. bayonet) have their long axis on X. */
export function weaponIsGunOriented(kind: string | undefined, modelUrl: string | undefined): boolean {
  return kind !== 'melee' || isWeaponPackModelUrl(modelUrl);
}

export type ResolvedWeaponHoldPose = Pick<
  MapWeaponDef,
  'holdPosition' | 'holdRotation' | 'holdScale' | 'backPosition' | 'backRotation' | 'backScale'
>;

/**
 * Hold / back pose for a map's Weapon Editor def, shared by the live match,
 * Play Test and the Weapon Editor. Returns null when the map never authored a
 * weapon (callers then grip the weapon on the hand bone). Maps saved with the
 * old left-side default are moved onto the right hand, and guns still on the
 * sword's default tilt are turned to point forward.
 */
export function resolveWeaponHoldPose(
  def: Partial<MapWeaponDef> | null | undefined,
  gunLike: boolean
): ResolvedWeaponHoldPose | null {
  if (!def) return null;
  const m = { ...DEFAULT_WEAPON_DEF, ...def };
  const holdPosition = sameVec3(m.holdPosition, LEGACY_DEFAULT_HOLD_POSITION)
    ? ([...DEFAULT_WEAPON_DEF.holdPosition] as [number, number, number])
    : m.holdPosition;
  const defaultTilt =
    sameVec3(m.holdRotation, LEGACY_DEFAULT_HOLD_ROTATION) ||
    sameVec3(m.holdRotation, DEFAULT_WEAPON_DEF.holdRotation);
  const movedFromLegacy = sameVec3(m.holdPosition, LEGACY_DEFAULT_HOLD_POSITION);
  const holdRotation: [number, number, number] =
    gunLike && defaultTilt
      ? [...GUN_HOLD_ROTATION]
      : movedFromLegacy && sameVec3(m.holdRotation, LEGACY_DEFAULT_HOLD_ROTATION)
        ? [...DEFAULT_WEAPON_DEF.holdRotation]
        : m.holdRotation;
  return {
    holdPosition,
    holdRotation,
    holdScale: m.holdScale,
    backPosition: m.backPosition,
    backRotation: m.backRotation,
    backScale: m.backScale,
  };
}

// ─── In-match weapon shop (Horde / Competitive) ─────────────────────────────

/** One buy-menu entry authored in Map Editor → Shop. */
export interface MapShopItem {
  id: string;
  label: string;
  description?: string;
  kind: 'melee' | 'hitscan';
  damage: number;
  range: number;
  cooldownMs: number;
  coneRadians: number;
  /** Display / future economy (0 = free). */
  shopPrice: number;
  /** GLB URL (catalog or custom). */
  modelUrl?: string;
  /** Catalog weapon id when sourced from /game/weapons. */
  catalogId?: string;
  /** Optional albedo / diffuse texture (data URL or http) painted onto the weapon mesh. */
  textureUrl?: string;
  /** auto = hold · semi = one click · bolt = one click (sniper). */
  fireMode?: 'auto' | 'semi' | 'bolt';
  /** Hitscan pellet count (shotgun). */
  pellets?: number;
  /** ADS camera FOV (sniper zoom). 0 = no FOV zoom. */
  adsZoomFov?: number;
  /** Cone multiplier while ADS. */
  adsConeScale?: number;
  /** Cone multiplier while hip-firing. */
  hipfireConeScale?: number;
  /** Magazine size (0 = unlimited / melee). */
  magSize?: number;
  reserveAmmo?: number;
  reloadMs?: number;
  /** Platform requirement metric (requirement-types) to buy this weapon. */
  unlockMetric?: string;
  unlockAmount?: number;
  enabled: boolean;
  modes: Array<'horde' | 'competitive' | 'deathrun'>;
  sortOrder: number;
}

/** Purchasable power-up in the in-match shop. */
export interface MapShopPowerUp {
  id: string;
  label: string;
  description?: string;
  shopPrice: number;
  /** Built-in effect id. */
  effect:
    | 'heal'
    | 'shield'
    | 'speed'
    | 'energy'
    | 'super_jump'
    | 'invisibility'
    | 'double_jump'
    | 'checkpoint'
    | 'slow_trapper';
  enabled: boolean;
  modes: Array<'horde' | 'competitive' | 'deathrun'>;
}

/**
 * Texture-only weapon skin for the in-match buy menu.
 * Buying + equipping paints this texture onto whatever weapon mesh the player holds.
 */
export interface MapShopSkin {
  id: string;
  label: string;
  description?: string;
  shopPrice: number;
  /** Albedo / diffuse texture (data URL or http) applied to the equipped weapon mesh.
   * For Skin Maker skins this is the shop thumbnail; `design` drives the look. */
  textureUrl: string;
  /** Skin Maker recipe (holo / foil / glow …). Takes priority over textureUrl. */
  design?: WeaponSkinDesign;
  /** Weapon id the skin was authored on (shop card hint only — fits all). */
  previewWeaponId?: string;
  enabled: boolean;
  modes: Array<'horde' | 'competitive' | 'deathrun'>;
  sortOrder: number;
}

export interface MapShopSettings {
  items: MapShopItem[];
  powerUps?: MapShopPowerUp[];
  /** Texture-only weapon skins (buy → equip → paint current weapon). */
  skins?: MapShopSkin[];
  /** Credits granted when buy phase opens / match starts. */
  startingCredits: number;
  /** Credits per player kill (Horde monster / Competitive frag). */
  creditsPerKill: number;
  /** Credits when a Horde wave clears (all living players). */
  creditsPerWaveClear: number;
}

function clampShopNum(n: unknown, min: number, max: number, fallback: number) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

/** Default shop = full weapon catalog (all enabled for Horde + Competitive). */
export function defaultShopItems(): MapShopItem[] {
  // Pull combat props from catalog so pistol/SMG/shotgun/sniper stay distinct.
  return CATALOG_WEAPONS.filter((w) => w.modes.length > 0).map(
    (cat, i) => {
      const c = resolveCatalogCombat(cat.id);
      const fireMode = c.fireMode ?? 'semi';
      const pack = findWeaponPackDef(cat.id);
      return {
        id: cat.id,
        label: cat.label,
        description: pack?.description ?? (cat.kind === 'melee' ? 'Melee' : 'Custom variant'),
        kind: cat.kind === 'melee' ? 'melee' : 'hitscan',
        damage: c.damage,
        range: c.range,
        cooldownMs: c.cooldownMs,
        coneRadians: c.coneRadians ?? 0.18,
        shopPrice: pack?.shopPrice ?? 100,
        modelUrl: cat.modelUrl,
        catalogId: cat.id,
        textureUrl: undefined,
        fireMode: fireMode as 'auto' | 'semi' | 'bolt',
        pellets: Math.max(1, Math.floor(c.pellets ?? 1)),
        adsZoomFov: c.adsZoomFov ?? 0,
        adsConeScale: c.adsConeScale ?? 1,
        hipfireConeScale: c.hipfireConeScale ?? 1,
        magSize: c.magSize ?? (cat.kind === 'melee' ? 0 : 12),
        reserveAmmo: c.reserveAmmo ?? (cat.kind === 'melee' ? 0 : 48),
        reloadMs: c.reloadMs ?? (cat.kind === 'melee' ? 0 : 1600),
        unlockMetric: cat.unlockMetric,
        unlockAmount: cat.unlockAmount,
        enabled: true,
        modes: [...cat.modes],
        sortOrder: i,
      };
    }
  );
}

export function defaultShopPowerUps(): MapShopPowerUp[] {
  return [
    {
      id: 'heal',
      label: 'Medkit',
      description: 'Restore 50 HP',
      shopPrice: 100,
      effect: 'heal',
      enabled: true,
      modes: ['horde', 'competitive', 'deathrun'],
    },
    {
      id: 'shield',
      label: 'Shield',
      description: 'Absorb 50 damage',
      shopPrice: 150,
      effect: 'shield',
      enabled: true,
      modes: ['horde', 'competitive', 'deathrun'],
    },
    {
      id: 'energy',
      label: 'Energy Drink',
      description: 'Full sprint energy',
      shopPrice: 75,
      effect: 'energy',
      enabled: true,
      modes: ['horde', 'competitive', 'deathrun'],
    },
    {
      id: 'speed',
      label: 'Speed Boost',
      description: 'Temporary speed surge',
      shopPrice: 200,
      effect: 'speed',
      enabled: true,
      modes: ['horde', 'competitive', 'deathrun'],
    },
    {
      id: 'super_jump',
      label: 'Super Jump',
      description: 'Jump boost + small shield',
      shopPrice: 200,
      effect: 'super_jump',
      enabled: true,
      modes: ['deathrun'],
    },
    {
      id: 'invisibility',
      label: 'Invisible',
      description: 'Hide from the trapper for 5s',
      shopPrice: 175,
      effect: 'invisibility',
      enabled: true,
      modes: ['deathrun'],
    },
    {
      id: 'double_jump',
      label: 'Extra Jump',
      description: 'Grants one extra air jump',
      shopPrice: 150,
      effect: 'double_jump',
      enabled: true,
      modes: ['deathrun'],
    },
    {
      id: 'checkpoint',
      label: 'Checkpoint',
      description: 'Save respawn at your current spot',
      shopPrice: 100,
      effect: 'checkpoint',
      enabled: true,
      modes: ['deathrun'],
    },
    {
      id: 'slow_trapper',
      label: 'Slow Trap',
      description: 'Slow the trapper for 5s',
      shopPrice: 175,
      effect: 'slow_trapper',
      enabled: true,
      modes: ['deathrun'],
    },
  ];
}

/**
 * Saved shop lists from before the weapon pack carry retired entries. Each one
 * becomes its pack replacement, or is dropped when the list already has it.
 */
function packShopEntries(items: unknown[]): unknown[] {
  const idOf = (it: unknown) => String((it as { id?: unknown } | null)?.id ?? '');
  const taken = new Set(items.map(idOf).filter((id) => !RETIRED_WEAPON_ALIASES[id]));
  const out: unknown[] = [];
  for (const it of items) {
    const id = idOf(it);
    const next = RETIRED_WEAPON_ALIASES[id];
    if (!next) {
      out.push(it);
      continue;
    }
    if (taken.has(next)) continue;
    taken.add(next);
    const pack = findWeaponPackDef(next)!;
    out.push({
      ...(it as object),
      id: next,
      catalogId: next,
      label: pack.label,
      description: pack.description,
      modelUrl: weaponPackModelUrl(pack),
    });
  }
  return out;
}

export function sanitizeShopItem(raw: unknown, index = 0): MapShopItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<MapShopItem>;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : `shop_${index}`;
  const kind = o.kind === 'melee' ? 'melee' : 'hitscan';
  const modesRaw = Array.isArray(o.modes) ? o.modes : ['horde', 'competitive'];
  const modes = modesRaw.filter(
    (m): m is 'horde' | 'competitive' | 'deathrun' =>
      m === 'horde' || m === 'competitive' || m === 'deathrun'
  );
  const catalogId = typeof o.catalogId === 'string' ? packWeaponId(o.catalogId) : undefined;
  const fromCat = catalogId ? resolveCatalogCombat(catalogId) : null;
  const fireRaw = String(o.fireMode || fromCat?.fireMode || (kind === 'melee' ? 'semi' : 'semi'));
  const fireMode: 'auto' | 'semi' | 'bolt' =
    fireRaw === 'auto' || fireRaw === 'bolt' ? fireRaw : 'semi';
  return {
    id,
    label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : id,
    description: typeof o.description === 'string' ? o.description : undefined,
    kind,
    damage: clampShopNum(o.damage, 1, 200, fromCat?.damage ?? (kind === 'melee' ? 40 : 25)),
    range: clampShopNum(o.range, 0.5, 40, fromCat?.range ?? (kind === 'melee' ? 2.4 : 12)),
    cooldownMs: clampShopNum(
      o.cooldownMs,
      50,
      5000,
      fromCat?.cooldownMs ?? 400
    ),
    coneRadians: clampShopNum(
      o.coneRadians,
      0.02,
      1.2,
      fromCat?.coneRadians ?? 0.25
    ),
    shopPrice: clampShopNum(o.shopPrice, 0, 99999, 0),
    modelUrl:
      typeof o.modelUrl === 'string' && o.modelUrl ? packWeaponUrl(o.modelUrl, kind) : undefined,
    catalogId,
    textureUrl: typeof o.textureUrl === 'string' && o.textureUrl ? o.textureUrl : undefined,
    fireMode,
    pellets: Math.max(1, Math.floor(clampShopNum(o.pellets, 1, 16, fromCat?.pellets ?? 1))),
    adsZoomFov: clampShopNum(o.adsZoomFov, 0, 90, fromCat?.adsZoomFov ?? 0),
    adsConeScale: clampShopNum(o.adsConeScale, 0.1, 2, fromCat?.adsConeScale ?? 1),
    hipfireConeScale: clampShopNum(
      o.hipfireConeScale,
      0.5,
      6,
      fromCat?.hipfireConeScale ?? 1
    ),
    magSize: clampShopNum(
      o.magSize,
      0,
      120,
      fromCat?.magSize ?? (kind === 'melee' ? 0 : 12)
    ),
    reserveAmmo: clampShopNum(
      o.reserveAmmo,
      0,
      400,
      fromCat?.reserveAmmo ?? (kind === 'melee' ? 0 : 48)
    ),
    reloadMs: clampShopNum(
      o.reloadMs,
      0,
      5000,
      fromCat?.reloadMs ?? (kind === 'melee' ? 0 : 1600)
    ),
    unlockMetric:
      typeof o.unlockMetric === 'string' && o.unlockMetric.trim()
        ? o.unlockMetric.trim()
        : CATALOG_WEAPONS.find((w) => w.id === catalogId)?.unlockMetric,
    unlockAmount: clampShopNum(
      o.unlockAmount,
      0,
      1_000_000,
      CATALOG_WEAPONS.find((w) => w.id === catalogId)?.unlockAmount ?? 0
    ),
    enabled: o.enabled !== false,
    modes: modes.length ? modes : ['horde', 'competitive'],
    sortOrder: clampShopNum(o.sortOrder, 0, 999, index),
  };
}

export function sanitizeShopPowerUp(raw: unknown): MapShopPowerUp | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<MapShopPowerUp>;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : '';
  if (!id) return null;
  const effectRaw = String(o.effect || id);
  const effect: MapShopPowerUp['effect'] =
    effectRaw === 'shield' ||
    effectRaw === 'speed' ||
    effectRaw === 'energy' ||
    effectRaw === 'super_jump' ||
    effectRaw === 'invisibility' ||
    effectRaw === 'double_jump' ||
    effectRaw === 'checkpoint' ||
    effectRaw === 'slow_trapper' ||
    effectRaw === 'heal'
      ? effectRaw
      : 'heal';
  const modesRaw = Array.isArray(o.modes) ? o.modes : ['horde', 'competitive'];
  const modes = modesRaw.filter(
    (m): m is 'horde' | 'competitive' | 'deathrun' =>
      m === 'horde' || m === 'competitive' || m === 'deathrun'
  );
  return {
    id,
    label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : id,
    description: typeof o.description === 'string' ? o.description : undefined,
    shopPrice: clampShopNum(o.shopPrice, 0, 99999, 100),
    effect,
    enabled: o.enabled !== false,
    modes: modes.length ? modes : ['horde', 'competitive'],
  };
}

export function sanitizeShopSkin(raw: unknown, index = 0): MapShopSkin | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<MapShopSkin>;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : `skin_${index}`;
  const textureUrl = typeof o.textureUrl === 'string' ? o.textureUrl.trim() : '';
  const design = o.design ? sanitizeWeaponSkinDesign(o.design) ?? undefined : undefined;
  if (!textureUrl && !design) return null;
  const modesRaw = Array.isArray(o.modes) ? o.modes : ['horde', 'competitive'];
  const modes = modesRaw.filter(
    (m): m is 'horde' | 'competitive' | 'deathrun' =>
      m === 'horde' || m === 'competitive' || m === 'deathrun'
  );
  return {
    id,
    label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : id,
    description: typeof o.description === 'string' ? o.description : undefined,
    shopPrice: clampShopNum(o.shopPrice, 0, 99999, 100),
    textureUrl,
    design,
    previewWeaponId: typeof o.previewWeaponId === 'string' ? o.previewWeaponId : undefined,
    enabled: o.enabled !== false,
    modes: modes.length ? modes : ['horde', 'competitive'],
    sortOrder: clampShopNum(o.sortOrder, 0, 999, index),
  };
}

/** Empty by default — authors upload textures in Buy Menu → Skins. */
export function defaultShopSkins(): MapShopSkin[] {
  return [];
}

export function ensureShopSettings(doc: MapDocument | null | undefined): MapShopSettings {
  const raw = doc?.shopSettings;
  const startingCredits = clampShopNum(raw?.startingCredits, 0, 999999, 500);
  const creditsPerKill = clampShopNum(raw?.creditsPerKill, 0, 9999, 50);
  const creditsPerWaveClear = clampShopNum(raw?.creditsPerWaveClear, 0, 9999, 100);
  // Unlike `items`/`skins` below, this used to also strip disabled entries
  // here — but ensureShopSettings() seeds BOTH runtime lookups (which
  // re-filter by `.enabled` themselves, see shopPowerUpsForMode) AND
  // map-shop-panel.tsx's editable state. Filtering here meant disabling a
  // power-up and saving made it vanish from the edit UI permanently, with
  // no checkbox left to re-enable it and no way to recreate it.
  const powerUps =
    raw?.powerUps && Array.isArray(raw.powerUps) && raw.powerUps.length > 0
      ? raw.powerUps.map(sanitizeShopPowerUp).filter((p): p is MapShopPowerUp => !!p)
      : defaultShopPowerUps();
  const skins = (
    raw?.skins && Array.isArray(raw.skins)
      ? raw.skins.map((s, i) => sanitizeShopSkin(s, i)).filter((s): s is MapShopSkin => !!s)
      : defaultShopSkins()
  ).sort((a, b) => a.sortOrder - b.sortOrder);

  if (raw?.items && Array.isArray(raw.items) && raw.items.length > 0) {
    const items = packShopEntries(raw.items)
      .map((it, i) => sanitizeShopItem(it, i))
      .filter((it): it is MapShopItem => !!it)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    if (items.length) {
      return { items, powerUps, skins, startingCredits, creditsPerKill, creditsPerWaveClear };
    }
  }
  // Seed from map weaponDef if present as an extra enabled item on top of defaults.
  const items = defaultShopItems();
  const wd = doc?.weaponDef ? packWeaponDef(doc.weaponDef) : undefined;
  if (wd && (wd.name || wd.model || wd.customModelUrl)) {
    const customId = 'map_weapon';
    if (!items.some((i) => i.id === customId)) {
      items.unshift({
        id: customId,
        label: wd.name || 'Map Weapon',
        description: 'Authored in Weapon Editor',
        kind: wd.kind === 'hitscan' ? 'hitscan' : 'melee',
        damage: clampShopNum(wd.damage, 1, 200, 25),
        range: clampShopNum(wd.range, 0.5, 40, 2.4),
        cooldownMs: clampShopNum(wd.cooldownMs, 50, 5000, 500),
        coneRadians: clampShopNum(wd.coneRadians, 0.02, 1.2, 0.5),
        shopPrice: clampShopNum(wd.shopPrice, 0, 99999, 0),
        modelUrl: wd.customModelUrl || undefined,
        catalogId: typeof wd.model === 'string' ? wd.model : undefined,
        textureUrl: typeof wd.textureUrl === 'string' ? wd.textureUrl : undefined,
        fireMode: wd.fireMode === 'auto' || wd.fireMode === 'bolt' ? wd.fireMode : 'semi',
        pellets: Math.max(1, Math.floor(clampShopNum(wd.bulletsPerShot, 1, 16, 1))),
        adsZoomFov: clampShopNum(wd.adsZoomFov, 0, 90, 0),
        adsConeScale: clampShopNum(wd.adsConeScale, 0.1, 2, 1),
        hipfireConeScale: clampShopNum(wd.hipfireConeScale, 0.5, 6, 1),
        enabled: true,
        modes: ['horde', 'competitive'],
        sortOrder: -1,
      });
    }
  }
  return { items, powerUps, skins, startingCredits, creditsPerKill, creditsPerWaveClear };
}

let shopItemExtras: () => MapShopItem[] = () => [];

export function setShopItemExtrasProvider(fn: () => MapShopItem[]) {
  shopItemExtras = fn;
}

/** Items enabled for a given match mode. */
export function shopItemsForMode(
  doc: MapDocument | null | undefined,
  mode: string
): MapShopItem[] {
  const base = resolveModeBase(mode);
  if (base !== 'horde' && base !== 'competitive' && base !== 'deathrun') return [];
  let fromMap = ensureShopSettings(doc).items.filter(
    (it) => it.enabled && it.modes.includes(base)
  );
  // Deathrun: maps authored before the weapon pack have no deathrun-tagged
  // items — fall back to the catalog defaults so the buy menu is never empty.
  // Must match DeathrunRoom's server-side fallback (shared/weapon-pack.ts).
  if (base === 'deathrun' && fromMap.length === 0) {
    fromMap = defaultShopItems().filter((it) => it.enabled && it.modes.includes('deathrun'));
  }
  const extras = shopItemExtras().filter(
    (it) =>
      it.enabled !== false &&
      (!it.modes?.length || (it.modes as string[]).includes(base) || (it.modes as string[]).includes(mode))
  );
  if (!extras.length) return fromMap;
  const seen = new Set(fromMap.map((it) => it.id));
  return [...fromMap, ...extras.filter((it) => !seen.has(it.id))];
}

export function parsePowerUpPool(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  const alias: Record<string, string> = { speed_boost: 'speed', slow_trap: 'slow_trapper' };
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((id) => alias[id] ?? id);
}

export function shopPowerUpsForMode(
  doc: MapDocument | null | undefined,
  mode: 'horde' | 'competitive' | 'deathrun'
): MapShopPowerUp[] {
  const list = (ensureShopSettings(doc).powerUps ?? defaultShopPowerUps()).filter(
    (p) => p.enabled && p.modes.includes(mode)
  );
  if (mode !== 'deathrun') return list;
  const pool = parsePowerUpPool(doc ? ensureCombatSettings(doc).powerUpPool : '');
  if (!pool.length) return [];
  const wanted = new Set(pool);
  return list.filter((p) => wanted.has(p.id));
}

export function shopSkinsForMode(
  doc: MapDocument | null | undefined,
  mode: 'horde' | 'competitive' | 'deathrun'
): MapShopSkin[] {
  return (ensureShopSettings(doc).skins ?? defaultShopSkins()).filter(
    (s) => s.enabled && s.modes.includes(mode)
  );
}

/** A named rectangle on the ground: centre x / z and its size. */
export interface MapArea {
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface MapDocument {
  version: 1;
  name: string;
  /**
   * Which game mode this map is authored for.
   * Older maps without this field are treated as deathrun.
   */
  gameMode?: KilrunMode;
  gridSize: number;
  layers: EditorLayer[];
  entities: EditorEntity[];
  environment?: MapEnvironment;
  /** Optional per-map 3rd-person camera / crosshair / player framing. */
  tpsView?: MapTpsView;
  /** Per-mode match settings (warmup, round/wave times, spawn caps). */
  modeSettings?: MapModeSettings;
  /** Global combat & physics overrides (movement, jump, slide, recoil, sway). */
  combatSettings?: Partial<CombatSettings>;
  /** The map's own game screen (HUD editor). */
  hudSettings?: HudSettings;
  /** Custom weapon definition authored in the Weapon Editor. */
  weaponDef?: Partial<MapWeaponDef>;
  /** Body-part selections saved in Model Studio. */
  boneGroups?: { id: string; label: string; bones: string[] }[];
  /** Per-model placement authored in Model Studio → Attach (key: model path). */
  weaponGrips?: Record<string, MapWeaponGrip>;
  /** Custom movement abilities authored in Player Model Studio → Moves tab. */
  customMoves?: CustomMoveDef[];
  /**
   * In-match buy menu (Horde / Competitive). When omitted, catalog defaults are used.
   * Adjust in Map Editor → Shop tab.
   */
  shopSettings?: Partial<MapShopSettings>;
  /**
   * Plugin JS bundled at Engine upload so the live game server (and website
   * Play Test) can run the same entity scripts / extra modes.
   */
  pluginRuntime?: MapPluginBundle[];
  /** Named places ("Warehouse", "Mid"), shown on the minimap. Editor metres. */
  areas?: MapArea[];
  meta?: { createdAt?: string; updatedAt?: string };
}

export function getMapGameMode(doc: MapDocument | null | undefined): KilrunMode {
  return normalizeKilrunMode(doc?.gameMode);
}

/**
 * The Deathrun map is the studio's reference for look & feel: camera (tpsView), HUD, combat feel,
 * character avatar, default weapon, weapon grips, shop and environment. Every other mode inherits
 * those from it unless its own map authored its own. Mode rules (modeSettings) are never inherited.
 * `force` = overwrite what the doc has (used for brand-new maps); default only fills what is missing.
 */
/** What a player sees and handles. Every other map takes these from the Deathrun map. */
const DEATHRUN_FEEL_FIELDS = ['tpsView', 'hudSettings', 'combatSettings', 'weaponDef', 'weaponGrips', 'customMoves'] as const;

/**
 * Make a map look and handle exactly like the Deathrun map: camera, HUD, movement settings,
 * default weapon, grips, moves and avatar all come from it, replacing whatever the map had
 * (a setting the Deathrun map leaves unset is unset here too). Mode rules stay the map's own;
 * shop and environment are only filled in when missing.
 */
export function applyDeathrunFeel(doc: MapDocument, base: MapDocument | null | undefined): MapDocument {
  if (!base) return doc;
  const out = inheritDeathrunDefaults(doc, base);
  const fields = out as unknown as Record<string, unknown>;
  for (const k of DEATHRUN_FEEL_FIELDS) {
    if (base[k] === undefined) delete fields[k];
    else fields[k] = JSON.parse(JSON.stringify(base[k]));
  }
  const avatar = base.entities?.find((e) => e.kind === 'player');
  if (avatar) {
    const layerId = out.layers?.[0]?.id ?? avatar.layerId;
    out.entities = [
      ...out.entities.filter((e) => e.kind !== 'player'),
      { ...(JSON.parse(JSON.stringify(avatar)) as typeof avatar), layerId },
    ];
  }
  return out;
}

export function inheritDeathrunDefaults(
  doc: MapDocument,
  base: MapDocument | null | undefined,
  opts: { force?: boolean; skipEnvironment?: boolean } = {}
): MapDocument {
  if (!base) return doc;
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const out: MapDocument = { ...doc };
  const fields = ['tpsView', 'hudSettings', 'combatSettings', 'weaponDef', 'shopSettings', 'weaponGrips'] as const;
  for (const k of fields) {
    if (base[k] !== undefined && (opts.force || out[k] === undefined)) (out as unknown as Record<string, unknown>)[k] = clone(base[k]);
  }
  if (!opts.skipEnvironment && base.environment && (opts.force || out.environment === undefined)) {
    out.environment = clone(base.environment);
  }
  const avatar = base.entities?.find((e) => e.kind === 'player');
  if (avatar && (opts.force || !out.entities.some((e) => e.kind === 'player'))) {
    // The avatar lives in an entity; file it under one of this map's own layers.
    const layerId = out.layers?.[0]?.id ?? avatar.layerId;
    out.entities = [...out.entities.filter((e) => e.kind !== 'player'), { ...clone(avatar), layerId }];
  }
  return out;
}

export const DEFAULT_ENVIRONMENT: MapEnvironment = {
  sky: 'cavern',
  skyColor: '#0a1220',
  fogColor: '#0c1830',
  fogDensity: 0.022,
  floor: 'grid',
  floorColor: '#1a2740',
  ambientIntensity: 0.55,
  sunIntensity: 1.15,
  sunColor: '#fff4e0',
  floorTextureScale: 40,
  gridVisible: true,
  voidColor: '#050810',
  voidFloorColor: '#0a2412',
  voidFloorOpacity: 0.9,
  voidFogColor: '#26c05d',
  voidFogDensity: 0.05,
  voidShadowIntensity: 1.1,
  voidShadowColor: '#65ffa9',
  voidDepth: 0,
};

export function defaultAnimation(): EntityAnimation {
  return {
    availableClips: [],
    trigger: 'none',
    radius: 2.5,
    loopActive: false,
    loopDefault: true,
    activatesEntityIds: [],
  };
}

export function defaultHazard(): EntityHazard {
  return {
    enabled: true,
    damage: 25,
    intervalMs: 500,
    instantKill: false,
    mode: 'always',
    activeMs: 1000,
    obstacleKind: 'damage',
  };
}

export function ensureHazard(ent: EditorEntity): EntityHazard {
  const base =
    ent.kind === 'hazard' && !ent.hazard
      ? defaultHazard()
      : ent.kind === 'trap' && !ent.hazard
        ? {
            enabled: true,
            damage: 40,
            intervalMs: 2000,
            instantKill: false,
            mode: 'timed' as const,
            activeMs: 900,
            obstacleKind: 'spike' as const,
          }
        : {
            enabled: false,
            damage: 25,
            intervalMs: 500,
            instantKill: false,
            mode: 'always' as const,
            activeMs: 1000,
            obstacleKind: 'damage' as const,
          };
  return {
    ...base,
    ...ent.hazard,
  };
}

export function defaultJumpPad(): EntityJumpPad {
  return { enabled: true, boost: 14 };
}

export function ensureJumpPad(ent: EditorEntity): EntityJumpPad {
  return {
    enabled: false,
    boost: 14,
    ...ent.jumpPad,
  };
}

export function defaultSurface(): EntitySurface {
  return { ice: false, conveyor: false, conveyorSpeed: 4 };
}

export function ensureSurface(ent: EditorEntity): EntitySurface {
  return { ...defaultSurface(), ...ent.surface };
}

export function defaultPlatformMotion(): EntityPlatformMotion {
  return {
    enabled: false,
    offset: [0, 0, 4],
    periodMs: 4000,
    phaseMs: 0,
  };
}

export function ensurePlatformMotion(ent: EditorEntity): EntityPlatformMotion {
  const d = defaultPlatformMotion();
  const m = ent.motion;
  return {
    enabled: !!m?.enabled,
    offset: [
      Number.isFinite(m?.offset?.[0]) ? m!.offset![0] : d.offset[0],
      Number.isFinite(m?.offset?.[1]) ? m!.offset![1] : d.offset[1],
      Number.isFinite(m?.offset?.[2]) ? m!.offset![2] : d.offset[2],
    ],
    periodMs: Math.max(500, Number(m?.periodMs) || d.periodMs),
    phaseMs: Math.max(0, Number(m?.phaseMs) || 0),
  };
}

/**
 * Resolve material for UI + collision export.
 * Default is SOLID: any prop/door/trap placed from the model library blocks
 * movement unless a mapper explicitly sets it to Walkthrough (or `solid:
 * false`). Only actual gameplay markers (finish pads, checkpoints, lights,
 * spawns, buttons, etc.) skip collision entirely — but those never reach
 * this function's fallback because they're filtered out earlier by
 * `isInvisibleMarkerKind` / `entityShowsGameplayMaterial` before pad export.
 */
export function resolveCollideMaterial(ent: EditorEntity): EntityCollideMaterial {
  if (ent.collideMaterial) return ent.collideMaterial;
  if (ent.solid === false) return 'walkthrough';
  // Player avatar entity is platform-wide config, not a physical map prop —
  // it must never be swept into Solid-prop tooling (mesh-collision baking,
  // pad export). The player's own capsule collision is handled separately.
  if (isPlatformPlayerKind(ent.kind)) return 'walkthrough';
  if (ent.surface?.ice) return 'ice';
  if (ent.surface?.conveyor) return 'solid';
  if (ent.solid === true) return 'solid';
  if (ent.kind === 'finish' || ent.kind === 'checkpoint' || ent.kind === 'jump_pad') return 'solid';
  return 'solid';
}

/** Patch entity fields when the Material dropdown changes. */
export function patchCollideMaterial(
  ent: EditorEntity,
  material: EntityCollideMaterial
): Partial<EditorEntity> {
  const surface = ensureSurface(ent);
  switch (material) {
    case 'walkthrough':
      return {
        collideMaterial: material,
        solid: false,
        surface: { ...surface, ice: false },
      };
    case 'ice':
      return {
        collideMaterial: material,
        solid: true,
        surface: { ...surface, ice: true },
      };
    case 'water':
    case 'sand':
    case 'solid':
      return {
        collideMaterial: material,
        solid: true,
        surface: { ...surface, ice: false },
      };
  }
}

export function defaultTeleport(): EntityTeleport {
  return { enabled: true, cooldownMs: 800 };
}

export function ensureTeleport(ent: EditorEntity): EntityTeleport {
  return {
    enabled: false,
    cooldownMs: 800,
    ...ent.teleport,
  };
}

/**
 * Real-time "this is configured but won't actually do anything" checks for
 * a single entity — surfaced inline in the Properties panel as it's edited,
 * not just at publish time (validateMapForPublish covers a different,
 * broader set of map-wide rules). Every case here is a setup that looks
 * correct in the editor and produces no visible symptom until someone
 * plays the map and notices the trap never hurts them / the button does
 * nothing / the platform never moves.
 */
export function getEntityWarnings(
  ent: EditorEntity,
  allEntities: EditorEntity[],
  /**
   * Ids that some entity listens to, precomputed. Pass this when warning on many
   * entities at once — without it the button check rescans every entity, which
   * makes a whole-map pass quadratic.
   */
  listenedIds?: ReadonlySet<string>
): string[] {
  const warnings: string[] = [];

  if (ent.kind === 'trap' || ent.kind === 'hazard') {
    const hz = ent.hazard;
    if (!hz || hz.enabled === false) {
      warnings.push(
        'Damage is disabled — this will not hurt players. Enable it below, or leave it off if this is meant as a decoration.'
      );
    }
  }

  if (ent.kind === 'jump_pad' && (!ent.jumpPad || ent.jumpPad.enabled === false)) {
    warnings.push('Jump pad is disabled — players will just stand on it instead of launching.');
  }

  if (ent.motion?.enabled) {
    const [ox, oy, oz] = ent.motion.offset;
    if (Math.abs(ox) < 0.01 && Math.abs(oy) < 0.01 && Math.abs(oz) < 0.01) {
      warnings.push(
        'Moving platform is enabled but Offset is (0, 0, 0) — it will not actually move. Set an Offset.'
      );
    }
  }

  if (ent.teleport?.enabled && !ent.teleport.targetEntityId) {
    warnings.push('Teleporter is enabled but has no destination set — touching it will do nothing.');
  }

  if (ent.animation?.trigger === 'signal' && !ent.animation.listenToEntityId) {
    warnings.push(
      'Trigger is "Signal from button" but nothing is wired to listen — this will never activate. Set "Listen to button / action" below.'
    );
  }

  if (ent.kind === 'button') {
    const anim = ent.animation;
    const hasTargets = (anim?.activatesEntityIds?.length ?? 0) > 0;
    const hasListeners = listenedIds
      ? listenedIds.has(ent.id)
      : allEntities.some((o) => o.animation?.listenToEntityId === ent.id);
    if (!hasTargets && !hasListeners) {
      warnings.push('This button doesn\'t activate anything yet — set "Activates trap / door" below.');
    }
  }

  if (ent.kind === 'door') {
    const anim = ent.animation;
    const trigger = anim?.trigger;
    const hasSelfTrigger = Boolean(trigger && trigger !== 'none');
    const hasListen = Boolean(anim?.listenToEntityId);
    const activatedBy = allEntities.some((o) =>
      (o.animation?.activatesEntityIds ?? []).includes(ent.id)
    );
    if (!hasSelfTrigger && !hasListen && !activatedBy) {
      warnings.push(
        'This door has no Trigger and no Button wired — it will stay closed. Set Trigger (Interact / Proximity) or wire a Button.'
      );
    }
  }

  return warnings;
}

/**
 * Warnings for every entity in one linear pass, for callers that need the whole
 * map at once (the outliner). Entities with no warnings are omitted.
 */
export function getAllEntityWarnings(allEntities: EditorEntity[]): Map<string, string[]> {
  const listenedIds = new Set<string>();
  for (const e of allEntities) {
    if (e.animation?.listenToEntityId) listenedIds.add(e.animation.listenToEntityId);
  }
  const out = new Map<string, string[]>();
  for (const e of allEntities) {
    const warnings = getEntityWarnings(e, allEntities, listenedIds);
    if (warnings.length) out.set(e.id, warnings);
  }
  return out;
}

/**
 * Clear teleport targets / button-trap wiring that point at ids no longer in
 * the map. Without this, deleting an entity that's referenced by a
 * teleporter's target or a button's activatesEntityIds/listenToEntityId
 * leaves the reference dangling — the teleporter silently stops working
 * (mapDocToSimTeleports drops it with no author-visible warning) or a
 * duplicated button/trap pair keeps pointing at the original instead of its
 * new sibling. Call with the ids being removed right before/after filtering
 * `doc.entities`.
 */
export function scrubDanglingReferences(
  entities: EditorEntity[],
  removedIds: ReadonlySet<string>
): EditorEntity[] {
  if (removedIds.size === 0) return entities;
  return entities.map((e) => {
    let next = e;
    if (e.teleport?.targetEntityId && removedIds.has(e.teleport.targetEntityId)) {
      next = { ...next, teleport: { ...next.teleport!, targetEntityId: undefined } };
    }
    if (e.pushBlock?.railEntityId && removedIds.has(e.pushBlock.railEntityId)) {
      next = { ...next, pushBlock: { ...next.pushBlock!, railEntityId: undefined } };
    }
    if (e.animation) {
      const listenDangling =
        e.animation.listenToEntityId && removedIds.has(e.animation.listenToEntityId);
      const activates = e.animation.activatesEntityIds;
      const filteredActivates = activates?.filter((id) => !removedIds.has(id));
      const activatesChanged =
        !!activates && !!filteredActivates && filteredActivates.length !== activates.length;
      if (listenDangling || activatesChanged) {
        next = {
          ...next,
          animation: {
            ...next.animation!,
            ...(listenDangling ? { listenToEntityId: undefined } : {}),
            ...(activatesChanged ? { activatesEntityIds: filteredActivates } : {}),
          },
        };
      }
    }
    return next;
  });
}

/** Whether this entity should export as a standable / jump-pad platform. */
export function entityExportsAsPlatform(ent: EditorEntity): boolean {
  if (ent.visible === false) return false;
  // Checkpoints are editor-only gizmos (INVISIBLE_MARKER_KINDS) but MUST
  // export as standable pads — DeathrunRoom / Play Test save respawn on
  // pad.kind === 'checkpoint'.
  if (isInvisibleMarkerKind(ent.kind) && ent.kind !== 'checkpoint') return false;
  if (
    ent.kind === 'light' ||
    ent.kind === 'button' ||
    ent.kind === 'hazard' ||
    ent.kind === 'trap' ||
    ent.kind === 'action' ||
    ent.kind === 'red_zone' ||
    ent.kind === 'spinner' ||
    ent.kind === 'push_rail' ||
    ent.kind === 'push_block' ||
    ent.kind === 'control_point' ||
    ent.kind === 'ctf_flag' ||
    ent.kind === 'trigger_zone'
  ) {
    return false;
  }
  // Door used to be force-excluded here no matter what Material was picked
  // in Properties, so choosing "Solid" for a door silently did nothing —
  // the player always walked straight through it. Doors now follow the same
  // Material rules as every other kind below (Solid = blocks, Walkthrough =
  // open). A Solid door wired to a Button (activatesEntityIds) is tagged
  // doorControlled in mapDocToSimPlatforms — the server toggles its
  // PlatformState.open flag while armed and skips collision for it, so it
  // actually opens for movement, not just visually. An unwired Solid door
  // has no such toggle and simply blocks, as before.
  // Explicit walkthrough never collides.
  if (ent.collideMaterial === 'walkthrough' || ent.solid === false) return false;
  // Finish / revive / health floors / jump pads are standable trigger volumes.
  if (
    ent.kind === 'finish' ||
    ent.kind === 'revive_pad' ||
    ent.kind === 'health_floor' ||
    ent.kind === 'jump_pad'
  ) {
    return true;
  }
  // Jump pads / ice / conveyor / water / sand always export (need a pad).
  if (ent.jumpPad?.enabled) return true;
  if (ent.collideMaterial === 'ice' || ent.collideMaterial === 'water' || ent.collideMaterial === 'sand')
    return true;
  if (ent.surface?.ice || ent.surface?.conveyor) return true;
  if (ent.teleport?.enabled) return true;
  // Explicit authoring wins over name heuristics.
  if (ent.collideMaterial === 'solid' || ent.solid === true) return true;
  if (ent.kind === 'checkpoint') return true;
  if (ent.model?.includes('floor')) return true;
  if (ent.model?.startsWith('platform')) return true;
  // Stairs / walls marked solid by name heuristic when model suggests walkable geometry.
  if (ent.model?.includes('stair') || ent.model?.includes('ramp')) return true;
  // Default: every visible mesh is solid until Properties says otherwise.
  // All non-solid kinds (light/button/hazard/trap/action/red_zone/spinner/
  // push_rail/push_block) and the explicit walkthrough case are already
  // filtered out above, so anything still here is an ordinary placed prop.
  return true;
}

/** Whether the Solid FX inspector should open for this entity. */
export function entityShowsSolidFx(ent: EditorEntity): boolean {
  if (isPlatformPlayerKind(ent.kind)) return false;
  if (ent.kind === 'light' || ent.kind === 'button' || ent.kind === 'action') return false;
  if (isInvisibleMarkerKind(ent.kind)) return false;
  if (ent.kind === 'start' || ent.kind === 'finish' || ent.kind === 'checkpoint') return false;
  if (typeof ent.kind === 'string' && ent.kind.startsWith('spawn')) return false;
  return entityExportsAsPlatform(ent) || isHammerSolidEntity(ent);
}

/** Props that can take a reaction material (same set that can carry Solid FX). */
export function entityShowsReactive(ent: EditorEntity): boolean {
  return entityShowsSolidFx(ent);
}

export function ensureReactive(input?: Partial<ReactiveConfig> | EditorEntity | null): ReactiveConfig {
  if (input && typeof input === 'object' && 'kind' in input && 'position' in input) {
    return ensureReactiveShared((input as EditorEntity).reactive);
  }
  return ensureReactiveShared(input as Partial<ReactiveConfig> | null | undefined);
}

export function defaultSolidFx(): SolidFxConfig {
  return defaultSolidFxShared();
}

export function ensureSolidFx(
  input?: Partial<SolidFxConfig> | EditorEntity | null
): SolidFxConfig {
  if (input && typeof input === 'object' && 'kind' in input && 'id' in input) {
    return ensureSolidFxShared((input as EditorEntity).solidFx);
  }
  return ensureSolidFxShared(input as Partial<SolidFxConfig> | null | undefined);
}

/** Human-readable label for an entity kind (editor UI). */
export function entityKindLabel(kind: EditorEntityKind): string {
  switch (kind) {
    case 'prop':
      return 'Prop';
    case 'start':
      return 'Runner Spawn';
    case 'finish':
      return 'Finish';
    case 'trap':
      return 'Trap';
    case 'hazard':
      return 'Death';
    case 'light':
      return 'Light';
    case 'player':
      return 'Player avatar';
    case 'button':
      return 'Button';
    case 'door':
      return 'Door';
    case 'jump_pad':
      return 'Jump pad';
    case 'action':
      return 'Action';
    case 'spawn_runner':
      return 'Runner Spawn';
    case 'spawn_trapper':
      return 'Trapper Spawn';
    case 'checkpoint':
      return 'Checkpoint';
    case 'group':
      return 'Group';
    case 'spawn_monster':
      return 'Enemy Spawn';
    case 'red_zone':
      return 'Death';
    case 'revive_pad':
      return 'Revive pad';
    case 'health_floor':
      return 'Health floor';
    case 'wave_anchor':
      return 'Wave anchor';
    case 'spawn_team_a':
      return 'Player A Spawn';
    case 'spawn_team_b':
      return 'Player B Spawn';
    case 'spawn_team_c':
      return 'Player C Spawn';
    case 'spinner':
      return 'Rotating hazard';
    case 'push_rail':
      return 'Push rail';
    case 'push_block':
      return 'Push block';
    case 'control_point':
      return 'Control point';
    case 'ctf_flag':
      return 'CTF flag';
    case 'trigger_zone':
      return 'Trigger zone';
    default:
      return kind;
  }
}

/** Short hint under the Kind dropdown — what this entity actually does. */
export function entityKindHint(kind: EditorEntityKind): string | null {
  switch (kind) {
    case 'player':
      return 'Platform-wide player look (model + animations). Open Player Model — this is not a spawn point and is not placed on the map.';
    case 'start':
    case 'spawn_runner':
      return 'Spawn marker only (where runners appear). Does not change the player model — use Player Model for that.';
    case 'spawn_trapper':
      return 'Invisible Trapper spawn marker for Deathrun. No model upload — spawn point only.';
    case 'spawn_team_a':
      return 'Invisible Team A / Player A spawn marker. Spawn point only — no model upload.';
    case 'spawn_team_b':
      return 'Invisible Team B / Player B spawn marker. Spawn point only — no model upload.';
    case 'spawn_team_c':
      return 'Invisible Team C / Player C spawn marker (Battle Royale). Place 2 per team, spread around the arena edge.';
    case 'spawn_monster':
      return 'Enemy spawn for Horde — set type, level, model, HP / damage in Enemy Editor.';
    case 'prop':
      return 'Floors / walls / stairs / decoration. Set Material (Solid / Water / Sand / Ice / Walkthrough) for collision.';
    case 'finish':
      return 'Touch to clear the course. Invisible marker unless you assign a model.';
    case 'checkpoint':
      return 'Invisible soft-respawn marker if you fall into the void.';
    case 'hazard':
    case 'red_zone':
    case 'trap':
      return 'Damages or kills on touch (see Interaction / Death).';
    case 'spinner':
      return 'Rotating damaging material — set spin speed, shape / model, and damage.';
    case 'button':
      return 'Press Use / E nearby to trigger linked doors or traps.';
    case 'door':
      return 'Animated door / gate. Wire a Button or set Animation trigger.';
    case 'jump_pad':
      return 'Launches the player upward. Place on a floor surface.';
    case 'action':
      return 'Invisible trigger volume for scripted actions / signals.';
    case 'light':
      return 'Map light — pick Point / Spot / Flashlight / Beam and tune cone / distance.';
    case 'push_rail':
      return 'Competitive payload rail from Team A end → Team B end. Place a Push Block on it.';
    case 'push_block':
      return 'Pushable payload — teams shove it toward their end of the rail to win the round.';
    case 'control_point':
      return 'King of the Hill zone — a team alone inside captures it, then scores points while it holds it. Set a Hill score limit in Settings.';
    case 'ctf_flag':
      return 'Capture the Flag — one flag per team. Enemies carry it away; bring it to your own flag (while it is home) to score. Set a Flag capture limit in Settings.';
    case 'trigger_zone':
      return 'Box that heals, hurts, gives shield or energy, boosts speed or jump, or shows a message to whoever stands in it. Works in every mode.';
    default:
      return null;
  }
}

/**
 * Simplified entity palette for the Entities toolbar — mode-specific markers & gameplay.
 * Props / floors still come from the Assets brush, not this list.
 */
export function entityKindsForMode(mode: KilrunMode): EditorEntityKind[] {
  const base = resolveModeBase(mode);
  if (base === 'horde') {
    return [
      'start',
      'spawn_monster',
      'hazard',
      'spinner',
      'light',
      'door',
      'red_zone',
      'revive_pad',
      'health_floor',
      'trigger_zone',
      'player',
    ];
  }
  if (mode === 'battleroyale') {
    return [
      'spawn_team_a',
      'spawn_team_b',
      'spawn_team_c',
      'hazard',
      'spinner',
      'light',
      'door',
      'jump_pad',
      'trigger_zone',
      'player',
    ];
  }
  if (base === 'competitive') {
    return [
      'spawn_team_a',
      'spawn_team_b',
      'spawn_team_c',
      'push_rail',
      'push_block',
      'control_point',
      'ctf_flag',
      'hazard',
      'spinner',
      'light',
      'door',
      'trigger_zone',
      'player',
    ];
  }
  return [
    'start',
    'spawn_trapper',
    'finish',
    'button',
    'trap',
    'hazard',
    'spinner',
    'door',
    'jump_pad',
    'action',
    'light',
    'checkpoint',
    'trigger_zone',
    'player',
  ];
}

/** Kinds that place as invisible markers (no GLB) — editor shows a flag/cone only. */
export function isMarkerEntityKind(kind: EditorEntityKind): boolean {
  return (
    isInvisibleMarkerKind(kind) ||
    kind === 'finish' ||
    kind === 'light' ||
    kind === 'jump_pad' ||
    kind === 'button' ||
    kind === 'door' ||
    kind === 'hazard' ||
    kind === 'trap' ||
    kind === 'red_zone' ||
    kind === 'revive_pad' ||
    kind === 'health_floor'
  );
}

// Monotonic per-session counter appended to every generated id. Math.random()
// alone (~41 bits) has non-zero collision odds over a long editing session,
// and an id collision corrupts selection/transform targeting and
// scrubDanglingReferences — the counter makes every id generated within this
// browser session unique by construction, no matter how long the session runs.
let idCounter = 0;
export function generateId(prefix = 'ent'): string {
  idCounter = (idCounter + 1) % Number.MAX_SAFE_INTEGER;
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${idCounter.toString(36)}`;
}

export function snapToGrid(v: number, grid: number): number {
  if (grid <= 0) return v;
  return Math.round(v / grid) * grid;
}

/** World AABB size = collisionSize (or unit cube) × scale. */
export function entityWorldSize(
  collisionSize: [number, number, number] | undefined,
  scale: [number, number, number]
): [number, number, number] {
  const base = collisionSize ?? [1, 1, 1];
  return [
    Math.max(1e-6, Math.abs(base[0] * scale[0])),
    Math.max(1e-6, Math.abs(base[1] * scale[1])),
    Math.max(1e-6, Math.abs(base[2] * scale[2])),
  ];
}

/**
 * Snap each scale axis so world size (base × scale) lands on exact grid multiples.
 * Returns a new scale tuple; never collapses an axis below one grid cell.
 */
export function snapScaleToGrid(
  scale: [number, number, number],
  base: [number, number, number],
  grid: number
): [number, number, number] {
  if (grid <= 0) return [...scale] as [number, number, number];
  const axis = (s: number, b: number) => {
    const sign = s < 0 ? -1 : 1;
    const baseAbs = Math.max(1e-6, Math.abs(b));
    const world = Math.abs(s) * baseAbs;
    let snapped = snapToGrid(world, grid);
    if (snapped < grid * 0.5) snapped = grid;
    return sign * (snapped / baseAbs);
  };
  return [axis(scale[0], base[0]), axis(scale[1], base[1]), axis(scale[2], base[2])];
}

/**
 * Snap position so XZ edges and Y feet sit on grid lines (bottom-aligned solids).
 */
export function snapPoseToGridEdges(
  position: [number, number, number],
  worldSize: [number, number, number],
  grid: number
): [number, number, number] {
  if (grid <= 0) return [...position] as [number, number, number];
  return [
    snapToGrid(position[0] - worldSize[0] / 2, grid) + worldSize[0] / 2,
    snapToGrid(position[1], grid),
    snapToGrid(position[2] - worldSize[2] / 2, grid) + worldSize[2] / 2,
  ];
}

/**
 * Axis-aligned footprint after yaw (degrees). At 90°/270° local X/Z swap.
 * Used so Shift-grid edge snap stays correct for rotated Hammer solids.
 */
export function yawAlignedSize(
  localSize: [number, number, number],
  yawDeg: number
): [number, number, number] {
  const yaw = ((Math.round(yawDeg / 90) * 90) % 360 + 360) % 360;
  if (yaw === 90 || yaw === 270) {
    return [localSize[2], localSize[1], localSize[0]];
  }
  return [localSize[0], localSize[1], localSize[2]];
}

/**
 * Position offset so scale grows from one side (opposite face stays put).
 * Y defaults to 0 for bottom-aligned props (feet stay, grow upward).
 */
export function scaleFromSideOffset(
  oldScale: [number, number, number],
  newScale: [number, number, number],
  base: [number, number, number],
  opts?: { compensateY?: boolean }
): [number, number, number] {
  const compensateY = opts?.compensateY === true;
  return [
    (base[0] * (newScale[0] - oldScale[0])) / 2,
    compensateY ? (base[1] * (newScale[1] - oldScale[1])) / 2 : 0,
    (base[2] * (newScale[2] - oldScale[2])) / 2,
  ];
}

export function createEmptyMap(
  name = 'Untitled Map',
  gameMode: KilrunMode = 'deathrun'
): MapDocument {
  const mode = normalizeKilrunMode(gameMode);
  const base = resolveModeBase(mode);
  const doc =
    base === 'horde'
      ? createEmptyHordeMap(name)
      : mode === 'battleroyale'
        ? createEmptyBattleRoyaleMap(name)
      : base === 'competitive'
        ? createEmptyCompetitiveMap(name)
        : createEmptyDeathrunMap(name);
  doc.gameMode = mode;
  return doc;
}

function baseLayers() {
  const floorId = generateId('layer');
  const propsId = generateId('layer');
  const spawnsId = generateId('layer');
  return {
    floorId,
    propsId,
    spawnsId,
    layers: [
      { id: floorId, name: 'Floor', visible: true, locked: false, order: 0 },
      { id: propsId, name: 'Props', visible: true, locked: false, order: 1 },
      { id: spawnsId, name: 'Spawns', visible: true, locked: false, order: 2 },
    ] as EditorLayer[],
  };
}

function createEmptyDeathrunMap(name: string): MapDocument {
  const { floorId, spawnsId, layers } = baseLayers();
  const now = new Date().toISOString();
  // Every spawn and the finish stand on a floor; the two 2 m gaps are an ordinary jump.
  return {
    version: 1,
    name,
    gameMode: 'deathrun',
    gridSize: 1,
    environment: { ...DEFAULT_ENVIRONMENT },
    layers,
    entities: [
      {
        id: generateId(),
        name: 'Start Floor',
        kind: 'prop',
        model: 'floor-square',
        layerId: floorId,
        position: [0, 0, 1],
        rotation: [0, 0, 0],
        scale: [6, 1, 8],
        color: '#3d5a80',
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Course Floor',
        kind: 'prop',
        model: 'floor-square',
        layerId: floorId,
        position: [0, 0, 10],
        rotation: [0, 0, 0],
        scale: [4, 1, 6],
        color: '#3d5a80',
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'End Floor',
        kind: 'prop',
        model: 'floor-square',
        layerId: floorId,
        position: [0, 0, 19],
        rotation: [0, 0, 0],
        scale: [6, 1, 8],
        color: '#3d5a80',
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Trapper Floor',
        kind: 'prop',
        model: 'floor-square',
        layerId: floorId,
        position: [6, 0, 10],
        rotation: [0, 0, 0],
        scale: [3, 1, 3],
        color: '#7f1d1d',
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Runner Spawn 1',
        kind: 'start',
        layerId: spawnsId,
        position: [0, 0, 2],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#22c55e',
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Finish',
        kind: 'finish',
        layerId: spawnsId,
        position: [0, 0, 20],
        rotation: [0, 0, 0],
        scale: [2.2, 1, 2.2],
        color: '#fbbf24',
        solid: true,
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Trapper Spawn',
        kind: 'spawn_trapper',
        layerId: spawnsId,
        position: [6, 0, 10],
        rotation: [0, 180, 0],
        scale: [1, 1, 1],
        color: '#ef4444',
        animation: defaultAnimation(),
      },
    ],
    modeSettings: {
      deathrun: { ...DEFAULT_DEATHRUN_SETTINGS },
    },
    meta: { createdAt: now, updatedAt: now },
  };
}

function createEmptyHordeMap(name: string): MapDocument {
  const { floorId, spawnsId, layers } = baseLayers();
  const now = new Date().toISOString();
  const arena: EditorEntity = {
    id: generateId(),
    name: 'Arena Floor',
    kind: 'prop',
    model: 'floor-square',
    layerId: floorId,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [6, 1, 6],
    color: '#3d5a80',
    solid: true,
    animation: defaultAnimation(),
  };
  const playerSpawns: EditorEntity[] = [
    [-2, 0, -2],
    [2, 0, -2],
    [-2, 0, 2],
    [2, 0, 2],
  ].map((pos, i) => ({
    id: generateId(),
    name: `Player Spawn ${i + 1}`,
    kind: 'start' as const,
    layerId: spawnsId,
    position: pos as [number, number, number],
    rotation: [0, 0, 0] as [number, number, number],
    scale: [1, 1, 1] as [number, number, number],
    color: '#22c55e',
    animation: defaultAnimation(),
  }));
  return {
    version: 1,
    name,
    gameMode: 'horde',
    gridSize: 1,
    environment: {
      ...DEFAULT_ENVIRONMENT,
      sky: 'void',
      skyColor: '#12080c',
      fogColor: '#1a0a10',
      floorColor: '#2a1520',
    },
    layers,
    entities: [
      arena,
      ...playerSpawns,
      {
        id: generateId(),
        name: 'Enemy Spawn N',
        kind: 'spawn_monster',
        layerId: spawnsId,
        position: [0, 0, 10],
        rotation: [0, 180, 0],
        scale: [1, 1, 1],
        color: '#f43f5e',
        monsterSpawn: defaultMonsterSpawn(),
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Enemy Spawn S',
        kind: 'spawn_monster',
        layerId: spawnsId,
        position: [0, 0, -10],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#f43f5e',
        monsterSpawn: { ...defaultMonsterSpawn(), waveMin: 1, countPerWave: 2 },
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Health Floor',
        kind: 'health_floor',
        model: 'floor-square',
        layerId: floorId,
        position: [6, 0, 0],
        rotation: [0, 0, 0],
        scale: [1.5, 1, 1.5],
        color: '#34d399',
        solid: true,
        healthFloor: defaultHealthFloor(),
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Death Zone',
        kind: 'red_zone',
        layerId: spawnsId,
        position: [-6, 0, 0],
        rotation: [0, 0, 0],
        scale: [2, 1, 2],
        color: '#ef4444',
        redZone: defaultRedZone(),
        animation: defaultAnimation(),
      },
    ],
    modeSettings: {
      horde: { ...DEFAULT_HORDE_SETTINGS },
    },
    meta: { createdAt: now, updatedAt: now },
  };
}

/** 2v2v2 arena: three spawn pairs around a large floor with cover and a centre building. */
function createEmptyBattleRoyaleMap(name: string): MapDocument {
  const doc = createEmptyCompetitiveMap(name);
  const spawnsId = doc.layers.find((l) => /spawn/i.test(l.name))?.id ?? doc.entities[0]!.layerId;
  const floorId = doc.layers.find((l) => /floor/i.test(l.name))?.id ?? spawnsId;
  doc.entities = doc.entities.filter((e) => e.kind !== 'spawn_team_a' && e.kind !== 'spawn_team_b');
  const floor = doc.entities.find((e) => e.name === 'Arena Floor');
  if (floor) floor.scale = [36, 1, 36];
  const spawn = (team: 'a' | 'b' | 'c', index: number, pos: [number, number, number]): EditorEntity => ({
    id: generateId(),
    name: `Player ${team.toUpperCase()} Spawn ${index}`,
    kind: team === 'a' ? 'spawn_team_a' : team === 'b' ? 'spawn_team_b' : 'spawn_team_c',
    layerId: spawnsId,
    position: pos,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: team === 'a' ? '#38bdf8' : team === 'b' ? '#ef4444' : '#22c55e',
    animation: defaultAnimation(),
  });
  const cover = (n: number, pos: [number, number, number], scale: [number, number, number]): EditorEntity => ({
    id: generateId(),
    name: `Cover ${n}`,
    kind: 'prop',
    model: 'wall',
    layerId: floorId,
    position: pos,
    rotation: [0, 0, 0],
    scale,
    color: '#475569',
    solid: true,
    animation: defaultAnimation(),
  });
  doc.entities.push(
    // Team A — north, Team B — south-west, Team C — south-east (120° apart).
    spawn('a', 1, [-2, 0, -15]),
    spawn('a', 2, [2, 0, -15]),
    spawn('b', 1, [-15, 0, 10]),
    spawn('b', 2, [-12, 0, 13]),
    spawn('c', 1, [12, 0, 13]),
    spawn('c', 2, [15, 0, 10]),
    cover(1, [0, 0.5, 0], [6, 1.6, 0.6]),
    cover(2, [0, 0.5, 0], [0.6, 1.6, 6]),
    cover(3, [-8, 0.5, -4], [3, 1.2, 0.5]),
    cover(4, [8, 0.5, -4], [3, 1.2, 0.5]),
    cover(5, [0, 0.5, 9], [3, 1.2, 0.5])
  );
  doc.gameMode = 'battleroyale';
  doc.modeSettings = { battleroyale: { ...DEFAULT_BATTLEROYALE_SETTINGS } };
  return doc;
}

function createEmptyCompetitiveMap(name: string): MapDocument {
  const { floorId, spawnsId, layers } = baseLayers();
  const now = new Date().toISOString();
  const mkTeamSpawn = (
    team: 'a' | 'b',
    index: number,
    pos: [number, number, number]
  ): EditorEntity => ({
    id: generateId(),
    name: `Player ${team.toUpperCase()} Spawn ${index}`,
    kind: team === 'a' ? 'spawn_team_a' : 'spawn_team_b',
    layerId: spawnsId,
    position: pos,
    rotation: [0, team === 'a' ? 0 : 180, 0],
    scale: [1, 1, 1],
    color: team === 'a' ? '#38bdf8' : '#ef4444',
    animation: defaultAnimation(),
  });
  return {
    version: 1,
    name,
    gameMode: 'competitive',
    gridSize: 1,
    environment: {
      ...DEFAULT_ENVIRONMENT,
      sky: 'dusk',
      skyColor: '#0c1220',
      fogColor: '#101828',
      floorColor: '#1e293b',
    },
    layers,
    entities: [
      {
        id: generateId(),
        name: 'Arena Floor',
        kind: 'prop',
        model: 'floor-square',
        layerId: floorId,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [8, 1, 10],
        color: '#334155',
        solid: true,
        animation: defaultAnimation(),
      },
      {
        id: generateId(),
        name: 'Mid Cover',
        kind: 'prop',
        model: 'wall',
        layerId: floorId,
        position: [0, 0.5, 0],
        rotation: [0, 0, 0],
        scale: [2, 1.2, 0.4],
        color: '#475569',
        solid: true,
        animation: defaultAnimation(),
      },
      mkTeamSpawn('a', 1, [-4, 0, -6]),
      mkTeamSpawn('a', 2, [-2, 0, -6]),
      mkTeamSpawn('a', 3, [2, 0, -6]),
      mkTeamSpawn('a', 4, [4, 0, -6]),
      mkTeamSpawn('b', 1, [-4, 0, 6]),
      mkTeamSpawn('b', 2, [-2, 0, 6]),
      mkTeamSpawn('b', 3, [2, 0, 6]),
      mkTeamSpawn('b', 4, [4, 0, 6]),
    ],
    modeSettings: {
      competitive: { ...DEFAULT_COMPETITIVE_SETTINGS },
    },
    meta: { createdAt: now, updatedAt: now },
  };
}

export function cloneEntity(ent: EditorEntity): EditorEntity {
  return {
    ...ent,
    id: generateId(),
    name: `${ent.name} Copy`,
    position: [ent.position[0] + 1, ent.position[1], ent.position[2] + 1],
    // rotation/scale are the two most frequently gizmo-dragged fields —
    // conspicuously missing from the aliasing fixes below despite riding
    // through the same `...ent` spread; dragging a duplicate's gizmo was
    // silently mutating the original's rotation/scale array in place.
    rotation: [...ent.rotation] as [number, number, number],
    scale: [...ent.scale] as [number, number, number],
    animation: ent.animation
      ? {
          ...ent.animation,
          availableClips: [...ent.animation.availableClips],
          activatesEntityIds: [...(ent.animation.activatesEntityIds ?? [])],
        }
      : undefined,
    playerAnims: ent.playerAnims ? { ...ent.playerAnims } : undefined,
    playerSkins: ent.playerSkins
      ? ent.playerSkins.map((a) => ({
          ...a,
          shape: a.shape ? { ...a.shape } : undefined,
          material: a.material ? { ...a.material } : undefined,
          weapon: a.weapon
            ? {
                ...a.weapon,
                muzzleOffset: a.weapon.muzzleOffset
                  ? ([...a.weapon.muzzleOffset] as [number, number, number])
                  : undefined,
              }
            : undefined,
          sculpt: a.sculpt
            ? { positions: [...a.sculpt.positions], count: a.sculpt.count }
            : undefined,
          bonded: a.bonded
            ? a.bonded.map((b) => ({
                ...b,
                shape: b.shape ? { ...b.shape } : undefined,
                material: b.material ? { ...b.material } : undefined,
                sculpt: b.sculpt
                  ? { positions: [...b.sculpt.positions], count: b.sculpt.count }
                  : undefined,
                position: [...b.position] as [number, number, number],
                rotation: [...b.rotation] as [number, number, number],
                scale: [...b.scale] as [number, number, number],
              }))
            : undefined,
          position: [...a.position] as [number, number, number],
          rotation: [...a.rotation] as [number, number, number],
          scale: [...a.scale] as [number, number, number],
        }))
      : undefined,
    playerMeshEdits: ent.playerMeshEdits
      ? {
          meshColors: ent.playerMeshEdits.meshColors
            ? { ...ent.playerMeshEdits.meshColors }
            : undefined,
          meshScales: ent.playerMeshEdits.meshScales
            ? { ...ent.playerMeshEdits.meshScales }
            : undefined,
          boneScales: ent.playerMeshEdits.boneScales
            ? { ...ent.playerMeshEdits.boneScales }
            : undefined,
        }
      : undefined,
    playerExtraBones: ent.playerExtraBones
      ? ent.playerExtraBones.map((b) => ({
          ...b,
          position: [...b.position] as [number, number, number],
        }))
      : undefined,
    playerAuthoredClips: ent.playerAuthoredClips
      ? ent.playerAuthoredClips.map((c) => ({
          ...c,
          tracks: c.tracks.map((t) => ({
            ...t,
            times: [...t.times],
            values: [...t.values],
          })),
        }))
      : undefined,
    hazard: ent.hazard ? { ...ent.hazard } : undefined,
    jumpPad: ent.jumpPad ? { ...ent.jumpPad } : undefined,
    surface: ent.surface ? { ...ent.surface } : undefined,
    teleport: ent.teleport ? { ...ent.teleport } : undefined,
    light: ent.light ? { ...ent.light } : undefined,
    monsterSpawn: ent.monsterSpawn ? { ...ent.monsterSpawn } : undefined,
    redZone: ent.redZone ? { ...ent.redZone } : undefined,
    revive: ent.revive ? { ...ent.revive } : undefined,
    healthFloor: ent.healthFloor ? { ...ent.healthFloor } : undefined,
    waveAnchor: ent.waveAnchor ? { ...ent.waveAnchor } : undefined,
    // These were previously left as shallow spread (via `...ent` above),
    // aliasing the same nested array/object references between the original
    // and the clone — editing one in place (a common three.js/pad-editing
    // pattern) would silently corrupt the other.
    spinHazard: ent.spinHazard ? { ...ent.spinHazard, size: [...ent.spinHazard.size] as [number, number, number] } : undefined,
    pushRail: ent.pushRail ? { ...ent.pushRail } : undefined,
    pushBlock: ent.pushBlock ? { ...ent.pushBlock } : undefined,
    interact: ent.interact ? { ...ent.interact } : undefined,
    motion: ent.motion ? { ...ent.motion, offset: [...ent.motion.offset] as [number, number, number] } : undefined,
    csgPads: ent.csgPads ? ent.csgPads.map((p) => ({ ...p })) : undefined,
    csgSources: ent.csgSources ? ent.csgSources.map((s) => structuredClone(s)) : undefined,
    meshCollisionPads: ent.meshCollisionPads ? ent.meshCollisionPads.map((p) => ({ ...p })) : undefined,
    collisionSize: ent.collisionSize ? ([...ent.collisionSize] as [number, number, number]) : undefined,
    textureRepeat: ent.textureRepeat ? ([...ent.textureRepeat] as [number, number]) : undefined,
    textureOffset: ent.textureOffset ? ([...ent.textureOffset] as [number, number]) : undefined,
    solidFx: ent.solidFx ? { ...ent.solidFx } : undefined,
    ink: ent.ink ? { ...ent.ink } : undefined,
    reactive: ent.reactive ? { ...ent.reactive } : undefined,
  };
}

export function ensureEnvironment(doc: MapDocument): MapEnvironment {
  return { ...DEFAULT_ENVIRONMENT, ...doc.environment };
}

export function ensureAnimation(ent: EditorEntity): EntityAnimation {
  return { ...defaultAnimation(), ...ent.animation, availableClips: ent.animation?.availableClips ?? [] };
}
