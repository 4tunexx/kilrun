import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeGain {
  gain = { value: 1 };
  connect = vi.fn();
}
class FakeCtx {
  destination = { kind: 'real' };
  createGain() {
    return new FakeGain();
  }
}

describe('global audio mute', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('routes the shared context destination through one gain the mute switch controls', async () => {
    vi.stubGlobal('window', { AudioContext: FakeCtx });
    const fx = await import('./audio-fx');
    const ctx = fx.getAudioContext();
    const gain = ctx.destination as unknown as FakeGain;
    expect(gain.gain.value).toBe(1);
    fx.setAudioMuted(true);
    expect(fx.isAudioMuted()).toBe(true);
    expect(gain.gain.value).toBe(0);
    fx.setAudioMuted(false);
    expect(gain.gain.value).toBe(1);
  });

  it('applies a mute set before the context exists', async () => {
    vi.stubGlobal('window', { AudioContext: FakeCtx });
    const fx = await import('./audio-fx');
    fx.setAudioMuted(true);
    const gain = fx.getAudioContext().destination as unknown as FakeGain;
    expect(gain.gain.value).toBe(0);
  });
});
