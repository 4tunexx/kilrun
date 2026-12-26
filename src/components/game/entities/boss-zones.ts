/** Red floor warnings, falling fireballs and spat acid for Horde boss attacks. */
import * as THREE from 'three';

export interface BossZoneMessage {
  kind: 'fire' | 'acid';
  x: number;
  y: number;
  z: number;
  radius: number;
  delayMs: number;
  fromX: number;
  fromY: number;
  fromZ: number;
}

const FADE_MS = 500;
const COLOR = { fire: 0xff5a1f, acid: 0x7ddc1f };

interface Zone {
  msg: BossZoneMessage;
  born: number;
  group: THREE.Group;
  fill: THREE.Mesh;
  shot: THREE.Mesh;
  materials: THREE.Material[];
}

export class BossZoneLayer {
  private readonly root = new THREE.Group();
  private readonly ring = new THREE.RingGeometry(0.9, 1, 40);
  private readonly disc = new THREE.CircleGeometry(1, 40);
  private readonly ball = new THREE.SphereGeometry(1, 10, 8);
  private zones: Zone[] = [];

  constructor(scene: THREE.Scene) {
    this.root.name = 'boss-zones';
    scene.add(this.root);
  }

  add(msg: BossZoneMessage, now = performance.now()) {
    const flat = (color: number, opacity: number) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
    const materials = [flat(0xef1f2d, 0.95), flat(0xef1f2d, 0.3), flat(COLOR[msg.kind], 1)];
    const group = new THREE.Group();
    // Same swizzle as toThree(): sim (x, y, z) -> three (y, z, x).
    group.position.set(msg.y, msg.z + 0.07, msg.x);
    const edge = new THREE.Mesh(this.ring, materials[0]);
    const fill = new THREE.Mesh(this.disc, materials[1]);
    for (const m of [edge, fill]) {
      m.rotation.x = -Math.PI / 2;
      m.scale.setScalar(msg.radius);
      group.add(m);
    }
    const shot = new THREE.Mesh(this.ball, materials[2]);
    shot.scale.setScalar(msg.kind === 'fire' ? 0.55 : 0.3);
    this.root.add(group, shot);
    this.zones.push({ msg, born: now, group, fill, shot, materials });
  }

  update(now = performance.now()) {
    this.zones = this.zones.filter((zone) => {
      const { msg, born, fill, shot, materials, group } = zone;
      const t = (now - born) / msg.delayMs;
      if (t < 1) {
        fill.scale.setScalar(msg.radius * Math.max(0.05, t));
        if (msg.kind === 'acid') {
          // Lobbed from the boss's mouth in an arc.
          const lerp = (a: number, b: number) => a + (b - a) * t;
          shot.position.set(lerp(msg.fromY, msg.y), lerp(msg.fromZ, msg.z) + Math.sin(t * Math.PI) * 3, lerp(msg.fromX, msg.x));
        } else {
          shot.position.set(msg.y, msg.z + (1 - t) * 14, msg.x);
          shot.visible = t > 0.45;
        }
        return true;
      }
      const gone = (now - born - msg.delayMs) / FADE_MS;
      if (gone >= 1) {
        this.root.remove(group, shot);
        materials.forEach((m) => m.dispose());
        return false;
      }
      shot.visible = false;
      (fill.material as THREE.MeshBasicMaterial).color.setHex(COLOR[msg.kind]);
      (fill.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - gone);
      (materials[0] as THREE.MeshBasicMaterial).opacity = 1 - gone;
      fill.scale.setScalar(msg.radius);
      return true;
    });
  }

  destroy() {
    for (const zone of this.zones) zone.materials.forEach((m) => m.dispose());
    this.zones = [];
    this.ring.dispose();
    this.disc.dispose();
    this.ball.dispose();
    this.root.removeFromParent();
  }
}
