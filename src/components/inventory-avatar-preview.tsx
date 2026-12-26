'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadPlayerAvatar } from './game/editor/player-avatar';
import {
  DEFAULT_WEAPON_DEF,
  GUN_HOLD_ROTATION,
  resolvePlayerBindings,
  weaponIsGunOriented,
} from './game/editor/map-document';
import { PlayerAnimController } from './game/entities/player-anim-controller';
import { prepareHeldWeapon, type WeaponGrip } from './game/entities/weapon-grip';
import type { WeaponStance } from '@shared/weapon-stance';
import { applySkinAttachments, sanitizePackSkinMaterials, tickSkinAttachments } from './game/editor/skin-attachments';
import { normalizeCharacter } from './game/renderer/asset-loader';
import { parseSkinConfig, type SkinAttachment } from '@/lib/player-skins';
import { weaponClassOfItem, type WeaponItemRef } from '@/lib/weapon-skin-slots';

/**
 * Equipped skins plus, when a weapon item is being looked at, that weapon in
 * the avatar's hand with its skin on.
 */
export function previewAttachmentsFor(
  equipped: SkinAttachment[],
  weaponItem: WeaponItemRef | null
): SkinAttachment[] {
  if (!weaponItem) return equipped;
  const pieces = parseSkinConfig(weaponItem.cosmeticConfig)?.attachments ?? [];
  const att = pieces.find((a) => a.slot === 'weapon');
  if (!att) {
    if (!pieces.length) return equipped;
    // Trying on a skin: it takes over its own slots; a costume takes them all.
    const slots = new Set<string>(pieces.map((a) => a.slot));
    const costume = slots.has('fullbody');
    return [
      ...equipped.filter((a) => a.finishFor || a.slot === 'weapon' || (!costume && a.slot !== 'fullbody' && !slots.has(a.slot))),
      ...pieces,
    ];
  }
  const url = att.customModelUrl ?? att.model;
  const melee = weaponClassOfItem(weaponItem) === 'melee';
  const held: SkinAttachment = {
    ...att,
    finishFor: undefined,
    attachMode: 'body',
    position: [...DEFAULT_WEAPON_DEF.holdPosition],
    rotation: weaponIsGunOriented(melee ? 'melee' : 'hitscan', url)
      ? [...GUN_HOLD_ROTATION]
      : [...DEFAULT_WEAPON_DEF.holdRotation],
    scale: [1, 1, 1],
  };
  return [...equipped.filter((a) => a.slot !== 'weapon'), held];
}

type Props = {
  className?: string;
  attachments: SkinAttachment[];
  /** Optional model URL override (admin inventory config). Empty = default pack body. */
  modelUrl?: string | null;
  /** Exact clip name to play; defaults to first clip containing "idle" (case-insensitive). */
  defaultClipName?: string;
  /** Rotation speed in rad/s. Default ~0.4 */
  spinSpeed?: number;
};

/**
 * Standalone three.js turntable preview that loads the configured (or default)
 * body mesh, applies equipped skin attachments, plays the idle/clip animation
 * and slowly auto-spins. Used inside the inventory dialog.
 */
export function InventoryAvatarPreview({
  className,
  attachments,
  modelUrl,
  defaultClipName,
  spinSpeed = 0.4,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const attachmentsRef = useRef<SkinAttachment[]>(attachments);
  attachmentsRef.current = attachments;
  const spinRef = useRef(spinSpeed);
  spinRef.current = spinSpeed;

  // Remount when model / clip changes so the admin site-wide preview updates live.
  const bootKey = `${modelUrl?.trim() || ''}|${defaultClipName?.trim() || ''}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const fixColorSpaces = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const mat = m as THREE.MeshStandardMaterial;
          if (!mat || typeof mat !== 'object') continue;
          const map = (mat as { map?: THREE.Texture | null }).map;
          if (map && map.colorSpace !== THREE.SRGBColorSpace) map.colorSpace = THREE.SRGBColorSpace;
          const emissiveMap = (mat as { emissiveMap?: THREE.Texture | null }).emissiveMap;
          if (emissiveMap && emissiveMap.colorSpace !== THREE.SRGBColorSpace) {
            emissiveMap.colorSpace = THREE.SRGBColorSpace;
          }
        }
      });
    };

    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    Object.assign(renderer.domElement.style, {
      width: '100%',
      height: '100%',
      display: 'block',
    });
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    // Soft env — strong RoomEnvironment + FBX metalness made skins chrome-grey.
    scene.environment = env.texture;
    scene.environmentIntensity = 0.35;

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.05, 50);
    camera.position.set(0, 1.35, 3.2);
    camera.lookAt(0, 0.85, 0);

    const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x1a1520, 1.1);
    const key = new THREE.DirectionalLight(0xfff2dd, 1.2);
    key.position.set(2, 4, 3);
    const fill = new THREE.DirectionalLight(0x9fb9ff, 0.5);
    fill.position.set(-2.5, 2.2, -1.8);
    scene.add(hemi, key, fill);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.2, 40),
      new THREE.MeshStandardMaterial({
        color: 0x141c2c,
        roughness: 0.95,
        metalness: 0.05,
        transparent: true,
        opacity: 0.6,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.001;
    scene.add(floor);

    const glow = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.4, 60),
      new THREE.MeshBasicMaterial({
        color: 0x4c8bff,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.002;
    scene.add(glow);

    const timer = new THREE.Timer();
    timer.connect(document);
    let anim: PlayerAnimController | null = null;
    let stance: WeaponStance = 'unarmed';
    let grip: WeaponGrip | null = null;
    let avatarScene: THREE.Object3D | null = null;
    let skinsAppliedVersion = 0;
    let cancelled = false;
    let raf = 0;

    const reapplySkins = async (next: SkinAttachment[]) => {
      if (!avatarScene) return;
      const list = [...next];
      stance = 'unarmed';
      grip = null;
      const i = list.findIndex((a) => a.slot === 'weapon' && !a.finishFor);
      if (i >= 0) {
        const held = prepareHeldWeapon(list[i]!, anim, list[i]!.weapon?.stance);
        list[i] = held.att;
        stance = held.stance;
        grip = held.grip;
      }
      await applySkinAttachments(avatarScene, list);
      fixColorSpaces(avatarScene);
      sanitizePackSkinMaterials(avatarScene);
    };

    let reapplyTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReapply = () => {
      if (reapplyTimer) clearTimeout(reapplyTimer);
      const snapshot = [...attachmentsRef.current];
      const targetVersion = ++skinsAppliedVersion;
      reapplyTimer = setTimeout(() => {
        void reapplySkins(snapshot).then(() => {
          if (targetVersion !== skinsAppliedVersion) return;
        });
      }, 0);
    };

    (async () => {
      try {
        const override = modelUrl?.trim() || null;
        const loaded = await loadPlayerAvatar(null, override);
        if (cancelled) return;
        normalizeCharacter(loaded.scene, 1.75);
        pivot.add(loaded.scene);
        avatarScene = loaded.scene;
        sanitizePackSkinMaterials(loaded.scene);
        fixColorSpaces(loaded.scene);

        const names = loaded.animations.map((c) => c.name || '(unnamed)');
        const bindings = resolvePlayerBindings(undefined, names);
        const wanted = defaultClipName?.trim();
        if (wanted && names.includes(wanted)) bindings.idle = wanted;
        // Built before skins attach, so the bones are still at their bind pose.
        anim = new PlayerAnimController(loaded.scene, loaded.animations, bindings);

        await reapplySkins([...attachmentsRef.current]);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[InventoryAvatarPreview] failed to load', e);
      }
    })();

    const ro = new ResizeObserver(() => {
      const nw = Math.max(1, host.clientWidth);
      const nh = Math.max(1, host.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
    });
    ro.observe(host);

    const prevAttachmentsKey = { v: JSON.stringify(attachmentsRef.current) };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      timer.update();
      const dt = Math.min(timer.getDelta(), 0.05);
      pivot.rotation.y += dt * spinRef.current;
      if (anim) {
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
        let holder: THREE.Object3D | null = null;
        if (grip) {
          avatarScene?.traverse((o) => {
            if (!holder && o.userData?.isWeaponSkin) holder = o;
          });
        }
        if (holder && grip) anim.placeWeapon(holder, { drawn: true, handOffset: grip.offset });
      }
      if (avatarScene) tickSkinAttachments(avatarScene, dt);
      const nextKey = JSON.stringify(attachmentsRef.current);
      if (nextKey !== prevAttachmentsKey.v) {
        prevAttachmentsKey.v = nextKey;
        scheduleReapply();
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (reapplyTimer) clearTimeout(reapplyTimer);
      anim?.dispose();
      if (avatarScene) pivot.remove(avatarScene);
      ro.disconnect();
      timer.disconnect();
      env.texture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [bootKey, defaultClipName, modelUrl]);

  return <div ref={hostRef} className={className} />;
}
