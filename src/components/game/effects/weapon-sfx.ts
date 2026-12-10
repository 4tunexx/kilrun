import { weaponSfxFamily } from '@shared/sound-events';
import { playSound, playSoundOrFallback, type PlayOpts } from './soundboard';

type SfxOpts = Pick<PlayOpts, 'volume' | 'voice'>;

/** Longest one shot of an automatic weapon rings, so bursts stay crisp and stop
 * when the trigger does, however long the bound clip is. */
export function autoShotMaxMs(cooldownMs: number): number {
  return Math.max(250, Math.min(600, cooldownMs * 3));
}

/** Weapons fed by a magazine get the "mag in" click near the end of a reload. */
export function reloadHasMagazine(weaponId: string | null | undefined): boolean {
  const family = weaponSfxFamily(weaponId);
  return family !== 'shotgun' && family !== 'revolver' && family !== 'knife';
}

export const MAG_INSERT_AT = 0.65;

export function playWeaponFireSfx(
  weaponId: string | null | undefined,
  kind: string,
  opts?: SfxOpts & {
    /** Set for automatic fire: the weapon's time between shots. */
    autoCooldownMs?: number;
    /** A charged bare-handed punch. */
    heavy?: boolean;
  }
): void {
  const voice = opts?.voice ?? 'me';
  const base: PlayOpts = { volume: opts?.volume, voice };
  if (weaponId === 'hands') {
    playSound(opts?.heavy ? 'hand_punch_heavy' : 'hand_punch', base);
    return;
  }
  if (kind === 'melee') {
    playSound('melee_punch', base);
    return;
  }
  const family = weaponSfxFamily(weaponId);
  playSoundOrFallback(family ? `weapon_fire_${family}` : 'weapon_fire', 'weapon_fire', {
    ...base,
    maxMs: opts?.autoCooldownMs ? autoShotMaxMs(opts.autoCooldownMs) : undefined,
  });
  if (family === 'sniper') playSound('weapon_sniper_drop', base);
}

export function playWeaponReloadSfx(
  weaponId: string | null | undefined,
  opts?: SfxOpts & { durationMs?: number }
): void {
  const family = weaponSfxFamily(weaponId);
  const base: PlayOpts = { volume: opts?.volume, voice: opts?.voice };
  playSoundOrFallback(family ? `weapon_reload_${family}` : 'weapon_reload', 'weapon_reload', base);
  if (!reloadHasMagazine(weaponId)) return;
  const delay = Math.max(0, (opts?.durationMs ?? 1600) * MAG_INSERT_AT);
  setTimeout(() => playSound('weapon_insert_mag', base), delay);
}

export function playFootstepSfx(surface?: string | null, opts?: SfxOpts): void {
  if (surface === 'water') {
    playSoundOrFallback('footstep_water', 'footstep', opts);
    return;
  }
  if (surface === 'ice') {
    playSoundOrFallback('footstep_ice', 'footstep', opts);
    return;
  }
  if (surface === 'sand') {
    playSoundOrFallback('footstep_sand', 'footstep', opts);
    return;
  }
  playSound('footstep', opts);
}

/** Pack has no dedicated jump/crouch/slide/wall-jump clips — reuse close events. */
export function playMoveSfx(
  eventKey: 'jump' | 'wall_jump' | 'crouch' | 'slide',
  opts?: SfxOpts
): void {
  const fallback =
    eventKey === 'crouch' ? 'footstep' : eventKey === 'slide' ? 'sprint_burst' : 'double_jump';
  playSoundOrFallback(eventKey, fallback, opts);
}

export function playTrapHitSfx(hazard: { kind?: string; instantKill?: boolean }): void {
  if (hazard.instantKill || hazard.kind === 'crusher') {
    playSoundOrFallback('trap_crush', 'trap_trigger');
    return;
  }
  if (hazard.kind === 'saw' || hazard.kind === 'spike' || hazard.kind === 'laser') {
    playSoundOrFallback('trap_cut', 'trap_trigger');
    return;
  }
  playSoundOrFallback('trap_small', 'trap_trigger');
}

export function supportPadKind(
  pads: Array<{ id?: string; entityId?: string; kind?: string }>,
  supportPadId: string | null
): string | undefined {
  if (!supportPadId) return undefined;
  return pads.find((p) => p.id === supportPadId || p.entityId === supportPadId)?.kind;
}
