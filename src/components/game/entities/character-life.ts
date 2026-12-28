/**
 * What makes a body feel alive on top of its animation takes: breathing, looking
 * around, leaning into turns, flinching, cartoon squash and blinking.
 *
 * The motion is plain maths (`LifeMotion`); the animation controller turns it into bones.
 */
import * as THREE from 'three';

export interface LifeInput {
  /** Body heading (rad) and ground speed (m/s). */
  yaw: number;
  speed: number;
  grounded: boolean;
  alive: boolean;
  /** Facing is locked to the aim: eyes on the target, no looking about. */
  focused: boolean;
  /** Playing with or looking over the weapon: the head watches it. */
  watching: boolean;
  /** Health 0..1. */
  vitality: number;
}

export interface LifePose {
  /** Chest rise (rad) and the slow shift of weight (rad). */
  breath: number;
  weight: number;
  headYaw: number;
  headPitch: number;
  /** Upper body roll into a turn (rad, + = towards its own left). */
  lean: number;
  /** Bent over in pain (rad). */
  hunch: number;
  /** Snap from being hit, and its direction (rad). */
  joltPitch: number;
  joltYaw: number;
  /** Cartoon stretch: + = taller and thinner, - = squashed. */
  squash: number;
  /** Eyes shut. */
  blink: boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class LifeMotion {
  readonly pose: LifePose = { breath: 0, weight: 0, headYaw: 0, headPitch: 0, lean: 0, hunch: 0, joltPitch: 0, joltYaw: 0, squash: 0, blink: false };
  private clock: number;
  private breathPhase = 0;
  /** 0 = rested, 1 = out of breath. */
  private effort = 0;
  private lastYaw: number | null = null;
  private turn = 0;
  private glance = { yaw: 0, pitch: 0, until: 0 };
  private nextBlink: number;
  private blinkUntil = 0;
  private jolt = 0;
  private joltSide = 1;
  private spring = 0;
  private springV = 0;
  private wasGrounded = true;
  private airTime = 0;

  constructor(private readonly random: () => number = Math.random) {
    // Two bodies side by side must not breathe or blink together.
    this.clock = random() * 20;
    this.breathPhase = random() * Math.PI * 2;
    this.nextBlink = this.clock + 1 + random() * 3;
  }

  /** Taking a hit: head and chest snap back, eyes shut for a moment. */
  hurt(strength = 1) {
    this.jolt = clamp(Math.max(this.jolt, strength), 0, 1.4);
    this.joltSide = this.random() < 0.5 ? -1 : 1;
    this.springV -= 1.1 * Math.min(1, strength);
    this.blinkUntil = this.clock + 0.16;
  }

  step(dt: number, input: LifeInput): LifePose {
    dt = Math.min(dt, 0.1);
    this.clock += dt;
    const t = this.clock;
    const p = this.pose;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);

    const working = clamp((input.speed - 2) / 5, 0, 1);
    this.effort += (working - this.effort) * ease(working > this.effort ? 0.35 : 0.18);
    const pain = clamp((0.4 - input.vitality) / 0.4, 0, 1);
    const drive = Math.max(this.effort, pain * 0.8);
    this.breathPhase += dt * (1.5 + drive * 4);
    const still = 1 - clamp(input.speed / 3, 0, 1);
    p.breath = Math.sin(this.breathPhase) * (0.018 + drive * 0.035) * (0.35 + 0.65 * still);
    p.weight = Math.sin(t * 0.55) * 0.022 * still;

    const rate = this.lastYaw === null || dt <= 0 ? 0 : wrap(input.yaw - this.lastYaw) / dt;
    this.lastYaw = input.yaw;
    this.turn += (clamp(rate, -7, 7) - this.turn) * ease(9);
    const lean = input.grounded ? this.turn * 0.045 * clamp(input.speed / 5, 0, 1) : 0;
    p.lean += (clamp(lean, -0.22, 0.22) - p.lean) * ease(8);

    // Eyes lead a turn; standing about, they wander.
    let yaw = clamp(this.turn * 0.11, -0.5, 0.5);
    let pitch = 0;
    if (input.watching) {
      yaw = -0.22;
      pitch = 0.2;
    } else if (!input.focused && input.speed < 0.5 && input.grounded) {
      if (t > this.glance.until) {
        const ahead = this.random() < 0.4;
        this.glance = {
          yaw: ahead ? 0 : (this.random() * 2 - 1) * 0.75,
          pitch: ahead ? 0 : (this.random() * 2 - 1) * 0.16,
          until: t + 1.1 + this.random() * 2.6,
        };
        if (!ahead && this.random() < 0.6) this.nextBlink = Math.min(this.nextBlink, t);
      }
      yaw += this.glance.yaw;
      pitch += this.glance.pitch;
    }
    p.headYaw += (clamp(yaw, -0.9, 0.9) - p.headYaw) * ease(7);
    p.headPitch += (pitch - p.headPitch) * ease(7);

    p.hunch += ((input.focused ? 0 : pain * 0.2 * still) - p.hunch) * ease(3);
    this.jolt *= Math.exp(-7 * dt);
    p.joltPitch = -0.3 * this.jolt;
    p.joltYaw = 0.28 * this.jolt * this.joltSide;

    // Squash on landing, stretch on take-off.
    if (input.grounded && !this.wasGrounded && this.airTime > 0.18) this.springV -= clamp(0.9 + this.airTime * 1.6, 0, 2.6);
    if (!input.grounded && this.wasGrounded) this.springV += 1.3;
    this.airTime = input.grounded ? 0 : this.airTime + dt;
    this.wasGrounded = input.grounded;
    for (let left = dt; left > 0; left -= 0.016) {
      const h = Math.min(0.016, left);
      this.springV += (-this.spring * 420 - this.springV * 22) * h;
      this.spring += this.springV * h;
    }
    p.squash = clamp(this.spring, -0.16, 0.12);

    if (t >= this.nextBlink) {
      this.blinkUntil = t + 0.12;
      // Now and then a double blink.
      this.nextBlink = t + (this.random() < 0.18 ? 0.26 : 1.8 + this.random() * 3.6);
    }
    p.blink = !input.alive || t < this.blinkUntil;
    return p;
  }
}

interface Eye {
  /** The eye's own triangles, and which way each corner faces (smoothed). */
  points: THREE.Vector3[];
  normals: THREE.Vector3[];
  /** Where on the skin picture the face next to it is, so the lid is painted like the face. */
  uv: [number, number];
}

const eyesOf = new WeakMap<THREE.BufferGeometry, Eye[]>();

/** The eyes are small loose domes on the body mesh: find them once per model. */
export function findEyes(geometry: THREE.BufferGeometry): Eye[] {
  const known = eyesOf.get(geometry);
  if (known) return known;
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const ids = new Map<string, number>();
  const id = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    id[i] = ids.get(key)!;
  }
  const parent = Array.from({ length: ids.size }, (_, i) => i);
  const find = (x: number) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]!]!;
    return x;
  };
  const corners = geometry.index ? geometry.index.count : pos.count;
  const at = (i: number) => (geometry.index ? geometry.index.getX(i) : i);
  for (let i = 0; i + 2 < corners; i += 3) {
    const a = find(id[at(i)]!);
    parent[find(id[at(i + 1)]!)] = a;
    parent[find(id[at(i + 2)]!)] = a;
  }
  const parts = new Map<number, { box: THREE.Box3; n: number }>();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    const r = find(id[i]!);
    const part = parts.get(r) ?? parts.set(r, { box: new THREE.Box3(), n: 0 }).get(r)!;
    part.box.expandByPoint(v.fromBufferAttribute(pos, i));
    part.n += 1;
  }
  const small = [...parts.entries()].filter(([, p]) => p.n < pos.count * 0.05);
  // Exactly one pair, or it is not a face we know.
  const eyes: Eye[] = [];
  if (small.length === 2 && parts.size === 3 && small[0]![1].n === small[1]![1].n) {
    const own = new Set(small.map(([r]) => r));
    for (const [root, part] of small) {
      const centre = part.box.getCenter(new THREE.Vector3());
      let best = Infinity;
      let spot: [number, number] = [0, 0];
      for (let i = 0; i < pos.count; i += 1) {
        if (own.has(find(id[i]!))) continue;
        const d = v.fromBufferAttribute(pos, i).distanceToSquared(centre);
        if (d >= best) continue;
        best = d;
        spot = uv ? [uv.getX(i), uv.getY(i)] : spot;
      }
      const points: THREE.Vector3[] = [];
      const corner: number[] = [];
      const smooth = new Map<number, THREE.Vector3>();
      for (let i = 0; i + 2 < corners; i += 3) {
        const tri = [at(i), at(i + 1), at(i + 2)];
        if (find(id[tri[0]!]!) !== root) continue;
        const [a, b, c] = tri.map((n) => new THREE.Vector3().fromBufferAttribute(pos, n)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        const face = b.clone().sub(a).cross(c.clone().sub(a));
        for (const n of tri) (smooth.get(id[n]!) ?? smooth.set(id[n]!, new THREE.Vector3()).get(id[n]!)!).add(face);
        points.push(a, b, c);
        corner.push(...tri.map((n) => id[n]!));
      }
      smooth.forEach((n) => n.normalize());
      eyes.push({ points, normals: corner.map((n) => smooth.get(n)!), uv: spot });
    }
  }
  eyesOf.set(geometry, eyes);
  return eyes;
}

/** The eye again, swollen by `grow` metres, in the space of the head bone. */
function eyeShell(eye: Eye, grow: number, toHead: THREE.Matrix4): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry().setFromPoints(eye.points.map((p, i) => p.clone().addScaledVector(eye.normals[i]!, grow)));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(eye.normals.flatMap((n) => n.toArray()), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(eye.points.flatMap(() => eye.uv), 2));
  return geometry.applyMatrix4(toHead);
}

/** Eyes, and the skin-coloured lids that close over them for a blink. */
export class Eyelids {
  private lids: { mesh: THREE.Mesh; pupil: THREE.Mesh; body: THREE.SkinnedMesh }[] = [];

  /** Glossy ink-black, whatever colour the body is: the eyes read from across the room. */
  private readonly black = new THREE.MeshStandardMaterial({ color: 0x0b0b12, roughness: 0.12, name: 'eye' });

  private readonly white = new THREE.MeshBasicMaterial({ color: 0xffffff, name: 'eye' });

  constructor(root: THREE.Object3D, head: THREE.Object3D | null) {
    if (!head) return;
    const bodies: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && mesh.userData.bodyMesh) bodies.push(mesh);
    });
    for (const body of bodies) {
      const bone = body.skeleton.bones.findIndex((b) => b === head);
      if (bone < 0) continue;
      const toHead = body.skeleton.boneInverses[bone]!.clone().multiply(body.bindMatrix);
      for (const eye of findEyes(body.geometry)) {
        const pupil = new THREE.Mesh(eyeShell(eye, 0.0012, toHead), this.black);
        pupil.name = 'eye';
        pupil.userData.keepFinish = true;
        head.add(pupil);
        // A speck of light, up and to one side on both eyes.
        const up = new THREE.Vector3(0.35, 0.55, 1).normalize();
        let best = 0;
        eye.normals.forEach((n, i) => (best = n.dot(up) > eye.normals[best]!.dot(up) ? i : best));
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), this.white);
        glint.position.copy(eye.points[best]!).applyMatrix4(toHead);
        glint.name = 'eye';
        glint.userData.keepFinish = true;
        pupil.add(glint);
        // Just proud of the eye: any more and it shows through a mask.
        const dome = eyeShell(eye, 0.0028, toHead);
        const mesh = new THREE.Mesh(dome, body.material);
        mesh.name = 'eyelid';
        mesh.visible = false;
        mesh.userData.skipBloom = true;
        head.add(mesh);
        this.lids.push({ mesh, pupil, body });
      }
    }
  }

  set(shut: boolean) {
    for (const { mesh, pupil, body } of this.lids) {
      pupil.visible = !shut && body.visible;
      const show = shut && body.visible;
      if (show && mesh.material !== body.material) mesh.material = body.material;
      mesh.visible = show;
    }
  }

  dispose() {
    for (const { mesh, pupil } of this.lids) {
      pupil.removeFromParent();
      pupil.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.lids = [];
    this.black.dispose();
    this.white.dispose();
  }
}
