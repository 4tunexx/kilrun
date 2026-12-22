'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ensureAnimation,
  PLAYER_ANIM_SLOTS,
  resolvePlayerBindings,
  type PlayerAnimSlot,
} from '../map-document';
import { gripFor, mapStanceFor } from '../../entities/weapon-grip';
import type { PlayerAnimFrame } from '../../entities/player-anim-controller';
import type { WeaponStance } from '@shared/weapon-stance';
import { fromThreeClip, poseAt, type EditClip } from './anim-doc';
import { initialTestPlay, stepTestPlay } from './test-play';
import { IDLE_FRAME } from './studio-viewport';
import { studioWeapons, weaponAttachment } from './weapon-list';
import { Btn, fieldClass, Section, type StudioContext } from './studio-ui';
import { MovementSounds } from '../../effects/movement-sfx';
import { RUN_ANIM_MIN_SPEED } from '../../entities/player-anim-select';
import { GaitKeys } from '../../input/gait';
import { playWeaponFireSfx, playWeaponReloadSfx } from '../../effects/weapon-sfx';
import { playSound, preloadSoundboard } from '../../effects/soundboard';
import { shotKickStrength } from '../../entities/weapon-procedural-anim';
import { resolveWeaponCombat } from '@/lib/weapons';
import { weaponSfxFamily } from '@shared/sound-events';
import { customMoveSoundKey } from '@shared/custom-moves';

const SLOT_GROUPS: [string, PlayerAnimSlot[]][] = [
  ['Movement', ['idle', 'walk', 'run', 'back', 'strafe_left', 'strafe_right']],
  ['Air', ['jump', 'fall', 'land', 'heavy_land', 'flip']],
  ['Crouch & slide', ['crouch', 'crouch_walk', 'crouch_enter', 'crouch_exit', 'crouch_sprint', 'slide']],
  ['Actions', ['attack', 'punch', 'reload', 'rifle_reload', 'aim', 'equip', 'hit', 'die']],
  ['Pistol & SMG', ['pistol_idle', 'pistol_walk', 'pistol_run']],
  ['Long guns', ['rifle_idle', 'rifle_walk', 'rifle_run']],
  ['Melee', ['melee_idle', 'melee_attack']],
];

const STANCES: WeaponStance[] = ['unarmed', 'pistol', 'rifle', 'melee'];

const KEYS =
  'WASD walk · Shift run (tap + hold sprint) · C crouch · Space jump · Q slide · V flip · T aim · F attack · R reload · H hit · K die/revive · X holster · 1-4 weapon · drag view to turn';

export function PlayMode({ ctx }: { ctx: StudioContext }) {
  const { vp, avatar, entity, doc } = ctx;
  const bindings = useMemo(
    () => resolvePlayerBindings(entity.playerAnims, avatar.clipNames),
    [entity.playerAnims, avatar.clipNames]
  );
  const blendMs = entity.animation?.blendMs ?? 120;
  const weapons = useMemo(() => studioWeapons(doc), [doc]);

  const [stance, setStance] = useState<WeaponStance>('unarmed');
  const [picked, setPicked] = useState<Partial<Record<WeaponStance, string>>>({});
  const [drawn, setDrawn] = useState(true);
  const [toggles, setToggles] = useState({ forward: false, run: false, sprint: false, crouch: false, aim: false });
  const [preview, setPreview] = useState<string | null>(null);
  const [readout, setReadout] = useState({ base: '', upper: '', speed: 0 });
  const [sound, setSound] = useState(true);

  const choices = weapons.filter((w) => w.stance === stance);
  const weapon = choices.find((w) => w.url === picked[stance]) ?? choices[0];

  const keys = useRef(new Set<string>());
  const gaitKeys = useRef(new GaitKeys());
  const edges = useRef({ jump: false, slide: false, flip: false });
  const sandbox = useRef(initialTestPlay());
  const frame = useRef<PlayerAnimFrame>(IDLE_FRAME);
  const custom = useRef<{ id: string; until: number } | null>(null);
  const previewClip = useRef<{ clip: EditClip; time: number } | null>(null);
  const shown = useRef('');
  const live = useRef({ toggles, drawn, sound });
  live.current = { toggles, drawn, sound };
  const sounds = useRef(new MovementSounds());
  const lastShotAt = useRef(0);
  const wasAiming = useRef(false);

  useEffect(() => {
    preloadSoundboard();
    const movement = sounds.current;
    return () => movement.stop();
  }, []);

  /** One shot or swing, at the weapon's own rate: animation and sound. */
  const fire = () => {
    const controller = vp.animController();
    if (!controller) return;
    const combat = weapon && stance !== 'unarmed' ? resolveWeaponCombat(weaponAttachment(doc, weapon)) : null;
    const gap = combat?.cooldownMs || 500;
    if (performance.now() - lastShotAt.current < gap) return;
    lastShotAt.current = performance.now();
    setDrawn(true);
    controller.triggerAttack(stance === 'unarmed' ? 'punch' : 'attack', gap);
    if (stance === 'pistol' || stance === 'rifle') {
      controller.triggerShot(shotKickStrength(weaponSfxFamily(weapon?.url)));
    }
    if (live.current.sound) {
      playWeaponFireSfx(weapon?.url, !combat || stance === 'melee' ? 'melee' : combat.kind, {
        autoCooldownMs: combat?.fireMode === 'auto' ? gap : undefined,
      });
    }
  };

  const reload = () => {
    const ms = vp.animController()?.triggerReload();
    if (ms && live.current.sound) playWeaponReloadSfx(weapon?.url, { durationMs: ms });
  };

  const customMove = (id: string, durationMs: number) => {
    custom.current = { id, until: performance.now() + durationMs };
    if (live.current.sound) playSound(customMoveSoundKey(id));
  };

  useEffect(() => {
    vp.setSelection([], 'rotate');
    vp.setFollow(true);
    return () => {
      vp.stopSim();
      vp.setFollow(false);
    };
  }, [vp]);

  // (Re)start the game's controller whenever what it plays changes.
  const bindingKey = JSON.stringify(bindings);
  const weaponUrl = stance === 'unarmed' ? undefined : weapon?.url;
  const gripKey = JSON.stringify(gripFor(doc, weaponUrl) ?? null);
  useEffect(() => {
    if (preview) return;
    const controller = vp.startSim(
      bindings,
      { frame: () => frame.current, paused: () => false, drawn: () => live.current.drawn },
      blendMs / 1000,
      doc.customMoves
    );
    const target = weapons.find((w) => w.url === weaponUrl);
    if (controller && target) {
      void vp
        .setWeapon(
          weaponAttachment(doc, target),
          mapStanceFor(doc.weaponDef, target.url),
          gripFor(doc, target.url)
        )
        .then(() => vp.animController()?.triggerEquip());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp, bindingKey, blendMs, weaponUrl, gripKey, preview, avatar.clips]);

  useEffect(() => {
    if (!preview) {
      previewClip.current = null;
      return;
    }
    const source = avatar.clips.find((c) => c.name === preview);
    previewClip.current = source ? { clip: fromThreeClip(source), time: 0 } : null;
  }, [preview, avatar.clips]);

  const act = (what: string) => {
    const controller = vp.animController();
    if (what === 'jump' || what === 'slide' || what === 'flip') edges.current[what] = true;
    else if (what === 'attack') fire();
    else if (what === 'reload') reload();
    else if (what === 'hit') {
      controller?.triggerHit();
      if (live.current.sound) playSound('hit_taken');
    } else if (what === 'die') {
      sandbox.current.dead = !sandbox.current.dead;
      if (live.current.sound) playSound(sandbox.current.dead ? 'player_death' : 'respawn');
    }
    else if (what === 'holster') setDrawn((d) => !d);
  };

  const pickStance = (next: WeaponStance) => {
    setStance(next);
    setDrawn(true);
  };

  const onFrame = (dt: number) => {
    const p = previewClip.current;
    if (p) {
      p.time = (p.time + dt) % p.clip.duration;
      vp.applyPose(poseAt(p.clip, p.time));
      return;
    }
    const k = keys.current;
    const t = live.current.toggles;
    const axis = (plus: string[], minus: string[]) =>
      (plus.some((x) => k.has(x)) ? 1 : 0) - (minus.some((x) => k.has(x)) ? 1 : 0);
    const yaw = vp.cameraYaw();
    const result = stepTestPlay(
      sandbox.current,
      {
        fwd: axis(['w', 'arrowup'], ['s', 'arrowdown']) || (t.forward ? 1 : 0),
        right: axis(['d', 'arrowright'], ['a', 'arrowleft']),
        run: k.has('shift') || t.run || t.sprint,
        sprint: gaitKeys.current.update(k.has('shift')).sprint || t.sprint,
        crouch: k.has('c') || t.crouch,
        aim: t.aim,
        ...edges.current,
      },
      yaw,
      dt
    );
    edges.current = { jump: false, slide: false, flip: false };
    sandbox.current = result.state;
    const move = custom.current && performance.now() < custom.current.until ? custom.current.id : undefined;
    frame.current = { ...result.frame, customMoveId: move };
    const f = result.frame;
    if (live.current.sound) {
      sounds.current.tick({
        moving: f.moving,
        grounded: f.grounded,
        sprinting: f.sprint && f.moving && f.grounded,
        walking: f.speed < RUN_ANIM_MIN_SPEED,
        sliding: f.sliding,
        flipping: f.flipping,
        crouching: f.crouch,
        vz: result.state.vy,
      });
      if (f.aiming && !wasAiming.current) playSound('weapon_zoom');
    } else sounds.current.stop();
    wasAiming.current = f.aiming;
    // Holding F keeps an automatic weapon firing, as it does in a match.
    if (k.has('f') && weapon && stance !== 'unarmed') {
      if (resolveWeaponCombat(weaponAttachment(doc, weapon)).fireMode === 'auto') fire();
    }
    vp.setActor(result.state.x, result.state.y, result.state.z, yaw);
    const controller = vp.animController();
    if (controller) {
      const base = controller.baseClipName ?? '';
      const upper = controller.upperClipName ?? '';
      const speed = Math.round(result.frame.speed * 10) / 10;
      const key = `${base}|${upper}|${speed}`;
      if (key !== shown.current) {
        shown.current = key;
        setReadout({ base, upper, speed });
      }
    }
  };

  const onKey = (e: KeyboardEvent, down: boolean) => {
    const k = e.key.toLowerCase();
    if (!down) {
      keys.current.delete(k);
      return false;
    }
    if (e.ctrlKey || e.metaKey) return false;
    keys.current.add(k);
    if (e.repeat) return true;
    if (k === ' ') act('jump');
    else if (k === 'q') act('slide');
    else if (k === 'v') act('flip');
    else if (k === 'f') act('attack');
    else if (k === 'r') act('reload');
    else if (k === 'h') act('hit');
    else if (k === 'k') act('die');
    else if (k === 'x') act('holster');
    else if (k === 't') setToggles((t) => ({ ...t, aim: !t.aim }));
    else if (/^[1-4]$/.test(k)) pickStance(STANCES[Number(k) - 1]!);
    else {
      const move = doc.customMoves?.find((m) => m.key === k);
      if (move) customMove(move.id, move.durationMs);
    }
    return true;
  };

  useLayoutEffect(() => {
    ctx.handlers.current = { frame: onFrame, key: onKey };
  });

  useEffect(() => {
    const release = () => keys.current.clear();
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, []);

  const bind = (slot: PlayerAnimSlot, clip: string) => {
    const next = { ...bindings, [slot]: clip };
    if (!clip) delete next[slot];
    ctx.saveEntity({ playerAnims: next });
  };

  return (
    <>
      <aside className="overflow-y-auto border-r border-white/10 [grid-area:left]">
        <Section
          title="Controller"
          extra={
            <Btn
              onClick={async () => {
                if (await confirmDialog('Replace every slot with the automatic picks?')) {
                  ctx.saveEntity({ playerAnims: resolvePlayerBindings(undefined, avatar.clipNames) });
                }
              }}
            >
              Auto-assign
            </Btn>
          }
        >
          <p className="text-[10px] text-white/40">
            Which animation plays when. Saved to the map and used by Play Test and matches.
          </p>
          <label className="flex items-center gap-2 text-[10px] text-white/60">
            Blend {blendMs} ms
            <input
              type="range"
              min={0}
              max={400}
              step={10}
              value={blendMs}
              className="flex-1"
              onChange={(e) =>
                ctx.saveEntity({ animation: { ...ensureAnimation(entity), blendMs: Number(e.target.value) } })
              }
            />
          </label>
        </Section>
        {SLOT_GROUPS.map(([title, slots]) => (
          <Section key={title} title={title}>
            {slots.map((id) => {
              const slot = PLAYER_ANIM_SLOTS.find((s) => s.id === id)!;
              const value = bindings[id] ?? '';
              return (
                <div key={id}>
                  <p className="text-[10px] text-white/55" title={slot.hint}>
                    {slot.label}
                  </p>
                  <div className="flex gap-1">
                    <select className={fieldClass} value={value} onChange={(e) => bind(id, e.target.value)}>
                      <option value="">(automatic / none)</option>
                      {avatar.clipNames.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                    <Btn
                      title="Watch this animation on its own"
                      disabled={!value}
                      active={preview === value && Boolean(value)}
                      onClick={() => setPreview(preview === value ? null : value)}
                    >
                      ▶
                    </Btn>
                  </div>
                </div>
              );
            })}
          </Section>
        ))}
      </aside>

      <div className="border-t border-white/10 p-2 text-[11px] text-white/60 [grid-area:bottom]">
        {preview ? (
          <div className="flex items-center gap-2">
            Previewing “{preview}”
            <Btn active onClick={() => setPreview(null)}>
              Back to Test Play
            </Btn>
          </div>
        ) : (
          <>
            <p>
              Legs / body: <b className="text-white">{readout.base || '—'}</b> · Arms:{' '}
              <b className="text-white">{readout.upper || 'same as body'}</b> · {readout.speed} m/s
            </p>
            <p className="text-[10px] text-white/40">{KEYS}</p>
          </>
        )}
      </div>

      <aside className="overflow-y-auto border-l border-white/10 [grid-area:right]">
        <Section title="Weapon">
          <div className="flex flex-wrap gap-1">
            {STANCES.map((s) => (
              <Btn key={s} active={stance === s} onClick={() => pickStance(s)}>
                {s}
              </Btn>
            ))}
          </div>
          {stance !== 'unarmed' && (
            <>
              <select
                className={fieldClass}
                value={weapon?.url ?? ''}
                onChange={(e) => setPicked((p) => ({ ...p, [stance]: e.target.value }))}
              >
                {choices.map((w) => (
                  <option key={w.url} value={w.url}>
                    {w.label}
                  </option>
                ))}
              </select>
              <Btn active={!drawn} onClick={() => act('holster')}>
                {drawn ? 'Holster' : 'Draw'}
              </Btn>
            </>
          )}
        </Section>
        <Section title="Hold">
          <div className="flex flex-wrap gap-1">
            {(['forward', 'run', 'sprint', 'crouch', 'aim'] as const).map((id) => (
              <Btn key={id} active={toggles[id]} onClick={() => setToggles((t) => ({ ...t, [id]: !t[id] }))}>
                {id}
              </Btn>
            ))}
          </div>
        </Section>
        <Section title="Do">
          <div className="flex flex-wrap gap-1">
            {['jump', 'slide', 'flip', 'attack', 'reload', 'hit', 'die'].map((a) => (
              <Btn key={a} onClick={() => act(a)}>
                {a === 'die' ? 'die / revive' : a}
              </Btn>
            ))}
          </div>
          <Btn active={sound} onClick={() => setSound((s) => !s)} title="Hear the Sound Studio clips while testing">
            {sound ? 'Sound on' : 'Sound off'}
          </Btn>
          {stance !== 'unarmed' && stance !== 'melee' && (
            <p className="text-[10px] text-white/40">Hold F to keep an automatic weapon firing.</p>
          )}
        </Section>
        {(doc.customMoves?.length ?? 0) > 0 && (
          <Section title="Custom moves">
            <div className="flex flex-wrap gap-1">
              {doc.customMoves!.map((m) => (
                <Btn
                  key={m.id}
                  onClick={() => customMove(m.id, m.durationMs)}
                >
                  {m.name} ({m.key})
                </Btn>
              ))}
            </div>
          </Section>
        )}
      </aside>
    </>
  );
}
