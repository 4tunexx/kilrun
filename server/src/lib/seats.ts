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
