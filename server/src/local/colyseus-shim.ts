/**
 * The part of the Colyseus server framework our rooms use, for running them
 * inside the browser (Test Play). Bundled in place of the `colyseus` package
 * by scripts/build-local-sim.mjs; the game server never loads this file.
 */

export type Client = {
  sessionId: string;
  auth?: unknown;
  userData?: unknown;
  send: (type: string, message?: unknown) => void;
  leave: (code?: number, reason?: string) => void;
};

class ClientList extends Array<Client> {
  getById(sessionId: string): Client | undefined {
    return this.find((c) => c.sessionId === sessionId);
  }
}

/** A copy, like a message that went over the wire. */
export function wireCopy<T>(value: T): T {
  if (value === undefined || value === null) return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

type Handler = (client: Client, message: never) => void;

export class Room<State = unknown> {
  roomId = '';
  roomName = '';
  maxClients = 64;
  autoDispose = true;
  state!: State;
  clients = new ClientList();

  /** @internal */
  handlers = new Map<string, Handler>();
  /** @internal */
  timers = new Set<ReturnType<typeof setInterval>>();
  /** @internal */
  patchMs = 50;
  /** @internal */
  closed = false;
  /** @internal */
  onStateSet: (() => void) | null = null;

  clock = {
    setInterval: (cb: () => void, ms: number) => {
      const id = setInterval(() => this.guard(cb), ms);
      this.timers.add(id);
      return { clear: () => clearInterval(id) };
    },
    setTimeout: (cb: () => void, ms: number) => {
      const id = setTimeout(() => this.guard(cb), ms);
      return { clear: () => clearTimeout(id) };
    },
  };

  /** One failing callback must not stop the match, same as on the server. */
  guard(run: () => unknown): void {
    if (this.closed) return;
    try {
      const out = run();
      if (out instanceof Promise) out.catch((err) => console.error('[test-play]', err));
    } catch (err) {
      console.error('[test-play]', err);
    }
  }

  setState(state: State) {
    this.state = state;
    this.onStateSet?.();
  }

  setSimulationInterval(cb: (deltaMs: number) => void, ms = 1000 / 60) {
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const delta = now - last;
      last = now;
      this.guard(() => cb(delta));
    }, ms);
    this.timers.add(id);
  }

  setPatchRate(ms: number) {
    this.patchMs = ms;
  }

  onMessage(type: string, handler: Handler) {
    this.handlers.set(type, handler);
  }

  broadcast(type: string, message?: unknown, options?: { except?: Client | Client[] }) {
    const skip = options?.except ? ([] as Client[]).concat(options.except) : [];
    for (const client of this.clients) {
      if (!skip.includes(client)) client.send(type, message);
    }
  }

  allowReconnection(_client: Client, _seconds: number | 'manual'): Promise<Client> {
    return Promise.reject(new Error('Test Play does not hold seats'));
  }

  setPrivate(_value = true) {}
  setMetadata(_meta: unknown) {}
  lock() {}
  unlock() {}

  async disconnect() {
    if (this.closed) return;
    this.closed = true;
    for (const id of this.timers) clearInterval(id);
    this.timers.clear();
    await (this as unknown as { onDispose?: () => unknown }).onDispose?.();
  }
}
