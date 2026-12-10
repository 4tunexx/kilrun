/**
 * Bullet tracers and impact sparks. Everything here is short lived and shares
 * one update call, so a firing weapon costs a handful of objects at most.
 */
import * as THREE from 'three';

export interface ShotFxSettings {
  tracerEnabled: boolean;
  tracerColor: string;
  /** Size of the blast at the barrel; 0 turns it off. Default 1. */
  muzzleFlash?: number;
  /** Spark size in metres; 0 turns impacts off. */
  impactSize: number;
}

interface Live {
  object: THREE.Object3D;
  material: THREE.LineBasicMaterial | THREE.PointsMaterial | THREE.MeshBasicMaterial;
  age: number;
  life: number;
  /** Starting opacity; 1 when left out. */
  opacity?: number;
  /** Metres a second the radius of a ground ring grows. */
  grow?: number;
  velocities?: THREE.Vector3[];
}

const TRACER_S = 0.09;
const IMPACT_S = 0.28;
const SPARKS = 10;
const MAX_LIVE = 48;

export class ShotFx {
  private live: Live[] = [];
  private ray = new THREE.Raycaster();
  // One light and sprite for good: adding lights mid-game recompiles shaders.
  private light = new THREE.PointLight(0xffb866, 0, 4, 2);
  private blast: THREE.Sprite;
  private blastLeft = 0;

  constructor(private scene: THREE.Object3D) {
    this.blast = new THREE.Sprite(
      new THREE.SpriteMaterial({
        color: 0xffc977,
        map: softDot(),
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.blast.visible = false;
    scene.add(this.light, this.blast);
  }

  /** The bang at the barrel: mostly light on the surroundings, with a faint glint. */
  muzzleBlast(at: THREE.Vector3, direction: THREE.Vector3, size = 1) {
    if (!(size > 0)) return;
    this.blast.position.copy(at).addScaledVector(direction, 0.03 * size);
    this.blast.scale.setScalar(0.13 * size * (0.8 + Math.random() * 0.4));
    this.blast.material.rotation = Math.random() * Math.PI * 2;
    this.blast.visible = true;
    this.light.position.copy(at);
    this.light.intensity = 1.8 * size;
    this.blastLeft = 0.06;

    const velocities: THREE.Vector3[] = [];
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      points.push(at.clone());
      velocities.push(
        new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5)
          .multiplyScalar(1.5)
          .addScaledVector(direction, 3 + Math.random() * 3)
      );
    }
    const material = new THREE.PointsMaterial({
      color: 0xffa040,
      size: 0.025 * size,
      map: softDot(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const object = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), material);
    this.add({ object, material, age: 0, life: 0.1, velocities, opacity: 0.6 });
  }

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
      map: softDot(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const object = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), material);
    this.add({ object, material, age: 0, life: IMPACT_S, velocities });
  }

  /**
   * Landing: a faint ring that spreads over the floor from the feet. It lies
   * flat, so it can never be drawn across the body.
   */
  dust(at: THREE.Vector3, strength: number) {
    const material = new THREE.MeshBasicMaterial({
      color: '#b8c0cc',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const object = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 32), material);
    object.position.copy(at).y += 0.03;
    object.rotation.x = -Math.PI / 2;
    const size = 0.3 + Math.min(2, strength) * 0.12;
    object.scale.setScalar(size * 0.6);
    this.add({ object, material, age: 0, life: 0.28, opacity: 0.22, grow: size * 2.5 });
  }

  private add(entry: Live) {
    entry.object.frustumCulled = false;
    this.scene.add(entry.object);
    this.live.push(entry);
    if (this.live.length > MAX_LIVE) this.remove(this.live.shift()!);
  }

  update(dt: number) {
    if (this.blastLeft > 0) {
      this.blastLeft -= dt;
      this.light.intensity *= Math.max(0, 1 - dt * 25);
      if (this.blastLeft <= 0) {
        this.blast.visible = false;
        this.light.intensity = 0;
      }
    }
    this.live = this.live.filter((entry) => {
      entry.age += dt;
      if (entry.age >= entry.life) {
        this.remove(entry);
        return false;
      }
      entry.material.opacity = (entry.opacity ?? 1) * (1 - entry.age / entry.life);
      if (entry.grow) entry.object.scale.addScalar(entry.grow * dt);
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
    this.light.removeFromParent();
    this.blast.removeFromParent();
    this.blast.material.dispose();
    this.live.forEach((entry) => this.remove(entry));
    this.live = [];
  }
}

let dot: THREE.Texture | null = null;

/** A round fading blob; without it points draw as hard squares. */
function softDot(): THREE.Texture | null {
  if (dot || typeof document === 'undefined') return dot;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const fade = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 32, 32);
  dot = new THREE.CanvasTexture(canvas);
  return dot;
}

function isWithin(object: THREE.Object3D, root: THREE.Object3D | null | undefined): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === root) return true;
  return false;
}
