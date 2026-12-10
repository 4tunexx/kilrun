'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { EditorEntity } from './map-document';
import {
  buildBridge,
  buildCover,
  buildHordeArena,
  buildParkour,
  buildPillarRing,
  buildZiggurat,
  buildPlatformRun,
  buildRoom,
  buildStairs,
  type BuildContext,
} from './structure-builders';

type Field = { key: string; label: string; value: number; step: number };

interface Piece {
  id: string;
  label: string;
  hint: string;
  fields: Field[];
  build: (ctx: BuildContext, v: Record<string, number>) => EditorEntity[];
}

const f = (key: string, label: string, value: number, step = 1): Field => ({ key, label, value, step });

const PIECES: Piece[] = [
  {
    id: 'room',
    label: 'Room',
    hint: 'Floor and four walls, with a doorway in front.',
    fields: [f('width', 'Width', 12), f('depth', 'Depth', 12), f('wallHeight', 'Wall height', 3, 0.5), f('doorWidth', 'Door (0 = none)', 2.4, 0.2)],
    build: (c, v) => buildRoom(c, v as never),
  },
  {
    id: 'stairs',
    label: 'Stairs',
    hint: 'Solid steps climbing away from you.',
    fields: [f('steps', 'Steps', 10), f('width', 'Width', 3, 0.5), f('stepHeight', 'Step height', 0.25, 0.05), f('stepDepth', 'Step depth', 0.5, 0.1)],
    build: (c, v) => buildStairs(c, v as never),
  },
  {
    id: 'run',
    label: 'Platform run',
    hint: 'A jumping course: spaced platforms you can climb or zig-zag.',
    fields: [f('count', 'Platforms', 8), f('size', 'Size', 2.5, 0.5), f('gap', 'Gap', 1.6, 0.2), f('rise', 'Rise each', 0.3, 0.1), f('zigzag', 'Zig-zag', 0, 0.5)],
    build: (c, v) => buildPlatformRun(c, v as never),
  },
  {
    id: 'arena',
    label: 'Horde arena',
    hint: 'Walled arena with four player spawns, enemy spawns and a healing pad.',
    fields: [f('size', 'Size', 28, 2), f('wallHeight', 'Wall height', 4, 0.5), f('enemySpawns', 'Enemy spawns', 4)],
    build: (c, v) => buildHordeArena(c, v as never),
  },
  {
    id: 'ziggurat',
    label: 'Ziggurat',
    hint: 'Stacked tiers shrinking upwards. A centrepiece to climb, or cover.',
    fields: [f('size', 'Bottom width', 12, 1), f('tiers', 'Tiers', 6), f('tierHeight', 'Tier height', 0.3, 0.05)],
    build: (c, v) => buildZiggurat(c, v as never),
  },
  {
    id: 'ring',
    label: 'Pillar ring',
    hint: 'Pillars in a circle.',
    fields: [f('count', 'Pillars', 10), f('radius', 'Radius', 8, 1), f('height', 'Height', 5, 0.5), f('thickness', 'Thickness', 1, 0.5)],
    build: (c, v) => buildPillarRing(c, v as never),
  },
  {
    id: 'bridge',
    label: 'Bridge',
    hint: 'A walkway with low rails, running away from you.',
    fields: [f('length', 'Length', 16, 1), f('width', 'Width', 3, 0.5), f('railHeight', 'Rail height (0 = none)', 0.8, 0.2)],
    build: (c, v) => buildBridge(c, v as never),
  },
  {
    id: 'parkour',
    label: 'Movement course',
    hint: 'Long walls and a hurdle, to try sliding, jumping and wall running.',
    fields: [f('length', 'Length', 40, 4), f('width', 'Width', 10), f('wallHeight', 'Wall height', 7)],
    build: (c, v) => buildParkour(c, v as never),
  },
  {
    id: 'cover',
    label: 'Cover',
    hint: 'Scattered blocks to hide behind. Good for arenas.',
    fields: [f('count', 'Blocks', 12), f('area', 'Spread', 20, 2), f('maxHeight', 'Max height', 2, 0.2)],
    build: (c, v) => buildCover(c, v as never),
  },
];

export function StructureBuilderDialog({
  onBuild,
  onClose,
}: {
  onBuild: (make: (ctx: BuildContext) => EditorEntity[]) => void;
  onClose: () => void;
}) {
  const [pieceId, setPieceId] = useState(PIECES[0]!.id);
  const piece = PIECES.find((p) => p.id === pieceId)!;
  const [typed, setTyped] = useState<Record<string, string>>({});
  const valueOf = (field: Field) => typed[`${piece.id}.${field.key}`] ?? String(field.value);

  const submit = () => {
    const values: Record<string, number> = {};
    for (const field of piece.fields) {
      const n = Number(valueOf(field).replace(',', '.'));
      values[field.key] = valueOf(field).trim() && Number.isFinite(n) ? n : field.value;
    }
    onBuild((ctx) => piece.build(ctx, values));
  };

  return (
    <div
      className="absolute inset-0 z-[70] flex items-start justify-center bg-black/50 p-4 pt-20"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-slate-950/95 p-4 shadow-2xl"
        aria-label="Build a structure"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-amber-200">Build</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-white/60 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PIECES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPieceId(p.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                p.id === piece.id
                  ? 'border-amber-400 bg-amber-500/25 text-white'
                  : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-white/55">{piece.hint}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {piece.fields.map((field) => (
            <label key={`${piece.id}.${field.key}`} className="block text-[11px] text-white/60">
              {field.label}
              <input
                type="number"
                step="any"
                value={valueOf(field)}
                onChange={(e) =>
                  setTyped((t) => ({ ...t, [`${piece.id}.${field.key}`]: e.target.value }))
                }
                className="mt-0.5 w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
              />
            </label>
          ))}
        </div>
        <button
          type="submit"
          className="mt-4 w-full rounded-xl border border-amber-400/60 bg-amber-500/35 py-2.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-amber-500/50"
        >
          Add {piece.label}
        </button>
        <p className="mt-2 text-[10px] text-white/40">
          Appears where the camera is looking, grouped and selected. Ctrl+Z removes it.
        </p>
      </form>
    </div>
  );
}
