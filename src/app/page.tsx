import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { withPrismaRetry } from '@/lib/prisma';
import GameHubInterface from '@/components/game-hub-interface';
import { ClientRedirect } from '@/components/client-redirect';
import { HubBootLoading } from '@/components/hub-boot-loading';
import { isPremiumActive } from '@/lib/premium';
import { isVipActive } from '@/lib/vip';
import { getRankForKp, KP_DEFAULT } from '@/lib/kp';
import { loadRankTiers } from '@/lib/rank-tiers-server';
import { getSiteSettings } from '@/lib/progression-actions';

export default async function Page() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;

  // Decided before anything streams, so this is a real HTTP redirect.
  if (!steamId) {
    redirect('/landing');
  }

  // A page-level loading.tsx used to wrap this, and redirect() after the
  // shell had streamed crashed the app router on the client (React #310) for
  // every signed-out visitor. The loading state now lives in a Suspense
  // boundary and late redirects are made from the client.
  return (
    <Suspense fallback={<HubBootLoading />}>
      <Hub steamId={steamId} />
    </Suspense>
  );
}

async function Hub({ steamId }: { steamId: string }) {
  let user;
  try {
    user = await withPrismaRetry((db) =>
      db.user.findUnique({ where: { steamId } })
    );
  } catch (error) {
    console.error('[home] failed to load user', error);
    return <ClientRedirect to="/landing?error=db_unavailable" />;
  }

  if (!user) {
    return <ClientRedirect to="/landing" />;
  }

  if (user.isBanned) {
    return <ClientRedirect to="/landing?error=banned" />;
  }

  const kp =
    typeof (user as { kp?: number }).kp === 'number'
      ? (user as { kp: number }).kp
      : KP_DEFAULT;
  const premiumExpiresAt =
    (user as { premiumExpiresAt?: Date | null }).premiumExpiresAt ?? null;
  const premium = isPremiumActive({
    isVip: user.isVip,
    premiumExpiresAt,
  });
  const kpRank = getRankForKp(kp, await loadRankTiers());

  let siteSettings: Awaited<ReturnType<typeof getSiteSettings>> | null = null;
  try {
    siteSettings = await getSiteSettings();
  } catch (error) {
    console.error('[home] failed to load site settings', error);
  }

  return (
    <GameHubInterface
      user={{
        id: user.id,
        steamId: user.steamId,
        username: user.username,
        avatarUrl: user.avatarUrl,
        vpCurrency: user.vpCurrency,
        xpProgress: user.xpProgress,
        currentRank: premium ? kpRank : 'Go Premium',
        kp,
        role: user.role,
        isVip: isVipActive(user),
        vipExpiresAt: user.vipExpiresAt ? new Date(user.vipExpiresAt).toISOString() : null,
        isPremium: premium,
        premiumExpiresAt: premiumExpiresAt
          ? new Date(premiumExpiresAt).toISOString()
          : null,
        bio: user.bio,
        email: user.email,
        emailVerified: user.emailVerified,
        equippedFrameConfig: user.equippedFrameConfig ?? null,
        equippedNicknameConfig: user.equippedNicknameConfig ?? null,
      }}
      initialSiteSettings={
        siteSettings
          ? {
              logoUrl: siteSettings.logoUrl ?? null,
              headerLogoUrl:
                (siteSettings as { headerLogoUrl?: string }).headerLogoUrl ??
                null,
              headerLogoStyle:
                (siteSettings as { headerLogoStyle?: string })
                  .headerLogoStyle ?? null,
              homeHeroImage:
                (siteSettings as { homeHeroImage?: string }).homeHeroImage ??
                null,
              backgroundUrl: siteSettings.backgroundUrl ?? null,
              headerTitle: siteSettings.headerTitle ?? null,
              headerSubtitle: siteSettings.headerSubtitle ?? null,
              hubPagesJson:
                (siteSettings as { hubPagesJson?: string }).hubPagesJson ??
                null,
              hubNavJson:
                (siteSettings as { hubNavJson?: string }).hubNavJson ?? null,
              hubChromeJson:
                (siteSettings as { hubChromeJson?: string }).hubChromeJson ??
                null,
            }
          : null
      }
    />
  );
}
