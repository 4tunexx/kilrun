/**
 * Minimal Stripe client for Kilrun Premium card payments. No SDK: Checkout Sessions are one form POST
 * and webhooks are an HMAC, so this stays dependency-free and unit-testable.
 *
 * Env: STRIPE_SECRET_KEY (sk_test_… or sk_live_…), STRIPE_WEBHOOK_SECRET (whsec_…),
 * and NEXTAUTH_URL (used for the success / cancel return links).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const isStripeConfigured = (): boolean =>
  !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET;

export type PremiumCheckoutInput = {
  userId: string;
  email?: string | null;
  offerId: string;
  label: string;
  usd: number;
  durationDays: number;
  baseUrl: string;
};

/** Stripe wants the smallest currency unit; never send a fractional cent. */
export const usdToCents = (usd: number): number => Math.round(usd * 100);

export function buildCheckoutForm(i: PremiumCheckoutInput): URLSearchParams {
  const f = new URLSearchParams();
  f.set('mode', 'payment');
  f.set('success_url', `${i.baseUrl}/?premium=success`);
  f.set('cancel_url', `${i.baseUrl}/?premium=cancelled`);
  f.set('client_reference_id', i.userId);
  if (i.email) f.set('customer_email', i.email);
  f.set('line_items[0][quantity]', '1');
  f.set('line_items[0][price_data][currency]', 'usd');
  f.set('line_items[0][price_data][unit_amount]', String(usdToCents(i.usd)));
  f.set('line_items[0][price_data][product_data][name]', `Kilrun Premium — ${i.label}`);
  f.set('metadata[purpose]', 'kilrun_premium');
  f.set('metadata[userId]', i.userId);
  f.set('metadata[offerId]', i.offerId);
  f.set('metadata[days]', String(i.durationDays));
  return f;
}

export async function createPremiumCheckoutSession(i: PremiumCheckoutInput): Promise<{ url: string; id: string }> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('Stripe is not configured');
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: buildCheckoutForm(i),
  });
  const json = (await res.json().catch(() => ({}))) as { url?: string; id?: string; error?: { message?: string } };
  if (!res.ok || !json.url || !json.id) throw new Error(json.error?.message ?? `Stripe error ${res.status}`);
  return { url: json.url, id: json.id };
}

/** Verifies the `Stripe-Signature` header of a webhook against the exact raw body. */
export function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowMs = Date.now(),
  toleranceSec = 300
): boolean {
  if (!header || !secret) return false;
  let t = '';
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=');
    if (k === 't' && v) t = v;
    else if (k === 'v1' && v) sigs.push(v);
  }
  const ts = Number(t);
  if (!t || !Number.isFinite(ts) || !sigs.length) return false;
  if (Math.abs(nowMs / 1000 - ts) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const exp = Buffer.from(expected, 'hex');
  return sigs.some((s) => {
    const got = Buffer.from(s, 'hex');
    return got.length === exp.length && timingSafeEqual(got, exp);
  });
}

export type PremiumGrant = { sessionId: string; userId: string; days: number; offerId: string; amountCents: number };

/** A paid Kilrun Premium Checkout Session → what to grant. Anything else → null (ignored). */
export function premiumGrantFromEvent(event: unknown): PremiumGrant | null {
  const e = event as { type?: string; data?: { object?: Record<string, unknown> } } | null;
  if (!e || (e.type !== 'checkout.session.completed' && e.type !== 'checkout.session.async_payment_succeeded')) return null;
  const s = e.data?.object;
  if (!s || s.payment_status !== 'paid') return null;
  const m = (s.metadata ?? {}) as Record<string, string>;
  if (m.purpose !== 'kilrun_premium' || !m.userId || typeof s.id !== 'string') return null;
  const days = Number(m.days);
  if (!Number.isInteger(days) || days < 1 || days > 366) return null;
  return {
    sessionId: s.id,
    userId: m.userId,
    days,
    offerId: m.offerId ?? '',
    amountCents: typeof s.amount_total === 'number' ? s.amount_total : 0,
  };
}
