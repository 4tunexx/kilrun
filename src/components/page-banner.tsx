'use client';

import type { ReactNode } from 'react';

const PANEL =
  'hub-glass-panel border-b';

export function PageBanner({
  title,
  subtitle,
  navigation,
  toolbar,
}: {
  title: string;
  subtitle?: string;
  navigation?: ReactNode;
  toolbar?: ReactNode;
}) {
  return (
    <div className={`${PANEL} shrink-0 relative z-20 overflow-visible`}>
      <div className="px-3 sm:px-8 py-2 sm:py-4 flex flex-wrap items-center justify-between gap-2 sm:gap-4 overflow-visible">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
          {navigation}
          <div className="min-w-0">
            <h1 className="text-lg sm:text-4xl font-black tracking-tight truncate">
              {title}
            </h1>
            {subtitle ? (
              <p className="hidden sm:block text-slate-400 mt-1 text-sm sm:text-base line-clamp-2">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>
        {toolbar ? (
          <div className="relative z-30 ml-auto w-full max-w-full overflow-visible sm:w-auto">
            {toolbar}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  home: {
    title: 'Welcome to Kilrun',
    subtitle: 'The ultimate deathrun experience. Compete, conquer, and climb the ranks.',
  },
  play: {
    title: 'Play',
    subtitle: 'Pick a mode and jump into a match.',
  },
  missions: {
    title: 'Missions',
    subtitle: 'Complete in-game and website challenges for XP.',
  },
  store: {
    title: 'Store',
    subtitle: 'Spend VP on cosmetics, boosts, and emotes.',
  },
  premium: {
    title: 'Premium',
    subtitle: 'Unlock Ranked Competitive, KP Elo, and hub perks — $2.99/mo or 5000 VP.',
  },
  leaderboard: {
    title: 'Leaderboard',
    subtitle: 'XP, combat, and Premium Ranked (KP) ladders.',
  },
  clans: {
    title: 'Clans',
    subtitle: 'Team up, combine KP, and climb the Clan Clash leaderboard together.',
  },
  cases: {
    title: 'Cases',
    subtitle: 'Open daily, weekly, and VP cases for a chance at rare cosmetics.',
  },
  community: {
    title: 'Community',
    subtitle: 'News, discussions, and hub life.',
  },
  guides: {
    title: 'Guides',
    subtitle: 'Tips and strategies from the community.',
  },
  support: {
    title: 'Support',
    subtitle: 'Get help or contact staff.',
  },
  profile: {
    title: 'Profile',
    subtitle: 'Manage your Kilrun identity and showcase.',
  },
  stats: {
    title: 'Stats',
    subtitle: 'Your Deathrun performance at a glance.',
  },
  badges: {
    title: 'Badges',
    subtitle: 'Achievements and collectible badges.',
  },
  notifications: {
    title: 'Notifications',
    subtitle: 'Latest alerts from the hub.',
  },
  messages: {
    title: 'Messages',
    subtitle: 'Direct messages with other players.',
  },
  admin: {
    title: 'Admin Panel',
    subtitle: 'Manage players, content, and site settings.',
  },
  'public-profile': {
    title: 'Player Profile',
    subtitle: 'Public showcase and reputation.',
  },
};
