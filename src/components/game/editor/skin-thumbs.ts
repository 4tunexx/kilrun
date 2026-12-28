/**
 * Pictures of skins worn by the default character, framed on the part they
 * cover. One renderer and one character are reused, one picture at a time.
 */
import * as THREE from 'three';
import { renderWhenReady } from '@/components/game/renderer/render-live';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { SkinAttachment } from '@/lib/player-skins';
import { PlayerAnimController } from '../entities/player-anim-controller';
import { normalizeCharacter } from '../renderer/asset-loader';
import { disposeRendererHard } from '../renderer/dispose-renderer';
import { resolvePlayerBindings } from './map-document';
import { loadPlayerAvatar } from './player-avatar';
import { applySkinAttachments, clearSkinAttachments, sanitizePackSkinMaterials } from './skin-attachments';
import type { TemplateFocus } from './skin-templates';

interface Frame {
  /** Bone to look at; `at` is used when the rig has no such bone. */
  bone?: string;
  at: [number, number, number];
  /** Half the height that fills the picture. */
  half: number;
  yaw: number;
  pitch: number;
}

const FRAMES: Record<TemplateFocus, Frame> = {
  head: { at: [0, 1.6, 0], half: 0.45, yaw: 0.6, pitch: 0.1 },
  torso: { at: [0, 0.98, 0], half: 0.47, yaw: 0.55, pitch: 0.08 },
  hands: { bone: 'DEF-handR', at: [-0.35, 0.65, 0], half: 0.27, yaw: -0.85, pitch: 0.2 },
  legs: { at: [0, 0.4, 0], half: 0.45, yaw: 0.6, pitch: 0.1 },
  feet: { at: [0, 0.15, 0.03], half: 0.26, yaw: 0.8, pitch: 0.35 },
  back: { at: [0, 0.98, -0.1], half: 0.82, yaw: 2.55, pitch: 0.15 },
  full: { at: [0, 0.95, 0], half: 1.02, yaw: 0.5, pitch: 0.08 },
};

const FOV = 24;

interface Rig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  avatar: THREE.Object3D;
  anim: PlayerAnimController;
  /** Back to the bind pose, so parts attach where they were authored. */
  rest: () => void;
}

let rig: Promise<Rig> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function build(): Promise<Rig> {
  const loaded = await loadPlayerAvatar(null, null);
  const avatar = loaded.scene;
  normalizeCharacter(avatar, 1.75);
  sanitizePackSkinMaterials(avatar);
  const bind: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = [];
  avatar.traverse((o) => {
    if ((o as THREE.Bone).isBone) bind.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
  });
  const names = loaded.animations.map((c) => c.name || '(unnamed)');
  const anim = new PlayerAnimController(avatar, loaded.animations, resolvePlayerBindings(undefined, names));

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#151d29');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const sun = new THREE.DirectionalLight(0xfff0dd, 1.5);
  sun.position.set(2, 3, 3);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.1);
  rim.position.set(-2, 2, -3);
  scene.add(sun, rim, avatar);
  return {
    renderer,
    scene,
    camera: new THREE.PerspectiveCamera(FOV, 1, 0.05, 30),
    avatar,
    anim,
    rest: () => {
      for (const [o, p, q, s] of bind) {
        o.position.copy(p);
        o.quaternion.copy(q);
        o.scale.copy(s);
      }
    },
  };
}

async function shoot(attachments: SkinAttachment[], focus: TemplateFocus, size: number): Promise<string> {
  // A breath between pictures, so a page full of them stays usable.
  await new Promise((next) => setTimeout(next, 0));
  const r = await (rig ??= build());
  clearSkinAttachments(r.avatar);
  r.rest();
  await applySkinAttachments(r.avatar, attachments);
  for (let i = 0; i < 4; i++) {
    r.anim.setStance('unarmed');
    r.anim.update(0.1, {
      alive: true, moving: false, speed: 0, fwd: 1, right: 0, sprint: false,
      grounded: true, crouch: false, sliding: false, flipping: false, aiming: false,
    });
  }
  r.avatar.updateMatrixWorld(true);
  const frame = FRAMES[focus];
  const target = new THREE.Vector3(...frame.at);
  const bone = frame.bone ? r.avatar.getObjectByName(frame.bone) : null;
  if (bone) {
    bone.getWorldPosition(target);
    // The bone is the wrist; the hand hangs below it.
    target.y -= 0.045;
  }
  const distance = frame.half / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  r.camera.position
    .set(Math.sin(frame.yaw) * Math.cos(frame.pitch), Math.sin(frame.pitch), Math.cos(frame.yaw) * Math.cos(frame.pitch))
    .multiplyScalar(distance)
    .add(target);
  r.camera.lookAt(target);
  r.renderer.setSize(size, size, false);
  await renderWhenReady(r.renderer, r.scene, r.camera);
  return r.renderer.domElement.toDataURL('image/jpeg', 0.9);
}

/** A picture of the character wearing these parts. */
export function renderWornShot(attachments: SkinAttachment[], focus: TemplateFocus, size = 256): Promise<string> {
  const next = queue.then(() => shoot(attachments, focus, size));
  queue = next.catch(() => undefined);
  return next;
}

/** Free the WebGL context when the editor closes. */
export function disposeWornShots() {
  const closing = rig;
  rig = null;
  if (!closing) return;
  queue = queue
    .then(async () => {
      const r = await closing;
      clearSkinAttachments(r.avatar);
      r.anim.dispose();
      disposeRendererHard(r.renderer);
    })
    .catch(() => undefined);
}
