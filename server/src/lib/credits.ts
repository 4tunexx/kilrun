/**
 * Applies a map's starting credits to players already in the room. Only the
 * change is added: the shop settings can arrive again mid-countdown, and
 * setting the balance outright would refund everything just bought.
 */
export function shiftStartingCredits(players: Iterable<{ credits: number }>, previous: number, next: number): void {
  if (previous === next) return;
  for (const p of players) p.credits = Math.max(0, p.credits + next - previous);
}
