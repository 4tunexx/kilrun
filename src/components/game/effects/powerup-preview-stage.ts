'use client';

/**
 * A small 3D stage that shows a power-up on the real player avatar: the
 * character runs on the spot with the trail streaming from its back, or plays
 * the Power-up cast take and then the buff / instant effect around it. Used by
 * the admin editor (updates live as params change) and the shop / inventory
 * preview dialogs. Reuses the game's avatar loader and PlayerAnimController,
 * like the Skin Editor stage does.
 */
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { POWERUP_ANIM_MS } from '@shared/sim-constants';
import { powerupKind, type PowerupDef } from '@shared/powerups';
import { PlayerAnimController } from '../entities/player-anim-controller';
import { normalizeCharacter } from '../renderer/asset-loader';
import { disposeRendererHard } from '../renderer/dispose-renderer';
import { resolvePlayerBindings } from '../editor/map-document';
import { loadPlayerAvatar } from '../editor/player-avatar';
import { waitForTextures } from '../editor/thumbnail-capture';
import { TrailView, trailStyleOf } from './powerup-trail';
import { PowerupFx } from './powerup-fx';

const AVATAR_HEIGHT = 1.75;
const FOV = 32;
const RUN_SPEED = 5.2;

export type PreviewMode = 'auto' | 'run' | 'cast';

/** Colour of the effect shown around the character. */
export function previewTint(def: Pick<PowerupDef, 'effect' | 'params'>): number {
  const p = def.params;
  const num = (k: string) => (typeof p[k] === 'number' ? (p[k] as number) : 0);
  switch (def.effect) {
    case 'heal':
      return 0x4ade80;
    case 'shield':
      return 0x60a5fa;
    case 'energy':
      return 0x22d3ee;
    case 'launch':
      return 0xfb923c;
    case 'nova':
      return 0x7dd3fc;
    case 'teleport':
      return 0xa78bfa;
    case 'trail':
      return 0xffffff;
    default:
      break;
  }
  if (num('invisible') > 0) return 0xe2e8f0;
  if (num('damageMult') > 1) return 0xf87171;
  if (num('lifesteal') > 0 || num('regenPerSec') > 0) return 0x4ade80;
  if (num('damageTakenMult') > 0 && num('damageTakenMult') < 1) return 0x94a3b8;
  if (num('reflect') > 0) return 0xfbbf24;
  if (num('slowRadius') > 0) return 0x7dd3fc;
  if (num('gravityMult') > 0 && num('gravityMult') < 1) return 0xa78bfa;
  if (num('jumpMult') > 1 || num('airJumps') > 0) return 0x34d399;
  if (num('speedMult') > 1) return 0xfacc15;
  return 0x60a5fa;
}

/** Radius (m, scene scale) of the ground ring an instant / aura power shows. */
function ringRadius(def: PowerupDef): number {
  const p = def.params;
  const r = typeof p.radius === 'number' ? p.radius : typeof p.slowRadius === 'number' && p.slowRadius > 0 ? p.slowRadius : 0;
  return r > 0 ? Math.min(2.4, 0.9 + r * 0.12) : 1.5;
}

export interface PowerupStage {
  canvas: HTMLCanvasElement;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  /** What to show. Cheap to call on every edit; restarts the sequence only on a mode change. */
  show: (def: PowerupDef | null, mode: PreviewMode) => void;
  render: (dt: number) => void;
  dispose: () => void;
}

function groundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0f172a';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(148,163,184,0.28)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 126, 126);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 10);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** True when this browser can give us a WebGL context at all. */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function createPowerupStage(opts: { onFail?: (err: unknown) => void } = {}): PowerupStage {
  if (!webglAvailable()) throw new Error('WebGL is not available');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  // (Object3D.position is read-only: it has to be set in place, not assigned.)
  const key = new THREE.DirectionalLight(0xfff1dc, 1.8);
  key.position.set(2.5, 4, -2);
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1c2333, 0.9), key);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 80);
  // Behind and to the side of a character that faces +Z: the back and the trail are in view.
  camera.position.set(2.7, 1.55, -4.1);
  camera.lookAt(0, 0.95, -0.9);

  const groundTex = groundTexture();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(14, 48),
    new THREE.MeshBasicMaterial({ map: groundTex, transparent: true, opacity: 0.85 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const trailLayer = new THREE.Group();
  scene.add(trailLayer);

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 24, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  aura.position.y = 0.9;
  scene.add(aura);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  scene.add(ring);

  const avatarRoot = new THREE.Group();
  scene.add(avatarRoot);
  // The same effects the match plays, so what the admin edits is what players see.
  const fx = new PowerupFx(scene);
  const fxPos = new THREE.Vector3();
  const fxVel = new THREE.Vector3();
  let fxKey = '';
  let fxRunning = false;

  let anim: PlayerAnimController | null = null;
  let avatar: THREE.Object3D | null = null;
  let disposed = false;
  let def: PowerupDef | null = null;
  let mode: PreviewMode = 'auto';
  let trail: TrailView | null = null;
  let travel = 0;
  let clock = 0;
  let cycle = 0;
  let fxSeq = 0;
  let castFired = false;
  let ringAge = 99;
  let pendingReplay = false;
  let castEdge = false;
  const anchor = new THREE.Vector3();

  void (async () => {
    try {
      const loaded = await loadPlayerAvatar(null, null);
      if (disposed) return;
      const body = loaded.scene;
      normalizeCharacter(body, AVATAR_HEIGHT);
      const names = loaded.animations.map((c) => c.name || '(unnamed)');
      anim = new PlayerAnimController(body, loaded.animations, resolvePlayerBindings(undefined, names));
      anim.setStance('unarmed');
      avatarRoot.add(body);
      avatar = body;
      await waitForTextures(body);
    } catch (err) {
      console.error('[powerup-preview] avatar failed', err);
      opts.onFail?.(err);
    }
  })();

  const resetSequence = () => {
    clock = 0;
    cycle = 0;
    castFired = false;
    ringAge = 99;
  };

  const syncTrail = () => {
    const isTrail = def?.effect === 'trail';
    const base = isTrail ? trailStyleOf(def!) : null;
    // The stage camera is close, so particles read small: draw them larger than in a match.
    const style = base ? { ...base, size: base.size * 2.4 } : null;
    if (!style) {
      if (trail) {
        trailLayer.remove(trail.points);
        trail.dispose();
        trail = null;
      }
      return;
    }
    if (!trail) {
      trail = new TrailView(def!.slug, style);
      trailLayer.add(trail.points);
    } else {
      trail.setStyle(style);
    }
  };

  const frame = (moving: boolean) => ({
    alive: true,
    moving,
    speed: moving ? RUN_SPEED : 0,
    fwd: 1,
    right: 0,
    sprint: moving,
    grounded: true,
    crouch: false,
    sliding: false,
    flipping: false,
    aiming: false,
    powerupFx: fxSeq,
  });

  return {
    canvas: renderer.domElement,
    setSize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(Math.max(1, width), Math.max(1, height), false);
      camera.aspect = Math.max(1, width) / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    show(next, nextMode) {
      const restart = nextMode !== mode || next?.slug !== def?.slug || (next?.effect ?? '') !== (def?.effect ?? '');
      def = next;
      mode = nextMode;
      // Any edit that changes the look or numbers replays it, so changes are seen at once.
      const key = next ? `${next.slug}|${next.effect}|${JSON.stringify(next.params)}|${next.durationMs}` : '';
      if (key !== fxKey) {
        fxKey = key;
        if (fxRunning && next) fx.previewStop('stage', next, fxPos);
        fxRunning = false;
        castFired = false;
        if (next && powerupKind(next) !== 'timed' && next.effect !== 'trail') ringAge = 99;
        pendingReplay = true;
      }
      if (restart) resetSequence();
      syncTrail();
    },
    render(dt) {
      if (disposed) return;
      const step = Math.min(0.05, Math.max(0, dt));
      clock += step;
      const kind = def ? powerupKind(def) : 'cosmetic';
      const castS = POWERUP_ANIM_MS / 1000;

      // What the character is doing right now.
      let moving = true;
      let casting = false;
      if (def && def.effect !== 'trail') {
        if (mode === 'cast') {
          // Cast over and over, standing still.
          moving = false;
          cycle = clock % (castS + 1.1);
          casting = cycle < castS;
        } else if (mode === 'auto') {
          cycle = clock % (castS + 3.4);
          casting = cycle < castS;
          moving = !casting;
        }
      }
      const inCast = casting;
      if (inCast && !castFired) {
        castFired = true;
        fxSeq = (fxSeq + 1) & 0xff;
        ringAge = 0;
        castEdge = true;
      }
      if (!inCast && cycle > castS) castFired = false;
      if (mode === 'cast' && cycle < 0.05) castFired = false;

      if (anim && avatar) {
        anim.update(step, frame(moving));
        avatarRoot.updateMatrixWorld(true);
      }

      // The character runs on the spot; the trail streams back as the "world" moves.
      if (moving) travel += RUN_SPEED * step * 0.85;
      groundTex.offset.y = -(travel * 0.1) % 1;
      if (trail && anim) {
        const got = anim.backAnchor(anchor);
        if (!got) anchor.set(0, 1.05, 0);
        trailLayer.position.z = -travel;
        if (travel > 400) {
          travel = 0;
          trail.emitter.clear();
        }
        // Born behind the back (yaw 0 = facing +Z), exactly like in the game.
        trail.update(anchor.x, anchor.y, anchor.z + travel, 0, step);
      }

      // Effect visuals: the real match effects, played on the stage character.
      aura.visible = false;
      ring.visible = false;
      fxPos.set(0, 0, 0);
      fxVel.set(0, 0, moving ? RUN_SPEED * step : 0);
      fx.previewMove('stage', fxPos, fxVel);
      if (def && def.effect !== 'trail') {
        const timed = kind === 'timed';
        // Instants fire when the character casts (or every few seconds in "run" mode); a buff
        // starts then and runs until the cycle ends.
        const fire =
          pendingReplay ||
          (mode === 'run' ? Math.floor(clock / 2.6) !== Math.floor((clock - step) / 2.6) : castEdge);
        castEdge = false;
        if (fire) {
          pendingReplay = false;
          if (timed && fxRunning) fx.previewStop('stage', def, fxPos);
          fx.previewPlay('stage', def, fxPos);
          fxRunning = timed;
        }
        const cycleEnds = mode !== 'run' && cycle < step && clock > castS + 0.2;
        if (timed && fxRunning && cycleEnds) {
          fx.previewStop('stage', def, fxPos);
          fxRunning = false;
        }
      }
      fx.update(step);
      renderInked(renderer, scene, camera);
    },
    dispose() {
      disposed = true;
      if (trail) {
        trail.dispose();
        trail = null;
      }
      anim?.dispose();
      fx.dispose();
      groundTex.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      aura.geometry.dispose();
      (aura.material as THREE.Material).dispose();
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
      env.dispose();
      pmrem.dispose();
      disposeRendererHard(renderer);
    },
  };
}
