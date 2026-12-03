/**
 * Called by the match-result route after the game server reports a finished clan
 * war. Deliberately not a server action: browsers must not be able to call it.
 */
import { prisma } from '@/lib/prisma';
import { creditOtherPlayer } from '@/lib/credit-other-player';

export async function recordClanWarResult(input: {
  lobbyAId: string;
  lobbyBId: string;
  roomId: string;
  winnerTeam: 'team_a' | 'team_b' | null;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const lobbyA = await prisma.clanLobby.findUnique({ where: { id: input.lobbyAId } });
  const lobbyB = await prisma.clanLobby.findUnique({ where: { id: input.lobbyBId } });
  if (!lobbyA || !lobbyB) return { ok: false, reason: 'Lobby not found' };

  // The game server may send the same report twice; count each match once.
  const counted = await prisma.clanWarResult.findFirst({
    where: { roomId: input.roomId, clanAId: lobbyA.clanId, clanBId: lobbyB.clanId },
    select: { id: true },
  });
  if (counted) return { ok: true };

  const winnerClanId =
    input.winnerTeam === 'team_a' ? lobbyA.clanId : input.winnerTeam === 'team_b' ? lobbyB.clanId : null;

  await prisma.clanWarResult.create({
    data: {
      clanAId: lobbyA.clanId,
      clanBId: lobbyB.clanId,
      winnerClanId,
      queue: lobbyA.queue,
      roomId: input.roomId,
    },
  });

  if (winnerClanId) {
    await prisma.clan.update({
      where: { id: winnerClanId },
      data: { warWins: { increment: 1 } },
    });
    const loserClanId = winnerClanId === lobbyA.clanId ? lobbyB.clanId : lobbyA.clanId;
    await prisma.clan.update({
      where: { id: loserClanId },
      data: { warLosses: { increment: 1 } },
    });
  } else {
    await prisma.clan.updateMany({
      where: { id: { in: [lobbyA.clanId, lobbyB.clanId] } },
      data: { warDraws: { increment: 1 } },
    });
  }

  const allMemberIds = [...lobbyA.memberIds, ...lobbyB.memberIds];
  await prisma.user.updateMany({
    where: { id: { in: allMemberIds } },
    data: { clanWarsPlayedCount: { increment: 1 } },
  }).catch(() => {});
  await Promise.all(
    allMemberIds.map((uid) => creditOtherPlayer(uid, 'clan_wars_played'))
  );
  if (winnerClanId) {
    const winningMemberIds = winnerClanId === lobbyA.clanId ? lobbyA.memberIds : lobbyB.memberIds;
    await prisma.user.updateMany({
      where: { id: { in: winningMemberIds } },
      data: { clanWarsWonCount: { increment: 1 } },
    }).catch(() => {});
    await Promise.all(
      winningMemberIds.map((uid) => creditOtherPlayer(uid, 'clan_wars_won'))
    );
  }

  const clanA = await prisma.clan.findUnique({ where: { id: lobbyA.clanId } });
  const clanB = await prisma.clan.findUnique({ where: { id: lobbyB.clanId } });
  await prisma.notification.createMany({
    data: allMemberIds.map((uid) => {
      const onWinningSide =
        winnerClanId &&
        ((winnerClanId === lobbyA.clanId && lobbyA.memberIds.includes(uid)) ||
          (winnerClanId === lobbyB.clanId && lobbyB.memberIds.includes(uid)));
      return {
        userId: uid,
        title: winnerClanId ? (onWinningSide ? 'Clan war won!' : 'Clan war lost') : 'Clan war ended in a draw',
        body: `${clanA?.name ?? 'Clan A'} vs ${clanB?.name ?? 'Clan B'} — match complete.`,
        type: 'clan_war_result',
      };
    }),
  }).catch(() => {});

  await prisma.clanLobby.updateMany({
    where: { id: { in: [lobbyA.id, lobbyB.id] } },
    data: { status: 'closed', activeRoomId: null },
  });

  return { ok: true };
}
