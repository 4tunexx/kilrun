'use client';

/**
 * One 3D stage for a skin, shared by the Inspect popup and the shop picture so
 * both show exactly the same thing.
 */
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { renderLive } from '@/components/game/renderer/render-live';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { SkinAttachment } from '@/lib/player-skins';
import { skinShotFraming, type SkinShotFraming, type SkinViewMode } from '@/lib/skin-view';
import type { WeaponStance } from '@shared/weapon-stance';
import { removeWeaponSkinDesign } from '../effects/weapon-skin-material';
import { PlayerAnimController } from '../entities/player-anim-controller';
import { normalizeCharacter } from '../renderer/asset-loader';
import { disposeRendererHard } from '../renderer/dispose-renderer';
import { resolvePlayerBindings } from './map-document';
import { loadPlayerAvatar } from './player-avatar';
import {
  applySkinAttachments,
  buildSkinPartMesh,
  clearSkinAttachments,
  sanitizePackSkinMaterials,
  tickSkinAttachments,
} from './skin-attachments';
import { waitForTextures } from './thumbnail-capture';

const AVATAR_HEIGHT = 1.75;
const FOV = 30;

interface Subject {
  root: THREE.Group;
  /** Point the camera looks at. */
  center: THREE.Vector3;
  /** Half extents that must stay in frame while the subject turns. */
  radius: number;
  halfHeight: number;
  yaw: number;
  pitch: number;
  update: (dt: number) => void;
  dispose: () => void;
}

/** Radius around the vertical axis and half height of everything under `root`. */
function turningBounds(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return { center: new THREE.Vector3(), radius: 0.5, halfHeight: 0.5, size: new THREE.Vector3(1, 1, 1) };
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  return { center, radius: Math.hypot(size.x, size.z) / 2, halfHeight: size.y / 2, size };
}

/** A weapon, or a single worn part, on its own. */
async function loadItemSubject(attachments: SkinAttachment[], weapon: boolean): Promise<Subject> {
  const root = new THREE.Group();
  const parts: THREE.Object3D[] = [];
  for (const att of attachments) {
    const part = await buildSkinPartMesh(att);
    part.scale.set(...att.scale);
    part.rotation.set(
      THREE.MathUtils.degToRad(att.rotation[0]),
      THREE.MathUtils.degToRad(att.rotation[1]),
      THREE.MathUtils.degToRad(att.rotation[2])
    );
    // Parts shown without a body are laid side by side only if there are several.
    if (parts.length) part.position.set(...att.position);
    parts.push(part);
    root.add(part);
  }
  await waitForTextures(root);
  const bounds = turningBounds(root);
  // Turn about the middle of the item.
  for (const part of parts) part.position.sub(bounds.center);
  // Look at a weapon from its side: across whichever horizontal axis is shorter.
  const sideYaw = bounds.size.x >= bounds.size.z ? 0 : Math.PI / 2;
  return {
    root,
    center: new THREE.Vector3(),
    radius: bounds.radius,
    halfHeight: bounds.halfHeight,
    yaw: weapon ? sideYaw + 0.3 : 0.5,
    pitch: weapon ? 0.12 : 0.2,
    update: () => {},
    dispose: () => {
      for (const part of parts) removeWeaponSkinDesign(part);
    },
  };
}

const WORN_FRAMES: Record<SkinShotFraming, { y: number; radius: number; halfHeight: number; yaw: number }> = {
  head: { y: 1.48, radius: 0.5, halfHeight: 0.52, yaw: 0.38 },
  body: { y: 0.93, radius: 0.62, halfHeight: 0.98, yaw: 0.38 },
  rear: { y: 0.93, radius: 0.62, halfHeight: 0.98, yaw: 2.2 },
};

/** The default character wearing the skin, idling. */
async function loadWornSubject(attachments: SkinAttachment[]): Promise<Subject> {
  const loaded = await loadPlayerAvatar(null, null);
  const avatar = loaded.scene;
  normalizeCharacter(avatar, AVATAR_HEIGHT);
  sanitizePackSkinMaterials(avatar);
  const names = loaded.animations.map((c) => c.name || '(unnamed)');
  // Built before the skin attaches, so the bones are still at their bind pose.
  const anim = new PlayerAnimController(avatar, loaded.animations, resolvePlayerBindings(undefined, names));
  await applySkinAttachments(avatar, attachments);
  sanitizePackSkinMaterials(avatar);
  await waitForTextures(avatar);
  const stance: WeaponStance = 'unarmed';
  const update = (dt: number) => {
    anim.setStance(stance);
    anim.update(dt, {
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
    });
    tickSkinAttachments(avatar, dt);
  };
  update(0.4);
  const root = new THREE.Group();
  root.add(avatar);
  const frame = WORN_FRAMES[skinShotFraming(attachments)];
  return {
    root,
    center: new THREE.Vector3(0, frame.y, 0),
    radius: frame.radius,
    halfHeight: frame.halfHeight,
    yaw: frame.yaw,
    pitch: 0.08,
    update,
    dispose: () => {
      anim.dispose();
      clearSkinAttachments(avatar);
    },
  };
}

export interface SkinStage {
  canvas: HTMLCanvasElement;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  /** Swap what is on stage. Resolves false when a newer call replaced it. */
  show: (attachments: SkinAttachment[], mode: SkinViewMode, keepView?: boolean) => Promise<boolean>;
  /** Turn the subject to a set angle: 0 faces the camera, PI shows the back. */
  face: (angle: number) => void;
  /** Turn, tilt and zoom, relative to where the stage started. */
  orbit: (dYaw: number, dPitch: number, zoom?: number) => void;
  /** `complete`: a single picture, which has to show everything at once. */
  render: (dt: number, complete?: boolean) => void;
  dispose: () => void;
}

export function createSkinStage(opts: { preserveDrawingBuffer?: boolean } = {}): SkinStage {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: opts.preserveDrawingBuffer,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x1c2333, 1);
  const key = new THREE.DirectionalLight(0xfff1dc, 2);
  key.position.set(2.5, 4, 3);
  const rim = new THREE.DirectionalLight(0x93c5fd, 1.1);
  rim.position.set(-3, 2, -3);
  scene.add(hemi, key, rim);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 60);
  const turntable = new THREE.Group();
  scene.add(turntable);

  let subject: Subject | null = null;
  let sequence = 0;
  let disposed = false;
  let yaw = 0;
  let pitch = 0;
  let zoom = 1;

  const placeCamera = () => {
    if (!subject) return;
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
    const tanH = tanV * camera.aspect;
    const distance =
      (Math.max(subject.radius / tanH, subject.halfHeight / tanV) * 1.08 + subject.radius * 0.6) * zoom;
    const tilt = THREE.MathUtils.clamp(subject.pitch + pitch, -1.2, 1.2);
    camera.position.set(
      subject.center.x,
      subject.center.y + Math.sin(tilt) * distance,
      subject.center.z + Math.cos(tilt) * distance
    );
    camera.lookAt(subject.center);
  };

  const clear = () => {
    if (!subject) return;
    turntable.remove(subject.root);
    subject.dispose();
    subject = null;
  };

  return {
    canvas: renderer.domElement,
    setSize: (width, height, pixelRatio) => {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    face: (angle) => {
      if (subject) yaw = angle + subject.yaw;
    },
    show: async (attachments, mode, keepView) => {
      const turned = subject && keepView ? yaw - subject.yaw : null;
      const mine = ++sequence;
      const next =
        mode === 'worn' ? await loadWornSubject(attachments) : await loadItemSubject(attachments, mode === 'weapon');
      if (disposed || mine !== sequence) {
        next.dispose();
        return false;
      }
      clear();
      subject = next;
      // Weapons keep the match lighting; characters get soft reflections too.
      scene.environment = mode === 'weapon' ? null : env.texture;
      scene.environmentIntensity = 0.35;
      renderer.toneMappingExposure = mode === 'weapon' ? 1.1 : 0.95;
      if (turned === null) {
        yaw = 0;
        pitch = 0;
        zoom = 1;
      } else {
        yaw = turned + next.yaw;
      }
      turntable.add(next.root);
      return true;
    },
    orbit: (dYaw, dPitch, zoomBy = 1) => {
      yaw += dYaw;
      pitch = THREE.MathUtils.clamp(pitch + dPitch, -1.1, 1.1);
      zoom = THREE.MathUtils.clamp(zoom * zoomBy, 0.5, 2);
    },
    render: (dt, complete) => {
      if (!subject) {
        renderer.clear();
        return;
      }
      subject.update(dt);
      // Turn around the vertical axis through the point being looked at.
      turntable.position.set(subject.center.x, 0, subject.center.z);
      subject.root.position.set(-subject.center.x, 0, -subject.center.z);
      turntable.rotation.y = yaw - subject.yaw;
      placeCamera();
      if (complete) renderInked(renderer, scene, camera);
      else renderLive(renderer, scene, camera);
    },
    dispose: () => {
      disposed = true;
      clear();
      env.texture.dispose();
      pmrem.dispose();
      disposeRendererHard(renderer);
      renderer.domElement.remove();
    },
  };
}

/**
 * A sharp, transparent square picture of a skin for its shop card: the weapon on
 * its own, or the character wearing it with the face in view.
 */
export async function captureSkinShot(
  attachments: SkinAttachment[],
  mode: SkinViewMode,
  size = 768
): Promise<string | null> {
  if (typeof document === 'undefined' || !attachments.length) return null;
  let stage: SkinStage | null = null;
  try {
    stage = createSkinStage({ preserveDrawingBuffer: true });
    // Drawn at double size and scaled down for clean edges.
    stage.setSize(size * 2, size * 2, 1);
    await stage.show(attachments, mode);
    stage.render(0, true);
    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(stage.canvas, 0, 0, size, size);
    return out.toDataURL('image/png');
  } catch (err) {
    console.warn('[captureSkinShot]', err);
    return null;
  } finally {
    stage?.dispose();
  }
}
