'use client';

import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { markWatched } from '@/components/story/story-book';
import { StoryPlayer } from '@/components/story/story-player';
import { LORE_ENTRIES, STORY_SEEN_EVENT, STORY_SEEN_KEY } from '@/lib/story';
import { OPENING_FILM } from '@/lib/story-films';

/** Plays the opening film once per browser, then lives behind a small "Lore" button. */
export function StoryButton() {
  const [open, setOpen] = useState(false);
  const [film, setFilm] = useState(false);
  const [entryId, setEntryId] = useState(LORE_ENTRIES[0]!.id);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(STORY_SEEN_KEY)) {
        setFilm(true);
      }
    } catch {
      /* storage blocked — skip the auto intro */
    }
  }, []);

  const close = () => {
    setOpen(false);
    setFilm(false);
    try {
      window.localStorage.setItem(STORY_SEEN_KEY, '1');
    } catch {
      /* ignore */
    }
    // Lets prompts that waited behind the intro (email confirm) open now.
    window.dispatchEvent(new Event(STORY_SEEN_EVENT));
  };
  const entry = LORE_ENTRIES.find((e) => e.id === entryId) ?? LORE_ENTRIES[0]!;

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Lore"
        title="Lore"
        onClick={() => {
          setOpen(true);
        }}
      >
        <BookOpen className="h-5 w-5" />
      </Button>
      {film && <StoryPlayer film={OPENING_FILM} onClose={close} onWatched={() => markWatched(OPENING_FILM.id)} />}
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="max-w-2xl border-slate-700 bg-zinc-950 text-slate-200">
            <div className="grid gap-4 sm:grid-cols-[13rem_1fr]">
              <div>
                <DialogTitle className="mb-2 text-xs font-mono uppercase tracking-[0.25em] text-slate-500">
                  Codex
                </DialogTitle>
                <DialogDescription className="sr-only">Kilrun lore</DialogDescription>
                <div className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
                  {LORE_ENTRIES.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setEntryId(e.id)}
                      className={`rounded px-2 py-1.5 text-left text-sm ${
                        e.id === entryId ? 'bg-zinc-800 text-white' : 'text-slate-400 hover:bg-zinc-900'
                      }`}
                    >
                      {e.title}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setFilm(true);
                    }}
                    className="mt-2 rounded px-2 py-1.5 text-left text-xs text-slate-500 hover:bg-zinc-900"
                  >
                    Watch the opening
                  </button>
                </div>
              </div>
              <article className="max-h-[60vh] space-y-3 overflow-y-auto">
                <p className="text-[10px] font-mono uppercase tracking-widest text-slate-500">{entry.ref}</p>
                <h3 className="text-xl font-bold text-slate-100">{entry.title}</h3>
                {entry.body.map((p, i) => (
                  <p key={i} className="leading-relaxed text-slate-300">
                    {p}
                  </p>
                ))}
              </article>
            </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
