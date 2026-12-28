/**
 * Synthesises the game's own sound clips into public/game/sounds/*.wav.
 * Original audio, no samples: run `node scripts/make-sounds.mjs` after changing one.
 * The noise is seeded, so the same script always writes the same files.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 32000;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'game', 'sounds');

let seed = 1;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 2 ** 31) - 1;
};
const TAU = Math.PI * 2;
const NOTE = { C4: 261.6, E4: 329.6, G4: 392, A4: 440, C5: 523.3, D5: 587.3, E5: 659.3, F5: 698.5, G5: 784, A5: 880, B5: 987.8, C6: 1046.5, D6: 1174.7, E6: 1318.5, G6: 1568 };

const wave = {
  sine: (p) => Math.sin(p),
  tri: (p) => (2 / Math.PI) * Math.asin(Math.sin(p)),
  // Softened, so nothing sounds like a cheap beeper.
  saw: (p) => (Math.sin(p) + Math.sin(2 * p) / 2 + Math.sin(3 * p) / 3 + Math.sin(4 * p) / 4 + Math.sin(5 * p) / 5) * 0.6,
  square: (p) => (Math.sin(p) + Math.sin(3 * p) / 3 + Math.sin(5 * p) / 5) * 0.8,
};

/** A clip being mixed. Times in seconds. */
class Clip {
  constructor(seconds) {
    this.d = new Float32Array(Math.ceil(seconds * RATE));
  }
  add(at, len, fn) {
    const start = Math.floor(at * RATE);
    const n = Math.floor(len * RATE);
    for (let i = 0; i < n && start + i < this.d.length; i += 1) this.d[start + i] += fn(i / RATE, i / n);
    return this;
  }
  /** Pitch slides from f0 to f1; quick attack, exponential fade. */
  tone(at, len, f0, f1, gain, { type = 'sine', attack = 0.004, fade = 5, vibrato = 0, curve = 1 } = {}) {
    let phase = 0;
    return this.add(at, len, (t, k) => {
      const f = f0 * (f1 / f0) ** (k ** curve) * (1 + vibrato * Math.sin(t * 38));
      phase += (TAU * f) / RATE;
      return wave[type](phase) * gain * Math.min(1, t / attack) * Math.exp(-fade * k) * Math.min(1, (1 - k) * 12);
    });
  }
  /** Filtered noise: a two-pole band whose centre slides from f0 to f1. */
  noise(at, len, f0, f1, gain, { q = 1, attack = 0.003, fade = 5, shape = null } = {}) {
    let low = 0;
    let band = 0;
    return this.add(at, len, (t, k) => {
      const f = 2 * Math.sin((Math.PI * Math.min(RATE / 6.5, f0 * (f1 / f0) ** k)) / RATE);
      low += f * band;
      const high = rnd() - low - band / q;
      band += f * high;
      const env = shape ? shape(k) : Math.min(1, t / attack) * Math.exp(-fade * k) * Math.min(1, (1 - k) * 12);
      return band * gain * env;
    });
  }
  echo(delay, gain, times = 3) {
    const step = Math.floor(delay * RATE);
    for (let n = 1; n <= times; n += 1) {
      const src = this.d.slice();
      for (let i = this.d.length - 1; i >= step; i -= 1) this.d[i] += src[i - step] * gain;
      gain *= gain;
    }
    return this;
  }
  /** Fold the tail over the start, so it repeats without a click. */
  loop(seconds) {
    const n = Math.floor(seconds * RATE);
    const body = this.d.length - n;
    for (let i = 0; i < n; i += 1) {
      const k = i / n;
      this.d[i] = this.d[i] * Math.sqrt(k) + this.d[body + i] * Math.sqrt(1 - k);
    }
    this.d = this.d.slice(0, body);
    return this;
  }
  drive(amount) {
    for (let i = 0; i < this.d.length; i += 1) this.d[i] = Math.tanh(this.d[i] * amount);
    return this;
  }
  save(name, peak = 0.8) {
    let top = 0;
    for (const v of this.d) top = Math.max(top, Math.abs(v));
    const b = Buffer.alloc(44 + this.d.length * 2);
    b.write('RIFF', 0);
    b.writeUInt32LE(36 + this.d.length * 2, 4);
    b.write('WAVEfmt ', 8);
    b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20);
    b.writeUInt16LE(1, 22);
    b.writeUInt32LE(RATE, 24);
    b.writeUInt32LE(RATE * 2, 28);
    b.writeUInt16LE(2, 32);
    b.writeUInt16LE(16, 34);
    b.write('data', 36);
    b.writeUInt32LE(this.d.length * 2, 40);
    this.d.forEach((v, i) => b.writeInt16LE(Math.round((v / (top || 1)) * peak * 32767), 44 + i * 2));
    writeFileSync(join(OUT, `${name}.wav`), b);
    let rms = 0;
    for (const v of this.d) rms += (v / (top || 1)) ** 2;
    console.log(name.padEnd(22), `${(this.d.length / RATE).toFixed(2)}s`, `rms ${Math.sqrt(rms / this.d.length).toFixed(2)}`);
  }
}

mkdirSync(OUT, { recursive: true });
const make = (name, seconds, fn, peak) => {
  seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const c = new Clip(seconds);
  fn(c);
  c.save(name, peak);
};
/** Bell-like note. */
const bell = (c, at, f, gain, len = 0.6) => c.tone(at, len, f, f, gain, { fade: 5 }).tone(at, len * 0.6, f * 2.01, f * 2.01, gain * 0.35, { fade: 6 }).tone(at, len * 0.3, f * 3.9, f * 3.9, gain * 0.15, { fade: 7 });
/** Brass-ish stab. */
const brass = (c, at, f, gain, len = 0.35) => c.tone(at, len, f, f, gain, { type: 'saw', attack: 0.015, fade: 2.6 }).tone(at, len, f * 1.005, f * 1.005, gain * 0.7, { type: 'saw', attack: 0.02, fade: 2.6 });
const thump = (c, at, gain, f = 130, len = 0.28) => c.tone(at, len, f, 38, gain, { fade: 4, curve: 0.5 });

// --- Moving ---------------------------------------------------------------
make('own-jump', 0.24, (c) => c.noise(0, 0.2, 500, 1500, 0.7, { q: 1.2, attack: 0.01 }).tone(0, 0.18, 190, 420, 0.35, { type: 'tri', attack: 0.01 }), 0.45);
make('own-wall-jump', 0.32, (c) => { thump(c, 0, 0.9, 170, 0.12); c.noise(0, 0.06, 2400, 900, 0.8).noise(0.05, 0.25, 500, 1900, 0.6, { attack: 0.03 }); }, 0.6);
make('own-slide', 0.7, (c) => c.noise(0, 0.7, 1700, 700, 0.8, { q: 0.9, attack: 0.03, fade: 2.6 }).noise(0, 0.7, 320, 180, 0.7, { q: 1, attack: 0.02, fade: 2.6 }), 0.5);
make('own-crouch', 0.18, (c) => c.noise(0, 0.07, 700, 400, 0.6, { attack: 0.01 }).noise(0.06, 0.1, 1100, 600, 0.35, { attack: 0.02 }), 0.28);
make('own-step-ice', 0.2, (c) => { c.noise(0, 0.05, 5200, 3800, 0.8, { q: 2 }).noise(0.02, 0.12, 3300, 2400, 0.45, { q: 3 }).tone(0, 0.08, 2300, 2100, 0.12); thump(c, 0, 0.4, 120, 0.07); }, 0.42);
make('own-step-sand', 0.24, (c) => c.noise(0, 0.22, 1900, 850, 0.7, { q: 0.7, attack: 0.025, fade: 4 }).noise(0.03, 0.14, 420, 240, 0.4, { attack: 0.02 }), 0.38);

// --- Props ----------------------------------------------------------------
make('own-glass-break', 1, (c) => {
  c.noise(0, 0.12, 5000, 3500, 1, { q: 0.8 });
  for (let i = 0; i < 26; i += 1) { const at = 0.01 + (i / 26) ** 1.6 * 0.7; const f = 2400 + Math.abs(rnd()) * 4200; c.tone(at, 0.1 + Math.abs(rnd()) * 0.12, f, f * 0.98, 0.22 * (1 - at), { fade: 7, attack: 0.001 }); }
});
make('own-explosion', 1.5, (c) => { c.noise(0, 0.1, 3000, 800, 0.9).noise(0, 1.4, 900, 90, 1.3, { q: 0.8, fade: 4.5 }).noise(0.05, 1.2, 180, 50, 1.4, { q: 1.2, fade: 3.5 }); thump(c, 0, 1.6, 110, 0.7); c.drive(1.8); }, 0.9);
make('own-zap', 0.4, (c) => c.add(0, 0.38, (t, k) => Math.sign(Math.sin(t * TAU * 115)) * rnd() * 0.5 * Math.exp(-4 * k) * (Math.sin(t * 190) > -0.3 ? 1 : 0.15)).tone(0, 0.3, 2600, 500, 0.3, { type: 'saw', vibrato: 0.25 }), 0.6);

// --- Powers ---------------------------------------------------------------
make('own-power-fly', 0.8, (c) => c.noise(0, 0.8, 300, 1800, 0.9, { q: 1.1, shape: (k) => Math.sin(Math.PI * k ** 0.7) }).tone(0, 0.7, 260, 780, 0.25, { attack: 0.1, fade: 2 }).tone(0.05, 0.7, 390, 1170, 0.15, { attack: 0.12, fade: 2 }), 0.6);
make('own-power-berserk', 1.1, (c) => { thump(c, 0, 1, 90, 0.4); c.tone(0.02, 1, 95, 62, 0.8, { type: 'saw', attack: 0.06, fade: 2.2, vibrato: 0.12 }).tone(0.02, 1, 143, 90, 0.5, { type: 'saw', attack: 0.08, fade: 2.2, vibrato: 0.1 }).noise(0.02, 0.9, 500, 260, 0.7, { q: 2, attack: 0.08, fade: 2.4 }).drive(2.2); }, 0.8);
make('own-power-thunder', 0.5, (c) => c.tone(0, 0.45, 300, 2200, 0.35, { type: 'saw', attack: 0.15, fade: 0.6, vibrato: 0.2 }).noise(0, 0.45, 900, 5000, 0.5, { q: 2, shape: (k) => k * k }), 0.55);
make('own-thunder-strike', 2, (c) => { for (const at of [0, 0.05, 0.13, 0.17]) c.noise(at, 0.06, 5200, 1800, 1.2, { q: 0.7 }); c.noise(0.05, 1.9, 420, 60, 1.5, { q: 0.9, fade: 3.6 }).noise(0.25, 1.6, 140, 50, 1.2, { q: 1.2, attack: 0.1, fade: 3 }); thump(c, 0, 1.4, 120, 0.5); c.drive(1.7); }, 0.9);
make('own-power-slam', 0.45, (c) => c.noise(0, 0.42, 350, 2400, 0.9, { q: 1, attack: 0.03, fade: 2.4 }).tone(0, 0.35, 120, 460, 0.5, { type: 'tri', attack: 0.02, fade: 2 }), 0.6);
make('own-slam-impact', 1.2, (c) => { thump(c, 0, 1.8, 140, 0.8); c.noise(0, 0.08, 2500, 900, 0.9).noise(0.02, 1.1, 600, 80, 1.1, { q: 0.8, fade: 4.5 }); for (let i = 0; i < 9; i += 1) c.noise(0.18 + Math.abs(rnd()) * 0.6, 0.05, 900 + Math.abs(rnd()) * 1200, 500, 0.25); c.drive(1.6); }, 0.9);
make('own-power-cloak', 0.7, (c) => { [1400, 1050, 790, 590].forEach((f, i) => c.tone(i * 0.07, 0.5, f, f * 0.7, 0.25, { attack: 0.03, fade: 4 })); c.noise(0, 0.6, 4200, 700, 0.35, { q: 1.4, attack: 0.05, fade: 3 }); }, 0.5);
make('own-power-ready', 0.4, (c) => { bell(c, 0, NOTE.G5, 0.5, 0.25); bell(c, 0.08, NOTE.C6, 0.6, 0.32); }, 0.4);
make('own-pu-heal', 0.8, (c) => { [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => bell(c, i * 0.07, f, 0.4, 0.5)); }, 0.55);
make('own-pu-shield', 0.7, (c) => { c.tone(0, 0.5, 180, 620, 0.6, { type: 'tri', attack: 0.02, fade: 2.5 }).noise(0, 0.4, 900, 3500, 0.35, { q: 3, attack: 0.05 }); bell(c, 0.16, 1240, 0.3, 0.5); }, 0.6);
make('own-pu-energy', 0.55, (c) => c.tone(0, 0.5, 240, 1500, 0.5, { type: 'square', attack: 0.02, fade: 1.6, vibrato: 0.05 }).noise(0, 0.4, 1800, 5200, 0.3, { q: 2, attack: 0.05 }), 0.5);
make('own-pu-launch', 0.9, (c) => { thump(c, 0, 1.1, 150, 0.3); c.noise(0, 0.85, 700, 260, 1.2, { q: 0.8, fade: 3 }).noise(0, 0.5, 1500, 3800, 0.4, { q: 1, attack: 0.03, fade: 3 }).drive(1.4); }, 0.75);
make('own-pu-nova', 1.1, (c) => { thump(c, 0, 0.7, 110, 0.3); c.noise(0, 0.5, 5200, 1400, 0.7, { q: 1.2, fade: 3 }); for (let i = 0; i < 16; i += 1) { const f = 1800 + Math.abs(rnd()) * 3200; c.tone(0.03 + i * 0.05, 0.25, f, f * 0.94, 0.16, { attack: 0.001, fade: 6 }); } }, 0.65);
make('own-pu-blink', 0.4, (c) => c.tone(0, 0.18, 1500, 180, 0.6, { type: 'tri', fade: 2 }).tone(0.16, 0.2, 260, 1900, 0.5, { type: 'tri', fade: 3 }).noise(0, 0.35, 3000, 900, 0.35, { q: 1.5 }), 0.55);
make('own-pu-buff', 0.65, (c) => { [NOTE.G4, NOTE.C5, NOTE.G5].forEach((f, i) => c.tone(i * 0.06, 0.45, f, f, 0.4, { type: 'tri', attack: 0.01, fade: 4 })); c.noise(0, 0.5, 800, 4200, 0.3, { q: 1.5, attack: 0.08, fade: 2.5 }); }, 0.55);
make('own-pu-end', 0.4, (c) => c.tone(0, 0.16, NOTE.G5, NOTE.G5, 0.35, { type: 'tri', fade: 4 }).tone(0.12, 0.26, NOTE.C5, NOTE.C5 * 0.98, 0.35, { type: 'tri', fade: 4 }), 0.35);

// --- Kills, streaks and combos ---------------------------------------------
make('own-combo-hit', 0.12, (c) => c.tone(0, 0.11, 760, 900, 0.6, { type: 'tri', attack: 0.002, fade: 5 }).noise(0, 0.03, 3500, 2500, 0.4), 0.4);
make('own-combo-kill', 0.5, (c) => { thump(c, 0, 1, 160, 0.22); c.noise(0, 0.09, 3200, 1200, 0.7); brass(c, 0.03, NOTE.C5, 0.35, 0.4); brass(c, 0.03, NOTE.G5, 0.25, 0.4); c.drive(1.3); }, 0.6);
const LADDER = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6];
/** Every tier is longer, higher and heavier than the one before. */
['first-blood', 'double', 'triple', 'multi', 'mega', 'monster'].forEach((name, tier) =>
  make(`own-streak-${name}`, 0.75 + tier * 0.17, (c) => {
    thump(c, 0, 0.8 + tier * 0.15, 130, 0.35);
    c.noise(0, 0.12, 2600, 1000, 0.5);
    const notes = LADDER.slice(0, Math.max(1, Math.min(6, tier + 1)));
    notes.forEach((f, i) => brass(c, i * 0.075, f, 0.38, 0.3));
    const end = notes.length * 0.075;
    for (const f of [0.5, 0.75, 1]) brass(c, end, notes[notes.length - 1] * f, 0.3, 0.45 + tier * 0.1);
    if (tier >= 3) c.noise(end, 0.7, 6000, 3000, 0.35, { q: 0.8, fade: 4 });
    c.drive(1.25);
  }, 0.7)
);
make('own-streak-fire', 1.1, (c) => { c.noise(0, 1.05, 500, 1400, 0.8, { q: 0.8, attack: 0.05, fade: 3 }); [NOTE.A4, NOTE.C5, NOTE.E5, NOTE.A5].forEach((f, i) => brass(c, 0.05 + i * 0.09, f, 0.4, 0.45)); c.drive(1.4); }, 0.7);
make('own-streak-unstoppable', 1.4, (c) => { for (let i = 0; i < 4; i += 1) thump(c, i * 0.13, 1, 120, 0.2); [NOTE.C4, NOTE.G4, NOTE.C5, NOTE.E5].forEach((f) => brass(c, 0.52, f, 0.35, 0.8)); c.noise(0.52, 0.7, 5000, 2500, 0.35, { q: 0.8 }).drive(1.5); }, 0.75);
make('own-streak-rampage', 1.7, (c) => { for (let i = 0; i < 6; i += 1) thump(c, i * 0.09, 1 + i * 0.08, 130, 0.16); [NOTE.A4 / 2, NOTE.A4, NOTE.C5, NOTE.E5, NOTE.A5].forEach((f) => brass(c, 0.56, f, 0.35, 1.05)); c.tone(0.56, 1, 110, 55, 0.6, { type: 'saw', fade: 2, vibrato: 0.08 }).noise(0.56, 0.9, 5200, 2200, 0.4, { q: 0.8 }).drive(1.7); }, 0.8);

// --- Match ------------------------------------------------------------------
make('own-countdown', 0.16, (c) => c.tone(0, 0.15, 880, 880, 0.6, { type: 'tri', fade: 5 }).tone(0, 0.06, 1760, 1760, 0.2), 0.45);
make('own-match-end', 1.3, (c) => { c.noise(0, 0.5, 1200, 5000, 0.35, { q: 1, attack: 0.3, fade: 1 }); thump(c, 0.3, 1.2, 100, 0.5); [NOTE.C4, NOTE.G4, NOTE.C5].forEach((f) => brass(c, 0.3, f, 0.35, 0.9)); c.drive(1.3); }, 0.7);
make('own-mvp-show', 3.2, (c) => {
  [[0, NOTE.G4], [0.16, NOTE.G4], [0.32, NOTE.G4], [0.48, NOTE.C5], [0.88, NOTE.E5], [1.2, NOTE.D5], [1.36, NOTE.E5], [1.52, NOTE.G5]].forEach(([t, f]) => { brass(c, t, f, 0.4, 0.4); brass(c, t, f / 2, 0.25, 0.4); });
  for (const f of [0.5, 0.75, 1, 1.25, 1.5]) brass(c, 1.86, NOTE.C5 * f, 0.3, 1.3);
  [0, 0.48, 0.88, 1.2, 1.86].forEach((t) => thump(c, t, 1, 110, 0.3));
  c.noise(1.86, 1.2, 6000, 3000, 0.35, { q: 0.7, fade: 4 }).drive(1.3);
}, 0.75);
make('own-emote-pop', 0.16, (c) => c.tone(0, 0.14, 420, 1150, 0.6, { attack: 0.004, fade: 3 }), 0.4);
make('own-finish-line', 1.5, (c) => { [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => brass(c, i * 0.11, f, 0.35, 0.3)); for (const f of [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6]) brass(c, 0.46, f, 0.28, 0.95); c.noise(0.46, 0.9, 5500, 3000, 0.3, { q: 0.8 }); }, 0.7);
make('own-checkpoint', 0.6, (c) => { bell(c, 0, NOTE.E5, 0.5, 0.4); bell(c, 0.1, NOTE.A5, 0.6, 0.5); }, 0.55);
make('own-skill-point', 0.8, (c) => { [NOTE.C5, NOTE.G5, NOTE.E6].forEach((f, i) => bell(c, i * 0.08, f, 0.45, 0.55)); c.noise(0.1, 0.5, 5000, 7000, 0.15, { q: 2, attack: 0.1 }); }, 0.5);
make('own-button', 0.16, (c) => { c.noise(0, 0.025, 2600, 1800, 0.8); thump(c, 0, 0.6, 240, 0.06); c.noise(0.07, 0.03, 3400, 2400, 0.45); }, 0.5);
make('own-door', 0.9, (c) => { c.noise(0, 0.75, 260, 420, 0.8, { q: 2, attack: 0.05, fade: 1.6 }).tone(0.04, 0.6, 74, 96, 0.4, { type: 'saw', attack: 0.06, fade: 1.5, vibrato: 0.06 }); thump(c, 0.72, 1, 120, 0.16); }, 0.55);
make('own-teleport', 0.7, (c) => c.tone(0, 0.6, 300, 1700, 0.4, { attack: 0.05, fade: 2.2, vibrato: 0.06 }).tone(0.04, 0.6, 450, 2500, 0.25, { attack: 0.05, fade: 2.2, vibrato: 0.06 }).noise(0, 0.6, 900, 5200, 0.35, { q: 1.6, attack: 0.08, fade: 2.4 }), 0.55);
make('own-void-fall', 1.1, (c) => c.tone(0, 1.05, 900, 70, 0.5, { type: 'tri', attack: 0.02, fade: 1.4 }).noise(0, 1, 2200, 200, 0.7, { q: 1, attack: 0.05, fade: 2 }), 0.6);
make('own-boss-land', 1.6, (c) => { thump(c, 0, 2, 105, 1); c.noise(0, 0.1, 1800, 600, 1).noise(0.02, 1.4, 420, 55, 1.4, { q: 0.8, fade: 4 }); for (let i = 0; i < 12; i += 1) c.noise(0.25 + Math.abs(rnd()) * 0.9, 0.06, 700 + Math.abs(rnd()) * 900, 400, 0.3); c.drive(1.9); }, 0.95);

// --- Weather (the first two and the wind repeat without a seam) ----------------
make('own-rain', 5, (c) => {
  c.noise(0, 5, 2600, 2600, 0.55, { q: 0.6, shape: () => 1 }).noise(0, 5, 700, 700, 0.35, { q: 0.7, shape: () => 1 });
  for (let i = 0; i < 260; i += 1) c.tone(Math.abs(rnd()) * 4.9, 0.03, 1500 + Math.abs(rnd()) * 2600, 900, 0.12 * Math.abs(rnd()), { attack: 0.001, fade: 6 });
  c.loop(1);
}, 0.5);
make('own-wind', 7, (c) => {
  c.noise(0, 7, 340, 340, 0.9, { q: 1.6, shape: (k) => 0.6 + 0.4 * Math.sin(k * TAU * 2) }).noise(0, 7, 780, 780, 0.35, { q: 4, shape: (k) => 0.5 + 0.5 * Math.sin(k * TAU * 3 + 1) });
  c.loop(1.4);
}, 0.45);
make('own-thunder', 4, (c) => { c.noise(0, 0.12, 2600, 700, 0.7, { q: 0.8 }).noise(0, 3.9, 260, 48, 1.7, { q: 0.9, attack: 0.05, fade: 3 }); for (const at of [0.35, 0.8, 1.5, 2.1]) c.noise(at, 1.2, 160, 55, 0.9, { q: 1.1, attack: 0.15, fade: 3 }); c.drive(1.8); }, 0.85);
