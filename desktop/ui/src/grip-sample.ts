/**
 * Every weapon in real hands (engine dev server only, not in the build):
 *   /cel-sample.html?shot=grip                     all holds, two views each
 *   &move=flourish|inspect|spin&w=Pistol_1,SMG     one row per weapon, move played left to right
 */
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { ThreeCharacter } from '@/components/game/entities/three-character';
import type { NetPlayerState } from '@/components/game/net/types';
import { WEAPON_PACK, weaponPackModelUrl } from '@shared/weapon-pack';

const params = new URLSearchParams(location.search);

/** Game time runs with the pictures, so a weapon is fully drawn before it is shown. */
const realNow = performance.now.bind(performance);
let skipped = 0;
performance.now = () => realNow() + skipped;

/** ?shot=grip&side : every weapon from the side with a ruler, to read off where its grip is (along, up). */
async function sideSheet() {
  const { loadAnimatedPrefab } = await import('@/components/game/editor/model-scan');
  const sheet = document.createElement('canvas');
  sheet.width = innerWidth;
  sheet.height = innerHeight;
  sheet.style.cssText = 'position:fixed;inset:0';
  document.body.append(sheet);
  const ctx = sheet.getContext('2d')!;
  const cols = 5;
  const W = Math.floor(innerWidth / cols);
  const H = Math.floor(innerHeight / 6);
  const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
  renderer.setSize(W - 8, H - 26, false);
  for (const [i, def] of WEAPON_PACK.entries()) {
    const { root } = await loadAnimatedPrefab(weaponPackModelUrl(def));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdde3f0);
    scene.add(root, new THREE.HemisphereLight(0xffffff, 0x999999, 5));
    root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root);
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    const cam = new THREE.OrthographicCamera(-s.x / 2, s.x / 2, s.y / 2, -s.y / 2, 0.001, 1000);
    cam.position.set(c.x, c.y, b.max.z + 10);
    renderer.render(scene, cam);
    const x = (i % cols) * W;
    const y = Math.floor(i / cols) * H;
    ctx.drawImage(renderer.domElement, x, y + 20, W - 8, H - 26);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${def.id.slice(5)} ${s.x.toFixed(0)}x${s.y.toFixed(0)}x${s.z.toFixed(0)}`, x + 4, y + 14);
    ctx.strokeStyle = '#f00a';
    ctx.beginPath();
    for (let k = 1; k < 10; k++) {
      ctx.moveTo(x + ((W - 8) * k) / 10, y + 20);
      ctx.lineTo(x + ((W - 8) * k) / 10, y + H - 6);
      ctx.moveTo(x, y + 20 + ((H - 26) * k) / 10);
      ctx.lineTo(x + W - 8, y + 20 + ((H - 26) * k) / 10);
    }
    ctx.stroke();
  }
  Object.assign(window, { __ready: true });
}

/** ?shot=grip&fx : each impact, early and late. */
async function fxSheet() {
  const { AnimeFx } = await import('@/components/game/effects/anime-fx');
  const sheet = document.createElement('canvas');
  sheet.width = innerWidth;
  sheet.height = innerHeight;
  sheet.style.cssText = 'position:fixed;inset:0';
  document.body.append(sheet);
  const ctx = sheet.getContext('2d')!;
  const W = Math.floor(innerWidth / 5);
  const H = Math.floor(innerHeight / 3);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5d6b8f);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(3, 6, 5);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x8890a8, 1.4));
  const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 20), new THREE.MeshStandardMaterial({ color: 0x46517a }));
  floor.position.y = -0.1;
  scene.add(floor);
  const who = new ThreeCharacter('fx', true, { equippedSkins: [] });
  scene.add(who.root);
  const state = { x: 0, y: 0, z: 0, health: 100, isAlive: true, isGrounded: true, cameraYaw: 0, ability: {} } as unknown as NetPlayerState;
  const tick = (dt: number) => {
    skipped += dt * 1000;
    who.update(state, dt, 0, undefined, true);
    who.setBodyYaw(0);
  };
  tick(0.03);
  for (let k = 0; k < 100 && !who.root.visible; k++) {
    await new Promise((r) => setTimeout(r, 50));
    tick(0.03);
  }
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 60);
  camera.position.set(1.4, 1.6, 4.4);
  camera.lookAt(0, 1.05, 0);
  const at = new THREE.Vector3(0.1, 1.25, 0.35);
  const shows: [string, (fx: InstanceType<typeof AnimeFx>) => void][] = [
    ['smg bullet', (fx) => fx.hit(at, { damage: 13 })],
    ['sniper', (fx) => fx.hit(at, { damage: 85 })],
    ['melee', (fx) => fx.hit(at, { damage: 40, melee: true })],
    ['kill', (fx) => fx.kill(at, '#ffd23f', 2)],
    ['landing + wall', (fx) => (fx.puff(new THREE.Vector3(), 1.6), fx.wall(new THREE.Vector3(1.2, 1.5, 0), new THREE.Vector3(-1, 0, 0)))],
  ];
  for (const [c, [name, go]] of shows.entries()) {
    const fx = new AnimeFx(scene);
    go(fx);
    let t = 0;
    for (const [r, until] of [0.05, 0.13, 0.3].entries()) {
      while (t < until) {
        fx.update(0.01);
        tick(0.01);
        t += 0.01;
      }
      renderInked(renderer, scene, camera);
      ctx.drawImage(renderer.domElement, c * W, r * H, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(`${name} ${until}s`, c * W + 6, r * H + 18);
    }
    fx.dispose();
    state.health -= 12;
  }
  Object.assign(window, { __ready: true });
}

/** ?shot=grip&life : the body breathing, blinking, glancing, flinching, leaning, landing. */
async function lifeSheet() {
  const W = Math.floor(innerWidth / 5);
  const H = Math.floor(innerHeight / 2);
  const sheet = document.createElement('canvas');
  sheet.width = innerWidth;
  sheet.height = innerHeight;
  sheet.style.cssText = 'position:fixed;inset:0';
  document.body.append(sheet);
  const ctx = sheet.getContext('2d')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5d6b8f);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(3, 6, 5);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x8890a8, 1.4));
  const who = new ThreeCharacter('life', true, { equippedSkins: [] });
  scene.add(who.root);
  const state = { x: 0, y: 0, z: 0, velX: 0, velY: 0, health: 100, isAlive: true, isGrounded: true, cameraYaw: 0, ability: {} } as unknown as NetPlayerState;
  let yaw = 0;
  const tick = (dt: number) => {
    skipped += dt * 1000;
    who.update(state, dt, 0, undefined, true);
    who.setBodyYaw(yaw);
    who.root.position.set(0, 0, 0);
    who.root.scale.setScalar(1);
    who.applySquash();
  };
  for (let k = 0; k < 100 && !who.root.visible; k++) {
    await new Promise((r) => setTimeout(r, 50));
    tick(0.03);
  }
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 60);
  const lids = () => {
    let shut = false;
    let n = 0;
    who.root.traverse((o) => {
      if (o.name !== 'eyelid') return;
      n += 1;
      shut ||= o.visible;
    });
    return { shut, n };
  };
  let cell = 0;
  const shoot = (name: string, close: boolean) => {
    camera.position.set(yaw ? Math.sin(yaw) * 5 : 0.25, close ? 1.5 : 1.3, yaw ? Math.cos(yaw) * 5 : close ? 1.7 : 5);
    camera.lookAt(0, close ? 1.45 : 0.95, 0);
    renderInked(renderer, scene, camera);
    const x = (cell % 5) * W;
    const y = Math.floor(cell / 5) * H;
    ctx.drawImage(renderer.domElement, x, y, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(name, x + 6, y + 18);
    cell += 1;
  };
  const run = (s: number) => {
    for (let t = 0; t < s; t += 1 / 60) tick(1 / 60);
  };
  const until = (test: () => boolean) => {
    for (let i = 0; i < 1200 && !test(); i++) tick(1 / 60);
  };
  run(1);
  until(() => !lids().shut);
  shoot('eyes open', true);
  until(() => lids().shut);
  shoot('blink', true);
  run(3);
  until(() => !lids().shut);
  shoot('idle A', false);
  run(2.2);
  shoot('idle B', false);
  state.health = 70;
  run(0.06);
  shoot('hurt', false);
  run(0.12);
  shoot('hurt +0.12s', false);
  state.health = 8;
  run(3);
  shoot('nearly dead', false);
  state.health = 100;
  state.isGrounded = false;
  run(0.8);
  state.isGrounded = true;
  run(0.07);
  shoot('landing', false);
  Object.assign(state, { velX: 7 });
  for (let i = 0; i < 90; i++) {
    yaw += 3 / 60;
    Object.assign(state, { velX: Math.cos(yaw) * 7, velY: Math.sin(yaw) * 7 });
    tick(1 / 60);
  }
  shoot('running turn', false);
  Object.assign(window, { __ready: true, __info: lids() });
}

export async function gripSample() {
  if (params.has('life')) return lifeSheet();
  if (params.has('fx')) return fxSheet();
  if (params.has('side')) return sideSheet();
  const move = params.get('move');
  const wanted = params.get('w')?.split(',');
  const list = WEAPON_PACK.filter((w) => !wanted || wanted.some((k) => w.id.includes(k)));
  const page = Number(params.get('page') ?? 0);
  const zoom = params.has('zoom');
  const per = move ? 4 : zoom ? 4 : 12;
  const shown = list.slice(page * per, page * per + per);
  const cols = move ? Number(params.get('n') ?? 8) : zoom ? 4 : 6;
  const rows = move ? shown.length : zoom ? 2 : 4;
  const W = Math.floor(innerWidth / cols);
  const H = Math.floor(innerHeight / rows);
  const sheet = document.createElement('canvas');
  sheet.width = innerWidth;
  sheet.height = innerHeight;
  sheet.style.cssText = 'position:fixed;inset:0';
  document.body.append(sheet);
  const ctx = sheet.getContext('2d')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fa0c4);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(3, 6, 5);
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x8890a8, 1.4));
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 50);
  const info: unknown[] = [];
  for (const [i, def] of shown.entries()) {
    const who = new ThreeCharacter(`g${i}`, true, { equippedSkins: [] });
    scene.add(who.root);
    const state = { x: 0, y: 0, z: 0, health: 100, isAlive: true, isGrounded: true, cameraYaw: 0, ability: {} } as unknown as NetPlayerState;
    const tick = (dt = 0.03) => {
      skipped += dt * 1000;
      who.update(state, dt, 0, undefined, true);
      who.setBodyYaw(0);
      who.root.updateMatrixWorld(true);
    };
    tick();
    for (let k = 0; k < 100 && !who.root.visible; k++) {
      await new Promise((r) => setTimeout(r, 50));
      tick();
    }
    await who.equipWeaponMesh(weaponPackModelUrl(def), { kind: def.kind });
    for (let k = 0; k < 40; k++) tick(0.05);
    const anim = (who as unknown as { anim: { weaponClass(): string; weaponBox: THREE.Box3; scrubMove(k: string, t: number): void } }).anim;
    info.push([def.id, def.category, anim.weaponClass(), +(anim.weaponBox.max.z - anim.weaponBox.min.z).toFixed(2)]);
    const shoot = (x: number, y: number, yaw: number, label: string) => {
      const at = new THREE.Vector3(0, move ? 1.25 : 1.12, 0.2);
      camera.position.set(Math.sin(yaw) * 3.6, 1.55, Math.cos(yaw) * 3.6);
      if (move) camera.position.multiplyScalar(1.15);
      if (zoom) {
        // Close on the weapon hand.
        const hand = who.root.getObjectByName('DEF-handR') ?? who.root.getObjectByName('DEF-hand.R');
        if (hand) hand.getWorldPosition(at);
        at.z += 0.12;
        camera.position.copy(at).add(new THREE.Vector3(Math.sin(yaw) * 1.7, 0.25, Math.cos(yaw) * 1.7));
      }
      camera.lookAt(at);
      renderInked(renderer, scene, camera);
      ctx.drawImage(renderer.domElement, x * W, y * H, W, H);
      ctx.fillStyle = '#000';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(label, x * W + 6, y * H + 18);
    };
    const yaw = Number(params.get('yaw') ?? -0.9);
    if (move) {
      for (let c = 0; c < cols; c++) {
        const t = (c + 0.5) / cols;
        for (let k = 0; k < 2; k++) {
          if (move === 'spin') {
            if (c === 0 && k === 0) (who as unknown as ThreeCharacter).triggerFlourish();
            who.setFlourishHeld(true);
            tick(0.07);
            continue;
          }
          anim.scrubMove(move, t);
          tick(0.001);
        }
        shoot(c, i, yaw, `${def.id.replace('pack_', '')} ${t.toFixed(2)}`);
      }
    } else {
      const x = i % cols;
      const y = Math.floor(i / cols) * 2;
      shoot(x, y, yaw, def.label);
      shoot(x, y + 1, 0.75, def.id.replace('pack_', ''));
    }
    scene.remove(who.root);
  }
  Object.assign(window, { __info: info, __ready: true });
}
