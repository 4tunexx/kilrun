'use server';

import { auth } from '@/auth';
import { finishClassOfItem, weaponSkinSlot, type WeaponSkinClass } from '@/lib/weapon-skin-slots';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/generated/prisma';
import type { BannerConfig } from '@/lib/banner';
import {
  canAccessAdmin,
  type AccountRole,
  isAccountRole,
  isAdminRole,
  isStaff,
} from '@/lib/roles';
import { processWebsiteAction } from '@/lib/progression-actions';
import { normalizeForumCategory } from '@/lib/forum-categories';
import {
  PUBLIC_USER_CARD_SELECT,
  PUBLIC_USER_COSMETIC_SELECT,
  isSkinCosmeticSlot,
} from '@/lib/cosmetics';
import { flattenEquippedSkinsMap } from '@/lib/player-skins';
import type { SkinAttachment } from '@/lib/player-skins';
import { upsertStoreItemAsStaff } from '@/lib/store-item-core';
import { getLevelFromXp } from '@/lib/progression';
import { creditOtherPlayer } from '@/lib/credit-other-player';
import { getInventorySlotCap } from '@/lib/inventory-slots';
import { sanitizeDashboardPanelPrefs } from '@/lib/dashboard-panels';
import { isVipActive, withActiveVip } from '@/lib/vip';

async function requireSessionUser() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user) throw new Error('User not found');
  if (user.isBanned) throw new Error('Account banned');
  return user;
}

async function requireStaff() {
  const user = await requireSessionUser();
  if (!canAccessAdmin(user.role)) throw new Error('Forbidden');
  return user;
}

async function requireAdmin() {
  const user = await requireSessionUser();
  if (!isAdminRole(user.role)) throw new Error('Forbidden');
  return user;
}

export async function getCurrentUserProfile() {
  // `isVip` is derived from vipExpiresAt so the client never receives a stale VIP flag.
  return withActiveVip(await requireSessionUser());
}

export async function updateProfileBio(bio: string) {
  const user = await requireSessionUser();
  return prisma.user.update({
    where: { id: user.id },
    data: { bio: bio.slice(0, 500) },
  });
}

export async function updateProfileSettings(input: {
  bio?: string;
  countryCode?: string;
  statusMessage?: string;
  notifyPush?: boolean;
  notifyEmail?: boolean;
  profilePrivate?: boolean;
  profileCommentsEnabled?: boolean;
  dashboardPanelPrefs?: Record<string, boolean>;
}) {
  const user = await requireSessionUser();
  const data: {
    bio?: string;
    countryCode?: string;
    statusMessage?: string;
    notifyPush?: boolean;
    notifyEmail?: boolean;
    profilePrivate?: boolean;
    profileCommentsEnabled?: boolean;
    dashboardPanelPrefs?: Prisma.InputJsonValue;
  } = {};

  if (typeof input.bio === 'string') {
    data.bio = input.bio.slice(0, 500);
  }
  if (typeof input.statusMessage === 'string') {
    data.statusMessage = input.statusMessage.slice(0, 80);
  }
  if (typeof input.countryCode === 'string') {
    const code = input.countryCode.trim().toLowerCase();
    data.countryCode = code === '' || /^[a-z]{2}$/.test(code) ? code : user.countryCode;
  }
  if (typeof input.notifyPush === 'boolean') data.notifyPush = input.notifyPush;
  if (typeof input.notifyEmail === 'boolean') data.notifyEmail = input.notifyEmail;
  if (typeof input.profilePrivate === 'boolean') data.profilePrivate = input.profilePrivate;
  if (typeof input.profileCommentsEnabled === 'boolean') {
    data.profileCommentsEnabled = input.profileCommentsEnabled;
  }
  if (input.dashboardPanelPrefs) {
    const existing =
      (user.dashboardPanelPrefs as Record<string, boolean> | null) ?? {};
    data.dashboardPanelPrefs = {
      ...existing,
      ...sanitizeDashboardPanelPrefs(input.dashboardPanelPrefs),
    } as Prisma.InputJsonValue;
  }

  return prisma.user.update({
    where: { id: user.id },
    data,
  });
}

/**
 * Admin-only: clear email verification on the current account so the same
 * address (e.g. testing Gmail) can be verified again. Best-effort deletes the
 * linked Clerk user so signUp.create() does not hit "email already exists".
 */
export async function deactivateOwnEmail() {
  const user = await requireSessionUser();
  if (user.role !== 'admin') {
    throw new Error('Only admins can deactivate email');
  }

  const previousEmail = user.email;
  const previousClerkId = user.clerkId;

  if (previousClerkId && process.env.CLERK_SECRET_KEY) {
    try {
      const { createClerkClient } = await import('@clerk/backend');
      const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
      await clerk.users.deleteUser(previousClerkId);
    } catch (err) {
      console.warn('[deactivateOwnEmail] Clerk user delete failed (continuing):', err);
    }
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      email: null,
      emailVerified: false,
      clerkId: null,
    },
  });

  try {
    const { writeAuditLog } = await import('@/lib/audit');
    await writeAuditLog({
      actorId: user.id,
      actorUsername: user.username,
      action: 'deactivate_email',
      targetUserId: user.id,
      targetUsername: user.username,
      detail: previousEmail ? `Cleared ${previousEmail}` : 'Cleared email verification',
    });
  } catch {
    // audit is best-effort
  }

  return updated;
}

/** Purchase history + forum posts + lifetime totals for the profile page. */
export async function getMyProfileActivity() {
  const user = await requireSessionUser();
  const [purchases, forumPosts, purchaseAgg, forumPostCount] = await Promise.all([
    prisma.purchase.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
    prisma.forumPost.findMany({
      where: { authorId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 15,
      select: {
        id: true,
        title: true,
        category: true,
        createdAt: true,
      },
    }),
    prisma.purchase.aggregate({
      where: { userId: user.id },
      _sum: { vpSpent: true },
      _count: true,
    }),
    prisma.forumPost.count({ where: { authorId: user.id } }),
  ]);

  return {
    purchases,
    forumPosts,
    totals: {
      totalXp: user.xpProgress,
      totalVp: user.vpCurrency,
      purchaseCount: purchaseAgg._count,
      vpSpent: purchaseAgg._sum.vpSpent ?? 0,
      forumPostCount,
    },
  };
}

/** Grant / equip VIP cosmetic perks (frame + banner + nickname). */
/**
 * Ensure the user owns the VIP cosmetics and has them equipped.
 * `fillEmptySlotsOnly` (renewal): only equip a VIP item into a slot that is currently EMPTY or already
 * holds that VIP item, so a cosmetic the user picked after their VIP lapsed is never overwritten.
 * Default (first purchase) keeps the original behaviour of equipping all three unconditionally.
 */
async function grantVipCosmetics(userId: string, opts: { fillEmptySlotsOnly?: boolean } = {}) {
  const vipFrame = {
    itemSku: 'vip-crown-frame',
    itemName: 'VIP Crown Frame',
    itemCategory: 'Avatar Frame',
    cosmeticSlot: 'frame',
    cosmeticConfig: {
      style: 'flame',
      color: '#f59e0b',
      secondaryColor: '#ea580c',
      thickness: 4,
      glow: true,
      animated: true,
    },
    vpValue: 0,
  };
  const vipBanner = {
    itemSku: 'vip-banner',
    itemName: 'VIP Banner',
    itemCategory: 'Profile Banner',
    cosmeticSlot: 'banner',
    bannerConfig: {
      colors: ['#78350f', '#f59e0b', '#ea580c'],
      angle: 135,
      animationStyle: 'shimmer',
      animated: true,
    },
    vpValue: 0,
  };
  const vipNick = {
    itemSku: 'vip-nickname',
    itemName: 'VIP Nickname',
    itemCategory: 'Nickname Effect',
    cosmeticSlot: 'nickname',
    cosmeticConfig: {
      effect: 'shimmer',
      color: '#f59e0b',
      intensity: 0.9,
    },
    vpValue: 0,
  };

  for (const item of [vipFrame, vipBanner, vipNick]) {
    const owned = await prisma.inventoryItem.findFirst({
      where: { userId, itemSku: item.itemSku },
    });
    if (!owned) {
      await prisma.inventoryItem.create({
        data: {
          userId,
          itemSku: item.itemSku,
          itemName: item.itemName,
          itemCategory: item.itemCategory,
          cosmeticSlot: item.cosmeticSlot,
          bannerConfig:
            'bannerConfig' in item
              ? (item.bannerConfig as unknown as Prisma.InputJsonValue)
              : undefined,
          cosmeticConfig:
            'cosmeticConfig' in item
              ? (item.cosmeticConfig as unknown as Prisma.InputJsonValue)
              : undefined,
          vpValue: item.vpValue,
        },
      });
    }
  }

  const frame = await prisma.inventoryItem.findFirst({
    where: { userId, itemSku: 'vip-crown-frame' },
  });
  const banner = await prisma.inventoryItem.findFirst({
    where: { userId, itemSku: 'vip-banner' },
  });
  const nick = await prisma.inventoryItem.findFirst({
    where: { userId, itemSku: 'vip-nickname' },
  });

  const equipVipItem = async (
    item: { id: string } | null,
    slot: 'frame' | 'banner' | 'nickname'
  ): Promise<boolean> => {
    if (!item) return false;
    if (opts.fillEmptySlotsOnly) {
      // Renewal: leave the slot alone if the user equipped something else in the meantime.
      const other = await prisma.inventoryItem.findFirst({
        where: { userId, cosmeticSlot: slot, isEquipped: true, NOT: { id: item.id } },
        select: { id: true },
      });
      if (other) return false;
    } else {
      await prisma.inventoryItem.updateMany({
        where: { userId, cosmeticSlot: slot, isEquipped: true },
        data: { isEquipped: false },
      });
    }
    await prisma.inventoryItem.update({ where: { id: item.id }, data: { isEquipped: true } });
    return true;
  };
  const frameEquipped = await equipVipItem(frame, 'frame');
  const bannerEquipped = await equipVipItem(banner, 'banner');
  const nickEquipped = await equipVipItem(nick, 'nickname');

  const snapshot: Prisma.UserUpdateInput = {};
  if (frameEquipped) {
    snapshot.equippedFrameItemName = frame?.itemName ?? 'VIP Crown Frame';
    snapshot.equippedFrameConfig = (frame?.cosmeticConfig ??
      vipFrame.cosmeticConfig) as unknown as Prisma.InputJsonValue;
  }
  if (bannerEquipped) {
    snapshot.equippedBannerItemName = banner?.itemName ?? 'VIP Banner';
    snapshot.equippedBannerConfig = (banner?.bannerConfig ??
      vipBanner.bannerConfig) as unknown as Prisma.InputJsonValue;
  }
  if (nickEquipped) {
    snapshot.equippedNicknameItemName = nick?.itemName ?? 'VIP Nickname';
    snapshot.equippedNicknameConfig = (nick?.cosmeticConfig ??
      vipNick.cosmeticConfig) as unknown as Prisma.InputJsonValue;
  }
  if (Object.keys(snapshot).length > 0) {
    await prisma.user.update({ where: { id: userId }, data: snapshot });
  }
}

/**
 * Buy or renew monthly platform VIP with VP. Price/duration come from SiteSettings.vipConfigJson
 * (or a named offer). Renewal stacks on remaining time; permanent VIP is never charged.
 * Does not touch Kilrun Premium.
 */
export async function purchaseVipWithVp(offerId?: string) {
  const { planVipPurchase } = await import('@/lib/vip');
  const { parseVipConfig, resolveVipOffer } = await import('@/lib/vip-config');
  const { getSiteSettings } = await import('@/lib/progression-actions');
  const user = await requireSessionUser();

  const settings = await getSiteSettings();
  const cfg = parseVipConfig((settings as { vipConfigJson?: string }).vipConfigJson ?? '{}');
  const offer = resolveVipOffer(cfg, offerId);
  if (!offer) return { ok: false as const, error: 'Offer not available' };

  const plan = planVipPurchase(user, offer);
  if (plan.kind === 'already_permanent') {
    return { ok: true as const, already: true as const, permanent: true as const };
  }
  if (plan.kind === 'insufficient_vp') {
    return { ok: false as const, error: `Need ${plan.cost} VP` };
  }

  // Compare-and-set: the write only succeeds if the balance and the expiry are exactly what we
  // planned against. Two simultaneous clicks therefore cannot both charge for the same extension.
  const paid = await prisma.user.updateMany({
    where: {
      id: user.id,
      vpCurrency: { gte: plan.cost },
      vipExpiresAt: user.vipExpiresAt ?? null,
    },
    data: {
      vpCurrency: { decrement: plan.cost },
      isVip: true,
      vipExpiresAt: plan.nextExpiresAt,
      role: plan.nextRole,
    },
  });

  if (paid.count === 0) {
    // Lost a race (or balance dropped). Re-read so the caller gets the truth, and never double-charge.
    const fresh = await prisma.user.findUnique({ where: { id: user.id } });
    if (fresh && fresh.vpCurrency < plan.cost) {
      return { ok: false as const, error: `Need ${plan.cost} VP` };
    }
    return { ok: false as const, error: 'Your VIP changed while purchasing. Please try again.' };
  }

  const { writeSystemAuditLog } = await import('@/lib/system-audit');

  try {
    await prisma.purchase.create({
      data: {
        userId: user.id,
        itemSku: 'vip-subscription',
        itemName: `VIP — ${offer.label}`,
        vpSpent: plan.cost,
      },
    });
  } catch (err) {
    // The purchase record is bookkeeping; the user has paid and has VIP. Record the gap, don't fail.
    await writeSystemAuditLog({
      action: 'vip_purchase_record_failed',
      targetUserId: user.id,
      detail: `cost=${plan.cost} error=${err instanceof Error ? err.message : String(err)}`,
    });
  }

  try {
    const { syncVipPerkItems } = await import('@/lib/vip-perks');
    await syncVipPerkItems(user.id, { isVip: true, role: plan.nextRole, vipExpiresAt: plan.nextExpiresAt });
  } catch {
    /* retried on next inventory read */
  }

  try {
    await grantVipCosmetics(user.id, { fillEmptySlotsOnly: plan.isRenewal || user.vipExpiresAt != null });
  } catch (err) {
    await writeSystemAuditLog({
      action: 'vip_cosmetic_grant_failed',
      targetUserId: user.id,
      detail: `error=${err instanceof Error ? err.message : String(err)}`,
    });
  }

  await prisma.notification
    .create({
      data: {
        userId: user.id,
        title: plan.isRenewal ? 'VIP renewed' : 'VIP activated',
        body: `Kilrun VIP (${offer.label}) is active until ${plan.nextExpiresAt.toLocaleDateString()}. Orange name, crown badge, banner, frame and nickname effect are yours while VIP is active.`,
        type: 'vip',
      },
    })
    .catch(() => {});
  await processWebsiteAction(user.id, 'vip');

  const fresh = await prisma.user.findUnique({
    where: { id: user.id },
    select: { vpCurrency: true },
  });

  return {
    ok: true as const,
    already: false as const,
    permanent: false as const,
    renewed: plan.isRenewal,
    vpSpent: plan.cost,
    vpBalance: fresh?.vpCurrency ?? Math.max(0, user.vpCurrency - plan.cost),
    vipExpiresAt: plan.nextExpiresAt.toISOString(),
  };
}

/** @deprecated Use purchaseVipWithVp(). Kept so existing imports keep compiling. */
export async function unlockVipWithVp() {
  return purchaseVipWithVp();
}

/**
 * Extend Kilrun Premium using admin-configured VP price / duration (or a named offer).
 * Stacks from current expiry if still active. Does not grant platform VIP.
 */
export async function purchasePremiumWithVp(offerId?: string) {
  const { addPremiumDays, isPremiumActive } = await import('@/lib/premium');
  const { parsePremiumConfig } = await import('@/lib/premium-config');
  const { getSiteSettings } = await import('@/lib/progression-actions');
  const user = await requireSessionUser();
  const settings = await getSiteSettings();
  const cfg = parsePremiumConfig(
    (settings as { premiumConfigJson?: string }).premiumConfigJson ?? '{}'
  );

  let vpCost = cfg.vpCost;
  let durationDays = cfg.durationDays;
  let label = `${durationDays} days`;

  if (offerId) {
    const offer = cfg.offers.find((o) => o.id === offerId && o.enabled);
    if (!offer) return { ok: false as const, error: 'Offer not available' };
    if (offer.usd != null && offer.vpCost <= 0) {
      return { ok: false as const, error: 'Use card checkout for this offer' };
    }
    vpCost = offer.vpCost;
    durationDays = offer.durationDays;
    label = offer.label;
  }

  const currentExpires =
    typeof (user as { premiumExpiresAt?: Date | null }).premiumExpiresAt !== 'undefined'
      ? (user as { premiumExpiresAt?: Date | null }).premiumExpiresAt
      : null;
  const nextExpires = addPremiumDays(
    currentExpires &&
      isPremiumActive({ isVip: user.isVip, premiumExpiresAt: currentExpires })
      ? new Date(currentExpires)
      : new Date(),
    durationDays
  );

  if (vpCost > 0) {
    const paid = await prisma.user.updateMany({
      where: { id: user.id, vpCurrency: { gte: vpCost } },
      data: {
        vpCurrency: { decrement: vpCost },
        premiumExpiresAt: nextExpires,
      },
    });
    if (paid.count === 0) {
      return { ok: false as const, error: `Need ${vpCost} VP` };
    }
  } else {
    await prisma.user.update({
      where: { id: user.id },
      data: { premiumExpiresAt: nextExpires },
    });
  }
  await prisma.notification.create({
    data: {
      userId: user.id,
      title: 'Premium activated',
      body: `Kilrun Premium (${label}) is active until ${nextExpires.toLocaleDateString()}. Ranked Competitive (KP Elo) unlocked.`,
      type: 'system',
    },
  });

  // Read back the authoritative post-purchase balance rather than trusting
  // the caller to compute it from a possibly-stale client-side value.
  const fresh = await prisma.user.findUnique({
    where: { id: user.id },
    select: { vpCurrency: true },
  });

  return {
    ok: true as const,
    already: false,
    vpSpent: vpCost,
    vpBalance: fresh?.vpCurrency ?? Math.max(0, user.vpCurrency - vpCost),
    premiumExpiresAt: nextExpires.toISOString(),
  };
}

/**
 * Card checkout placeholder — records a billing interest ticket until Stripe is wired.
 * Returns a support-ticket style confirmation; does not grant Premium yet.
 */
export async function requestPremiumCardCheckout() {
  const { parsePremiumConfig } = await import('@/lib/premium-config');
  const { getSiteSettings } = await import('@/lib/progression-actions');
  const user = await requireSessionUser();
  const settings = await getSiteSettings();
  const cfg = parsePremiumConfig(
    (settings as { premiumConfigJson?: string }).premiumConfigJson ?? '{}'
  );
  const usd = cfg.monthlyUsd;
  await prisma.notification.create({
    data: {
      userId: user.id,
      title: 'Premium card checkout',
      body: `Card billing ($${usd.toFixed(2)}/mo) is almost ready. You can unlock Premium now with ${cfg.vpCost} VP, or open Support for billing help.`,
      type: 'system',
    },
  });
  try {
    await prisma.supportTicket.create({
      data: {
        userId: user.id,
        subject: `Premium $${usd.toFixed(2)}/mo checkout request`,
        category: 'Billing / VP',
        body: `Player requested Kilrun Premium monthly card checkout ($${usd.toFixed(2)}). Wire Stripe or manually grant ${cfg.durationDays} days.`,
        status: 'open',
      },
    });
  } catch {
    // SupportTicket fields may vary — non-fatal
  }
  return { ok: true as const, pending: true as const };
}

/**
 * Card checkout. With Stripe configured this returns a hosted Checkout URL (Premium is granted by the
 * signed webhook once paid, never by this call). Without it, it falls back to the billing-interest ticket.
 */
export async function startPremiumCardCheckout(offerId?: string) {
  const { isStripeConfigured, createPremiumCheckoutSession } = await import('@/lib/stripe');
  if (!isStripeConfigured()) {
    await requestPremiumCardCheckout();
    return { ok: true as const, pending: true as const, url: null as string | null };
  }
  const { parsePremiumConfig } = await import('@/lib/premium-config');
  const { getSiteSettings } = await import('@/lib/progression-actions');
  const user = await requireSessionUser();
  const settings = await getSiteSettings();
  const cfg = parsePremiumConfig((settings as { premiumConfigJson?: string }).premiumConfigJson ?? '{}');
  let usd = cfg.monthlyUsd;
  let days = cfg.durationDays;
  let label = `${days} days`;
  let id = 'monthly';
  if (offerId) {
    const offer = cfg.offers.find((o) => o.id === offerId && o.enabled && o.usd != null && o.usd > 0);
    if (!offer) return { ok: false as const, error: 'Offer not available for card' };
    usd = offer.usd as number;
    days = offer.durationDays;
    label = offer.label;
    id = offer.id;
  }
  if (!(usd > 0) || !(days > 0)) return { ok: false as const, error: 'Card price is not set up' };
  const baseUrl = (process.env.NEXTAUTH_URL ?? '').replace(/\/$/, '');
  if (!baseUrl) return { ok: false as const, error: 'Site URL is not configured' };
  const email = (user as { email?: string | null }).email ?? null;
  const session = await createPremiumCheckoutSession({ userId: user.id, email, offerId: id, label, usd, durationDays: days, baseUrl });
  return { ok: true as const, pending: false as const, url: session.url };
}

/** Mongo: missing isBanned must still count as not banned (false filter skips unset). */
const NOT_BANNED = { NOT: { isBanned: true } } as const;

export type LeaderboardSort = 'xp' | 'vp' | 'stats' | 'ranked';

export type LeaderboardRow = {
  id: string;
  username: string;
  avatarUrl: string;
  xpProgress: number;
  vpCurrency: number;
  currentRank: string;
  isVip: boolean;
  isPremium?: boolean;
  kp: number;
  role: string;
  reputation: number;
  wins: number;
  losses: number;
  kills: number;
  kd: number;
  rank: number;
  equippedFrameConfig: unknown | null;
  equippedNicknameConfig: unknown | null;
};

/**
 * Podium (top 3) + paginated rest (10/page starting at #4).
 * sort: xp | vp | stats (wins → kd → kills).
 */
export async function getLeaderboard(opts?: {
  sort?: LeaderboardSort;
  page?: number;
  pageSize?: number;
}) {
  const sort: LeaderboardSort = opts?.sort ?? 'xp';
  const page = Math.max(1, opts?.page ?? 1);
  const pageSize = Math.max(1, Math.min(50, opts?.pageSize ?? 10));

  const users = await prisma.user.findMany({
    where: NOT_BANNED,
    select: {
      id: true,
      username: true,
      avatarUrl: true,
      xpProgress: true,
      vpCurrency: true,
      currentRank: true,
      isVip: true,
      kp: true,
      premiumExpiresAt: true,
      role: true,
      reputation: true,
      ...PUBLIC_USER_COSMETIC_SELECT,
    },
  });

  const matchResults = await prisma.matchResult.findMany({
    select: { userId: true, role: true, outcome: true, mode: true, stats: true },
  });

  const statsByUser = new Map<
    string,
    { wins: number; losses: number; kills: number; deaths: number }
  >();
  for (const r of matchResults) {
    let s = statsByUser.get(r.userId);
    if (!s) {
      s = { wins: 0, losses: 0, kills: 0, deaths: 0 };
      statsByUser.set(r.userId, s);
    }
    if (r.outcome === 'win' || r.outcome === 'survived') s.wins += 1;
    if (r.outcome === 'loss' || r.outcome === 'eliminated') s.losses += 1;
    const st = r.stats as { kills?: number; deaths?: number } | null;
    if (typeof st?.kills === 'number') s.kills += st.kills;
    if (typeof st?.deaths === 'number') s.deaths += st.deaths;
  }

  const { isPremiumActive } = await import('@/lib/premium');
  const { getRankForKp, KP_DEFAULT } = await import('@/lib/kp');
  const { loadRankTiers } = await import('@/lib/rank-tiers-server');
  const tiers = await loadRankTiers();

  let rows: LeaderboardRow[] = users.map((u) => {
    const s = statsByUser.get(u.id) ?? { wins: 0, losses: 0, kills: 0, deaths: 0 };
    const kd =
      s.deaths > 0
        ? Math.round((s.kills / s.deaths) * 100) / 100
        : Math.round(s.kills * 100) / 100;
    const kp =
      typeof (u as { kp?: number }).kp === 'number' ? (u as { kp: number }).kp : KP_DEFAULT;
    const premium = isPremiumActive({
      isVip: u.isVip,
      premiumExpiresAt: (u as { premiumExpiresAt?: Date | null }).premiumExpiresAt,
    });
    return {
      id: u.id,
      username: u.username || 'Player',
      avatarUrl: u.avatarUrl || '',
      xpProgress: u.xpProgress ?? 0,
      vpCurrency: u.vpCurrency ?? 0,
      currentRank: premium ? getRankForKp(kp, tiers) : 'Go Premium',
      isVip: isVipActive(u),
      isPremium: premium,
      kp,
      role: u.role,
      reputation: u.reputation ?? 0,
      wins: s.wins,
      losses: s.losses,
      kills: s.kills,
      kd,
      rank: 0,
      equippedFrameConfig: u.equippedFrameConfig ?? null,
      equippedNicknameConfig: u.equippedNicknameConfig ?? null,
    };
  });

  if (sort === 'ranked') {
    // COD-style ranked board: Premium players by KP
    rows = rows.filter((r) => r.isPremium);
    rows.sort((a, b) => {
      if (b.kp !== a.kp) return b.kp - a.kp;
      return b.wins - a.wins;
    });
  } else {
    rows.sort((a, b) => {
      if (sort === 'vp') {
        if (b.vpCurrency !== a.vpCurrency) return b.vpCurrency - a.vpCurrency;
        return b.xpProgress - a.xpProgress;
      }
      if (sort === 'stats') {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.kd !== a.kd) return b.kd - a.kd;
        if (b.kills !== a.kills) return b.kills - a.kills;
        return b.xpProgress - a.xpProgress;
      }
      if (b.xpProgress !== a.xpProgress) return b.xpProgress - a.xpProgress;
      return b.vpCurrency - a.vpCurrency;
    });
  }

  rows.forEach((r, i) => {
    r.rank = i + 1;
  });

  const total = rows.length;
  const podium = rows.slice(0, 3);
  // Rest list: page 1 = ranks 4–13, page 2 = 14–23, ...
  const restStart = 3 + (page - 1) * pageSize;
  const rest = rows.slice(restStart, restStart + pageSize);
  const restTotal = Math.max(0, total - 3);
  const totalPages = Math.max(1, Math.ceil(restTotal / pageSize));

  return {
    sort,
    page,
    pageSize,
    total,
    totalPages,
    podium,
    rest,
  };
}

/** Public profile snippet for messaging / profile deep-links. */
export async function getUserBrief(userId: string) {
  const brief = await prisma.user.findFirst({
    where: { id: userId, ...NOT_BANNED },
    select: {
      id: true,
      username: true,
      avatarUrl: true,
      currentRank: true,
      xpProgress: true,
      isVip: true,
      role: true,
      ...PUBLIC_USER_COSMETIC_SELECT,
    },
  });
  return brief ? withActiveVip(brief) : null;
}

/** Presence window: hub polls every 30s — treat as online if seen within 2 minutes. */
const ONLINE_MS = 2 * 60 * 1000;

function withPresence<T extends { lastSeenAt?: Date | null }>(row: T) {
  const lastSeenAt = row.lastSeenAt ?? null;
  const isOnline = !!lastSeenAt && Date.now() - lastSeenAt.getTime() < ONLINE_MS;
  return { ...row, lastSeenAt, isOnline };
}

export async function getFriends() {
  const user = await requireSessionUser();
  const rows = await prisma.friendship.findMany({
    where: {
      OR: [{ userAId: user.id }, { userBId: user.id }],
      status: 'accepted',
    },
    include: {
      userA: {
        select: {
          id: true,
          username: true,
          avatarUrl: true,
          role: true,
          isVip: true,
          xpProgress: true,
          currentRank: true,
          lastSeenAt: true,
          ...PUBLIC_USER_COSMETIC_SELECT,
        },
      },
      userB: {
        select: {
          id: true,
          username: true,
          avatarUrl: true,
          role: true,
          isVip: true,
          xpProgress: true,
          currentRank: true,
          lastSeenAt: true,
          ...PUBLIC_USER_COSMETIC_SELECT,
        },
      },
    },
  });
  return rows.map((f) => withActiveVip(withPresence(f.userAId === user.id ? f.userB : f.userA)));
}

/** Map of otherUserId → friendship UI status for the current user. */
export async function getMyFriendshipMap() {
  const user = await requireSessionUser();
  const rows = await prisma.friendship.findMany({
    where: {
      OR: [{ userAId: user.id }, { userBId: user.id }],
    },
    select: { userAId: true, userBId: true, status: true },
  });
  const map: Record<string, 'friends' | 'pending_out' | 'pending_in'> = {};
  for (const r of rows) {
    const otherId = r.userAId === user.id ? r.userBId : r.userAId;
    if (r.status === 'accepted') map[otherId] = 'friends';
    else if (r.userAId === user.id) map[otherId] = 'pending_out';
    else map[otherId] = 'pending_in';
  }
  return map;
}

export async function getFriendRequests() {
  const user = await requireSessionUser();
  const rows = await prisma.friendship.findMany({
    where: { userBId: user.id, status: 'pending' },
    include: {
      userA: { select: PUBLIC_USER_CARD_SELECT },
    },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => ({ ...r, userA: withActiveVip(r.userA) }));
}

/** Outgoing pending friend requests (for UI “Pending” state). */
export async function getOutgoingFriendRequests() {
  const user = await requireSessionUser();
  return prisma.friendship.findMany({
    where: { userAId: user.id, status: 'pending' },
    select: { id: true, userBId: true },
  });
}

export async function sendFriendRequest(targetUserId: string) {
  const user = await requireSessionUser();
  if (user.id === targetUserId) {
    return { id: '', userAId: user.id, userBId: user.id, status: 'self' as const };
  }
  const existing = await prisma.friendship.findFirst({
    where: {
      OR: [
        { userAId: user.id, userBId: targetUserId },
        { userAId: targetUserId, userBId: user.id },
      ],
    },
  });
  if (existing) return existing;
  const friendship = await prisma.friendship.create({
    data: { userAId: user.id, userBId: targetUserId, status: 'pending' },
  });
  await prisma.notification.create({
    data: {
      userId: targetUserId,
      title: 'Friend request',
      body: `${user.username} sent you a friend request.`,
      type: 'friend',
    },
  });
  return friendship;
}

export async function respondFriendRequest(friendshipId: string, accept: boolean) {
  const user = await requireSessionUser();
  const friendship = await prisma.friendship.findUnique({ where: { id: friendshipId } });
  if (!friendship || friendship.userBId !== user.id) throw new Error('Request not found');
  if (!accept) {
    await prisma.friendship.delete({ where: { id: friendshipId } });
    return { ok: true };
  }
  const updated = await prisma.friendship.update({
    where: { id: friendshipId },
    data: { status: 'accepted' },
  });
  // Inbox (mail), not bell — requester learns via private message.
  await prisma.message.create({
    data: {
      senderId: user.id,
      receiverId: friendship.userAId,
      body: `${user.username} accepted your friend request.`,
    },
  });
  await processWebsiteAction(user.id, 'friends');
  await creditOtherPlayer(friendship.userAId, 'friends');
  return updated;
}

export async function removeFriend(friendUserId: string) {
  const user = await requireSessionUser();
  await prisma.friendship.deleteMany({
    where: {
      status: 'accepted',
      OR: [
        { userAId: user.id, userBId: friendUserId },
        { userAId: friendUserId, userBId: user.id },
      ],
    },
  });
  return { ok: true };
}

export async function getConversations() {
  const user = await requireSessionUser();
  const messages = await prisma.message.findMany({
    where: { OR: [{ senderId: user.id }, { receiverId: user.id }] },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      sender: { select: PUBLIC_USER_CARD_SELECT },
      receiver: { select: PUBLIC_USER_CARD_SELECT },
    },
  });

  const byPeer = new Map<
    string,
    {
      peer: {
        id: string;
        username: string;
        avatarUrl: string;
        role: string;
        isVip: boolean;
        vipExpiresAt: string | null;
        equippedFrameConfig: unknown | null;
        equippedNicknameConfig: unknown | null;
      };
      lastMessage: string;
      createdAt: Date;
      unread: number;
    }
  >();

  for (const msg of messages) {
    const peer = withActiveVip(msg.senderId === user.id ? msg.receiver : msg.sender);
    const existing = byPeer.get(peer.id);
    if (!existing) {
      byPeer.set(peer.id, {
        peer,
        lastMessage: msg.body,
        createdAt: msg.createdAt,
        unread:
          msg.receiverId === user.id && !msg.readAt ? 1 : 0,
      });
    } else if (msg.receiverId === user.id && !msg.readAt) {
      existing.unread += 1;
    }
  }

  return Array.from(byPeer.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );
}

export async function getThreadWith(peerId: string) {
  const user = await requireSessionUser();
  const messages = await prisma.message.findMany({
    where: {
      OR: [
        { senderId: user.id, receiverId: peerId },
        { senderId: peerId, receiverId: user.id },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  await prisma.message.updateMany({
    where: { senderId: peerId, receiverId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return messages;
}

export async function sendDirectMessage(receiverId: string, body: string) {
  const user = await requireSessionUser();
  const text = body.trim().slice(0, 2000);
  if (!text) throw new Error('Empty message');
  if (receiverId === user.id) throw new Error('Cannot message yourself');
  const message = await prisma.message.create({
    data: { senderId: user.id, receiverId, body: text },
  });
  // Private messages stay in the mail inbox only — not the bell.
  await processWebsiteAction(user.id, 'messages');
  return message;
}

export async function getUnreadMessageCount() {
  const user = await requireSessionUser();
  return prisma.message.count({
    where: { receiverId: user.id, readAt: null },
  });
}

/** Delete a single DM the current user sent or received. */
export async function deleteMessage(messageId: string) {
  const user = await requireSessionUser();
  const msg = await prisma.message.findUnique({ where: { id: messageId } });
  if (!msg || (msg.senderId !== user.id && msg.receiverId !== user.id)) {
    throw new Error('Message not found');
  }
  await prisma.message.delete({ where: { id: messageId } });
  return { ok: true as const };
}

/** Delete the whole conversation with a peer. */
export async function deleteConversation(peerId: string) {
  const user = await requireSessionUser();
  await prisma.message.deleteMany({
    where: {
      OR: [
        { senderId: user.id, receiverId: peerId },
        { senderId: peerId, receiverId: user.id },
      ],
    },
  });
  return { ok: true as const };
}

export async function getForumPosts(take = 30) {
  const posts = await prisma.forumPost.findMany({
    orderBy: { createdAt: 'desc' },
    take,
    include: {
      author: { select: PUBLIC_USER_CARD_SELECT },
      _count: { select: { replies: true } },
    },
  });
  return posts.map((p) => ({ ...p, author: withActiveVip(p.author) }));
}

export async function createForumPost(input: {
  title: string;
  body: string;
  category?: string;
}) {
  const user = await requireSessionUser();
  if (user.isMuted) throw new Error('You are muted and cannot post right now');
  const title = input.title.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 5000);
  if (!title || !body) throw new Error('Title and body required');
  const post = await prisma.forumPost.create({
    data: {
      authorId: user.id,
      title,
      body: body.slice(0, 12000),
      category: normalizeForumCategory(input.category),
    },
  });
  await processWebsiteAction(user.id, 'forum');
  await processWebsiteAction(user.id, 'daily_forum');
  return post;
}

export async function getForumReplies(postId: string) {
  const replies = await prisma.forumReply.findMany({
    where: { postId },
    orderBy: { createdAt: 'asc' },
    include: {
      author: { select: PUBLIC_USER_CARD_SELECT },
    },
  });
  return replies.map((r) => ({ ...r, author: withActiveVip(r.author) }));
}

export async function createForumReply(postId: string, body: string) {
  const user = await requireSessionUser();
  if (user.isMuted) throw new Error('You are muted and cannot post right now');
  const text = body.trim().slice(0, 2000);
  if (!text) throw new Error('Empty reply');
  const post = await prisma.forumPost.findUnique({ where: { id: postId } });
  if (!post) throw new Error('Thread not found');

  const reply = await prisma.forumReply.create({
    data: { postId, authorId: user.id, body: text },
  });
  if (post.authorId !== user.id) {
    await prisma.notification.create({
      data: {
        userId: post.authorId,
        title: 'New reply',
        body: `${user.username} replied to "${post.title}".`,
        type: 'forum',
      },
    });
  }
  await processWebsiteAction(user.id, 'forum_replies');
  await processWebsiteAction(user.id, 'daily_forum');
  return reply;
}

export async function getNewsPosts() {
  return prisma.newsPost.findMany({
    where: { published: true },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
}

/** Single published article for dashboard / community readers. */
export async function getNewsPost(id: string) {
  if (!id) return null;
  return prisma.newsPost.findFirst({
    where: { id, published: true },
  });
}

/** Staff: all news including drafts. */
export async function adminListNewsPosts() {
  await requireStaff();
  return prisma.newsPost.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}

export async function adminGetNewsPost(id: string) {
  await requireStaff();
  if (!id) return null;
  return prisma.newsPost.findUnique({ where: { id } });
}

export async function adminCreateNews(input: {
  title: string;
  summary: string;
  body: string;
  headerImageUrl?: string;
  published?: boolean;
}) {
  const staff = await requireStaff();
  const post = await prisma.newsPost.create({
    data: {
      title: input.title.trim().slice(0, 160),
      summary: input.summary.trim().slice(0, 400),
      body: input.body.trim().slice(0, 20000),
      headerImageUrl: input.headerImageUrl?.trim() || null,
      published: input.published !== false,
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'create_news',
    detail: `${post.published ? 'Published' : 'Draft'}: ${post.title}`,
  });
  return post;
}

export async function adminUpdateNews(
  id: string,
  input: {
    title: string;
    summary: string;
    body: string;
    headerImageUrl?: string | null;
    published?: boolean;
  }
) {
  const staff = await requireStaff();
  const existing = await prisma.newsPost.findUnique({ where: { id } });
  if (!existing) throw new Error('News post not found');

  const post = await prisma.newsPost.update({
    where: { id },
    data: {
      title: input.title.trim().slice(0, 160),
      summary: input.summary.trim().slice(0, 400),
      body: input.body.trim().slice(0, 20000),
      headerImageUrl:
        input.headerImageUrl === undefined
          ? undefined
          : input.headerImageUrl?.trim() || null,
      published: typeof input.published === 'boolean' ? input.published : undefined,
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'update_news',
    detail: post.title,
  });
  return post;
}

export async function adminDeleteNews(id: string) {
  const staff = await requireStaff();
  const existing = await prisma.newsPost.findUnique({ where: { id } });
  if (!existing) throw new Error('News post not found');
  await prisma.newsPost.delete({ where: { id } });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'delete_news',
    detail: existing.title,
  });
  return { ok: true as const };
}

export async function getGuides() {
  return prisma.guide.findMany({
    where: { published: true },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}

export async function createSupportTicket(input: {
  subject: string;
  category: string;
  body: string;
}) {
  const user = await requireSessionUser();
  const ticket = await prisma.supportTicket.create({
    data: {
      userId: user.id,
      subject: input.subject.trim().slice(0, 120),
      category: input.category.trim().slice(0, 40),
      body: input.body.trim().slice(0, 5000),
    },
  });
  await prisma.notification.create({
    data: {
      userId: user.id,
      title: 'Support ticket opened',
      body: `We received “${ticket.subject}”. Staff will reply soon.`,
      type: 'support',
    },
  });
  await processWebsiteAction(user.id, 'support_tickets');
  return ticket;
}

export async function getMySupportTickets() {
  const user = await requireSessionUser();
  return prisma.supportTicket.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
  });
}

/** Bell inbox — system alerts only (not DMs / mass mail / admin awards). */
const BELL_EXCLUDED_TYPES = ['message', 'announcement'] as const;

export async function getNotifications() {
  const user = await requireSessionUser();
  return prisma.notification.findMany({
    where: {
      userId: user.id,
      NOT: { type: { in: [...BELL_EXCLUDED_TYPES] } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}

export async function markAllNotificationsRead() {
  const user = await requireSessionUser();
  await prisma.notification.updateMany({
    where: {
      userId: user.id,
      isRead: false,
      NOT: { type: { in: [...BELL_EXCLUDED_TYPES] } },
    },
    data: { isRead: true },
  });
  return { ok: true };
}

export async function markNotificationRead(notificationId: string) {
  const user = await requireSessionUser();
  await prisma.notification.updateMany({
    where: { id: notificationId, userId: user.id },
    data: { isRead: true },
  });
  return { ok: true as const };
}

export async function deleteNotification(notificationId: string) {
  const user = await requireSessionUser();
  await prisma.notification.deleteMany({
    where: { id: notificationId, userId: user.id },
  });
  return { ok: true as const };
}

export async function deleteAllNotifications() {
  const user = await requireSessionUser();
  await prisma.notification.deleteMany({
    where: {
      userId: user.id,
      NOT: { type: { in: [...BELL_EXCLUDED_TYPES] } },
    },
  });
  return { ok: true as const };
}

/** Items that stack (quantity++) instead of creating a new inventory row
 *  when the player already owns one — anything without a unique equip slot
 *  or per-item cosmetic config (boosts, consumable perks, emotes, etc). */
function isStackableCategory(item: { cosmeticSlot: string | null; bannerConfig: unknown; cosmeticConfig: unknown }) {
  // Boosters carry a config but are consumables, so they stack like plain items.
  const cfg = item.cosmeticConfig as { kind?: unknown } | null;
  if (!item.cosmeticSlot && !item.bannerConfig && cfg && typeof cfg.kind === 'string') return true;
  return !item.cosmeticSlot && !item.bannerConfig && !item.cosmeticConfig;
}

export async function purchaseStoreItem(itemId: string) {
  const user = await requireSessionUser();
  const item = await prisma.storeItem.findUnique({ where: { id: itemId } });
  if (!item || !item.isAvailable) throw new Error('Item unavailable');

  if (item.itemCategory === 'slot_pack') {
    throw new Error('Use purchaseSlotPack() for slot packs');
  }

  if (item.unlockType === 'vip_perk') {
    return { ok: false as const, error: 'This item is included automatically with VIP.' };
  }
  if (item.unlockType === 'vip_shop') {
    const { isVipActive } = await import('@/lib/vip');
    if (!isVipActive(user)) return { ok: false as const, error: 'VIP members only — get VIP to buy this item.' };
  }

  // Earned items (event / mission / achievement / badge rewards) are not buyable.
  if (item.unlockType && item.unlockType !== 'purchase' && item.unlockType !== 'vip_shop') {
    const label =
      item.unlockType === 'event'
        ? 'an event reward'
        : item.unlockType === 'mission'
          ? 'a mission reward'
          : item.unlockType === 'achievement'
            ? 'an achievement reward'
            : 'a badge reward';
    return {
      ok: false as const,
      error: `This item is ${label}${item.unlockRef ? ` — ${item.unlockRef}` : ''}. It can't be purchased.`,
    };
  }

  // Skins / cosmetics are one-copy — don't let players buy duplicates.
  const stackable = isStackableCategory(item);
  const existing = await prisma.inventoryItem.findFirst({
    where: { userId: user.id, itemSku: item.itemSku },
  });
  if (existing && !stackable) {
    return { ok: false as const, error: 'You already own this item' };
  }

  // Buying a fresh (non-stacking) row needs a free inventory slot; adding
  // to an existing stack does not.
  if (!existing) {
    const [freshUser, rowCount] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { xpProgress: true, extraInventorySlots: true },
      }),
      prisma.inventoryItem.count({ where: { userId: user.id, isEquipped: false } }),
    ]);
    const level = getLevelFromXp(freshUser?.xpProgress ?? user.xpProgress);
    const cap = getInventorySlotCap(level, freshUser?.extraInventorySlots ?? user.extraInventorySlots);
    if (rowCount >= cap) {
      return {
        ok: false as const,
        error: `Inventory full (${rowCount}/${cap} slots). Sell/delete items, level up, or buy more slots.`,
      };
    }
  }

  const { getEffectiveVpPrice } = await import('@/lib/shop-catalog');
  const price = getEffectiveVpPrice(item);

  if (price > 0) {
    const paid = await prisma.user.updateMany({
      where: { id: user.id, vpCurrency: { gte: price } },
      data: { vpCurrency: { decrement: price } },
    });
    if (paid.count === 0) return { ok: false as const, error: 'Not enough VP' };
  }

  try {
    await prisma.purchase.create({
      data: {
        userId: user.id,
        itemSku: item.itemSku,
        itemName: item.itemName,
        vpSpent: price,
      },
    });
    if (existing && stackable) {
      // Stack onto the existing row instead of adding a new one.
      await prisma.inventoryItem.update({
        where: { id: existing.id },
        data: { quantity: { increment: 1 } },
      });
    } else {
      // Snapshot cosmetic data onto a personal inventory copy so later admin
      // edits to the shop catalog never retroactively change owned items.
      await prisma.inventoryItem.create({
        data: {
          userId: user.id,
          itemSku: item.itemSku,
          itemName: item.itemName,
          itemCategory: item.itemCategory,
          cosmeticSlot: item.cosmeticSlot ?? null,
          bannerConfig: item.bannerConfig ?? undefined,
          cosmeticConfig: item.cosmeticConfig ?? undefined,
          imageUrl: item.imageUrl ?? null,
          vpValue: price,
        },
      });
    }
  } catch (err) {
    // Best-effort refund if inventory/purchase write fails after debit.
    if (price > 0) {
      try {
        await prisma.user.update({
          where: { id: user.id },
          data: { vpCurrency: { increment: price } },
        });
      } catch {
        // ignore refund failure
      }
    }
    throw err;
  }

  await prisma.storeItem.update({
    where: { id: item.id },
    data: { purchaseCount: { increment: 1 } },
  });
  await prisma.notification.create({
    data: {
      userId: user.id,
      title: 'Purchase complete',
      body: `Bought ${item.itemName} for ${price} VP.`,
      type: 'store',
    },
  });
  await processWebsiteAction(user.id, 'purchases');
  if (item.cosmeticSlot) {
    await processWebsiteAction(user.id, 'cosmetic_owned');
    if (item.cosmeticSlot === 'banner') {
      await processWebsiteAction(user.id, 'banner_owned');
    } else if (item.cosmeticSlot === 'frame') {
      await processWebsiteAction(user.id, 'frame_owned');
    } else if (item.cosmeticSlot === 'nickname') {
      await processWebsiteAction(user.id, 'nickname_owned');
    } else if (item.cosmeticSlot.startsWith('skin')) {
      await processWebsiteAction(user.id, 'skins_owned');
      if (item.cosmeticSlot.startsWith('skin_weapon')) {
        await processWebsiteAction(user.id, 'weapon_skins_owned');
      } else if (item.cosmeticSlot.startsWith('skin_')) {
        await processWebsiteAction(user.id, `${item.cosmeticSlot as `skin_${string}`}_owned`);
      }
    }
  }
  return { ok: true as const, price };
}

/** Buys a "slot_pack" StoreItem — grants extra inventory slots directly on
 *  the user record instead of creating an InventoryItem (so the pack itself
 *  never occupies a slot, and is never subject to the slot cap). */
export async function purchaseSlotPack(itemId: string) {
  const user = await requireSessionUser();
  const item = await prisma.storeItem.findUnique({ where: { id: itemId } });
  if (!item || !item.isAvailable) throw new Error('Item unavailable');
  if (item.itemCategory !== 'slot_pack') throw new Error('Not a slot pack');
  const amount = Math.max(1, Math.floor(item.slotAmount ?? 0));
  if (amount <= 0) throw new Error('This slot pack has no configured slot amount');

  const { getEffectiveVpPrice } = await import('@/lib/shop-catalog');
  const price = getEffectiveVpPrice(item);

  if (price > 0) {
    const paid = await prisma.user.updateMany({
      where: { id: user.id, vpCurrency: { gte: price } },
      data: { vpCurrency: { decrement: price } },
    });
    if (paid.count === 0) return { ok: false as const, error: 'Not enough VP' };
  }

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: { extraInventorySlots: { increment: amount } },
    });
    await prisma.purchase.create({
      data: {
        userId: user.id,
        itemSku: item.itemSku,
        itemName: item.itemName,
        vpSpent: price,
      },
    });
  } catch (err) {
    if (price > 0) {
      try {
        await prisma.user.update({
          where: { id: user.id },
          data: { vpCurrency: { increment: price } },
        });
      } catch {
        /* ignore refund failure */
      }
    }
    throw err;
  }

  await prisma.storeItem.update({
    where: { id: item.id },
    data: { purchaseCount: { increment: 1 } },
  });
  await prisma.notification.create({
    data: {
      userId: user.id,
      title: 'Inventory expanded',
      body: `+${amount} inventory slots from ${item.itemName}.`,
      type: 'store',
    },
  });
  return { ok: true as const, price, slotsAdded: amount };
}

/** Put selected catalog items on a timed fire sale. */
export async function adminSetFireSale(input: {
  itemIds: string[];
  percent: number;
  durationHours: number;
}) {
  const staff = await requireStaff();
  const percent = Math.min(90, Math.max(1, Math.round(input.percent)));
  const hours = Math.min(24 * 30, Math.max(1, Math.round(input.durationHours)));
  const ids = [...new Set(input.itemIds.filter(Boolean))];
  if (ids.length === 0) throw new Error('Select at least one item');

  const ends = new Date(Date.now() + hours * 60 * 60 * 1000);
  await prisma.storeItem.updateMany({
    where: { id: { in: ids } },
    data: { fireSalePercent: percent, fireSaleEndsAt: ends },
  });

  try {
    const { writeAuditLog } = await import('@/lib/audit');
    await writeAuditLog({
      actorId: staff.id,
      actorUsername: staff.username,
      action: 'fire_sale',
      detail: `${ids.length} items · -${percent}% · ${hours}h`,
    });
  } catch {
    // ignore
  }

  return { ok: true as const, endsAt: ends, percent, count: ids.length };
}

export async function adminClearFireSale(itemIds?: string[]) {
  await requireStaff();
  const where =
    itemIds && itemIds.length > 0 ? { id: { in: itemIds } } : { fireSalePercent: { gt: 0 } };
  const result = await prisma.storeItem.updateMany({
    where,
    data: { fireSalePercent: 0, fireSaleEndsAt: null },
  });
  return { ok: true as const, count: result.count };
}

// --- Inventory (owned cosmetics / items) ---

export async function getMyInventory() {
  const user = await requireSessionUser();
  try {
    const { syncVipPerkItems } = await import('@/lib/vip-perks');
    await syncVipPerkItems(user.id, user);
  } catch {
    /* best-effort VIP perk grant */
  }
  return prisma.inventoryItem.findMany({
    where: { userId: user.id },
    orderBy: [{ isEquipped: 'desc' }, { acquiredAt: 'desc' }],
  });
}

/** Slot usage summary for the inventory drawer header / purchase gating. */
export async function getMyInventorySlots() {
  const user = await requireSessionUser();
  // Worn items do not take up backpack space.
  const rowCount = await prisma.inventoryItem.count({ where: { userId: user.id, isEquipped: false } });
  const level = getLevelFromXp(user.xpProgress);
  const cap = getInventorySlotCap(level, user.extraInventorySlots);
  return {
    used: rowCount,
    cap,
    level,
    extraSlots: user.extraInventorySlots,
  };
}


/** Flatten equipped shop skins for the local match avatar. */
export async function getMyEquippedSkinAttachments(): Promise<SkinAttachment[]> {
  const user = await requireSessionUser();
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { equippedSkins: true },
  });
  const map =
    row?.equippedSkins && typeof row.equippedSkins === 'object'
      ? (row.equippedSkins as Record<string, unknown>)
      : null;
  return flattenEquippedSkinsMap(map);
}

/**
 * Finishes equipped before the per-type slots existed sit in 'skin_weapon',
 * where equipping a held weapon would knock them off. Move them to their type.
 */
async function migrateLegacyFinishes(userId: string) {
  const legacy = await prisma.inventoryItem.findMany({
    where: { userId, isEquipped: true, cosmeticSlot: 'skin_weapon' },
    select: { id: true, cosmeticSlot: true, cosmeticConfig: true },
  });
  const finishes = legacy.flatMap((item) => {
    const weaponClass = finishClassOfItem(item);
    return weaponClass ? [{ item, slot: weaponSkinSlot(weaponClass) }] : [];
  });
  if (!finishes.length) return;
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { equippedSkins: true },
  });
  const map =
    row?.equippedSkins && typeof row.equippedSkins === 'object'
      ? { ...(row.equippedSkins as Record<string, unknown>) }
      : {};
  for (const { item, slot } of finishes) {
    await prisma.inventoryItem.update({ where: { id: item.id }, data: { cosmeticSlot: slot } });
    map[slot] = item.cosmeticConfig;
  }
  if (finishClassOfItem({ cosmeticSlot: 'skin_weapon', cosmeticConfig: map.skin_weapon })) {
    delete map.skin_weapon;
  }
  await prisma.user.update({
    where: { id: userId },
    data: { equippedSkins: map as Prisma.InputJsonValue },
  });
}

/** One finish per weapon type; every type can be worn at the same time. */
async function equipWeaponFinish(
  userId: string,
  item: { id: string; itemName: string; cosmeticConfig: unknown },
  weaponClass: WeaponSkinClass
) {
  const targetSlot = weaponSkinSlot(weaponClass);
  const equipped = await prisma.inventoryItem.findMany({
    where: { userId, isEquipped: true, cosmeticSlot: { startsWith: 'skin_weapon' } },
    select: { id: true, cosmeticSlot: true, cosmeticConfig: true },
  });
  const replaced = equipped.filter(
    (o) => o.id !== item.id && finishClassOfItem(o) === weaponClass
  );
  if (replaced.length) {
    await prisma.inventoryItem.updateMany({
      where: { id: { in: replaced.map((o) => o.id) } },
      data: { isEquipped: false },
    });
  }
  await prisma.inventoryItem.update({
    where: { id: item.id },
    data: { isEquipped: true, cosmeticSlot: targetSlot },
  });
  const prev = await prisma.user.findUnique({
    where: { id: userId },
    select: { equippedSkins: true },
  });
  const map =
    prev?.equippedSkins && typeof prev.equippedSkins === 'object'
      ? { ...(prev.equippedSkins as Record<string, unknown>) }
      : {};
  for (const key of Object.keys(map)) {
    if (finishClassOfItem({ cosmeticSlot: key, cosmeticConfig: map[key] }) === weaponClass) {
      delete map[key];
    }
  }
  map[targetSlot] = item.cosmeticConfig ?? { itemName: item.itemName };
  await prisma.user.update({
    where: { id: userId },
    data: {
      equippedSkins: map as Prisma.InputJsonValue,
      cosmeticEquipCount: { increment: 1 },
    },
  });
  await processWebsiteAction(userId, 'cosmetics_equipped');
}

/** Equips a cosmetic (banner / frame / nickname / skin), unequipping clashes when confirmed. */
export async function equipInventoryItem(
  inventoryItemId: string,
  opts?: { confirmClearClashes?: boolean }
) {
  const user = await requireSessionUser();
  const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
  if (!item || item.userId !== user.id) throw new Error('Item not found');
  if (!item.cosmeticSlot) throw new Error('This item cannot be equipped');

  const finishClass = finishClassOfItem(item);
  if (finishClass) {
    await equipWeaponFinish(user.id, item, finishClass);
    return { ok: true as const };
  }

  if (isSkinCosmeticSlot(item.cosmeticSlot)) {
    const {
      previewSkinEquipClash,
      allSkinSlotsExcept,
      resolveSkinEquipKind,
      cosmeticSlotForKind,
    } = await import('@/lib/skin-equip-rules');

    await migrateLegacyFinishes(user.id);
    const owned = await prisma.inventoryItem.findMany({
      where: { userId: user.id, isEquipped: true },
      select: {
        id: true,
        itemName: true,
        itemSku: true,
        cosmeticSlot: true,
        cosmeticConfig: true,
        isEquipped: true,
      },
    });
    const clash = previewSkinEquipClash(
      {
        id: item.id,
        itemName: item.itemName,
        itemSku: item.itemSku,
        cosmeticSlot: item.cosmeticSlot,
        cosmeticConfig: item.cosmeticConfig,
      },
      owned
    );

    const kind = resolveSkinEquipKind({
      itemName: item.itemName,
      itemSku: item.itemSku,
      cosmeticSlot: item.cosmeticSlot,
      cosmeticConfig: item.cosmeticConfig,
    });
    const targetSlot = (kind ? cosmeticSlotForKind(kind) : null) || item.cosmeticSlot;

    // Real conflicts (helmet vs glasses, fullbody vs layers, hat vs hair…) need confirm.
    const needsConfirm =
      clash.reasons.length > 0 ||
      clash.slotsToClear.length > 0 ||
      (clash.fullBodyExclusive &&
        owned.some(
          (o) =>
            o.id !== item.id &&
            o.cosmeticSlot &&
            isSkinCosmeticSlot(o.cosmeticSlot) &&
            !finishClassOfItem(o)
        ));

    if (needsConfirm && !opts?.confirmClearClashes) {
      return {
        ok: false as const,
        needsConfirm: true as const,
        slotsToClear:
          clash.fullBodyExclusive || kind === 'fullbody'
            ? allSkinSlotsExcept(targetSlot)
            : clash.slotsToClear,
        itemIdsToUnequip: clash.itemIdsToUnequip,
        reasons: clash.reasons.length
          ? clash.reasons
          : ['Conflicting skins must be unequipped first'],
      };
    }

    const wipeAllOtherSkins = Boolean(
      needsConfirm && (clash.fullBodyExclusive || kind === 'fullbody')
    );
    const slotsToWipe = new Set<string>([
      ...clash.silentSlotsToClear,
      ...(needsConfirm
        ? wipeAllOtherSkins
          ? allSkinSlotsExcept(targetSlot)
          : clash.slotsToClear
        : []),
      targetSlot,
    ]);
    if (item.cosmeticSlot) slotsToWipe.add(item.cosmeticSlot);

    if (wipeAllOtherSkins) {
      // Full-body is exclusive — clear every other equipped skin_* row.
      // Weapon finishes stay on: they aren't part of the body.
      await prisma.inventoryItem.updateMany({
        where: {
          userId: user.id,
          isEquipped: true,
          id: { in: owned.filter((o) => o.id !== item.id && !finishClassOfItem(o)).map((o) => o.id) },
          cosmeticSlot: { startsWith: 'skin_' },
        },
        data: { isEquipped: false },
      });
    } else if (slotsToWipe.size) {
      await prisma.inventoryItem.updateMany({
        where: {
          userId: user.id,
          isEquipped: true,
          OR: [
            { cosmeticSlot: { in: Array.from(slotsToWipe) } },
            ...(clash.itemIdsToUnequip.length
              ? [{ id: { in: clash.itemIdsToUnequip } }]
              : []),
          ],
        },
        data: { isEquipped: false },
      });
    }

    await prisma.inventoryItem.update({
      where: { id: item.id },
      data: { isEquipped: true, cosmeticSlot: targetSlot },
    });

    const prev = await prisma.user.findUnique({
      where: { id: user.id },
      select: { equippedSkins: true },
    });
    const map =
      prev?.equippedSkins && typeof prev.equippedSkins === 'object'
        ? { ...(prev.equippedSkins as Record<string, unknown>) }
        : {};
    if (wipeAllOtherSkins) {
      for (const key of Object.keys(map)) {
        if (
          isSkinCosmeticSlot(key) &&
          key !== targetSlot &&
          !finishClassOfItem({ cosmeticSlot: key, cosmeticConfig: map[key] })
        ) {
          delete map[key];
        }
      }
    } else {
      for (const s of slotsToWipe) delete map[s];
    }
    map[targetSlot] = item.cosmeticConfig ?? { itemName: item.itemName };
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedSkins: map as Prisma.InputJsonValue,
        cosmeticEquipCount: { increment: 1 },
      },
    });
    await processWebsiteAction(user.id, 'cosmetics_equipped');
    return { ok: true as const };
  }

  await prisma.inventoryItem.updateMany({
    where: { userId: user.id, cosmeticSlot: item.cosmeticSlot, isEquipped: true },
    data: { isEquipped: false },
  });
  await prisma.inventoryItem.update({
    where: { id: item.id },
    data: { isEquipped: true },
  });

  if (item.cosmeticSlot === 'banner') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedBannerItemName: item.itemName,
        equippedBannerImageUrl: item.imageUrl ?? null,
        equippedBannerConfig: item.bannerConfig ?? undefined,
        cosmeticEquipCount: { increment: 1 },
      },
    });
  } else if (item.cosmeticSlot === 'frame') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedFrameItemName: item.itemName,
        equippedFrameConfig: item.cosmeticConfig ?? undefined,
        cosmeticEquipCount: { increment: 1 },
      },
    });
  } else if (item.cosmeticSlot === 'nickname') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedNicknameItemName: item.itemName,
        equippedNicknameConfig: item.cosmeticConfig ?? undefined,
        cosmeticEquipCount: { increment: 1 },
      },
    });
  } else if (item.cosmeticSlot === 'emote') {
    // Signature emote: shown on the profile and hover card.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedEmoteItemName: item.itemName,
        equippedEmoteConfig: item.cosmeticConfig ?? undefined,
        cosmeticEquipCount: { increment: 1 },
      },
    });
  } else {
    await prisma.user.update({
      where: { id: user.id },
      data: { cosmeticEquipCount: { increment: 1 } },
    });
  }
  await processWebsiteAction(user.id, 'cosmetics_equipped');
  return { ok: true as const };
}

export async function unequipCosmeticSlot(cosmeticSlot: string) {
  const user = await requireSessionUser();
  await prisma.inventoryItem.updateMany({
    where: { userId: user.id, cosmeticSlot, isEquipped: true },
    data: { isEquipped: false },
  });
  if (cosmeticSlot === 'banner') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedBannerItemName: null,
        equippedBannerImageUrl: null,
        equippedBannerConfig: null,
      },
    });
  } else if (cosmeticSlot === 'frame') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedFrameItemName: null,
        equippedFrameConfig: null,
      },
    });
  } else if (cosmeticSlot === 'nickname') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        equippedNicknameItemName: null,
        equippedNicknameConfig: null,
      },
    });
  } else if (cosmeticSlot === 'emote') {
    await prisma.user.update({
      where: { id: user.id },
      data: { equippedEmoteItemName: null, equippedEmoteConfig: null },
    });
  } else if (isSkinCosmeticSlot(cosmeticSlot)) {
    const prev = await prisma.user.findUnique({
      where: { id: user.id },
      select: { equippedSkins: true },
    });
    const map =
      prev?.equippedSkins && typeof prev.equippedSkins === 'object'
        ? { ...(prev.equippedSkins as Record<string, unknown>) }
        : {};
    delete map[cosmeticSlot];
    await prisma.user.update({
      where: { id: user.id },
      data: { equippedSkins: map as Prisma.InputJsonValue },
    });
  }
  return { ok: true as const };
}

async function clearEquippedSnapshot(
  userId: string,
  slot: string | null | undefined
) {
  if (slot === 'banner') {
    await prisma.user.update({
      where: { id: userId },
      data: {
        equippedBannerItemName: null,
        equippedBannerImageUrl: null,
        equippedBannerConfig: null,
      },
    });
  } else if (slot === 'frame') {
    await prisma.user.update({
      where: { id: userId },
      data: { equippedFrameItemName: null, equippedFrameConfig: null },
    });
  } else if (slot === 'nickname') {
    await prisma.user.update({
      where: { id: userId },
      data: { equippedNicknameItemName: null, equippedNicknameConfig: null },
    });
  } else if (slot === 'emote') {
    await prisma.user.update({
      where: { id: userId },
      data: { equippedEmoteItemName: null, equippedEmoteConfig: null },
    });
  } else if (slot && isSkinCosmeticSlot(slot)) {
    const prev = await prisma.user.findUnique({
      where: { id: userId },
      select: { equippedSkins: true },
    });
    const map =
      prev?.equippedSkins && typeof prev.equippedSkins === 'object'
        ? { ...(prev.equippedSkins as Record<string, unknown>) }
        : {};
    delete map[slot];
    await prisma.user.update({
      where: { id: userId },
      data: { equippedSkins: map as Prisma.InputJsonValue },
    });
  }
}

/** Sells an owned item back for a fraction of its original VP price.
 *  `count` sells that many copies out of a stacked row (default: all of
 *  them). The row is only deleted once its quantity reaches zero. */
export async function resellInventoryItem(inventoryItemId: string, count?: number) {
  const user = await requireSessionUser();
  const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
  if (!item || item.userId !== user.id) throw new Error('Item not found');
  if (item.isFavorite) throw new Error('This is a favourite. Remove the star first.');

  const ownedQty = Math.max(1, item.quantity ?? 1);
  const sellQty = Math.max(1, Math.min(ownedQty, Math.floor(count ?? ownedQty)));

  const { getSiteSettings } = await import('@/lib/progression-actions');
  const { parseInventoryConfig } = await import('@/lib/inventory-config');
  const settings = await getSiteSettings();
  const invCfg = parseInventoryConfig(
    (settings as { inventoryConfigJson?: string }).inventoryConfigJson ?? '{}'
  );
  const refund = Math.floor(item.vpValue * invCfg.resellRate) * sellQty;
  const remaining = ownedQty - sellQty;

  // Claim the row exactly as read: two requests at once must not both be paid.
  await prisma.$transaction(async (tx) => {
    const where = { id: item.id, userId: user.id, quantity: item.quantity };
    const claimed =
      remaining > 0
        ? await tx.inventoryItem.updateMany({ where, data: { quantity: remaining } })
        : await tx.inventoryItem.deleteMany({ where });
    if (claimed.count !== 1) throw new Error('That item just changed. Please try again.');
    await tx.user.update({
      where: { id: user.id },
      data: {
        vpCurrency: { increment: refund },
        ...(item.cosmeticSlot
          ? { cosmeticResellCount: { increment: 1 } }
          : {}),
      },
    });
  });

  if (remaining <= 0 && item.isEquipped) {
    await clearEquippedSnapshot(user.id, item.cosmeticSlot);
  }
  if (item.cosmeticSlot) {
    await processWebsiteAction(user.id, 'cosmetics_resold');
    await processWebsiteAction(user.id, 'cosmetic_owned');
  }
  return { ok: true as const, refund, soldCount: sellQty, remaining };
}

/** Permanently discards an owned item with no refund (inventory cleanup).
 *  `count` removes that many copies out of a stacked row (default: all). */
export async function deleteInventoryItem(inventoryItemId: string, count?: number) {
  const user = await requireSessionUser();
  const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
  if (!item || item.userId !== user.id) throw new Error('Item not found');
  if (item.isFavorite) throw new Error('This is a favourite. Remove the star first.');

  const ownedQty = Math.max(1, item.quantity ?? 1);
  const removeQty = Math.max(1, Math.min(ownedQty, Math.floor(count ?? ownedQty)));
  const remaining = ownedQty - removeQty;

  if (remaining > 0) {
    await prisma.inventoryItem.update({
      where: { id: item.id },
      data: { quantity: remaining },
    });
  } else {
    await prisma.inventoryItem.delete({ where: { id: item.id } });
  }

  if (remaining <= 0 && item.isEquipped) {
    await clearEquippedSnapshot(user.id, item.cosmeticSlot);
  }
  if (item.cosmeticSlot) {
    await prisma.user.update({
      where: { id: user.id },
      data: { cosmeticDeleteCount: { increment: 1 } },
    });
    await processWebsiteAction(user.id, 'cosmetics_deleted');
    await processWebsiteAction(user.id, 'cosmetic_owned');
  }
  return { ok: true as const, removedCount: removeQty, remaining };
}

// --- Reputation (+rep / -rep) ---

// --- Reputation (+rep / -rep) — one permanent vote per player ---

export async function voteReputation(targetUserId: string, value: 1 | -1) {
  const user = await requireSessionUser();
  if (user.id === targetUserId) throw new Error('Cannot rep yourself');

  const existing = await prisma.reputationVote.findUnique({
    where: { voterId_targetId: { voterId: user.id, targetId: targetUserId } },
  });

  if (existing) {
    throw new Error('You already submitted reputation for this player');
  }

  await prisma.reputationVote.create({
    data: { voterId: user.id, targetId: targetUserId, value },
  });

  // Recompute from all votes so the visible total never drifts
  const reputation = await syncUserReputation(targetUserId);

  await creditOtherPlayer(targetUserId, 'reputation');

  return {
    ok: true as const,
    reputation,
    myVote: value as 1 | -1,
  };
}

/** Sum ReputationVote rows onto User.reputation (source of truth). */
async function syncUserReputation(targetUserId: string): Promise<number> {
  const votes = await prisma.reputationVote.findMany({
    where: { targetId: targetUserId },
    select: { value: true },
  });
  const reputation = votes.reduce((sum, v) => sum + v.value, 0);
  await prisma.user.update({
    where: { id: targetUserId },
    data: { reputation },
  });
  return reputation;
}

export async function getMyReputationVote(targetUserId: string) {
  const user = await requireSessionUser();
  const vote = await prisma.reputationVote.findUnique({
    where: { voterId_targetId: { voterId: user.id, targetId: targetUserId } },
  });
  return vote?.value ?? 0;
}

// --- Admin / moderator ---

export async function adminListUsers(take = 50) {
  await requireStaff();
  const rows = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      id: true,
      steamId: true,
      username: true,
      avatarUrl: true,
      role: true,
      isVip: true,
      vipExpiresAt: true,
      isBanned: true,
      isMuted: true,
      vpCurrency: true,
      xpProgress: true,
      email: true,
      createdAt: true,
    },
  });
  // Admins keep the RAW isVip flag (to spot drift) plus the computed `vipActive`.
  return rows.map((r) => ({ ...r, vipActive: isVipActive(r) }));
}

/** Adjust VP (+ give / − take). Floor at 0. Admin-only. */
export async function adminAdjustVp(userId: string, delta: number) {
  const staff = await requireAdmin();
  const amount = Math.trunc(delta);
  if (!amount) throw new Error('Amount required');
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) throw new Error('User not found');
  const next = Math.max(0, target.vpCurrency + amount);
  await prisma.user.update({
    where: { id: userId },
    data: { vpCurrency: next },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: amount > 0 ? 'award_vp' : 'remove_vp',
    targetUserId: userId,
    targetUsername: target.username,
    detail: `${amount > 0 ? '+' : ''}${amount} VP → ${next}`,
  });
  if (amount > 0) {
    // Awards go to the mail inbox only.
    await prisma.message.create({
      data: {
        senderId: staff.id,
        receiverId: userId,
        body: `🎁 ${staff.username} awarded you +${amount} VP from the admin panel.`,
      },
    });
  } else {
    // Deductions are system alerts (bell).
    await prisma.notification.create({
      data: {
        userId,
        title: 'VP adjusted',
        body: `${staff.username} removed ${Math.abs(amount)} VP from your balance.`,
        type: 'admin',
      },
    });
  }
  return { ok: true as const, vpCurrency: next };
}

/** Full admin view of a player: inventory, purchases, badges, missions. */
export async function adminGetUserDetail(userId: string) {
  await requireStaff();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      steamId: true,
      username: true,
      avatarUrl: true,
      role: true,
      isVip: true,
      vipExpiresAt: true,
      premiumExpiresAt: true,
      isBanned: true,
      isMuted: true,
      vpCurrency: true,
      xpProgress: true,
      currentRank: true,
      email: true,
      createdAt: true,
      loginStreak: true,
      reputation: true,
      gameXp: true,
      gameSkillPoints: true,
      gameAbilities: true,
    },
  });
  if (!user) throw new Error('User not found');
  const [inventory, purchases, badges, achievements, missions] =
    await Promise.all([
      prisma.inventoryItem.findMany({
        where: { userId },
        orderBy: { acquiredAt: 'desc' },
        take: 80,
      }),
      prisma.purchase.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.userBadge.findMany({
        where: { userId },
        include: { badge: true },
        orderBy: { earnedAt: 'desc' },
      }),
      prisma.userAchievement.findMany({
        where: { userId },
        include: { achievement: true },
        orderBy: { unlockedAt: 'desc' },
        take: 40,
      }),
      prisma.activeMission.findMany({
        where: { userId },
        orderBy: [{ isCompleted: 'asc' }, { rewardXp: 'desc' }],
        take: 80,
      }),
    ]);
  return {
    user: { ...user, vipActive: isVipActive(user) },
    inventory,
    purchases,
    badges,
    achievements,
    missions,
  };
}

/** Site-wide mass message — lands in the mail inbox (not the bell). */
export async function adminBroadcastAnnouncement(input: {
  title: string;
  body: string;
  /** @deprecated Mass mail always goes to Messages; kept for call-site compat. */
  alsoDm?: boolean;
}) {
  const staff = await requireStaff();
  const title = input.title.trim().slice(0, 120);
  const body = input.body.trim().slice(0, 2000);
  if (!title || !body) throw new Error('Title and body required');

  const users = await prisma.user.findMany({
    where: { NOT: { isBanned: true } },
    select: { id: true },
  });

  const chunk = 50;
  for (let i = 0; i < users.length; i += chunk) {
    const slice = users.slice(i, i + chunk);
    await prisma.message.createMany({
      data: slice
        .filter((u) => u.id !== staff.id)
        .map((u) => ({
          senderId: staff.id,
          receiverId: u.id,
          body: `📢 ${title}\n\n${body}`,
        })),
    });
  }

  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'broadcast',
    detail: `${title} → ${users.length} players (inbox)`,
  });

  return { ok: true as const, count: users.length };
}

/**
 * Change a user's role. Promoting to 'vip' grants PERMANENT VIP unless `vipExpiresAt` is given
 * (then it is timed). Demoting to 'player' clears VIP and its expiry. Staff roles leave VIP alone.
 */
export async function adminSetUserRole(
  userId: string,
  role: string,
  opts?: { vipExpiresAt?: string | Date | null }
) {
  const staff = await requireStaff();
  if (staff.role !== 'admin') throw new Error('Only admins can change roles');
  if (!isAccountRole(role)) throw new Error('Invalid role');

  let vipData: { isVip?: boolean; vipExpiresAt?: Date | null } = {};
  if (role === 'vip') {
    let expires: Date | null = null;
    if (opts?.vipExpiresAt != null && opts.vipExpiresAt !== '') {
      expires = new Date(opts.vipExpiresAt);
      if (Number.isNaN(expires.getTime())) throw new Error('Invalid VIP expiry date');
    }
    vipData = { isVip: true, vipExpiresAt: expires };
  } else if (role === 'player') {
    vipData = { isVip: false, vipExpiresAt: null };
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      role: role as AccountRole,
      // VIP is a paid/unlocked flag — not automatic for staff roles.
      ...vipData,
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'set_role',
    targetUserId: updated.id,
    targetUsername: updated.username,
    detail:
      role === 'vip'
        ? `Role → vip (${updated.vipExpiresAt ? `until ${updated.vipExpiresAt.toISOString()}` : 'permanent'})`
        : `Role → ${role}`,
  });
  return updated;
}

/**
 * Set or clear a user's VIP expiry. `null` = permanent VIP. Admin only. Audited.
 * Grants the VIP flag if the user does not have it yet (role is only promoted from 'player').
 */
export async function adminSetVipExpiry(userId: string, expiresAt: string | Date | null) {
  const staff = await requireStaff();
  if (staff.role !== 'admin') throw new Error('Only admins can change VIP');
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) throw new Error('User not found');

  let expires: Date | null = null;
  if (expiresAt != null && expiresAt !== '') {
    expires = new Date(expiresAt);
    if (Number.isNaN(expires.getTime())) throw new Error('Invalid VIP expiry date');
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      isVip: true,
      vipExpiresAt: expires,
      // Only promote plain players; never change staff roles.
      ...(target.role === 'player' ? { role: 'vip' } : {}),
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    action: 'set_vip_expiry',
    targetUserId: updated.id,
    targetUsername: updated.username,
    detail: `VIP ${expires ? `until ${expires.toISOString()}` : 'permanent'} (was ${
      target.vipExpiresAt ? target.vipExpiresAt.toISOString() : target.isVip ? 'permanent' : 'none'
    })`,
  });
  return {
    ok: true as const,
    isVip: isVipActive(updated),
    vipExpiresAt: updated.vipExpiresAt ? updated.vipExpiresAt.toISOString() : null,
  };
}

/** Find players by username for friend add / discovery (excludes self). */
export async function searchPlayers(query: string) {
  const user = await requireSessionUser();
  const q = query.trim();
  if (q.length < 1) return [];

  // MongoDB string filters vary by Prisma version — try insensitive first.
  let rows;
  try {
    rows = await prisma.user.findMany({
      where: {
        ...NOT_BANNED,
        id: { not: user.id },
        username: { contains: q, mode: 'insensitive' },
      },
      orderBy: [{ xpProgress: 'desc' }, { createdAt: 'asc' }],
      take: 20,
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        role: true,
        isVip: true,
        xpProgress: true,
        currentRank: true,
        ...PUBLIC_USER_COSMETIC_SELECT,
      },
    });
  } catch {
    const all = await prisma.user.findMany({
      where: { ...NOT_BANNED, id: { not: user.id } },
      orderBy: [{ xpProgress: 'desc' }, { createdAt: 'asc' }],
      take: 100,
      select: {
        id: true,
        username: true,
        avatarUrl: true,
        role: true,
        isVip: true,
        xpProgress: true,
        currentRank: true,
        ...PUBLIC_USER_COSMETIC_SELECT,
      },
    });
    const lower = q.toLowerCase();
    rows = all.filter((r) => (r.username || '').toLowerCase().includes(lower)).slice(0, 20);
  }

  return rows.map((row) => ({
    ...withActiveVip(row),
    username: row.username || 'Player',
    avatarUrl: row.avatarUrl || '',
    xpProgress: row.xpProgress ?? 0,
    currentRank: row.currentRank || 'Unranked',
  }));
}

export async function adminSetBanned(userId: string, isBanned: boolean) {
  const staff = await requireStaff();
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new Error('User not found');
  // Moderators may only ban players/VIP; admins can ban anyone except themselves.
  if (isAdminRole(existing.role) || isStaff(existing.role)) {
    if (!isAdminRole(staff.role)) throw new Error('Forbidden');
  }
  if (isBanned && staff.id === userId) throw new Error('Cannot ban yourself');
  const target = await prisma.user.update({
    where: { id: userId },
    data: { isBanned },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: isBanned ? 'ban' : 'unban',
    targetUserId: target.id,
    targetUsername: target.username,
  });
  return target;
}

/** Moderator tool: silence a player's global chat / forum posting without banning them. */
export async function adminSetMuted(userId: string, isMuted: boolean) {
  const staff = await requireStaff();
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new Error('User not found');
  // Moderators may only mute players/VIP; admins can mute staff.
  if (isAdminRole(existing.role) || isStaff(existing.role)) {
    if (!isAdminRole(staff.role)) throw new Error('Forbidden');
  }
  const target = await prisma.user.update({
    where: { id: userId },
    data: { isMuted },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: isMuted ? 'mute' : 'unmute',
    targetUserId: target.id,
    targetUsername: target.username,
  });
  return target;
}

export async function adminListTickets(statusFilter?: string) {
  await requireStaff();
  const status =
    statusFilter && statusFilter !== 'all' ? statusFilter : undefined;
  return prisma.supportTicket.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 80,
    include: {
      user: { select: { id: true, username: true, avatarUrl: true } },
    },
  });
}

export async function adminUpdateTicketStatus(
  ticketId: string,
  status: string,
  staffNote?: string
) {
  const staff = await requireStaff();
  const ticket = await prisma.supportTicket.update({
    where: { id: ticketId },
    data: {
      status,
      ...(staffNote !== undefined ? { staffNote: staffNote.slice(0, 2000) } : {}),
    },
  });
  await prisma.notification.create({
    data: {
      userId: ticket.userId,
      title: 'Support ticket updated',
      body: `Your ticket is now “${status}”.`,
      type: 'support',
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'ticket_status',
    targetUserId: ticket.userId,
    detail: `Ticket ${ticketId} → ${status}`,
  });
  return ticket;
}

export async function adminUpsertStoreItem(input: {
  id?: string;
  itemName: string;
  itemCategory: string;
  itemSku: string;
  vpPrice: number;
  imageUrl?: string;
  isAvailable?: boolean;
  cosmeticSlot?: string | null;
  bannerConfig?: BannerConfig | null;
  cosmeticConfig?: Record<string, unknown> | null;
}) {
  await requireStaff();
  return upsertStoreItemAsStaff(input);
}

export async function adminDeleteStoreItem(id: string) {
  await requireStaff();
  await prisma.storeItem.delete({ where: { id } });
  return { ok: true };
}

// --- Inventory slot packs (admin CRUD + player-facing list) ---

/** Admin: list all slot_pack StoreItems (live + hidden). */
export async function adminGetSlotPacks() {
  await requireStaff();
  return prisma.storeItem.findMany({
    where: { itemCategory: 'slot_pack' },
    orderBy: { vpPrice: 'asc' },
  });
}

/** Admin: create or update a slot pack ("+N Slots" for X VP). */
export async function adminUpsertSlotPack(input: {
  id?: string;
  itemName: string;
  vpPrice: number;
  slotAmount: number;
  isAvailable?: boolean;
}) {
  await requireStaff();
  const itemName = input.itemName.trim() || `+${Math.max(1, Math.round(input.slotAmount))} Slots`;
  const vpPrice = Math.max(0, Math.round(input.vpPrice));
  const slotAmount = Math.max(1, Math.round(input.slotAmount));

  if (input.id) {
    return prisma.storeItem.update({
      where: { id: input.id },
      data: {
        itemName,
        vpPrice,
        slotAmount,
        isAvailable: input.isAvailable ?? true,
      },
    });
  }
  const itemSku = `slot_pack:${slotAmount}:${Date.now().toString(36)}`;
  return prisma.storeItem.create({
    data: {
      itemName,
      itemCategory: 'slot_pack',
      itemSku,
      vpPrice,
      slotAmount,
      isAvailable: input.isAvailable ?? true,
    },
  });
}

export async function adminDeleteSlotPack(id: string) {
  await requireStaff();
  const item = await prisma.storeItem.findUnique({ where: { id } });
  if (!item || item.itemCategory !== 'slot_pack') throw new Error('Slot pack not found');
  await prisma.storeItem.delete({ where: { id } });
  return { ok: true };
}

/** Player-facing: available slot packs shown in the shop's Inventory Slots section. */
export async function getAvailableSlotPacks() {
  const items = await prisma.storeItem.findMany({
    where: { itemCategory: 'slot_pack', isAvailable: true },
    orderBy: { vpPrice: 'asc' },
  });
  return items.map((i) => ({
    id: i.id,
    itemName: i.itemName,
    vpPrice: i.vpPrice,
    slotAmount: i.slotAmount ?? 0,
  }));
}

/** Admin: full catalog including unavailable/hidden items. */
export async function adminGetAllStoreItems() {
  await requireStaff();
  const items = await prisma.storeItem.findMany({
    orderBy: [{ createdAt: 'desc' }],
  });
  const { resolveShopImageUrl } = await import('@/lib/shop-images');
  return items.map((item) => ({
    ...item,
    imageUrl: resolveShopImageUrl(item.imageUrl),
  }));
}

/** Inline quick-edit from the admin shop list (partial update). */
export async function adminQuickUpdateStoreItem(
  id: string,
  patch: {
    itemName?: string;
    itemCategory?: string;
    vpPrice?: number;
    isAvailable?: boolean;
    caseOnly?: boolean;
    unlockType?: string | null;
    unlockRef?: string | null;
    eventEndsAt?: string | null;
    promoted?: boolean;
    promoBanner?: Record<string, unknown> | null;
  }
) {
  await requireStaff();
  const data: Prisma.StoreItemUpdateInput = {};
  if (patch.itemName !== undefined) data.itemName = patch.itemName.trim();
  if (patch.itemCategory !== undefined) data.itemCategory = patch.itemCategory;
  if (patch.vpPrice !== undefined) data.vpPrice = Math.max(0, Math.round(patch.vpPrice));
  if (patch.isAvailable !== undefined) data.isAvailable = patch.isAvailable;
  if (patch.caseOnly !== undefined) data.caseOnly = patch.caseOnly;
  if (patch.unlockType !== undefined) {
    data.unlockType =
      patch.unlockType && patch.unlockType !== 'purchase' ? patch.unlockType : null;
  }
  if (patch.unlockRef !== undefined) data.unlockRef = patch.unlockRef?.trim() || null;
  if (patch.eventEndsAt !== undefined) {
    data.eventEndsAt = patch.eventEndsAt ? new Date(patch.eventEndsAt) : null;
  }
  if (patch.promoted !== undefined) data.promoted = patch.promoted;
  if (patch.promoBanner !== undefined) {
    data.promoBanner = patch.promoBanner
      ? (patch.promoBanner as Prisma.InputJsonValue)
      : null;
  }
  const item = await prisma.storeItem.update({ where: { id }, data });
  return { ok: true as const, item: { id: item.id } };
}

/** Home dashboard: promoted shop items (active event windows first). */
export async function getPromotedStoreItems() {
  try {
    const now = new Date();
    const items = await prisma.storeItem.findMany({
      where: { promoted: true, isAvailable: true },
      orderBy: { createdAt: 'desc' },
      take: 6,
    });
    const { resolveShopImageUrl } = await import('@/lib/shop-images');
    return items
      .filter((i) => !i.eventEndsAt || new Date(i.eventEndsAt).getTime() > now.getTime())
      .map((i) => ({
        id: i.id,
        itemName: i.itemName,
        itemCategory: i.itemCategory,
        vpPrice: i.vpPrice,
        imageUrl: resolveShopImageUrl(i.imageUrl),
        unlockType: i.unlockType,
        unlockRef: i.unlockRef,
        eventEndsAt: i.eventEndsAt,
        promoBanner: i.promoBanner as Record<string, unknown> | null,
      }));
  } catch {
    return [];
  }
}

export async function adminCreateGuide(input: {
  title: string;
  summary: string;
  body: string;
  category?: string;
  published?: boolean;
}) {
  const staff = await requireStaff();
  const guide = await prisma.guide.create({
    data: {
      title: input.title,
      summary: input.summary,
      body: input.body,
      category: input.category || 'general',
      published: input.published ?? true,
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'create_guide',
    detail: guide.title,
  });
  return guide;
}

export async function adminListGuides() {
  await requireStaff();
  return prisma.guide.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function adminUpdateGuide(
  id: string,
  input: { title: string; summary: string; body: string; category: string; published: boolean }
) {
  const staff = await requireStaff();
  const guide = await prisma.guide.update({
    where: { id },
    data: {
      title: input.title,
      summary: input.summary,
      body: input.body,
      category: input.category || 'general',
      published: input.published,
    },
  });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'update_guide',
    detail: guide.title,
  });
  return guide;
}

export async function adminDeleteGuide(id: string) {
  const staff = await requireStaff();
  const existing = await prisma.guide.findUnique({ where: { id } });
  if (!existing) throw new Error('Guide not found');
  await prisma.guide.delete({ where: { id } });
  const { writeAuditLog } = await import('@/lib/audit');
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'delete_guide',
    detail: existing.title,
  });
  return { ok: true as const };
}

export async function adminDashboardStats() {
  await requireStaff();
  const [users, tickets, posts, purchases] = await Promise.all([
    prisma.user.count(),
    prisma.supportTicket.count({ where: { status: 'open' } }),
    prisma.forumPost.count(),
    prisma.purchase.count(),
  ]);
  return { users, openTickets: tickets, forumPosts: posts, purchases };
}

