/** Dev page parts: ?shot=intro&boss=3 plays a boss introduction, ?shot=film&film=1&t=20 plays a story film. */
import { createElement, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import '@/app/globals.css';
import { BOSSES } from '@shared/horde-bosses';
import { bossLookJson, DEFAULT_HORDE_RULES } from '@shared/horde-config';
import { BossIntroDirector, type BossIntroInfo } from '@/components/game/entities/boss-intro';
import { HordeMonsterLayer } from '@/components/game/entities/horde-monsters';
import type { NetObstacleState } from '@/components/game/net/types';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { StoryBookPages } from '@/components/story/story-book';
import { StoryPlayer } from '@/components/story/story-player';
import { ALL_FILMS } from '@/lib/story-films';
import { BossIntroCard } from '@/components/game/ui/boss-intro-card';

function Intro({ n }: { n: number }) {
  const [intro, setIntro] = useState<BossIntroInfo | null>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setSize(innerWidth, innerHeight);
    host.append(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x232a45);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.position.set(6, 10, 8);
    scene.add(new THREE.HemisphereLight(0x9fb7e0, 0x2a2438, 1.2), sun);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(40, 0.5, 40), new THREE.MeshStandardMaterial({ color: 0x3b4668 }));
    slab.position.y = -0.25;
    scene.add(slab);
    const def = BOSSES[n]!;
    const boss = { id: 'mon_1', monsterKind: 'boss', power: 'intro', x: 0, y: 0, z: 0, facing: 0, height: 3.4 * def.size, hp: 100, maxHp: 100, displayName: def.name, bossLook: bossLookJson(def, DEFAULT_HORDE_RULES) } as unknown as NetObstacleState;
    const layer = new HordeMonsterLayer(scene);
    const director = new BossIntroDirector(scene, setIntro);
    const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 300);
    let start = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      camera.position.set(4, 2.4, 12);
      camera.lookAt(0, 1.4, 0);
      const w = window as unknown as { __go?: boolean };
      if (w.__go) start ||= now;
      const age = start ? (now - start) / 1000 : 0;
      (window as unknown as { __age: number }).__age = age;
      boss.power = !start || age > 6.5 ? '' : 'intro';
      layer.sync([boss]);
      layer.update((now - last) / 1000, null);
      last = now;
      director.update([boss], camera);
      renderInked(renderer, scene, camera);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [host, n]);
  return createElement('div', { style: { position: 'fixed', inset: 0 } }, createElement('div', { ref: setHost }), createElement(BossIntroCard, { intro, wave: 5 }));
}

/** One picture per shot, side by side. */
async function sheet(n: number, share: number) {
  const film = ALL_FILMS[n]!;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:450px;opacity:0';
  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:#000';
  document.body.append(grid, host);
  const { StoryFilm } = await import('@/components/game/story/story-film');
  const made = new StoryFilm(host, film);
  await made.load(() => undefined);
  let start = 0;
  for (const shot of film.shots) {
    made.draw(start + shot.seconds * share);
    const img = document.createElement('img');
    img.src = host.querySelector('canvas')!.toDataURL('image/jpeg');
    img.style.width = '100%';
    grid.append(img);
    start += shot.seconds;
  }
  (window as unknown as { __ready: boolean }).__ready = true;
}

export async function run(params: URLSearchParams) {
  if (params.has('sheet')) return void sheet(Number(params.get('film') ?? 0), Number(params.get('sheet')));
  const root = document.createElement('div');
  document.body.append(root);
  if (params.get('shot') === 'intro') createRoot(root).render(createElement(Intro, { n: Number(params.get('boss') ?? 0) }));
  else if (params.get('film') === 'book') createRoot(root).render(createElement('div', { style: { padding: 24 } }, createElement(StoryBookPages, { level: Number(params.get('level') ?? 11) })));
  else createRoot(root).render(createElement(StoryPlayer, { film: ALL_FILMS[Number(params.get('film') ?? 0)]!, startAt: Number(params.get('t') ?? 0), onClose: () => undefined }));
}
