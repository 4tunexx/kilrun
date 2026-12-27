'use client';

/** Editor for one of a weapon's own animations. */
import { useState } from 'react';
import type { ArmPart, WeaponMove, WeaponMoveKey, WeaponMoveKind } from '../map-document';
import {
  KEY_SNAP,
  MAX_MOVE_MS,
  MIN_MOVE_MS,
  MOVE_PRESETS,
  sampleMove,
  upsertKey,
} from '../../entities/weapon-move-keys';
import { Btn, fieldClass, NumberField, Section } from './studio-ui';

export const MOVE_NAMES: Record<WeaponMoveKind, string> = {
  inspect: 'F — inspect',
  flourish: 'F F — flourish',
  reload: 'Reload',
  fire: 'Fire / swing',
  equip: 'Draw',
};

export const ARM_LABELS: [ArmPart, string][] = [
  ['rightUpper', 'Right shoulder'],
  ['rightLower', 'Right elbow'],
  ['rightHand', 'Right wrist'],
  ['leftUpper', 'Left shoulder'],
  ['leftLower', 'Left elbow'],
  ['leftHand', 'Left wrist'],
];

type Vec3 = [number, number, number];

function Sliders({
  labels,
  value,
  min,
  max,
  step,
  onChange,
}: {
  labels: [string, string, string];
  value: Vec3;
  min: number;
  max: number;
  step: number;
  onChange: (v: Vec3) => void;
}) {
  return (
    <>
      {labels.map((label, i) => (
        <label key={label} className="block text-[10px] text-white/55">
          {label}: {Number(value[i]!.toFixed(2))}
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value[i]}
            onChange={(e) => {
              const next = [...value] as Vec3;
              next[i] = Number(e.target.value);
              onChange(next);
            }}
            className="block w-full"
          />
        </label>
      ))}
    </>
  );
}

export function MovePanel({
  kind,
  move,
  builtInMs,
  at,
  onScrub,
  onChange,
  part,
  onPart,
}: {
  kind: WeaponMoveKind;
  /** The joint the sliders act on, shared with the 3D view. */
  part: ArmPart;
  onPart: (part: ArmPart) => void;
  /** Undefined = the built-in animation plays. */
  move: WeaponMove | undefined;
  builtInMs: number;
  /** 0..1 position on the timeline. */
  at: number;
  onScrub: (at: number) => void;
  onChange: (move: WeaponMove | undefined) => void;
}) {
  const [copied, setCopied] = useState<WeaponMoveKey | null>(null);

  if (!move) {
    return (
      <Section title={MOVE_NAMES[kind]}>
        <p className="text-[10px] text-white/55">
          The built-in animation is playing. Start your own to change it for this weapon.
        </p>
        <div className="flex flex-wrap gap-1">
          <Btn
            onClick={() => {
              onScrub(0.5);
              onChange({ ms: builtInMs, keys: [] });
            }}
          >
            Blank
          </Btn>
          {MOVE_PRESETS.filter((p) => p.kinds.includes(kind)).map((p) => (
            <Btn key={p.id} onClick={() => onChange(structuredClone(p.move))}>
              {p.label}
            </Btn>
          ))}
        </div>
      </Section>
    );
  }

  const here = move.keys.find((k) => Math.abs(k.t - at) <= KEY_SNAP);
  const sample = sampleMove(move, at);
  const current: WeaponMoveKey = here ?? { t: at, pos: sample.pos, rot: sample.rot, arms: sample.arms, hand: sample.hand };
  const arm = current.arms?.[part] ?? [0, 0, 0];
  // Any slider writes a key at the current time.
  const edit = (patch: Partial<WeaponMoveKey>) => onChange(upsertKey(move, { ...current, ...patch }));
  const times = move.keys.map((k) => k.t);
  const previous = [...times].reverse().find((t) => t < at - KEY_SNAP);
  const next = times.find((t) => t > at + KEY_SNAP);

  return (
    <>
      <Section title={MOVE_NAMES[kind]}>
        <NumberField
          label="s"
          value={move.ms / 1000}
          step={0.1}
          onChange={(s) =>
            s * 1000 >= MIN_MOVE_MS && s * 1000 <= MAX_MOVE_MS && onChange({ ...move, ms: Math.round(s * 1000) })
          }
        />
        <div className="flex flex-wrap gap-1">
          {times.map((t) => (
            <Btn key={t} active={Math.abs(t - at) <= KEY_SNAP} onClick={() => onScrub(t)}>
              {Math.round(t * 100)}%
            </Btn>
          ))}
          {!times.length && <span className="text-[10px] text-white/40">No keys yet: move a slider.</span>}
        </div>
        <div className="flex flex-wrap gap-1">
          <Btn disabled={previous === undefined} onClick={() => onScrub(previous!)}>
            ◀ Key
          </Btn>
          <Btn disabled={next === undefined} onClick={() => onScrub(next!)}>
            Key ▶
          </Btn>
          <Btn disabled={Boolean(here)} onClick={() => edit({})}>
            ＋ Key here
          </Btn>
          <Btn disabled={!here} onClick={() => onChange({ ...move, keys: move.keys.filter((k) => k !== here) })}>
            Delete key
          </Btn>
          <Btn onClick={() => setCopied(structuredClone(current))}>Copy</Btn>
          <Btn disabled={!copied} onClick={() => copied && edit({ ...structuredClone(copied), t: at })}>
            Paste
          </Btn>
          <Btn onClick={() => edit({ pos: [0, 0, 0], rot: [0, 0, 0], arms: undefined, hand: undefined })}>Normal hold</Btn>
          <Btn
            onClick={() =>
              onChange({ ...move, keys: move.keys.map((k) => ({ ...k, t: 1 - k.t })).sort((a, b) => a.t - b.t) })
            }
          >
            Reverse
          </Btn>
          <Btn danger onClick={() => onChange(undefined)}>
            Use built-in
          </Btn>
        </div>
      </Section>

      <Section title="Weapon">
        <Sliders
          labels={['Left / right (m)', 'Up / down (m)', 'Forward / back (m)']}
          value={current.pos}
          min={-0.5}
          max={0.5}
          step={0.01}
          onChange={(pos) => edit({ pos })}
        />
        <Sliders
          labels={['Nose up / down (°)', 'Turn left / right (°)', 'Roll (°)']}
          value={current.rot}
          min={-720}
          max={720}
          step={5}
          onChange={(rot) => edit({ rot })}
        />
      </Section>

      <Section title="Left hand">
        <Sliders
          labels={['Left / right (m)', 'Up / down (m)', 'Forward / back (m)']}
          value={current.hand ?? [0, 0, 0]}
          min={-0.5}
          max={0.5}
          step={0.01}
          onChange={(hand) => edit({ hand })}
        />
      </Section>

      <Section title="Arms">
        <select className={fieldClass} value={part} onChange={(e) => onPart(e.target.value as ArmPart)} aria-label="Joint">
          {ARM_LABELS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
              {current.arms?.[id]?.some(Boolean) ? ' •' : ''}
            </option>
          ))}
        </select>
        <Sliders
          labels={['Raise / lower (°)', 'Out / in (°)', 'Twist (°)']}
          value={arm}
          min={-180}
          max={180}
          step={1}
          onChange={(v) => edit({ arms: { ...current.arms, [part]: v } })}
        />
      </Section>
    </>
  );
}
