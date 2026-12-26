import { describe, expect, it } from 'vitest';
import { HeldSeats, listWhileSeatsFree } from './seats';

describe('matchmaking listing', () => {
  it('hides a full room and lists it again when a seat frees up', () => {
    const calls: boolean[] = [];
    const room = { setPrivate: (v?: boolean) => calls.push(!!v) };
    listWhileSeatsFree(room, 3, 8);
    listWhileSeatsFree(room, 8, 8);
    listWhileSeatsFree(room, 8, 8);
    listWhileSeatsFree(room, 7, 8);
    expect(calls).toEqual([true, false]);
  });
});

describe('held seats', () => {
  it('gives up a dropped player\'s seat when they join again', async () => {
    const seats = new HeldSeats();
    const reasons: unknown[] = [];
    seats.hold('u1', { reject: (r?: unknown) => reasons.push(r) });
    await seats.release('u2');
    expect(reasons).toHaveLength(0);
    await seats.release('u1');
    await seats.release('u1');
    expect(reasons).toHaveLength(1);
  });
});
