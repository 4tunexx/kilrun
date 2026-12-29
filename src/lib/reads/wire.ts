/** What the browser sends: the reads it wants, all in one request. */
export type ReadCall = { name: string; args: unknown[] };
/** What comes back, one line for each read, in the order they finish. */
export type ReadAnswer = { i: number; ok: true; value: unknown } | { i: number; ok: false; error: string };

export const READS_PATH = '/api/game/reads';
export const MAX_READS = 40;

const DATE = '$date';

/** JSON has no dates, and several views count on getting real ones. */
export function pack(value: unknown): unknown {
  if (value instanceof Date) return { [DATE]: Number.isNaN(value.getTime()) ? null : value.toISOString() };
  if (Array.isArray(value)) return value.map(pack);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, pack(v)]));
  }
  return value;
}

export function unpack(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unpack);
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length === 1 && entries[0]![0] === DATE) return new Date(entries[0]![1] ?? NaN);
    return Object.fromEntries(entries.map(([key, v]) => [key, unpack(v)]));
  }
  return value;
}
