import { describe, expect, it } from 'vitest';
import { listWhileSeatsFree } from './seats';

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
