/**
 * Bullet tracers and impact sparks. Everything here is short lived and shares
 * one update call, so a firing weapon costs a handful of objects at most.
 */
import * as THREE from 'three';
import { AnimeFx } from '../effects/anime-fx';

export interface ShotFxSettings {
  tracerEnabled: boolean;
  tracerColor: string;
  /** Size of the blast at the barrel; 0 turns it off. Default 1. */
  muzzleFlash?: number;
  /** Spark size in metres; 0 turns impacts off. */
  impactSize: number;
  /** Leave bullet holes on what a shot hits. Default on. */
  bulletHoles?: boolean;
}

export interface ShotShape {
  /** Pellets in one shot: each leaves its own hole. */
  pellets?: number;
  /** How far pellets scatter over the wall, metres. */
  spread?: number;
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
/** Bullet holes kept at once; the oldest is reused when they run out. */
export const MAX_BULLET_HOLES = 96;

export class ShotFx {
  private live: Live[] = [];
  private ray = new THREE.Raycaster();
  // One light and sprite for good: adding lights mid-game recompiles shaders.
  private light = new THREE.PointLight(0xffb866, 0, 4, 2);
  private blast: THREE.Sprite;
  private blastLeft = 0;
  private holes: THREE.Mesh[] = [];
  private holeNext = 0;
  private holeGroup: THREE.Group | null = null;
  private holeMaterial: THREE.MeshLambertMaterial | null = null;

  /** Comic bursts, shards and puffs drawn with the shots. */
  readonly anime: AnimeFx;

  constructor(private scene: THREE.Object3D) {
    this.anime = new AnimeFx(scene);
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
    this.anime.muzzle(at, direction, size);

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
    ignore?: THREE.Object3D | null,
    shape?: ShotShape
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
    if (hit && settings.impactSize > 0) {
      this.impact(end, aim.direction, settings);
      const back = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : aim.direction.clone().negate();
      if (back.dot(aim.direction) > 0) back.negate();
      this.anime.wall(end, back, Math.min(1.8, 0.8 + (shape?.pellets ?? 1) * 0.12));
    }
    if (hit?.face && settings.bulletHoles !== false) {
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      this.bulletHole(end, normal, aim.direction, 0);
      const pellets = Math.min(12, Math.max(1, Math.round(shape?.pellets ?? 1)));
      for (let i = 1; i < pellets; i++) this.bulletHole(end, normal, aim.direction, shape?.spread ?? 0.3);
    }
  }

  /** A mark where a bullet went in, lying flat on the surface it hit. */
  bulletHole(at: THREE.Vector3, normal: THREE.Vector3, shotDir: THREE.Vector3, scatter: number) {
    const n = normal.clone().normalize();
    if (n.dot(shotDir) > 0) n.negate();
    if (!this.holeGroup) {
      this.holeGroup = new THREE.Group();
      this.holeGroup.name = 'bullet_holes';
      this.scene.add(this.holeGroup);
      this.holeMaterial = new THREE.MeshLambertMaterial({
        map: holeTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
    }
    const mesh =
      this.holes.length < MAX_BULLET_HOLES
        ? new THREE.Mesh(HOLE_GEOMETRY, this.holeMaterial!)
        : this.holes[this.holeNext++ % MAX_BULLET_HOLES]!;
    if (!this.holes.includes(mesh)) {
      mesh.frustumCulled = false;
      this.holes.push(mesh);
      this.holeGroup.add(mesh);
    }
    const pos = at.clone();
    if (scatter > 0) {
      const tangent = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
      const bitangent = new THREE.Vector3().crossVectors(n, tangent);
      const r = scatter * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      pos.addScaledVector(tangent, Math.cos(a) * r).addScaledVector(bitangent, Math.sin(a) * r);
    }
    mesh.position.copy(pos).addScaledVector(n, 0.004);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    mesh.rotateZ(Math.random() * Math.PI * 2);
    mesh.scale.setScalar(0.13 + Math.random() * 0.07);
  }

  /** Bullet holes drawn right now. */
  get holeCount(): number {
    return this.holes.length;
  }

  clearHoles() {
    this.holes.forEach((h) => h.removeFromParent());
    this.holes = [];
    this.holeNext = 0;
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
    if (strength > 0.35) this.anime.puff(at, Math.min(2, strength));
    const object = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 32), material);
    object.position.copy(at).y += 0.03;
    object.rotation.x = -Math.PI / 2;
    const size = 0.3 + Math.min(2, strength) * 0.12;
    object.scale.setScalar(size * 0.6);
    this.add({ object, material, age: 0, life: 0.28, opacity: 0.22, grow: size * 2.5 });
  }

  /** Where an enemy fell: a flash ring and a spray of sparks, bigger in a combo. */
  killBurst(at: THREE.Vector3, color: string, combo: number) {
    const power = Math.min(5, Math.max(1, combo));
    this.anime.kill(at, color, combo);
    const ringMat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40), ringMat);
    ring.position.copy(at);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar(0.3);
    this.add({ object: ring, material: ringMat, age: 0, life: 0.42, opacity: 0.85, grow: 3.5 + power * 1.4 });

    const count = 14 + power * 5;
    const velocities: THREE.Vector3[] = [];
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 2 + Math.random() * (2.2 + power * 0.6);
      velocities.push(new THREE.Vector3(Math.cos(a) * speed, 1.5 + Math.random() * 3.5, Math.sin(a) * speed));
    }
    const sparkMat = new THREE.PointsMaterial({
      color, size: 0.13, map: softDot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(new THREE.BufferGeometry().setFromPoints(velocities.map(() => at.clone())), sparkMat);
    this.add({ object: sparks, material: sparkMat, age: 0, life: 0.6, velocities });
  }

  private add(entry: Live) {
    entry.object.frustumCulled = false;
    this.scene.add(entry.object);
    this.live.push(entry);
    if (this.live.length > MAX_LIVE) this.remove(this.live.shift()!);
  }

  update(dt: number) {
    this.anime.update(dt);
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
    this.anime.dispose();
    this.clearHoles();
    this.holeGroup?.removeFromParent();
    this.holeMaterial?.map?.dispose();
    this.holeMaterial?.dispose();
    this.light.removeFromParent();
    this.blast.removeFromParent();
    this.blast.material.dispose();
    this.live.forEach((entry) => this.remove(entry));
    this.live = [];
  }
}

const HOLE_GEOMETRY = new THREE.PlaneGeometry(1, 1);
let holeMap: THREE.Texture | null = null;

/** A dark pit with a scorched rim and a few chips, on a clear background. */
function holeTexture(): THREE.Texture | null {
  if (holeMap || typeof document === 'undefined') return holeMap;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size / 2;
  const scorch = ctx.createRadialGradient(c, c, 4, c, c, c);
  scorch.addColorStop(0, 'rgba(20,18,16,0.85)');
  scorch.addColorStop(0.55, 'rgba(40,36,32,0.45)');
  scorch.addColorStop(1, 'rgba(40,36,32,0)');
  ctx.fillStyle = scorch;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(4,4,4,1)';
  ctx.beginPath();
  ctx.arc(c, c, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(225,218,205,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(c, c, 8, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    ctx.strokeStyle = 'rgba(10,10,10,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 8, c + Math.sin(a) * 8);
    ctx.lineTo(c + Math.cos(a) * (14 + (i % 3) * 5), c + Math.sin(a) * (14 + (i % 3) * 5));
    ctx.stroke();
  }
  holeMap = new THREE.CanvasTexture(canvas);
  return holeMap;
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
