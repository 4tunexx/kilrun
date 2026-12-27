/**
 * Every room keeps one seat for staff, so Colyseus still counts a room with no
 * player seat left as open and would send the next player there to be refused.
 * A private room is skipped by matchmaking but still reachable by room id.
 */
type Listable = { setPrivate(isPrivate?: boolean): unknown };

const hidden = new WeakSet<Listable>();

export function listWhileSeatsFree(room: Listable, players: number, seats: number): void {
  const full = players >= seats;
  // Rooms that are private for their own reasons are left that way.
  if (full === hidden.has(room)) return;
  if (full) hidden.add(room);
  else hidden.delete(room);
  void room.setPrivate(full);
}

// Colyseus types Deferred.reject as a bare Function.
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
type Held = { reject: Function };

/**
 * Seats kept open for dropped players to reconnect to. A player who queues
 * again instead gives theirs up, so they are not in the match twice.
 */
export class HeldSeats {
  private readonly held = new Map<string, Held>();

  hold<T extends Held>(userId: string, wait: T): T {
    this.held.set(userId, wait);
    return wait;
  }

  /** Resolves once the old seat's cleanup has run. */
  async release(userId: string | undefined): Promise<void> {
    const wait = userId ? this.held.get(userId) : undefined;
    if (!wait) return;
    this.held.delete(userId!);
    wait.reject(new Error('joined again'));
    await new Promise((resolve) => setImmediate(resolve));
  }
}
