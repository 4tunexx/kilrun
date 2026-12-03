import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ upsert: vi.fn(), update: vi.fn(), findUnique: vi.fn(), create: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { soundDefinition: db } }));
vi.mock('@/lib/sound-asset-upload', () => ({ persistSoundFile: vi.fn(async () => '/uploads/sounds/a.wav') }));
vi.mock('@/lib/sound-definitions', () => ({ invalidateSoundDefinitionsCache: vi.fn() }));

import { patchSoundDefinition, uploadSoundDefinition } from './sound-definitions-write';

beforeEach(() => vi.clearAllMocks());

describe('saving Sound Studio changes', () => {
  it('gives an event a built-in clip with clean settings', async () => {
    await patchSoundDefinition('jump', { packFile: 'level-up.mp3' });
    const { update } = db.upsert.mock.calls[0]![0];
    expect(update.fileUrl).toBe('/game/sounds/level-up.mp3');
    expect(update.pitch).toBeNull();
  });

  it('refuses a file that is not a built-in clip', async () => {
    await expect(patchSoundDefinition('jump', { packFile: '../secret.mp3' })).rejects.toThrow(/built-in/);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('saves the new settings and ignores nonsense numbers', async () => {
    db.findUnique.mockResolvedValue({ eventKey: 'land' });
    await patchSoundDefinition('land', { pitch: 1.2, fadeOutMs: 80, bassGain: 'x' });
    expect(db.update.mock.calls[0]![0].data).toEqual({ pitch: 1.2, fadeOutMs: 80, bassGain: null });
  });

  it('keeps a muted volume on upload', async () => {
    const file = new File([new Uint8Array(4)], 'a.wav', { type: 'audio/wav' });
    await uploadSoundDefinition({ eventKey: 'land', file, volume: 0 });
    expect(db.upsert.mock.calls[0]![0].update.volume).toBe(0);
  });
});
