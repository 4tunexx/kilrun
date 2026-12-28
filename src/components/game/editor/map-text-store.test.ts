import { beforeEach, describe, expect, it, vi } from 'vitest';
import { packText, shrinkStoredText, unpackText, writeStoredText } from './map-text-store';

const big = (seed: string) =>
  JSON.stringify({ name: `Zażółć 🎮 ${seed}`, rows: Array.from({ length: 4000 }, (_, i) => ({ id: `${seed}${i}`, model: 'floor', on: true })) });

let data: Map<string, string>;
let room: number;
beforeEach(() => {
  data = new Map();
  room = Infinity;
  vi.stubGlobal('localStorage', {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      let used = v.length;
      data.forEach((old, key) => (used += key === k ? 0 : old.length));
      if (used > room) throw new DOMException('full', 'QuotaExceededError');
      data.set(k, v);
    },
  });
});

describe('map text store', () => {
  it('keeps the text exactly, at a fraction of the size', () => {
    const text = big('a');
    expect(unpackText(packText(text))).toBe(text);
    expect(packText(text).length).toBeLessThan(text.length / 8);
  });

  it('leaves small and older plain entries readable', () => {
    expect(packText('{"a":1}')).toBe('{"a":1}');
    expect(unpackText(big('old'))).toBe(big('old'));
  });

  it('makes room by compressing what older versions stored', () => {
    const old = big('old');
    data.set('doc.a', old);
    data.set('other', old);
    room = old.length * 2 + 10;
    writeStoredText('doc.b', big('new'), 'doc.');
    expect(unpackText(data.get('doc.a')!)).toBe(old);
    expect(unpackText(data.get('doc.b')!)).toBe(big('new'));
    expect(data.get('other')).toBe(old);
    expect(shrinkStoredText('doc.')).toBe(0);
  });

  it('still reports a browser that is really full', () => {
    room = 10;
    expect(() => writeStoredText('doc.b', big('new'), 'doc.')).toThrow('full');
  });
});
