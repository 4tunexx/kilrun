'use client';

import React, { useEffect, useRef, useState } from 'react';
import { eventMatchesBind, formatBindKey } from '@shared/key-bindings';
import { cleanAreas } from '../editor/map-areas';
import type { MapArea, MapDocument } from '../editor/map-document';
import type { GameConnection } from '../net/connection';
import type { NetObstacleState, NetPlatformState, NetPlayerState } from '../net/types';
import type { CtfMessage } from './ctf-hud';
import type { HillMessage } from './hill-hud';
import {
  areaAt, buildPlan, enemyShown, type MapPlan, ShotWatch, SPOT_RANGE, SPOT_RANGE_ROYALE, toMap,
} from './minimap-data';

const SIZE = 168;
/** Metres from edge to edge of the small map. */
const SPAN = 46;
const SPAN_ROYALE = 72;
const FRAME_MS = 50;

const LOOT_COLOR: Record<string, string> = { credits: '#fbbf24', armor: '#60a5fa', heal: '#4ade80' };
const TEAM_COLOR = { team_a: '#38bdf8', team_b: '#fb7185' } as const;

type Terrain = { canvas: HTMLCanvasElement; plan: MapPlan; scale: number };

/** Draws the still map once; it is only turned and moved after that. */
function drawTerrain(plan: MapPlan): Terrain | null {
  const w = plan.maxY - plan.minY;
  const h = plan.maxX - plan.minX;
  const scale = Math.min(10, 1600 / Math.max(w, h, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * scale));
  canvas.height = Math.max(1, Math.ceil(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (const p of plan.pads) {
    ctx.save();
    ctx.translate((plan.maxY - p.y) * scale, (plan.maxX - p.x) * scale);
    ctx.rotate(-p.yaw);
    ctx.globalAlpha = p.look.alpha;
    ctx.fillStyle = p.look.fill;
    const pw = Math.max(1, p.depth * scale);
    const ph = Math.max(1, p.width * scale);
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    if (p.look.edge) {
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = p.look.edge;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
    }
    ctx.restore();
  }
  return { canvas, plan, scale };
}

export interface MinimapProps {
  playersRef: React.MutableRefObject<Map<string, NetPlayerState>>;
  platformsRef: React.MutableRefObject<Map<number, NetPlatformState>>;
  obstaclesRef: React.MutableRefObject<Map<string, NetObstacleState>>;
  connectionRef: React.MutableRefObject<GameConnection | null>;
  docRef: React.MutableRefObject<MapDocument | null>;
  localSessionIdRef: React.MutableRefObject<string | null>;
  ctf: CtfMessage | null;
  hill: HillMessage | null;
  royale: boolean;
  /** The key bound to the full map. */
  mapKey: string;
}

/** Turns with you, drawn from the map's real walls and floors. `mapKey` opens the whole map. */
export function Minimap(props: MinimapProps) {
  const latest = useRef(props);
  latest.current = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [full, setFull] = useState(false);
  const [area, setArea] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || !eventMatchesBind(e, latest.current.mapKey)) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement as HTMLElement | null)?.tagName ?? '')) return;
      setFull((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let raf = 0;
    let drawnAt = 0;
    let padCount = -1;
    let drawnDoc: MapDocument | null = null;
    let areas: MapArea[] = [];
    let terrain: Terrain | null = null;
    const shots = new ShotWatch();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || now - drawnAt < FRAME_MS) return;
      drawnAt = now;
      const p = latest.current;
      if (p.platformsRef.current.size !== padCount || p.docRef.current !== drawnDoc) {
        drawnDoc = p.docRef.current;
        areas = cleanAreas(drawnDoc?.areas);
        padCount = p.platformsRef.current.size;
        const plan = buildPlan(p.platformsRef.current.values());
        terrain = plan && drawTerrain(plan);
      }
      const players = Array.from(p.playersRef.current.values());
      shots.update(players, now);
      const me = p.playersRef.current.get(p.localSessionIdRef.current ?? '');
      if (!me) return;

      const css = canvas.clientWidth || SIZE;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(css * ratio)) canvas.width = canvas.height = Math.round(css * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, css, css);

      const plan = terrain?.plan;
      const showAll = full && !!plan;
      const yaw = showAll ? 0 : me.cameraYaw;
      const cx = showAll ? (plan.minX + plan.maxX) / 2 : me.x;
      const cy = showAll ? (plan.minY + plan.maxY) / 2 : me.y;
      const span = showAll ? Math.max(plan.maxX - plan.minX, plan.maxY - plan.minY) * 1.04 : p.royale ? SPAN_ROYALE : SPAN;
      const scale = css / span;
      const at = (x: number, y: number): [number, number] => {
        const [u, v] = toMap(x - cx, y - cy, yaw, scale);
        return [css / 2 + u, css / 2 + v];
      };
      /** Keeps a goal on the rim when it is off the small map. */
      const pinned = (x: number, y: number): [number, number] => {
        const [u, v] = at(x, y);
        const m = 9;
        return showAll ? [u, v] : [Math.min(css - m, Math.max(m, u)), Math.min(css - m, Math.max(m, v))];
      };

      if (terrain) {
        ctx.save();
        ctx.translate(css / 2, css / 2);
        ctx.rotate(yaw);
        const k = scale / terrain.scale;
        ctx.scale(k, k);
        ctx.drawImage(terrain.canvas, -(terrain.plan.maxY - cy) * terrain.scale, -(terrain.plan.maxX - cx) * terrain.scale);
        ctx.restore();
      }

      const doc = p.docRef.current;
      const letter = (x: number, y: number, text: string, color: string) => {
        const [u, v] = pinned(x, y);
        ctx.fillStyle = 'rgba(8,12,20,.85)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(u, v, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = '900 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, u, v + 0.5);
      };

      if (showAll) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 12px sans-serif';
        for (const a of areas) {
          const [u, mid] = at(a.z, a.x);
          // Above the middle, where a flag or hill marker often sits.
          const v = mid - 16;
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,.8)';
          ctx.strokeText(a.name, u, v);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(a.name, u, v);
        }
      }

      const royale = p.royale ? p.connectionRef.current?.getBattleRoyaleSnapshot() : null;
      if (royale && royale.zone.radius > 0) {
        const [u, v] = at(royale.zone.x, royale.zone.y);
        ctx.fillStyle = 'rgba(220,38,38,.28)';
        ctx.beginPath();
        ctx.rect(0, 0, css, css);
        ctx.arc(u, v, royale.zone.radius * scale, 0, Math.PI * 2, true);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(u, v, royale.zone.radius * scale, 0, Math.PI * 2);
        ctx.stroke();
        if (royale.zone.target < royale.zone.radius) {
          ctx.strokeStyle = '#facc15';
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(u, v, royale.zone.target * scale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        for (const c of royale.loot) {
          const [lu, lv] = at(c.x, c.y);
          ctx.fillStyle = LOOT_COLOR[c.kind] ?? '#fbbf24';
          ctx.fillRect(lu - 2.5, lv - 2.5, 5, 5);
        }
      }

      // Goals: hill zones, flags, the finish line.
      for (const e of doc?.entities ?? []) {
        if (e.kind === 'control_point' && p.hill) {
          const owner = p.hill.points.find((q) => q.id === e.id)?.owner;
          letter(e.position[2], e.position[0], 'H', owner ? TEAM_COLOR[owner] : '#fde047');
        } else if (e.kind === 'finish') letter(e.position[2], e.position[0], 'F', '#4ade80');
      }
      for (const f of p.ctf?.flags ?? []) letter(f.x, f.y, '⚑', TEAM_COLOR[f.team]);

      const dot = (x: number, y: number, r: number, color: string) => {
        const [u, v] = at(x, y);
        ctx.fillStyle = color;
        ctx.strokeStyle = 'rgba(0,0,0,.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(u, v, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };
      p.obstaclesRef.current.forEach((o) => {
        if (o.id.startsWith('mon_') && o.active !== false) dot(o.x, o.y, o.monsterKind === 'boss' ? 7 : 3.2, '#ef4444');
      });
      const alive = players.filter((q) => q.isAlive !== false && q !== me);
      const friends = [me, ...alive.filter((q) => q.role === me.role)];
      const range = p.royale ? SPOT_RANGE_ROYALE : SPOT_RANGE;
      const epoch = Date.now();
      for (const q of alive) {
        if (q.role === me.role) dot(q.x, q.y, 3.8, '#38bdf8');
        else if (enemyShown(q, friends, shots.firedLately(q.sessionId, now), range, epoch)) dot(q.x, q.y, 3.8, '#ef4444');
      }

      // You: an arrow the way you look.
      const [u, v] = at(me.x, me.y);
      ctx.save();
      ctx.translate(u, v);
      ctx.rotate(yaw - me.cameraYaw);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0b1220';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(5.5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5.5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      setArea(areaAt(areas, me.x, me.y)?.name ?? '');
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [full]);

  const frame = 'overflow-hidden rounded-lg border border-white/25 bg-[#0b1220]/75 shadow-lg';
  return (
    <div className="pointer-events-none" style={{ width: SIZE }}>
      {full ? (
        <div className="fixed inset-0 z-[170] flex flex-col items-center justify-end gap-2 bg-black/45 pb-3">
          <canvas ref={canvasRef} className={`h-[min(100dvh-190px,86vw)] w-[min(100dvh-190px,86vw)] max-md:mb-auto max-md:mt-auto ${frame}`} role="img" aria-label="Full map" />
          <p className="text-xs font-bold text-white/80">{formatBindKey(props.mapKey)} to close</p>
        </div>
      ) : (
        <canvas ref={canvasRef} className={`block h-[168px] w-[168px] max-md:h-[112px] max-md:w-[112px] ${frame}`} role="img" aria-label="Minimap" />
      )}
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-bold text-white [text-shadow:0_1px_3px_rgba(0,0,0,.9)] max-md:w-[112px]">
        <span className="truncate">{area}</span>
        <span className="shrink-0 text-white/60 max-md:hidden">{formatBindKey(props.mapKey)} map</span>
      </div>
    </div>
  );
}
