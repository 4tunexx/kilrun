'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Smile } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { type EmoteInfo } from '@/lib/booster-actions';
import { getChatStyles, getEmotesBySku, getMyEmotes } from '@/lib/reads';
import { emoteShortcode, emoteSkusIn, splitChatEmotes, type HighlightStyle } from '@/lib/boosters';
import { EmoteBadge } from '@/components/booster-ui';

/** Highlight styles and emote artwork for the messages on screen. */
export function useChatFlair(messages: { body: string; user: { id: string } }[]) {
  const [styles, setStyles] = useState<Record<string, HighlightStyle>>({});
  const [emotes, setEmotes] = useState<Record<string, EmoteInfo>>({});
  const key = useMemo(
    () => JSON.stringify([...new Set(messages.map((m) => m.user.id))].sort()),
    [messages]
  );
  const skuKey = useMemo(
    () => JSON.stringify([...new Set(messages.flatMap((m) => emoteSkusIn(m.body)))].sort()),
    [messages]
  );
  useEffect(() => {
    const ids = JSON.parse(key) as string[];
    if (!ids.length) return;
    let alive = true;
    getChatStyles(ids)
      .then((r) => alive && setStyles(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key]);
  useEffect(() => {
    const skus = JSON.parse(skuKey) as string[];
    if (!skus.length) return;
    let alive = true;
    getEmotesBySku(skus)
      .then((r) => alive && setEmotes((prev) => ({ ...prev, ...r })))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [skuKey]);
  return { styles, emotes };
}

/** Message text with :shortcodes: drawn as emote stickers. */
export function ChatBody({ body, emotes }: { body: string; emotes: Record<string, EmoteInfo> }) {
  const parts = useMemo(() => splitChatEmotes(body, new Set(Object.keys(emotes))), [body, emotes]);
  return (
    <>
      {parts.map((p, i) =>
        p.type === 'text' ? (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ) : (
          <EmoteBadge
            key={i}
            config={emotes[p.sku]!}
            size={28}
            title={emotes[p.sku]!.name}
            className="mx-0.5 align-middle"
          />
        )
      )}
    </>
  );
}

/** Button that lists the emotes the player owns and inserts the chosen one. */
export function EmotePicker({ onPick }: { onPick: (shortcode: string) => void }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<EmoteInfo[] | null>(null);
  useEffect(() => {
    if (!open || mine) return;
    getMyEmotes()
      .then(setMine)
      .catch(() => setMine([]));
  }, [open, mine]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="icon" title="Emotes" aria-label="Emotes">
          <Smile className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 bg-slate-900 border-slate-700 p-2" align="end">
        {mine === null ? (
          <p className="p-2 text-xs text-slate-400">Loading…</p>
        ) : mine.length === 0 ? (
          <p className="p-2 text-xs text-slate-400">You do not own any emotes yet. Get some in the Store.</p>
        ) : (
          <div className="grid grid-cols-5 gap-2">
            {mine.map((e) => (
              <button
                key={e.sku}
                type="button"
                title={e.name}
                className="rounded-lg p-0.5 hover:bg-slate-700/60"
                onClick={() => {
                  onPick(emoteShortcode(e.sku));
                  setOpen(false);
                }}
              >
                <EmoteBadge config={e} size={38} />
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
