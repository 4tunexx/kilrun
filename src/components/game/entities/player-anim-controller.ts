/**
 * Drives the player avatar's skeleton for both the live match and Play Test:
 *
 *  - one full-body take from the slot bindings (see player-anim-select.ts),
 *  - an arms/torso override layered on top (weapon hold, reload, stab),
 *  - the held weapon's transform, so it stays in the hand through every take.
 */
import * as THREE from 'three';
import { INSPECT_RATE } from '../tps/inspect-camera';
import { weaponBounds } from './muzzle';
import { Eyelids, LifeMotion } from './character-life';
import {
  BLADE_HOLD_AT_MS,
  BLADE_SETTLE_MS,
  BLADE_SPIN_RATE,
  FLOURISH_MS,
  INSPECT_MS,
  classifyWeapon,
  flourishPose,
  heldSpinPose,
  inspectMove,
  pivotPoint,
  type WeaponClass,
} from './weapon-moves';
import type { ArmPart, ArmPose, WeaponMoveKind, WeaponMoves } from '../editor/map-document';
import { moveLength, sampleMove } from './weapon-move-keys';
import type { PlayerAnimBindings, PlayerAnimSlot } from '../editor/map-document';
import type { WeaponStance } from '@shared/weapon-stance';
import type { CustomMoveDef } from '@shared/custom-moves';
import {
  CLIMB_MS,
  FLIP_DURATION_MS,
  WALL_JUMP_ANIM_MS,
  POWERUP_ANIM_MS,
  WALL_KICK_MS,
} from '@shared/sim-constants';
import { splitTrackName } from '../editor/mixamo-import';
import { mixamoClipSpeed } from '@/lib/mixamo-anims';
import {
  effectiveStance,
  reloadSlot,
  selectPlayerAnim,
  type AnimLayer,
  type AttackAnim,
  type AnimSelectInput,
} from './player-anim-select';

/** spine.001 and everything above it: chest, head, arms, hands, fingers. */
const UPPER_BODY_BONE = /^DEF-(spine\.?00[1-6]|shoulder|upper_?arm|forearm|hand|thumb|f_)/i;
const UPPER_ROOT_BONE = /^DEF-spine\.?001$/i;

/** The baked takes use the unscaled rig; the avatar is fitted to 1.75m. */
const RIG_TO_WORLD = 1.09;
const HEAVY_LAND_AIR_MS = 850;
const SOFT_LAND_MS = 280;
const CROUCH_TRANSITION_MS = 330;
/** Forward tip of the torso (radians) when fully crouched: lower back, then chest. */
const CROUCH_LEAN_BASE = 0.3;
const CROUCH_LEAN_CHEST = 0.15;
const HEAD_BONE = /^DEF-spine\.?006$/i;
const HIT_MS = 450;
const GRAPPLE_HOLD_MS = 1800;
/** Slowest travel speed (m/s) that still plays the stop take when released. */
const STOP_MIN_SPEED = 1.2;
/** Cap on the stop take so a quick re-press never waits on its tail. */
const STOP_MAX_MS = 700;
/** Share of the damage take's torso motion that shows through. */
const HIT_STRENGTH = 0.8;
const FLINCH_BONE = /^DEF-spine\.?00[1-6]$/i;
const SHOT_MS = 170;
/** How far a shot throws the chest and the arms up and back, degrees. */
const SHOT_KICK = { pistol: { chest: 1.2, arms: 5 }, rifle: { chest: 3.2, arms: 0 } };

export interface PlayerAnimFrame {
  alive: boolean;
  moving: boolean;
  speed: number;
  fwd: number;
  right: number;
  sprint: boolean;
  grounded: boolean;
  crouch: boolean;
  sliding: boolean;
  flipping: boolean;
  aiming: boolean;
  facingLocked?: boolean;
  wallRun?: number;
  /** Wall move: 1 climbing, 2 flip kick, 3 jump from the wall. */
  wallAction?: number;
  /** Shockwave Slam phase, from the synced ability state. */
  slam?: 'leap' | 'impact' | null;
  /** Fly power active. */
  flying?: boolean;
  /** Grapple Hook pulling (from the synced ability state). */
  grappling?: boolean;
  /** Power-up activation counter; a change plays the cast pose. */
  powerupFx?: number;
  /** Server-active custom move id ('' = none). */
  customMoveId?: string;
}

export interface WeaponTransformPose {
  /** Offset from the grip anchor (hand) or, holstered, the authored back position. */
  position: [number, number, number];
}

export interface WeaponProcOffsets {
  py: number;
  pz: number;
  rx: number;
  rz: number;
}

interface UpperEntry {
  key: string;
  clip: THREE.AnimationClip;
  samplers: Array<{ bone: THREE.Object3D; interpolant: THREE.Interpolant }>;
  chest: { bone: THREE.Object3D; yaw: THREE.Quaternion } | null;
  time: number;
  loop: boolean;
  rate: number;
  weight: number;
}

/** `createInterpolant` exists on every KeyframeTrack but isn't in the typings. */
function interpolantOf(track: THREE.KeyframeTrack): THREE.Interpolant {
  return (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
}

const _q = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _qa = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _qb = new THREE.Quaternion();

const SIDEWAYS = new THREE.Vector3(1, 0, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

type FingerJoint = { bone: THREE.Object3D; bind: THREE.Quaternion; axis: THREE.Vector3; angle: number };
/** Finger, then how far its base and its tip fold for a closed fist (rad). The index rests on the trigger. */
const FINGER_FOLD: [string, number, number][] = [
  ['f_index', 0.95, 1.1],
  ['f_middle', 1.3, 1.45],
  ['f_ring', 1.35, 1.5],
  ['f_pinky', 1.4, 1.5],
  ['thumb', 0.45, 0.55],
];

/** Joint, bone, and which way "out" turns (the avatar faces +Z, right is -X). */
const ARM_PARTS: [ArmPart, RegExp, 1 | -1][] = [
  ['rightUpper', /^DEF-upper_?arm\.?R$/i, -1],
  ['rightLower', /^DEF-forearm\.?R$/i, -1],
  ['rightHand', /^DEF-hand\.?R$/i, -1],
  ['leftUpper', /^DEF-upper_?arm\.?L$/i, 1],
  ['leftLower', /^DEF-forearm\.?L$/i, 1],
  ['leftHand', /^DEF-hand\.?L$/i, 1],
];

export class PlayerAnimController {
  readonly mixer: THREE.AnimationMixer;
  private clips = new Map<string, THREE.AnimationClip>();
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentSlot: PlayerAnimSlot | 'custom' | '' = '';
  private bones = new Map<string, THREE.Object3D>();
  private bind = new Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion }>();

  private upper: UpperEntry | null = null;
  private upperPrev: UpperEntry | null = null;
  private upperRestore = new Map<THREE.Object3D, THREE.Quaternion>();
  private samplerCache = new Map<
    THREE.AnimationClip,
    Map<string, { p?: THREE.Interpolant; q?: THREE.Interpolant }>
  >();
  private stanceCache = new Map<
    WeaponStance,
    { yaw: number; chestYaw: number; hand: THREE.Quaternion } | null
  >();

  private stance: WeaponStance = 'unarmed';
  private attackUntil = 0;
  private attackMs = 0;
  private attackStyle: AttackAnim = 'attack';
  private nextHand: 'punch_left' | 'punch_right' = 'punch_left';
  private charge = 0;
  private reloadUntil = 0;
  private reloadMs = 0;
  private equipUntil = 0;
  private hitUntil = 0;
  private powerupUntil = 0;
  private powerupFxSeen: number | null = null;
  private shotAt = -1e9;
  private shotStrength = 1;
  private airSince = 0;
  private wasGrounded = true;
  private landUntil = 0;
  private landKind: 'soft' | 'heavy' | 'fly' | 'grapple' = 'soft';
  /** Power moves used since leaving the ground; they pick the touchdown take. */
  private flewInAir = false;
  private grappledInAir = false;
  /** The rope pose holds this long after the pull (the swing carries you on). */
  private grappleHoldUntil = 0;
  private wasCrouch = false;
  private wasMoving = false;
  private peakSpeed = 0;
  private stopUntil = 0;
  private inspectUntil = 0;
  /** How the current inspect is shown: the whole-body take (bare hands) or a procedural pose over the weapon stance. */
  private inspectKind: 'clip' | 'gun' | 'blade' = 'clip';
  private inspectStart = 0;
  private inspectMs = 0;
  /** Flourish (double F): its own clock, so running, jumping and crouching carry on under it. */
  private flourishStart = 0;
  private flourishUntil = 0;
  private flourishMs = 0;
  private flourishClass: WeaponClass = 'blade';
  private readonly life: LifeMotion | null;
  private readonly lids: Eyelids | null;
  private vitality = 1;
  private frozenUntil = 0;
  /** F is still down after F F. */
  private flourishHeld = false;
  /** The knife is going round for as long as F is held. */
  private heldSpin: { start: number; from: number; stopAt: number; stopFrom: number } | null = null;
  private readonly handClose = { R: 0, L: 0 };
  private fingers: Record<'R' | 'L', FingerJoint[]> | null = null;
  /** Size of the drawn weapon in its own frame (+Z = barrel), measured when it is placed. */
  private weaponBox: { min: THREE.Vector3; max: THREE.Vector3 } | null = null;
  private handOffset: [number, number, number] = [0, 0, 0];
  private supportShift: [number, number, number] | null = null;
  /** 1 = the other hand is on its place, 0 = busy reloading or drawing. */
  private supportOn = 0;
  /** What the weapon is doing relative to the hand this frame (twirl, roll, throw). */
  private readonly fx = {
    on: false,
    spin: 0,
    yaw: 0,
    roll: 0,
    toss: 0,
    /** 0 = rides the hand, 1 = flies from `rest` on its own. */
    free: 0,
    rest: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
    /** 0 = fists closed, 1 = open for a throw. */
    open: 0,
    support: 1,
    pivot: new THREE.Vector3(),
    /** Authored moves only: shift (avatar space) and turn (weapon's frame). */
    shift: new THREE.Vector3(),
    turn: new THREE.Quaternion(),
  };
  private moves: WeaponMoves | null = null;
  /** When the weapon was last drawn (for an authored draw move). */
  private equipAt = -1e9;
  /** Model Studio is holding the reload take at this point (0..1). */
  private scrubbedReload: number | null = null;
  private crouchEvent: 'enter' | 'exit' | 'sprint' | null = null;
  private crouchEventUntil = 0;

  constructor(
    private readonly root: THREE.Object3D,
    clips: THREE.AnimationClip[],
    private bindings: PlayerAnimBindings,
    private readonly opts: {
      blendSec?: number;
      customMoves?: CustomMoveDef[] | null;
      now?: () => number;
      /** Breathe, look about, lean and blink on top of the takes. Off in the pose editors. */
      life?: boolean;
    } = {}
  ) {
    this.life = opts.life ? new LifeMotion() : null;
    for (const c of clips) this.clips.set(c.name || '(unnamed)', c);
    root.traverse((o) => {
      if (!o.name || this.bones.has(o.name)) return;
      this.bones.set(o.name, o);
      this.bind.set(o, { p: o.position.clone(), q: o.quaternion.clone() });
    });
    this.mixer = new THREE.AnimationMixer(root);
    this.lids = this.life ? new Eyelids(root, this.findBone(HEAD_BONE)) : null;
    this.playBase({ slot: 'idle', loop: true }, 0);
  }

  private now(): number {
    return this.opts.now ? this.opts.now() : performance.now();
  }

  private get blend(): number {
    return this.opts.blendSec ?? 0.18;
  }

  private clipFor(slot: PlayerAnimSlot): THREE.AnimationClip | undefined {
    const name = this.bindings[slot];
    return name ? this.clips.get(name) : undefined;
  }

  has = (slot: PlayerAnimSlot): boolean => Boolean(this.clipFor(slot));

  private armPose: ArmPose | null = null;
  private armBase = new Map<ArmPart, THREE.Quaternion>();
  private aimPitchTarget = 0;
  private aimPitch = 0;
  /** 0..1 how far the upper body has hunched forward for a crouch. */
  private crouchLean = 0;
  private crouchWanted = false;

  setStance(stance: WeaponStance) {
    this.stance = stance;
  }

  /** Stance actually in effect (falls back to unarmed without matching takes). */
  get activeStance(): WeaponStance {
    return effectiveStance(this.stance, this.has);
  }

  get slot(): PlayerAnimSlot | 'custom' | '' {
    return this.currentSlot;
  }

  get upperClipName(): string {
    return this.upper?.clip.name ?? '';
  }

  get baseClipName(): string {
    return this.current?.getClip().name ?? '';
  }

  isAttacking(): boolean {
    return this.now() < this.attackUntil;
  }

  isReloading(): boolean {
    return this.now() < this.reloadUntil;
  }

  /** 0 = not charging … 1 = fully wound up for a heavy punch. */
  setCharge(amount: number) {
    this.charge = THREE.MathUtils.clamp(amount, 0, 1);
  }

  triggerAttack(requested: 'attack' | 'punch' | 'heavy' = 'attack', cooldownMs = 350) {
    const now = this.now();
    const stance = this.activeStance;
    if (stance === 'pistol' || stance === 'rifle') return;
    const heavy = requested === 'heavy';
    // Don't restart a swing that is still mostly ahead of us.
    if (!heavy && now < this.attackUntil - this.attackMs * 0.35) return;
    let style: AttackAnim = heavy ? 'punch' : requested;
    if (stance === 'unarmed' && heavy && this.has('punch_heavy')) style = 'punch_heavy';
    else if (stance === 'unarmed' && requested === 'punch' && this.has(this.nextHand)) {
      style = this.nextHand;
      this.nextHand = style === 'punch_left' ? 'punch_right' : 'punch_left';
    }
    const clip =
      stance === 'melee'
        ? this.clipFor('melee_attack')
        : (this.clipFor(style) ?? this.clipFor('punch') ?? this.clipFor('attack'));
    if (!clip) return;
    this.attackStyle = style;
    // A swing plays the weapon's authored "fire" move, as a shot does.
    this.shotAt = now;
    this.attackMs =
      stance === 'melee'
        ? THREE.MathUtils.clamp(cooldownMs * 1.8, 550, 900)
        : THREE.MathUtils.clamp(clip.duration * 1000, 250, heavy ? 650 : 450);
    this.attackUntil = now + this.attackMs;
    // Replay from the start even when the last swing used the same take.
    if (this.currentSlot === 'melee_attack' || this.currentSlot === style) this.current?.reset().play();
    if (this.upper?.clip === clip) this.upper.time = 0;
  }

  /** Returns how long the reload pose will run (0 = no take for this stance). */
  triggerReload(durationMs?: number): number {
    const clip = this.clipFor(reloadSlot(this.activeStance, this.has));
    if (!clip) return 0;
    this.reloadMs = durationMs && durationMs > 0 ? durationMs : clip.duration * 1000;
    this.reloadUntil = this.now() + this.reloadMs;
    if (this.upper?.clip === clip) this.upper.time = 0;
    return this.reloadMs;
  }

  /** Length of the drawn weapon along its barrel (m), or null before it has been placed. */
  private weaponLength(): number | null {
    return this.weaponBox ? this.weaponBox.max.z - this.weaponBox.min.z : null;
  }

  /** How the drawn weapon is handled: blade, pistol, compact two-hander or big gun. Null = bare hands. */
  weaponClass(): WeaponClass | null {
    return classifyWeapon(this.activeStance, this.weaponLength());
  }

  /**
   * Start looking the weapon over: the weapon is raised, turned to show both
   * flanks, and the free hand runs along it and taps it. Bare hands play the
   * whole-body take. Returns how long it runs (ms).
   */
  triggerInspect(): number {
    const cls = this.weaponClass();
    if (cls) {
      this.inspectKind = cls === 'blade' ? 'blade' : 'gun';
      this.inspectMs = this.moves?.inspect ? moveLength(this.moves.inspect) : INSPECT_MS[cls];
    } else {
      const clip = this.clipFor('inspect');
      if (!clip) return 0;
      this.inspectKind = 'clip';
      this.inspectMs = (clip.duration * 1000) / INSPECT_RATE;
    }
    this.inspectStart = this.now();
    this.inspectUntil = this.inspectStart + this.inspectMs;
    this.cancelFlourish();
    return this.inspectMs;
  }

  /**
   * Play with the weapon (double F): spin the knife, twirl the pistol, spin the
   * SMG or rifle: tilt and roll it in both hands. It runs on its own clock and
   * does not stop movement. Returns its length (ms), 0 = bare hands.
   */
  triggerFlourish(): number {
    const cls = this.weaponClass();
    if (!cls) return 0;
    this.inspectUntil = 0;
    this.flourishClass = cls;
    this.flourishMs = this.moves?.flourish ? moveLength(this.moves.flourish) : FLOURISH_MS[cls];
    this.flourishStart = this.now();
    this.flourishUntil = this.flourishStart + this.flourishMs;
    this.heldSpin = null;
    this.flourishHeld = false;
    return this.flourishMs;
  }

  /** This weapon's own inspect / flourish animations (null = built-in). */
  setWeaponMoves(moves: WeaponMoves | null | undefined) {
    this.moves = moves ?? null;
  }

  /** How long a move lasts when the weapon has no animation of its own. */
  builtInMoveMs(kind: WeaponMoveKind): number {
    const cls = this.weaponClass() ?? 'long';
    if (kind === 'inspect') return INSPECT_MS[cls];
    if (kind === 'flourish') return FLOURISH_MS[cls];
    return kind === 'reload' ? 1700 : kind === 'fire' ? 300 : 600;
  }

  private moveMs(kind: WeaponMoveKind): number {
    const move = this.moves?.[kind];
    return move ? moveLength(move) : this.builtInMoveMs(kind);
  }

  /** Hold a move at a point (0..1) for editing; call every frame while scrubbing. */
  scrubMove(kind: WeaponMoveKind, t: number) {
    if (kind === 'inspect' && !this.isInspecting() && !this.triggerInspect()) return;
    if (kind === 'flourish' && !this.isFlourishing() && !this.triggerFlourish()) return;
    // Just short of the end, so the move is still playing when it is drawn.
    const at = Math.min(0.999, Math.max(0, t));
    const ms = kind === 'inspect' ? this.inspectMs : kind === 'flourish' ? this.flourishMs : this.moveMs(kind);
    const start = this.now() - at * ms;
    if (kind === 'reload') {
      this.reloadMs = ms;
      this.reloadUntil = start + ms;
      this.scrubbedReload = at;
    } else if (kind === 'fire') {
      this.shotAt = start;
    } else if (kind === 'equip') {
      this.equipAt = start;
    } else if (kind === 'inspect') {
      this.inspectStart = start;
      this.inspectUntil = start + ms;
    } else {
      this.flourishStart = start;
      this.flourishUntil = start + ms;
    }
  }

  /**
   * Whether F is still down after F F (call every frame). A knife that is not let
   * go of keeps spinning in the hand instead of being thrown.
   */
  setFlourishHeld(held: boolean) {
    this.flourishHeld = held;
  }

  /**
   * What other players are told: on while the flourish plays, but for a thrown
   * knife only at the start, so "still on" means F is being held.
   */
  flourishSignal(): boolean {
    if (!this.isFlourishing()) return false;
    if (this.flourishClass !== 'blade' || this.moves?.flourish) return true;
    return this.heldSpin ? !this.heldSpin.stopAt : this.flourishHeld || this.now() - this.flourishStart < 130;
  }

  private tickHeldSpin(now: number) {
    if (this.flourishClass !== 'blade' || this.moves?.flourish || now >= this.flourishUntil) return;
    const age = now - this.flourishStart;
    if (!this.heldSpin) {
      // Only at the hand-over point: pressing F later does not pull the knife out of the air.
      if (!this.flourishHeld || age < BLADE_HOLD_AT_MS || age > BLADE_HOLD_AT_MS + 120) return;
      this.heldSpin = { start: now, from: flourishPose('blade', age / this.flourishMs).spin, stopAt: 0, stopFrom: 0 };
    }
    const s = this.heldSpin;
    if (!s.stopAt && !this.flourishHeld) {
      s.stopFrom = s.from + (now - s.start) * BLADE_SPIN_RATE;
      s.stopAt = now;
      this.flourishUntil = now + BLADE_SETTLE_MS;
    } else if (!s.stopAt) this.flourishUntil = now + 1000;
  }

  /** True while a flourish is playing. */
  isFlourishing(): boolean {
    return this.now() < this.flourishUntil;
  }

  cancelFlourish() {
    this.flourishUntil = 0;
    this.heldSpin = null;
    this.fx.on = false;
  }

  cancelInspect() {
    this.inspectUntil = 0;
  }

  isInspecting(): boolean {
    return this.now() < this.inspectUntil;
  }

  cancelReload() {
    this.reloadUntil = 0;
  }

  /** The body takes the recoil of a gun shot. `strength` 1 = a rifle or pistol. */
  triggerShot(strength = 1) {
    this.shotAt = this.now();
    this.shotStrength = THREE.MathUtils.clamp(strength, 0, 2.5);
  }

  /** Where the crosshair points up (+) or down, in radians; 0 = level. */
  setAimPitch(pitch: number) {
    this.aimPitchTarget = Number.isFinite(pitch) ? THREE.MathUtils.clamp(pitch, -1.1, 1.1) : 0;
  }

  private applyAimPitch(dt: number) {
    const gun = this.activeStance !== 'unarmed' && this.activeStance !== 'melee';
    const target = gun ? this.aimPitchTarget : 0;
    this.aimPitch += (target - this.aimPitch) * Math.min(1, dt * 18);
    if (!gun || Math.abs(this.aimPitch) < 1e-3) return;
    // A long gun is held with both hands: remember where the support hand sits
    // on the gun before it tips, then carry it along afterwards.
    const grip = this.activeStance === 'rifle' ? this.captureSupportHand() : null;
    // The torso takes part of it so the head looks along too; the arms the rest.
    const chest = this.chest;
    if (chest) this.pitchBone(chest, -this.aimPitch * 0.45);
    for (const side of [this.upperArmR, this.upperArmL]) {
      if (side) this.pitchBone(side, -this.aimPitch * 0.55);
    }
    if (grip) this.reachSupportHand(grip);
  }

  /** Some guns want the other hand further along than the take puts it (an SMG's magazine). */
  private applySupportHand(dt: number) {
    const shift = this.activeStance === 'unarmed' ? null : this.supportShift;
    const now = this.now();
    const on = shift && now >= this.reloadUntil && now >= this.equipUntil ? 1 : 0;
    this.supportOn += (on - this.supportOn) * Math.min(1, dt * 14);
    if (!shift || this.supportOn < 0.01 || !this.handL) return;
    const frame = this.weaponFrame();
    if (!frame) return;
    const by = _v.set(...shift).multiplyScalar(this.supportOn).applyQuaternion(frame.quaternion);
    this.reachLeftHandTo(this.root.localToWorld(this.root.worldToLocal(this.handL.getWorldPosition(new THREE.Vector3())).add(by)));
  }

  /** Support hand's place in the trigger hand's own frame, before the aim tips. */
  private captureSupportHand() {
    const right = this.handR;
    const left = this.handL;
    if (!right || !left || !this.upperArmL || !this.lowerArmL) return null;
    this.root.updateWorldMatrix(true, true);
    const rq = right.getWorldQuaternion(new THREE.Quaternion());
    const offset = left
      .getWorldPosition(new THREE.Vector3())
      .sub(right.getWorldPosition(new THREE.Vector3()))
      .applyQuaternion(rq.invert());
    return offset;
  }

  /** Two-bone reach so the left hand stays on the gun however the aim tips. */
  private reachSupportHand(offset: THREE.Vector3) {
    const right = this.handR;
    if (!right) return;
    this.root.updateWorldMatrix(true, true);
    const target = offset
      .clone()
      .applyQuaternion(right.getWorldQuaternion(new THREE.Quaternion()))
      .add(right.getWorldPosition(new THREE.Vector3()));
    this.reachLeftHandTo(target);
  }

  /** Two-bone reach of the left hand to a world point (clamped to the arm's length). */
  private reachLeftHandTo(target: THREE.Vector3) {
    this.reachHandTo('L', target);
  }

  /** Two-bone reach of a hand to a world point (clamped to the arm's length). */
  private reachHandTo(side: 'L' | 'R', target: THREE.Vector3) {
    const left = side === 'L' ? this.handL : this.handR;
    const upper = side === 'L' ? this.upperArmL : this.upperArmR;
    const lower = side === 'L' ? this.lowerArmL : this.findBone(/^DEF-forearm\.?R$/i);
    if (!left || !upper || !lower) return;
    this.root.updateWorldMatrix(true, true);
    const A = upper.getWorldPosition(new THREE.Vector3());
    const B = lower.getWorldPosition(new THREE.Vector3());
    const C = left.getWorldPosition(new THREE.Vector3());
    const l1 = A.distanceTo(B);
    const l2 = B.distanceTo(C);
    const toTarget = target.clone().sub(A);
    const dist = THREE.MathUtils.clamp(toTarget.length(), 1e-3, (l1 + l2) * 0.999);
    const dir = toTarget.normalize();
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    // Keep the elbow bending the way it already does.
    const bend = B.clone().sub(A);
    bend.addScaledVector(dir, -bend.dot(dir));
    if (bend.lengthSq() < 1e-8) bend.set(0, -1, 0).addScaledVector(dir, dir.y);
    bend.normalize();
    const elbow = A.clone().addScaledVector(dir, along).addScaledVector(bend, height);
    this.swingBone(upper, B.clone().sub(A), elbow.clone().sub(A));
    this.root.updateWorldMatrix(true, true);
    const B2 = lower.getWorldPosition(new THREE.Vector3());
    const C2 = left.getWorldPosition(new THREE.Vector3());
    this.swingBone(lower, C2.sub(B2), A.clone().addScaledVector(dir, dist).sub(B2));
    this.root.updateWorldMatrix(true, true);
  }

  /** Turn a bone by the shortest swing that takes world direction `from` onto `to`. */
  private swingBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
    if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
    const swing = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
    const parent = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    if (!this.upperRestore.has(bone)) this.upperRestore.set(bone, bone.quaternion.clone());
    bone.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
  }

  /**
   * An arm joint as it was before this frame's offsets went on, so Model Studio
   * can turn a drag back into offsets.
   */
  armJoint(part: ArmPart): { bone: THREE.Object3D; base: THREE.Quaternion; outward: 1 | -1 } | null {
    const entry = ARM_PARTS.find((p) => p[0] === part);
    const bone = entry ? this.findBone(entry[1]) : null;
    const base = this.armBase.get(part);
    return entry && bone && base ? { bone, base, outward: entry[2] } : null;
  }

  /** Per-weapon arm adjustment, applied over whatever take is playing. */
  setArmPose(pose: ArmPose | null | undefined) {
    this.armPose = pose ?? null;
  }

  private applyArmPose(inMove = false) {
    for (const [part, pattern] of ARM_PARTS) {
      const bone = this.findBone(pattern);
      if (bone) (this.armBase.get(part) ?? this.armBase.set(part, new THREE.Quaternion()).get(part)!).copy(bone.quaternion);
    }
    const pose = this.armPose;
    if (!pose || this.activeStance === 'unarmed' || (!inMove && this.now() < this.inspectUntil && this.inspectKind === 'clip')) return;
    // Shoulder first, so the elbow and wrist turn with it.
    for (const [part, pattern, outward] of ARM_PARTS) {
      const turn = pose[part];
      if (!turn) continue;
      const bone = this.findBone(pattern);
      if (!bone) continue;
      const [raise, out, twist] = turn.map((d) => THREE.MathUtils.degToRad(Number(d) || 0)) as [number, number, number];
      if (raise) this.pitchBone(bone, -raise);
      if (out) this.turnBone(bone, UP, out * outward);
      if (twist) {
        if (!this.upperRestore.has(bone)) this.upperRestore.set(bone, bone.quaternion.clone());
        // A bone's own Y runs along its length.
        bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
      }
    }
  }

  /** Turn a bone about the avatar's side-to-side axis (negative = muzzle up). */
  private pitchBone(bone: THREE.Object3D, radians: number) {
    this.turnBone(bone, SIDEWAYS, radians);
  }

  /** Turn a bone about an axis given in avatar space. */
  private turnBone(bone: THREE.Object3D, axis: THREE.Vector3, radians: number) {
    const parent = new THREE.Quaternion();
    for (let n: THREE.Object3D | null = bone.parent; n && n !== this.root; n = n.parent) {
      parent.premultiply(n.quaternion);
    }
    const turn = new THREE.Quaternion().setFromAxisAngle(axis, radians);
    if (!this.upperRestore.has(bone)) this.upperRestore.set(bone, bone.quaternion.clone());
    bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  }

  private applyShot() {
    const t = (this.now() - this.shotAt) / SHOT_MS;
    const stance = this.activeStance;
    if (t < 0 || t >= 1 || (stance !== 'pistol' && stance !== 'rifle')) return;
    // Sharp kick, smooth settle.
    const envelope = t < 0.22 ? t / 0.22 : Math.pow(1 - (t - 0.22) / 0.78, 2);
    const amount = THREE.MathUtils.degToRad(envelope * this.shotStrength);
    const kick = SHOT_KICK[stance];
    const chest = this.chest;
    if (chest) this.pitchBone(chest, -kick.chest * amount);
    if (!kick.arms) return;
    for (const side of ['L', 'R']) {
      const arm = this.findBone(new RegExp(`^DEF-upper_?arm\\.?${side}$`, 'i'));
      if (arm) this.pitchBone(arm, -kick.arms * amount);
    }
  }

  /** Brief torso flinch on taking damage; arms and legs carry on. */
  triggerHit(strength = 1) {
    const now = this.now();
    this.life?.hurt(strength);
    // Damage over time must not keep restarting it.
    if (now < this.hitUntil || !this.clipFor('hit')) return;
    this.hitUntil = now + HIT_MS;
  }

  private applyHit() {
    const clip = this.clipFor('hit');
    const left = this.hitUntil - this.now();
    if (!clip || left <= 0) return;
    const progress = THREE.MathUtils.clamp(1 - left / HIT_MS, 0, 1);
    const weight = Math.sin(Math.PI * progress) * HIT_STRENGTH;
    for (const [name, sampler] of this.samplersFor(clip)) {
      const bone = this.bones.get(name);
      if (!bone || !sampler.q || !FLINCH_BONE.test(name)) continue;
      const start = new THREE.Quaternion().fromArray(sampler.q.evaluate(0) as unknown as number[]);
      const at = _qa.fromArray(sampler.q.evaluate(progress * clip.duration) as unknown as number[]);
      const delta = start.invert().multiply(at);
      if (!this.upperRestore.has(bone)) this.upperRestore.set(bone, bone.quaternion.clone());
      bone.quaternion.multiply(_q.identity().slerp(delta, weight));
    }
  }

  /** A skill-tree power was fired: play the cast pose (if this avatar has one). */
  triggerPowerCast() {
    if (this.has('powerup')) this.powerupUntil = this.now() + POWERUP_ANIM_MS;
  }

  triggerEquip(): number {
    this.equipAt = this.now();
    this.reloadUntil = 0;
    this.attackUntil = 0;
    const clip = this.clipFor('equip');
    if (!clip) return 0;
    this.equipUntil = this.now() + clip.duration * 1000;
    return clip.duration * 1000;
  }

  /** Hold the pose for a moment: the freeze in a blow that lands. */
  freeze(ms: number) {
    this.frozenUntil = Math.max(this.frozenUntil, this.now() + ms);
  }

  /** Health 0..1: low on it, the body breathes hard and bends over. */
  setVitality(v: number) {
    this.vitality = Number.isFinite(v) ? THREE.MathUtils.clamp(v, 0, 1) : 1;
  }

  /** Cartoon stretch for whoever scales the body: + taller, - squashed. */
  get squash(): number {
    return this.life?.pose.squash ?? 0;
  }

  private applyLife(dt: number, frame: PlayerAnimFrame, now: number) {
    if (!this.life) return;
    const forward = _v.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(_qa));
    const pose = this.life.step(dt, {
      yaw: Math.atan2(forward.x, forward.z),
      speed: frame.moving ? frame.speed : 0,
      grounded: frame.grounded,
      alive: frame.alive,
      focused: !!frame.facingLocked || !!frame.aiming,
      watching: now < this.flourishUntil || (now < this.inspectUntil && this.inspectKind !== 'clip'),
      vitality: this.vitality,
    });
    this.lids?.set(pose.blink);
    if (!frame.alive || frame.flipping || frame.customMoveId) return;
    const base = this.findBone(UPPER_ROOT_BONE);
    const chest = this.chest;
    const head = this.findBone(HEAD_BONE);
    if (base) {
      this.turnBone(base, FORWARD, -pose.lean + pose.weight);
      if (pose.hunch) this.pitchBone(base, pose.hunch);
    }
    if (chest) {
      this.pitchBone(chest, pose.joltPitch * 0.6 - pose.breath);
      if (pose.joltYaw) this.turnBone(chest, UP, pose.joltYaw * 0.5);
    }
    // The aim is what counts for a gun: only the chest carries it, by a hair.
    if (head) {
      this.turnBone(head, UP, pose.headYaw + pose.joltYaw);
      this.pitchBone(head, pose.headPitch + pose.joltPitch + pose.breath * 0.7 - pose.hunch * 0.5);
    }
  }

  update(dt: number, frame: PlayerAnimFrame) {
    const now = this.now();
    if (now < this.frozenUntil) dt *= 0.04;
    this.restoreUpper();

    // ── Air / landing ──
    if (!frame.grounded) {
      if (this.wasGrounded || !this.airSince) {
        this.airSince = now;
        this.flewInAir = false;
        this.grappledInAir = false;
      }
      if (frame.flying) this.flewInAir = true;
      if (frame.grappling) {
        this.grappledInAir = true;
        this.grappleHoldUntil = now + GRAPPLE_HOLD_MS;
      }
    } else if (!this.wasGrounded) {
      const air = now - this.airSince;
      this.landKind = air >= HEAVY_LAND_AIR_MS && this.has('heavy_land') ? 'heavy' : 'soft';
      if (this.grappledInAir && this.has('grapple_land')) this.landKind = 'grapple';
      if (this.flewInAir && this.has('fly_land')) this.landKind = 'fly';
      const heavy = this.clipFor('heavy_land');
      const power = this.clipFor(this.landKind === 'fly' ? 'fly_land' : 'grapple_land');
      this.landUntil =
        now +
        (this.landKind === 'fly' || this.landKind === 'grapple'
          ? (power?.duration ?? 1) * 1000
          : this.landKind === 'heavy' && heavy
            ? heavy.duration * 1000
            : SOFT_LAND_MS);
      this.flewInAir = false;
      this.grappledInAir = false;
    }
    this.wasGrounded = frame.grounded;

    // ── Coming to a stop from a walk, run or sprint ──
    if (frame.moving && frame.grounded) {
      this.peakSpeed = Math.max(this.peakSpeed * 0.9, frame.speed);
    }
    if (this.wasMoving && !frame.moving && frame.grounded && !frame.crouch && !frame.sliding && this.peakSpeed >= STOP_MIN_SPEED) {
      const stop = this.clipFor('to_stop');
      if (stop) this.stopUntil = now + Math.min(stop.duration * 1000, STOP_MAX_MS);
    }
    if (frame.moving || !frame.grounded || frame.crouch || frame.sliding || !frame.alive) this.stopUntil = 0;
    if (!frame.moving) this.peakSpeed = 0;
    this.wasMoving = frame.moving;

    this.crouchWanted = frame.crouch && frame.alive && !frame.sliding;
    // ── Crouch transitions ──
    if (frame.crouch !== this.wasCrouch) {
      this.wasCrouch = frame.crouch;
      this.crouchEvent = frame.crouch ? 'enter' : frame.sprint && frame.moving ? 'sprint' : 'exit';
      this.crouchEventUntil = now + CROUCH_TRANSITION_MS;
    } else if (this.crouchEvent === 'exit' && frame.sprint && frame.moving && now < this.crouchEventUntil) {
      this.crouchEvent = 'sprint';
    }
    if (now >= this.crouchEventUntil) this.crouchEvent = null;
    // A change in the activation counter is a cast; the first value seen is not.
    if (frame.powerupFx !== undefined) {
      if (this.powerupFxSeen !== null && frame.powerupFx !== this.powerupFxSeen && this.has('powerup')) {
        this.powerupUntil = now + POWERUP_ANIM_MS;
      }
      this.powerupFxSeen = frame.powerupFx;
    }
    if (!frame.alive) {
      this.powerupUntil = 0;
      this.attackUntil = this.reloadUntil = this.equipUntil = this.landUntil = this.hitUntil = 0;
      this.shotAt = this.equipAt = -1e9;
    }

    // Any movement, jump, crouch or action ends the inspection.
    if (
      this.inspectUntil > 0 &&
      (!frame.alive || frame.speed > 0.5 || !frame.grounded || frame.crouch || frame.sliding || now < this.attackUntil || now < this.reloadUntil)
    ) {
      this.inspectUntil = 0;
    }
    // A flourish carries on while moving, but a shot, a reload, a death or a weapon swap ends it.
    if (this.flourishUntil > 0 && (!frame.alive || now < this.attackUntil || now < this.reloadUntil || this.activeStance === 'unarmed')) {
      this.cancelFlourish();
    }
    const input: AnimSelectInput = {
      ...frame,
      stance: this.stance,
      airMs: frame.grounded ? 0 : now - this.airSince,
      powerupCast: now < this.powerupUntil,
      attacking: now < this.attackUntil ? this.attackStyle : null,
      charging: this.charge > 0,
      reloading: now < this.reloadUntil,
      equipping: now < this.equipUntil,
      landing: now < this.landUntil && frame.grounded ? this.landKind : null,
      crouchTransition: this.crouchEvent,
      stopping: now < this.stopUntil,
      slam: frame.alive ? frame.slam ?? null : null,
      flying: frame.alive && !!frame.flying,
      grappling: frame.alive && !frame.grounded && (!!frame.grappling || now < this.grappleHoldUntil),
      inspecting: now < this.inspectUntil && this.inspectKind === 'clip',
    };
    const selection = selectPlayerAnim(input, this.has);

    const custom = frame.customMoveId
      ? this.opts.customMoves?.find((m) => m.id === frame.customMoveId)
      : undefined;
    const customClip = custom?.clipName ? this.clips.get(custom.clipName) : undefined;
    if (customClip && frame.alive && !frame.flipping) {
      this.crossfadeTo(this.actionFor(customClip, false), 'custom', this.blend);
      this.setUpper(null, frame.speed);
    } else {
      this.playBase(selection.base, frame.speed);
      this.setUpper(selection.upper, frame.speed);
      // A heavy punch winds up as far as it is charged and waits there.
      if (this.upper && this.charge > 0 && selection.upper?.slot === 'punch_heavy' && now >= this.attackUntil) {
        this.upper.time = this.upper.clip.duration * 0.3 * this.charge;
        this.upper.rate = 0;
      }
    }

    if (this.scrubbedReload !== null) {
      if (this.upper && selection.upper?.slot.startsWith('reload')) {
        this.upper.time = this.upper.clip.duration * this.scrubbedReload;
        this.upper.rate = 0;
      }
      this.scrubbedReload = null;
    }

    this.mixer.update(dt);
    this.applyUpper(dt);
    this.applyHit();
    this.applyShot();
    this.applyAimPitch(dt);
    this.applyCrouchLean(dt);
    this.applyLife(dt, frame, now);
    this.applySupportHand(dt);
    this.applyArmPose();
    this.tickHeldSpin(now);
    this.applyInspectPose();
    this.applyFingers(dt);
  }

  /**
   * The weapon's frame in avatar space as it will be drawn this frame: held in the
   * right hand, then twirled, rolled or thrown by whatever move is playing.
   */
  private weaponFrame() {
    const t = this.handTransform(this.handOffset);
    if (!t) return null;
    this.applyWeaponFx(t.position, t.quaternion);
    return t;
  }

  /** Turn `q` and move `p` by the current weapon move (twirl/roll about a pivot, plus the throw). */
  private applyWeaponFx(p: THREE.Vector3, q: THREE.Quaternion) {
    const fx = this.fx;
    if (!fx.on) return;
    const q0 = _qb.copy(q);
    if (fx.free > 0) {
      p.lerp(fx.rest.position, fx.free);
      q.slerp(fx.rest.quaternion, fx.free);
      q0.copy(q);
    }
    if (fx.yaw) q.multiply(_q.setFromAxisAngle(UP, fx.yaw));
    q.multiply(_q.setFromAxisAngle(SIDEWAYS, fx.spin)).multiply(_qa.setFromAxisAngle(FORWARD, fx.roll));
    q.multiply(fx.turn);
    p.add(fx.shift);
    // The weapon turns about its pivot, so the pivot stays put (in the hand) while the rest swings.
    if (fx.pivot.lengthSq() > 0) {
      p.add(_v.copy(fx.pivot).applyQuaternion(q0)).sub(_v2.copy(fx.pivot).applyQuaternion(q));
    }
    p.y += fx.toss;
  }

  /** A point on the weapon (its own frame) in world space, for the free hand to go to. */
  private weaponPointWorld(local: THREE.Vector3): THREE.Vector3 | null {
    const frame = this.weaponFrame();
    if (!frame) return null;
    return this.root.localToWorld(local.clone().applyQuaternion(frame.quaternion).add(frame.position));
  }

  /** The free hand's place when it is not on the weapon: hanging at the side. */
  private relaxedLeftHand(): THREE.Vector3 | null {
    const upper = this.upperArmL;
    const lower = this.lowerArmL;
    const hand = this.handL;
    if (!upper || !lower || !hand) return null;
    const A = upper.getWorldPosition(new THREE.Vector3());
    const reach = A.distanceTo(lower.getWorldPosition(new THREE.Vector3())) + lower.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
    const down = _v.set(0, -1, 0.25).normalize();
    return A.addScaledVector(down, reach * 0.82);
  }

  /**
   * Procedural looks at the weapon, over the stance it is held with. Arms only
   * turn within a few tens of degrees and the free hand is placed by a two-bone
   * reach (never longer than the arm), so no pose can bend a limb the wrong way.
   */
  private applyInspectPose() {
    const now = this.now();
    this.fx.on = false;
    this.fx.spin = this.fx.yaw = this.fx.roll = this.fx.toss = this.fx.free = this.fx.open = 0;
    this.fx.support = 1;
    this.fx.shift.set(0, 0, 0);
    this.fx.turn.identity();

    if (now < this.flourishUntil && this.moves?.flourish) {
      this.applyAuthoredMove('flourish', (now - this.flourishStart) / this.flourishMs);
      return;
    }
    if (now >= this.flourishUntil && now < this.inspectUntil && this.inspectKind !== 'clip' && this.moves?.inspect) {
      this.applyAuthoredMove('inspect', (now - this.inspectStart) / this.inspectMs);
      return;
    }
    if (now >= this.flourishUntil && now >= this.inspectUntil) {
      if (this.moves?.reload && now < this.reloadUntil) {
        // The reload take is already working the free hand.
        this.applyAuthoredMove('reload', 1 - (this.reloadUntil - now) / this.reloadMs, false);
        return;
      }
      if (this.moves?.equip && now - this.equipAt < this.moveMs('equip')) {
        this.applyAuthoredMove('equip', (now - this.equipAt) / this.moveMs('equip'));
        return;
      }
      if (this.moves?.fire && now - this.shotAt < this.moveMs('fire')) {
        this.applyAuthoredMove('fire', (now - this.shotAt) / this.moveMs('fire'));
        return;
      }
    }
    if (now < this.flourishUntil) {
      this.applyFlourishPose(now);
      return;
    }
    if (now >= this.inspectUntil || this.inspectKind === 'clip') return;
    const cls = this.weaponClass();
    if (!cls) return;

    const t = THREE.MathUtils.clamp((now - this.inspectStart) / Math.max(1, this.inspectMs), 0, 1);
    const m = inspectMove(cls, t);
    const deg = THREE.MathUtils.degToRad;
    const upperR = this.findBone(/^DEF-upper_?arm\.?R$/i);
    const lowerR = this.findBone(/^DEF-forearm\.?R$/i);
    const handR = this.findBone(/^DEF-hand\.?R$/i);
    const upperL = this.upperArmL;
    const chest = this.chest;
    const twoHanded = cls === 'compact' || cls === 'long' || cls === 'sniper';
    // The support hand's place on the weapon before anything moves.
    const grip = twoHanded ? this.supportPointOnWeapon() : null;
    const free = cls === 'pistol' ? this.handL?.getWorldPosition(new THREE.Vector3()) ?? null : null;

    // Bigger weapons rise less, so a long barrel never meets the face or the camera.
    const raise = deg({ blade: 40, pistol: 6, compact: 2, long: -7, sniper: -7 }[cls]) * m.lift;
    if (upperR) this.pitchBone(upperR, -raise);
    if (upperR && cls === 'blade') this.turnBone(upperR, UP, deg(12) * m.lift);
    if (upperL && !grip && cls !== 'blade') this.pitchBone(upperL, -raise * 0.6);
    // The wrist turns the weapon about its length: one flank, then the other.
    if (lowerR) this.twistBone(lowerR, m.roll * 0.62);
    if (handR) this.twistBone(handR, m.roll * 0.38);
    if (chest) {
      this.turnBone(chest, UP, deg(cls === 'long' || cls === 'sniper' ? 14 : 20) * m.sway);
      this.pitchBone(chest, -deg(3) * m.lift);
    }

    if (cls === 'blade') return;
    // The gun tips up in front of the chest and turns further than the wrist can, so each side is seen.
    this.fx.on = true;
    this.fx.spin = -deg({ pistol: 38, compact: 30, long: 24, sniper: 18 }[cls]) * m.lift;
    this.fx.roll = m.roll * 0.75;
    // The free hand: back on the weapon's grip, or running along it and tapping.
    const hold = grip
      ? () => {
          // It goes with the gun, but does not circle it.
          const roll = this.fx.roll;
          this.fx.roll = roll * 0.35;
          const at = this.weaponPointWorld(grip);
          this.fx.roll = roll;
          if (at) this.reachLeftHandTo(at);
          return this.handL?.getWorldPosition(new THREE.Vector3()) ?? null;
        }
      : () => free;
    const base = hold();
    if (m.stroke <= 0 || !base) return;
    const bounds = this.weaponBox;
    if (!bounds) return;
    const len = bounds.max.z - bounds.min.z;
    const along = bounds.min.z + len * (0.18 + 0.64 * m.along);
    const flank = bounds.max.x + 0.025 - m.tap;
    const mid = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.4;
    const path = this.weaponPointWorld(_v3.set(flank, mid, along));
    if (!path) return;
    this.reachLeftHandTo(base.lerp(path, m.stroke));
  }

  /** The free hand's place on the weapon, in the weapon's own frame. */
  private supportPointOnWeapon(): THREE.Vector3 | null {
    const frame = this.weaponFrame();
    if (!frame || !this.handL) return null;
    return this.root
      .worldToLocal(this.handL.getWorldPosition(new THREE.Vector3()))
      .sub(frame.position)
      .applyQuaternion(frame.quaternion.invert());
  }

  /** A Model Studio animation: the arms bend as keyed and the weapon moves from its hold. */
  private applyAuthoredMove(kind: WeaponMoveKind, t: number, followHand = true) {
    const move = this.moves?.[kind];
    if (!move) return;
    const sample = sampleMove(move, t);
    const fx = this.fx;
    // Where the free hand holds the weapon before anything moves.
    const frame = this.weaponFrame();
    let held: THREE.Vector3 | null = null;
    if (followHand && frame && this.handL && this.activeStance === 'rifle') {
      held = this.root
        .worldToLocal(this.handL.getWorldPosition(new THREE.Vector3()))
        .sub(frame.position)
        .applyQuaternion(frame.quaternion.invert());
    }

    const own = this.armPose;
    this.armPose = sample.arms;
    this.applyArmPose(true);
    this.armPose = own;

    const deg = THREE.MathUtils.degToRad;
    fx.on = true;
    fx.pivot.set(0, 0, 0);
    fx.shift.set(...sample.pos);
    fx.turn.setFromEuler(_euler.set(deg(sample.rot[0]), deg(sample.rot[1]), deg(sample.rot[2]), 'YXZ'));
    // On a long gun the free hand stays with it, unless the keys move that arm.
    const leftKeyed = sample.arms.leftUpper || sample.arms.leftLower || sample.arms.leftHand;
    let target = held && !leftKeyed ? this.weaponPointWorld(held) : null;
    if (sample.hand.some((v) => Math.abs(v) > 1e-4) && this.handL) {
      const from = target ?? this.handL.getWorldPosition(new THREE.Vector3());
      target = this.root.localToWorld(this.root.worldToLocal(from.clone()).add(_v.set(...sample.hand)));
    }
    if (target) this.reachLeftHandTo(target);
  }

  /** Double F: each weapon its own trick, played over whatever the body is doing. */
  private applyFlourishPose(now: number) {
    const cls = this.flourishClass;
    const t = THREE.MathUtils.clamp((now - this.flourishStart) / Math.max(1, this.flourishMs), 0, 1);
    const f = this.heldSpin ? this.heldSpinNow(this.heldSpin, now) : flourishPose(cls, t);
    const deg = THREE.MathUtils.degToRad;
    const upperR = this.upperArmR;
    const upperL = this.upperArmL;
    const lowerR = this.findBone(/^DEF-forearm\.?R$/i);
    const handR = this.handR;
    const chest = this.chest;
    const fx = this.fx;

    // A weapon that leaves the hands flies from its normal hold, not from the moving hand.
    const rest = this.weaponFrame();
    if (rest) {
      fx.rest.position.copy(rest.position);
      fx.rest.quaternion.copy(rest.quaternion);
    }

    if (cls === 'blade') {
      // The hand comes up to do it, the wrist flicks, and the body leans into it.
      if (upperR) this.pitchBone(upperR, -deg(38) * f.lift);
      if (upperR) this.turnBone(upperR, UP, deg(10) * f.lift);
      if (lowerR) this.pitchBone(lowerR, -deg(14) * f.lift + deg(9) * f.flick);
      if (handR) this.pitchBone(handR, deg(14) * f.flick);
      if (upperL) this.pitchBone(upperL, -deg(4) * f.lift);
      if (chest) this.turnBone(chest, UP, deg(8) * f.lift);
    } else {
      // Both arms swing from the shoulder by the same amount, so the hold stays as it is.
      const swing = deg(cls === 'pistol' ? 8 : cls === 'compact' ? 20 : 17);
      if (upperR) this.pitchBone(upperR, -swing * f.lift);
      if (upperL) this.pitchBone(upperL, -swing * f.lift * f.support);
      if (handR && f.flick) this.pitchBone(handR, deg(7) * f.flick);
      if (chest) this.pitchBone(chest, -deg(4) * f.lift);
      if (chest && f.side) this.turnBone(chest, UP, -deg(40) * f.side);
    }

    fx.on = true;
    fx.spin = f.spin;
    fx.yaw = f.yaw;
    fx.roll = f.roll;
    fx.toss = f.toss;
    fx.free = f.free;
    fx.open = f.open;
    fx.support = f.support;
    fx.shift.set(-f.side, 0, f.push);
    pivotPoint(f.pivot, this.weaponBox, fx.pivot);
    if (f.centre > 0 && this.weaponBox) {
      _v.copy(this.weaponBox.min).add(this.weaponBox.max).multiplyScalar(0.5);
      fx.pivot.lerp(_v, f.centre);
    }

    if (f.carry > 0 && handR && this.weaponBox) {
      const middle = _v3.copy(this.weaponBox.min).add(this.weaponBox.max).multiplyScalar(0.5);
      middle.y = this.weaponBox.min.y;
      const at = this.weaponPointWorld(middle);
      if (at) this.reachHandTo('R', handR.getWorldPosition(new THREE.Vector3()).lerp(at, f.carry));
    }
    // The free hand lets go, hangs clear of the trick, and comes back for the hold.
    if (cls !== 'blade' && f.support < 1 && this.handL) {
      const away = this.relaxedLeftHand();
      if (away) this.reachLeftHandTo(this.handL.getWorldPosition(new THREE.Vector3()).lerp(away, 1 - f.support));
    }
  }

  private heldSpinNow(s: { start: number; from: number; stopAt: number; stopFrom: number }, now: number) {
    if (!s.stopAt) return heldSpinPose(s.from + (now - s.start) * BLADE_SPIN_RATE, now - s.start, 0);
    // Let go: carry on round to the next whole turn, slowing down, and lower the hand.
    const k = THREE.MathUtils.clamp((now - s.stopAt) / BLADE_SETTLE_MS, 0, 1);
    const turn = Math.PI * 2;
    const end = Math.ceil(s.stopFrom / turn + 0.35) * turn;
    return heldSpinPose(s.stopFrom + (end - s.stopFrom) * (1 - (1 - k) * (1 - k)), now - s.start, k);
  }

  /**
   * How each finger folds into the palm, worked out once from the body's own bind
   * pose: about the line across the knuckles, towards the side the palm faces.
   */
  private fingerJoints(): Record<'R' | 'L', FingerJoint[]> {
    if (this.fingers) return this.fingers;
    const joints: Record<'R' | 'L', FingerJoint[]> = { R: [], L: [] };
    for (const side of ['R', 'L'] as const) {
      const find = (name: string, n: number) => this.findBone(new RegExp(`^DEF-${name}\\.?0${n}\\.?${side}$`, 'i'));
      const hand = side === 'R' ? this.handR : this.handL;
      const index = find('f_index', 1);
      const middle = find('f_middle', 1);
      const pinky = find('f_pinky', 1);
      if (!hand || !index || !middle || !pinky) continue;
      const wrist = this.bindTransform(hand).p;
      const along = this.bindTransform(middle).p.sub(wrist).normalize();
      const across = this.bindTransform(pinky).p.sub(this.bindTransform(index).p).normalize();
      const palm = along.clone().cross(across).multiplyScalar(side === 'R' ? 1 : -1).normalize();
      for (const [name, base, tip] of FINGER_FOLD) {
        const towards = name === 'thumb' ? palm.clone().multiplyScalar(0.55).addScaledVector(across, 0.85).normalize() : palm;
        for (const [n, angle] of [[1, base], [2, tip]] as const) {
          const bone = find(name, n);
          const bind = bone && this.bind.get(bone);
          if (!bone || !bind || !bone.parent) continue;
          const from = name === 'thumb' ? this.bindTransform(bone).p.sub(wrist).normalize() : along;
          const axis = from.clone().cross(towards).normalize();
          axis.applyQuaternion(this.bindTransform(bone.parent).q.invert());
          joints[side].push({ bone, bind: bind.q, axis, angle });
        }
      }
    }
    return (this.fingers = joints);
  }

  /** Hands close round what they hold; the takes leave the fingers flat. */
  private applyFingers(dt: number) {
    const armed = this.activeStance !== 'unarmed';
    const cls = armed ? this.weaponClass() : null;
    const want = {
      R: armed ? 1 : 0,
      L: !armed ? 0 : cls === 'blade' ? 0.3 : cls === 'long' || cls === 'sniper' ? 0.62 : 0.85,
    };
    const ease = Math.min(1, dt * 12);
    for (const side of ['R', 'L'] as const) {
      this.handClose[side] += (want[side] - this.handClose[side]) * ease;
      let close = this.handClose[side];
      if (close < 0.01) continue;
      if (this.fx.on) close *= 1 - this.fx.open * 0.8;
      if (side === 'L' && this.fx.on) close *= 0.4 + 0.6 * this.fx.support;
      const show = Math.min(1, this.handClose[side] * 4);
      for (const j of this.fingerJoints()[side]) {
        if (!this.upperRestore.has(j.bone)) this.upperRestore.set(j.bone, j.bone.quaternion.clone());
        j.bone.quaternion.slerp(_q.setFromAxisAngle(j.axis, j.angle * close).multiply(j.bind), show);
      }
    }
  }

  /** Roll a bone about its own length. */
  private twistBone(bone: THREE.Object3D, radians: number) {
    if (!this.upperRestore.has(bone)) this.upperRestore.set(bone, bone.quaternion.clone());
    bone.quaternion.multiply(_qa.setFromAxisAngle(UP, radians));
  }

  /** Crouched, the upper body tips forward so the pose reads as ducked down. */
  private applyCrouchLean(dt: number) {
    this.crouchLean += ((this.crouchWanted ? 1 : 0) - this.crouchLean) * Math.min(1, dt * 9);
    if (this.crouchLean < 1e-3) return;
    // The body tips forward, but a held weapon keeps pointing where the player aims:
    // the arms (and the support hand on a long gun) are turned back by the same amount.
    const armed = this.activeStance !== 'unarmed';
    const grip = armed && this.activeStance === 'rifle' ? this.captureSupportHand() : null;
    const base = this.findBone(UPPER_ROOT_BONE);
    if (base) this.pitchBone(base, CROUCH_LEAN_BASE * this.crouchLean);
    if (this.chest) this.pitchBone(this.chest, CROUCH_LEAN_CHEST * this.crouchLean);
    if (armed) {
      const back = (CROUCH_LEAN_BASE + CROUCH_LEAN_CHEST) * this.crouchLean;
      for (const arm of [this.upperArmR, this.upperArmL]) if (arm) this.pitchBone(arm, -back);
      if (grip) this.reachSupportHand(grip);
    }
  }

  // ── Base layer ──

  private actionFor(clip: THREE.AnimationClip, loop: boolean): THREE.AnimationAction {
    const key = `${clip.name}|${loop ? 'loop' : 'once'}`;
    let action = this.actions.get(key);
    if (!action) {
      // A take used both looping and one-shot needs two independent actions.
      const taken = this.actions.has(`${clip.name}|${loop ? 'once' : 'loop'}`);
      action = this.mixer.clipAction(taken ? clip.clone() : clip);
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      this.actions.set(key, action);
    }
    return action;
  }

  private rateFor(layer: AnimLayer, clip: THREE.AnimationClip, speed: number): number {
    if (layer.fit) {
      const ms =
        layer.fit === 'attack'
          ? this.attackMs
          : layer.fit === 'reload'
            ? this.reloadMs
            : layer.fit === 'flip'
              ? FLIP_DURATION_MS
              : layer.fit === 'powerup'
                ? POWERUP_ANIM_MS
                : layer.fit === 'wall'
                ? layer.slot === 'wall_climb'
                  ? CLIMB_MS
                  : layer.slot === 'wall_kick'
                    ? WALL_KICK_MS
                    : WALL_JUMP_ANIM_MS
                : CROUCH_TRANSITION_MS;
      return ms > 0 ? (clip.duration * 1000) / ms : 1;
    }
    let rate = 1;
    if (layer.paced) {
      const authored = mixamoClipSpeed(clip.name) * RIG_TO_WORLD;
      if (authored > 0 && speed > 0.4) rate = THREE.MathUtils.clamp(speed / authored, 0.7, 1.7);
    }
    return layer.reverse ? -rate : rate;
  }

  private playBase(layer: AnimLayer, speed: number) {
    const clip = this.clipFor(layer.slot) ?? this.clipFor('idle');
    if (!clip) return;
    const action = this.actionFor(clip, layer.loop);
    const slow =
      layer.slot === 'slide' ||
      layer.slot === 'flip' ||
      layer.slot === 'wall_kick' ||
      this.currentSlot === 'slide';
    this.crossfadeTo(action, layer.slot, slow ? Math.max(this.blend, 0.22) : this.blend);
    action.timeScale = this.rateFor(layer, clip, speed) * (layer.slot === 'inspect' ? INSPECT_RATE : 1);
  }

  private crossfadeTo(
    next: THREE.AnimationAction,
    slot: PlayerAnimSlot | 'custom',
    blend: number
  ) {
    this.currentSlot = slot;
    if (next === this.current) return;
    const prev = this.current;
    next.reset();
    next.timeScale = 1;
    if (prev) {
      prev.fadeOut(blend);
      next.fadeIn(blend);
    }
    next.play();
    this.current = next;
  }

  // ── Arms / torso layer ──

  /** Local transform of `node` in `clip` at `time` (bind pose where untracked). */
  private sampleLocal(node: THREE.Object3D, clip: THREE.AnimationClip, time: number) {
    const rest = this.bind.get(node);
    const p = rest?.p.clone() ?? node.position.clone();
    const q = rest?.q.clone() ?? node.quaternion.clone();
    const sampled = this.samplersFor(clip).get(node.name);
    if (sampled?.q) q.fromArray(sampled.q.evaluate(time) as unknown as number[]);
    if (sampled?.p) p.fromArray(sampled.p.evaluate(time) as unknown as number[]);
    return { p, q };
  }

  private samplersFor(clip: THREE.AnimationClip) {
    let map = this.samplerCache.get(clip);
    if (!map) {
      map = new Map();
      for (const track of clip.tracks) {
        const parsed = splitTrackName(track.name);
        if (!parsed || parsed.property === 'scale') continue;
        const entry = map.get(parsed.boneName) ?? {};
        entry[parsed.property === 'quaternion' ? 'q' : 'p'] = interpolantOf(track);
        map.set(parsed.boneName, entry);
      }
      this.samplerCache.set(clip, map);
    }
    return map;
  }

  /** Transform of `bone` relative to the avatar root, as `clip` poses it. */
  private samplePose(bone: THREE.Object3D, clip: THREE.AnimationClip, time: number) {
    const chain: THREE.Object3D[] = [];
    for (let n: THREE.Object3D | null = bone; n && n !== this.root; n = n.parent) chain.unshift(n);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const node of chain) {
      const local = this.sampleLocal(node, clip, time);
      p.add(local.p.applyQuaternion(q));
      q.multiply(local.q);
    }
    return { p, q };
  }

  private readonly found = new Map<string, THREE.Object3D | null>();
  private findBone(pattern: RegExp): THREE.Object3D | null {
    const known = this.found.get(pattern.source);
    if (known !== undefined) return known;
    let hit: THREE.Object3D | null = null;
    for (const [name, node] of this.bones) {
      if (!pattern.test(name)) continue;
      hit = node;
      break;
    }
    this.found.set(pattern.source, hit);
    return hit;
  }

  private get chestRoot() {
    return this.findBone(UPPER_ROOT_BONE);
  }
  private get handR() {
    return this.findBone(/^DEF-hand\.?R$/i);
  }
  private get handL() {
    return this.findBone(/^DEF-hand\.?L$/i);
  }
  private get palmR() {
    return this.findBone(/^DEF-f_middle\.?01\.?R$/i);
  }
  private get upperArmR() {
    return this.findBone(/^DEF-upper_?arm\.?R$/i);
  }
  private get upperArmL() {
    return this.findBone(/^DEF-upper_?arm\.?L$/i);
  }
  private get lowerArmL() {
    return this.findBone(/^DEF-forearm\.?L$/i);
  }
  private get chest() {
    return this.findBone(/^DEF-spine\.?003$/i);
  }

  /** World position of the middle of the back (for trails). False when the rig has no spine. */
  backAnchor(out: THREE.Vector3): boolean {
    const bone = this.findBone(/^DEF-spine\.?002$/i) ?? this.chest;
    if (!bone) return false;
    bone.getWorldPosition(out);
    return true;
  }

  private headingOf(clip: THREE.AnimationClip): number {
    const chest = this.chestRoot;
    if (!chest) return 0;
    const fwd = _v.set(0, 0, 1).applyQuaternion(this.samplePose(chest, clip, 0).q);
    return Math.atan2(fwd.x, fwd.z);
  }

  /**
   * Reference pose of a stance: which way the torso faces and how the right
   * hand is turned. A long gun's torso is rotated so the line from the trigger
   * hand to the support hand — the barrel — points straight ahead.
   */
  private stanceReference(stance: WeaponStance) {
    let ref = this.stanceCache.get(stance);
    if (ref !== undefined) return ref;
    ref = null;
    const idle = stance === 'unarmed' ? undefined : this.clipFor(`${stance}_idle`);
    const hand = this.handR;
    if (idle && hand) {
      let yaw = 0;
      const other = this.handL;
      if (stance === 'rifle' && other) {
        const d = this.samplePose(other, idle, 0).p.sub(this.samplePose(hand, idle, 0).p);
        if (Math.hypot(d.x, d.z) > 0.08) yaw = -Math.atan2(d.x, d.z);
      }
      const q = new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        .multiply(this.samplePose(hand, idle, 0).q);
      ref = { yaw, chestYaw: this.headingOf(idle) + yaw, hand: q };
    }
    this.stanceCache.set(stance, ref);
    return ref;
  }

  /** How far the game turns the torso so this stance's gun points ahead. */
  stanceTwist(): number {
    return this.stanceReference(this.activeStance)?.yaw ?? 0;
  }

  private buildUpper(layer: AnimLayer, clip: THREE.AnimationClip): UpperEntry {
    const samplers: UpperEntry['samplers'] = [];
    let chest: UpperEntry['chest'] = null;
    for (const track of clip.tracks) {
      const parsed = splitTrackName(track.name);
      if (!parsed || parsed.property !== 'quaternion' || !UPPER_BODY_BONE.test(parsed.boneName)) continue;
      const bone = this.bones.get(parsed.boneName);
      if (!bone) continue;
      if (UPPER_ROOT_BONE.test(parsed.boneName)) {
        // Keep the torso facing the way the stance does, whatever the hips are doing.
        const ref = this.stanceReference(this.activeStance);
        const yaw = ref ? ref.chestYaw - this.headingOf(clip) : 0;
        chest = { bone, yaw: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw) };
        continue;
      }
      samplers.push({ bone, interpolant: interpolantOf(track) });
    }
    return {
      key: `${this.activeStance}|${layer.slot}|${clip.name}`,
      clip,
      samplers,
      chest,
      time: 0,
      loop: layer.loop,
      rate: 1,
      weight: this.blend > 0 ? 0 : 1,
    };
  }

  private setUpper(layer: AnimLayer | null, speed: number) {
    const clip = layer ? this.clipFor(layer.slot) : undefined;
    const key = layer && clip ? `${this.activeStance}|${layer.slot}|${clip.name}` : '';
    if (key !== (this.upper?.key ?? '')) {
      this.upperPrev = this.upper ?? this.upperPrev;
      this.upper = layer && clip ? this.buildUpper(layer, clip) : null;
    }
    if (this.upper && layer && clip) this.upper.rate = this.rateFor(layer, clip, speed);
  }

  private applyUpper(dt: number) {
    const step = this.blend > 0 ? dt / this.blend : 1;
    if (this.upper) {
      this.upper.weight = Math.min(1, this.upper.weight + step);
      if (this.upperPrev) {
        this.writeUpper(this.upperPrev, dt);
        if (this.upper.weight >= 1) this.upperPrev = null;
      }
      this.writeUpper(this.upper, dt);
    } else if (this.upperPrev) {
      this.upperPrev.weight -= step;
      if (this.upperPrev.weight <= 0) this.upperPrev = null;
      else this.writeUpper(this.upperPrev, dt);
    }
  }

  private writeUpper(entry: UpperEntry, dt: number) {
    const duration = Math.max(entry.clip.duration, 1e-4);
    entry.time += dt * entry.rate;
    entry.time = entry.loop
      ? ((entry.time % duration) + duration) % duration
      : THREE.MathUtils.clamp(entry.time, 0, duration);

    const chest = entry.chest;
    if (chest?.bone.parent) {
      const desired = chest.yaw.clone().multiply(this.samplePose(chest.bone, entry.clip, entry.time).q);
      const parent = new THREE.Quaternion();
      for (let n: THREE.Object3D | null = chest.bone.parent; n && n !== this.root; n = n.parent) {
        parent.premultiply(n.quaternion);
      }
      this.blendBone(chest.bone, parent.invert().multiply(desired), entry.weight);
    }
    for (const s of entry.samplers) {
      this.blendBone(s.bone, _qa.fromArray(s.interpolant.evaluate(entry.time) as unknown as number[]), entry.weight);
    }
  }

  private blendBone(bone: THREE.Object3D, target: THREE.Quaternion, weight: number) {
    if (!this.upperRestore.has(bone)) this.upperRestore.set(bone, bone.quaternion.clone());
    bone.quaternion.slerp(target, weight);
  }

  /**
   * Put overridden bones back before the mixer runs: it only rewrites a bone
   * when its own value changes, so overrides would otherwise stick.
   */
  private restoreUpper() {
    this.upperRestore.forEach((q, bone) => bone.quaternion.copy(q));
    this.upperRestore.clear();
  }

  // ── Held weapon ──

  private liveTransform(node: THREE.Object3D) {
    this.root.updateWorldMatrix(true, false);
    node.updateWorldMatrix(true, false);
    const m = this.root.matrixWorld.clone().invert().multiply(node.matrixWorld);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    m.decompose(p, q, new THREE.Vector3());
    return { p, q };
  }

  /** Transform of `bone` relative to the avatar root at the bind pose. */
  private bindTransform(bone: THREE.Object3D) {
    const chain: THREE.Object3D[] = [];
    for (let n: THREE.Object3D | null = bone; n && n !== this.root; n = n.parent) chain.unshift(n);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const node of chain) {
      const b = this.bind.get(node);
      p.add((b?.p ?? node.position).clone().applyQuaternion(q));
      q.multiply(b?.q ?? node.quaternion);
    }
    return { p, q };
  }

  /** Right palm in avatar space at the bind pose. */
  bindPalm(): [number, number, number] | null {
    const palm = this.palmR;
    const hand = this.handR;
    if (!palm || !hand) return null;
    return this.bindTransform(hand).p.lerp(this.bindTransform(palm).p, 0.6).toArray();
  }

  /**
   * How the right hand is turned when the weapon points straight ahead. The
   * reload take is a handgun one, so a long gun reads it against the handgun
   * hold (faded with the take) or the barrel would swing out sideways.
   */
  private aimReference(): THREE.Quaternion | null {
    const own = this.stanceReference(this.activeStance);
    if (!own || this.activeStance !== 'rifle') return own?.hand ?? null;
    const reloading = (entry: UpperEntry | null) => Boolean(entry?.key.includes('|reload|'));
    const weight = reloading(this.upper)
      ? this.upper!.weight
      : reloading(this.upperPrev)
        ? this.upper
          ? 1 - this.upper.weight
          : this.upperPrev!.weight
        : 0;
    const gun = weight > 0 ? this.stanceReference('pistol') : null;
    if (!gun) return own.hand;
    const torso = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      own.chestYaw - gun.chestYaw
    );
    return own.hand.clone().slerp(torso.multiply(gun.hand), weight);
  }

  /**
   * Avatar-space transform for the drawn weapon: gripped in the right palm and
   * turned by however far the hand has moved from the stance's reference pose.
   * `offset` is the authored shift from the grip. Null without a stance take.
   */
  handTransform(offset: [number, number, number] = [0, 0, 0]) {
    const ref = this.aimReference();
    const hand = this.handR;
    if (!ref || !hand) return null;
    const live = this.liveTransform(hand);
    const palm = this.palmR;
    const grip = palm ? live.p.clone().lerp(this.liveTransform(palm).p, 0.6) : live.p.clone();
    const turn = live.q.multiply(_q.copy(ref).invert());
    grip.add(new THREE.Vector3(...offset).applyQuaternion(turn));
    return { position: grip, quaternion: turn };
  }

  /** Avatar-space transform for a holstered weapon, riding the upper back. */
  backTransform(authored: [number, number, number]) {
    const chest = this.chest;
    if (!chest) return null;
    const rest = this.bindTransform(chest);
    const live = this.liveTransform(chest);
    const turn = live.q.multiply(rest.q.invert());
    const position = new THREE.Vector3(...authored).sub(rest.p).applyQuaternion(turn).add(live.p);
    return { position, quaternion: turn };
  }

  /** Inverse of backTransform: the authored back position that lands on `position`. */
  backAuthored(position: THREE.Vector3): [number, number, number] | null {
    const at = this.backTransform([0, 0, 0]);
    const chest = this.chest;
    if (!at || !chest) return null;
    return position
      .clone()
      .sub(at.position)
      .applyQuaternion(at.quaternion.invert())
      .toArray() as [number, number, number];
  }

  /**
   * Place a weapon holder (a child of the avatar root's attachment group) for
   * this frame. Returns false when the avatar has no takes to drive it.
   */
  placeWeapon(
    holder: THREE.Object3D,
    opts: {
      drawn: boolean;
      /** Offset from the grip when drawn. */
      handOffset?: [number, number, number];
      /** Where the other hand goes, from where the take leaves it (weapon frame). */
      support?: [number, number, number];
      /** Authored back-carry position (avatar space). */
      backPosition?: [number, number, number];
      proc?: WeaponProcOffsets | null;
      sway?: { x: number; z: number } | null;
    }
  ): boolean {
    if (opts.drawn) {
      this.handOffset = opts.handOffset ?? [0, 0, 0];
      this.supportShift = opts.support ?? null;
      this.weaponBox = weaponBounds(holder);
    }
    const t =
      opts.drawn || !opts.backPosition
        ? this.handTransform(opts.handOffset)
        : this.backTransform(opts.backPosition);
    if (!t) return false;
    const proc = opts.drawn ? opts.proc : null;
    // A blade's swing comes from the stab take; don't swing it twice.
    const swinging = this.activeStance === 'melee' && this.isAttacking();
    if (proc && !swinging) {
      t.position.add(_v.set(0, proc.py, proc.pz).applyQuaternion(t.quaternion));
    }
    const extraX = (proc && !swinging ? proc.rx : 0) + (opts.sway?.x ?? 0);
    const extraZ = (proc && !swinging ? proc.rz : 0) + (opts.sway?.z ?? 0);
    if (extraX || extraZ) {
      t.quaternion.multiply(_q.setFromEuler(new THREE.Euler(extraX, 0, extraZ)));
    }
    if (opts.drawn) this.applyWeaponFx(t.position, t.quaternion);
    holder.position.copy(t.position);
    holder.quaternion.copy(t.quaternion);
    return true;
  }

  dispose() {
    this.restoreUpper();
    this.lids?.dispose();
    this.mixer.stopAllAction();
    this.actions.clear();
    this.upper = this.upperPrev = null;
    this.current = null;
  }
}
