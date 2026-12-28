/**
 * Stand-in for the Colyseus client in Test Play: the match room runs in this
 * tab (see server/src/local), so there is no server to reach.
 */
import { SchemaSerializer, type Client, type Room } from 'colyseus.js';
import { hostLocalRoom, setSiteFetch } from '@/generated/local-sim';
import { offlineFetch } from './offline-site';

setSiteFetch(offlineFetch);

async function joinLocal(roomName: string, options: unknown): Promise<Room> {
  const serializer = new SchemaSerializer();
  const messages = new Map<string, Array<(message: unknown) => void>>();
  const leaveHandlers: Array<(code: number) => void> = [];
  let open = true;

  const host = await hostLocalRoom(roomName, options as Record<string, unknown>, {
    patch: (bytes) => {
      try {
        serializer.patch(bytes as never);
      } catch (err) {
        console.error('[test-play] state update failed', err);
      }
    },
    message: (type, message) => {
      for (const handler of messages.get(type) ?? []) handler(message);
    },
    left: (code) => {
      open = false;
      for (const handler of leaveHandlers) handler(code);
    },
  });
  serializer.handshake(host.handshake as never);
  serializer.setState(host.fullState as never);

  const room = {
    serializer,
    get state() {
      return serializer.getState();
    },
    roomId: host.roomId,
    sessionId: host.sessionId,
    reconnectionToken: '',
    connection: {
      get isOpen() {
        return open;
      },
    },
    send: (type: string, message?: unknown) => {
      if (open) host.send(type, message);
    },
    onMessage: (type: string, handler: (message: unknown) => void) => {
      messages.set(type, [...(messages.get(type) ?? []), handler]);
      return () => messages.set(type, (messages.get(type) ?? []).filter((h) => h !== handler));
    },
    onLeave: (handler: (code: number) => void) => {
      leaveHandlers.push(handler);
    },
    onError: () => {},
    leave: () => host.leave(),
  };
  return room as unknown as Room;
}

export function createLocalClient(): Client {
  return {
    joinOrCreate: joinLocal,
    joinById: (_id: string, options: unknown) => joinLocal('deathrun_practice', options),
    reconnect: () => Promise.reject(new Error('Test Play has no reconnect')),
  } as unknown as Client;
}
