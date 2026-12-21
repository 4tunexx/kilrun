import type { ModeRules } from '../../shared/mode-rules.js';

const modeRules = new Map<string, ModeRules>();

export function setPluginModeRules(id: string, rules: ModeRules): void {
  modeRules.set(id, rules);
}

/** Rule preset of a plugin mode room (`id` or `id_practice`), if it ships one. */
export function pluginModeRules(roomName: string): ModeRules | undefined {
  return modeRules.get(roomName.replace(/_practice$/, ''));
}
