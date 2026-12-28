import * as THREE from 'three';
import { setObjectInk } from '../renderer/cel-shading';
import type { EditorEntity, MapDocument } from '../editor/map-document';
import {
  entityExportsAsPlatform,
  HAMMER_SOLID_MODEL,
  isHammerSolidEntity,
  isInvisibleMarkerKind,
} from '../editor/map-document';
import { loadAnimatedPrefab, resolveModelSrc } from '../editor/model-scan';
import { AnimationDirector } from '../editor/animation-director';
import {
  applyTextureToObject,
  disposeClonedMaterials,
  disposeOwnedGeometry,
  markOwnsGpuResources,
  plantLocalFeet,
  resolveEntityTextureRepeat, retileEntityTexture,
} from '../editor/editor-mesh';
import {
  applyEntityOpacity,
  applyEntityColor,
  applyEntityGlow,
  applyEntitySurfaceStyle,
  tickEntityGlow,
  tickSpinHazardVisual,
  makeAuthoredLight,
  makeGameplayFallback,
  shouldUseGameplayFallback,
} from '../editor/map-scene-visuals';
import { makeHammerSolidObject, defaultSizeForHammer, type HammerPrimitive } from '../editor/hammer-shapes';
import { ensurePlatformMotion, ensureSolidFx } from '../editor/map-document';
import { tickAmbientMotion } from '../editor/ambient-fx';
import { SolidFxDirector } from '../editor/solid-fx-director';
import { batchStaticScenery, isStaticScenery, mentionedStrings, type StaticBatch } from '../renderer/static-batch';
import { movingPlatformU } from '../../../../shared/moving-platform';

function applyEntTexture(obj: THREE.Object3D, ent: EditorEntity, doc: MapDocument) {
  return applyTextureToObject(obj, ent.textureUrl || doc.environment?.defaultTextureUrl, {
    repeat: resolveEntityTextureRepeat(ent),
    offset: ent.textureOffset,
    rotation: ent.textureRotation,
    onApplied: () => {
      retileEntityTexture(obj, ent);
      applyEntitySurfaceStyle(obj, ent);
    },
  });
}

/**
 * Release the GPU resources this overlay actually owns.
 *
 * Every entity root here mixes uniquely-built geometry (hammer solids,
 * placeholders, gameplay fallbacks, light fixtures — tagged
 * `__ownsGpuResources` at creation) with cache-derived GLB parts from
 * loadAnimatedPrefab, whose geometry and material.map textures still point at
 * that loader's module-level cache. This previously disposed everything
 * unconditionally, which freed geometry and textures still referenced by the
 * cache — corrupting every later entity built from the same model for the rest
 * of the session (and every subsequent match, since the cache outlives the
 * scene). Same split editor-viewport's disposeRoot and map-play-preview's
 * teardown use.
 */
function disposeEntityTree(root: THREE.Object3D) {
  disposeClonedMaterials(root);
  disposeOwnedGeometry(root);
}

/**
 * Meshes are built standing on their own origin, lifted by half their height. The
 * entity's position goes on a group round them: set on the mesh itself, it would
 * replace that lift and sink the piece halfway into the ground.
 */
function standing(mesh: THREE.Object3D): THREE.Object3D {
  const wrap = new THREE.Group();
  wrap.add(mesh);
  return wrap;
}

function makeHammerSolid(ent: EditorEntity): THREE.Object3D {
  const shape = (ent.primitive as HammerPrimitive) || 'box';
  const size = ent.collisionSize ?? defaultSizeForHammer(shape);
  const obj = makeHammerSolidObject(shape, size, ent.color || '#64748b');
  markOwnsGpuResources(obj);
  return standing(obj);
}

/**
 * Last-resort visible placeholder — used whenever an entity has no kind-specific
 * fallback mesh (makeGameplayFallback returns null) but still needs SOME visual,
 * e.g. a generic solid prop with no model. Mirrors the editor Play Test's own
 * `placeholderForEntity` so live matches never render a real collider as a
 * completely invisible block (see `entityToCollisionPads` / `entityExportsAsPlatform`
 * — collision does not require a model, so an invisible mesh here would still be solid).
 */
function makeGenericBoxPlaceholder(ent: EditorEntity): THREE.Object3D {
  const size = ent.collisionSize ?? [1, 1, 1];
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.2, size[0]), Math.max(0.2, size[1]), Math.max(0.2, size[2])),
    new THREE.MeshStandardMaterial({ color: ent.color ? new THREE.Color(ent.color) : 0x888888 })
  );
  box.position.y = Math.max(0.2, size[1]) * 0.5;
  markOwnsGpuResources(box);
  return standing(box);
}

/**
 * Renders authored editor visuals into the live Deathrun Three scene.
 * Collision still comes from server platforms/pads.
 */
export class CustomMapOverlay {
  public readonly root = new THREE.Group();
  private director = new AnimationDirector();
  private solidFxDirector = new SolidFxDirector();
  private entityRoots = new Map<string, THREE.Object3D>();
  private restPositions = new Map<string, THREE.Vector3>();
  private motionById = new Map<
    string,
    { offset: [number, number, number]; periodMs: number; phaseMs: number }
  >();
  // Reused every update() call instead of allocating a fresh Set per frame.
  private collidingSet = new Set<string>();
  private disposed = false;
  private batch: StaticBatch | null = null;
  // Bumped on every load() call so a still-in-flight `await loadAnimatedPrefab`
  // from a superseded call (rapid map switch / re-invoked load) can detect
  // it's stale and bail instead of adding entities into a scene that a newer
  // load() already cleared — without this, the older call's leftover geometry
  // bleeds into the new map and its GPU resources are never disposed.
  private loadToken = 0;

  constructor(private scene: THREE.Scene) {
    this.root.name = 'custom-map-overlay';
    scene.add(this.root);
  }

  async load(doc: MapDocument) {
    this.clear();
    const token = ++this.loadToken;
    const skipKinds = new Set<EditorEntity['kind']>([
      'player',
      'spawn_runner',
      'spawn_trapper',
      'spawn_team_a',
      'spawn_team_b',
      'spawn_team_c',
      'spawn_monster',
      'wave_anchor',
      'action',
      'checkpoint',
      'start',
    ]);

    const textured: Promise<void>[] = [];
    for (const ent of doc.entities) {
      if (this.disposed || token !== this.loadToken) return;
      if (ent.visible === false) continue;
      if (isInvisibleMarkerKind(ent.kind) || skipKinds.has(ent.kind)) continue;

      const src = resolveModelSrc(ent.model, ent.customModelUrl);
      try {
        let obj: THREE.Object3D;
        let clips: THREE.AnimationClip[] = [];
        if (ent.kind === 'light') {
          obj = makeAuthoredLight(ent);
          // Fixture bulb geometry is built fresh per light, never cache-shared.
          markOwnsGpuResources(obj);
          // makeAuthoredLight already sets position; still apply rotation/scale below.
        } else if (isHammerSolidEntity(ent) || ent.model === HAMMER_SOLID_MODEL) {
          obj = makeHammerSolid(ent);
          textured.push(applyEntTexture(obj, ent, doc));
        } else if (src) {
          const loaded = await loadAnimatedPrefab(src);
          // A newer load() call (rapid map switch) may have already cleared
          // and superseded this one while the fetch above was in flight.
          if (token !== this.loadToken) return;
          // Deliberately NOT tagged __ownsGpuResources — geometry and textures
          // are shared with loadAnimatedPrefab's module-level cache.
          plantLocalFeet(loaded.root);
          const wrap = new THREE.Group();
          wrap.add(loaded.root);
          obj = wrap;
          clips = loaded.clips;
          textured.push(applyEntTexture(obj, ent, doc));
        } else {
          // Even with no model assigned, an entity authored as solid collision
          // (mapDocToSimPlatforms / entityExportsAsPlatform don't require a
          // model) must still get SOME visible mesh, or it becomes an
          // invisible-but-solid block players get stuck on in a real match.
          const fallback = makeGameplayFallback(ent);
          if (!fallback) {
            if (!shouldUseGameplayFallback(ent, 'missing-model')) continue;
            obj = makeGenericBoxPlaceholder(ent);
            textured.push(applyEntTexture(obj, ent, doc));
          } else {
            markOwnsGpuResources(fallback);
            obj = standing(fallback);
            textured.push(applyEntTexture(obj, ent, doc));
          }
        }

        obj.position.set(...ent.position);
        obj.rotation.set(
          THREE.MathUtils.degToRad(ent.rotation[0]),
          THREE.MathUtils.degToRad(ent.rotation[1]),
          THREE.MathUtils.degToRad(ent.rotation[2])
        );
        obj.scale.set(...ent.scale);
        applyEntityOpacity(obj, ent.opacity);
        applyEntityColor(obj, ent.color, ent.flatColor);
        applyEntityGlow(obj, ent.glow, ent.color);
        setObjectInk(obj, ent.ink);
        obj.userData.entityId = ent.id;
        obj.userData.editorEntity = ent;
        this.root.add(obj);
        this.entityRoots.set(ent.id, obj);
          if (ent.solidFx?.enabled) {
            this.solidFxDirector.attach(ent.id, obj, ensureSolidFx(ent));
          }
        this.restPositions.set(ent.id, new THREE.Vector3(...ent.position));
        const motion = ensurePlatformMotion(ent);
        if (motion.enabled) {
          this.motionById.set(ent.id, {
            offset: motion.offset,
            periodMs: motion.periodMs,
            phaseMs: motion.phaseMs,
          });
        }
        this.director.register(ent.id, obj, clips);
        if (ent.animation?.defaultClip || ent.animation?.trigger === 'always') {
          this.director.playDefault(ent);
        }
      } catch (err) {
        console.warn('[CustomMapOverlay] skip', ent.name, err);
        // A GLB fetch failure (e.g. 404) must not leave a solid entity totally
        // invisible — same class of bug as a modelless solid prop above.
        if (!shouldUseGameplayFallback(ent, 'load-failed')) continue;
        try {
          const fallback = makeGameplayFallback(ent);
          if (fallback) markOwnsGpuResources(fallback);
          const placeholder = fallback ? standing(fallback) : makeGenericBoxPlaceholder(ent);
          textured.push(applyEntTexture(placeholder, ent, doc));
          placeholder.position.set(...ent.position);
          placeholder.rotation.set(
            THREE.MathUtils.degToRad(ent.rotation[0]),
            THREE.MathUtils.degToRad(ent.rotation[1]),
            THREE.MathUtils.degToRad(ent.rotation[2])
          );
          placeholder.scale.set(...ent.scale);
          applyEntityOpacity(placeholder, ent.opacity);
          applyEntityColor(placeholder, ent.color, ent.flatColor);
          applyEntityGlow(placeholder, ent.glow, ent.color);
          setObjectInk(placeholder, ent.ink);
          placeholder.userData.entityId = ent.id;
          placeholder.userData.editorEntity = ent;
          this.root.add(placeholder);
          this.entityRoots.set(ent.id, placeholder);
          if (ent.solidFx?.enabled) {
            this.solidFxDirector.attach(ent.id, placeholder, ensureSolidFx(ent));
          }
          this.restPositions.set(ent.id, new THREE.Vector3(...ent.position));
          this.director.register(ent.id, placeholder, []);
        } catch (fallbackErr) {
          console.warn('[CustomMapOverlay] fallback placeholder failed', ent.name, fallbackErr);
        }
      }
    }

    // Invisible Action markers: register empty roots so AnimationDirector can fire signals.
    for (const ent of doc.entities) {
      if (this.disposed || token !== this.loadToken) return;
      if (ent.visible === false) continue;
      if (ent.kind !== 'action') continue;
      const ghost = new THREE.Group();
      ghost.visible = false;
      ghost.position.set(...ent.position);
      ghost.userData.entityId = ent.id;
      ghost.userData.editorEntity = ent;
      this.root.add(ghost);
      this.entityRoots.set(ent.id, ghost);
      this.director.register(ent.id, ghost, []);
    }

    // Once every texture is on, draw the still scenery in batches.
    void Promise.all(textured).then(() => {
      if (this.disposed || token !== this.loadToken) return;
      const mentioned = mentionedStrings(doc.entities);
      const scenery = doc.entities
        .filter((e) => isStaticScenery(e, mentioned))
        .flatMap((e) => this.entityRoots.get(e.id) ?? []);
      this.batch = batchStaticScenery(this.root, scenery);
    });
  }

  update(
    dt: number,
    playerThreePos: THREE.Vector3 | null,
    interactPressed: boolean,
    entities: EditorEntity[]
  ) {
    const nowMs = performance.now();
    for (const ent of entities) {
      if (ent.glow?.enabled && ent.glow.pulse && ent.glow.pulse !== 'none') {
        const root = this.entityRoots.get(ent.id);
        if (root) tickEntityGlow(root, ent.glow, nowMs);
      }
      const spinRoot = this.entityRoots.get(ent.id);
      if (spinRoot) {
        tickSpinHazardVisual(spinRoot, ent, dt);
        tickAmbientMotion(spinRoot, ent, nowMs);
      }
    }
    if (!playerThreePos) {
      this.director.update(dt);
      this.solidFxDirector.update(dt);
      return;
    }
    const colliding = this.collidingSet;
    colliding.clear();
    this.entityRoots.forEach((root, id) => {
      if (playerThreePos.distanceTo(root.position) < 1.35) colliding.add(id);
    });
    this.director.evaluateTriggers(entities, playerThreePos, interactPressed, colliding);
    this.director.update(dt);
    this.solidFxDirector.update(dt);
  }

  /** Drive vanish / unveil meshes from the live platform snapshot. */
  syncSolidFx(
    platforms: Iterable<{
      entityId?: string;
      fxControlled?: boolean;
      fxProgress?: number;
    }>
  ) {
    const byEntity = new Map<string, number>();
    for (const p of platforms) {
      if (!p.entityId || typeof p.fxProgress !== 'number') continue;
      if (!byEntity.has(p.entityId)) byEntity.set(p.entityId, p.fxProgress);
    }
    for (const [id, progress] of byEntity) this.solidFxDirector.setProgress(id, progress);
  }

  /** Hazard damage tick helper for client-side feedback / play overlays. */
  touchingHazards(playerThreePos: THREE.Vector3, entities: EditorEntity[]): EditorEntity[] {
    return entities.filter((e) => {
      const hz = e.hazard;
      if (!hz?.enabled && e.kind !== 'hazard') return false;
      if (e.kind === 'hazard' && hz && hz.enabled === false) return false;
      const root = this.entityRoots.get(e.id);
      if (!root) {
        // Position-only check for floors used as hazards
        const d = playerThreePos.distanceTo(
          new THREE.Vector3(e.position[0], e.position[1], e.position[2])
        );
        return d < Math.max(1.2, Math.abs(e.scale[0]) * 0.9);
      }
      return playerThreePos.distanceTo(root.position) < Math.max(1.2, Math.abs(e.scale[0]) * 0.9);
    });
  }

  /**
   * Solid entity roots only — filtered with the exact same
   * entityExportsAsPlatform() predicate the server uses to decide what
   * actually blocks player movement. For the TPS camera's wall-avoidance
   * raycast (updateFollowCamera's `collidables` option): raycasting against
   * every visible root here (lights, buttons, hazard decals, jump pads —
   * all real Meshes) would pull the camera in whenever it merely passed near
   * a decoration that doesn't actually block anything. Every entity root
   * already carries `userData.editorEntity` (set at creation in load()
   * above), so no separate bookkeeping is needed here.
   */
  /** The scene root a map entity was planted as. */
  /** Recolour a control-point ring (King of the Hill) to its owner. */
  tintZone(id: string, hex: number): void {
    this.entityRoots.get(id)?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (m && 'color' in m && m.color) m.color.setHex(hex);
    });
  }

  getRoot(id: string): THREE.Object3D | undefined {
    return this.entityRoots.get(id);
  }

  getCollidableRoots(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.entityRoots.forEach((root) => {
      const ent = root.userData.editorEntity as EditorEntity | undefined;
      if (ent && entityExportsAsPlatform(ent) && root.visible) out.push(root);
    });
    return out;
  }

  clear() {
    this.loadToken++;
    this.batch?.dispose();
    this.batch = null;
    this.director.clear();
    this.solidFxDirector.clear();
    for (const obj of this.entityRoots.values()) {
      obj.removeFromParent();
      disposeEntityTree(obj);
    }
    this.entityRoots.clear();
    this.restPositions.clear();
    this.motionById.clear();
    while (this.root.children.length) {
      const child = this.root.children[0];
      this.root.remove(child);
      disposeEntityTree(child);
    }
  }

  /** Drive kinematic platform meshes from match/play elapsed time. */
  tickMotion(elapsedMs: number) {
    for (const [id, motion] of this.motionById) {
      const root = this.entityRoots.get(id);
      const rest = this.restPositions.get(id);
      if (!root || !rest) continue;
      const u = movingPlatformU(elapsedMs, motion.periodMs, motion.phaseMs);
      root.position.set(
        rest.x + motion.offset[0] * u,
        rest.y + motion.offset[1] * u,
        rest.z + motion.offset[2] * u
      );
    }
  }

  destroy() {
    this.disposed = true;
    this.clear();
    this.root.removeFromParent();
  }
}
