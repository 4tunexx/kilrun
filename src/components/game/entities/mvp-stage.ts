/**
 * The end of a match: everybody on one stage, striking poses, with the MVP in front.
 * The characters are the ones from the match, moved here with their skins and weapons
 * and handed back afterwards, so nothing has to load.
 */
import * as THREE from 'three';
import type { MvpRow } from '@shared/mvp';
import type { NetPlayerState } from '../net/types';
import { renderInked } from '../renderer/cel-shading';
import { applyBossPose, BOSS_POSES } from './boss-poses';
import type { ThreeCharacter } from './three-character';

export const MAX_ON_STAGE = 9;
const MVP_POSES = [1, 5, 2, 6];
const CREW_POSES = [0, 4, 2, 1, 5, 6];
const POSE_S = 2.6;
const BLEND_S = 0.45;

/** Places on the stage: the MVP in front, the rest fanning out behind, best nearest the middle. */
export function stageSpot(index: number): { x: number; z: number } {
  if (index === 0) return { x: 0, z: 1.5 };
  const row = Math.floor((index - 1) / 4);
  const inRow = (index - 1) % 4;
  const side = inRow % 2 ? 1 : -1;
  return { x: side * (1.05 + Math.floor(inRow / 2) * 1.3 + row * 0.45), z: -0.1 - Math.floor(inRow / 2) * 0.35 - row * 1.3 };
}

/** Where the camera stands: low and wide from the side, then in front, closing in on the MVP. */
export function showShot(t: number, crew: number, aspect: number): { position: THREE.Vector3; target: THREE.Vector3 } {
  const swing = 1 - Math.min(1, t / 1.5);
  const ease = swing * swing * swing;
  // Narrow (phone) screens need more distance to hold the same line of people.
  const wide = (4.7 + Math.min(4, crew) * 0.42) * Math.max(1, 1.35 / Math.max(0.4, aspect));
  const angle = ease * 1.15 + Math.sin(t * 0.35) * 0.09;
  const distance = wide - Math.min(1, t / 9) * 0.7;
  return {
    position: new THREE.Vector3(Math.sin(angle) * distance, 1.25 - ease * 0.7, 1 + Math.cos(angle) * distance),
    target: new THREE.Vector3(0, 1.12 + ease * 0.25, 0.6),
  };
}

const canvasSprite = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): THREE.Sprite => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
};

const dropSprite = (s: THREE.Sprite) => {
  s.removeFromParent();
  s.material.map?.dispose();
  s.material.dispose();
};

interface Performer {
  row: MvpRow;
  view: ThreeCharacter;
  state: NetPlayerState;
  spot: { x: number; z: number };
  label: THREE.Sprite;
  poses: number[];
  offset: number;
}

interface Bubble {
  sprite: THREE.Sprite;
  age: number;
  x: number;
  z: number;
}

export class MvpStage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
  private readonly cast: Performer[] = [];
  private readonly bubbles: Bubble[] = [];
  private readonly confetti: THREE.InstancedMesh;
  private readonly flakes: { p: THREE.Vector3; v: THREE.Vector3; r: number }[] = [];
  private readonly crown: THREE.Group;
  private readonly rays: THREE.Mesh;
  private readonly owned: (THREE.BufferGeometry | THREE.Material)[] = [];
  private t = 0;
  private trick = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    rows: MvpRow[],
    views: Map<string, ThreeCharacter>,
    players: Map<string, NetPlayerState>,
    private readonly home: THREE.Object3D
  ) {
    const won = rows[0]?.won ?? true;
    this.scene.background = new THREE.Color(won ? 0x1c2f6b : 0x3a1e4d);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(3, 6, 6);
    const rim = new THREE.DirectionalLight(won ? 0x6fc3ff : 0xff7fb0, 1.6);
    rim.position.set(-4, 3, -4);
    this.scene.add(sun, rim, new THREE.HemisphereLight(0xffffff, 0x54609a, 1.5));

    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      this.owned.push(geometry, material);
      const mesh = new THREE.Mesh(geometry, material);
      this.scene.add(mesh);
      return mesh;
    };
    add(new THREE.CylinderGeometry(6.5, 6.8, 0.3, 40), new THREE.MeshStandardMaterial({ color: won ? 0x2f4a96 : 0x5a3170, roughness: 0.9 })).position.y = -0.4;
    add(new THREE.CylinderGeometry(0.95, 1.1, 0.25, 8), new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.6 })).position.set(0, -0.125, 1.5);
    // Comic sun rays turning behind them.
    const spokes = new THREE.BufferGeometry();
    const points: number[] = [];
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      const b = a + Math.PI / 14;
      points.push(0, 0, 0, Math.cos(a) * 22, Math.sin(a) * 22, 0, Math.cos(b) * 22, Math.sin(b) * 22, 0);
    }
    spokes.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.rays = add(spokes, new THREE.MeshBasicMaterial({ color: won ? 0x2c4796 : 0x563070, toneMapped: false }));
    this.rays.position.set(0, 1.5, -9);

    this.crown = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc928, roughness: 0.25, metalness: 0.3 });
    const band = new THREE.CylinderGeometry(0.13, 0.12, 0.07, 14, 1, true);
    const spike = new THREE.ConeGeometry(0.036, 0.12, 5);
    gold.side = THREE.DoubleSide;
    this.owned.push(gold, band, spike);
    this.crown.add(new THREE.Mesh(band, gold));
    for (let i = 0; i < 6; i += 1) {
      const s = new THREE.Mesh(spike, gold);
      s.position.set(Math.cos((i / 6) * Math.PI * 2) * 0.125, 0.08, Math.sin((i / 6) * Math.PI * 2) * 0.125);
      this.crown.add(s);
    }
    this.scene.add(this.crown);

    rows.slice(0, MAX_ON_STAGE).forEach((row, index) => {
      const view = views.get(row.id);
      const player = players.get(row.id);
      if (!view || !player) return;
      const label = canvasSprite(512, 128, (c) => {
        c.textAlign = 'center';
        c.lineJoin = 'round';
        c.lineWidth = 14;
        c.strokeStyle = '#0b0a10';
        const write = (text: string, y: number, font: string, fill: string) => {
          c.font = font;
          c.strokeText(text, 256, y);
          c.fillStyle = fill;
          c.fillText(text, 256, y);
        };
        write(row.name.slice(0, 18), 62, '900 50px sans-serif', '#ffffff');
        if (row.award) write(row.award.toUpperCase(), 112, 'italic 900 34px sans-serif', index === 0 ? '#ffd23f' : '#7ef0ff');
      });
      label.scale.set(1.3, 0.325, 1);
      this.scene.add(label);
      view.root.visible = true;
      this.scene.add(view.root);
      const poses = index === 0 ? MVP_POSES : [CREW_POSES[index % CREW_POSES.length]!, CREW_POSES[(index + 3) % CREW_POSES.length]!];
      this.cast.push({ row, view, label, poses, spot: stageSpot(index), offset: index * 0.37, state: standing(player) });
    });
    this.crown.visible = this.cast[0]?.row === rows[0];

    const flake = new THREE.PlaneGeometry(0.07, 0.11);
    const paper = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.owned.push(flake, paper);
    const count = won ? 130 : 0;
    this.confetti = new THREE.InstancedMesh(flake, paper, Math.max(1, count));
    this.confetti.count = count;
    this.confetti.frustumCulled = false;
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      this.confetti.setColorAt(i, color.set(['#ffd23f', '#ff4d6d', '#4dd2ff', '#7dff9a', '#ffffff'][i % 5]!));
      this.flakes.push({
        p: new THREE.Vector3((Math.random() - 0.5) * 9, 3 + Math.random() * 6, (Math.random() - 0.5) * 5),
        v: new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.8 - Math.random() * 0.8, 0),
        r: Math.random() * 6,
      });
    }
    this.scene.add(this.confetti);
  }

  /** An emoji pops up over somebody's head. */
  emote(sessionId: string, emote: string) {
    const who = this.cast.find((c) => c.row.id === sessionId);
    if (!who) return;
    if (this.bubbles.length > 24) dropSprite(this.bubbles.shift()!.sprite);
    const sprite = canvasSprite(128, 128, (c) => {
      c.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(emote, 64, 70);
    });
    this.scene.add(sprite);
    this.bubbles.push({ sprite, age: 0, x: who.spot.x + (Math.random() - 0.5) * 0.5, z: who.spot.z + 0.15 });
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    this.rays.rotation.z = t * 0.12;
    for (const [index, who] of this.cast.entries()) {
      const { view, spot } = who;
      const own = t + who.offset;
      view.update(who.state, dt, 0, undefined, false);
      // Little hops of joy; the winners jump higher.
      const beat = (own * (index === 0 ? 0.75 : 0.6)) % 2;
      const hop = beat < 0.5 ? Math.sin(beat * Math.PI * 2) : 0;
      view.root.position.set(spot.x, Math.max(0, hop) * (who.row.won ? 0.2 : 0.05), spot.z);
      view.root.scale.setScalar(index === 0 ? 1.06 : 1);
      view.setBodyYaw(-spot.x * 0.12);
      // One pose melts into the next.
      const at = own / POSE_S;
      const now = Math.floor(at) % who.poses.length;
      const into = Math.min(1, ((at % 1) * POSE_S) / BLEND_S);
      const spinning = view.isFlourishing();
      if (!spinning) {
        const start = Math.min(1, t / 0.6);
        const before = BOSS_POSES[who.poses[(now + who.poses.length - 1) % who.poses.length]!]!;
        if (into < 1) applyBossPose(view.root, before, start);
        applyBossPose(view.root, BOSS_POSES[who.poses[now]!]!, start * into * into * (3 - 2 * into));
      }
      who.label.position.set(spot.x, view.root.position.y + (index === 0 ? 2.28 : 1.98), spot.z);
    }
    const star = this.cast[0];
    if (star) {
      // The MVP shows off the weapon now and then.
      if (t > 3 + this.trick * 4.5) {
        this.trick += 1;
        star.view.triggerFlourish();
      }
      const p = star.view.root.position;
      this.crown.position.set(p.x, p.y + 1.98 + Math.sin(t * 2.2) * 0.03, p.z);
      this.crown.rotation.y = t * 1.2;
    }
    for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
      const b = this.bubbles[i]!;
      b.age += dt;
      if (b.age > 2) {
        dropSprite(b.sprite);
        this.bubbles.splice(i, 1);
        continue;
      }
      const pop = b.age < 0.2 ? 0.5 + (b.age / 0.2) * 0.75 : Math.max(1, 1.25 - (b.age - 0.2) * 2);
      b.sprite.scale.setScalar(0.42 * pop);
      b.sprite.position.set(b.x + Math.sin(b.age * 5) * 0.07, 2.15 + b.age * 0.55, b.z);
      b.sprite.material.opacity = Math.min(1, (2 - b.age) * 2.5);
    }
    this.flakes.forEach((f, i) => {
      f.p.addScaledVector(f.v, dt);
      f.p.x += Math.sin(t * 2 + f.r) * dt * 0.4;
      if (f.p.y < -0.2) f.p.y = 7;
      flakeAt.position.copy(f.p);
      flakeAt.rotation.set(t * 3 + f.r, f.r, t * 2);
      flakeAt.updateMatrix();
      this.confetti.setMatrixAt(i, flakeAt.matrix);
    });
    this.confetti.instanceMatrix.needsUpdate = true;
  }

  render(aspect: number) {
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    const shot = showShot(this.t, this.cast.length - 1, aspect);
    this.camera.position.copy(shot.position);
    this.camera.lookAt(shot.target);
    renderInked(this.renderer, this.scene, this.camera);
  }

  /** Hands the characters back to the match. */
  dispose() {
    for (const who of this.cast) {
      if (who.view.root.parent === this.scene) this.home.add(who.view.root);
      who.view.root.scale.setScalar(1);
      dropSprite(who.label);
    }
    this.bubbles.forEach((b) => dropSprite(b.sprite));
    this.confetti.dispose();
    this.owned.forEach((o) => o.dispose());
  }
}

const flakeAt = new THREE.Object3D();

/** The player as they were, but alive, healthy and standing still. */
function standing(p: NetPlayerState): NetPlayerState {
  const still = Object.assign({}, p, {
    x: 0, y: 0, z: 0, vz: 0, health: 100, isAlive: true, isGrounded: true, isCrouching: false, isSprinting: false, isSliding: false,
    isFlipping: false, wallRunSide: 0, cameraYaw: 0, facingYaw: 0, reloadEndsAt: 0, ability: {}, customMoves: undefined,
  });
  // A synced player keeps its fields behind getters on the class: copy what the body needs by name.
  for (const key of ['sessionId', 'username', 'weaponId', 'weaponKind', 'weaponModelUrl', 'weaponSkinId', 'bodyColorIndex', 'role', 'ammoInMag', 'attackSeq'] as const) {
    Object.assign(still, { [key]: p[key] });
  }
  return still;
}
