'use client';

/**
 * Sound Studio test play. Walk, sprint, jump and shoot and hear exactly what the
 * match plays: your own sounds, or what you hear when someone else does it.
 * The strip underneath shows every sound as it starts and how long it is heard.
 */
import { useEffect, useRef, useState } from 'react';
import { WEAPON_PACK, weaponPackModelUrl } from '@shared/weapon-pack';
import { weaponSfxFamily, SOUND_EVENTS } from '@shared/sound-events';
import {
  DOUBLE_JUMP_VELOCITY,
  FLIP_DURATION_MS,
  GRAVITY,
  JUMP_VELOCITY,
  SLIDE_DURATION_MS,
  WALL_JUMP_VERT_VEL,
} from '@shared/sim-constants';
import { MovementSounds } from '../../effects/movement-sfx';
import { GaitKeys } from '../../input/gait';
import { playSound, subscribeSoundPlays } from '../../effects/soundboard';
import { playMoveSfx, playWeaponFireSfx, playWeaponReloadSfx } from '../../effects/weapon-sfx';
import {
  collectRemotePlayerCues,
  playSpatialCues,
  volumeAtDistance,
  type RemoteSfxPrev,
} from '../../effects/spatial-sfx';
import { cn } from '@/lib/utils';

const SURFACES = ['ground', 'water', 'ice', 'sand'] as const;
const WINDOW_MS = 6000;

/** One weapon of each sound family. */
const GUNS = Array.from(
  new Map(
    WEAPON_PACK.map((w) => [weaponSfxFamily(weaponPackModelUrl(w)) ?? w.category, w] as const)
  ),
  ([family, def]) => ({ family, def, url: weaponPackModelUrl(def) })
);

interface Held {
  walk: boolean;
  run: boolean;
  sprint: boolean;
  crouch: boolean;
  fire: boolean;
}

interface Body {
  y: number;
  vy: number;
  slideUntil: number;
  flipUntil: number;
  jumps: number;
  x: number;
  ammo: number;
  attackSeq: number;
  reloadEndsAt: number;
}

interface Play {
  key: string;
  at: number;
  seconds: number;
}

const labelOf = (key: string) => SOUND_EVENTS.find((e) => e.key === key)?.label ?? key;

export function TestBench({ onSelect }: { onSelect: (eventKey: string) => void }) {
  const [held, setHeld] = useState<Held>({ walk: false, run: false, sprint: false, crouch: false, fire: false });
  const [surface, setSurface] = useState<(typeof SURFACES)[number]>('ground');
  const [family, setFamily] = useState(GUNS[0]!.family);
  const [listen, setListen] = useState<'you' | 'other'>('you');
  const [distance, setDistance] = useState(8);
  const [plays, setPlays] = useState<Play[]>([]);
  const [clock, setClock] = useState(0);
  const [state, setState] = useState('Standing still');

  const gun = GUNS.find((g) => g.family === family) ?? GUNS[0]!;
  const live = useRef({ held, surface, gun, listen, distance });
  live.current = { held, surface, gun, listen, distance };

  const keys = useRef(new Set<string>());
  const gaitKeys = useRef(new GaitKeys());
  const body = useRef<Body>({
    y: 0,
    vy: 0,
    slideUntil: 0,
    flipUntil: 0,
    jumps: 0,
    x: 0,
    ammo: gun.def.magSize,
    attackSeq: 0,
    reloadEndsAt: 0,
  });
  const movement = useRef(new MovementSounds());
  const remote = useRef<RemoteSfxPrev | undefined>(undefined);
  const lastShotAt = useRef(0);

  useEffect(() => {
    body.current.ammo = gun.def.magSize;
    body.current.reloadEndsAt = 0;
  }, [gun]);

  useEffect(
    () =>
      subscribeSoundPlays(({ eventKey, seconds }) => {
        const at = performance.now();
        setPlays((list) => [...list.filter((p) => at - p.at < WINDOW_MS), { key: eventKey, at, seconds }]);
      }),
    []
  );

  const own = () => live.current.listen === 'you';

  const shoot = () => {
    const { gun: g } = live.current;
    const now = performance.now();
    const b = body.current;
    const auto = g.def.fireMode === 'auto';
    if (now - lastShotAt.current < g.def.cooldownMs) return;
    if (Date.now() < b.reloadEndsAt) return;
    lastShotAt.current = now;
    if (g.def.magSize > 0 && b.ammo <= 0) {
      if (own()) playSound('weapon_empty');
      return;
    }
    if (g.def.magSize > 0) b.ammo -= 1;
    else b.attackSeq += 1;
    if (own()) {
      playWeaponFireSfx(g.url, g.def.kind, {
        autoCooldownMs: auto ? g.def.cooldownMs : undefined,
      });
    }
  };

  const reload = () => {
    const g = live.current.gun.def;
    const b = body.current;
    if (g.magSize <= 0 || b.ammo >= g.magSize || Date.now() < b.reloadEndsAt) return;
    b.reloadEndsAt = Date.now() + g.reloadMs;
    if (own()) playWeaponReloadSfx(live.current.gun.url, { durationMs: g.reloadMs });
  };

  const jump = () => {
    const b = body.current;
    if (b.y <= 0) {
      b.vy = JUMP_VELOCITY;
      b.jumps = 1;
    } else if (b.jumps === 1) {
      b.vy = DOUBLE_JUMP_VELOCITY;
      b.jumps = 2;
      if (own()) playSound('double_jump');
    }
  };

  const wallJump = () => {
    const b = body.current;
    b.vy = WALL_JUMP_VERT_VEL;
    b.y = Math.max(b.y, 0.2);
    b.jumps = 1;
    if (own()) playMoveSfx('wall_jump');
  };

  const slide = () => (body.current.slideUntil = performance.now() + SLIDE_DURATION_MS / 2);
  const flip = () => {
    const b = body.current;
    b.flipUntil = performance.now() + FLIP_DURATION_MS;
    if (b.y <= 0) b.vy = JUMP_VELOCITY * 0.55;
  };

  const once = (eventKey: string) => playSound(eventKey, own() ? undefined : { volume: volumeAtDistance(distance) });

  useEffect(() => {
    const sounds = movement.current;
    let raf = 0;
    let last = performance.now();
    let shownAt = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { held: h, surface: s, gun: g, listen: who, distance: far } = live.current;
      const k = keys.current;
      const b = body.current;
      const walking = h.walk || ['w', 'a', 's', 'd'].some((x) => k.has(x));
      const crouching = h.crouch || k.has('c');
      const sliding = now < b.slideUntil && b.y <= 0;
      const keyGait = gaitKeys.current.update(k.has('shift'));
      const upright = walking && !crouching && b.y <= 0;
      const sprinting = (h.sprint || keyGait.sprint) && upright;
      const running = !sprinting && (h.run || !keyGait.walk) && upright;
      if (b.y > 0 || b.vy > 0) {
        b.vy -= GRAVITY * dt;
        b.y += b.vy * dt;
        if (b.y <= 0) {
          b.y = 0;
          b.vy = 0;
          b.jumps = 0;
        }
      }
      if (walking || sliding) b.x += dt * (sprinting ? 6.8 : running ? 5 : 3);
      if (b.reloadEndsAt && Date.now() >= b.reloadEndsAt) {
        b.reloadEndsAt = 0;
        b.ammo = g.def.magSize;
      }
      if ((h.fire || k.has('f')) && g.def.fireMode === 'auto') shoot();

      const frame = {
        moving: walking,
        grounded: b.y <= 0,
        sprinting,
        walking: !running && !sprinting,
        sliding,
        flipping: now < b.flipUntil,
        crouching,
        vz: b.vy,
        surface: s === 'ground' ? null : s,
      };
      if (who === 'you') {
        remote.current = undefined;
        sounds.tick(frame, now);
      } else {
        sounds.stop();
        // The same diffing the match runs on other players' synced state.
        const { cues, next } = collectRemotePlayerCues(
          remote.current,
          {
            x: far + (b.x % 2),
            y: 0,
            z: b.y,
            vz: b.vy,
            health: 100,
            isAlive: true,
            isGrounded: frame.grounded,
            isSprinting: sprinting,
            isSliding: sliding,
            isFlipping: frame.flipping,
            isCrouching: crouching,
            weaponId: g.url,
            weaponKind: g.def.kind,
            weaponMagSize: g.def.magSize,
            weaponCooldownMs: g.def.cooldownMs,
            weaponFireMode: g.def.fireMode,
            weaponReloadMs: g.def.reloadMs,
            ammoInMag: b.ammo,
            reloadEndsAt: b.reloadEndsAt,
            attackSeq: b.attackSeq,
          },
          { x: 0, y: 0, z: 0 },
          Date.now()
        );
        remote.current = next;
        playSpatialCues(cues, 'bench');
      }
      if (now - shownAt > 80) {
        shownAt = now;
        setClock(now);
        setState(
          [
            !frame.grounded ? 'In the air' : sliding ? 'Sliding' : sprinting ? 'Sprinting' : running ? 'Running' : walking ? 'Walking' : 'Standing still',
            crouching ? 'crouched' : '',
            g.def.magSize > 0 ? `${b.ammo}/${g.def.magSize} rounds` : '',
            b.reloadEndsAt ? 'reloading' : '',
          ]
            .filter(Boolean)
            .join(' · ')
        );
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      sounds.stop();
    };
    // `shoot` only reads refs, so the loop never needs restarting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKey = (e: React.KeyboardEvent, down: boolean) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    if (!['w', 'a', 's', 'd', 'c', 'f', 'r', 'q', 'v', ' ', 'shift'].includes(k)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!down) {
      keys.current.delete(k);
      return;
    }
    keys.current.add(k);
    if (e.repeat) return;
    if (k === ' ') jump();
    else if (k === 'q') slide();
    else if (k === 'v') flip();
    else if (k === 'r') reload();
    else if (k === 'f') shoot();
  };

  const toggle = (id: 'walk' | 'run' | 'sprint' | 'crouch') =>
    setHeld((h) => {
      const next = { ...h, [id]: !h[id] };
      // Running and sprinting are ways of moving, and only one at a time.
      if ((id === 'run' || id === 'sprint') && next[id]) {
        next.walk = true;
        next[id === 'run' ? 'sprint' : 'run'] = false;
      }
      if (id === 'walk' && !next.walk) next.run = next.sprint = false;
      return next;
    });

  const rows = Array.from(new Set(plays.filter((p) => clock - p.at < WINDOW_MS).map((p) => p.key)));

  return (
    <section
      aria-label="Test play"
      tabIndex={0}
      onKeyDown={(e) => onKey(e, true)}
      onKeyUp={(e) => onKey(e, false)}
      onBlur={() => keys.current.clear()}
      className="space-y-3 rounded-xl border border-white/10 bg-black/25 p-3 focus:border-sky-400/50 focus:outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-black uppercase tracking-wide text-white/70">Test play</h4>
        <span className="text-[11px] text-sky-200" aria-live="off">
          {state}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Chip active={listen === 'you'} onClick={() => setListen('you')}>
          Your sounds
        </Chip>
        <Chip active={listen === 'other'} onClick={() => setListen('other')}>
          Another player
        </Chip>
        {listen === 'other' && (
          <label className="flex items-center gap-1.5 text-[10px] text-white/55">
            {distance} m away ({Math.round(volumeAtDistance(distance) * 100)}%)
            <input
              type="range"
              min={0}
              max={42}
              value={distance}
              onChange={(e) => setDistance(Number(e.target.value))}
            />
          </label>
        )}
      </div>

      <Row title="Move">
        <Chip active={held.walk} onClick={() => toggle('walk')}>
          Walk
        </Chip>
        <Chip active={held.run} onClick={() => toggle('run')}>
          Run
        </Chip>
        <Chip active={held.sprint} onClick={() => toggle('sprint')}>
          Sprint
        </Chip>
        <Chip active={held.crouch} onClick={() => toggle('crouch')}>
          Crouch
        </Chip>
        <Chip onClick={jump}>Jump</Chip>
        <Chip onClick={wallJump}>Wall jump</Chip>
        <Chip onClick={slide}>Slide</Chip>
        <Chip onClick={flip}>Flip</Chip>
        <select
          aria-label="Ground surface"
          value={surface}
          onChange={(e) => setSurface(e.target.value as (typeof SURFACES)[number])}
          className="rounded border border-white/10 bg-slate-900 px-1.5 py-1 text-[11px] text-white"
        >
          {SURFACES.map((s) => (
            <option key={s} value={s}>
              on {s}
            </option>
          ))}
        </select>
      </Row>

      <Row title="Weapon">
        <select
          aria-label="Test weapon"
          value={family}
          onChange={(e) => setFamily(e.target.value as typeof family)}
          className="rounded border border-white/10 bg-slate-900 px-1.5 py-1 text-[11px] text-white"
        >
          {GUNS.map((g) => (
            <option key={g.family} value={g.family}>
              {g.family} · {g.def.fireMode}
            </option>
          ))}
        </select>
        <Chip onClick={shoot}>Fire once</Chip>
        {gun.def.fireMode === 'auto' && (
          <Chip active={held.fire} onClick={() => setHeld((h) => ({ ...h, fire: !h.fire }))}>
            Hold trigger
          </Chip>
        )}
        <Chip onClick={reload}>Reload</Chip>
        <Chip onClick={() => once('weapon_zoom')}>Zoom</Chip>
      </Row>

      <Row title="Match">
        <Chip onClick={() => once('hit_taken')}>Get hit</Chip>
        <Chip onClick={() => once('player_death')}>Die</Chip>
        <Chip onClick={() => once('respawn')}>Respawn</Chip>
        <Chip onClick={() => once('checkpoint')}>Checkpoint</Chip>
        <Chip onClick={() => once('finish_line')}>Finish</Chip>
      </Row>

      <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2">
        <p className="mb-1 text-[10px] text-white/35">Last {WINDOW_MS / 1000} seconds — bar length is how long each sound is heard</p>
        <div className="min-h-[44px] space-y-1">
          {rows.length === 0 && <p className="text-[11px] text-white/30">Nothing playing.</p>}
          {rows.map((key) => (
            <div key={key} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelect(key)}
                title="Edit this sound"
                className="w-32 shrink-0 truncate text-left text-[10px] text-white/60 hover:text-white"
              >
                {labelOf(key)}
              </button>
              <div className="relative h-3 flex-1 overflow-hidden rounded bg-white/5">
                {plays
                  .filter((p) => p.key === key)
                  .map((p) => {
                    const age = clock - p.at;
                    const width = Math.min(p.seconds * 1000, Math.max(0, age));
                    return (
                      <span
                        key={p.at}
                        className="absolute inset-y-0 border-l border-sky-200 bg-sky-500/55"
                        style={{
                          right: `${((age - width) / WINDOW_MS) * 100}%`,
                          width: `${(width / WINDOW_MS) * 100}%`,
                        }}
                      />
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[10px] text-white/35">
        Click here, then: WASD walk · Shift sprint · C crouch · Space jump (twice to double) · Q slide · V flip · F fire · R reload
      </p>
    </section>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-14 text-[10px] font-bold uppercase text-white/35">{title}</span>
      {children}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  title,
  disabled,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40',
        active
          ? 'border-sky-400/60 bg-sky-500/25 text-white'
          : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
      )}
    >
      {children}
    </button>
  );
}
