import { Encoder, schema } from '@colyseus/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserBuffer, ensureBuffer } from './buffer-shim';

afterEach(() => vi.unstubAllGlobals());

describe('Test Play without a Node Buffer (desktop Engine)', () => {
  it('encodes a match state, growing past the first buffer', () => {
    vi.stubGlobal('Buffer', undefined);
    ensureBuffer();
    const State = schema({ text: 'string' });
    const old = Encoder.BUFFER_SIZE;
    Encoder.BUFFER_SIZE = 64;
    try {
      const state = new State();
      state.text = 'x'.repeat(20_000);
      const bytes = new Encoder(state).encodeAll();
      expect(bytes.length).toBeGreaterThan(20_000);
    } finally {
      Encoder.BUFFER_SIZE = old;
    }
  });

  it('leaves a real Buffer alone', () => {
    const scope = { Buffer };
    ensureBuffer(scope);
    expect(scope.Buffer).toBe(Buffer);
  });

  it('repeats the fill like Node does', () => {
    expect([...browserBuffer.alloc(5, Uint8Array.of(1, 2))]).toEqual([...Buffer.alloc(5, Uint8Array.of(1, 2))]);
    expect([...browserBuffer.concat([Uint8Array.of(1), Uint8Array.of(2, 3)])]).toEqual([1, 2, 3]);
  });
});
