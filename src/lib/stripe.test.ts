import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildCheckoutForm, premiumGrantFromEvent, usdToCents, verifyStripeSignature } from './stripe';

const sign = (body: string, secret: string, t: number) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

describe('stripe webhook signature', () => {
  const body = '{"id":"evt_1"}';
  const now = 1_700_000_000_000;
  it('accepts a correct, fresh signature', () => {
    expect(verifyStripeSignature(body, sign(body, 'whsec_x', 1_700_000_000), 'whsec_x', now)).toBe(true);
  });
  it('rejects a wrong secret, a changed body, a stale timestamp and junk', () => {
    expect(verifyStripeSignature(body, sign(body, 'other', 1_700_000_000), 'whsec_x', now)).toBe(false);
    expect(verifyStripeSignature(body + ' ', sign(body, 'whsec_x', 1_700_000_000), 'whsec_x', now)).toBe(false);
    expect(verifyStripeSignature(body, sign(body, 'whsec_x', 1_699_999_000), 'whsec_x', now)).toBe(false);
    expect(verifyStripeSignature(body, 'garbage', 'whsec_x', now)).toBe(false);
    expect(verifyStripeSignature(body, null, 'whsec_x', now)).toBe(false);
    expect(verifyStripeSignature(body, sign(body, 'whsec_x', 1_700_000_000), '', now)).toBe(false);
  });
  it('accepts when one of several v1 signatures matches', () => {
    const good = sign(body, 'whsec_x', 1_700_000_000);
    expect(verifyStripeSignature(body, `${good},v1=deadbeef`, 'whsec_x', now)).toBe(true);
  });
});

describe('checkout form and grants', () => {
  it('sends whole cents and carries who/what in metadata', () => {
    expect(usdToCents(2.99)).toBe(299);
    expect(usdToCents(0.1 + 0.2)).toBe(30);
    const f = buildCheckoutForm({ userId: 'u1', email: 'a@b.c', offerId: 'month_card', label: '1 Month', usd: 2.99, durationDays: 30, baseUrl: 'https://k.app' });
    expect(f.get('line_items[0][price_data][unit_amount]')).toBe('299');
    expect(f.get('metadata[userId]')).toBe('u1');
    expect(f.get('metadata[days]')).toBe('30');
    expect(f.get('success_url')).toBe('https://k.app/?premium=success');
  });
  const ev = (over: Record<string, unknown> = {}, type = 'checkout.session.completed') => ({
    type,
    data: { object: { id: 'cs_1', payment_status: 'paid', amount_total: 299, metadata: { purpose: 'kilrun_premium', userId: 'u1', days: '30', offerId: 'm' }, ...over } },
  });
  it('grants only for a paid Kilrun Premium session', () => {
    expect(premiumGrantFromEvent(ev())).toEqual({ sessionId: 'cs_1', userId: 'u1', days: 30, offerId: 'm', amountCents: 299 });
    expect(premiumGrantFromEvent(ev({ payment_status: 'unpaid' }))).toBeNull();
    expect(premiumGrantFromEvent(ev({ metadata: { purpose: 'other', userId: 'u1', days: '30' } }))).toBeNull();
    expect(premiumGrantFromEvent(ev({ metadata: { purpose: 'kilrun_premium', days: '30' } }))).toBeNull();
    expect(premiumGrantFromEvent(ev({ metadata: { purpose: 'kilrun_premium', userId: 'u1', days: '9999' } }))).toBeNull();
    expect(premiumGrantFromEvent(ev({}, 'charge.refunded'))).toBeNull();
    expect(premiumGrantFromEvent(null)).toBeNull();
  });
});
