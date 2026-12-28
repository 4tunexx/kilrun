import { deflateSync, inflateSync, strFromU8, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';

/** First character of a compressed entry; map JSON always starts with "{". */
const PACKED = '\u0001z';
/** Small maps stay readable. */
const PACK_FROM = 40_000;

export function packText(text: string): string {
  if (text.length < PACK_FROM) return text;
  return PACKED + strFromU8(deflateSync(strToU8(text), { level: 4 }), true);
}

export function unpackText(stored: string): string {
  if (!stored.startsWith(PACKED)) return stored;
  return strFromU8(inflateSync(strToU8(stored.slice(PACKED.length), true)));
}

export function isQuotaError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22);
}

/** Compress the big plain entries older versions left behind. Returns how many characters that freed. */
export function shrinkStoredText(prefix: string): number {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  let freed = 0;
  for (const key of keys) {
    const raw = localStorage.getItem(key);
    if (!raw || raw.startsWith(PACKED)) continue;
    const packed = packText(raw);
    if (packed.length >= raw.length) continue;
    try {
      localStorage.setItem(key, packed);
      freed += raw.length - packed.length;
    } catch {
      // The old entry is untouched.
    }
  }
  return freed;
}

/** Store a document, making room by compressing older ones if the browser is full. */
export function writeStoredText(key: string, text: string, prefix: string): void {
  const packed = packText(text);
  try {
    localStorage.setItem(key, packed);
  } catch (err) {
    if (!isQuotaError(err) || shrinkStoredText(prefix) === 0) throw err;
    localStorage.setItem(key, packed);
  }
}
