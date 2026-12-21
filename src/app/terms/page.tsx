import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal-page';

export const metadata: Metadata = { title: 'Terms · Kilrun' };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      updated="21 December 2026"
      intro="By signing in to Kilrun you agree to these rules."
      sections={[
        {
          title: 'Your account',
          points: [
            'You sign in with your own Steam account and are responsible for what happens on it.',
            'One person should not use extra accounts to farm rewards or to get around a ban.',
          ],
        },
        {
          title: 'Fair play and conduct',
          points: [
            'No cheating, exploiting bugs, or tampering with the game or anti-cheat.',
            'No harassment, hate speech, spam or illegal content in chat, messages, posts, names or images.',
            'Staff may remove content, mute or ban accounts that break these rules.',
          ],
        },
        {
          title: 'Virtual currency, items and Premium',
          points: [
            'Vault Points (VP), items and ranks exist only inside Kilrun. They cannot be exchanged for money.',
            'Premium and VIP last for the period shown when you buy them.',
            'For a problem with a payment, open a Support ticket.',
          ],
        },
        {
          title: 'Changes and availability',
          points: [
            'Kilrun is under active development. Features, balance and these terms can change, and the service can be unavailable at times.',
          ],
        },
      ]}
    />
  );
}
