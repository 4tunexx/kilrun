import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  processWebsiteAction: vi.fn(),
  db: {
    user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    inventoryItem: { findUnique: vi.fn() },
    clanLobby: { findUnique: vi.fn(), updateMany: vi.fn() },
    clanWarResult: { findFirst: vi.fn(), create: vi.fn() },
    clan: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    notification: { createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { steamId: 's1' } })) }));
vi.mock('@/lib/prisma', () => ({ prisma: h.db }));
vi.mock('@/lib/progression-actions', () => ({
  processWebsiteAction: h.processWebsiteAction,
  ensurePlayerMissions: vi.fn(),
  getSiteSettings: vi.fn(async () => ({})),
}));

import { creditOtherPlayer } from './credit-other-player';
import { recordClanWarResult } from './clan-war-result';
import { resellInventoryItem } from './social-actions';
import { isTrustedServerContext } from './trusted-server';

beforeEach(() => vi.clearAllMocks());

describe('progress for another player', () => {
  it('runs as trusted server work and never fails the action', async () => {
    let trusted = false;
    h.processWebsiteAction.mockImplementationOnce(async () => {
      trusted = isTrustedServerContext();
      throw new Error('boom');
    });
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    await expect(creditOtherPlayer('friend', 'friends')).resolves.toBeUndefined();
    expect(trusted).toBe(true);
    expect(isTrustedServerContext()).toBe(false);
  });
});

describe('clan war results', () => {
  it('counts a repeated match report only once', async () => {
    h.db.clanLobby.findUnique.mockResolvedValue({ id: 'l', clanId: 'c', memberIds: [], queue: 'casual' });
    h.db.clanWarResult.findFirst.mockResolvedValue({ id: 'already' });
    await expect(
      recordClanWarResult({ lobbyAId: 'a', lobbyBId: 'b', roomId: 'm1', winnerTeam: 'team_a' })
    ).resolves.toEqual({ ok: true });
    expect(h.db.clanWarResult.create).not.toHaveBeenCalled();
    expect(h.db.clan.update).not.toHaveBeenCalled();
  });
});

describe('selling an item', () => {
  it('pays nothing when another request already took the item', async () => {
    h.db.user.findUnique.mockResolvedValue({ id: 'u', steamId: 's1', isBanned: false });
    h.db.inventoryItem.findUnique.mockResolvedValue({ id: 'i', userId: 'u', quantity: 1, vpValue: 100 });
    const tx = {
      inventoryItem: { deleteMany: vi.fn(async () => ({ count: 0 })), updateMany: vi.fn() },
      user: { update: vi.fn() },
    };
    h.db.$transaction.mockImplementation(async (run: (t: typeof tx) => unknown) => run(tx));
    await expect(resellInventoryItem('i')).rejects.toThrow(/just changed/);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});

describe('game rooms', () => {
  it.each(['DeathrunRoom', 'HordeRoom', 'CompetitiveRoom'])(
    '%s catches errors from player messages instead of stopping the server',
    async (name) => {
      const mod = await import(new URL(`../../server/src/rooms/${name}.js`, import.meta.url).href);
      expect(typeof mod[name].prototype.onUncaughtException).toBe('function');
    },
    15_000
  );
});
