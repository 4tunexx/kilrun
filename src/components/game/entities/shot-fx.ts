/**
 * Bullet tracers and impact sparks. Everything here is short lived and shares
 * one update call, so a firing weapon costs a handful of objects at most.
 */
import * as THREE from 'three';

export interface ShotFxSettings {
  tracerEnabled: boolean;
  tracerColor: string;
  /** Spark size in metres; 0 turns impacts off. */
  impactSize: number;
}

interface Live {
  object: THREE.Object3D;
  material: THREE.LineBasicMaterial | THREE.PointsMaterial;
  age: number;
  life: number;
  velocities?: THREE.Vector3[];
}

const TRACER_S = 0.09;
const IMPACT_S = 0.28;
const SPARKS = 10;
const MAX_LIVE = 48;

export class ShotFx {
  private live: Live[] = [];
  private ray = new THREE.Raycaster();

  constructor(private scene: THREE.Object3D) {}

  /**
   * Draw a shot from the muzzle towards where `aim` points: the first thing it
   * hits among `collidables`, or `range` metres out.
   */
  shoot(
    from: THREE.Vector3,
    aim: THREE.Ray,
    range: number,
    collidables: THREE.Object3D[],
    settings: ShotFxSettings,
    ignore?: THREE.Object3D | null
  ) {
    this.ray.set(aim.origin, aim.direction);
    // The camera sits behind the shooter; skip anything between the two.
    this.ray.near = Math.max(0, from.distanceTo(aim.origin) - 0.5);
    this.ray.far = this.ray.near + range;
    const hit = collidables.length
      ? this.ray.intersectObjects(collidables, true).find((h) => !isWithin(h.object, ignore))
      : undefined;
    const end = hit ? hit.point.clone() : aim.at(this.ray.far, new THREE.Vector3());
    if (settings.tracerEnabled) this.tracer(from, end, settings.tracerColor);
    if (hit && settings.impactSize > 0) this.impact(end, aim.direction, settings);
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, color: string) {
    const geometry = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.add({ object: new THREE.Line(geometry, material), material, age: 0, life: TRACER_S });
  }

  private impact(at: THREE.Vector3, direction: THREE.Vector3, settings: ShotFxSettings) {
    const velocities: THREE.Vector3[] = [];
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < SPARKS; i++) {
      points.push(at.clone());
      velocities.push(
        new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5)
          .addScaledVector(direction, -0.6)
          .multiplyScalar(3)
      );
    }
    const material = new THREE.PointsMaterial({
      color: settings.tracerColor,
      size: settings.impactSize,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const object = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), material);
    this.add({ object, material, age: 0, life: IMPACT_S, velocities });
  }

  private add(entry: Live) {
    entry.object.frustumCulled = false;
    this.scene.add(entry.object);
    this.live.push(entry);
    if (this.live.length > MAX_LIVE) this.remove(this.live.shift()!);
  }

  update(dt: number) {
    this.live = this.live.filter((entry) => {
      entry.age += dt;
      if (entry.age >= entry.life) {
        this.remove(entry);
        return false;
      }
      entry.material.opacity = 1 - entry.age / entry.life;
      if (entry.velocities) {
        const position = (entry.object as THREE.Points).geometry.getAttribute('position');
        entry.velocities.forEach((v, i) => {
          v.y -= 9 * dt;
          position.setXYZ(i, position.getX(i) + v.x * dt, position.getY(i) + v.y * dt, position.getZ(i) + v.z * dt);
        });
        position.needsUpdate = true;
      }
      return true;
    });
  }

  private remove(entry: Live) {
    entry.object.removeFromParent();
    (entry.object as THREE.Line).geometry.dispose();
    entry.material.dispose();
  }

  get count(): number {
    return this.live.length;
  }

  dispose() {
    this.live.forEach((entry) => this.remove(entry));
    this.live = [];
  }
}

function isWithin(object: THREE.Object3D, root: THREE.Object3D | null | undefined): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === root) return true;
  return false;
}
