'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Hand } from 'lucide-react';
import { WeaponIcon } from './weapon-icon';
import type { HudElement, HudSettings } from './hud-settings';

export interface CustomHudData {
  hp: number;
  energy: number;
  weapon: { name: string; modelUrl: string; textureUrl?: string; ammo: string };
}

const KEYFRAMES = `
@keyframes khud-pulse { 50% { transform: scale(1.07) } }
@keyframes khud-glow { 50% { filter: drop-shadow(0 0 10px var(--khud-c)) } }
@keyframes khud-float { 50% { transform: translateY(-8px) } }
@keyframes khud-spin { to { transform: rotate(360deg) } }
@keyframes khud-shimmer { from { transform: translateX(-120%) } to { transform: translateX(340%) } }
@keyframes khud-wave { to { transform: translateX(-50%) } }
@keyframes khud-low { 50% { opacity: 0.35; filter: drop-shadow(0 0 12px #ef4444) } }
`;

const MOTION: Partial<Record<HudElement['anim'], string>> = {
  pulse: 'khud-pulse 1.2s ease-in-out infinite',
  glow: 'khud-glow 1.8s ease-in-out infinite',
  float: 'khud-float 2.6s ease-in-out infinite',
  spin: 'khud-spin 6s linear infinite',
};

const fillAll: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

function Stat({ el, value }: { el: HudElement; value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  const fill: React.CSSProperties = el.fillImage
    ? { backgroundImage: `url("${el.fillImage}")`, backgroundSize: `${el.width}px 100%` }
    : { background: `linear-gradient(90deg, ${el.color}, ${el.color2})` };
  const number = (size: number) => (
    <span className="font-black tabular-nums" style={{ fontSize: size, color: el.textColor }}>
      {Math.round(value)}
    </span>
  );

  if (el.style === 'number') {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2">
        <span className="font-bold" style={{ color: el.color, fontSize: el.height * 0.5 }}>
          {el.text}
        </span>
        {number(el.height * 1.1)}
      </div>
    );
  }
  if (el.style === 'ring') {
    const r = 44;
    const round = 2 * Math.PI * r;
    return (
      <div className="relative h-full w-full">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="rgba(2,6,23,0.45)" stroke="rgba(255,255,255,0.16)" strokeWidth="9" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={el.color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={round}
            strokeDashoffset={round * (1 - pct / 100)}
            style={{ transition: 'stroke-dashoffset 0.25s' }}
          />
        </svg>
        <div className="flex flex-col items-center justify-center" style={fillAll}>
          {el.showValue && number(Math.min(el.width, el.height) * 0.28)}
          <span className="text-[10px] font-bold" style={{ color: el.color2 }}>
            {el.text}
          </span>
        </div>
      </div>
    );
  }
  if (el.style === 'orb') {
    return (
      <div
        className="relative h-full w-full overflow-hidden rounded-full border-2"
        style={{ borderColor: el.color, background: 'rgba(2,6,23,0.6)' }}
      >
        <div
          style={{ ...fill, position: 'absolute', left: 0, right: 0, bottom: 0, height: `${pct}%`, transition: 'height 0.25s' }}
        />
        {el.anim === 'wave' && pct > 2 && pct < 98 && (
          // Two periods wide, sliding by one: an endless surface.
          <svg
            viewBox="0 0 200 20"
            preserveAspectRatio="none"
            style={{
              position: 'absolute',
              left: 0,
              width: '200%',
              height: '12%',
              bottom: `calc(${pct}% - 1px)`,
              animation: 'khud-wave 2.4s linear infinite',
            }}
          >
            <path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 V20 H0 Z" fill={el.color} />
          </svg>
        )}
        <div className="flex flex-col items-center justify-center" style={fillAll}>
          {el.showValue && number(el.height * 0.24)}
          <span className="text-[11px] font-bold text-white/80">{el.text}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full items-center gap-2" style={{ color: el.textColor }}>
      {el.text && <span className="text-[13px] font-black">{el.text}</span>}
      <div className="relative h-full flex-1" style={{ transform: el.style === 'slant' ? 'skewX(-18deg)' : undefined }}>
        {el.style === 'segments' ? (
          <div className="flex h-full gap-[3px]">
            {Array.from({ length: 10 }, (_, i) => (
              <div
                key={i}
                className="h-full flex-1 rounded-sm"
                style={i * 10 < pct ? fill : { background: 'rgba(255,255,255,0.14)' }}
              />
            ))}
          </div>
        ) : (
          <div
            className="relative h-full overflow-hidden"
            style={{ background: 'rgba(2,6,23,0.55)', borderRadius: el.style === 'bar' ? el.height : 2 }}
          >
            <div className="relative h-full overflow-hidden" style={{ ...fill, width: `${pct}%`, transition: 'width 0.25s' }}>
              {el.anim === 'shimmer' && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    width: '30%',
                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)',
                    animation: 'khud-shimmer 1.8s linear infinite',
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>
      {el.showValue && number(Math.max(12, el.height * 0.8))}
    </div>
  );
}

function Widget({ el, data }: { el: HudElement; data: CustomHudData }) {
  if (el.kind === 'health' || el.kind === 'energy') {
    return (
      <div className="relative h-full w-full">
        <Stat el={el} value={el.kind === 'health' ? data.hp : data.energy} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {el.image && <img src={el.image} alt="" style={fillAll} />}
      </div>
    );
  }
  if (el.kind === 'image') {
    return el.image ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={el.image} alt="" draggable={false} className="h-full w-full object-contain" />
    ) : (
      <div className="flex h-full w-full items-center justify-center rounded border border-dashed border-white/40 text-xs text-white/60">
        Picture
      </div>
    );
  }
  if (el.kind === 'text') {
    return (
      <div
        className="flex h-full w-full items-center justify-center whitespace-nowrap font-black tracking-widest"
        style={{ color: el.textColor, fontSize: el.height * 0.8 }}
      >
        {el.text}
      </div>
    );
  }
  const { weapon } = data;
  return (
    <div className="flex h-full w-full flex-col items-end justify-end text-right" style={{ color: el.textColor }}>
      {weapon.modelUrl ? (
        <WeaponIcon
          modelUrl={weapon.modelUrl}
          textureUrl={weapon.textureUrl}
          className="min-h-0 w-full flex-1 object-contain object-right opacity-80 brightness-0 invert"
        />
      ) : (
        <Hand className="mb-1 h-10 w-10 opacity-70" aria-hidden />
      )}
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] opacity-70">{weapon.name}</p>
      <p className="text-2xl font-black tabular-nums leading-none" style={{ color: el.color2 }}>
        {weapon.ammo || 'READY'}
      </p>
    </div>
  );
}

/** Animation, opacity and low-value flashing around one widget. */
export function HudItem({ el, data }: { el: HudElement; data: CustomHudData }) {
  const value = el.kind === 'health' ? data.hp : el.kind === 'energy' ? data.energy : 100;
  const low = el.lowAt > 0 && value < el.lowAt;
  return (
    <div
      className="h-full w-full [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]"
      style={
        {
          '--khud-c': el.color,
          opacity: el.opacity,
          animation: low ? 'khud-low 0.7s ease-in-out infinite' : MOTION[el.anim],
        } as React.CSSProperties
      }
    >
      <Widget el={el} data={data} />
    </div>
  );
}

/** Widgets are laid out for a 1440×810 screen and scaled to the real one. */
export function useHudScale(ref: React.RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () =>
      setScale(Math.max(0.3, Math.min(1.6, node.clientWidth / 1440, node.clientHeight / 810)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return scale;
}

export const hudBox = (el: HudElement, scale: number): React.CSSProperties => ({
  position: 'absolute',
  left: `${el.x}%`,
  top: `${el.y}%`,
  width: el.width,
  height: el.height,
  transform: `translate(-50%, -50%) scale(${scale})`,
});

export const HudStyles = () => <style>{KEYFRAMES}</style>;

export const CustomHud: React.FC<{ settings: HudSettings; data: CustomHudData }> = ({ settings, data }) => {
  const ref = useRef<HTMLDivElement>(null);
  const scale = useHudScale(ref);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-[55] overflow-hidden">
      <HudStyles />
      {settings.elements.map((el) => (
        <div key={el.id} style={hudBox(el, scale)}>
          <HudItem el={el} data={data} />
        </div>
      ))}
    </div>
  );
};
