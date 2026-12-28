'use client';

import { useEffect, useState } from 'react';
import { Lock, Play } from 'lucide-react';
import { getGameProgression } from '@/lib/game-progression-actions';
import { ALL_FILMS, FILM_SECONDS, STORY_CHAPTERS, type StoryFilmDef } from '@/lib/story-films';
import { StoryEmblem } from './story-emblem';
import { StoryPlayer } from './story-player';

const WATCHED_KEY = 'kilrun:story-watched:v1';

function readWatched(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(WATCHED_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Remembers a film as seen on this device; only used for the "New" mark. */
export function markWatched(id: string): string[] {
  const next = [...new Set([...readWatched(), id])];
  try {
    window.localStorage.setItem(WATCHED_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: it just stays marked as new */
  }
  return next;
}

/** The book itself: one page per film, opened by in-game level. */
export function StoryBookPages({ level }: { level: number | null }) {
  const [watched, setWatched] = useState<string[]>([]);
  const [open, setOpen] = useState<StoryFilmDef | null>(null);
  useEffect(() => setWatched(readWatched()), []);
  const has = (film: StoryFilmDef) => film.level === 0 || (level ?? 0) >= film.level;
  const collected = STORY_CHAPTERS.filter(has).length;

  return (
    <section className="space-y-5" aria-label="Story Book">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-2xl font-black uppercase italic text-white [text-shadow:3px_3px_0_#000]">Story Book</h3>
          <p className="text-sm text-slate-400">A new one-minute chapter and emblem open every five in-game levels.</p>
        </div>
        <p className="border-2 border-black bg-amber-300 px-3 py-1 text-sm font-black uppercase text-black shadow-[3px_3px_0_#000]">
          {collected} of {STORY_CHAPTERS.length} emblems
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {ALL_FILMS.map((film, i) => {
          const unlocked = has(film);
          const color = `#${film.color.toString(16).padStart(6, '0')}`;
          return (
            <li key={film.id}>
              <button
                type="button"
                disabled={!unlocked}
                onClick={() => setOpen(film)}
                className="group relative flex h-full w-full items-center gap-4 overflow-hidden border-[3px] border-black p-4 text-left shadow-[5px_5px_0_#000] transition-transform enabled:hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 disabled:cursor-not-allowed"
                style={{ background: unlocked ? `linear-gradient(120deg, ${color}, color-mix(in srgb, ${color} 55%, #0b0b10))` : '#0f172a' }}
              >
                <StoryEmblem film={film} locked={!unlocked} className="h-24 w-24 shrink-0 transition-transform group-enabled:group-hover:rotate-6" />
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase text-white/70">{i === 0 ? 'Opening' : `Chapter ${i}`}</span>
                  <span className={`block text-xl font-black uppercase leading-tight ${unlocked ? 'text-white [text-shadow:2px_2px_0_#000]' : 'text-slate-500'}`}>
                    {unlocked ? film.title : 'Sealed file'}
                  </span>
                  <span className={`mt-2 inline-flex items-center gap-1.5 text-sm font-bold ${unlocked ? 'text-amber-200' : 'text-slate-400'}`}>
                    {unlocked ? <Play className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    {unlocked ? `Watch, ${FILM_SECONDS / 60} min` : `Opens at level ${film.level}`}
                  </span>
                </span>
                {unlocked && level !== null && !watched.includes(film.id) && (
                  <span className="absolute right-0 top-0 border-b-2 border-l-2 border-black bg-amber-300 px-2 py-0.5 text-xs font-black uppercase text-black">New</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {open && <StoryPlayer film={open} onClose={() => setOpen(null)} onWatched={() => setWatched(markWatched(open.id))} />}
    </section>
  );
}

export function StoryBook({ userId }: { userId: string }) {
  const [level, setLevel] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    getGameProgression(userId)
      .then((snap) => !gone && setLevel(snap?.level ?? 1))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [userId]);
  return (
    <>
      {failed && <p className="mb-3 text-sm text-amber-300">Your level could not be loaded, so chapters stay sealed for now. Reload the page to try again.</p>}
      <StoryBookPages level={level} />
    </>
  );
}
