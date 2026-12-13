import { describe, expect, it } from 'vitest';
import { HuntMachine, type HuntEvent } from './deathrun-hunt';

const types = (ev: HuntEvent[]) => ev.map((e) => e.type);
const make = (n = 3) => {
  const m = new HuntMachine();
  for (let i = 1; i <= n; i += 1) m.addRunner(`r${i}`);
  return m;
};
/** Advance in 1s steps, collecting every event. */
const run = (m: HuntMachine, ms: number) => {
  const all: HuntEvent[] = [];
  for (let t = 0; t < ms; t += 1000) all.push(...m.tick(1000));
  return all;
};

describe('HuntMachine', () => {
  it('first press by a runner on the platform opens the gather window, then locks the button', () => {
    const m = make();
    expect(m.press('r1').result).toBe('ignored'); // not on the platform yet
    m.arrive('r1');
    const first = m.press('r1');
    expect(first.result).toBe('started');
    expect(types(first.events)).toContain('gather_started');
    expect(m.phase).toBe('gather');
    expect(m.buttonLocked).toBe(true);
    expect(m.courseLeftMs).toBe(60_000);
    expect(m.pressLeftMs).toBe(30_000);
    // Pressing again never opens a second window.
    expect(m.press('r1').result).toBe('ignored');
  });

  it('other runners on the platform press to become ready (cannot start a second hunt)', () => {
    const m = make(2);
    m.arrive('r1');
    m.arrive('r2');
    expect(m.press('r1').result).toBe('started');
    expect(m.press('r2').result).toBe('ready');
    // Everyone present and pressed → hunt starts immediately.
    expect(m.phase).toBe('hunt');
  });

  it('runner who does not press within 30s is lazy; reminders repeat every 5s before that', () => {
    const m = make(2);
    m.arrive('r1');
    m.arrive('r2');
    m.press('r1');
    // r2 (on platform, unpressed) is reminded.
    const ev = run(m, 29_000);
    const reminders = ev.filter((e) => e.type === 'reminder');
    expect(reminders.length).toBeGreaterThanOrEqual(5);
    expect(reminders.every((e) => e.type === 'reminder' && e.ids.includes('r2') && !e.ids.includes('r1'))).toBe(true);
    const after = run(m, 2_000);
    expect(after).toContainEqual({ type: 'lazy', id: 'r2', reason: 'no_press' });
    expect(m.runners.get('r2')!.lazy).toBe(true);
  });

  it('runner still on the course gets 60s, then is lazy; hunt starts when both windows close', () => {
    const m = make(2);
    m.arrive('r1');
    m.press('r1');
    const ev = run(m, 59_000);
    expect(types(ev)).not.toContain('hunt_started');
    const end = run(m, 2_000);
    expect(end).toContainEqual({ type: 'lazy', id: 'r2', reason: 'off_platform' });
    expect(types(end)).toContain('hunt_started');
    expect(m.phase).toBe('hunt');
  });

  it('a late runner who arrives inside the course window still joins the hunt', () => {
    const m = make(2);
    m.arrive('r1');
    m.press('r1');
    run(m, 20_000);
    m.arrive('r2');
    expect(m.press('r2').result).toBe('ready');
    expect(m.phase).toBe('hunt');
    expect(m.participants().map((r) => r.id).sort()).toEqual(['r1', 'r2']);
  });

  it('hunt lasts 60s then moves survivors on to the maze', () => {
    const m = make(2);
    m.arrive('r1');
    m.arrive('r2');
    m.press('r1');
    m.press('r2');
    const ev = run(m, 61_000);
    expect(ev).toContainEqual({ type: 'hunt_ended', survivors: ['r1', 'r2'] });
    expect(m.phase).toBe('maze');
  });

  it('killing the trapper ends the round for the runners and ranks finish times', () => {
    const m = make(3);
    run(m, 5_000);
    m.arrive('r2');
    run(m, 4_000);
    m.arrive('r1');
    run(m, 3_000);
    m.arrive('r3');
    m.press('r2');
    m.press('r1');
    m.press('r3');
    expect(m.phase).toBe('hunt');
    const ev = m.trapperKilled('r1');
    expect(types(ev)).toContain('trapper_killed');
    expect(m.runners.get('r1')!.trapperKills).toBe(1);
    // Nobody is stranded on the course → round ends immediately for the runners.
    expect(m.winner).toBe('runners');
    expect(m.ranking()).toEqual(['r2', 'r1', 'r3']);
  });

  it('after a trapper kill, stragglers get a 60s window then are lazy', () => {
    const m = make(2);
    m.arrive('r1');
    m.arrive('r2');
    m.press('r1');
    m.press('r2');
    // r2 dies? no — put r2 off-platform to model a straggler during the return window.
    m.runners.get('r2')!.onPlatform = false;
    m.trapperKilled('r1');
    expect(m.phase).toBe('return');
    const ev = run(m, 61_000);
    expect(ev).toContainEqual({ type: 'lazy', id: 'r2', reason: 'return_late' });
    expect(m.winner).toBe('runners');
  });

  it('round timer (4:00) with no finish → trapper wins', () => {
    const m = make(2);
    const ev = run(m, 241_000);
    expect(ev).toContainEqual({ type: 'round_ended', winner: 'trapper', reason: 'timeout' });
    expect(m.winner).toBe('trapper');
  });

  it('a runner reaching the maze exit wins for the runners', () => {
    const m = make(1);
    m.arrive('r1');
    m.press('r1');
    run(m, 61_000);
    expect(m.phase).toBe('maze');
    m.runnerFinishedMaze('r1');
    expect(m.winner).toBe('runners');
  });

  it('everyone dead or lazy → trapper wins', () => {
    const m = make(2);
    m.runnerDied('r1');
    expect(m.winner).toBeNull();
    m.runnerDied('r2');
    expect(m.winner).toBe('trapper');
  });

  it('trapper cannot be "killed" before the hunt', () => {
    const m = make(1);
    expect(m.trapperKilled('r1')).toEqual([]);
    expect(m.phase).toBe('run');
  });

  it('records trap hits and lazy count for the stats', () => {
    const m = make(2);
    m.trapHit('r1');
    m.trapHit('r1');
    m.arrive('r1');
    m.press('r1');
    run(m, 61_000);
    expect(m.runners.get('r1')!.trapHits).toBe(2);
    expect(m.lazyCount()).toBe(1);
  });
});
