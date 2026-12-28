import { packWeaponAttachment } from '@/lib/player-skins';
import { weaponMuzzle } from './muzzle';
import {
  AIM_TURN_SPEED,
  MOVE_TURN_SPEED,
  computeLocomotionFacingYaw,
  stepBodyYaw,
} from '../tps/locomotion-facing';
import * as THREE from 'three';
import type { NetPlayerState } from '../net/types';
import type { EditorEntity, MapWeaponGrip } from '../editor/map-document';
import { resolvePlayerBindings } from '../editor/map-document';
import { loadPlayerAvatar, fitAvatarLikeEditor } from '../editor/player-avatar';
import {
  applySkinAttachments,
  clearSkinAttachments,
  tickSkinAttachments,
  weaponSwayAngles,
  type WeaponSwayOpts,
} from '../editor/skin-attachments';
import { resolveModelSrc } from '../editor/model-scan';
import { PlayerAnimController } from './player-anim-controller';
import { createMuzzleFlash } from './muzzle-flash';
import { shotKickStrength } from './weapon-procedural-anim';
import { weaponSfxFamily } from '@shared/sound-events';
import { DRAWN_LINGER_MS, gripFor, prepareHeldWeapon, type WeaponGrip } from './weapon-grip';
import { GroundMotion } from './player-anim-select';
import type { WeaponStance, WeaponStanceSetting } from '@shared/weapon-stance';
import type { SkinAttachment } from '@/lib/player-skins';
import { PLAYER_RADIUS } from '@shared/sim-constants';
import { BODY_COLOR_NONE } from '@/lib/body-colors';
import { applyArmsOnlyMeshVisibility } from './arms-only';
import { applyTeamTint } from '@/lib/premium-skin-config';
import { customMoveSoundKey, type CustomMoveDef } from '@shared/custom-moves';
import { playSound } from '../effects/soundboard';
import type { WeaponSkinDesign } from '@/lib/weapon-skin-design';
import { isWeaponPackModelUrl } from '@shared/weapon-pack';
import {
  computeWeaponProcOffsets,
  createWeaponProcAnimState,
  resolveWeaponProcAnim,
  type WeaponProcAnimSettings,
  type WeaponProcAnimState,
} from './weapon-procedural-anim';

/** Hide collision / preview meshes so only one visible skinned body remains. */
function pruneExtraMeshes(root: THREE.Object3D) {
  let skinnedCount = 0;
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinnedCount += 1;
  });
  if (skinnedCount === 0) return;

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    mesh.visible = false;
  });

  if (skinnedCount > 1) {
    const skinned: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
    });
    skinned.sort((a, b) => {
      const ba = new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3()).length();
      const bb = new THREE.Box3().setFromObject(b).getSize(new THREE.Vector3()).length();
      return bb - ba;
    });
    skinned.slice(1).forEach((m) => {
      m.visible = false;
    });
  }
}

export interface CharacterAvatarOptions {
  /** Map's Model Studio weapon placements. */
  weaponGrips?: Record<string, MapWeaponGrip>;
  /** Map player entity — drives custom GLB + clip bindings. */
  avatarEntity?: EditorEntity | null;
  /** Purchased/equipped shop skins only (map editor skins are ignored in live play). */
  equippedSkins?: SkinAttachment[] | null;
  /** Map-authored custom moves (Player Model Studio → Moves tab). */
  customMoves?: CustomMoveDef[] | null;
}

/** How much bigger Berserk makes a body. */
const BERSERK_GROWTH = 1.55;

/** Where the Shockwave Slam is, from the synced ability stamps. */
function slamPhase(ability: { slamEndsAt?: number; slamImpactAt?: number } | undefined): 'leap' | 'impact' | null {
  if (!ability) return null;
  const now = Date.now();
  if ((ability.slamEndsAt ?? 0) > now) return 'leap';
  if ((ability.slamImpactAt ?? 0) > 0 && now - (ability.slamImpactAt ?? 0) < 650) return 'impact';
  return null;
}

export class ThreeCharacter {
  public readonly root = new THREE.Group();
  private anim: PlayerAnimController | null = null;
  private displayPos = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private hasTarget = false;
  private speed = 0;
  private facing = 0;
  /** Where the body looks (radians, 0 = +Z). */
  private bodyYaw = 0;
  private loaded = false;
  private disposed = false;
  private attackUntil = 0;
  /** Stance of the equipped weapon and how it sits in the hand. */
  private weaponStance: WeaponStance = 'unarmed';
  private weaponGrip: WeaponGrip | null = null;
  private weaponBackPosition: [number, number, number] | undefined;
  private motion = new GroundMotion();
  private seenReloadEndsAt = 0;
  private seenHealth: number | null = null;
  private currentCustomMove = '';
  private blendSec = 0.18;
  private avatarOpts: CharacterAvatarOptions;
  private avatarScene: THREE.Object3D | null = null;
  /** Berserk makes the body swell; eased 1 → BERSERK_GROWTH and back. */
  growth = 1;
  private castSeen: Record<string, number> | null = null;
  private seenInspecting = false;
  private seenFlourish = false;
  private skinTime = 0;
  private isLocal = false;
  private armsOnly = false;
  private bodyColorIndex = BODY_COLOR_NONE;
  private hasPremiumFullBody = false;
  /** Last remote weapon sync fields, compared individually every frame so
   *  the hot path avoids building a fresh template-literal string per player. */
  public syncedWeaponModelUrl = '';
  public syncedWeaponSkinId = '';
  public syncedWeaponId = '';
  private muzzleLight: THREE.PointLight | null = null;
  private muzzleUntil = 0;
  private muzzleFlash: THREE.Sprite | null = null;
  private muzzlePending = false;
  private weaponHoldPose: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  } | null = null;
  private weaponBackPose: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  } | null = null;
  private weaponCarryDrawn: boolean | null = null;
  private weaponMixer: THREE.AnimationMixer | null = null;
  private weaponActions = new Map<string, THREE.AnimationAction>();
  private weaponClipNames = { fire: '', reload: '', idle: '', equip: '' };
  private weaponProcState: WeaponProcAnimState = createWeaponProcAnimState();
  private weaponProcSettings: WeaponProcAnimSettings = resolveWeaponProcAnim(null);
  private weaponProcApplied: {
    holder: THREE.Object3D | null;
    py: number;
    pz: number;
    rx: number;
    rz: number;
  } = { holder: null, py: 0, pz: 0, rx: 0, rz: 0 };
  /** Skin bought before any weapon was equipped — applied on next equip. */
  private pendingWeaponSkin: { textureUrl?: string; design?: WeaponSkinDesign } | null = null;
  /** Remote-player change detection for procedural fire/reload. */
  public lastSeenAmmo = -1;
  public lastSeenAttackSeq = -1;
  public lastSeenReloadEndsAt = 0;
  /** Visibility power fade state — see the opacity toggle in update() below. */
  private wasInvisibleForMaterial = false;

  constructor(_username: string, isLocal: boolean, avatar?: CharacterAvatarOptions) {
    this.isLocal = isLocal;
    // Weapon finishes are applied by whoever equips the weapon; they are not
    // weapons or body parts of their own.
    this.avatarOpts = avatar
      ? { ...avatar, equippedSkins: avatar.equippedSkins?.filter((s) => !s.finishFor) }
      : {};
    this.hasPremiumFullBody = Boolean(
      avatar?.equippedSkins?.some(
        (s) => s.slot === 'fullbody' || (s as { equipSlot?: string }).equipSlot === 'fullbody'
      )
    );
    this.root.visible = false;
    void this.load();
  }

  /** Local FPS-style view: hide torso/legs, keep arms + weapon. */
  public setArmsOnly(on: boolean) {
    if (this.armsOnly === on) return;
    this.armsOnly = on;
    this.applyArmsOnlyVisibility();
  }

  private applyArmsOnlyVisibility() {
    applyArmsOnlyMeshVisibility(this.root, this.armsOnly);
  }

  private async load() {
    try {
      const entity = this.avatarOpts.avatarEntity ?? null;
      const allSkins: SkinAttachment[] = [...(this.avatarOpts.equippedSkins ?? [])];

      // Decide which premium fullbody skin (if any) actually has a loadable source.
      // We MUST guard against malformed / stripped skins where slot==='fullbody' but
      // model/customModelUrl are empty (e.g. oversized data URLs were stripped by
      // compactSkinsForMatch or the Colyseus join payload caps options). Setting
      // hasPremiumFullBody=true for such a skin would make applyTeamTint flip the
      // base body to emissive blending even though the premium model didn't load.
      const loadableFullbody =
        allSkins.find(
          (skin) =>
            (skin.slot === 'fullbody' ||
              (skin as { equipSlot?: string }).equipSlot === 'fullbody') &&
            Boolean(resolveModelSrc(skin.model, skin.customModelUrl))
        ) ?? null;
      this.hasPremiumFullBody = Boolean(loadableFullbody);

      // Avatar base: always the pack default. Fullbody costumes layer OVER it
      // via applySkinAttachments (never replace / hide the default body).
      // Body-slot meshes may hide the default after a successful rebind.
      const { scene, animations, isDefaultMannequin } =
        await loadPlayerAvatar(entity, null);
      if (this.disposed) return;

      while (this.root.children.length) {
        this.root.remove(this.root.children[0]);
      }
      const fitted = fitAvatarLikeEditor(scene, entity, isDefaultMannequin);
      pruneExtraMeshes(fitted);
      this.applyArmsOnlyVisibility();

      // Ensure base skinned meshes start visible; applySkinAttachments may
      // hide them only for a successful body-slot mesh swap (not fullbody).
      fitted.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh) mesh.visible = true;
        else if ((o as THREE.Mesh).isMesh) {
          // Keep collision/preview meshes hidden (they're not the drawable body).
          const name = String(o.name || '').toLowerCase();
          if (/collis|preview|hitbox|trigger/.test(name)) {
            (o as THREE.Mesh).visible = false;
          }
        }
      });

      this.root.add(fitted);
      this.avatarScene = scene;
      this.blendSec = Math.max(0, (entity?.animation?.blendMs ?? 120) / 1000);

      const bindings = resolvePlayerBindings(
        entity?.playerAnims,
        animations.map((c) => c.name || '(unnamed)')
      );
      // Built before skins attach, so the bones are still at their bind pose.
      this.anim = new PlayerAnimController(scene, animations, bindings, {
        life: true,
        blendSec: this.blendSec,
        customMoves: this.avatarOpts.customMoves,
      });
      const weaponIndex = allSkins.findIndex((s) => s.slot === 'weapon');
      if (weaponIndex >= 0) {
        const att = packWeaponAttachment(allSkins[weaponIndex]!);
        const url = resolveModelSrc(att.model, att.customModelUrl);
        const authored = gripFor(this.avatarOpts, url);
        if (authored) this.applyAuthoredGrip(authored);
        allSkins[weaponIndex] = this.prepareWeapon(att, att.weapon?.stance, authored);
        this.avatarOpts.equippedSkins = allSkins;
      }

      // Layer equipped skins (fullbody overlays + clothing + body swaps).
      if (allSkins.length > 0) {
        await applySkinAttachments(scene, allSkins);
        if (this.disposed) return;
        const wep = allSkins.find((s) => s.slot === 'weapon');
        this.rebindWeaponMixer({
          fire: wep?.weapon?.fireClip,
          reload: wep?.weapon?.reloadClip,
          equip: wep?.weapon?.equipClip,
        });
      }

      if (this.bodyColorIndex !== BODY_COLOR_NONE) {
        applyTeamTint(scene, this.bodyColorIndex, {
          preferEmissive: this.hasPremiumFullBody,
        });
      }

      this.loaded = true;
      this.root.visible = true;
    } catch (err) {
      if (this.disposed) return;
      console.warn('[ThreeCharacter] load failed — using simple mesh', err);
      while (this.root.children.length) this.root.remove(this.root.children[0]);
      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(PLAYER_RADIUS, 0.95, 4, 10),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.5 })
      );
      mesh.castShadow = true;
      mesh.position.y = 0.95;
      this.root.add(mesh);
      this.loaded = true;
      this.root.visible = true;
    }
  }

  /** Play weapon / punch swing (client visual — combat damage is server-side). */
  public triggerAttack(style: 'attack' | 'punch' | 'heavy' = 'attack') {
    this.attackUntil = performance.now() + DRAWN_LINGER_MS;
    if (!this.anim) return;
    const weapon = (this.avatarOpts.equippedSkins ?? []).find((s) => s.slot === 'weapon');
    this.anim.setStance(this.weaponStance);
    this.anim.triggerAttack(style, weapon?.weapon?.cooldownMs);
  }

  /** How far a charged punch is wound up, 0..1. */
  public setCharge(amount: number) {
    this.anim?.setCharge(amount);
  }

  /** Bare hands: nothing held, the body plays its unarmed set. */
  public async unequipWeapon() {
    if (this.disposed || !this.avatarScene) return;
    this.undoProceduralWeapon();
    this.weaponHoldPose = null;
    this.weaponBackPose = null;
    this.weaponBackPosition = undefined;
    this.weaponCarryDrawn = null;
    this.weaponGrip = null;
    this.weaponStance = 'unarmed';
    this.anim?.cancelReload();
    this.attackUntil = performance.now() + DRAWN_LINGER_MS;
    const rest = (this.avatarOpts.equippedSkins ?? []).filter((s) => s.slot !== 'weapon');
    this.avatarOpts.equippedSkins = rest;
    await applySkinAttachments(this.avatarScene, rest);
    if (this.disposed) return;
    this.rebindWeaponMixer({});
  }

  /** Arms-only reload pose over locomotion. Returns how long it runs (ms). */
  public triggerReload(durationMs?: number): number {
    return this.anim?.triggerReload(durationMs) ?? 0;
  }

  /** Look the weapon over (F). Returns how long it runs (ms), 0 if this avatar has no inspect take. */
  public triggerInspect(): number {
    return this.anim?.triggerInspect() ?? 0;
  }

  /** Knife only: spin it in the hand. Returns its length (ms), 0 when not holding a blade. */
  public triggerFlourish(): number {
    return this.anim?.triggerFlourish() ?? 0;
  }

  /** F still down after F F: a knife keeps spinning in the hand. */
  public setFlourishHeld(held: boolean) {
    this.anim?.setFlourishHeld(held);
  }

  public flourishSignal(): boolean {
    return this.anim?.flourishSignal() ?? false;
  }

  /** Hold the pose for a moment when a blow lands. */
  public freeze(ms: number) {
    this.anim?.freeze(ms);
  }

  /** Cartoon squash and stretch, on top of whatever scale the body has. Call after setting the scale. */
  public applySquash() {
    const s = this.anim?.squash ?? 0;
    if (!s) return;
    this.root.scale.x *= 1 - s * 0.6;
    this.root.scale.y *= 1 + s;
    this.root.scale.z *= 1 - s * 0.6;
  }

  public isFlourishing(): boolean {
    return this.anim?.isFlourishing() ?? false;
  }

  public isInspecting(): boolean {
    return this.anim?.isInspecting() ?? false;
  }

  public cancelInspect() {
    this.anim?.cancelInspect();
  }

  /** Arms-only draw pose (weapon switch), when a take is bound to Equip. */
  public triggerEquip(): number {
    return this.anim?.triggerEquip() ?? 0;
  }

  /** Carry poses of a Model Studio grip (the hand offset travels with the grip). */
  private applyAuthoredGrip(authored: MapWeaponGrip) {
    const scale: [number, number, number] = [authored.scale, authored.scale, authored.scale];
    this.weaponHoldPose = { position: [0, 0, 0], rotation: authored.rotation, scale };
    this.weaponBackPose = authored.backPosition
      ? { position: authored.backPosition, rotation: authored.backRotation ?? authored.rotation, scale }
      : null;
    this.weaponBackPosition = authored.backPosition;
    this.weaponCarryDrawn = null;
  }

  private prepareWeapon(
    att: SkinAttachment,
    stanceOverride?: WeaponStanceSetting,
    authored?: MapWeaponGrip
  ): SkinAttachment {
    const held = prepareHeldWeapon(att, this.anim, stanceOverride, authored);
    this.weaponStance = held.stance;
    this.weaponGrip = held.grip;
    return held.att;
  }

  /**
   * Everything a gun shot looks like, for you and for everyone watching you:
   * muzzle flash, the weapon's own clip (or procedural kick) and body recoil.
   */
  public fireShot(opts: { fireClip?: string } = {}) {
    this.attackUntil = performance.now() + DRAWN_LINGER_MS;
    if (!opts.fireClip || !this.playWeaponClip(opts.fireClip, false)) this.playWeaponFireClip();
    const weapon = (this.avatarOpts.equippedSkins ?? []).find((s) => s.slot === 'weapon');
    if (weapon?.weapon?.kind === 'melee' || this.weaponStance === 'melee') return;
    // Placed during the next update, once the gun is where this frame shows it.
    this.muzzlePending = true;
    const family = weaponSfxFamily(weapon?.customModelUrl || weapon?.model || this.syncedWeaponId);
    this.anim?.triggerShot(shotKickStrength(family));
  }

  /** World position of the gun's front end; false with nothing in hand. */
  public muzzleWorld(out: THREE.Vector3): boolean {
    const holder = this.findWeaponHolder();
    if (!holder) return false;
    return weaponMuzzle(holder, out);
  }

  private showMuzzleFlash() {
    const tip = new THREE.Vector3();
    if (!this.muzzleWorld(tip)) return;
    if (!this.muzzleFlash) {
      this.muzzleFlash = createMuzzleFlash();
      this.root.add(this.muzzleFlash);
    }
    this.muzzleFlash.position.copy(this.root.worldToLocal(tip));
    this.muzzleFlash.material.rotation = Math.random() * Math.PI * 2;
    this.muzzleFlash.visible = true;
    // A real light only for your own gun: one per body would stall the renderer.
    if (this.isLocal) {
      if (!this.muzzleLight) {
        this.muzzleLight = new THREE.PointLight(0xffcc88, 0, 2.5, 2);
        this.root.add(this.muzzleLight);
      }
      this.muzzleLight.position.copy(this.muzzleFlash.position);
      this.muzzleLight.intensity = 2.4;
    }
    this.muzzleUntil = performance.now() + 55;
  }

  private fadeMuzzleFlash() {
    if (!this.muzzleUntil || performance.now() < this.muzzleUntil) return;
    this.muzzleUntil = 0;
    if (this.muzzleFlash) this.muzzleFlash.visible = false;
    if (this.muzzleLight) this.muzzleLight.intensity = 0;
  }

  /** Bind AnimationMixer to the hand weapon mesh (uses GLB clips if present). */
  private rebindWeaponMixer(clipHints?: {
    fire?: string;
    reload?: string;
    idle?: string;
    equip?: string;
  }) {
    this.weaponMixer?.stopAllAction();
    this.weaponMixer = null;
    this.weaponActions.clear();
    if (!this.avatarScene) return;
    const hits: THREE.Object3D[] = [];
    this.avatarScene.traverse((o) => {
      if (o.userData?.isWeaponSkin) hits.push(o);
    });
    const holder = hits[0];
    if (!holder) return;
    const found: THREE.AnimationClip[] = [];
    const pushClips = (o: THREE.Object3D) => {
      const nested = o.userData?.gltfClips as THREE.AnimationClip[] | undefined;
      if (nested?.length) found.push(...nested);
    };
    pushClips(holder);
    holder.traverse(pushClips);
    if (!found.length) {
      // Clip-less weapon (FBX pack / most GLBs): procedural draw + the
      // avatar's upper-body equip pose. Previously this returned before
      // triggerEquip, so clip-less weapons never played any equip at all.
      this.weaponProcState.equipAt = performance.now();
      this.triggerEquip();
      return;
    }
    const target =
      holder.children[0] && !holder.children[0].userData?.isWeaponSkin
        ? holder.children[0]
        : holder;
    this.weaponMixer = new THREE.AnimationMixer(target);
    for (const clip of found) {
      const action = this.weaponMixer.clipAction(clip);
      this.weaponActions.set((clip.name || 'clip').toLowerCase(), action);
      if (clip.name) this.weaponActions.set(clip.name, action);
    }
    this.weaponClipNames = {
      fire: clipHints?.fire || '',
      reload: clipHints?.reload || '',
      idle: clipHints?.idle || '',
      equip: clipHints?.equip || '',
    };
    if (this.weaponClipNames.equip && this.playWeaponClip(this.weaponClipNames.equip, false)) {
      const idleName = this.weaponClipNames.idle;
      if (idleName) {
        this.weaponMixer.addEventListener('finished', () => this.playWeaponClip(idleName, true));
      }
    } else {
      this.weaponProcState.equipAt = performance.now();
      if (this.weaponClipNames.idle) this.playWeaponClip(this.weaponClipNames.idle, true);
    }
    this.triggerEquip();
  }

  /**
   * Procedural weapon motion for actions the weapon mesh has no clip for.
   * Called for the local player on input and for remote players when their
   * synced ammo / reload state changes.
   */
  public playProceduralWeapon(action: 'fire' | 'reload' | 'equip', durationMs?: number) {
    const now = performance.now();
    if (action === 'fire') this.weaponProcState.fireAt = now;
    else if (action === 'equip') this.weaponProcState.equipAt = now;
    else {
      this.weaponProcState.reloadAt = now;
      if (durationMs && durationMs > 0) this.weaponProcState.reloadMs = durationMs;
    }
  }

  /** Remove last frame's procedural offsets (call before anything writes the pose). */
  private undoProceduralWeapon() {
    const a = this.weaponProcApplied;
    if (a.holder) {
      a.holder.position.y -= a.py;
      a.holder.position.z -= a.pz;
      a.holder.rotation.x -= a.rx;
      a.holder.rotation.z -= a.rz;
    }
    a.holder = null;
    a.py = a.pz = a.rx = a.rz = 0;
  }

  /** Weapon push-back from the last shot (Combat / Weapon Editor "kick Z"). */
  private weaponKickZ = 0;

  public kickWeapon(amount: number) {
    this.weaponKickZ = Math.max(this.weaponKickZ, amount);
  }

  private proceduralOffsets() {
    const weapon = (this.avatarOpts.equippedSkins ?? []).find((s) => s.slot === 'weapon');
    const o = computeWeaponProcOffsets(
      this.weaponProcState,
      performance.now(),
      weapon?.weapon?.kind ?? 'hitscan',
      this.weaponProcSettings
    );
    return this.weaponKickZ > 0.0005 ? { ...o, pz: o.pz + this.weaponKickZ } : o;
  }

  /** Add this frame's procedural offsets on top of carry pose + sway. */
  private applyProceduralWeapon() {
    const holder = this.findWeaponHolder();
    if (!holder) return;
    const o = this.proceduralOffsets();
    if (!o.py && !o.pz && !o.rx && !o.rz) return;
    holder.position.y += o.py;
    holder.position.z += o.pz;
    holder.rotation.x += o.rx;
    holder.rotation.z += o.rz;
    this.weaponProcApplied = { holder, ...o };
  }

  /**
   * Play a clip on the equipped weapon mesh.
   * Falls back to fuzzy match (name includes "fire" / "reload").
   */
  public playWeaponClip(preferred?: string, loop = false) {
    if (!this.weaponMixer || this.weaponActions.size === 0) return false;
    let action: THREE.AnimationAction | undefined;
    if (preferred) {
      action =
        this.weaponActions.get(preferred) ||
        this.weaponActions.get(preferred.toLowerCase());
    }
    if (!action && preferred) {
      const want = preferred.toLowerCase();
      for (const [name, a] of this.weaponActions) {
        if (name.toLowerCase().includes(want)) {
          action = a;
          break;
        }
      }
    }
    if (!action) {
      // Fuzzy defaults
      const hint = (preferred || '').toLowerCase();
      const fuzzy =
        hint.includes('reload') || hint === 'reload'
          ? 'reload'
          : hint.includes('idle')
            ? 'idle'
            : 'fire';
      for (const [name, a] of this.weaponActions) {
        if (name.toLowerCase().includes(fuzzy)) {
          action = a;
          break;
        }
      }
    }
    if (!action) return false;
    this.weaponMixer.stopAllAction();
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.fadeIn(0.05).play();
    return true;
  }

  public playWeaponFireClip() {
    this.attackUntil = performance.now() + DRAWN_LINGER_MS;
    const name = this.weaponClipNames.fire || 'fire';
    if (
      !this.playWeaponClip(name, false) &&
      !this.playWeaponClip('shoot', false) &&
      !this.playWeaponClip('attack', false)
    ) {
      this.playProceduralWeapon('fire');
    }
  }

  public playWeaponReloadClip(durationMs?: number) {
    const name = this.weaponClipNames.reload || 'reload';
    if (!this.playWeaponClip(name, false)) this.playProceduralWeapon('reload', durationMs);
  }

  /** Apply gameplay body color (Deathrun / Horde / Competitive). Safe to call before/after load. */
  public setBodyColor(index: number) {
    const next = Number.isFinite(index) ? Math.trunc(index) : BODY_COLOR_NONE;
    if (next === this.bodyColorIndex) return;
    this.bodyColorIndex = next;
    if (!this.avatarScene) return;
    applyTeamTint(this.avatarScene, this.bodyColorIndex, {
      preferEmissive: this.hasPremiumFullBody,
    });
  }

  /** Hot-swap hand weapon mesh after Horde/Competitive shop buy. */
  public async equipWeaponMesh(
    modelUrl: string,
    combat?: {
      kind?: string;
      damage?: number;
      range?: number;
      cooldownMs?: number;
      coneRadians?: number;
      textureUrl?: string;
      /** Skin Maker design — overrides textureUrl with live finish materials. */
      skinDesign?: WeaponSkinDesign | null;
      /** Weapon Editor → Anims procedural motion tuning. */
      procAnim?: Partial<WeaponProcAnimSettings> | null;
      fireClip?: string;
      reloadClip?: string;
      idleClip?: string;
      equipClip?: string;
      /** Weapon Editor override for the body animation set. */
      stance?: WeaponStanceSetting;
      holdPosition?: [number, number, number];
      holdRotation?: [number, number, number];
      holdScale?: [number, number, number];
      backPosition?: [number, number, number];
      backRotation?: [number, number, number];
      backScale?: [number, number, number];
    }
  ) {
    if (this.disposed || !this.avatarScene) return;
    this.undoProceduralWeapon();
    this.weaponProcSettings = resolveWeaponProcAnim(combat?.procAnim);
    const prevWeapon = (this.avatarOpts.equippedSkins ?? []).find((s) => s.slot === 'weapon');
    // Match shop skin overrides VP texture; otherwise keep prior / VP texture.
    const pending = this.pendingWeaponSkin;
    this.pendingWeaponSkin = null;
    // A skin only stays on across re-equips of the very same model.
    const sameModel = prevWeapon?.customModelUrl === modelUrl ? prevWeapon : undefined;
    const textureUrl = combat?.textureUrl || sameModel?.textureUrl || pending?.textureUrl;
    // An explicit `null` clears the design; undefined keeps the current skin.
    const weaponSkinDesign =
      combat?.skinDesign === null
        ? undefined
        : combat?.skinDesign ?? sameModel?.weaponSkinDesign ?? pending?.design;
    const hasHold = !!(combat?.holdPosition || combat?.holdRotation || combat?.holdScale);
    const hasBack = !!(combat?.backPosition || combat?.backRotation || combat?.backScale);
    // No Weapon Editor pose on this map: grip the weapon on the actual hand
    // bone (follows every animation) instead of the old [0,0,0] placement,
    // which left the weapon lying at the player's feet.
    const gripAtHand = !hasHold && !hasBack;
    const gunLike = (combat?.kind ?? 'hitscan') !== 'melee' || isWeaponPackModelUrl(modelUrl);
    this.weaponHoldPose = gripAtHand
      ? null
      : {
          position: combat?.holdPosition ?? [0, 0, 0],
          rotation: combat?.holdRotation ?? [0, 0, 0],
          scale: combat?.holdScale ?? [1, 1, 1],
        };
    this.weaponBackPose = hasBack
      ? {
          position: combat?.backPosition ?? [0, 0, 0],
          rotation: combat?.backRotation ?? [0, 0, 0],
          scale: combat?.backScale ?? [1, 1, 1],
        }
      : null;
    this.weaponCarryDrawn = null;
    let weaponAtt: SkinAttachment = {
      id: `shop-weapon-${Date.now()}`,
      slot: 'weapon',
      customModelUrl: modelUrl,
      textureUrl,
      weaponSkinDesign,
      attachMode: gripAtHand ? 'bone' : 'body',
      bone: 'hand_r',
      gripAtBone: gripAtHand,
      position: combat?.holdPosition ?? [0, 0, 0],
      rotation: combat?.holdRotation ?? (gripAtHand && gunLike ? [0, -90, 0] : [0, 0, 0]),
      scale: combat?.holdScale ?? [1, 1, 1],
      weapon: combat
        ? {
            kind: (combat.kind as 'melee' | 'hitscan' | 'cosmetic') || 'hitscan',
            damage: combat.damage ?? 25,
            range: combat.range ?? 14,
            cooldownMs: combat.cooldownMs ?? 350,
            coneRadians: combat.coneRadians ?? 0.18,
            fireClip: combat.fireClip,
            reloadClip: combat.reloadClip,
            equipClip: combat.equipClip,
          }
        : undefined,
    };
    this.weaponBackPosition = combat?.backPosition;
    const authored = gripFor(this.avatarOpts, modelUrl);
    if (authored) this.applyAuthoredGrip(authored);
    weaponAtt = this.prepareWeapon(weaponAtt, combat?.stance, authored);
    // A freshly bought weapon starts drawn long enough to be seen in hand.
    this.attackUntil = performance.now() + DRAWN_LINGER_MS;
    this.anim?.cancelReload();
    const rest = (this.avatarOpts.equippedSkins ?? []).filter((s) => s.slot !== 'weapon');
    const next = [...rest, weaponAtt];
    this.avatarOpts.equippedSkins = next;
    await applySkinAttachments(this.avatarScene, next);
    if (this.disposed) return;
    this.rebindWeaponMixer({
      fire: combat?.fireClip || prevWeapon?.weapon?.fireClip,
      reload: combat?.reloadClip || prevWeapon?.weapon?.reloadClip,
      idle: combat?.idleClip,
      equip: combat?.equipClip,
    });
    this.applyWeaponCarryPose(true);
  }

  private findWeaponHolder(): THREE.Object3D | null {
    if (!this.avatarScene) return null;
    const hits: THREE.Object3D[] = [];
    this.avatarScene.traverse((o) => {
      if (o.userData?.isWeaponSkin) hits.push(o);
    });
    return hits[0] ?? null;
  }

  private applyWeaponCarryPose(drawn: boolean) {
    const pose = drawn ? this.weaponHoldPose : this.weaponBackPose ?? this.weaponHoldPose;
    if (!pose) return;
    const holder = this.findWeaponHolder();
    if (!holder) return;
    holder.position.set(...pose.position);
    const mesh =
      holder.children[0] && !holder.children[0].userData?.isWeaponSkin
        ? holder.children[0]
        : holder;
    mesh.rotation.set(
      THREE.MathUtils.degToRad(pose.rotation[0]),
      THREE.MathUtils.degToRad(pose.rotation[1]),
      THREE.MathUtils.degToRad(pose.rotation[2])
    );
    mesh.scale.set(...pose.scale);
    this.weaponCarryDrawn = drawn;
  }

  /** Paint an equipped weapon skin (texture) onto the current hand weapon mesh. */
  public async applyWeaponSkinTexture(textureUrl: string, skinDesign?: WeaponSkinDesign | null) {
    if (this.disposed || !this.avatarScene || (!textureUrl && !skinDesign)) return;
    const skins = this.avatarOpts.equippedSkins ?? [];
    const weapon = skins.find((s) => s.slot === 'weapon');
    if (!weapon) {
      // No weapon in hand yet — remember the skin for the next equip. (This
      // used to attach a model-less placeholder, which rendered as a 30cm
      // grey box stuck to the player.)
      this.pendingWeaponSkin = { textureUrl: textureUrl || undefined, design: skinDesign ?? undefined };
      return;
    }
    const nextWeapon: SkinAttachment = {
      ...weapon,
      textureUrl: textureUrl || weapon.textureUrl,
      weaponSkinDesign: skinDesign ?? undefined,
    };
    const next = [...skins.filter((s) => s.slot !== 'weapon'), nextWeapon];
    this.avatarOpts.equippedSkins = next;
    await applySkinAttachments(this.avatarScene, next);
    if (this.disposed) return;
    this.weaponCarryDrawn = null; // re-attached: re-apply the carry pose
    this.rebindWeaponMixer({
      fire: nextWeapon.weapon?.fireClip,
      reload: nextWeapon.weapon?.reloadClip,
      equip: nextWeapon.weapon?.equipClip,
    });
  }

  public update(
    player: NetPlayerState,
    dt: number,
    cameraYaw?: number,
    moveWish?: { fwd: number; strafe: number },
    /** GTA aim: face camera and strafe — ignore locomotion turn. */
    aimHeld?: boolean,
    weaponSway?: Omit<WeaponSwayOpts, 'moving'>
  ) {
    if (this.disposed) return;
    // Strip last frame's procedural weapon offsets before carry pose / sway
    // write the holder, so they never accumulate.
    this.undoProceduralWeapon();

    // Inlined toThree() swizzle (sim x,y,z -> Three lateral,up,forward) to
    // avoid allocating a throwaway array every character, every frame.
    this.targetPos.set(player.y, player.z ?? 0, player.x);

    if (!this.hasTarget) {
      this.displayPos.copy(this.targetPos);
      this.hasTarget = true;
    } else {
      if (this.displayPos.distanceTo(this.targetPos) > 6) {
        this.displayPos.copy(this.targetPos);
      } else {
        // Local player: sharper follow (light client prediction feel).
        // Remotes: softer interpolate for lag smoothing.
        const sharpness = this.isLocal ? 28 : 14;
        const alpha = 1 - Math.pow(0.001, dt * sharpness);
        // Height (Three Y == sim z) gets its own, much sharper snap while
        // grounded: the server already computes an exact continuous ramp
        // height every tick (toThree maps sim z -> Three Y), but lerping it
        // at the same soft rate as horizontal lag-hiding meant the display
        // height visibly lagged behind the true ramp surface while walking
        // uphill — legs sinking into the ramp mesh. Ungrounded (falling/
        // jumping) keeps the normal rate so jumps still look smooth.
        const vertSharpness = player.isGrounded ? 40 : sharpness;
        const vertAlpha = 1 - Math.pow(0.001, dt * vertSharpness);
        this.displayPos.x += (this.targetPos.x - this.displayPos.x) * alpha;
        this.displayPos.z += (this.targetPos.z - this.displayPos.z) * alpha;
        this.displayPos.y += (this.targetPos.y - this.displayPos.y) * vertAlpha;
      }
      const dx = this.targetPos.x - this.displayPos.x;
      const dz = this.targetPos.z - this.displayPos.z;
      this.speed = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
      if (Math.hypot(dx, dz) > 0.002) {
        this.facing = Math.atan2(dx, dz);
      }
    }

    // Local prediction lead: nudge display along wish dir while grounded.
    if (this.isLocal && moveWish && player.isGrounded && player.isAlive) {
      const lead = 0.085;
      const yaw = typeof cameraYaw === 'number' ? cameraYaw : player.cameraYaw;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const fx = moveWish.fwd * sin + moveWish.strafe * -cos;
      const fz = moveWish.fwd * cos + moveWish.strafe * sin;
      this.displayPos.x += fx * lead;
      this.displayPos.z += fz * lead;
    }

    this.root.position.copy(this.displayPos);

    // Aiming or shooting faces the camera; otherwise the body turns to where it
    // is going. A flip keeps its facing so the camera can look around freely.
    const lookYaw = typeof cameraYaw === 'number' ? cameraYaw : player.cameraYaw;
    const locked = !!aimHeld || performance.now() < this.attackUntil;
    if (player.isAlive && !player.isFlipping) {
      let targetYaw = this.bodyYaw;
      if (player.customMoves?.wallAction) targetYaw = this.bodyYaw; // hold the pose's facing
      else if (player.wallRunSide) targetYaw = this.facing;
      else if (locked) targetYaw = lookYaw;
      else if (this.isLocal && moveWish) {
        targetYaw = computeLocomotionFacingYaw(lookYaw, moveWish.fwd, moveWish.strafe, this.bodyYaw);
      } else if (this.speed > 0.5) targetYaw = this.facing;
      this.bodyYaw = stepBodyYaw(this.bodyYaw, targetYaw, dt, locked ? AIM_TURN_SPEED : MOVE_TURN_SPEED);
    }
    this.root.rotation.y = this.bodyYaw;

    this.motion.track(this.displayPos.x, this.displayPos.z, dt);

    // Other players' inspections arrive as a synced flag (yours is started locally).
    if (!this.isLocal) {
      const flourish = !!player.customMoves?.flourish;
      const inspecting = !!player.customMoves?.inspecting && !flourish;
      // A flourish starts on the flag's rising edge and runs its own length.
      if (flourish && !this.seenFlourish) this.anim?.triggerFlourish();
      this.anim?.setFlourishHeld(flourish);
      if (inspecting && !this.seenInspecting) this.anim?.triggerInspect();
      else if (!inspecting && this.seenInspecting) this.anim?.cancelInspect();
      this.seenInspecting = inspecting;
      this.seenFlourish = flourish;
    }

    const reloadEndsAt = player.reloadEndsAt ?? 0;
    const reloading = reloadEndsAt > Date.now();
    if (reloading && reloadEndsAt !== this.seenReloadEndsAt) {
      this.anim?.triggerReload(player.weaponReloadMs || reloadEndsAt - Date.now());
    } else if (!reloading && this.seenReloadEndsAt) {
      this.anim?.cancelReload();
    }
    this.seenReloadEndsAt = reloading ? reloadEndsAt : 0;

    const hasBackCarry = this.weaponGrip ? !!this.weaponBackPosition : !!this.weaponBackPose;
    // A blade is never put away: it belongs in the hand.
    const drawn = !hasBackCarry || this.weaponStance === 'melee' || locked || reloading;
    if (this.weaponBackPose && drawn !== this.weaponCarryDrawn) this.applyWeaponCarryPose(drawn);

    // Always show loaded mesh (die clip needs corpse visible)
    this.root.visible = this.loaded;

    // Visibility power: the server syncs `ability.visibilityEndsAt` for
    // every player (same field the HUD cooldown ring already reads), but
    // until now nothing on the render side ever consumed it — the power
    // deducted energy and started a cooldown but had zero observable effect
    // on anyone, including the player who activated it. Fades this
    // character's materials (matches Play Test's identical self-check
    // fade, which explicitly noted there were no other players there to
    // actually hide it from) — now applied uniformly for local AND remote
    // characters, so it's finally visible to opponents too.
    const invisibleNow = (player.ability?.visibilityEndsAt ?? 0) > Date.now();
    if (invisibleNow !== this.wasInvisibleForMaterial) {
      this.wasInvisibleForMaterial = invisibleNow;
      this.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          std.transparent = true;
          std.opacity = invisibleNow ? 0.25 : 1;
          std.needsUpdate = true;
        }
      });
    }

    const gait = this.motion.gait(
      this.bodyYaw,
      locked,
      moveWish?.fwd ?? 0,
      moveWish?.strafe ?? 0
    );

    const activeCustomMoveId = player.customMoves?.activeMoveId ?? '';
    if (activeCustomMoveId !== this.currentCustomMove) {
      this.currentCustomMove = activeCustomMoveId;
      // Custom moves aren't client-predicted, so this is the one place your
      // own plays.
      // Others hear it from where this body is (see spatial-sfx).
      if (activeCustomMoveId && this.isLocal) playSound(customMoveSoundKey(activeCustomMoveId));
    }

    {
      const raging = (player.ability?.berserkEndsAt ?? 0) > Date.now() && player.isAlive;
      const target = raging ? BERSERK_GROWTH : 1;
      this.growth += (target - this.growth) * Math.min(1, dt * 7);
      if (Math.abs(this.growth - target) < 0.002) this.growth = target;
      // Your own scale is set by the engine (it folds `growth` in); everyone else's here.
      if (!this.isLocal) this.root.scale.setScalar(this.growth);
    }

    if (player.ability) {
      const now = Date.now();
      const cur: Record<string, number> = {
        berserk: player.ability.berserkEndsAt ?? 0,
        thunder: player.ability.thunderEndsAt ?? 0,
        bullet: player.ability.bulletEndsAt ?? 0,
        visibility: player.ability.visibilityEndsAt ?? 0,
      };
      if (this.castSeen) {
        for (const k of Object.keys(cur)) {
          if (cur[k] > 0 && cur[k] !== this.castSeen[k] && cur[k] > now - 300 && player.isAlive) {
            this.anim?.triggerPowerCast();
            break;
          }
        }
      }
      this.castSeen = cur;
    }

    if (this.seenHealth !== null && player.health < this.seenHealth && player.isAlive) {
      this.anim?.triggerHit(Math.min(1.4, 0.5 + (this.seenHealth - player.health) / 40));
    }
    this.seenHealth = player.health;

    if (this.anim) {
      // A holstered weapon leaves the hands free, so the body plays unarmed.
      this.anim.setStance(drawn ? this.weaponStance : 'unarmed');
      this.anim.setArmPose(this.weaponGrip?.arms);
      this.anim.setWeaponMoves(this.weaponGrip?.moves);
      this.anim.setAimPitch(locked ? this.aimPitch : 0);
      this.anim.setVitality(player.health / 100);
      this.anim.update(dt, {
        alive: player.isAlive,
        ...gait,
        sprint: !!player.isSprinting,
        grounded: player.isGrounded,
        crouch: !!player.isCrouching,
        sliding: !!player.isSliding,
        flipping: !!player.isFlipping,
        aiming: !!aimHeld,
        facingLocked: locked,
        wallRun: player.wallRunSide ?? 0,
        wallAction: player.customMoves?.wallAction ?? 0,
        powerupFx: player.customMoves?.powerupFx,
        slam: slamPhase(player.ability),
        flying: (player.ability?.flyEndsAt ?? 0) > Date.now(),
        grappling: (player.ability?.hookEndsAt ?? 0) > Date.now(),
        customMoveId: activeCustomMoveId,
      });
    }
    if (!this.isLocal) this.applySquash();
    this.weaponMixer?.update(dt);
    this.fadeMuzzleFlash();
    this.skinTime += dt;
    this.weaponKickZ *= Math.max(0, 1 - dt * 12);
    const sway = weaponSway ? { ...weaponSway, moving: gait.speed > 0.3 } : undefined;
    if (this.avatarScene) {
      tickSkinAttachments(this.avatarScene, dt, this.skinTime, this.weaponGrip ? undefined : sway);
    }
    const holder = this.weaponGrip ? this.findWeaponHolder() : null;
    if (holder && this.weaponGrip && this.anim) {
      this.anim.placeWeapon(holder, {
        drawn,
        handOffset: this.weaponGrip.offset,
        support: this.weaponGrip.support,
        backPosition: this.weaponBackPosition,
        proc: this.proceduralOffsets(),
        sway: sway ? weaponSwayAngles(this.skinTime, sway) : null,
      });
    } else {
      this.applyProceduralWeapon();
    }
    if (this.muzzlePending) {
      this.muzzlePending = false;
      this.showMuzzleFlash();
    }
  }

  /** Turn the body to face `yaw` at once (spawn pose for practice bots). */
  public setBodyYaw(yaw: number) {
    this.bodyYaw = yaw;
    this.facing = yaw;
    this.root.rotation.y = yaw;
  }

  /** Camera pitch of this player's crosshair (radians, + = up). */
  public aimPitch = 0;

  /** World position of the middle of the back, for trails (falls back to chest height above the feet). */
  public backAnchor(out: THREE.Vector3): THREE.Vector3 {
    if (this.anim?.backAnchor(out)) return out;
    return out.set(this.root.position.x, this.root.position.y + 1.0, this.root.position.z);
  }

  /** The direction the body faces, for moves that go "backwards". */
  public get facingYaw(): number {
    return this.bodyYaw;
  }

  public destroy() {
    this.disposed = true;
    this.anim?.dispose();
    this.anim = null;
    this.weaponMixer?.stopAllAction();
    this.weaponMixer = null;
    this.weaponActions.clear();
    // Equipped skin/weapon attachments live under avatarScene and own cloned
    // materials + textures (see clearSkinAttachments's doc comment) — never
    // freed on teardown before this, leaking one full material+texture set
    // per departed/reconnected player for the rest of the session.
    if (this.avatarScene) clearSkinAttachments(this.avatarScene);
    this.root.removeFromParent();
  }
}
