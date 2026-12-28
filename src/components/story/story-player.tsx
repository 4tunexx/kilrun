'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { FILM_SECONDS, shotAt, SLAM_AT, type StoryFilmDef } from '@/lib/story-films';
import { playSound } from '@/components/game/effects/soundboard';
import type { StoryFilm } from '@/components/game/story/story-film';
import { StoryEmblem } from './story-emblem';

const TITLE_SECONDS = 3;
const outline = (px: number) => ({ WebkitTextStroke: `${px}px #0b0b10`, paintOrder: 'stroke fill' }) as const;

/** A story film, full screen: title card, a minute of film with captions, then the emblem. */
export function StoryPlayer({
  film,
  onClose,
  onWatched,
  startAt = 0,
}: {
  film: StoryFilmDef;
  onClose: () => void;
  onWatched?: () => void;
  /** Seconds into the film to begin at (tests). */
  startAt?: number;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [stage, setStage] = useState<'title' | 'film' | 'end'>('title');
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(startAt);
  const clock = useRef(startAt);
  const engine = useRef<StoryFilm | null>(null);
  const watched = useRef(onWatched);
  watched.current = onWatched;
  const color = `#${film.color.toString(16).padStart(6, '0')}`;

  useEffect(() => {
    if (!host) return;
    let gone = false;
    const since = performance.now();
    void (async () => {
      try {
        const { StoryFilm: Film } = await import('@/components/game/story/story-film');
        if (gone) return;
        const made = new Film(host, film);
        engine.current = made;
        await made.load((share) => !gone && setLoaded(share));
      } catch (err) {
        // No 3D on this machine: the words still tell the story over the poster.
        console.warn('[story] pictures unavailable', err);
        engine.current?.dispose();
        engine.current = null;
      }
      // The title stays readable even when everything is ready at once.
      const left = TITLE_SECONDS * 1000 - (performance.now() - since);
      if (left > 0 && !startAt) await new Promise((r) => setTimeout(r, left));
      if (!gone) setStage('film');
    })();
    return () => {
      gone = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [film, host, startAt]);

  useEffect(() => {
    if (stage !== 'film') return;
    let raf = 0;
    let last = performance.now();
    let shown = -1;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const step = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playing) clock.current = Math.min(FILM_SECONDS, clock.current + step);
      engine.current?.draw(clock.current);
      const { index, shot } = shotAt(film, clock.current);
      if (index !== shown) {
        shown = index;
        if (playing && shot.sound) playSound(shot.sound, { volume: 0.55 });
      }
      setTime(clock.current);
      if (clock.current >= FILM_SECONDS) {
        cancelAnimationFrame(raf);
        setStage('end');
        playSound('level_up');
        watched.current?.();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [film, playing, stage]);

  const again = useCallback(() => {
    clock.current = 0;
    setTime(0);
    setPlaying(true);
    setStage('film');
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') onClose();
      else setPlaying((p) => !p);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const { index, local, shot } = shotAt(film, time);
  const button = 'pointer-events-auto flex h-10 items-center gap-2 border-2 border-black bg-amber-300 px-3 text-sm font-black uppercase text-black shadow-[3px_3px_0_#000] hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';

  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[9999] overflow-hidden bg-black text-white" role="dialog" aria-modal="true" aria-label={film.title} data-testid="story-player">
      <style>{`
        @keyframes story-wipe{from{transform:translateX(-12%) skewX(-14deg)}to{transform:translateX(125%) skewX(-14deg)}}
        @keyframes story-pop{from{opacity:0;transform:translateY(24px) rotate(1.5deg)}to{opacity:1;transform:none}}
        @keyframes story-slam{0%{opacity:0;transform:rotate(-5deg) scale(2.6)}60%{opacity:1;transform:rotate(-5deg) scale(.95)}100%{opacity:1;transform:rotate(-5deg)}}
        @media (prefers-reduced-motion:reduce){[data-testid=story-player] *{animation-duration:.01s!important}}
      `}</style>
      <div ref={setHost} className="absolute inset-0" />
      {stage === 'film' && (
        <>
          <div key={`w${index}`} className="pointer-events-none absolute -inset-x-[15%] inset-y-0 bg-black" style={{ animation: 'story-wipe .45s ease-in both' }} />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[6vh] bg-black" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[6vh] bg-black" />
          <div key={`t${index}`} className="pointer-events-none absolute bottom-[10vh] left-[5vw] max-w-[min(760px,88vw)]" style={{ animation: 'story-pop .4s .35s ease-out both' }}>
            <p className="border-[3px] border-black bg-[#fff3c4] px-5 py-3 text-base font-bold leading-snug text-black shadow-[6px_6px_0_#000] sm:text-xl" aria-live="polite">
              {shot.text}
            </p>
          </div>
          {shot.slam && local > SLAM_AT && (
            <p
              className="pointer-events-none absolute left-[6vw] top-[16vh] max-w-[80vw] origin-left text-[clamp(2.5rem,8vw,7rem)] font-black uppercase leading-none"
              style={{ ...outline(12), textShadow: `7px 7px 0 ${color}`, animation: 'story-slam .28s ease-out both' }}
            >
              {shot.slam}
            </p>
          )}
        </>
      )}
      {stage !== 'film' && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: `repeating-conic-gradient(from 8deg at 68% 50%, ${color} 0 12deg, color-mix(in srgb, ${color} 78%, white) 12deg 24deg)` }}>
          <div className="absolute inset-0 [background-image:radial-gradient(#0006_28%,transparent_30%)] [background-size:14px_14px] [mask-image:linear-gradient(transparent_45%,#000)]" />
          <div className="absolute inset-x-[-5%] top-[-7vh] h-[15vh] -rotate-2 bg-[#0b0b10]" />
          <div className="absolute inset-x-[-5%] bottom-[-7vh] h-[15vh] -rotate-2 bg-[#0b0b10]" />
          <div className="relative flex flex-wrap items-center justify-center gap-8 px-6">
            <div className="-rotate-3">
              <span className="inline-block border-2 border-black bg-amber-300 px-3 py-1 text-xs font-black uppercase tracking-[0.2em] text-black">
                {stage === 'end' ? 'Emblem collected' : film.ref}
              </span>
              <h2 className="mt-2 text-[clamp(2.5rem,8vw,6.5rem)] font-black uppercase leading-[0.95]" style={{ ...outline(12), textShadow: '8px 8px 0 #0b0b10' }}>
                {stage === 'end' ? film.emblem.name : film.title}
              </h2>
              {stage === 'title' ? (
                <div className="mt-5 h-3 w-64 border-2 border-black bg-black/40" role="progressbar" aria-label="Opening the file" aria-valuenow={Math.round(loaded * 100)}>
                  <div className="h-full bg-amber-300 transition-[width]" style={{ width: `${loaded * 100}%` }} />
                </div>
              ) : (
                <div className="mt-5 flex gap-3">
                  <button type="button" className={button} onClick={onClose}>
                    Continue
                  </button>
                  <button type="button" className={button} onClick={again}>
                    <RotateCcw className="h-4 w-4" /> Watch again
                  </button>
                </div>
              )}
            </div>
            {stage === 'end' && <StoryEmblem film={film} className="h-56 w-56 rotate-6 drop-shadow-[8px_8px_0_#0b0b10]" />}
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute right-4 top-4 flex gap-2">
        {stage === 'film' && (
          <button type="button" className={button} onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        )}
        {stage !== 'end' && (
          <button type="button" className={button} onClick={onClose}>
            <X className="h-4 w-4" /> Skip
          </button>
        )}
      </div>
      {stage === 'film' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5 bg-white/15">
          <div className="h-full" style={{ width: `${(time / FILM_SECONDS) * 100}%`, background: '#fcd34d' }} />
        </div>
      )}
    </div>,
    document.body
  );
}
