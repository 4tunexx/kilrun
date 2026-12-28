import { ACCENT, type Kit } from './training-kit';

export const jumpPad = (kit: Kit, x: number, z: number, boost: number, top = 0, yaw = 0) => {
  for (let i = 0; i < 2; i += 1) {
    const plate = kit.neon('Jump pad lift', [x, top + 0.25, z], [2.4, 0.03, 2.4], ACCENT, yaw);
    plate.opacity = 0.1;
    plate.ambient = { rise: 1.6, periodMs: 1900, phase: i / 2 };
  }
  return kit.box('Jump pad', [x, top, z], [3, 0.2, 3], 'dark', {
    rotation: [0, yaw, 0],
    kind: 'jump_pad',
    jumpPad: { enabled: true, boost },
    glow: { enabled: true, color: ACCENT, intensity: 0.7, bloom: 0.2, pulse: 'breathe', pulseSpeed: 0.5 },
  });
};
