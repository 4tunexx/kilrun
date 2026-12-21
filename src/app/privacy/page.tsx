import type { Metadata } from 'next';
import { LegalPage } from '@/components/legal-page';

export const metadata: Metadata = { title: 'Privacy · Kilrun' };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      updated="21 December 2026"
      intro="This page says what Kilrun stores about you, why, and which outside services handle it."
      sections={[
        {
          title: 'What we store',
          points: [
            'From Steam when you sign in: your Steam ID, display name and avatar. Kilrun never sees your Steam password.',
            'Your email address, only if you choose to add and verify one.',
            'What you do in Kilrun: progress, match results, purchases, inventory, friends, clans, messages, chat, forum posts, comments, reports and support tickets.',
            'Profile details you choose to fill in, such as bio, status and country.',
          ],
        },
        {
          title: 'Pulsar anti-cheat (Ranked only)',
          points: [
            'Pulsar is an optional Windows app that is required to enter Ranked matches.',
            'It reports the names of running programs that are on its blocklist, plus your PC name, operating system and app version.',
            'It does not read game memory, take screenshots or scan your files.',
          ],
        },
        {
          title: 'Services that handle data for us',
          points: [
            'Steam (sign-in), Vercel (website hosting and uploaded images) and MongoDB Atlas (database).',
            'Clerk and Resend (email verification and email delivery).',
            'Stripe (card payments). Card details are entered on Stripe and are not stored by Kilrun.',
          ],
        },
        {
          title: 'Cookies and browser storage',
          points: [
            'Kilrun uses only cookies and storage it needs to work: sign-in and email verification cookies, a layout preference, and settings such as dismissed popups and game options.',
            'There are no advertising or analytics cookies.',
            'YouTube videos in posts use the privacy-enhanced player. YouTube may store data once you play one.',
            'You can clear cookies and site data in your browser at any time. You will be signed out.',
          ],
        },
        {
          title: 'Who can see it',
          points: [
            'Your public profile is visible to other players. You can make it private in Profile settings.',
            'Staff can see account data and match logs when moderating or answering support requests.',
          ],
        },
        {
          title: 'Your choices',
          points: [
            'To get a copy of your data, correct it or delete your account, open a Support ticket in the hub.',
          ],
        },
      ]}
    />
  );
}
