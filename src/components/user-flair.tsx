'use client';

import React, { useEffect, useState } from 'react';
import { type UserFlair as Flair } from '@/lib/booster-actions';
import { getUserFlair } from '@/lib/reads';
import { BoosterStyles, EmoteBadge, highlightStyle } from '@/components/booster-ui';

/** A player's signature emote and active Profile Spotlight, for profile pages and hover cards. */
export function UserFlair({
  userId,
  size = 34,
  showCaption = true,
  className,
}: {
  userId: string | undefined;
  size?: number;
  showCaption?: boolean;
  className?: string;
}) {
  const [flair, setFlair] = useState<Flair | null>(null);
  useEffect(() => {
    setFlair(null);
    if (!userId) return;
    let alive = true;
    getUserFlair(userId)
      .then((f) => alive && setFlair(f))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId]);
  if (!flair || (!flair.emote && !flair.spotlight)) return null;
  const spot = flair.spotlight;
  return (
    <span className={className ?? 'inline-flex items-center gap-1.5'} data-testid="user-flair">
      {spot && (
        <span
          data-kr-anim
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
          style={highlightStyle(spot)}
          title="Profile Spotlight"
        >
          <BoosterStyles />
          {spot.badge || '★'} Spotlight
        </span>
      )}
      {flair.emote && (
        <span className="inline-flex items-center gap-1.5" title={flair.emote.name}>
          <EmoteBadge config={flair.emote} size={size} />
          {showCaption && flair.emote.caption && (
            <span className="text-[11px] italic text-slate-300">{flair.emote.caption}</span>
          )}
        </span>
      )}
    </span>
  );
}
