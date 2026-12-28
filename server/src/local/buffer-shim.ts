/**
 * The schema encoder allocates its state through Node's Buffer. Next.js adds one
 * to the page by itself; the desktop Engine (Vite) does not, so Test Play brings
 * the few calls the encoder makes.
 */
type Globals = { Buffer?: unknown };

const POOL = 8 * 1024;

export const browserBuffer = {
  poolSize: POOL,
  allocUnsafe: (size: number) => new Uint8Array(size),
  /** Like Node: `fill` is repeated to the end; the encoder passes the full old buffer. */
  alloc: (size: number, fill?: Uint8Array) => {
    const out = new Uint8Array(size);
    if (fill?.length) for (let at = 0; at < size; at += fill.length) out.set(fill.subarray(0, size - at), at);
    return out;
  },
  concat: (parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  },
  byteLength: (text: string) => new TextEncoder().encode(text).length,
  isBuffer: (value: unknown) => value instanceof Uint8Array,
  from: (value: string | ArrayLike<number>) =>
    typeof value === 'string' ? new TextEncoder().encode(value) : Uint8Array.from(value),
};

/** Adds the stand-in only where the page has no Buffer. */
export function ensureBuffer(scope: Globals = globalThis as Globals): void {
  if (typeof scope.Buffer === 'undefined') scope.Buffer = browserBuffer;
}
