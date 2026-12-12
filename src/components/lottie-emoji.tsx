'use client';

import { useEffect, useRef, useState } from 'react';

type AnimationItem = import('lottie-web').AnimationItem;

/** Each animation file is fetched once and shared by every emote that uses it. */
const cache = new Map<string, Promise<unknown>>();

function loadAnimation(url: string): Promise<unknown> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Animation ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

/**
 * A Lottie animation (the animated emoji). The player (lottie-web) loads on
 * demand, so it never runs on the server; it only plays while on screen, and
 * `still` shows one frame instead. `fallback` is drawn until it is ready, or
 * for good if it cannot load or the visitor prefers reduced motion.
 */
export function LottieEmoji({
  url,
  size,
  still = false,
  className,
  fallback = null,
}: {
  url: string;
  size: number;
  still?: boolean;
  className?: string;
  fallback?: React.ReactNode;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let anim: AnimationItem | null = null;
    let io: IntersectionObserver | null = null;
    let dead = false;
    setReady(false);
    setFailed(false);
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    void Promise.all([import('lottie-web/build/player/lottie_light'), loadAnimation(url)])
      .then(([mod, data]) => {
        if (dead) return;
        const lottie = (mod as { default?: typeof import('lottie-web').default }).default ?? (mod as never);
        anim = (lottie as typeof import('lottie-web').default).loadAnimation({
          container: el,
          renderer: 'svg',
          loop: true,
          autoplay: false,
          // lottie-web mutates what it is given, so every player gets its own copy.
          animationData: JSON.parse(JSON.stringify(data)),
          rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: true },
        });
        setReady(true);
        if (still || reduced) {
          // One pleasant frame (a third of the way in) instead of motion.
          anim.goToAndStop(Math.floor(anim.totalFrames / 3), true);
          return;
        }
        io = new IntersectionObserver((entries) => {
          if (!anim) return;
          if (entries.some((e) => e.isIntersecting)) anim.play();
          else anim.pause();
        });
        io.observe(el);
      })
      .catch(() => {
        if (!dead) setFailed(true);
      });
    return () => {
      dead = true;
      io?.disconnect();
      anim?.destroy();
    };
  }, [url, still]);

  return (
    <span className={className} style={{ display: 'inline-flex', width: size, height: size, position: 'relative' }}>
      <span ref={host} style={{ display: 'block', width: '100%', height: '100%', opacity: ready && !failed ? 1 : 0 }} />
      {(!ready || failed) && (
        <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {fallback}
        </span>
      )}
    </span>
  );
}
