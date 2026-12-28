/**
 * Built-in SFX pack: event key → bundled file under /game/sounds/.
 * Seed writes SoundDefinition rows for missing keys only; gameplay never
 * imports these filenames — it always plays via playSound(eventKey).
 */

export const SOUND_PACK_PUBLIC_DIR = '/game/sounds';

export interface DefaultSoundBinding {
  eventKey: string;
  /** Bundled kebab filename inside public/game/sounds/. */
  file: string;
  /** Original pack filename, shown in the Sound Studio. */
  fileName: string;
}

/** Godot dump names → stable runtime kebab.mp3 (drops trailing dots, .import). */
export function packFilenameToBundled(original: string): string {
  const base = original.replace(/\.import$/i, '').replace(/\.mp3$/i, '').replace(/\.+$/, '');
  const kebab = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${kebab}.mp3`;
}

export function defaultSoundFileUrl(file: string): string {
  return `${SOUND_PACK_PUBLIC_DIR}/${file}`;
}

function bind(eventKey: string, original: string): DefaultSoundBinding {
  return { eventKey, file: packFilenameToBundled(original), fileName: original };
}

const own = (eventKey: string, name: string): DefaultSoundBinding => ({ eventKey, file: `${name}.wav`, fileName: `${name}.wav` });

/** One row per sound event that ships with a pack clip. */
export const DEFAULT_SOUND_BINDINGS: DefaultSoundBinding[] = [
  bind('music_menu', 'mainmenu-music.mp3'),
  bind('music_ingame', 'ingame-music.mp3'),
  bind('ui_click', 'press-menu.mp3'),
  bind('ui_hover', 'hover-over-any-menu-shop-etc.mp3'),
  bind('ui_error', 'not-coins-or-other-errors.mp3'),
  bind('ui_transition', 'Futuristic-swish-transition.mp3'),
  bind('power_denied', 'not-coins-or-other-errors.mp3'),

  bind('land', 'landing.mp3'),
  bind('double_jump', 'double-jump-sound.mp3'),
  bind('footstep', 'single-footstep.mp3'),
  bind('footstep_water', 'walking-water.mp3'),
  bind('sprint_start', 'running-fast.mp3'),
  bind('sprint_burst', 'fast-run.mp3'),
  bind('flip', 'press-b-backflip-sound.mp3'),
  bind('power_backflip', 'press-b-backflip-sound.mp3'),
  bind('energy_exhausted', 'run-out-of-energy.mp3'),
  bind('power_hook', 'graple-as-pressed.mp3'),

  bind('weapon_fire', 'pistol-shot.mp3'),
  bind('weapon_fire_pistol', 'pistol-shot.mp3'),
  bind('weapon_fire_rifle', 'smg-shoot.mp3'),
  bind('weapon_fire_smg', 'smg-shoot.mp3'),
  bind('weapon_fire_shotgun', 'shotgun-sound.mp3'),
  bind('weapon_fire_sniper', 'Sniper-rifle-single-shot.mp3'),
  bind('weapon_fire_revolver', 'revolver-sound.mp3'),
  bind('weapon_reload', 'pistol-reload.mp3'),
  bind('weapon_reload_pistol', 'pistol-reload.mp3'),
  bind('weapon_reload_rifle', 'rifle-reload.mp3'),
  bind('weapon_reload_shotgun', 'shotgun-reload.mp3'),
  bind('weapon_reload_sniper', 'Sniper-rifle-reload.mp3'),
  bind('weapon_empty', 'rifle-noammo.mp3'),
  bind('weapon_insert_mag', 'pistol-insert-mag.mp3'),
  bind('weapon_zoom', 'zoom-in-weapons.mp3'),
  bind('weapon_sniper_drop', 'sniper-shot-bullet-drop.mp3'),
  bind('melee_punch', 'knife-sound.mp3'),
  bind('hand_punch', 'punch.mp3'),
  bind('hand_punch_heavy', 'hard-punch.mp3'),
  bind('melee_miss', 'knife-sound-missed.mp3'),

  bind('hit_dealt', 'Bullet-hit-body-impact.mp3'),
  bind('hit_taken', 'Bullet-hit-body-impact.mp3'),
  bind('hit_metal', 'Bullet-hit-on-metal.mp3'),
  bind('prop_break', 'trap-crush-player.mp3'),
  bind('player_death', 'lazers-anything-kill-player-anythingelse..mp3'),
  bind('respawn', 'spawn-after-warmup.mp3'),
  bind('match_start', 'spawn-after-warmup.mp3'),

  bind('trap_trigger', 'some-metalgear-traps-activated-sound.mp3'),
  bind('trap_cut', 'trap-hit-cut-player.mp3'),
  bind('trap_crush', 'trap-crush-player.mp3'),
  bind('trap_small', 'small-metal-trap.mp3'),

  bind('monster_hit', 'some-monsters-cry.mp3'),
  bind('monster_death', 'Large-beast-monster-growling.mp3'),
  bind('monster_footstep', 'Large-beast-monster-footsteps.mp3'),
  bind('boss_roar', 'Large-beast-monster-growling.mp3'),
  bind('monster_fly', 'Insect-little-monster-flying-wings.mp3'),

  bind('purchase', 'pick-coins.mp3'),
  bind('pickup_health', 'picking-health-from-killing-monsters.mp3'),
  bind('level_up', 'level-up.mp3'),
  bind('chat_message', 'Notification-bell-delayed-ding.mp3'),
  bind('afk_warning', '30-sec-afk.mp3'),
  bind('afk_timeout', 'afk-50sec.mp3'),

  // Made for the game by scripts/make-sounds.mjs.
  own('jump', 'own-jump'),
  own('wall_jump', 'own-wall-jump'),
  own('slide', 'own-slide'),
  own('crouch', 'own-crouch'),
  own('footstep_ice', 'own-step-ice'),
  own('footstep_sand', 'own-step-sand'),
  own('prop_glass', 'own-glass-break'),
  own('prop_explode', 'own-explosion'),
  own('prop_zap', 'own-zap'),
  own('power_fly', 'own-power-fly'),
  own('power_berserk', 'own-power-berserk'),
  own('power_thunder', 'own-power-thunder'),
  own('power_thunder_strike', 'own-thunder-strike'),
  own('power_slam', 'own-power-slam'),
  own('power_slam_impact', 'own-slam-impact'),
  own('power_visibility', 'own-power-cloak'),
  own('power_ready', 'own-power-ready'),
  own('powerup_heal', 'own-pu-heal'),
  own('powerup_shield', 'own-pu-shield'),
  own('powerup_energy', 'own-pu-energy'),
  own('powerup_launch', 'own-pu-launch'),
  own('powerup_nova', 'own-pu-nova'),
  own('powerup_blink', 'own-pu-blink'),
  own('powerup_buff', 'own-pu-buff'),
  own('powerup_end', 'own-pu-end'),
  own('combo_hit', 'own-combo-hit'),
  own('multi_kill_combo', 'own-combo-kill'),
  own('streak_first_blood', 'own-streak-first-blood'),
  own('streak_double_kill', 'own-streak-double'),
  own('streak_triple_kill', 'own-streak-triple'),
  own('streak_multi_kill', 'own-streak-multi'),
  own('streak_mega_kill', 'own-streak-mega'),
  own('streak_monster_kill', 'own-streak-monster'),
  own('streak_on_fire', 'own-streak-fire'),
  own('streak_unstoppable', 'own-streak-unstoppable'),
  own('streak_rampage', 'own-streak-rampage'),
  own('match_countdown_tick', 'own-countdown'),
  own('match_end', 'own-match-end'),
  own('mvp_show', 'own-mvp-show'),
  own('emote_pop', 'own-emote-pop'),
  own('finish_line', 'own-finish-line'),
  own('checkpoint', 'own-checkpoint'),
  own('skill_point_spent', 'own-skill-point'),
  own('button_press', 'own-button'),
  own('door_open', 'own-door'),
  own('teleport', 'own-teleport'),
  own('void_fall', 'own-void-fall'),
  own('boss_land', 'own-boss-land'),
  own('weather_rain', 'own-rain'),
  own('weather_wind', 'own-wind'),
  own('weather_thunder', 'own-thunder'),

  // Events the pack has no dedicated clip for borrow the closest one, so
  // nothing important is silent. Swap any of them in the Sound Studio.
  bind('power_bullet', 'pistol-insert-mag.mp3'),
];

/** The distinct clips that ship with the game. */
export function packClips(): { file: string; fileName: string }[] {
  const seen = new Map<string, string>();
  for (const b of DEFAULT_SOUND_BINDINGS) if (!seen.has(b.file)) seen.set(b.file, b.fileName);
  return Array.from(seen, ([file, fileName]) => ({ file, fileName })).sort((a, b) =>
    a.file.localeCompare(b.file)
  );
}

export function packBindingForEvent(eventKey: string): DefaultSoundBinding | undefined {
  return DEFAULT_SOUND_BINDINGS.find((b) => b.eventKey === eventKey);
}

export type PackSoundRow = {
  eventKey: string;
  fileUrl: string;
  fileName: string;
  volume: number;
};

/**
 * Clips these events only borrowed until they got their own. A saved row still
 * pointing at one was seeded, not chosen, so it moves on to the new clip.
 */
const BORROWED: Record<string, string> = {
  prop_glass: 'Bullet-hit-on-metal.mp3',
  prop_explode: 'Sniper-rifle-single-shot.mp3',
  prop_zap: 'sniper-shot-bullet-drop.mp3',
  power_fly: 'Futuristic-swish-transition.mp3',
  power_berserk: 'Large-beast-monster-growling.mp3',
  power_thunder: 'Sniper-rifle-single-shot.mp3',
  power_thunder_strike: 'sniper-shot-bullet-drop.mp3',
  power_slam: 'double-jump-sound.mp3',
  power_slam_impact: 'trap-crush-player.mp3',
  power_visibility: 'Futuristic-swish-transition.mp3',
  power_ready: 'Notification-bell-delayed-ding.mp3',
  multi_kill_combo: 'level-up.mp3',
  streak_first_blood: 'level-up.mp3',
  streak_double_kill: 'level-up.mp3',
  streak_triple_kill: 'level-up.mp3',
  streak_multi_kill: 'level-up.mp3',
  streak_mega_kill: 'level-up.mp3',
  streak_monster_kill: 'level-up.mp3',
  streak_on_fire: 'level-up.mp3',
  streak_unstoppable: 'level-up.mp3',
  streak_rampage: 'level-up.mp3',
  match_countdown_tick: 'press-menu.mp3',
  match_end: 'level-up.mp3',
  finish_line: 'level-up.mp3',
  checkpoint: 'Notification-bell-delayed-ding.mp3',
  skill_point_spent: 'level-up.mp3',
  button_press: 'press-menu.mp3',
  teleport: 'Futuristic-swish-transition.mp3',
  void_fall: 'lazers-anything-kill-player-anythingelse..mp3',
  boss_land: 'trap-crush-player.mp3',
};

/** Fill missing event keys from the bundled pack. Existing DB rows win. */
export function applyPackDefaults<T extends PackSoundRow>(rows: T[]): T[] {
  const byKey = new Map(
    rows.map((r) => {
      const old = BORROWED[r.eventKey];
      const now = old && r.fileUrl.endsWith(defaultSoundFileUrl(packFilenameToBundled(old))) ? packBindingForEvent(r.eventKey) : undefined;
      return [r.eventKey, now ? { ...r, fileUrl: defaultSoundFileUrl(now.file), fileName: now.fileName } : r];
    })
  );
  for (const b of DEFAULT_SOUND_BINDINGS) {
    if (byKey.has(b.eventKey)) continue;
    byKey.set(b.eventKey, {
      eventKey: b.eventKey,
      fileUrl: defaultSoundFileUrl(b.file),
      fileName: b.fileName,
      volume: 1,
    } as T);
  }
  return Array.from(byKey.values());
}
