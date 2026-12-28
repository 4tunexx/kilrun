import { describe, expect, it, vi } from 'vitest';
import { ComboTracker, HIT_WINDOW_MS, KILL_WINDOW_MS } from './combo-tracker';
import { visibleChat } from '../ui/live-chat-overlay';

const setup = () => {
  let now = 1000;
  return { tracker: new ComboTracker(() => now), wait: (ms: number) => (now += ms) };
};

describe('kill combos', () => {
  it('counts the very first kill towards the combo', () => {
    const { tracker, wait } = setup();
    expect(tracker.kill('A').snap.milestone?.label).toBe('First Blood');
    wait(1000);
    const second = tracker.kill('B');
    expect(second.snap.combo).toBe(2);
    expect(second.sounds).toEqual(['streak_double_kill']);
    expect(second.snap.milestone).toBeNull();
  });

  it('starts over when the next kill comes too late, but keeps the streak', () => {
    const { tracker, wait } = setup();
    tracker.kill('A');
    wait(KILL_WINDOW_MS + 1);
    const { snap, sounds } = tracker.kill('B');
    expect([snap.combo, snap.streak]).toEqual([1, 2]);
    expect(sounds).toEqual([]);
  });

  it('ends combo and streak on death, without a second First Blood', () => {
    const { tracker } = setup();
    tracker.kill('A');
    tracker.died();
    const { snap } = tracker.kill('B');
    expect([snap.combo, snap.streak, snap.milestone]).toEqual([1, 1, null]);
  });

  it('gives First Blood only to the first kill of the match', () => {
    const { tracker } = setup();
    tracker.otherKill();
    expect(tracker.kill('A').snap.milestone).toBeNull();
    tracker.reset();
    expect(tracker.kill('A').snap.milestone?.label).toBe('First Blood');
  });

  it('shows a streak milestone and the combo together, with one sound', () => {
    const { tracker } = setup();
    let last = tracker.kill('0');
    for (let i = 1; i < 5; i += 1) last = tracker.kill(String(i));
    expect(last.snap.milestone?.label).toBe('On Fire');
    expect(last.sounds).toEqual(['streak_mega_kill']);
  });
});

describe('hit combos', () => {
  it('adds up hits and damage, then starts over after a pause', () => {
    const { tracker, wait } = setup();
    tracker.hit(24);
    wait(HIT_WINDOW_MS);
    expect(tracker.hit(24)).toMatchObject({ hits: 2, damage: 48 });
    wait(HIT_WINDOW_MS + 1);
    expect(tracker.hit(10)).toMatchObject({ hits: 1, damage: 10 });
  });

  it('tells its listeners, and stops when they leave', () => {
    const { tracker } = setup();
    const fn = vi.fn();
    const off = tracker.subscribe(fn);
    tracker.hit(1);
    off();
    tracker.hit(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

it('keeps the match bests through a death, and the chat history for reopening', () => {
  let now = 0;
  const c = new ComboTracker(() => now);
  c.hit(10); c.hit(15); c.kill('a'); c.kill('b'); c.died();
  now = 9000;
  c.hit(5);
  expect(c.getBests()).toEqual({ hits: 2, combo: 2, damage: 30 });
  c.reset();
  expect(c.getBests().damage).toBe(0);
  const feed = [{ expiresAt: 1 }, { expiresAt: 50 }];
  expect(visibleChat(feed, 10, false)).toHaveLength(1);
  expect(visibleChat(feed, 10, true)).toHaveLength(2);
});
