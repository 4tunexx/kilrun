# Releasing: card payments, code signing, Pulsar

Everything the code can do is built and tested. The three steps below need something only the owner can supply (a Stripe account, a signing certificate), so they are switched on by environment variables and stay safe (unsigned, VP-only) until then.

## 1. Card payments (Stripe) for Kilrun Premium

Flow: the Premium page's **Pay $X by card** button calls `startPremiumCardCheckout` (`src/lib/social-actions.ts`), which creates a Stripe-hosted Checkout Session (`src/lib/stripe.ts`, no SDK) and sends the player there. **The button never grants Premium.** Stripe calls `POST /api/webhooks/stripe` (signature-verified against the raw body, 5 minute tolerance); a paid session grants the days in one database transaction together with a `StripePayment` row whose unique `sessionId` makes retries harmless (`src/lib/stripe-premium.ts`). Premium stacks from the current expiry exactly like the VP purchase.

Set up, in this order:
1. Stripe dashboard (test mode first): copy the secret key (`sk_test_…`).
2. Developers > Webhooks > add endpoint `https://YOUR_SITE/api/webhooks/stripe`, events `checkout.session.completed` and `checkout.session.async_payment_succeeded`; copy its signing secret (`whsec_…`).
3. On the host (Vercel env) set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and make sure `NEXTAUTH_URL` is the public site URL (used for the return links). Redeploy.
4. Pay with Stripe's test card `4242 4242 4242 4242`; the player's Premium expiry and a notification should appear. Check Stripe > Webhooks for a 200.
5. Swap in the live keys and a live webhook secret.

Until both variables are set the button falls back to the old billing-interest ticket and VP purchase keeps working.
Price and days come from Admin > Premium config (`monthlyUsd`, `durationDays`, or an offer with a USD price). Not built: refunds and chargebacks do not take Premium back (handle in the Stripe dashboard and adjust the user by hand), invoices/receipts are Stripe's own emails, and there is no recurring subscription (each purchase is one period).

## 2. Code signing (Windows)

Unsigned installers trigger SmartScreen warnings. `scripts/sign-windows.mjs` signs and verifies files with `signtool` when a certificate is configured, and does nothing (exit 0) when not, so unsigned dev builds still work.

1. Buy a code-signing certificate (EV clears SmartScreen immediately; OV builds reputation). Install the Windows SDK for `signtool.exe`.
2. Set `KILRUN_SIGN_PFX` + `KILRUN_SIGN_PFX_PASSWORD` (file certificate) or `KILRUN_SIGN_THUMBPRINT` (store / hardware token). Set `KILRUN_SIGN_REQUIRED=1` in release builds so a missing certificate fails loudly.
3. `npm run pulsar:build` signs Pulsar automatically. For the Engine and Game installers run `npm run sign:windows -- path\to\Kilrun-Engine-Setup.exe` after building them.
4. Pulsar also publishes `Kilrun-Pulsar.exe.sha256` next to the download so players can verify it even while unsigned.

Tested: argument building and the skip / required / missing-signtool paths (`npm run test:sign`). Not tested: an actual signature, since no certificate exists yet.

## 3. Pulsar minimum version

`MIN_PULSAR_VERSION` (`src/lib/pulsar.ts`) is `0.2.0`, the first windowed app. Older builds (the early console prototype) show "Update required" and cannot unlock Ranked. Bump it whenever scan rules change, after the new zip is live.
