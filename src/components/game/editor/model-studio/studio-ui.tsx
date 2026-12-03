'use client';

import type { MutableRefObject, ReactNode } from 'react';
import type { EditorEntity, MapDocument, PlayerAnimSlot } from '../map-document';
import type { StudioWeapon } from './weapon-list';
import type { LoadedPlayerAvatar } from '../player-avatar';
import type { StudioViewport, ViewportEvents } from './studio-viewport';

export interface ModeHandlers extends Partial<ViewportEvents> {
  frame?(dt: number): void;
  /** Return true when the key was used (stops the browser default). */
  key?(e: KeyboardEvent, down: boolean): boolean | void;
}

/** "Pose this" from the weapon screen: what Animate should open. */
export interface PoseRequest {
  weapon: StudioWeapon;
  slot: PlayerAnimSlot;
}

export interface StudioContext {
  vp: StudioViewport;
  avatar: { clips: LoadedPlayerAvatar['animations']; clipNames: string[]; bones: string[] };
  entity: EditorEntity;
  doc: MapDocument;
  saveEntity(patch: Partial<EditorEntity>): void;
  saveDoc(change: (doc: MapDocument) => MapDocument): void;
  handlers: MutableRefObject<ModeHandlers>;
  notify(title: string, description?: string): void;
  /** Switch to Animate with this weapon in hand and that slot's take open. */
  poseWeapon(request: PoseRequest): void;
  /** Returns a pending request once. */
  takePoseRequest(): PoseRequest | null;
}

export function Btn({
  children,
  onClick,
  active,
  disabled,
  danger,
  title,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
  className?: string;
}) {
  const tone = active
    ? 'bg-amber-400 text-black border-amber-300'
    : danger
      ? 'border-red-500/40 text-red-300 hover:bg-red-500/15'
      : 'border-white/15 text-white/80 hover:bg-white/10';
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={(e) => {
        // Keep keyboard shortcuts working after a click.
        e.currentTarget.blur();
        onClick?.();
      }}
      className={`rounded border px-2 py-1 text-[11px] leading-tight disabled:opacity-35 disabled:pointer-events-none ${tone} ${className}`}
    >
      {children}
    </button>
  );
}

export function Section({ title, children, extra }: { title: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className="border-b border-white/10 p-2 space-y-1.5">
      <header className="flex items-center justify-between gap-2">
        <h4 className="text-[10px] font-semibold uppercase tracking-wider text-white/45">{title}</h4>
        {extra}
      </header>
      {children}
    </section>
  );
}

export const fieldClass =
  'w-full rounded border border-white/15 bg-[#0b1220] px-1.5 py-1 text-[11px] text-white outline-none focus:border-amber-300';

export function NumberField({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center gap-1 text-[10px] text-white/50">
      <span className="w-3 uppercase">{label}</span>
      <input
        type="number"
        step={step}
        className={fieldClass}
        value={Number(value.toFixed(3))}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
      />
    </label>
  );
}
