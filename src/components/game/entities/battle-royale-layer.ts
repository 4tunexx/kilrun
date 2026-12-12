import * as THREE from 'three';
import { toThree } from '../renderer/coords';

type Snapshot = {
  zone: { x: number; y: number; radius: number; target: number; shrinking: boolean };
  loot: Array<{ id: string; x: number; y: number; z?: number; kind: string; amount: number }>;
};

const LOOT_COLOR: Record<string, number> = { credits: 0xfbbf24, armor: 0x60a5fa, heal: 0x4ade80 };
const WALL_HEIGHT = 120;

/**
 * Battle Royale world visuals: the death-zone wall (a tall translucent red cylinder you can
 * see from anywhere), a faint ring marking the next safe circle, and glowing loot crates with
 * a light beam so they can be spotted across the arena. Fed from the synced room state.
 */
export class BattleRoyaleLayer {
  private readonly root = new THREE.Group();
  private readonly wall: THREE.Mesh;
  private readonly wallMat: THREE.MeshBasicMaterial;
  private readonly nextRing: THREE.Mesh;
  private readonly crates = new Map<string, THREE.Group>();
  private readonly crateGeo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
  private readonly beamGeo = new THREE.CylinderGeometry(0.06, 0.06, 14, 8, 1, true);
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.wallMat = new THREE.MeshBasicMaterial({
      color: 0xff2a2a,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, WALL_HEIGHT, 96, 1, true), this.wallMat);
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
    this.wall.position.set(cx, groundZ + WALL_HEIGHT / 2 - 10, cz);
    this.wall.scale.set(z.radius, 1, z.radius);
    // Pulse faster while the zone is actively closing.
    const pulse = 0.5 + 0.5 * Math.sin(this.time * (z.shrinking ? 5 : 1.6));
    this.wallMat.opacity = 0.16 + pulse * (z.shrinking ? 0.2 : 0.08);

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
      g.position.set(px, py + 0.3 + Math.sin(this.time * 2 + px) * 0.12, pz);
      g.rotation.y = this.time * 1.4;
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
    const box = new THREE.Mesh(
      this.crateGeo,
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.2 })
    );
    const beam = new THREE.Mesh(
      this.beamGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, fog: false })
    );
    beam.position.y = 7;
    g.add(box, beam);
    g.userData.mats = [box.material, beam.material];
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
