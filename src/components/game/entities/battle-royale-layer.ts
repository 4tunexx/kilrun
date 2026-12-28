import * as THREE from 'three';
import { cloneGltfScene, loadGltf } from '../renderer/asset-loader';
import { toThree } from '../renderer/coords';

const CASE_URL = '/game/props/trial/weapon-crate-long.glb';

type Snapshot = {
  zone: { x: number; y: number; radius: number; target: number; shrinking: boolean };
  loot: Array<{ id: string; x: number; y: number; z?: number; kind: string; amount: number }>;
};

const LOOT_COLOR: Record<string, number> = { credits: 0xfbbf24, armor: 0x60a5fa, heal: 0x4ade80 };
const WALL_HEIGHT = 18;

/** An open tube, strong at its foot and gone at the top. */
function fadingTube(top: number, bottom: number, height: number, sides: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(top, bottom, height, sides, 8, true);
  const uv = geo.getAttribute('uv');
  const rgba = new Float32Array(uv.count * 4);
  for (let i = 0; i < uv.count; i += 1) rgba.set([1, 1, 1, (1 - uv.getY(i)) ** 2], i * 4);
  geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  return geo;
}

/**
 * Battle Royale world visuals: the death-zone wall (a red curtain that stands higher
 * than the arena walls and fades out upwards), a faint ring marking the next safe circle, and glowing loot crates with
 * a light beam so they can be spotted across the arena. Fed from the synced room state.
 */
export class BattleRoyaleLayer {
  private readonly root = new THREE.Group();
  private readonly wall: THREE.Mesh;
  private readonly wallMat: THREE.MeshBasicMaterial;
  private readonly nextRing: THREE.Mesh;
  private readonly crates = new Map<string, THREE.Group>();
  private readonly crateGeo = new THREE.BoxGeometry(0.5, 0.03, 0.06);
  private readonly beamGeo = fadingTube(0.03, 0.09, 3.2, 10);
  private time = 0;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene) {
    this.wallMat = new THREE.MeshBasicMaterial({
      color: 0xff2a2a,
      transparent: true,
      vertexColors: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this.wall = new THREE.Mesh(fadingTube(1, 1, WALL_HEIGHT, 96), this.wallMat);
    this.wall.visible = false;
    this.wall.frustumCulled = false;
    this.nextRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.06, 6, 128),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, fog: false })
    );
    this.nextRing.rotation.x = Math.PI / 2;
    this.nextRing.visible = false;
    this.root.add(this.wall, this.nextRing);
    scene.add(this.root);
  }

  sync(snap: Snapshot | null, dt: number, groundZ = 0) {
    this.time += dt;
    if (!snap || snap.zone.radius <= 0) {
      this.wall.visible = false;
      this.nextRing.visible = false;
      this.clearCrates();
      return;
    }
    const z = snap.zone;
    const [cx, , cz] = toThree(z.x, z.y, 0);
    this.wall.visible = true;
    this.wall.position.set(cx, groundZ + WALL_HEIGHT / 2 - 4, cz);
    this.wall.scale.set(z.radius, 1, z.radius);
    // Pulse faster while the zone is actively closing.
    const pulse = 0.5 + 0.5 * Math.sin(this.time * (z.shrinking ? 5 : 1.6));
    this.wallMat.opacity = 0.3 + pulse * (z.shrinking ? 0.25 : 0.1);

    const showNext = z.target < z.radius - 0.5;
    this.nextRing.visible = showNext;
    if (showNext) {
      this.nextRing.position.set(cx, groundZ + 0.15, cz);
      this.nextRing.scale.set(z.target, z.target, 1);
    }

    const live = new Set<string>();
    for (const c of snap.loot) {
      live.add(c.id);
      let g = this.crates.get(c.id);
      if (!g) {
        g = this.makeCrate(c.kind);
        this.crates.set(c.id, g);
        this.root.add(g);
      }
      const [px, py, pz] = toThree(c.x, c.y, c.z ?? groundZ);
      // The match state holds cases a little above their floor.
      g.position.set(px, py - 0.6, pz);
      g.rotation.y = px * 2.3 + pz;
      const light = (g.userData.mats as THREE.MeshBasicMaterial[])[0]!;
      light.opacity = 0.5 + 0.2 * Math.sin(this.time * 2.4 + px);
    }
    for (const [id, g] of this.crates) {
      if (live.has(id)) continue;
      this.root.remove(g);
      this.disposeCrate(g);
      this.crates.delete(id);
    }
  }

  private makeCrate(kind: string): THREE.Group {
    const color = LOOT_COLOR[kind] ?? 0xfbbf24;
    const g = new THREE.Group();
    void loadGltf(CASE_URL).then((gltf) => {
      if (!this.disposed) g.add(cloneGltfScene(gltf));
    }).catch(() => {});
    // A lid light in the colour of what is inside.
    const strip = new THREE.Mesh(this.crateGeo, new THREE.MeshBasicMaterial({ color }));
    strip.position.y = 0.4;
    const beam = new THREE.Mesh(
      this.beamGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, vertexColors: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })
    );
    beam.position.y = 2;
    g.add(strip, beam);
    g.userData.mats = [beam.material, strip.material];
    return g;
  }

  private disposeCrate(g: THREE.Group) {
    for (const m of (g.userData.mats as THREE.Material[]) ?? []) m.dispose();
  }

  private clearCrates() {
    for (const g of this.crates.values()) {
      this.root.remove(g);
      this.disposeCrate(g);
    }
    this.crates.clear();
  }

  dispose() {
    this.disposed = true;
    this.clearCrates();
    this.scene.remove(this.root);
    this.wall.geometry.dispose();
    this.wallMat.dispose();
    this.nextRing.geometry.dispose();
    (this.nextRing.material as THREE.Material).dispose();
    this.crateGeo.dispose();
    this.beamGeo.dispose();
  }
}
