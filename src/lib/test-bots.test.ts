import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { botWeapon, botWeaponChoices, TestBots, type BotWorld } from '../components/game/editor/test-bots';

function world(over: Partial<BotWorld> = {}): BotWorld & { hurt: number[] } {
  const hurt: number[] = [];
  return {
    collidables: [],
    target: new THREE.Vector3(0, 0, 0),
    targetAlive: true,
    camera: new THREE.PerspectiveCamera(),
    now: 1000,
    damagePlayer: (n) => hurt.push(n),
    hurt,
    ...over,
  };
}

describe('practice bots', () => {
  it('offers bare hands and every pack weapon', () => {
    const groups = botWeaponChoices();
    expect(groups[0]!.items[0]!.id).toBe('hands');
    expect(groups.some((g) => g.group === 'sniper')).toBe(true);
    expect(botWeapon('hands').kind).toBe('melee');
    expect(botWeapon('nonsense').id).toBe('hands');
  });

  it('can be shot, goes down and can be revived', () => {
    const bots = new TestBots();
    const id = bots.spawn(new THREE.Vector3(0, 0, 5), 0, 'hands', false);
    const ray = new THREE.Ray(new THREE.Vector3(0, 1.1, 0), new THREE.Vector3(0, 0, 1));
    const hit = bots.hitscan(ray, 20);
    expect(hit?.id).toBe(id);
    expect(hit?.head).toBe(false);
    const headRay = new THREE.Ray(new THREE.Vector3(0, 1.62, 0), new THREE.Vector3(0, 0, 1));
    expect(bots.hitscan(headRay, 20)?.head).toBe(true);
    expect(bots.hitscan(ray, 2)).toBeNull();
    expect(bots.damage(id, 60, 0)).toBe(false);
    expect(bots.damage(id, 60, 0)).toBe(true);
    expect(bots.snapshot()[0]!.dead).toBe(true);
    expect(bots.hitscan(ray, 20)).toBeNull();
    bots.revive(id);
    expect(bots.snapshot()[0]!.hp).toBe(100);
  });

  it('a bare-handed bot walks up and punches the player', () => {
    const bots = new TestBots();
    bots.spawn(new THREE.Vector3(0, 0, 6), Math.PI, 'hands', true);
    const w = world();
    for (let i = 0; i < 400; i++) {
      w.now += 16;
      bots.update(0.016, w);
    }
    expect(w.hurt.length).toBeGreaterThan(0);
    expect(w.hurt[0]).toBe(botWeapon('hands').damage);
  });

  it('a gun bot shoots from range and a passive one does nothing', () => {
    const shooter = new TestBots();
    shooter.spawn(new THREE.Vector3(0, 0, 8), Math.PI, 'pack_pistol_1', true);
    const w = world();
    for (let i = 0; i < 1500; i++) {
      w.now += 16;
      shooter.update(0.016, w);
    }
    expect(w.hurt.length).toBeGreaterThan(0);

    const idle = new TestBots();
    idle.spawn(new THREE.Vector3(0, 0, 1), Math.PI, 'hands', false);
    const w2 = world();
    for (let i = 0; i < 400; i++) {
      w2.now += 16;
      idle.update(0.016, w2);
    }
    expect(w2.hurt).toHaveLength(0);
  });

  it('melee targets only what is in front', () => {
    const bots = new TestBots();
    const front = bots.spawn(new THREE.Vector3(0, 0, 1.5), 0, 'hands', false);
    bots.spawn(new THREE.Vector3(0, 0, -1.5), 0, 'hands', false);
    const ids = bots.meleeTargets(new THREE.Vector3(0, 1.1, 0), new THREE.Vector3(0, 0, 1), 1.8);
    expect(ids).toEqual([front]);
  });
});
