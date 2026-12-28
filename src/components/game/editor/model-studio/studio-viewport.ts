/**
 * Model Studio's 3D view. Two ways of driving the avatar:
 *
 *  - pose: an editable clip is applied bone by bone (animation editing),
 *  - sim:  the game's own PlayerAnimController runs (controller test bench and
 *          the weapon inspector, so what you see is what the match does).
 */
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type {
  ArmPart,
  ArmPose,
  CustomMoveDef,
  EditorEntity,
  MapWeaponGrip,
  PlayerAnimBindings,
} from '../map-document';
import { loadPlayerAvatar } from '../player-avatar';
import { applySkinAttachments } from '../skin-attachments';
import { normalizeCharacter } from '../../renderer/asset-loader';
import { PlayerAnimController, type PlayerAnimFrame } from '../../entities/player-anim-controller';
import { prepareHeldWeapon, type WeaponGrip } from '../../entities/weapon-grip';
import type { SkinAttachment } from '@/lib/player-skins';
import type { WeaponStance, WeaponStanceSetting } from '@shared/weapon-stance';
import { mirrorPose, parseTrackId, swapSide, trackId, type Pose } from './anim-doc';
import { withMirrored } from './bone-groups';
import { parentTurn, solveArmTurn, type Turn } from '../../entities/arm-offsets';

const ARM_JOINTS: ArmPart[] = ['rightUpper', 'rightLower', 'rightHand', 'leftUpper', 'leftLower', 'leftHand'];
const sideParts = (part: ArmPart) => ARM_JOINTS.filter((p) => p.startsWith(part.startsWith('left') ? 'left' : 'right'));

export type GizmoTool =
  | 'rotate'
  | 'reach'
  | 'move'
  /** Drag both hands (and whatever they hold) together. */
  | 'hold'
  | 'weapon-move'
  | 'weapon-rotate'
  | 'weapon-scale'
  /** Animation keys: drag the free hand. */
  | 'hand-move'
  /** Weapon inspector: turn a picked arm joint, or drag a picked hand. */
  | 'arm-rotate'
  | 'arm-reach';

export type CameraView = 'front' | 'side' | 'back' | 'top' | 'angle' | 'face' | 'hand';

/** A weapon shown in the hands while a pose is being edited. */
export interface PoseWeapon {
  att: SkinAttachment;
  stance?: WeaponStanceSetting;
  authored?: MapWeaponGrip;
}

const SIDES = ['L', 'R'] as const;

export interface ViewportEvents {
  /** Clicked or box-selected bones. */
  onPickBones(names: string[], additive: boolean): void;
  /** A drag on the gizmo is starting (record undo here). */
  onGestureStart(): void;
  /** Bones changed by the gizmo, as a pose to key. */
  onPose(pose: Pose): void;
  onGrip(patch: Partial<MapWeaponGrip>): void;
  /** An animation key is being dragged; values are totals since the drag began. */
  onKeyDrag(change: KeyDrag): void;
  onGestureEnd(): void;
  /** Weapon inspector: a joint or the weapon was clicked in the view. */
  onPickPart?(part: ArmPart | 'weapon'): void;
  /** Offsets for one arm's joints after a drag, over the animation. */
  onArmDrag?(turns: ArmPose): void;
}

export interface KeyDrag {
  /** Weapon shift, avatar space. */
  pos?: [number, number, number];
  /** Turn to apply after the key's own, in the weapon's frame. */
  turn?: THREE.Quaternion;
  /** Free hand shift, avatar space. */
  hand?: [number, number, number];
}

export const IDLE_FRAME: PlayerAnimFrame = {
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

interface SimSource {
  frame: () => PlayerAnimFrame;
  paused: () => boolean;
  drawn: () => boolean;
}

/** Limb ends that can be dragged, with the joints that bend to follow. */
function reachChain(bone: string): RegExp[] | null {
  const side = /([LR])$/.exec(bone)?.[1];
  if (!side) return null;
  if (/^DEF-hand/.test(bone)) {
    return [new RegExp(`^DEF-forearm\\.?${side}$`), new RegExp(`^DEF-upper_arm\\.?${side}$`)];
  }
  if (/^DEF-foot/.test(bone)) {
    return [new RegExp(`^DEF-shin\\.?${side}$`), new RegExp(`^DEF-thigh\\.?${side}$`)];
  }
  return null;
}

export const canReach = (bone: string | null) => Boolean(bone && reachChain(bone));
const sideOf = (bone: string) => /^DEF-.*?([LR])$/.exec(bone)?.[1] ?? null;

/** Only the body roots are meant to be moved; limbs rotate. */
export const canMove = (bone: string | null) => bone === 'rig' || bone === 'DEF-spine';

const deg = THREE.MathUtils.radToDeg;
const rad = THREE.MathUtils.degToRad;

export class StudioViewport {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.05, 60);
  private orbit: OrbitControls;
  private gizmo: TransformControls;
  private proxy = new THREE.Object3D();
  /** Stands in for a simulated arm joint, which the animation rewrites every frame. */
  private handle = new THREE.Object3D();
  private jointMarkers = new THREE.Group();
  private armPart: ArmPart | null = null;
  private showJoints = false;
  private armStart: { turns: Partial<Record<ArmPart, Turn>>; locals: Map<ArmPart, THREE.Quaternion>; hand: THREE.Quaternion } | null = null;
  private markers = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private avatar: THREE.Object3D | null = null;
  private clips: THREE.AnimationClip[] = [];
  private bones = new Map<string, THREE.Object3D>();
  private bind: Pose = {};
  private selection: string[] = [];
  /** Primary bone: the last one picked, which carries the gizmo. */
  private selected: string | null = null;
  private tool: GizmoTool = 'rotate';
  private symmetry = false;
  private dragging = false;
  /** Weapon handles edit an animation key instead of the placement. */
  private keyDrag = false;
  private keyStart: { at: THREE.Vector3; turn: THREE.Quaternion } | null = null;
  /** Rotations at the start of the drag, and the tracks it is writing. */
  private dragStart = new Map<string, THREE.Quaternion>();
  private held = new Set<string>();
  private actor = new THREE.Group();
  private follow = false;
  private trail = new THREE.Group();
  private box: HTMLDivElement;
  private controller: PlayerAnimController | null = null;
  private sim: SimSource | null = null;
  private grip: WeaponGrip | null = null;
  private authored: MapWeaponGrip | null = null;
  private weaponStance: WeaponStance = 'unarmed';
  private weaponVersion = 0;
  /** Pose editing with a weapon: a controller used only to place it. */
  private prop: { controller: PlayerAnimController; stance: WeaponStance; grip: WeaponGrip } | null = null;
  private bindings: PlayerAnimBindings = {};
  private supportLock = false;
  /** World transforms of both hands, and the drag proxy, as a drag began. */
  private handsStart: { proxy: THREE.Vector3; hands: Map<string, { p: THREE.Vector3; q: THREE.Quaternion }> } | null =
    null;
  private showFingers = false;
  private raf = 0;
  private last = performance.now();
  private resizer: ResizeObserver;
  private loadVersion = 0;
  /** Called every frame before drawing (playback clock lives in the UI). */
  onFrame: ((dt: number) => void) | null = null;

  constructor(
    private host: HTMLElement,
    private events: ViewportEvents
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    Object.assign(this.renderer.domElement.style, { width: '100%', height: '100%', display: 'block' });
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x111a28);
    this.scene.add(new THREE.HemisphereLight(0xdfeaff, 0x27303f, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(2, 4, 3);
    this.scene.add(
      sun,
      new THREE.GridHelper(32, 64, 0x53627c, 0x2b374b),
      this.markers,
      this.actor,
      this.trail,
      this.handle,
      this.jointMarkers
    );
    for (const part of ARM_JOINTS) {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.03, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0x5fd3ff, depthTest: false, transparent: true, opacity: 0.9 })
      );
      marker.renderOrder = 10;
      marker.userData.part = part;
      this.jointMarkers.add(marker);
    }
    this.box = document.createElement('div');
    Object.assign(this.box.style, {
      position: 'absolute',
      display: 'none',
      border: '1px solid #ffc43d',
      background: 'rgba(255,196,61,0.12)',
      pointerEvents: 'none',
    });
    host.appendChild(this.box);
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.setView('angle');

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setSize(0.8);
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('dragging-changed', (e) => {
      this.dragging = Boolean((e as unknown as { value: boolean }).value);
      this.orbit.enabled = !this.dragging;
      this.held.clear();
      if (this.dragging && this.tool.startsWith('arm')) {
        this.armStart = this.readArm();
        this.keyStart = null;
        this.events.onGestureStart();
      } else if (this.dragging) {
        this.armStart = null;
        this.dragStart = new Map(
          [...this.bones].map(([name, bone]) => [name, bone.quaternion.clone()])
        );
        this.handsStart = this.readHands();
        const mesh = this.weaponMesh();
        this.keyStart = this.keyDrag
          ? { at: this.proxy.position.clone(), turn: mesh?.quaternion.clone() ?? new THREE.Quaternion() }
          : null;
        this.events.onGestureStart();
      } else this.events.onGestureEnd();
    });
    this.gizmo.addEventListener('objectChange', () => this.gizmoChanged());

    // Capture phase: runs before the orbit controls claim a shift-drag.
    host.addEventListener('pointerdown', this.pointerDown, true);
    window.addEventListener('pointermove', this.pointerMove);
    window.addEventListener('pointerup', this.pointerUp);

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resize();
    this.tick();
  }

  // ── Avatar ──

  async load(entity: EditorEntity | null) {
    const version = ++this.loadVersion;
    const loaded = await loadPlayerAvatar(entity);
    if (version !== this.loadVersion) return null;
    this.stopSim();
    this.clearPoseWeapon();
    if (this.avatar) this.actor.remove(this.avatar);
    normalizeCharacter(loaded.scene, 1.75);
    this.avatar = loaded.scene;
    this.actor.add(loaded.scene);
    this.clips = loaded.animations;
    this.bones.clear();
    this.bind = {};
    const tracked = new Set<string>();
    for (const clip of loaded.animations) {
      for (const t of clip.tracks) tracked.add(t.name.slice(0, t.name.lastIndexOf('.')));
    }
    loaded.scene.traverse((o) => {
      if (!o.name || this.bones.has(o.name)) return;
      if (!tracked.has(o.name) && !/^DEF-/.test(o.name)) return;
      this.bones.set(o.name, o);
      this.bind[trackId(o.name, 'quaternion')] = o.quaternion.toArray();
      this.bind[trackId(o.name, 'position')] = o.position.toArray();
      this.bind[trackId(o.name, 'scale')] = o.scale.toArray();
    });
    loaded.scene.add(this.proxy);
    this.buildMarkers();
    return { clips: loaded.animations, clipNames: loaded.clipNames, bones: [...this.bones.keys()] };
  }

  /** The clips the simulation plays: the model's takes plus saved edits. */
  setClips(clips: THREE.AnimationClip[]) {
    this.clips = clips;
  }

  animController() {
    return this.controller;
  }

  restPose(): Pose {
    return this.bind;
  }

  private resetBones() {
    for (const [id, v] of Object.entries(this.bind)) {
      const { bone, prop } = parseTrackId(id);
      this.bones.get(bone)?.[prop].fromArray(v);
    }
  }

  /** The current value of every bone a new animation should key. */
  currentPose(): Pose {
    const out: Pose = {};
    for (const [name, bone] of this.bones) {
      if (!/^DEF-/.test(name) && name !== 'rig') continue;
      out[trackId(name, 'quaternion')] = bone.quaternion.toArray();
      if (canMove(name)) out[trackId(name, 'position')] = bone.position.toArray();
    }
    return out;
  }

  applyPose(pose: Pose) {
    this.stopSim();
    // Whatever the gizmo is writing keeps the dragged value.
    const dragged = this.heldPose();
    this.resetBones();
    for (const [id, v] of Object.entries({ ...pose, ...dragged })) {
      const { bone, prop } = parseTrackId(id);
      this.bones.get(bone)?.[prop].fromArray(v);
    }
  }

  /** Live values of the tracks under the gizmo (empty unless dragging). */
  heldPose(): Pose {
    const out: Pose = {};
    if (!this.dragging) return out;
    for (const id of this.held) {
      const { bone, prop } = parseTrackId(id);
      const target = this.bones.get(bone);
      if (target) out[id] = target[prop].toArray() as number[];
    }
    return out;
  }

  isDragging() {
    return this.dragging;
  }

  /** Draw the path a bone takes through the given poses. */
  traceBone(bone: string | null, poses: Pose[]) {
    this.trail.clear();
    const target = bone ? this.bones.get(bone) : null;
    if (!target || poses.length < 2 || this.sim || this.dragging) return;
    const points = poses.map((pose) => {
      this.applyPose(pose);
      this.actor.updateMatrixWorld(true);
      return target.getWorldPosition(new THREE.Vector3());
    });
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xff7ad9, depthTest: false }));
    const dots = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: 0xffd1f1, size: 0.018, depthTest: false })
    );
    line.renderOrder = dots.renderOrder = 9;
    this.trail.add(line, dots);
  }

  // ── Test play ──

  setActor(x: number, y: number, z: number, yaw: number) {
    const shift = new THREE.Vector3(x, y * 0.6, z).sub(
      new THREE.Vector3(this.actor.position.x, this.actor.position.y * 0.6, this.actor.position.z)
    );
    this.actor.position.set(x, y, z);
    this.actor.rotation.y = yaw;
    if (this.follow) {
      this.camera.position.add(shift);
      this.orbit.target.add(shift);
    }
  }

  /** Camera chases the actor; turning the view turns the character. */
  setFollow(on: boolean) {
    this.follow = on;
    this.orbit.enablePan = !on;
    if (!on) this.setActor(0, 0, 0, 0);
    this.setView(on ? 'back' : 'angle');
  }

  cameraYaw() {
    const d = this.orbit.target.clone().sub(this.camera.position);
    return Math.atan2(d.x, d.z);
  }

  // ── Simulation (game animation controller) ──

  startSim(
    bindings: PlayerAnimBindings,
    source: SimSource,
    blendSec: number,
    customMoves?: CustomMoveDef[]
  ) {
    if (!this.avatar) return null;
    this.stopSim();
    this.clearPoseWeapon();
    this.resetBones();
    this.sim = source;
    this.controller = new PlayerAnimController(this.avatar, this.clips, bindings, {
      blendSec,
      customMoves,
    });
    return this.controller;
  }

  stopSim() {
    if (!this.controller) return;
    this.controller.dispose();
    this.controller = null;
    this.sim = null;
    this.weaponVersion++;
    this.grip = null;
    if (this.avatar) void applySkinAttachments(this.avatar, []);
    this.resetBones();
  }

  // ── Weapon while posing ──

  /**
   * Hold a weapon while editing a pose: it rides the right hand with the same
   * maths as the match, and the body is turned the way the game turns it.
   */
  async setPoseWeapon(weapon: PoseWeapon | null, bindings: PlayerAnimBindings) {
    this.clearPoseWeapon();
    const avatar = this.avatar;
    if (!avatar || !weapon) return 'unarmed' as WeaponStance;
    const version = this.weaponVersion;
    this.bindings = bindings;
    this.resetBones();
    const controller = new PlayerAnimController(avatar, this.clips, bindings);
    const held = prepareHeldWeapon(weapon.att, controller, weapon.stance, weapon.authored);
    await applySkinAttachments(avatar, [held.att]);
    if (version !== this.weaponVersion || !held.grip) {
      controller.dispose();
      return held.stance;
    }
    controller.setStance(held.stance);
    this.prop = { controller, stance: held.stance, grip: held.grip };
    this.actor.rotation.y = controller.stanceTwist();
    return held.stance;
  }

  /** The stance's own idle is being edited: aim the weapon by the new version. */
  refreshPoseReference(edited: THREE.AnimationClip) {
    if (!this.prop || !this.avatar) return;
    this.prop.controller.dispose();
    this.resetBones();
    const clips = [...this.clips.filter((c) => c.name !== edited.name), edited];
    const controller = new PlayerAnimController(this.avatar, clips, this.bindings);
    controller.setStance(this.prop.stance);
    this.prop = { ...this.prop, controller };
    this.actor.rotation.y = controller.stanceTwist();
  }

  private clearPoseWeapon() {
    this.weaponVersion++;
    if (!this.prop) return;
    this.prop.controller.dispose();
    this.prop = null;
    this.actor.rotation.y = 0;
    if (this.avatar) void applySkinAttachments(this.avatar, []);
    this.resetBones();
  }

  /** Keep the left hand where it is on the weapon while the right side is posed. */
  setSupportLock(on: boolean) {
    this.supportLock = on;
  }

  /** Put a weapon in the avatar's hand exactly as the match would. */
  async setWeapon(att: SkinAttachment | null, stance?: WeaponStanceSetting, authored?: MapWeaponGrip) {
    const avatar = this.avatar;
    if (!avatar || !this.controller) return 'unarmed' as WeaponStance;
    const version = ++this.weaponVersion;
    this.authored = authored ?? null;
    if (!att) {
      this.grip = null;
      this.weaponStance = 'unarmed';
      await applySkinAttachments(avatar, []);
      return this.weaponStance;
    }
    const held = prepareHeldWeapon(att, this.controller, stance, authored);
    this.weaponStance = held.stance;
    await applySkinAttachments(avatar, [held.att]);
    if (version !== this.weaponVersion) return held.stance;
    this.grip = held.grip;
    return held.stance;
  }

  /** Live values while editing; `setWeapon` re-seats the model afterwards. */
  setGrip(authored: MapWeaponGrip, drawn: boolean) {
    this.authored = authored;
    if (this.grip) this.grip = { ...this.grip, offset: authored.offset, arms: authored.arms, moves: authored.moves };
    const mesh = this.weaponMesh();
    if (!mesh || this.dragging) return;
    const r = drawn ? authored.rotation : (authored.backRotation ?? authored.rotation);
    mesh.rotation.set(rad(r[0]), rad(r[1]), rad(r[2]));
    mesh.scale.setScalar(authored.scale);
  }

  private weaponHolder(): THREE.Object3D | null {
    let hit: THREE.Object3D | null = null;
    this.avatar?.traverse((o) => {
      if (!hit && o.userData?.isWeaponSkin) hit = o;
    });
    return hit;
  }

  private weaponMesh() {
    return this.weaponHolder()?.children[0] ?? null;
  }

  // ── Selection & gizmo ──

  setSelection(bones: string[], tool: GizmoTool, symmetry = false) {
    this.selection = bones;
    this.selected = bones[bones.length - 1] ?? null;
    this.tool = tool;
    this.symmetry = symmetry;
    this.attachGizmo();
  }

  setShowFingers(on: boolean) {
    this.showFingers = on;
  }

  private attachGizmo() {
    if (this.dragging) return;
    const bone = this.selected ? this.bones.get(this.selected) : null;
    let target: THREE.Object3D | null = null;
    let mode: 'rotate' | 'translate' | 'scale' = 'rotate';
    if (this.tool === 'hand-move') {
      if (this.sim && this.handBone('L')) {
        target = this.proxy;
        mode = 'translate';
      }
    } else if (this.tool.startsWith('weapon')) {
      if (this.weaponHolder() && this.grip) {
        target = this.tool === 'weapon-move' ? this.proxy : this.weaponMesh();
        mode = this.tool === 'weapon-move' ? 'translate' : this.tool === 'weapon-scale' ? 'scale' : 'rotate';
      }
    } else if (this.tool.startsWith('arm')) {
      if (this.sim && this.armPart && this.controller?.armJoint(this.armPart)) {
        target = this.handle;
        mode = this.tool === 'arm-reach' && this.armPart.endsWith('Hand') ? 'translate' : 'rotate';
      }
    } else if (this.tool === 'hold') {
      if (!this.sim && this.handBone('R')) {
        target = this.proxy;
        mode = 'translate';
      }
    } else if (bone && !this.sim) {
      if (this.tool === 'reach' && canReach(this.selected)) {
        target = this.proxy;
        mode = 'translate';
      } else if (this.tool === 'move' && canMove(this.selected)) {
        target = bone;
        mode = 'translate';
      } else {
        target = bone;
      }
    }
    if (!target) {
      this.gizmo.detach();
      return;
    }
    if (this.gizmo.object !== target) this.gizmo.attach(target);
    this.gizmo.setMode(mode);
    this.gizmo.setSpace(mode === 'translate' ? 'world' : 'local');
  }

  /** Show the clickable arm joints (weapon inspector only). */
  setShowJoints(on: boolean) {
    this.showJoints = on;
  }

  /** The joint the arm handles act on (weapon inspector). */
  setArmPart(part: ArmPart | null) {
    this.armPart = part;
  }

  /** One arm as drawn now, written as offsets over the animation. */
  private readArm() {
    const part = this.armPart;
    const root = this.avatar;
    if (!part || !root || !this.controller) return null;
    const turns: Partial<Record<ArmPart, Turn>> = {};
    const locals = new Map<ArmPart, THREE.Quaternion>();
    for (const p of sideParts(part)) {
      const joint = this.controller.armJoint(p);
      if (!joint) continue;
      locals.set(p, joint.bone.quaternion.clone());
      turns[p] = solveArmTurn(joint.bone.quaternion, joint.base, parentTurn(joint.bone, root), joint.outward);
    }
    this.actor.updateMatrixWorld(true);
    const hand = this.handBone(part.startsWith('left') ? 'L' : 'R');
    return { turns, locals, hand: hand?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion() };
  }

  private armDragged() {
    const part = this.armPart;
    const start = this.armStart;
    const root = this.avatar;
    const picked = part ? this.controller?.armJoint(part) : null;
    if (!part || !start || !root || !picked || !this.controller) return;
    const turns: ArmPose = { ...start.turns };
    const solve = (p: ArmPart) => {
      const joint = this.controller!.armJoint(p)!;
      turns[p] = solveArmTurn(joint.bone.quaternion, joint.base, parentTurn(joint.bone, root), joint.outward, start.turns[p]);
    };
    // Back to how the arm was when the drag began.
    for (const [p, q] of start.locals) this.controller.armJoint(p)?.bone.quaternion.copy(q);
    this.actor.updateMatrixWorld(true);
    if (this.gizmo.getMode() === 'translate') {
      const hand = picked.bone;
      this.reach(hand.name, this.handle.position.clone());
      hand.parent!.updateWorldMatrix(true, false);
      hand.quaternion.copy(hand.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(start.hand));
      for (const p of sideParts(part)) if (start.locals.has(p)) solve(p);
    } else {
      const parent = picked.bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      picked.bone.quaternion.copy(parent.invert().multiply(this.handle.quaternion));
      solve(part);
    }
    this.events.onArmDrag?.(turns);
  }

  /** Keep the drag proxy on whatever it stands in for. */
  private followProxy() {
    if (this.dragging || !this.avatar) return;
    if (this.tool.startsWith('arm')) {
      const joint = this.armPart ? this.controller?.armJoint(this.armPart) : null;
      if (!joint) return;
      this.avatar.updateMatrixWorld(true);
      joint.bone.getWorldPosition(this.handle.position);
      joint.bone.getWorldQuaternion(this.handle.quaternion);
      return;
    }
    const source = this.tool.startsWith('weapon')
      ? this.weaponHolder()
      : this.tool === 'hand-move'
        ? this.handBone('L')
        : this.tool === 'hold'
          ? this.handBone('R')
        : this.selected
          ? this.bones.get(this.selected)
          : null;
    if (!source) return;
    this.avatar.updateMatrixWorld(true);
    this.proxy.position.copy(this.avatar.worldToLocal(source.getWorldPosition(new THREE.Vector3())));
  }

  private gizmoChanged() {
    if (!this.dragging || !this.avatar) return;
    if (this.tool.startsWith('arm')) return this.armDragged();
    if (this.keyStart) return this.keyDragged(this.keyStart);
    if (this.tool.startsWith('weapon')) return this.weaponDragged();
    if (this.tool === 'hold') return this.handsDragged();
    const name = this.selected;
    const bone = name ? this.bones.get(name) : null;
    if (!name || !bone) return;
    if (this.tool === 'move' && canMove(name)) {
      return this.emit({ [trackId(name, 'position')]: bone.position.toArray() });
    }
    // Start the locked arm from where it was so repeated moves don't drift.
    const locking = this.supportLock && !/L$/.test(name);
    if (locking) this.restoreArm('L');
    const reaching = this.tool === 'reach' && canReach(name);
    const driven = reaching
      ? this.reach(name, this.proxy.getWorldPosition(new THREE.Vector3())).map((j) => j.name)
      : [name];
    const pose: Pose = {};
    const write = (target: string, q: THREE.Quaternion) => {
      this.bones.get(target)?.quaternion.copy(q);
      pose[trackId(target, 'quaternion')] = q.toArray();
    };
    /** How far a bone turned since the drag began, in its own space. */
    const turned = (source: string) =>
      this.dragStart.get(source)!.clone().invert().multiply(this.bones.get(source)!.quaternion);
    const mirrored = (q: THREE.Quaternion) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
    for (const source of driven) write(source, this.bones.get(source)!.quaternion.clone());
    if (reaching) {
      if (this.symmetry) {
        for (const source of driven) {
          const other = swapSide(source);
          const start = this.dragStart.get(other);
          if (other !== source && start) write(other, start.clone().multiply(mirrored(turned(source))));
        }
      }
    } else {
      // Group rotate: every selected bone makes the same turn; with symmetry
      // the opposite side makes the mirrored one.
      const delta = turned(name);
      const nameSide = sideOf(name);
      const targets = this.symmetry ? withMirrored(this.selection, [...this.bones.keys()]) : this.selection;
      for (const target of targets) {
        const start = this.dragStart.get(target);
        if (target === name || !start) continue;
        const flip = this.symmetry && nameSide && sideOf(target) && sideOf(target) !== nameSide;
        write(target, start.clone().multiply(flip ? mirrored(delta) : delta));
      }
    }
    // A hand holding the gun keeps its angle while dragged, so the gun stays
    // aimed; the Rotate tool is how it gets tilted.
    const side = reaching && this.prop ? sideOf(name) : null;
    const was = side ? this.handsStart?.hands.get(side) : null;
    if (was) {
      this.actor.updateMatrixWorld(true);
      bone.parent!.updateWorldMatrix(true, false);
      write(name, bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(was.q));
    }
    if (locking && !this.symmetry) Object.assign(pose, this.followRightHand());
    this.emit(pose);
  }

  // ── Both hands ──

  private handBone(side: 'L' | 'R') {
    const pattern = new RegExp(`^DEF-hand\\.?${side}$`);
    return [...this.bones.values()].find((b) => pattern.test(b.name)) ?? null;
  }

  private readHands() {
    this.actor.updateMatrixWorld(true);
    const hands = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion }>();
    for (const side of SIDES) {
      const hand = this.handBone(side);
      if (!hand) continue;
      hands.set(side, {
        p: hand.getWorldPosition(new THREE.Vector3()),
        q: hand.getWorldQuaternion(new THREE.Quaternion()),
      });
    }
    return { proxy: this.proxy.getWorldPosition(new THREE.Vector3()), hands };
  }

  /** Hands that travel with the hold: a blade only ever takes the right one. */
  private holdingSides(): readonly ('L' | 'R')[] {
    return this.prop?.stance === 'melee' ? ['R'] : SIDES;
  }

  private armOf(side: 'L' | 'R') {
    const hand = this.handBone(side);
    if (!hand) return [];
    const upperAndFore = (reachChain(hand.name) ?? [])
      .map((pattern) => [...this.bones.values()].find((b) => pattern.test(b.name)))
      .filter((b): b is THREE.Object3D => Boolean(b));
    return [...upperAndFore, hand];
  }

  private restoreArm(side: 'L' | 'R') {
    for (const bone of this.armOf(side)) {
      const start = this.dragStart.get(bone.name);
      if (start) bone.quaternion.copy(start);
    }
    this.actor.updateMatrixWorld(true);
  }

  /** Put one hand at a world position with a world rotation; returns the keys. */
  private solveHand(side: 'L' | 'R', at: THREE.Vector3, turned: THREE.Quaternion): Pose {
    const hand = this.handBone(side);
    if (!hand) return {};
    this.reach(hand.name, at);
    hand.parent!.updateWorldMatrix(true, false);
    hand.quaternion.copy(hand.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turned));
    return Object.fromEntries(
      this.armOf(side).map((b) => [trackId(b.name, 'quaternion'), b.quaternion.toArray()])
    );
  }

  private handsDragged() {
    const start = this.handsStart;
    if (!start) return;
    const shift = this.proxy.getWorldPosition(new THREE.Vector3()).sub(start.proxy);
    const pose: Pose = {};
    for (const side of this.holdingSides()) {
      const was = start.hands.get(side);
      if (!was) continue;
      this.restoreArm(side);
      Object.assign(pose, this.solveHand(side, was.p.clone().add(shift), was.q));
    }
    this.emit(pose);
  }

  /**
   * Button-sized moves of the hold, in body space (+X left, +Y up, +Z ahead):
   * shift both hands, or turn them (and the gun) about the right hand.
   */
  nudgeHands(change: { shift?: [number, number, number]; turn?: { axis: 'x' | 'y' | 'z'; degrees: number } }) {
    if (!this.avatar || this.sim || this.dragging) return;
    this.dragStart = new Map([...this.bones].map(([name, bone]) => [name, bone.quaternion.clone()]));
    const start = this.readHands();
    const right = start.hands.get('R');
    if (!right) return;
    const body = this.avatar.getWorldQuaternion(new THREE.Quaternion());
    const shift = new THREE.Vector3(...(change.shift ?? [0, 0, 0])).applyQuaternion(body);
    const turn = new THREE.Quaternion();
    if (change.turn) {
      const axis = new THREE.Vector3(
        Number(change.turn.axis === 'x'),
        Number(change.turn.axis === 'y'),
        Number(change.turn.axis === 'z')
      ).applyQuaternion(body);
      turn.setFromAxisAngle(axis, rad(change.turn.degrees));
    }
    this.events.onGestureStart();
    const pose: Pose = {};
    for (const side of this.holdingSides()) {
      const was = start.hands.get(side);
      if (!was) continue;
      this.restoreArm(side);
      const at = was.p.clone().sub(right.p).applyQuaternion(turn).add(right.p).add(shift);
      Object.assign(pose, this.solveHand(side, at, turn.clone().multiply(was.q)));
    }
    this.events.onPose(pose);
    this.events.onGestureEnd();
  }

  private followRightHand(): Pose {
    const right = this.handsStart?.hands.get('R');
    const left = this.handsStart?.hands.get('L');
    const hand = this.handBone('R');
    if (!right || !left || !hand) return {};
    this.actor.updateMatrixWorld(true);
    const now = hand.getWorldQuaternion(new THREE.Quaternion());
    const turn = now.multiply(right.q.clone().invert());
    const at = left.p
      .clone()
      .sub(right.p)
      .applyQuaternion(turn)
      .add(hand.getWorldPosition(new THREE.Vector3()));
    return this.solveHand('L', at, turn.clone().multiply(left.q));
  }

  private emit(pose: Pose) {
    for (const id of Object.keys(pose)) this.held.add(id);
    this.events.onPose(pose);
  }

  /** Mirror the current values of the selection onto the other side. */
  mirroredSelection(): Pose {
    const pose: Pose = {};
    for (const name of this.selection) {
      const bone = this.bones.get(name);
      if (bone && sideOf(name)) pose[trackId(name, 'quaternion')] = bone.quaternion.toArray();
    }
    return mirrorPose(pose);
  }

  /** Cyclic coordinate descent over the two joints above a hand or foot. */
  private reach(name: string, target: THREE.Vector3): THREE.Object3D[] {
    const end = this.bones.get(name)!;
    const joints = (reachChain(name) ?? [])
      .map((pattern) => [...this.bones.values()].find((b) => pattern.test(b.name)))
      .filter((b): b is THREE.Object3D => Boolean(b));
    for (let i = 0; i < 12; i++) {
      for (const joint of joints) {
        joint.updateWorldMatrix(true, true);
        const origin = joint.getWorldPosition(new THREE.Vector3());
        const now = end.getWorldPosition(new THREE.Vector3()).sub(origin).normalize();
        const want = target.clone().sub(origin).normalize();
        const turn = new THREE.Quaternion().setFromUnitVectors(now, want);
        const world = joint.getWorldQuaternion(new THREE.Quaternion()).premultiply(turn);
        const parent = joint.parent!.getWorldQuaternion(new THREE.Quaternion());
        joint.quaternion.copy(parent.invert().multiply(world));
      }
    }
    return joints;
  }

  setKeyDrag(on: boolean) {
    this.keyDrag = on;
  }

  private keyDragged(start: { at: THREE.Vector3; turn: THREE.Quaternion }) {
    if (this.tool === 'weapon-rotate') {
      const mesh = this.weaponMesh();
      if (!mesh) return;
      const turn = mesh.quaternion.clone().multiply(start.turn.clone().invert());
      // The key turns the whole weapon, so the model itself goes back.
      mesh.quaternion.copy(start.turn);
      this.events.onKeyDrag({ turn });
      return;
    }
    const delta = this.proxy.position.clone().sub(start.at).toArray() as [number, number, number];
    this.events.onKeyDrag(this.tool === 'hand-move' ? { hand: delta } : { pos: delta });
  }

  private weaponDragged() {
    const drawn = this.sim?.drawn() ?? true;
    if (this.tool === 'weapon-move') {
      if (drawn) {
        const palm = this.controller?.handTransform([0, 0, 0]);
        if (!palm) return;
        const offset = this.proxy.position
          .clone()
          .sub(palm.position)
          .applyQuaternion(palm.quaternion.invert())
          .toArray() as [number, number, number];
        this.events.onGrip({ offset });
      } else {
        const back = this.controller?.backAuthored(this.proxy.position);
        if (back) this.events.onGrip({ backPosition: back });
      }
      return;
    }
    const mesh = this.weaponMesh();
    if (!mesh) return;
    if (this.tool === 'weapon-rotate') {
      const r: [number, number, number] = [deg(mesh.rotation.x), deg(mesh.rotation.y), deg(mesh.rotation.z)];
      this.events.onGrip(drawn ? { rotation: r } : { backRotation: r });
    } else {
      // Weapons scale evenly: follow whichever handle moved the most.
      const base = this.authored?.scale ?? 1;
      const s = [mesh.scale.x, mesh.scale.y, mesh.scale.z].sort(
        (a, b) => Math.abs(b - base) - Math.abs(a - base)
      )[0]!;
      const next = THREE.MathUtils.clamp(s, 0.1, 6);
      mesh.scale.setScalar(next);
      this.events.onGrip({ scale: next });
    }
  }

  private buildMarkers() {
    this.markers.clear();
    const geometry = new THREE.SphereGeometry(0.018, 10, 8);
    for (const name of this.bones.keys()) {
      if (!/^DEF-/.test(name)) continue;
      const marker = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({ color: 0x5fd3ff, depthTest: false, transparent: true, opacity: 0.85 })
      );
      marker.renderOrder = 10;
      marker.userData.bone = name;
      this.markers.add(marker);
    }
  }

  private updateJointMarkers() {
    this.jointMarkers.visible = Boolean(this.sim && this.showJoints);
    if (!this.jointMarkers.visible) return;
    for (const marker of this.jointMarkers.children as THREE.Mesh[]) {
      const part = marker.userData.part as ArmPart;
      const joint = this.controller?.armJoint(part);
      marker.visible = Boolean(joint);
      joint?.bone.getWorldPosition(marker.position);
      const on = part === this.armPart && this.tool.startsWith('arm');
      (marker.material as THREE.MeshBasicMaterial).color.setHex(on ? 0xffc43d : 0x5fd3ff);
      marker.scale.setScalar(on ? 1.35 : 1);
    }
  }

  private updateMarkers() {
    this.markers.visible = !this.sim;
    this.trail.visible = !this.sim;
    if (this.sim) return;
    for (const marker of this.markers.children as THREE.Mesh[]) {
      const name = marker.userData.bone as string;
      marker.visible = this.showFingers || this.selection.includes(name) || !/f_|thumb/.test(name);
      this.bones.get(name)?.getWorldPosition(marker.position);
      const primary = name === this.selected;
      const on = primary || this.selection.includes(name);
      (marker.material as THREE.MeshBasicMaterial).color.setHex(
        primary ? 0xffc43d : on ? 0xff8a3d : 0x5fd3ff
      );
      marker.scale.setScalar((primary ? 1.5 : on ? 1.25 : 1) * (/f_|thumb/.test(name) ? 0.55 : 1));
    }
  }

  private downAt: { x: number; y: number; box: boolean } | null = null;

  private pointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.gizmo.axis) return;
    const box = e.shiftKey && !this.sim;
    if (box) this.orbit.enabled = false;
    this.downAt = { x: e.clientX, y: e.clientY, box };
  };

  private pointerMove = (e: PointerEvent) => {
    const from = this.downAt;
    if (!from?.box) return;
    const rect = this.host.getBoundingClientRect();
    Object.assign(this.box.style, {
      display: 'block',
      left: `${Math.min(from.x, e.clientX) - rect.left}px`,
      top: `${Math.min(from.y, e.clientY) - rect.top}px`,
      width: `${Math.abs(e.clientX - from.x)}px`,
      height: `${Math.abs(e.clientY - from.y)}px`,
    });
  };

  private pointerUp = (e: PointerEvent) => {
    const from = this.downAt;
    if (!from) return;
    this.downAt = null;
    this.box.style.display = 'none';
    if (from.box) this.orbit.enabled = true;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4) this.pick(e);
    else if (from.box) this.pickBox(from, { x: e.clientX, y: e.clientY });
  };

  private pickBox(a: { x: number; y: number }, b: { x: number; y: number }) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const inside = this.markers.children.filter((marker) => {
      if (!marker.visible) return false;
      const p = marker.position.clone().project(this.camera);
      const x = rect.left + ((p.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - p.y) / 2) * rect.height;
      return (
        x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x) && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y)
      );
    });
    if (inside.length) this.events.onPickBones(inside.map((m) => m.userData.bone as string), true);
  }

  private pick(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      ),
      this.camera
    );
    if (this.sim) {
      const joint = this.jointMarkers.visible
        ? this.raycaster.intersectObjects(this.jointMarkers.children, false).find((h) => h.object.visible)
        : undefined;
      if (joint) return this.events.onPickPart?.(joint.object.userData.part as ArmPart);
      const holder = this.weaponHolder();
      if (holder && this.raycaster.intersectObject(holder, true).length) this.events.onPickPart?.('weapon');
      return;
    }
    const hit = this.raycaster
      .intersectObjects(this.markers.children, false)
      .find((h) => h.object.visible);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (hit) this.events.onPickBones([hit.object.userData.bone as string], additive);
  }

  // ── Camera & loop ──

  setView(view: CameraView) {
    const target = new THREE.Vector3(0, 0.9, 0);
    let from = new THREE.Vector3(2.3, 1.5, 2.8);
    if (view === 'front') from.set(0, 1.1, 3.6);
    if (view === 'back') from.set(0, 1.1, -3.6);
    if (view === 'side') from.set(-3.6, 1.1, 0);
    if (view === 'top') from.set(0, 4.4, 0.01);
    if (view === 'face') {
      target.y = 1.4;
      from.set(0.75, 1.55, 1.35);
    }
    const at = this.actor.position;
    target.add(at);
    from.add(at);
    if (view === 'hand') {
      const holder = this.weaponHolder();
      holder?.getWorldPosition(target);
      from = target.clone().add(new THREE.Vector3(-0.9, 0.35, 0.75));
    }
    this.camera.position.copy(from);
    this.orbit.target.copy(target);
    this.orbit.update();
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.onFrame?.(dt);
    if (this.controller && this.sim) {
      // Only a gun with a place on the back is ever put away (same as the match).
      const drawn = this.sim.drawn() || !this.authored?.backPosition || this.weaponStance === 'melee';
      this.controller.setStance(drawn ? this.weaponStance : 'unarmed');
      this.controller.setArmPose(this.grip?.arms);
      this.controller.setWeaponMoves(this.grip?.moves);
      this.controller.update(this.sim.paused() ? 0 : dt, this.sim.frame());
      const holder = this.grip ? this.weaponHolder() : null;
      const dragWeapon = this.dragging && this.tool === 'weapon-move';
      if (holder && this.grip) {
        this.controller.placeWeapon(holder, {
          drawn,
          handOffset: this.grip.offset,
          support: this.grip.support,
          backPosition: this.authored?.backPosition,
        });
        if (dragWeapon) holder.position.copy(this.proxy.position);
      }
    }
    if (this.prop && !this.sim) {
      const holder = this.weaponHolder();
      if (holder) this.prop.controller.placeWeapon(holder, { drawn: true, handOffset: this.prop.grip.offset, support: this.prop.grip.support });
    }
    this.followProxy();
    this.attachGizmo();
    this.updateMarkers();
    this.updateJointMarkers();
    this.orbit.update();
    renderInked(this.renderer, this.scene, this.camera);
  };

  dispose() {
    this.loadVersion++;
    cancelAnimationFrame(this.raf);
    this.host.removeEventListener('pointerdown', this.pointerDown, true);
    window.removeEventListener('pointermove', this.pointerMove);
    window.removeEventListener('pointerup', this.pointerUp);
    this.box.remove();
    this.resizer.disconnect();
    this.controller?.dispose();
    this.prop?.controller.dispose();
    this.gizmo.dispose();
    this.orbit.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
