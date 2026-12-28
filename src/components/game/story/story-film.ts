/** Plays a story film: every picture depends only on the time asked for, so it can pause and jump. */
import * as THREE from 'three';
import { defaultAttachment, type SkinAttachment, type SkinAttachSlot } from '@/lib/player-skins';
import { paintedBodyMap } from '@/lib/body-paint';
import { shotAt, SLAM_AT, type StoryActor, type StoryFilmDef, type StoryRole, type Vec3 } from '@/lib/story-films';
import { applySkinAttachments, sanitizePackSkinMaterials } from '../editor/skin-attachments';
import { normalizeCharacter } from '../renderer/asset-loader';
import { renderInked } from '../renderer/cel-shading';
import { disposeRendererHard } from '../renderer/dispose-renderer';
import { loadPackPlayerPrefab } from '../renderer/pack-player';
import { buildSet, type BuiltSet } from './story-sets';

const HAT = '/game/skins/hats/Hat_';
const COAT = '/game/skins/outerwear/Outerwear_';
const HAIR = '/game/skins/hair/Hair_';

const ROLES: Record<StoryRole, { body?: number; skins: string[]; glow?: number }> = {
  runner: { skins: [] },
  clerk: { body: 0xa8a294, skins: [`${COAT}Black_007.fbx`, `${HAT}050.fbx`] },
  mother: { body: 0xd9a066, skins: [`${COAT}Red_004.fbx`, `${HAIR}020.fbx`] },
  viewer: { body: 0xb8a7c9, skins: [`${COAT}Black_004.fbx`, `${HAT}063.fbx`] },
  baron: { body: 0xc9a98f, skins: [`${COAT}Black_007.fbx`, `${HAT}068.fbx`] },
  lady: { body: 0xe0b9a4, skins: [`${COAT}Pink_004.fbx`, `${HAIR}003.fbx`] },
  trapper: { body: 0xb91c1c, skins: [`${COAT}Black_002.fbx`, `${HAT}093.fbx`] },
  husk: { body: 0x7a9a45, skins: [], glow: 0x1f3d0c },
  giant: { body: 0x6d28d9, skins: [], glow: 0x3b0f7a },
  guard: { body: 0x94a3b8, skins: [`${COAT}White_007.fbx`, `${HAT}084.fbx`] },
};

const skin = (url: string, i: number): SkinAttachment => {
  const folder = url.split('/')[3]!;
  const slot = (folder === 'hats' ? 'hat' : folder) as SkinAttachSlot;
  return { ...defaultAttachment(slot, `story${i}`), primitive: undefined, material: undefined, pairMirror: false, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], customModelUrl: url };
};

interface Player {
  root: THREE.Group;
  pose: (local: number, share: number) => void;
}

/** The body's picture arrives after its shape; repainting needs both. */
async function pictureReady(body: THREE.Object3D) {
  const waiting = () => {
    let missing = false;
    body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of [mesh.material].flat()) {
        const map = (m as THREE.MeshStandardMaterial).map;
        if (map && !(map.image as { width?: number } | null)?.width) missing = true;
      }
    });
    return missing;
  };
  for (let i = 0; i < 40 && waiting(); i++) await new Promise((r) => setTimeout(r, 50));
}

async function castActor(actor: StoryActor): Promise<Player> {
  const role = ROLES[actor.role];
  const { scene: body, animations } = await loadPackPlayerPrefab();
  normalizeCharacter(body, actor.height ?? 1.75);
  if (role.body != null) {
    await pictureReady(body);
    body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const recolour = (m: THREE.Material) => {
        const own = m.clone() as THREE.MeshStandardMaterial;
        // The hollow ones have no eyes left; everyone else keeps theirs.
        const painted = role.glow == null && own.map ? paintedBodyMap(own.map, mesh.geometry, role.body!) : null;
        own.map = painted;
        own.color?.setHex(painted ? 0xffffff : role.body!);
        if (role.glow != null) own.emissive?.setHex(role.glow);
        return own;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolour) : recolour(mesh.material);
    });
  }
  if (role.skins.length) {
    sanitizePackSkinMaterials(body);
    await applySkinAttachments(body, role.skins.map(skin));
  }
  body.traverse((o) => {
    o.castShadow = true;
    o.frustumCulled = false;
  });
  const mixer = new THREE.AnimationMixer(body);
  const clip = animations.find((a) => a.name === actor.clip);
  if (!clip) throw new Error(`story film: no animation called "${actor.clip}"`);
  mixer.clipAction(clip).play();
  const root = new THREE.Group();
  root.add(body);
  const [x, y, z] = actor.at;
  const end = actor.to ?? actor.at;
  root.rotation.y = actor.turn ?? (actor.to ? Math.atan2(end[0] - x, end[2] - z) : 0);
  // One-off moves (falling, getting up) stop at their last moment instead of starting again.
  const once = /death|rise|damage/i.test(actor.clip);
  return {
    root,
    pose: (local, share) => {
      const at = (actor.from ?? 0) + local * (actor.speed ?? 1);
      mixer.setTime(once ? Math.min(at, clip.duration - 0.05) : at);
      root.position.set(x + (end[0] - x) * share, y + (end[1] - y) * share, z + (end[2] - z) * share);
    },
  };
}

const ease = (t: number) => t * t * (3 - 2 * t);
const a = new THREE.Vector3();
const between = (from: Vec3, to: Vec3, share: number) => a.set(from[0], from[1], from[2]).lerp(new THREE.Vector3(...to), share);

export class StoryFilm {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.08, 260);
  private readonly sets = new Map<string, BuiltSet>();
  private readonly casts: Player[][] = [];
  private readonly resize: ResizeObserver;
  private gone = false;

  constructor(
    private readonly host: HTMLElement,
    readonly film: StoryFilmDef
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    host.append(this.renderer.domElement);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.renderer.setSize(w, h, false);
  }

  /** Builds the places and dresses the cast; `onStep` gets 0..1. */
  async load(onStep: (share: number) => void): Promise<void> {
    const names = [...new Set(this.film.shots.map((s) => s.set))];
    const steps = names.length + this.film.shots.length;
    let done = 0;
    const step = () => onStep(++done / steps);
    await Promise.all(
      names.map(async (name) => {
        this.sets.set(name, await buildSet(name));
        step();
      })
    );
    for (const [i, shot] of this.film.shots.entries()) {
      if (this.gone) return;
      const cast = await Promise.all((shot.cast ?? []).map(castActor));
      for (const player of cast) {
        player.root.visible = false;
        this.sets.get(shot.set)!.scene.add(player.root);
      }
      this.casts[i] = cast;
      step();
    }
    // Every shot once, so nothing stutters while it plays.
    let start = 0;
    for (const shot of this.film.shots) {
      if (this.gone) return;
      this.draw(start + 0.1);
      start += shot.seconds;
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  draw(time: number) {
    if (this.gone) return;
    const { index, local, shot } = shotAt(this.film, time);
    const place = this.sets.get(shot.set);
    if (!place) return;
    const share = local / shot.seconds;
    this.casts.forEach((cast, i) => cast?.forEach((p) => (p.root.visible = i === index)));
    this.casts[index]?.forEach((p) => p.pose(local, share));
    place.tick?.(time);
    const glide = ease(share) * 0.85 + share * 0.15;
    this.camera.fov = shot.fov ?? 48;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(between(shot.eye[0], shot.eye[1], glide));
    // A hand-held breath, and a jolt when words are slammed on the picture.
    const jolt = shot.slam && local > SLAM_AT ? Math.exp((SLAM_AT - local) * 8) * 0.05 * Math.sin(local * 80) : 0;
    this.camera.position.y += Math.sin(time * 1.3) * 0.012 + jolt;
    this.camera.lookAt(between(shot.look[0], shot.look[1], glide));
    renderInked(this.renderer, place.scene, this.camera);
  }

  dispose() {
    this.gone = true;
    this.resize.disconnect();
    for (const place of this.sets.values()) place.dispose?.();
    this.sets.clear();
    disposeRendererHard(this.renderer);
    this.renderer.domElement.remove();
  }
}
