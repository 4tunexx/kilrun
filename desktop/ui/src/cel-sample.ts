/**
 * Before/after page for the comic-book look (engine dev server only, not in the build):
 * /cel-sample.html?shot=player|weapons|props|boss|deathrun|horde|city
 * Add &cel=1 or &cel=0 for one picture on its own.
 */
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { CustomMapOverlay } from '@/components/game/entities/custom-map-overlay';
import { applyAuthoredEnvironment } from '@/components/game/editor/map-scene-visuals';
import { loadAnimatedPrefab } from '@/components/game/editor/model-scan';
import { applySkinAttachments, sanitizePackSkinMaterials } from '@/components/game/editor/skin-attachments';
import { READY_MAPS } from '@/components/game/editor/templates/ready-maps';
import { loadPackPlayerPrefab } from '@/components/game/renderer/pack-player';
import { normalizeCharacter } from '@/components/game/renderer/asset-loader';
import { ThreeCharacter } from '@/components/game/entities/three-character';
import { applyWeaponSkinDesign } from '@/components/game/effects/weapon-skin-material';
import { defaultAttachment, type SkinAttachment, type SkinAttachSlot } from '@/lib/player-skins';
import { WEAPON_SKIN_PRESETS } from '@/lib/weapon-skin-design';
import type { NetPlayerState } from '@/components/game/net/types';

const params = new URLSearchParams(location.search);
const shot = params.get('shot') ?? 'player';
const cel = params.get('cel');

type Vec3 = [number, number, number];
const W = '/game/weapons/Weapons/';

function floor(scene: THREE.Scene, color = 0x3b4668) {
  const slab = new THREE.Mesh(new THREE.BoxGeometry(26, 0.5, 14), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  slab.position.y = -0.25;
  slab.receiveShadow = true;
  scene.add(slab);
  for (let i = 0; i < 7; i++) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3 + ((i * 7) % 4), 1), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x59638c : 0x4a5378, roughness: 0.95 }));
    wall.position.set((i - 3) * 3.6, 1.5, -6);
    wall.receiveShadow = true;
    scene.add(wall);
  }
}

async function put(scene: THREE.Scene, url: string, at: Vec3, size: number, turn = 0, tilt = 0, paint = -1) {
  const { root } = await loadAnimatedPrefab(url);
  if (paint >= 0) await applyWeaponSkinDesign(root, WEAPON_SKIN_PRESETS[paint % WEAPON_SKIN_PRESETS.length]!.design);
  const holder = new THREE.Group();
  holder.add(root);
  const box = new THREE.Box3().setFromObject(root);
  const span = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  root.position.sub(mid);
  const wrap = new THREE.Group();
  wrap.add(holder);
  holder.scale.setScalar(size / Math.max(span.x, span.y, span.z));
  holder.rotation.set(0, turn, tilt);
  wrap.position.set(...at);
  scene.add(wrap);
  wrap.updateMatrixWorld(true);
  // Rest on the floor when asked to stand at height 0.
  if (at[1] === 0) wrap.position.y = -new THREE.Box3().setFromObject(wrap).min.y;
}

const skin = (url: string, i = 0): SkinAttachment => {
  const folder = url.split('/')[3]!;
  const slot = (folder === 'hats' ? 'hat' : folder) as SkinAttachSlot;
  return { ...defaultAttachment(slot, `s${i}`), primitive: undefined, material: undefined, pairMirror: false, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], customModelUrl: url };
};

const ticks: ((dt: number) => void)[] = [];

/** The game's own character, weapon in hand. */
async function actor(scene: THREE.Scene, at: Vec3, turn: number, skins: string[], gun: string, preset: number) {
  const who = new ThreeCharacter('sample', true, { equippedSkins: skins.map(skin) });
  const holder = new THREE.Group();
  holder.position.set(...at);
  holder.rotation.y = turn;
  holder.add(who.root);
  scene.add(holder);
  const state = { x: 0, y: 0, z: 0, health: 100, isAlive: true, isGrounded: true, cameraYaw: 0, ability: {} } as unknown as NetPlayerState;
  ticks.push((dt) => {
    who.update(state, dt, 0, undefined, true);
    who.setBodyYaw(0);
  });
  for (let i = 0; i < 100 && !who.root.visible; i++) await new Promise((r) => setTimeout(r, 100));
  await who.equipWeaponMesh(gun, { kind: 'hitscan', skinDesign: WEAPON_SKIN_PRESETS[preset]?.design ?? null });
}

async function person(scene: THREE.Scene, at: Vec3, clip: RegExp, turn: number, skins: string[], height = 1.75, time = 0.4) {
  const { scene: body, animations } = await loadPackPlayerPrefab();
  normalizeCharacter(body, height);
  const attachments = skins.map(skin);
  if (attachments.length) {
    sanitizePackSkinMaterials(body);
    await applySkinAttachments(body, attachments);
  }
  const mixer = new THREE.AnimationMixer(body);
  const found = animations.find((a) => clip.test(a.name)) ?? animations[0];
  if (found) {
    mixer.clipAction(found).play();
    mixer.setTime(time);
  }
  const root = new THREE.Group();
  root.add(body);
  root.position.set(...at);
  root.rotation.y = turn;
  scene.add(root);
}

async function build(scene: THREE.Scene, camera: THREE.PerspectiveCamera, lights: { ambient: THREE.AmbientLight; sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight }) {
  const look = (from: Vec3, to: Vec3, fov = 45) => {
    camera.position.set(...from);
    camera.lookAt(...to);
    camera.fov = fov;
  };
  const S = '/game/skins/';
  if (shot === 'player') {
    floor(scene);
    look([0, 1.5, 6], [0, 0.95, 0], 36);
    await Promise.all([
      actor(scene, [-1.7, 0, 0], 0.5, [], `${W}Assault Rifle/AssaultRifle_4.fbx`, 0),
      person(scene, [0, 0, 0.3], /^Run$/, 0.5, [`${S}outerwear/Outerwear_Black_004.fbx`, `${S}hats/Hat_013.fbx`]),
      actor(scene, [1.7, 0, 0], -0.4, [`${S}fullbody/FullBody_Astronaut_001.fbx`], `${W}Shotgun/Shotgun_2.fbx`, 2),
    ]);
  } else if (shot === 'weapons') {
    floor(scene, 0x6b4a35);
    look([0, 1.7, 5.2], [0, 1.35, 0], 38);
    const guns: [string, number, number, number][] = [
      ['Assault Rifle/AssaultRifle_4.fbx', -1.7, 2.3, 1.6], ['Sniper Rifle/SniperRifle_4.fbx', 0.35, 2.35, 1.9], ['Shotgun/Shotgun_2.fbx', 2.2, 2.3, 1.5],
      ['Submachine Gun/SubmachineGun_2.fbx', -2, 1.35, 1.1], ['Pistol/Pistol_3.fbx', -0.65, 1.35, 0.75], ['Revolver/Revolver_3.fbx', 0.5, 1.35, 0.85], ['Bullpup/Bullpup_1.fbx', 2, 1.35, 1.3],
      ['Melee/Katana.glb', -1.6, 0.55, 1.5], ['Melee/Axe.glb', 0.2, 0.55, 1.1], ['Melee/Bat.glb', 1.8, 0.55, 1.2],
    ];
    await Promise.all(guns.map(([file, x, y, size], i) => put(scene, W + file, [x, y, 0], size, 0.35, 0, file.startsWith('Melee') ? -1 : i)));
  } else if (shot === 'props') {
    floor(scene, 0x47506e);
    look([0, 3.6, 10.5], [0, 1, 0], 42);
    const T = '/game/props/trial/';
    const P = '/game/prototype/glb/';
    const items: [string, number, number, number, number][] = [
      [`${T}container-big.glb`, -4.6, -2.6, 5, 0.3], [`${T}water-tower.glb`, 5.6, -3, 5.4, 0], [`${T}gate.glb`, 0.8, -3, 3.8, 0], [`${T}rack.glb`, 3.1, -1.8, 2.4, -0.3],
      [`${T}crate.glb`, -2.2, 0.8, 1.1, 0.4], [`${T}drum.glb`, -0.8, 1, 1.1, 0], [`${T}barrier-concrete.glb`, 1, 1.7, 1.9, 0.2], [`${T}barrier-traffic.glb`, 3, 1, 1.7, -0.3],
      [`${T}tyre.glb`, -3.7, 1.9, 0.9, 0.4], [`${T}sandbags.glb`, -1.6, 2.4, 1.7, 0.1], [`${T}weapon-crate-long.glb`, 1.1, 3, 1.6, -0.2], [`${T}beacon.glb`, 4.5, 1, 1.6, 0],
      [`${T}shard-a.glb`, -5.4, 1.2, 1.9, 0], [`${T}spikes.glb`, 2.9, 2.7, 1.4, 0], [`${P}coin.glb`, 0, 0.1, 0.8, 0.5], [`${P}flag.glb`, 4, 2.3, 1.7, 0],
    ];
    await Promise.all(items.map(([url, x, z, size, turn]) => put(scene, url, [x, 0, z], size, turn)));
  } else if (shot === 'boss') {
    floor(scene, 0x5b2f3a);
    look([1.6, 1.3, 6.2], [0, 1.75, 0], 44);
    lights.sun.color.set(0xffd2b0);
    await Promise.all([
      person(scene, [0, 0, 0], /Fighting_stance/, 0.25, [`${S}fullbody/FullBody_Demon_001.fbx`], 3.4),
      person(scene, [-2.5, 0, 1.2], /^Run$/, 0.7, [`${S}fullbody/FullBody_Alien_001.fbx`], 1.6),
      person(scene, [2.4, 0, 0.6], /^Idle$/, -0.4, [`${S}fullbody/FullBody_Ghost_001.fbx`], 1.6),
    ]);
  } else {
    const wanted = { deathrun: 'tpl-hunt', horde: 'tpl-horde-lab', city: 'tpl-horde-mall' }[shot] ?? shot;
    const doc = (READY_MAPS.find((m) => m.command === wanted) ?? READY_MAPS[0]!).create();
    if (doc.environment) applyAuthoredEnvironment(scene, doc.environment, { lights, maxFogDensity: 0.014 });
    const overlay = new CustomMapOverlay(scene);
    await overlay.load(doc);
    const spawn = doc.entities.find((e) => /^(spawn_runner|start|spawn_team_a)$/.test(e.kind) && e.visible !== false) ?? doc.entities[0]!;
    const from = (params.get('from') ?? '').split(',').map(Number);
    const to = (params.get('to') ?? '').split(',').map(Number);
    const [x, y, z] = spawn.position;
    look(from.length === 3 ? (from as Vec3) : [x + 7, y + 5, z + 9], to.length === 3 ? (to as Vec3) : [x, y + 1, z], 65);
    const kinds = new Map<string, number[][]>();
    for (const e of doc.entities) if (/spawn|start|finish/.test(e.kind)) kinds.set(e.kind, [...(kinds.get(e.kind) ?? []), e.position.map(Math.round)]);
    (window as unknown as { __spots: unknown }).__spots = [...kinds].map(([k, v]) => [k, v.slice(0, 3)]);
    await person(scene, [x, y, z], /^Run$/, 2.4, [`${S}outerwear/Outerwear_Black_004.fbx`]);
  }
}

async function picture(on: boolean) {
  const host = document.createElement('div');
  host.id = 'host';
  const tag = document.createElement('div');
  tag.id = 'tag';
  tag.textContent = on ? 'CEL SHADED' : 'GAME NOW';
  document.body.append(host, tag);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x232a45);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.15, 220);
  const hemi = new THREE.HemisphereLight(0x9fb7e0, 0x2a2438, 0.9);
  const ambient = new THREE.AmbientLight(0x5a6c98, 0.5);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.set(6, 10, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 60 });
  sun.shadow.bias = -0.0005;
  scene.add(hemi, ambient, sun);
  await build(scene, camera, { ambient, sun, hemi });
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
  });
  const size = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.domElement.style.cssText = 'width:100%;height:100%';
  };
  addEventListener('resize', size);
  size();
  let last = performance.now();
  const draw = (now = last) => {
    for (const tick of ticks) tick(Math.min(0.05, (now - last) / 1000));
    last = now;
    if (on) renderInked(renderer, scene, camera);
    else renderer.render(scene, camera);
    requestAnimationFrame(draw);
  };
  draw();
  const gl = renderer.getContext();
  const px = new Uint8Array(4);
  (window as unknown as { __bench: unknown }).__bench = (ink: boolean, n = 60) => {
    const go = () => {
      if (ink) renderInked(renderer, scene, camera);
      else renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    for (let i = 0; i < 10; i++) go();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) go();
    return +((performance.now() - t0) / n).toFixed(2);
  };
  (window as unknown as { __ready: boolean }).__ready = true;
}

if (shot === 'grip') void import('./grip-sample').then((m) => m.gripSample());
else if (shot === 'intro' || shot === 'film') void import('./story-sample').then((m) => m.run(params));
else if (cel != null) void picture(cel === '1');
else {
  const stage = document.createElement('div');
  stage.id = 'stage';
  // Wide scenes sit above each other, people side by side.
  if (shot !== 'player' && shot !== 'boss') stage.style.flexDirection = 'column';
  for (const on of ['0', '1']) {
    const frame = document.createElement('iframe');
    params.set('cel', on);
    frame.src = `?${params}`;
    stage.append(frame);
  }
  document.body.append(stage);
}
