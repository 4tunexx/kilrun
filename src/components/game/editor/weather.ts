/**
 * What the Weather tab stores with a map. One table describes every effect and
 * every slider: the panel is drawn from it, and saved maps are cleaned with it.
 */
export type WeatherField =
  | { key: string; label: string; type: 'range'; min: number; max: number; step: number; value: number; unit?: string }
  | { key: string; label: string; type: 'color'; value: string }
  | { key: string; label: string; type: 'toggle'; value: boolean };

const range = (key: string, label: string, min: number, max: number, step: number, value: number, unit?: string): WeatherField =>
  ({ key, label, type: 'range', min, max, step, value, unit });
const color = (key: string, label: string, value: string): WeatherField => ({ key, label, type: 'color', value });
const toggle = (key: string, label: string, value: boolean): WeatherField => ({ key, label, type: 'toggle', value });

export const WEATHER_EFFECTS = {
  sky: {
    label: 'Sky colour',
    hint: 'Paints over the sky of the World tab, from the horizon to straight up.',
    fields: [color('top', 'Above', '#3f8fdc'), color('horizon', 'Horizon', '#bfe3f7'), range('opacity', 'Opacity', 0, 1, 0.01, 1), range('bands', 'Comic steps (0 = smooth)', 0, 8, 1, 0)],
  },
  sun: {
    label: 'Sun',
    hint: 'A sun disc in the sky. It also decides where the light and the shadows come from.',
    fields: [
      color('color', 'Colour', '#ffd77a'), range('size', 'Size', 0.5, 12, 0.1, 4, '°'), range('glow', 'Glow', 0, 2, 0.05, 0.9),
      range('height', 'Height in the sky', 2, 90, 1, 45, '°'), range('turn', 'Direction', 0, 360, 1, 50, '°'),
      range('light', 'Light', 0, 3, 0.05, 1), toggle('lights', 'Lights the map', true),
    ],
  },
  moon: {
    label: 'Moon',
    hint: 'Lights the map when the sun is off.',
    fields: [
      color('color', 'Colour', '#dfe8ff'), range('size', 'Size', 0.5, 14, 0.1, 5, '°'), range('glow', 'Glow', 0, 2, 0.05, 0.6),
      range('phase', 'Phase (1 = full)', 0, 1, 0.01, 0.8), range('height', 'Height in the sky', 2, 90, 1, 40, '°'),
      range('turn', 'Direction', 0, 360, 1, 220, '°'), range('light', 'Light', 0, 3, 0.05, 0.6), toggle('lights', 'Lights the map', true),
    ],
  },
  stars: {
    label: 'Stars',
    hint: 'Twinkling stars behind the clouds.',
    fields: [color('color', 'Colour', '#ffffff'), range('amount', 'Amount', 0, 1, 0.01, 0.5), range('opacity', 'Opacity', 0, 1, 0.01, 0.9), range('twinkle', 'Twinkle', 0, 1, 0.01, 0.5)],
  },
  clouds: {
    label: 'Clouds',
    hint: 'Drawn clouds that drift with the wind.',
    fields: [
      color('color', 'Lit side', '#ffffff'), color('shade', 'Shaded side', '#8fa3bf'), range('cover', 'Cover', 0, 1, 0.01, 0.45),
      range('opacity', 'Opacity', 0, 1, 0.01, 0.9), range('size', 'Size', 0.3, 3, 0.05, 1), range('speed', 'Speed', 0, 4, 0.05, 1),
      range('outline', 'Ink outline', 0, 1, 0.01, 0.5),
    ],
  },
  rain: {
    label: 'Rain',
    hint: 'Falls outside only: roofs and tunnels stay dry.',
    fields: [
      color('color', 'Colour', '#b8d4ee'), range('amount', 'Amount', 0, 1, 0.01, 0.5), range('opacity', 'Opacity', 0, 1, 0.01, 0.5),
      range('speed', 'Fall speed', 5, 45, 1, 24, ' m/s'), range('length', 'Drop length', 0.1, 2.5, 0.05, 0.8, ' m'),
      range('width', 'Drop width', 0.005, 0.06, 0.001, 0.016, ' m'), range('splash', 'Splashes', 0, 1, 0.01, 0.6), range('lens', 'On the screen', 0, 1, 0.01, 0.5), range('volume', 'Sound', 0, 1, 0.01, 0.6),
    ],
  },
  snow: {
    label: 'Snow',
    hint: 'Falls outside only.',
    fields: [
      color('color', 'Colour', '#ffffff'), range('amount', 'Amount', 0, 1, 0.01, 0.5), range('opacity', 'Opacity', 0, 1, 0.01, 0.9),
      range('speed', 'Fall speed', 0.3, 12, 0.1, 1.8, ' m/s'), range('size', 'Flake size', 0.02, 0.3, 0.005, 0.07, ' m'), range('sway', 'Sway', 0, 3, 0.05, 0.8), range('lens', 'On the screen', 0, 1, 0.01, 0.4),
    ],
  },
  fog: {
    label: 'Fog',
    hint: 'Hides the distance, in every direction. Replaces the fog of the World tab.',
    fields: [color('color', 'Colour', '#a9b8c6'), range('density', 'Thickness', 0, 0.12, 0.001, 0.025), range('lens', 'On the screen', 0, 1, 0.01, 0.25)],
  },
  mist: {
    label: 'Ground mist',
    hint: 'Slow banks of mist lying on the floor.',
    fields: [
      color('color', 'Colour', '#c9d8e4'), range('amount', 'Amount', 0, 1, 0.01, 0.5), range('opacity', 'Opacity', 0, 1, 0.01, 0.3),
      range('height', 'Height', 0.2, 8, 0.1, 1.2, ' m'), range('size', 'Bank size', 2, 16, 0.5, 7, ' m'), range('speed', 'Drift', 0, 4, 0.05, 0.6), range('lens', 'On the screen', 0, 1, 0.01, 0.2),
    ],
  },
  smoke: {
    label: 'Smoke',
    hint: 'Rises from the spots you place, or drifts over the whole map when there are none.',
    fields: [
      color('color', 'Lit side', '#8b8f96'), color('shade', 'Shaded side', '#3c4048'), range('amount', 'Amount', 0, 1, 0.01, 0.5),
      range('opacity', 'Opacity', 0, 1, 0.01, 0.6), range('size', 'Puff size', 0.5, 10, 0.1, 2.5, ' m'), range('height', 'Rises', 1, 40, 0.5, 10, ' m'),
      range('spread', 'Spread', 0, 10, 0.1, 1.2, ' m'), range('speed', 'Speed', 0.1, 4, 0.05, 1),
    ],
  },
  storm: {
    label: 'Storm',
    hint: 'Lightning and thunder. Flashes stay gentle for players who ask their system for less motion.',
    fields: [
      color('color', 'Lightning colour', '#cfe0ff'), range('rate', 'Strikes a minute', 0, 30, 0.5, 8), range('flash', 'Flash', 0, 3, 0.05, 1),
      range('volume', 'Thunder', 0, 1, 0.01, 0.8),
    ],
  },
  wind: {
    label: 'Wind',
    hint: 'Pushes the rain, snow, smoke, mist and clouds. It does not push players.',
    fields: [range('strength', 'Strength', 0, 25, 0.5, 5, ' m/s'), range('turn', 'Blows towards', 0, 360, 1, 90, '°'), range('gusts', 'Gusts', 0, 1, 0.01, 0.3), range('volume', 'Sound', 0, 1, 0.01, 0.3)],
  },
} as const satisfies Record<string, { label: string; hint: string; fields: WeatherField[] }>;

export type WeatherKind = keyof typeof WEATHER_EFFECTS;
export const WEATHER_KINDS = Object.keys(WEATHER_EFFECTS) as WeatherKind[];
export type WeatherEffect = { on: boolean } & Record<string, number | string | boolean>;
/** x, y, z and how much bigger than normal. */
export type SmokeSpot = [number, number, number, number];
export const MAX_SMOKE_SPOTS = 12;

export type WeatherSettings = {
  /** Where it is shown: in matches and Play Test, only while editing, or both. */
  where?: 'both' | 'play' | 'editor';
  /** Brightness of all daylight; storms are dark. */
  daylight?: number;
  spots?: SmokeSpot[];
} & { [K in WeatherKind]?: Partial<WeatherEffect> & { on: boolean } };

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** One effect with every value filled in and inside its limits. */
export function weatherEffect(weather: WeatherSettings | undefined, kind: WeatherKind): WeatherEffect {
  const raw = (weather?.[kind] ?? {}) as Record<string, unknown>;
  const out: WeatherEffect = { on: raw.on === true };
  for (const f of WEATHER_EFFECTS[kind].fields as readonly WeatherField[]) {
    const v = raw[f.key];
    if (f.type === 'range') out[f.key] = num(v, f.min, f.max, f.value);
    else if (f.type === 'color') out[f.key] = typeof v === 'string' && HEX.test(v) ? v : f.value;
    else out[f.key] = typeof v === 'boolean' ? v : f.value;
  }
  return out;
}

export const weatherDaylight = (weather?: WeatherSettings) => num(weather?.daylight, 0, 2, 1);

export function smokeSpots(weather?: WeatherSettings): SmokeSpot[] {
  if (!Array.isArray(weather?.spots)) return [];
  return weather.spots
    .filter((s) => Array.isArray(s) && s.slice(0, 3).every((n) => typeof n === 'number' && Number.isFinite(n)))
    .slice(0, MAX_SMOKE_SPOTS)
    .map((s) => [s[0], s[1], s[2], num(s[3], 0.2, 6, 1)]);
}

/** The weather as seen in one place, or undefined when there is none there. */
export function weatherFor(weather: WeatherSettings | undefined, view: 'play' | 'editor'): WeatherSettings | undefined {
  if (!weather || (weather.where && weather.where !== 'both' && weather.where !== view)) return undefined;
  return WEATHER_KINDS.some((k) => weather[k]?.on) || weatherDaylight(weather) !== 1 ? weather : undefined;
}

/** Unit vector towards something in the sky. `turn` 0 is +z, 90 is +x. */
export function skyDirection(height: number, turn: number): [number, number, number] {
  const h = (height * Math.PI) / 180;
  const t = (turn * Math.PI) / 180;
  return [Math.sin(t) * Math.cos(h), Math.sin(h), Math.cos(t) * Math.cos(h)];
}

/** The body that lights the map, if the weather has one: the sun, or else the moon. */
export function weatherLight(weather?: WeatherSettings): { direction: [number, number, number]; color: string; light: number } | null {
  for (const kind of ['sun', 'moon'] as const) {
    const e = weatherEffect(weather, kind);
    if (e.on && e.lights) {
      return { direction: skyDirection(e.height as number, e.turn as number), color: e.color as string, light: e.light as number };
    }
  }
  return null;
}

/** How much of the weather reaches a camera under the open sky. */
export function lensWeather(weather?: WeatherSettings): { rain: number; snow: number; mist: number } {
  const of = (kind: WeatherKind, much: (e: WeatherEffect) => number) => {
    const e = weatherEffect(weather, kind);
    return e.on ? (e.lens as number) * much(e) : 0;
  };
  return {
    rain: of('rain', (e) => 0.3 + 1.7 * (e.amount as number)),
    snow: of('snow', (e) => 0.3 + 1.7 * (e.amount as number)),
    mist: Math.max(of('fog', (e) => Math.min(2, (e.density as number) / 0.02)), of('mist', (e) => 2 * (e.amount as number))),
  };
}

/** Brightness of a lightning flash `t` seconds after it struck: a hit, a second flicker, then gone. */
export function flashAt(t: number): number {
  if (t < 0 || t > 0.9) return 0;
  const first = Math.exp(-t * 9);
  const second = t > 0.16 ? 0.7 * Math.exp(-(t - 0.16) * 7) : 0;
  return Math.max(first, second);
}

export const WEATHER_PRESETS: { id: string; label: string; weather: WeatherSettings }[] = [
  { id: 'none', label: 'No weather', weather: {} },
  { id: 'clear', label: 'Sunny day', weather: { sky: { on: true, top: '#3f8fdc', horizon: '#bfe3f7' }, sun: { on: true }, clouds: { on: true, cover: 0.32 }, wind: { on: true, strength: 3, volume: 0 } } },
  {
    id: 'sunset', label: 'Sunset',
    weather: { sky: { on: true, top: '#4a3a78', horizon: '#ff9a5c' }, sun: { on: true, color: '#ff8a3c', height: 9, size: 7, glow: 1.5 }, clouds: { on: true, color: '#ffb27a', shade: '#8a4a66', cover: 0.42 }, wind: { on: true, strength: 2, volume: 0 } },
  },
  {
    id: 'night', label: 'Clear night',
    weather: { daylight: 0.6, sky: { on: true, top: '#060a1e', horizon: '#1c2a4e' }, moon: { on: true }, stars: { on: true, amount: 0.7 }, clouds: { on: true, color: '#5c6b8c', shade: '#2a3450', cover: 0.22, opacity: 0.7 } },
  },
  {
    id: 'blood', label: 'Blood moon',
    weather: { daylight: 0.7, sky: { on: true, top: '#12060c', horizon: '#4a1420' }, moon: { on: true, color: '#ff4a33', size: 11, glow: 1.6, phase: 1, light: 1.1 }, stars: { on: true, amount: 0.3 }, mist: { on: true, color: '#7a2a2a' } },
  },
  {
    id: 'rain', label: 'Rain',
    weather: { daylight: 0.8, sky: { on: true, top: '#6b7a8c', horizon: '#a3b0bd' }, rain: { on: true }, clouds: { on: true, color: '#9aa7b8', shade: '#5a6677', cover: 0.85 }, wind: { on: true, strength: 4 } },
  },
  {
    id: 'storm', label: 'Thunderstorm',
    weather: {
      daylight: 0.55, sky: { on: true, top: '#1a2030', horizon: '#46546a' }, rain: { on: true, amount: 0.9, speed: 32, length: 1.2 }, storm: { on: true }, clouds: { on: true, color: '#5b6577', shade: '#2c3342', cover: 1, speed: 2.2 },
      wind: { on: true, strength: 13, gusts: 0.7, volume: 0.6 }, fog: { on: true, color: '#3a4454', density: 0.016 },
    },
  },
  { id: 'snow', label: 'Snowfall', weather: { sky: { on: true, top: '#9fb4c8', horizon: '#dfe9f2' }, snow: { on: true }, clouds: { on: true, color: '#e6edf5', shade: '#aab8c8', cover: 0.75 }, wind: { on: true, strength: 1.5, volume: 0.1 } } },
  {
    id: 'blizzard', label: 'Blizzard',
    weather: { daylight: 0.85, sky: { on: true, top: '#b8c6d4', horizon: '#cfdbe6' }, snow: { on: true, amount: 1, speed: 5, sway: 2 }, fog: { on: true, color: '#cfdbe6', density: 0.045 }, wind: { on: true, strength: 18, gusts: 0.8, volume: 0.8 } },
  },
  { id: 'fog', label: 'Foggy morning', weather: { sky: { on: true, top: '#8fa6ba', horizon: '#d8d6cc' }, fog: { on: true, density: 0.03 }, mist: { on: true, amount: 0.7 }, sun: { on: true, color: '#ffe9c2', height: 14, glow: 1.4, light: 0.6 } } },
  { id: 'smoke', label: 'Smoke', weather: { smoke: { on: true } } },
  {
    id: 'sand', label: 'Sandstorm',
    weather: {
      daylight: 0.8, sky: { on: true, top: '#a87440', horizon: '#d09a5c' }, fog: { on: true, color: '#c08a4e', density: 0.04 }, mist: { on: true, color: '#d0a066', amount: 0.9, height: 5, speed: 4, size: 12 },
      wind: { on: true, strength: 20, gusts: 0.6, volume: 0.8 },
    },
  },
];
