/** Types for the bundle written by scripts/build-local-sim.mjs. */
export type LocalHost = {
  roomId: string;
  sessionId: string;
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

export function hostLocalRoom(
  roomName: string,
  options: Record<string, unknown>,
  listener: LocalListener
): Promise<LocalHost>;

/** Who answers what a match asks the website for. */
export function setSiteFetch(answer: (input: string | URL) => Promise<Response>): void;
