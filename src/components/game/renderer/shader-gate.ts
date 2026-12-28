import * as THREE from 'three';

/** Longest anything stays unseen waiting for its shader. */
const PATIENCE_MS = 6000;

type Drawable = THREE.Object3D & {
  material: THREE.Material | THREE.Material[];
  geometry?: THREE.BufferGeometry;
  isSkinnedMesh?: boolean;
  isInstancedMesh?: boolean;
  instanceColor?: unknown;
};

interface Program {
  isReady: () => boolean;
}

interface Batch {
  since: number;
  programs: Program[];
  mark: () => void;
}

/** What about an object, apart from its material, decides which shader it gets. */
function shapeOf(obj: Drawable): number {
  const g = obj.geometry;
  const a = g?.attributes;
  return (
    (obj.isSkinnedMesh ? 1 : 0) |
    (obj.isInstancedMesh ? 2 : 0) |
    (obj.instanceColor ? 4 : 0) |
    (obj.receiveShadow ? 8 : 0) |
    (a?.normal ? 16 : 0) |
    (a?.tangent ? 32 : 0) |
    (a?.uv ? 64 : 0) |
    ((a?.color?.itemSize ?? 0) << 7) |
    ((g?.morphAttributes?.position?.length ?? 0) << 10)
  );
}

/**
 * Three draws a see-through, two-sided material in two passes, and marks it as changed for each,
 * so its version counts up by itself and says nothing.
 */
function versionOf(m: THREE.Material): number {
  if (!m.transparent || m.side !== THREE.DoubleSide || m.forceSinglePass) return m.version;
  // Unlit and not in the depth buffer: one pass looks the same, for half the work.
  if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial && !m.depthWrite) {
    m.forceSinglePass = true;
    return m.version;
  }
  return -1;
}

/**
 * Building a shader takes 20 to 300 ms, and drawing with one that isn't finished freezes the
 * page until it is. Here the graphics driver builds new ones side by side in the background:
 * a new object joins the picture when its shader is done, and nothing ever waits for it.
 */
export class ShaderGate {
  /** Per state of the lights and fog, since those are built into every shader. */
  private readonly known = new Map<string, WeakMap<THREE.Material, Set<string>>>();
  private readonly settled = new WeakMap<THREE.Object3D, { material: unknown; version: number; scene: string }>();
  private batches: Batch[] = [];
  private readonly waiting = new Set<string>();
  private blankSince = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    /** Shaders differ between drawing on screen and into a buffer; the scene is drawn into one. */
    private readonly target: THREE.WebGLRenderTarget
  ) {
    // Asking for the build log of every shader is slow, and only we ever read it.
    if (process.env.NODE_ENV === 'production') renderer.debug.checkShaderErrors = false;
  }

  /** Null: keep showing the last picture. Otherwise the objects to leave out of this one. */
  check(
    scene: THREE.Scene,
    camera: THREE.Camera,
    drawn: THREE.Object3D[],
    lights: string,
    now = performance.now(),
    again = false
  ): THREE.Object3D[] | null {
    const env = scene.environment as (THREE.Texture & { image?: { height?: number } }) | null;
    const fog = scene.fog as THREE.FogExp2 | null;
    const key = `${lights}|${env ? `${env.mapping}:${env.image?.height ?? 0}` : ''}|${fog ? (fog.isFogExp2 ? 2 : 1) : 0}|${this.renderer.shadowMap.type}`;
    let known = this.known.get(key);
    if (!known) this.known.set(key, (known = new WeakMap()));

    this.batches = this.batches.filter((batch) => {
      if (now - batch.since <= PATIENCE_MS && !batch.programs.every((p) => p.isReady())) return true;
      batch.mark();
      return false;
    });

    const fresh: Drawable[] = [];
    const freshSigns: { material: THREE.Material; sign: string; id: string }[] = [];
    const held: THREE.Object3D[] = [];
    for (const o of drawn) {
      const obj = o as Drawable;
      const material = obj.material;
      if (!material) continue;
      const first = Array.isArray(material) ? material[0] : material;
      if (!first) continue;
      const was = this.settled.get(obj);
      if (was && was.material === material && was.version === versionOf(first) && was.scene === key) continue;
      const shape = shapeOf(obj);
      let ready = true;
      let isNew = false;
      for (const m of Array.isArray(material) ? material : [material]) {
        const sign = `${versionOf(m)}:${shape}`;
        if (known.get(m)?.has(sign)) continue;
        ready = false;
        const id = `${key}/${m.uuid}/${sign}`;
        if (this.waiting.has(id)) continue;
        this.waiting.add(id);
        freshSigns.push({ material: m, sign, id });
        isNew = true;
      }
      if (ready) {
        this.settled.set(obj, { material, version: versionOf(first), scene: key });
        continue;
      }
      if (isNew) fresh.push(obj);
      held.push(obj);
    }
    if (fresh.length) {
      const into = known;
      const mark = () => {
        for (const { material, sign, id } of freshSigns) {
          let signs = into.get(material);
          if (!signs) into.set(material, (signs = new Set()));
          signs.add(sign);
          this.waiting.delete(id);
        }
      };
      if (this.build(scene, camera, fresh, mark, now) && !again) return this.check(scene, camera, drawn, lights, now, true);
    }
    if (!held.length) {
      this.blankSince = 0;
      return held;
    }
    // Most of the view is new (a map opening, the light changing): wait for it all rather than show scraps.
    if (held.length > drawn.length * 0.4) {
      if (!this.blankSince) this.blankSince = now;
      if (now - this.blankSince < PATIENCE_MS) return null;
    }
    return held;
  }

  /** True when every shader needed was there already. */
  private build(scene: THREE.Scene, camera: THREE.Camera, objects: Drawable[], mark: () => void, now: number): boolean {
    const { renderer } = this;
    const list = new THREE.Object3D();
    // Stand-ins without children, so an object's own lights and parts aren't counted twice.
    list.children = objects.map((obj) => Object.create(obj, { children: { value: [] } }) as THREE.Object3D);
    const into = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try {
      renderer.compile(list, camera, scene);
    } catch (err) {
      // Whatever it is, drawing it will say so properly.
      console.warn('[shader-gate]', err);
      mark();
      return true;
    } finally {
      renderer.setRenderTarget(into);
    }
    // Not compileAsync: that waits for one shader per material, and a material can need several
    // (the skin of a body is also on its eyelids, which don't bend).
    const programs = ((renderer.info.programs ?? []) as unknown as Program[]).filter((p) => !p.isReady());
    if (!programs.length) {
      mark();
      return true;
    }
    this.batches.push({ since: now, programs, mark });
    return false;
  }
}

/** Draw with some objects left out, without touching what hangs below them. */
export function withoutObjects(objects: THREE.Object3D[], draw: () => void): void {
  const masks = objects.map((o) => o.layers.mask);
  for (const o of objects) o.layers.mask = 0;
  try {
    draw();
  } finally {
    objects.forEach((o, i) => {
      o.layers.mask = masks[i]!;
    });
  }
}
