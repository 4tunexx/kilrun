import { prisma } from '@/lib/prisma';
import { addPremiumDays, isPremiumActive } from '@/lib/premium';
import type { PremiumGrant } from '@/lib/stripe';

/**
 * Grants Premium for one paid Checkout Session, exactly once. Returns 'granted', 'duplicate'
 * (Stripe retried a webhook we already handled) or 'no-user'. Stacks from the current expiry like VP purchases.
 */
export async function applyPremiumPayment(g: PremiumGrant): Promise<'granted' | 'duplicate' | 'no-user'> {
  const user = await prisma.user.findUnique({
    where: { id: g.userId },
    select: { id: true, isVip: true, premiumExpiresAt: true },
  });
  if (!user) return 'no-user';
  const from =
    user.premiumExpiresAt && isPremiumActive({ isVip: user.isVip, premiumExpiresAt: user.premiumExpiresAt })
      ? new Date(user.premiumExpiresAt)
      : new Date();
  const next = addPremiumDays(from, g.days);
  try {
    // One transaction: either the payment is recorded AND Premium extended, or neither (so a retry can finish the job).
    await prisma.$transaction([
      prisma.stripePayment.create({
        data: { sessionId: g.sessionId, userId: g.userId, offerId: g.offerId, days: g.days, amountCents: g.amountCents },
      }),
      prisma.user.update({ where: { id: g.userId }, data: { premiumExpiresAt: next } }),
    ]);
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return 'duplicate';
    throw e;
  }
  await prisma.notification.create({
    data: {
      userId: g.userId,
      title: 'Premium activated',
      body: `Thanks! Kilrun Premium (${g.days} days) is active until ${next.toLocaleDateString()}. Ranked Competitive unlocked.`,
      type: 'system',
    },
  });
  return 'granted';
}
