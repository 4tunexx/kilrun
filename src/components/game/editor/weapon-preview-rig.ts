/**
 * Weapon Editor preview: poses the avatar in the weapon's stance and holds the
 * weapon exactly the way the match and Play Test do.
 */
import * as THREE from 'three';
import { resolvePlayerBindings, type MapWeaponDef, type PlayerAnimBindings } from './map-document';
import { PlayerAnimController, type WeaponProcOffsets } from '../entities/player-anim-controller';
import { resolveWeaponGrip, stanceForWeapon } from '../entities/weapon-grip';
import type { WeaponStance } from '@shared/weapon-stance';
import { shotKickStrength } from '../entities/weapon-procedural-anim';
import { weaponSfxFamily } from '@shared/sound-events';

const STANDING = {
  alive: true,
  moving: false,
  speed: 0,
  fwd: 1,
  right: 0,
  sprint: false,
  grounded: true,
  crouch: false,
  sliding: false,
  flipping: false,
  aiming: false,
};

export class WeaponPreviewRig {
  private readonly anim: PlayerAnimController;
  /** Mirrors the in-game attachment holder; the weapon group is its child. */
  private readonly holder = new THREE.Group();
  private seatKey = '';
  private seat = new THREE.Vector3();

  constructor(
    private readonly avatar: THREE.Object3D,
    clips: THREE.AnimationClip[],
    authored: PlayerAnimBindings | undefined,
    private readonly weapon: THREE.Group,
    private readonly fallbackParent: THREE.Object3D
  ) {
    const bindings = resolvePlayerBindings(
      authored,
      clips.map((c) => c.name || '(unnamed)')
    );
    this.anim = new PlayerAnimController(avatar, clips, bindings);
    avatar.add(this.holder);
  }

  stanceOf(def: MapWeaponDef, modelUrl: string | null): WeaponStance {
    return stanceForWeapon({ modelUrl, kind: def.kind, override: def.stance });
  }

  attack(def: MapWeaponDef, modelUrl: string | null) {
    this.anim.setStance(this.stanceOf(def, modelUrl));
    this.anim.triggerAttack(def.attackStyle ?? 'attack', def.cooldownMs);
    if (def.kind !== 'melee') {
      this.anim.triggerShot(shotKickStrength(weaponSfxFamily(modelUrl)));
    }
  }

  reload(durationMs: number) {
    this.anim.triggerReload(durationMs);
  }

  /**
   * Pose the avatar and, when the stance has takes, the weapon too. Returns
   * false if the caller should place the weapon at the raw authored pose.
   */
  update(
    dt: number,
    def: MapWeaponDef,
    modelUrl: string | null,
    holstered: boolean,
    proc: WeaponProcOffsets
  ): boolean {
    const stance = this.stanceOf(def, modelUrl);
    this.anim.setStance(holstered ? 'unarmed' : stance);
    this.anim.update(dt, STANDING);
    const model = this.weapon.children[0];
    if (stance === 'unarmed' || !this.anim.has(`${stance}_idle`)) {
      if (this.weapon.parent !== this.fallbackParent) this.fallbackParent.add(this.weapon);
      return false;
    }

    const grip = resolveWeaponGrip(def.holdPosition, stance, this.anim.bindPalm(), modelUrl);
    const seatKey = `${model?.uuid}|${def.holdRotation}|${def.holdScale}|${grip.seatInPalm}|${grip.along}|${grip.up}`;
    if (seatKey !== this.seatKey) {
      this.seatKey = seatKey;
      this.seat.set(0, 0, 0);
      if (model && grip.seatInPalm) {
        this.weapon.removeFromParent();
        this.weapon.position.set(0, 0, 0);
        setPose(this.weapon, def.holdRotation, def.holdScale);
        this.weapon.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(this.weapon);
        if (!b.isEmpty()) {
          const length = (b.max.z - b.min.z) * grip.along;
          this.seat.set(0, -(b.min.y + (b.max.y - b.min.y) * (grip.up ?? 0.3)), grip.up === undefined ? length : -b.min.z - length);
          if (grip.fist) this.seat.add(new THREE.Vector3(...grip.fist));
        }
      }
    }
    if (this.weapon.parent !== this.holder) this.holder.add(this.weapon);
    this.weapon.position.copy(this.seat);
    setPose(
      this.weapon,
      holstered ? def.backRotation : def.holdRotation,
      holstered ? def.backScale : def.holdScale
    );
    // Holder lives in the stance of the weapon even while the body is unarmed.
    this.anim.placeWeapon(this.holder, {
      drawn: !holstered,
      handOffset: grip.offset,
      support: grip.support,
      backPosition: def.backPosition,
      proc,
    });
    return true;
  }

  /** World position of the grip hand, for the yellow marker. */
  handPoint(target: THREE.Vector3): boolean {
    const t = this.anim.handTransform();
    if (!t) return false;
    this.avatar.updateWorldMatrix(true, false);
    target.copy(t.position).applyMatrix4(this.avatar.matrixWorld);
    return true;
  }

  dispose() {
    this.fallbackParent.add(this.weapon);
    this.holder.removeFromParent();
    this.anim.dispose();
  }
}

function setPose(
  o: THREE.Object3D,
  rotation: [number, number, number],
  scale: [number, number, number]
) {
  o.rotation.set(
    THREE.MathUtils.degToRad(rotation[0]),
    THREE.MathUtils.degToRad(rotation[1]),
    THREE.MathUtils.degToRad(rotation[2])
  );
  o.scale.set(...scale);
}
