'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Flag, Flame, Hand, Heart, Shield, Skull, Star, Zap, type LucideIcon } from 'lucide-react';
import { DEFAULT_KEY_BINDINGS, formatBindKey, type KeyBindAction } from '@shared/key-bindings';
import { WeaponIcon } from './weapon-icon';
import { ChargeBar, DockedAvatar } from './classic-parts';
import {
  HUD_DESIGN_HEIGHT,
  HUD_DESIGN_WIDTH,
  HUD_FONTS,
  type CustomHudData,
  type HudElement,
  type HudIcon,
  type HudSettings,
} from './hud-settings';

export type { CustomHudData } from './hud-settings';

const KEYFRAMES = `
@keyframes hudShine { 0% { transform: translateX(-120%) } 60% { transform: translateX(220%) } 100% { transform: translateX(220%) } }
@keyframes khud-pulse { 50% { transform: scale(1.07) } }
@keyframes khud-glow { 50% { filter: drop-shadow(0 0 12px var(--khud-c)) } }
@keyframes khud-float { 50% { transform: translateY(-8px) } }
@keyframes khud-bounce { 0%,100% { transform: translateY(0) } 40% { transform: translateY(-10px) } 60% { transform: translateY(0) } 75% { transform: translateY(-4px) } }
@keyframes khud-shake { 0%,100% { transform: translateX(0) } 25% { transform: translateX(-3px) } 75% { transform: translateX(3px) } }
@keyframes khud-blink { 50% { opacity: 0.25 } }
@keyframes khud-rainbow { to { filter: hue-rotate(360deg) } }
@keyframes khud-spin { to { transform: rotate(360deg) } }
@keyframes khud-shimmer { from { transform: translateX(-120%) } to { transform: translateX(340%) } }
@keyframes khud-wave { to { transform: translateX(-50%) } }
@keyframes khud-low { 50% { opacity: 0.35; filter: drop-shadow(0 0 12px #ef4444) } }
`;

const MOTION: Partial<Record<HudElement['anim'], string>> = {
  pulse: 'khud-pulse 1.2s ease-in-out infinite',
  glow: 'khud-glow 1.8s ease-in-out infinite',
  float: 'khud-float 2.6s ease-in-out infinite',
  bounce: 'khud-bounce 1.6s ease-in-out infinite',
  shake: 'khud-shake 0.25s linear infinite',
  blink: 'khud-blink 1s ease-in-out infinite',
  rainbow: 'khud-rainbow 4s linear infinite',
  spin: 'khud-spin 6s linear infinite',
};

const ICONS: Record<Exclude<HudIcon, 'none'>, LucideIcon> = {
  heart: Heart,
  bolt: Zap,
  shield: Shield,
  skull: Skull,
  star: Star,
  flame: Flame,
  crosshair: Crosshair,
};

const fillAll: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/** The controls strip, following the player's own key bindings. */
export function defaultHudHints(keys: Record<KeyBindAction, string> = DEFAULT_KEY_BINDINGS): string {
  return `• ${formatBindKey(keys.jump)} Jump // ${formatBindKey(keys.sprint)} Run (tap + hold Sprint) // ${formatBindKey(keys.aim)} Aim // ${formatBindKey(keys.reload)} Reload // ${formatBindKey(keys.freeMouse)} Mouse // ${formatBindKey(keys.scoreboard)} Scoreboard // ${formatBindKey(keys.pause)} Menu`;
}

function Glyph({ el, size }: { el: HudElement; size: number }) {
  if (el.icon === 'none') return null;
  const Icon = ICONS[el.icon];
  return <Icon style={{ width: size, height: size, color: el.color, flex: 'none' }} aria-hidden />;
}

function Stat({ el, value }: { el: HudElement; value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  const fill: React.CSSProperties = el.fillImage
    ? { backgroundImage: `url("${el.fillImage}")`, backgroundSize: `${el.width}px 100%` }
    : { background: `linear-gradient(90deg, ${el.color}, ${el.color2})` };
  const size = el.fontSize || 0;
  const number = (auto: number) => (
    <span className="font-black tabular-nums" style={{ fontSize: size || auto, color: el.textColor }}>
      {Math.round(value)}
    </span>
  );

  if (el.style === 'number') {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2">
        <Glyph el={el} size={el.height * 0.55} />
        <span className="font-bold" style={{ color: el.color, fontSize: el.height * 0.5 }}>
          {el.text}
        </span>
        {number(el.height * 1.1)}
      </div>
    );
  }
  if (el.style === 'ring' || el.style === 'arc') {
    const half = el.style === 'arc';
    const r = 44;
    const round = (half ? 1 : 2) * Math.PI * r;
    return (
      <div className="relative h-full w-full">
        <svg viewBox={half ? '0 0 100 60' : '0 0 100 100'} className={`h-full w-full ${half ? '' : '-rotate-90'}`}>
          <path
            d={half ? 'M6 54 A44 44 0 0 1 94 54' : `M50 6 a${r} ${r} 0 1 1 0 88 a${r} ${r} 0 1 1 0 -88`}
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d={half ? 'M6 54 A44 44 0 0 1 94 54' : `M50 6 a${r} ${r} 0 1 1 0 88 a${r} ${r} 0 1 1 0 -88`}
            fill="none"
            stroke={el.color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={round}
            strokeDashoffset={round * (1 - pct / 100)}
            style={{ transition: 'stroke-dashoffset 0.25s' }}
          />
        </svg>
        <div className="flex flex-col items-center justify-center" style={{ ...fillAll, paddingTop: half ? '18%' : 0 }}>
          <Glyph el={el} size={Math.min(el.width, el.height) * 0.16} />
          {el.showValue && number(Math.min(el.width, el.height) * 0.26)}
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
          <Glyph el={el} size={el.height * 0.16} />
          {el.showValue && number(el.height * 0.24)}
          <span className="text-[11px] font-bold text-white/80">{el.text}</span>
        </div>
      </div>
    );
  }
  if (el.style === 'vertical') {
    return (
      <div className="flex h-full w-full flex-col items-center gap-1" style={{ color: el.textColor }}>
        <div
          className="relative w-full flex-1 overflow-hidden rounded-md"
          style={{ background: 'rgba(2,6,23,0.55)' }}
        >
          <div
            style={{ ...fill, position: 'absolute', left: 0, right: 0, bottom: 0, height: `${pct}%`, transition: 'height 0.25s' }}
          />
        </div>
        {el.showValue && number(Math.max(11, el.width * 0.5))}
      </div>
    );
  }

  return (
    <div className="flex h-full w-full items-center gap-2" style={{ color: el.textColor }}>
      <Glyph el={el} size={el.height * 0.9} />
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

const alignClass = (a: HudElement['align']) => (a === 'left' ? 'items-start text-left' : a === 'right' ? 'items-end text-right' : 'items-center text-center');

function Widget({ el, data }: { el: HudElement; data: CustomHudData }) {
  const level = data.level ?? 1;
  const levelPercent = data.levelPercent ?? 0;
  switch (el.kind) {
    case 'health':
    case 'energy':
      return (
        <div className="relative h-full w-full">
          <Stat el={el} value={el.kind === 'health' ? data.hp : data.energy} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {el.image && <img src={el.image} alt="" style={fillAll} />}
        </div>
      );
    case 'vitals': {
      const hp = Math.round(data.hp);
      const energy = Math.round(data.energy);
      return (
        <div className="relative h-full w-full">
          <DockedAvatar
            avatarUrl={data.avatarUrl}
            username={data.username ?? 'Player'}
            progress={levelPercent / 100}
            level={level}
          />
          <ChargeBar left={48} top={46} width={168} height={18} value={hp} fill={el.color} />
          <span className="absolute z-30 text-[18px] font-black tabular-nums" style={{ left: 224, top: 38, color: el.color }}>
            {String(hp).padStart(3, '0')}
          </span>
          <ChargeBar left={54} top={72} width={156} height={18} value={energy} fill={el.color2} />
          <span className="absolute z-30 text-[18px] font-black tabular-nums" style={{ left: 218, top: 64, color: el.color2 }}>
            {String(energy).padStart(3, '0')}
          </span>
        </div>
      );
    }
    case 'image':
      return el.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={el.image} alt="" draggable={false} className="h-full w-full object-contain" />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded border border-dashed border-white/40 text-xs text-white/60">
          Picture
        </div>
      );
    case 'text':
      return (
        <div
          className={`flex h-full w-full flex-col justify-center whitespace-nowrap font-black tracking-widest ${alignClass(el.align)}`}
          style={{ color: el.textColor, fontSize: el.fontSize || el.height * 0.8 }}
        >
          {el.text}
        </div>
      );
    case 'timer':
      return (
        <div className="flex h-full w-full items-center justify-center" style={{ color: el.textColor }}>
          <span className="w-[110px] text-center text-[18px] font-black uppercase tracking-wide">
            {data.roleLabel ?? 'RUNNER'}
          </span>
          <span className="flex w-[140px] flex-col items-center justify-center">
            <span className="text-[10px] font-bold uppercase leading-none tracking-[0.22em] opacity-95">TIME</span>
            <span className="mt-0.5 text-[34px] font-black leading-none tabular-nums">{data.timeLabel ?? '0:00'}</span>
          </span>
          <span className="w-[150px] text-center text-[16px] font-black tracking-wide">
            {data.aliveLabel ?? 'RUNNERS LEFT: 1'}
          </span>
        </div>
      );
    case 'level':
      return (
        <div className={`flex h-full w-full flex-col justify-center ${alignClass(el.align)}`} style={{ color: el.textColor }}>
          <p className="text-[11px] font-bold tracking-[0.25em] opacity-70">LEVEL</p>
          <p className="text-[28px] font-black leading-none tabular-nums">{level}</p>
          <p className="mt-0.5 text-[10px] font-bold tabular-nums opacity-55">{Math.round(levelPercent)}% to next</p>
          {data.credits !== undefined && (
            <div className="mt-3">
              <p className="text-[10px] font-bold tracking-[0.2em] text-amber-300/80">CREDITS</p>
              <p className="text-[22px] font-black leading-none tabular-nums text-amber-200">{Math.floor(data.credits)}</p>
            </div>
          )}
        </div>
      );
    case 'course': {
      // Only the Deathrun course has a start and a finish; other modes don't feed it.
      if (data.course === undefined) return null;
      const progress = Math.max(0, Math.min(100, data.course ?? 0));
      return (
        <div className="h-full w-full rounded-xl border border-cyan-500/20 bg-slate-900/80 px-3 py-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Course</p>
            <Flag className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full" style={{ width: `${progress}%`, background: `linear-gradient(90deg, ${el.color}, ${el.color2})` }} />
          </div>
          <p className="mt-1 text-right text-[10px] font-bold text-slate-500">{Math.round(progress)}%</p>
        </div>
      );
    }
    case 'hints':
      return (
        <p
          className="flex h-full w-full items-center justify-center whitespace-nowrap text-[11px] font-bold uppercase tracking-widest"
          style={{ color: el.textColor, fontSize: el.fontSize || undefined }}
        >
          {data.hints ?? defaultHudHints()}
        </p>
      );
    default: {
      const { weapon } = data;
      return (
        <div className={`flex h-full w-full flex-col justify-end ${alignClass(el.align)}`} style={{ color: el.textColor }}>
          {el.showIcon &&
            (weapon.modelUrl ? (
              <WeaponIcon
                modelUrl={weapon.modelUrl}
                textureUrl={weapon.textureUrl}
                className={`min-h-0 w-44 flex-1 object-contain opacity-75 brightness-0 invert drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] ${
                  el.align === 'left' ? 'object-left' : el.align === 'center' ? 'object-center' : 'object-right'
                }`}
              />
            ) : (
              <Hand className="mb-1 h-10 w-10 opacity-70" aria-hidden />
            ))}
          {el.showName && (
            <p className="text-[18px] font-black uppercase leading-tight" style={{ fontSize: el.fontSize || undefined }}>
              {weapon.name}
            </p>
          )}
          {el.showAmmo &&
            (weapon.ammo ? (
              <p className="mt-0.5 text-[14px] font-black tabular-nums tracking-wide" style={{ color: el.color2 }}>
                {weapon.ammo}
              </p>
            ) : (
              <p className="text-[9px] font-black tracking-wide opacity-90">READY</p>
            ))}
          {el.showAmmo && weapon.ammo && weapon.reloadKey && (
            <p className="mt-1 text-[8px] font-bold tracking-wide opacity-40">{weapon.reloadKey} RELOAD</p>
          )}
        </div>
      );
    }
  }
}

/** Animation, opacity, panel and low-value flashing around one widget. */
export function HudItem({ el, data }: { el: HudElement; data: CustomHudData }) {
  const value = el.kind === 'health' ? data.hp : el.kind === 'energy' ? data.energy : 100;
  const low = el.lowAt > 0 && value < el.lowAt;
  const font = HUD_FONTS.find((f) => f.id === el.font)?.css;
  const panel = el.bg
    ? `${el.bg}${Math.round(el.bgOpacity * 255)
        .toString(16)
        .padStart(2, '0')}`
    : undefined;
  return (
    <div
      className="h-full w-full"
      style={
        {
          '--khud-c': el.color,
          opacity: el.opacity,
          fontFamily: font,
          letterSpacing: '0.06em',
          textShadow: '0 1px 0 rgba(0,0,0,0.85), 0 0 12px rgba(0,0,0,0.35)',
          background: panel,
          borderRadius: panel || el.border ? 10 : undefined,
          border: el.border ? `${el.border}px solid ${el.borderColor}` : undefined,
          boxShadow: el.glow ? `0 0 ${el.glow}px ${el.color}` : undefined,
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
      setScale(
        Math.max(0.3, Math.min(1.8, node.clientWidth / HUD_DESIGN_WIDTH, node.clientHeight / HUD_DESIGN_HEIGHT))
      );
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
  transform: `translate(-50%, -50%) rotate(${el.rotate}deg) scale(${scale * el.scale})`,
});

export const HudStyles = () => <style>{KEYFRAMES}</style>;

export const CustomHud: React.FC<{ settings: HudSettings; data: CustomHudData }> = ({ settings, data }) => {
  const ref = useRef<HTMLDivElement>(null);
  const scale = useHudScale(ref);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-[55] select-none overflow-hidden">
      <HudStyles />
      {settings.elements
        .filter((el) => !el.hidden)
        .map((el) => (
          <div key={el.id} style={hudBox(el, scale)}>
            <HudItem el={el} data={data} />
          </div>
        ))}
    </div>
  );
};
