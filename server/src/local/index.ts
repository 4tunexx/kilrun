/**
 * Test Play: the real match rooms, running in the browser. The state goes
 * through the same schema encoder the server uses, so the game reads it
 * exactly as it reads a live match. Practice rooms never report stats.
 */
import { Encoder, Reflection, type Schema } from '@colyseus/schema';
import { DeathrunPracticeRoom } from '../rooms/DeathrunPracticeRoom.js';
import { HordePracticeRoom } from '../rooms/HordePracticeRoom.js';
import { CompetitivePracticeRoom } from '../rooms/CompetitivePracticeRoom.js';
import { BattleRoyalePracticeRoom } from '../rooms/BattleRoyalePracticeRoom.js';
import { ensureBuffer } from './buffer-shim.js';
import { wireCopy, type Client, type Room } from './colyseus-shim.js';

ensureBuffer();
// Same buffer as the live server (server/src/index.ts).
Encoder.BUFFER_SIZE = 256 * 1024;

const ROOMS: Record<string, new () => unknown> = {
  deathrun_practice: DeathrunPracticeRoom,
  horde_practice: HordePracticeRoom,
  competitive_practice: CompetitivePracticeRoom,
  battleroyale_practice: BattleRoyalePracticeRoom,
};

/** Who answers what a match asks the website for. Nothing in here goes over the network by itself. */
export function setSiteFetch(answer: (input: string | URL) => Promise<Response>): void {
  (globalThis as { __kilrunSiteFetch?: typeof answer }).__kilrunSiteFetch = answer;
}

export type LocalHost = {
  roomId: string;
  sessionId: string;
  /** Schema handshake and first full state. */
  handshake: Uint8Array;
  fullState: Uint8Array;
  send: (type: string, message?: unknown) => void;
  leave: () => Promise<void>;
};

export type LocalListener = {
  patch: (bytes: Uint8Array) => void;
  message: (type: string, message: unknown) => void;
  left: (code: number) => void;
};

let joins = 0;

export async function hostLocalRoom(
  roomName: string,
  options: Record<string, unknown>,
  listener: LocalListener
): Promise<LocalHost> {
  const Ctor = ROOMS[roomName];
  if (!Ctor) throw new Error(`Test Play has no room called ${roomName}`);
  const room = new Ctor() as Room<Schema> & {
    onCreate?: (o: unknown) => unknown;
    onAuth?: (c: Client, o: unknown) => unknown;
    onJoin?: (c: Client, o: unknown) => unknown;
    onLeave?: (c: Client, consented: boolean) => unknown;
  };
  joins += 1;
  room.roomId = `test-${joins}`;
  room.roomName = roomName;

  let joined = false;
  let gone = false;
  // Messages wait a tick, as they would on a socket, so handlers are in place.
  const deliver = (run: () => void) => setTimeout(() => !gone && run(), 0);
  const client: Client = {
    sessionId: `you-${joins}`,
    send: (type, message) => {
      const copy = wireCopy(message);
      deliver(() => listener.message(type, copy));
    },
    leave: (code = 1000) => {
      void close(code);
    },
  };

  const close = async (code: number) => {
    if (gone) return;
    gone = true;
    const index = room.clients.indexOf(client);
    if (index >= 0) room.clients.splice(index, 1);
    try {
      if (joined) await room.onLeave?.(client, true);
    } finally {
      await room.disconnect();
      listener.left(code);
    }
  };

  await room.onCreate?.(options);
  client.auth = await room.onAuth?.(client, options);
  room.clients.push(client);
  await room.onJoin?.(client, options);
  joined = true;

  const encoder = new Encoder(room.state);
  const handshake = Reflection.encode(encoder).slice();
  const fullState = encoder.encodeAll().slice();
  encoder.discardChanges();

  room.clock.setInterval(() => {
    if (gone || !encoder.hasChanges) return;
    const bytes = encoder.encode().slice();
    encoder.discardChanges();
    listener.patch(bytes);
  }, room.patchMs);

  return {
    roomId: room.roomId,
    sessionId: client.sessionId,
    handshake,
    fullState,
    send: (type, message) => {
      const copy = wireCopy(message);
      deliver(() => room.guard(() => room.handlers.get(type)?.(client, copy as never)));
    },
    leave: () => close(4000),
  };
}
