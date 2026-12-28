/** What the end-of-match show needs from a room: damage and survival tallies, and emotes. */
import type { Client, Room } from 'colyseus';
import type { PlayerState, RoomState } from '../schema/RoomState.js';
import { isEmote } from '../../../shared/mvp.js';

const EMOTE_GAP_MS = 350;

export function handleEmotes(room: Room<RoomState>, muted: (sessionId: string) => boolean): void {
  const last = new Map<string, number>();
  room.onMessage('emote', (client: Client, payload: { emote?: unknown } | undefined) => {
    if (!room.state.players.has(client.sessionId) || muted(client.sessionId)) return;
    if (!isEmote(payload?.emote)) return;
    const now = Date.now();
    if (now - (last.get(client.sessionId) ?? 0) < EMOTE_GAP_MS) return;
    last.set(client.sessionId, now);
    room.broadcast('emote', { sessionId: client.sessionId, emote: payload.emote });
  });
}

export function tallyDamage(player: PlayerState | undefined, amount: number): void {
  if (player) player.customMoves.damageDealt = Math.round(player.customMoves.damageDealt + Math.max(0, amount));
}

export function tallySurvival(players: Iterable<PlayerState>, dtMs: number): void {
  for (const p of players) if (p.isAlive) p.survived += dtMs;
}

/** Send the survival times out with the results, not thirty times a second. */
export function publishSurvival(players: Iterable<PlayerState>): void {
  for (const p of players) p.customMoves.survivedMs = Math.round(p.survived);
}

export function resetShowTally(player: PlayerState): void {
  player.survived = 0;
  player.customMoves.survivedMs = 0;
  player.customMoves.damageDealt = 0;
}
