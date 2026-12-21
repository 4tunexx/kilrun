import { NextResponse } from 'next/server';
import { premiumGrantFromEvent, verifyStripeSignature } from '@/lib/stripe';
import { applyPremiumPayment } from '@/lib/stripe-premium';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Stripe → us. Needs the exact raw body for the signature, so it reads text, not JSON. */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'not configured' }, { status: 503 });
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get('stripe-signature'), secret)) {
    return NextResponse.json({ error: 'bad signature' }, { status: 400 });
  }
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const grant = premiumGrantFromEvent(event);
  if (!grant) return NextResponse.json({ received: true, ignored: true });
  try {
    const result = await applyPremiumPayment(grant);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    console.error('[stripe] grant failed', grant.sessionId, e);
    // 500 makes Stripe retry; the unique sessionId keeps a retry from granting twice.
    return NextResponse.json({ error: 'grant failed' }, { status: 500 });
  }
}
