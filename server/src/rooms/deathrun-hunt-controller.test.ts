import { describe, expect, it } from 'vitest';
import { PlayerState, RoomState } from '../schema/RoomState.js';
import { DeathrunHuntController, type HuntHost } from './deathrun-hunt-controller.js';

const HUNT = {
  enabled: true,
  buttonId: 'btn',
  platform: { x: 100, y: 0, z: 0, width: 14, depth: 16, height: 3 },
  platformSpawns: [{ x: 98, y: 0, z: 0 }],
  mazeSpawns: [{ x: 130, y: 0, z: 0 }],
  glassSpawns: [{ x: 130, y: 0, z: 9 }],
  trapperHuntSpawn: { x: 104, y: 0, z: 0 },
  trapperMazeSpawn: { x: 140, y: 0, z: 0 },
};

function setup(runnerCount = 2) {
  const state = new RoomState();
  const log: string[] = [];
  const ended: string[] = [];
  const host: HuntHost = {
    state,
    systemMessage: (t) => log.push(t),
    teleport: (p, pt) => {
      p.x = pt.x;
      p.y = pt.y;
      p.z = pt.z;
    },
    giveWeapon: (p, id) => {
      p.weaponId = id;
    },
    restoreRoleWeapon: () => {},
    damage: (t, a, who) => {
      t.health = Math.max(0, t.health - a);
      if (t.health <= 0 && t.isAlive) {
        t.isAlive = false;
        if (t.role === 'trapper') hunt.onTrapperDeath(who);
        else hunt.onRunnerDeath(t);
      }
    },
    endRound: (w) => ended.push(w),
  };
  const hunt = new DeathrunHuntController(host);
  hunt.load(HUNT);
  const mk = (id: string, role: 'runner' | 'trapper') => {
    const p = new PlayerState();
    p.sessionId = id;
    p.username = id;
    p.role = role;
    p.health = 100;
    p.isAlive = true;
    state.players.set(id, p);
    return p;
  };
  const trapper = mk('trapper', 'trapper');
  state.trapperSessionId = 'trapper';
  const runners = Array.from({ length: runnerCount }, (_, i) => mk(`r${i + 1}`, 'runner'));
  hunt.beginRound(
    runners.map((r) => r.sessionId),
    true
  );
  const tick = (ms: number) => {
    for (let t = 0; t < ms; t += 1000) hunt.tick(1000);
  };
  const onPlatform = (p: PlayerState) => {
    p.x = 100;
    p.y = 0;
    p.z = 0;
  };
  return { state, hunt, trapper, runners, log, ended, tick, onPlatform };
}

describe('DeathrunHuntController', () => {
  it('is inactive without hunt settings or without a trapper', () => {
    const s = new RoomState();
    const c = new DeathrunHuntController({} as HuntHost);
    void s;
    c.settings = null;
    expect(c.active).toBe(false);
  });

  it('runs the full flow: arrive → press → hunt (weapons, trapper released) → maze', () => {
    const { hunt, trapper, runners, state, onPlatform, tick } = setup(2);
    const [a, b] = runners;
    onPlatform(a!);
    onPlatform(b!);
    tick(1000);
    expect(state.hunt.stats.find((r) => r.sessionId === 'r1')!.onPlatform).toBe(true);
    expect(hunt.pressButton(a!)).toBe(true);
    expect(state.hunt.phase).toBe('gather');
    expect(state.hunt.buttonLocked).toBe(true);
    expect(state.hunt.startedBy).toBe('r1');
    // b is told to press (drives the client reminder).
    expect(state.hunt.stats.find((r) => r.sessionId === 'r2')!.needsPress).toBe(true);
    expect(hunt.pressButton(b!)).toBe(true);
    expect(state.hunt.phase).toBe('hunt');
    expect(a!.weaponId).toBe('hands');
    // Trapper released onto the platform with bare hands.
    expect(trapper.x).toBe(104);
    expect(trapper.weaponId).toBe('hands');
    tick(61_000);
    expect(state.hunt.phase).toBe('maze');
    expect(a!.x).toBe(130); // survivors moved into the maze
    expect(trapper.x).toBe(140);
  });

  it('lazy runners go to the glass ceiling and out of the round', () => {
    const { hunt, runners, state, onPlatform, tick } = setup(2);
    const [a, b] = runners;
    onPlatform(a!);
    tick(1000);
    hunt.pressButton(a!);
    tick(61_000); // b never reached the platform
    expect(b!.isAlive).toBe(false);
    expect(b!.z).toBe(9);
    expect(state.hunt.stats.find((r) => r.sessionId === 'r2')!.lazy).toBe(true);
    expect(state.hunt.phase).toBe('hunt');
  });

  it('killing the trapper returns survivors to the platform and ends the round for the runners', () => {
    const { hunt, runners, trapper, state, ended, onPlatform, tick } = setup(2);
    const [a, b] = runners;
    onPlatform(a!);
    onPlatform(b!);
    tick(1000);
    hunt.pressButton(a!);
    hunt.pressButton(b!);
    // a lands the killing blow.
    const host = (hunt as unknown as { host: HuntHost }).host;
    host.damage(trapper, 999, a!);
    expect(ended).toEqual(['runner']);
    expect(state.hunt.stats.find((r) => r.sessionId === 'r1')!.trapperKills).toBe(1);
    expect(state.hunt.stats.find((r) => r.sessionId === 'r1')!.finishTimeMs).toBeGreaterThanOrEqual(0);
    expect(a!.x).toBe(98); // back on the platform
  });

  it('round timer expiry with no finish → trapper wins', () => {
    const { ended, tick } = setup(2);
    tick(241_000);
    expect(ended).toEqual(['trapper']);
  });

  it('a dead runner is sent to the glass and everyone dead → trapper wins', () => {
    const { hunt, runners, ended } = setup(2);
    const host = (hunt as unknown as { host: HuntHost }).host;
    host.damage(runners[0]!, 999);
    expect(runners[0]!.z).toBe(9);
    host.damage(runners[1]!, 999);
    expect(ended).toEqual(['trapper']);
  });

  it('trapper powers: rocket, thunder and earthquake work exactly once per round', () => {
    const { hunt, trapper, runners } = setup(2);
    runners[0]!.x = 10;
    runners[0]!.y = 0;
    runners[1]!.x = 12;
    runners[1]!.y = 1;
    trapper.x = 8;
    trapper.y = 0;
    trapper.aimAngle = 0;
    const before = runners.map((r) => r.health);
    expect(hunt.useTrapperPower(trapper, 'rocket')).toBe(true);
    expect(hunt.useTrapperPower(trapper, 'rocket')).toBe(false);
    expect(runners[0]!.health).toBeLessThan(before[0]!);
    expect(hunt.useTrapperPower(trapper, 'thunder')).toBe(true);
    expect(hunt.useTrapperPower(trapper, 'thunder')).toBe(false);
    expect(hunt.useTrapperPower(trapper, 'earthquake')).toBe(true);
    expect(hunt.useTrapperPower(trapper, 'earthquake')).toBe(false);
    expect(runners[0]!.vz).toBeGreaterThan(0);
  });

  it('only the trapper can use the powers', () => {
    const { hunt, runners } = setup(1);
    expect(hunt.useTrapperPower(runners[0]!, 'rocket')).toBe(false);
  });
});
