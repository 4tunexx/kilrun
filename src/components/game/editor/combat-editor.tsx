'use client';

/**
 * Combat Editor — standalone fullscreen panel for physics and gameplay tuning.
 *
 * Sections:
 *   movement   — walk speed, sprint, crouch
 *   jump       — jump velocity, double-jump, coyote, buffer, jump-cut
 *   slide      — slide enable, speed, duration, cooldown
 *   walljump   — wall-jump enable, horizontal/vertical velocity, wall-slide gravity
 *   gravity    — gravity, max fall, apex multiplier
 *   recoil     — camera kick, recovery, weapon kick
 *   sway       — idle sway amplitude/speed, movement sway
 *   shake      — camera shake on fire / hit / land
 *   deathrun   — arms-only mode, power-up pool (deathrun specific)
 */

import { useUnsavedGuard } from './studio-guard';
import { BackupButtons, UndoButton, useStudioUndo } from './studio-tools';
import { useToast } from '@/hooks/use-toast';
import React, { useState } from 'react';
import {
  X,
  Save,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Zap,
  PersonStanding,
  Move3d,
  Settings2,
  Target,
  Waves,
  ArrowUp,
  ArrowDown,
  Wind,
  Shield,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DEFAULT_COMBAT_SETTINGS,
  type CombatSettings,
  type MapDocument,
  ensureCombatSettings,
  parsePowerUpPool,
} from './map-document';

// ── Shared helpers ──────────────────────────────────────────────────────────

function Section({
  title,
  accent = 'sky',
  icon,
  children,
  defaultOpen = true,
}: {
  title: string;
  accent?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
      <button
        type="button"
        className={`w-full flex items-center gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-${accent}-300/80 hover:bg-white/5`}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        <span className="flex-1 text-left">{title}</span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && <div className="px-3 pb-3 space-y-2.5">{children}</div>}
    </div>
  );
}

function Slider({
  label,
  hint,
  value,
  min,
  max,
  step,
  unit,
  defaultValue,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  defaultValue?: number;
  onChange: (v: number) => void;
}) {
  const displayVal = step >= 1 ? value.toFixed(0) : step >= 0.1 ? value.toFixed(1) : value.toFixed(3);
  const isDefault = defaultValue !== undefined && Math.abs(value - defaultValue) < step * 0.5;
  return (
    <label className="flex items-center gap-2 text-[10px] text-white/50">
      <div className="w-36 shrink-0">
        <span className="leading-tight">{label}</span>
        {hint && <span className="block text-[9px] text-white/28 leading-tight mt-0.5">{hint}</span>}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 accent-sky-400"
      />
      <span className={`w-14 text-right tabular-nums ${isDefault ? 'text-white/35' : 'text-sky-300/90'}`}>
        {displayVal}
        {unit ? <span className="text-white/30 text-[9px] ml-0.5">{unit}</span> : null}
      </span>
      {defaultValue !== undefined && !isDefault && (
        <button
          type="button"
          title={`Reset to default (${defaultValue})`}
          onClick={() => onChange(defaultValue)}
          className="text-white/25 hover:text-white/60 text-[9px] shrink-0"
        >
          ↩
        </button>
      )}
    </label>
  );
}

function Toggle({
  label,
  hint,
  value,
  accentTrue = 'emerald',
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  accentTrue?: 'emerald' | 'violet' | 'sky' | 'amber' | 'rose' | string;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const onClass =
    accentTrue === 'violet'
      ? 'bg-violet-500'
      : accentTrue === 'sky'
        ? 'bg-sky-500'
        : accentTrue === 'amber'
          ? 'bg-amber-500'
          : accentTrue === 'rose'
            ? 'bg-rose-500'
            : 'bg-emerald-500';
  return (
    <label className={`flex items-start gap-2 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
      <div
        onClick={() => {
          if (!disabled) onChange(!value);
        }}
        className={`w-8 h-4 rounded-full mt-0.5 shrink-0 relative transition-colors ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        } ${value ? onClass : 'bg-white/15'}`}
      >
        <div
          className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${
            value ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </div>
      <div>
        <p className="text-[10px] text-white/60">{label}</p>
        {hint && <p className="text-[9px] text-white/30 leading-tight">{hint}</p>}
      </div>
    </label>
  );
}

type Tab =
  | 'movement'
  | 'jump'
  | 'slide'
  | 'walljump'
  | 'gravity'
  | 'recoil'
  | 'sway'
  | 'shake'
  | 'deathrun';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'movement', label: 'Movement', icon: <PersonStanding className="w-3.5 h-3.5" /> },
  { id: 'jump', label: 'Jump', icon: <ArrowUp className="w-3.5 h-3.5" /> },
  { id: 'slide', label: 'Slide', icon: <Wind className="w-3.5 h-3.5" /> },
  { id: 'walljump', label: 'Wall', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'gravity', label: 'Gravity', icon: <ArrowDown className="w-3.5 h-3.5" /> },
  { id: 'recoil', label: 'Recoil', icon: <Zap className="w-3.5 h-3.5" /> },
  { id: 'sway', label: 'Sway', icon: <Waves className="w-3.5 h-3.5" /> },
  { id: 'shake', label: 'Shake', icon: <Move3d className="w-3.5 h-3.5" /> },
  { id: 'deathrun', label: 'Deathrun', icon: <Target className="w-3.5 h-3.5" /> },
];

// ── Main component ──────────────────────────────────────────────────────────

export function CombatEditor({
  isMobile,
  mapDoc,
  onClose,
  onSaveToMap,
  embedded,
}: {
  isMobile?: boolean;
  mapDoc: MapDocument;
  onClose: () => void;
  onSaveToMap: (settings: Partial<CombatSettings>) => void;
  /** Render inside map-editor left nav instead of fullscreen overlay. */
  embedded?: boolean;
}) {
  const [settings, setSettings] = useState<CombatSettings>(() => ensureCombatSettings(mapDoc));
  const [tab, setTab] = useState<Tab>('movement');
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard('the Combat Editor', dirty);

  const history = useStudioUndo(settings, (previous) => {
    setSettings(previous);
    setDirty(true);
  });
  const { toast } = useToast();

  const patch = (partial: Partial<CombatSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    setDirty(true);
  };

  const save = () => {
    onSaveToMap(settings);
    setDirty(false);
  };

  const resetAll = () => {
    setSettings({ ...DEFAULT_COMBAT_SETTINGS });
    setDirty(true);
  };

  const D = DEFAULT_COMBAT_SETTINGS;

  const gameMode = mapDoc.gameMode ?? 'deathrun';

  return (
    <div
      className={
        embedded
          ? 'flex flex-col h-full min-h-0 w-full bg-slate-950/96'
          : 'fixed inset-0 z-[3000] flex flex-col bg-slate-950/96 backdrop-blur-md'
      }
    >
      {/* ── Top bar ──────────────────────────────────────────────────── */}
      <div className="px-4 py-2.5 space-y-2 border-b border-white/10 bg-slate-900/60 shrink-0">
        <div className="flex items-center gap-3">
          <Settings2 className="w-4 h-4 text-sky-300" />
          <span className="flex-1 text-sm font-black text-white tracking-tight">Combat Editor</span>
          <button
            type="button"
            aria-label="Close Combat Editor"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-white/10 text-white/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {/* A row of its own: next to the title, Save ended up outside a narrow panel. */}
        <div className="flex flex-wrap items-center gap-1.5">
          <UndoButton {...history} />
          <BackupButtons
            kind="combat"
            data={settings}
            onError={(title) => toast({ title, variant: 'destructive' })}
            onImport={(data) => {
              setSettings(ensureCombatSettings({ ...mapDoc, combatSettings: data as CombatSettings }));
              setDirty(true);
              toast({ title: 'Combat settings loaded', description: 'Save to Map to keep them.' });
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={resetAll}
            className="text-white/50 hover:text-white/80 gap-1 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset all
          </Button>
          <Button
            size="sm"
            onClick={save}
            disabled={!dirty}
            className={`flex-1 gap-1 text-xs ${dirty ? 'bg-sky-500 hover:bg-sky-400 text-white' : ''}`}
          >
            <Save className="w-3.5 h-3.5" />
            {dirty ? 'Save to Map •' : 'Saved'}
          </Button>
        </div>
      </div>

      {/* ── Tab strip ──────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-1 px-4 py-2 border-b border-white/10 bg-slate-900/40 shrink-0">
        {TABS.map((t) => (
          t.id === 'deathrun' && gameMode !== 'deathrun' ? null : (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[10px] font-bold whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-sky-500/30 border border-sky-400/50 text-sky-100'
                  : 'text-white/50 hover:text-white/80 hover:bg-white/5'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          )
        ))}
      </div>

      {/* ── Content area ─────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        <div className={`${isMobile ? 'max-w-full' : 'max-w-2xl'} mx-auto px-4 py-4 space-y-3`}>

          {/* ── MOVEMENT ─────────────────────────────────────────────── */}
          {tab === 'movement' && (
            <>
              <InfoBox>
                Walk, sprint, and crouch speed. These values match the server simulation — changes
                reach Play Test and matches once you press Save to Map. Leaving this panel first discards them.
              </InfoBox>
              <Section title="Walk Speed" accent="sky" icon={<PersonStanding className="w-3.5 h-3.5" />}>
                <Slider label="Walk speed" hint="Base movement speed" value={settings.walkSpeed} min={1} max={12} step={0.25} unit="u/s" defaultValue={D.walkSpeed} onChange={(v) => patch({ walkSpeed: v })} />
                <Slider label="Sprint mult" hint="Multiplied when holding sprint" value={settings.sprintMult} min={1} max={3} step={0.05} defaultValue={D.sprintMult} onChange={(v) => patch({ sprintMult: v })} />
                <Slider label="Crouch mult" hint="Speed fraction when crouching" value={settings.crouchMult} min={0.1} max={1} step={0.05} defaultValue={D.crouchMult} onChange={(v) => patch({ crouchMult: v })} />
              </Section>
              <PhysicsNote text="Sprint uses energy (drains while held, regenerates at rest). Exhausted players slow to 72% of walk speed." />
            </>
          )}

          {/* ── JUMP ─────────────────────────────────────────────────── */}
          {tab === 'jump' && (
            <>
              <InfoBox>
                Tune the feel of jumping: first jump height, double-jump, coyote time
                (lingering jump window after walking off a ledge), and jump-cut (variable jump height).
              </InfoBox>
              <Section title="Jump Force" accent="emerald" icon={<ArrowUp className="w-3.5 h-3.5" />}>
                <Slider label="Jump velocity" hint="Vertical velocity on jump" value={settings.jumpVelocity} min={4} max={20} step={0.25} unit="u/s" defaultValue={D.jumpVelocity} onChange={(v) => patch({ jumpVelocity: v })} />
                <Slider label="Jump-cut mult" hint="Velocity fraction when jump released early" value={settings.jumpCutMult} min={0.1} max={1} step={0.05} defaultValue={D.jumpCutMult} onChange={(v) => patch({ jumpCutMult: v })} />
                <Slider label="Coyote time" hint="ms window after leaving edge to still jump" value={settings.coyoteMs} min={0} max={500} step={10} unit="ms" defaultValue={D.coyoteMs} onChange={(v) => patch({ coyoteMs: v })} />
                <Slider label="Jump buffer" hint="ms to queue a jump before landing" value={settings.jumpBufferMs} min={0} max={400} step={10} unit="ms" defaultValue={D.jumpBufferMs} onChange={(v) => patch({ jumpBufferMs: v })} />
              </Section>
              <Section title="Double Jump" accent="emerald">
                <Toggle label="Double jump enabled" value={settings.doubleJumpEnabled} accentTrue="emerald" onChange={(v) => patch({ doubleJumpEnabled: v })} />
                {settings.doubleJumpEnabled && (
                  <Slider label="Double-jump velocity" hint="Vertical velocity on second jump" value={settings.doubleJumpVelocity} min={2} max={18} step={0.25} unit="u/s" defaultValue={D.doubleJumpVelocity} onChange={(v) => patch({ doubleJumpVelocity: v })} />
                )}
              </Section>
              <PhysicsNote text="Jump energy cost is 4 units (fixed). Sprint + double-jump can drain energy rapidly." />
            </>
          )}

          {/* ── SLIDE ─────────────────────────────────────────────────── */}
          {tab === 'slide' && (
            <>
              <InfoBox>
                Slide: hold G (or crouch while sprinting) to stay in the slide. Release to
                coast out, or cancel with jump, backflip, stopping, or emptying energy.
              </InfoBox>
              <Section title="Slide" accent="violet" icon={<Wind className="w-3.5 h-3.5" />}>
                <Toggle label="Enable slide" hint="Slide key, or crouch while sprinting" value={settings.slideEnabled} accentTrue="violet" onChange={(v) => patch({ slideEnabled: v })} />
                {settings.slideEnabled && (
                  <>
                    <Slider label="Slide speed mult" hint="Multiplier over walk speed" value={settings.slideMult} min={1} max={5} step={0.1} defaultValue={D.slideMult} onChange={(v) => patch({ slideMult: v })} />
                    <Slider label="Slide duration" hint="How long one slide lasts; letting go ends it sooner." value={settings.slideDurationMs} min={200} max={4000} step={50} unit="ms" defaultValue={D.slideDurationMs} onChange={(v) => patch({ slideDurationMs: v })} />
                    <Slider label="Slide cooldown" value={settings.slideCooldownMs} min={200} max={5000} step={100} unit="ms" defaultValue={D.slideCooldownMs} onChange={(v) => patch({ slideCooldownMs: v })} />
                  </>
                )}
              </Section>
              <PhysicsNote text="Hold slide to keep going; jump / flip / stop cancels it. Slide-jump keeps the boosted speed into the air." />
            </>
          )}

          {/* ── WALL JUMP ─────────────────────────────────────────────── */}
          {tab === 'walljump' && (
            <>
              <InfoBox>
                Wall run and wall slide on tall solid walls (height ≥ 2u): jump, keep holding jump
                beside the wall to run along it, let go to leap off. A wall never gives extra jumps.
              </InfoBox>
              <Section title="Wall Run" accent="rose" icon={<Shield className="w-3.5 h-3.5" />}>
                <Toggle label="Weapon weight" hint="Bare hands are fastest, then knife, pistol, SMG, rifle, shotgun; a sniper is slowest and jumps lowest." value={settings.weaponWeight} accentTrue="rose" onChange={(v) => patch({ weaponWeight: v })} />
                <Toggle label="Enable wall run &amp; slide" hint="Hold jump beside a wall to run it, let go to leap off. Once per jump." value={settings.wallJumpEnabled} accentTrue="rose" onChange={(v) => patch({ wallJumpEnabled: v })} />
                {settings.wallJumpEnabled && (
                  <>
                    <Slider label="Horiz velocity" hint="Horizontal push away from wall" value={settings.wallJumpHorizVel} min={1} max={12} step={0.25} unit="u/s" defaultValue={D.wallJumpHorizVel} onChange={(v) => patch({ wallJumpHorizVel: v })} />
                    <Slider label="Vert velocity" hint="Vertical boost when leaping off" value={settings.wallJumpVertVel} min={3} max={16} step={0.25} unit="u/s" defaultValue={D.wallJumpVertVel} onChange={(v) => patch({ wallJumpVertVel: v })} />
                    <Slider label="Wall-slide gravity" hint="Fraction of normal gravity while sliding on a wall" value={settings.wallSlideGravMult} min={0.05} max={1} step={0.05} defaultValue={D.wallSlideGravMult} onChange={(v) => patch({ wallSlideGravMult: v })} />
                  </>
                )}
              </Section>
              <PhysicsNote text="One wall run per jump: touch the ground before the next." />
            </>
          )}

          {/* ── GRAVITY ─────────────────────────────────────────────── */}
          {tab === 'gravity' && (
            <>
              <InfoBox>
                Global gravity and fall physics. Apex gravity multiplier lets you create
                floaty / heavy jumps by changing gravity only at the top of the arc.
              </InfoBox>
              <Section title="Gravity" accent="amber" icon={<ArrowDown className="w-3.5 h-3.5" />}>
                <Slider label="Gravity" hint="Downward acceleration (u/s²)" value={settings.gravity} min={4} max={60} step={0.5} unit="u/s²" defaultValue={D.gravity} onChange={(v) => patch({ gravity: v })} />
                <Slider label="Max fall speed" hint="Terminal velocity downward" value={settings.maxFallSpeed} min={8} max={80} step={1} unit="u/s" defaultValue={D.maxFallSpeed} onChange={(v) => patch({ maxFallSpeed: v })} />
                <Slider label="Apex gravity mult" hint="Gravity multiplier at jump apex (1=normal, <1=floaty)" value={settings.apexGravMult} min={0.1} max={2} step={0.05} defaultValue={D.apexGravMult} onChange={(v) => patch({ apexGravMult: v })} />
              </Section>
              <PhysicsNote text="High gravity with low jump velocity = snappy, game-feel heavy. Low gravity with high jump = floaty. Jump pads ignore these values and use their own boost." />
            </>
          )}

          {/* ── RECOIL ─────────────────────────────────────────────────── */}
          {tab === 'recoil' && (
            <>
              <InfoBox>
                Visual recoil — camera pitch kick and weapon model push-back on each shot.
                These are visual only and don&apos;t affect server-side hitscan accuracy.
                Per-weapon overrides in the Weapon Editor take priority.
              </InfoBox>
              <Section title="Camera Recoil" accent="orange" icon={<Zap className="w-3.5 h-3.5" />}>
                <Slider label="Camera kick" hint="Upward pitch on each shot (degrees)" value={settings.recoilKickDeg} min={0} max={20} step={0.25} unit="°" defaultValue={D.recoilKickDeg} onChange={(v) => patch({ recoilKickDeg: v })} />
                <Slider label="Recovery speed" hint="deg/s pull-back after kick" value={settings.recoilRecoverySpeed} min={10} max={500} step={5} unit="°/s" defaultValue={D.recoilRecoverySpeed} onChange={(v) => patch({ recoilRecoverySpeed: v })} />
              </Section>
              <Section title="Weapon Kick" accent="orange">
                <Slider label="Weapon kick Z" hint="Weapon mesh push-back distance per shot" value={settings.weaponKickZ} min={0} max={0.25} step={0.005} unit="u" defaultValue={D.weaponKickZ} onChange={(v) => patch({ weaponKickZ: v })} />
              </Section>
              <Section title="Crosshair and Bullets" accent="orange">
                <Slider label="Crosshair spread" hint="How far the lines open on each shot" value={settings.crosshairBloomPx} min={0} max={40} step={1} unit="px" defaultValue={D.crosshairBloomPx} onChange={(v) => patch({ crosshairBloomPx: v })} />
                <Toggle label="Bullet tracers" value={settings.tracerEnabled} accentTrue="teal" onChange={(v) => patch({ tracerEnabled: v })} />
                <label className="flex items-center justify-between text-[11px] text-white/70">
                  Tracer and spark colour
                  <input type="color" value={settings.tracerColor} onChange={(e) => patch({ tracerColor: e.target.value })} />
                </label>
                <Slider label="Muzzle blast" hint="Flash and light at the barrel; 0 = off" value={settings.muzzleFlash} min={0} max={3} step={0.1} defaultValue={D.muzzleFlash} onChange={(v) => patch({ muzzleFlash: v })} />
                <Slider label="Impact sparks" hint="Spark size where a bullet lands; 0 = off" value={settings.impactSize} min={0} max={0.3} step={0.01} unit="u" defaultValue={D.impactSize} onChange={(v) => patch({ impactSize: v })} />
              </Section>
              <PhysicsNote text="Recoil is applied client-side only. Server does not account for recoil in shot resolution — it uses the cone (coneRadians) set in Weapon Editor." />
            </>
          )}

          {/* ── SWAY ────────────────────────────────────────────────── */}
          {tab === 'sway' && (
            <>
              <InfoBox>
                Weapon idle sway and movement sway. Creates organic breathing-like oscillation
                while standing still, amplified when moving.
              </InfoBox>
              <Section title="Idle Sway" accent="teal" icon={<Waves className="w-3.5 h-3.5" />}>
                <Toggle label="Enable weapon sway" value={settings.swayEnabled} accentTrue="teal" onChange={(v) => patch({ swayEnabled: v })} />
                {settings.swayEnabled && (
                  <>
                    <Slider label="Amplitude" hint="Peak swing distance (degrees)" value={settings.swayAmplitudeDeg} min={0.1} max={8} step={0.1} unit="°" defaultValue={D.swayAmplitudeDeg} onChange={(v) => patch({ swayAmplitudeDeg: v })} />
                    <Slider label="Speed" hint="Oscillation frequency (Hz)" value={settings.swaySpeedHz} min={0.1} max={4} step={0.05} unit="Hz" defaultValue={D.swaySpeedHz} onChange={(v) => patch({ swaySpeedHz: v })} />
                    <Slider label="Move mult" hint="Sway multiplier while moving" value={settings.swayMoveMult} min={1} max={6} step={0.1} defaultValue={D.swayMoveMult} onChange={(v) => patch({ swayMoveMult: v })} />
                  </>
                )}
              </Section>
              <PhysicsNote text="Sway is applied to the weapon mesh position in view space. Independent from cloth/cape sway which is driven by vertex simulation." />
            </>
          )}

          {/* ── SHAKE ───────────────────────────────────────────────── */}
          {tab === 'shake' && (
            <>
              <InfoBox>
                Camera shake on impactful events. Adds juice and feedback. Set to 0 to disable.
              </InfoBox>
              <Section title="Camera Shake" accent="yellow" icon={<Move3d className="w-3.5 h-3.5" />}>
                <Slider label="Camera sway" hint="Lean and bob while strafing, sliding and turning; 0 = off" value={settings.cameraSway} min={0} max={2} step={0.1} defaultValue={D.cameraSway} onChange={(v) => patch({ cameraSway: v })} />
                <Slider label="On fire" hint="Shake amplitude when shooting" value={settings.shakeOnFire} min={0} max={0.15} step={0.005} defaultValue={D.shakeOnFire} onChange={(v) => patch({ shakeOnFire: v })} />
                <Slider label="On hit" hint="Shake when taking damage" value={settings.shakeOnHit} min={0} max={0.2} step={0.005} defaultValue={D.shakeOnHit} onChange={(v) => patch({ shakeOnHit: v })} />
                <Slider label="On land" hint="Shake on hard landing from height" value={settings.shakeOnLand} min={0} max={0.15} step={0.005} defaultValue={D.shakeOnLand} onChange={(v) => patch({ shakeOnLand: v })} />
              </Section>
              <PhysicsNote text="Shake decays exponentially. Duration is ~200ms by default. All shake values are in camera-space units." />
            </>
          )}

          {/* ── DEATHRUN ────────────────────────────────────────────── */}
          {tab === 'deathrun' && (
            <>
              <InfoBox>
                Arms-only hides the local body (arms + weapon stay visible). Power-up Pool
                filters the Deathrun warmup shop to those IDs — leave blank for no shop.
                Live sim applies heal, shield, energy, speed (energy + small shield), super
                jump (+35% jump, no timer), invisibility, extra jump, checkpoint, and slow
                trapper. For Horde/Competitive loadouts, use Map Editor → Buy Menu.
              </InfoBox>
              <Section title="Arms Mode" accent="red" icon={<Target className="w-3.5 h-3.5" />}>
                <Toggle
                  label="Arms-only mode"
                  hint="Show floating arms + weapon only (no full body visible) in Play Test and live matches"
                  value={settings.armsOnlyMode}
                  accentTrue="red"
                  onChange={(v) => patch({ armsOnlyMode: v })}
                />
              </Section>
              <Section title="Power-up Pool" accent="red">
                <p className="text-[10px] text-white/45 leading-snug mb-1.5">
                  Comma-separated power-up IDs available during Deathrun warmup. Leave blank
                  for no shop.
                </p>
                <input
                  type="text"
                  value={settings.powerUpPool}
                  onChange={(e) => patch({ powerUpPool: e.target.value })}
                  placeholder="speed, shield, heal, super_jump"
                  className="w-full rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-[11px] text-white/80"
                />
                <div className="grid grid-cols-2 gap-1 mt-2">
                  {POWER_UP_PRESETS.map((pu) => {
                    const active = new Set(parsePowerUpPool(settings.powerUpPool)).has(pu.id);
                    return (
                      <button
                        key={pu.id}
                        type="button"
                        onClick={() => {
                          const ids = parsePowerUpPool(settings.powerUpPool);
                          const next = active ? ids.filter((id) => id !== pu.id) : [...ids, pu.id];
                          patch({ powerUpPool: next.join(', ') });
                        }}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[10px] transition-colors ${
                          active
                            ? 'border-red-400/60 bg-red-500/20 text-red-100'
                            : 'border-white/10 text-white/50 hover:bg-white/5'
                        }`}
                      >
                        <span>{pu.icon}</span>
                        <div>
                          <p className="font-bold">{pu.label}</p>
                          <p className="text-white/35 text-[9px]">{pu.hint}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Section>
            </>
          )}

        </div>
      </div>

      {/* ── Bottom status bar ─────────────────────────────────────────── */}
      <div className="border-t border-white/10 bg-slate-900/50 px-4 py-2 flex items-center gap-3 shrink-0">
        <p className="text-[10px] text-white/30 flex-1">
          Changes saved to map document → movement applies in local Play Test; recoil / shake
          apply there too. Live match uses the same combat settings via loadCustomMap.
        </p>
        {dirty && (
          <p className="text-[10px] text-amber-300/70 font-semibold animate-pulse">
            Unsaved changes
          </p>
        )}
      </div>
    </div>
  );
}

// ── Minor sub-components ────────────────────────────────────────────────────

function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-sky-400/20 bg-sky-500/5 px-3 py-2.5 text-[10px] text-white/50 leading-snug">
      {children}
    </div>
  );
}

function PhysicsNote({ text }: { text: string }) {
  return (
    <p className="text-[9px] text-white/28 italic leading-snug px-1">
      {text}
    </p>
  );
}

// ── Power-up presets ─────────────────────────────────────────────────────────

const POWER_UP_PRESETS = [
  { id: 'speed', label: 'Speed Boost', icon: '⚡', hint: 'Refills energy + small shield' },
  { id: 'energy', label: 'Energy Drink', icon: '🔋', hint: 'Full sprint energy' },
  { id: 'double_jump', label: 'Double Jump', icon: '🦘', hint: 'Grants one extra jump' },
  { id: 'shield', label: 'Shield', icon: '🛡️', hint: 'Absorbs next 50 damage' },
  { id: 'invisibility', label: 'Invisible', icon: '👻', hint: 'Hide from trapper for 5s' },
  { id: 'super_jump', label: 'Super Jump', icon: '🚀', hint: '+35% jump height (no timer) + energy' },
  { id: 'heal', label: 'Heal', icon: '❤️', hint: 'Restore 50 HP instantly' },
  { id: 'slow_trapper', label: 'Slow Trap', icon: '🕸️', hint: 'Slow trapper for 5s' },
  { id: 'checkpoint', label: 'Checkpoint', icon: '📍', hint: 'Set respawn here instantly' },
];
