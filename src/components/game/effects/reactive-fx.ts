import * as THREE from 'three';
import { BOX_GEO, PUFF_GEO, RING_GEO, SPHERE_GEO, easeOut, glowMat } from './power-fx';
import type { ReactiveKind } from '@shared/reactive-material';

/** Looks per kind: debris colour, spark colour and how chunky the pieces are. */
interface Look {
  debris: number;
  glow: number;
  chunk: number;
}
const LOOKS: Record<ReactiveKind, Look> = {
  breakable: { debris: 0x9a6a3a, glow: 0xffd9a0, chunk: 1 },
  glass: { debris: 0xbfe9ff, glow: 0xe6f8ff, chunk: 0.55 },
  explosive: { debris: 0x4a4038, glow: 0xff9a2e, chunk: 1 },
  flammable: { debris: 0x2a2420, glow: 0xff7a1c, chunk: 0.8 },
  pushable: { debris: 0x8a8a8a, glow: 0xdddddd, chunk: 1 },
  crumbling: { debris: 0x8d8579, glow: 0xdddddd, chunk: 1.15 },
  jelly: { debris: 0xff6fd0, glow: 0xff9ae0, chunk: 0.8 },
  metal: { debris: 0x9aa4ad, glow: 0xffe9a8, chunk: 0.6 },
  electric: { debris: 0x4a5a6a, glow: 0x7fd8ff, chunk: 0.7 },
  toxic: { debris: 0x5a7a2a, glow: 0x9dff3a, chunk: 0.8 },
};

interface Particle {
  mesh: THREE.Mesh;
  mat: THREE.Material;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  floorY: number | null;
  scaleTo: number;
  scaleFrom: number;
  fade: boolean;
  solid: boolean;
}

export interface FxBox {
  center: THREE.Vector3;
  size: THREE.Vector3;
}

const MAX_PARTICLES = 420;
const UP = new THREE.Vector3(0, 1, 0);

/** Debris, fire, blasts, arcs and clouds for the reactive props. */
export class ReactiveFx {
  readonly group = new THREE.Group();
  private parts: Particle[] = [];
  private rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; from: number; to: number; flat: boolean }> = [];
  private arcs: Array<{ line: THREE.Line; mat: THREE.LineBasicMaterial; t: number; dur: number }> = [];
  private shake = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'reactive_fx';
    scene.add(this.group);
  }

  consumeShake(): number {
    const s = this.shake;
    this.shake = 0;
    return s;
  }

  private tint(base: number, color: string): number {
    return color ? new THREE.Color(color).getHex() : base;
  }

  private add(p: Particle) {
    if (this.parts.length >= MAX_PARTICLES) this.remove(0);
    this.group.add(p.mesh);
    this.parts.push(p);
  }

  private remove(i: number) {
    const p = this.parts[i];
    if (!p) return;
    this.group.remove(p.mesh);
    p.mat.dispose();
    this.parts.splice(i, 1);
  }

  /** Pieces thrown out of a prop. `dir` is where the hit came from going to (world, y up). */
  debris(kind: ReactiveKind, box: FxBox, count: number, dir: THREE.Vector3, color: string, intensity: number) {
    const look = LOOKS[kind];
    const floorY = box.center.y - box.size.y / 2;
    const n = Math.round(count * Math.max(0.3, intensity));
    const base = this.tint(look.debris, color);
    const glass = kind === 'glass';
    const frost = kind === 'jelly';
    for (let i = 0; i < n; i++) {
      const s = (0.07 + Math.random() * 0.16) * look.chunk * Math.max(0.6, Math.min(box.size.x, box.size.y, box.size.z) * 0.6);
      const mat = glass
        ? new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
        : frost
          ? glowMat(base, 0.9)
          : new THREE.MeshLambertMaterial({ color: new THREE.Color(base).offsetHSL(0, 0, (Math.random() - 0.5) * 0.18) });
      const mesh = new THREE.Mesh(glass ? PUFF_GEO : BOX_GEO, mat);
      mesh.position.set(
        box.center.x + (Math.random() - 0.5) * box.size.x,
        box.center.y + (Math.random() - 0.5) * box.size.y,
        box.center.z + (Math.random() - 0.5) * box.size.z
      );
      if (glass) mesh.scale.set(s * 1.6, s * 0.18, s * 1.1);
      else mesh.scale.set(s * (0.6 + Math.random()), s * (0.4 + Math.random() * 0.8), s * (0.6 + Math.random()));
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const out = new THREE.Vector3(mesh.position.x - box.center.x, 0, mesh.position.z - box.center.z).normalize();
      this.add({
        mesh,
        mat,
        vel: new THREE.Vector3(
          out.x * (1.5 + Math.random() * 3) + dir.x * 3,
          2 + Math.random() * 4.5,
          out.z * (1.5 + Math.random() * 3) + dir.z * 3
        ),
        spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        life: 0,
        maxLife: 1.6 + Math.random() * 1.2,
        gravity: 16,
        floorY,
        scaleFrom: 1,
        scaleTo: 0.05,
        fade: false,
        solid: true,
      });
    }
  }

  /** A burst of bright sparks (bullet impacts, metal, zaps). */
  sparks(at: THREE.Vector3, color: number, count: number, spread = 1) {
    for (let i = 0; i < count; i++) {
      const mat = glowMat(color, 1);
      const mesh = new THREE.Mesh(BOX_GEO, mat);
      mesh.scale.set(0.025, 0.025, 0.18);
      mesh.position.copy(at);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.1, Math.random() - 0.5).normalize().multiplyScalar((2 + Math.random() * 5) * spread);
      mesh.lookAt(at.clone().add(v));
      this.add({ mesh, mat, vel: v, spin: new THREE.Vector3(), life: 0, maxLife: 0.35 + Math.random() * 0.35, gravity: 9, floorY: null, scaleFrom: 1, scaleTo: 0.2, fade: true, solid: false });
    }
  }

  /** Hit puff where a bullet lands. */
  impact(kind: ReactiveKind, at: THREE.Vector3, color: string) {
    const look = LOOKS[kind];
    this.sparks(at, this.tint(look.glow, color), kind === 'metal' ? 12 : kind === 'electric' ? 9 : 5, kind === 'metal' ? 1.2 : 0.7);
    if (kind === 'metal') this.ring(at, 0.45, 0.28, this.tint(look.glow, color), false);
  }

  private ring(at: THREE.Vector3, radius: number, dur: number, color: number, flat: boolean, startRadius = 0.1) {
    const mat = glowMat(color, 0.9);
    const mesh = new THREE.Mesh(RING_GEO, mat);
    mesh.position.copy(at);
    if (flat) mesh.rotation.x = -Math.PI / 2;
    mesh.userData.faceCamera = !flat;
    this.group.add(mesh);
    this.rings.push({ mesh, mat, t: 0, dur, from: startRadius, to: radius, flat });
  }

  /** A fireball with a ground shockwave, flying sparks and rolling smoke. */
  explosion(at: THREE.Vector3, radius: number, color: string, intensity: number) {
    const k = Math.max(0.4, intensity);
    const hot = this.tint(0xffa13a, color);
    // Fireball.
    for (let i = 0; i < 7; i++) {
      const mat = glowMat(i % 2 ? hot : 0xffc45a, 0.5);
      const mesh = new THREE.Mesh(SPHERE_GEO, mat);
      mesh.position.set(at.x + (Math.random() - 0.5) * radius * 0.4, at.y + Math.random() * radius * 0.35, at.z + (Math.random() - 0.5) * radius * 0.4);
      mesh.scale.setScalar(radius * (0.1 + Math.random() * 0.08));
      this.add({ mesh, mat, vel: new THREE.Vector3((Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2), spin: new THREE.Vector3(), life: 0, maxLife: 0.45 + Math.random() * 0.25, gravity: 0, floorY: null, scaleFrom: 1, scaleTo: 2.2, fade: true, solid: false });
    }
    // Shock rings.
    this.ring(at.clone().setY(at.y - 0.4), radius * 1.1, 0.5, 0xffd9a0, true, 0.3);
    this.ring(at.clone().setY(at.y + 0.1), radius * 0.8, 0.35, hot, true, 0.2);
    // Smoke.
    for (let i = 0; i < Math.round(10 * k); i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x2a2623, transparent: true, opacity: 0.4, depthWrite: false });
      const mesh = new THREE.Mesh(PUFF_GEO, mat);
      mesh.position.set(at.x + (Math.random() - 0.5) * radius * 0.5, at.y + 0.2, at.z + (Math.random() - 0.5) * radius * 0.5);
      mesh.scale.setScalar(radius * (0.12 + Math.random() * 0.1));
      this.add({ mesh, mat, vel: new THREE.Vector3((Math.random() - 0.5) * 2.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 2.5), spin: new THREE.Vector3(), life: 0, maxLife: 1.4 + Math.random() * 1.1, gravity: -0.5, floorY: null, scaleFrom: 1, scaleTo: 3, fade: true, solid: false });
    }
    this.sparks(at.clone().setY(at.y + 0.3), hot, Math.round(26 * k), 2.4);
    this.shake = Math.max(this.shake, Math.min(1, 0.4 + radius * 0.08) * k);
  }

  /** Called every frame for each burning prop: licks of flame and drifting smoke. */
  fire(box: FxBox, dt: number, color: string, intensity: number) {
    const rate = 26 * Math.max(0.2, intensity) * Math.max(0.5, box.size.x * box.size.z);
    let n = rate * dt;
    while (n > 0 && (n >= 1 || Math.random() < n)) {
      n -= 1;
      const hot = Math.random() < 0.55;
      const mat = glowMat(this.tint(hot ? 0xff7a1c : 0xffcf4a, color), 0.8);
      const mesh = new THREE.Mesh(PUFF_GEO, mat);
      mesh.position.set(
        box.center.x + (Math.random() - 0.5) * box.size.x,
        box.center.y - box.size.y / 2 + Math.random() * box.size.y,
        box.center.z + (Math.random() - 0.5) * box.size.z
      );
      mesh.scale.setScalar(0.12 + Math.random() * 0.14);
      this.add({ mesh, mat, vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6), spin: new THREE.Vector3(), life: 0, maxLife: 0.6 + Math.random() * 0.5, gravity: -1.5, floorY: null, scaleFrom: 1, scaleTo: 0.15, fade: true, solid: false });
    }
    if (Math.random() < dt * 5) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x2c2825, transparent: true, opacity: 0.4, depthWrite: false });
      const mesh = new THREE.Mesh(PUFF_GEO, mat);
      mesh.position.set(box.center.x, box.center.y + box.size.y / 2, box.center.z);
      mesh.scale.setScalar(0.25);
      this.add({ mesh, mat, vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.4, (Math.random() - 0.5) * 0.5), spin: new THREE.Vector3(), life: 0, maxLife: 1.6, gravity: -0.3, floorY: null, scaleFrom: 1, scaleTo: 3.2, fade: true, solid: false });
    }
  }

  /** Poison cloud: soft green puffs filling the radius. Call every frame while it lingers. */
  cloud(center: THREE.Vector3, radius: number, dt: number, color: string, intensity: number) {
    let n = 14 * Math.max(0.2, intensity) * dt * Math.max(1, radius * 0.5);
    while (n > 0 && (n >= 1 || Math.random() < n)) {
      n -= 1;
      const mat = new THREE.MeshBasicMaterial({ color: this.tint(0x7ccf2a, color), transparent: true, opacity: 0.32, depthWrite: false });
      const mesh = new THREE.Mesh(PUFF_GEO, mat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.8;
      mesh.position.set(center.x + Math.cos(a) * r, center.y + 0.15 + Math.random() * 0.7, center.z + Math.sin(a) * r);
      mesh.scale.setScalar(0.6 + Math.random() * 0.6);
      this.add({ mesh, mat, vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.5), spin: new THREE.Vector3(), life: 0, maxLife: 1.6 + Math.random(), gravity: 0, floorY: null, scaleFrom: 1, scaleTo: 2.2, fade: true, solid: false });
    }
  }

  /** Lightning from the prop to each point it zaps. */
  arc(from: THREE.Vector3, to: THREE.Vector3, color: string) {
    const pts: THREE.Vector3[] = [];
    const segs = 9;
    const dir = to.clone().sub(from);
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = from.clone().lerp(to, t);
      const wob = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 0.7;
      p.addScaledVector(side, wob).y += i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 0.5;
      pts.push(p);
    }
    const mat = new THREE.LineBasicMaterial({ color: this.tint(0x8fe0ff, color), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
    this.group.add(line);
    this.arcs.push({ line, mat, t: 0, dur: 0.22 });
    this.sparks(to, this.tint(0x8fe0ff, color), 6, 0.8);
  }

  /** A flash ring at the foot of a prop (landing, toxic burst, respawn). */
  pulse(at: THREE.Vector3, radius: number, color: number) {
    this.ring(at.clone().setY(at.y + 0.05), radius, 0.5, color, true, 0.2);
  }

  /** Soft dust puffs (crumbling, pushing). */
  dust(box: FxBox, count: number) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xb8b0a4, transparent: true, opacity: 0.4, depthWrite: false });
      const mesh = new THREE.Mesh(PUFF_GEO, mat);
      mesh.position.set(
        box.center.x + (Math.random() - 0.5) * box.size.x,
        box.center.y - box.size.y / 2 + 0.05,
        box.center.z + (Math.random() - 0.5) * box.size.z
      );
      mesh.scale.setScalar(0.12 + Math.random() * 0.12);
      this.add({ mesh, mat, vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 1.2), spin: new THREE.Vector3(), life: 0, maxLife: 0.8 + Math.random() * 0.5, gravity: -0.2, floorY: null, scaleFrom: 1, scaleTo: 3, fade: true, solid: false });
    }
  }

  update(dt: number, camera?: THREE.Camera) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.remove(i);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.floorY != null && p.mesh.position.y < p.floorY + 0.03) {
        p.mesh.position.y = p.floorY + 0.03;
        p.vel.y = Math.abs(p.vel.y) * 0.3;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
        p.spin.multiplyScalar(0.6);
      }
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      const t = p.life / p.maxLife;
      if (p.fade) {
        const m = p.mat as THREE.MeshBasicMaterial;
        m.opacity = Math.max(0, 1 - t) * (m.userData.base ?? (m.userData.base = m.opacity));
      }
      if (p.solid) {
        // Debris shrinks away over its last third.
        const s = t > 0.66 ? 1 - (t - 0.66) / 0.34 : 1;
        p.mesh.scale.multiplyScalar(s > 0 ? Math.pow(s, dt * 6) : 0);
      } else {
        const k = p.scaleFrom + (p.scaleTo - p.scaleFrom) * easeOut(t);
        const base = (p.mesh.userData.baseScale ??= p.mesh.scale.x);
        p.mesh.scale.setScalar(base * k);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.t += dt;
      const t = Math.min(1, r.t / r.dur);
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * easeOut(t));
      r.mat.opacity = 0.9 * (1 - t);
      if (!r.flat && camera) r.mesh.quaternion.copy(camera.quaternion);
      if (t >= 1) {
        this.group.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]!;
      a.t += dt;
      a.mat.opacity = Math.max(0, 1 - a.t / a.dur);
      if (a.t >= a.dur) {
        this.group.remove(a.line);
        a.line.geometry.dispose();
        a.mat.dispose();
        this.arcs.splice(i, 1);
      }
    }
  }

  dispose() {
    while (this.parts.length) this.remove(0);
    for (const r of this.rings) {
      this.group.remove(r.mesh);
      r.mat.dispose();
    }
    for (const a of this.arcs) {
      this.group.remove(a.line);
      a.line.geometry.dispose();
      a.mat.dispose();
    }
    this.rings = [];
    this.arcs = [];
    this.group.removeFromParent();
  }
}

