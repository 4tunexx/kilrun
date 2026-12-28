import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_ENVIRONMENT } from './map-document';
import { applyAuthoredEnvironment, SUN_HOME } from './map-scene-visuals';
import { getCelLook } from '../renderer/cel-shading';
import { flashAt, smokeSpots, WEATHER_EFFECTS, WEATHER_KINDS, WEATHER_PRESETS, weatherEffect, weatherFor, weatherLight, type WeatherField } from './weather';

const rig = () => ({ ambient: new THREE.AmbientLight(), sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight() });

describe('weather', () => {
  it('fills in and limits every value of a saved map', () => {
    const rain = weatherEffect({ rain: { on: true, amount: 99, color: 'javascript:1', speed: NaN } }, 'rain');
    expect(rain).toMatchObject({ on: true, amount: 1, color: '#b8d4ee', speed: 24 });
    expect(smokeSpots({ spots: [[1, 2, 3, 50], ['x' as never, 0, 0, 1]] })).toEqual([[1, 2, 3, 6]]);
  });

  it('has presets that only use real settings', () => {
    for (const p of WEATHER_PRESETS) {
      for (const kind of WEATHER_KINDS) {
        const given = (p.weather[kind] ?? {}) as Record<string, unknown>;
        const clean = weatherEffect(p.weather, kind);
        const known = new Set((WEATHER_EFFECTS[kind].fields as readonly WeatherField[]).map((f) => f.key));
        for (const [key, value] of Object.entries(given)) {
          if (key !== 'on') expect(known, `${p.id} ${kind}.${key}`).toContain(key);
          expect(clean[key], `${p.id} ${kind}.${key}`).toBe(value);
        }
      }
    }
  });

  it('shows only where the author wants it', () => {
    const w = { where: 'play' as const, snow: { on: true } };
    expect(weatherFor(w, 'play')).toBe(w);
    expect(weatherFor(w, 'editor')).toBeUndefined();
    expect(weatherFor({ snow: { on: false } }, 'play')).toBeUndefined();
  });

  it('lights the map from the sun, or the moon when there is no sun', () => {
    expect(weatherLight({ moon: { on: true, height: 90 } })?.direction[1]).toBeCloseTo(1);
    expect(weatherLight({ sun: { on: true, color: '#ff0000' }, moon: { on: true } })?.color).toBe('#ff0000');
    expect(weatherLight({ sun: { on: true, lights: false } })).toBeNull();
  });

  it('flashes and fades', () => {
    expect(flashAt(0)).toBe(1);
    expect(flashAt(0.5)).toBeLessThan(0.15);
    expect(flashAt(2)).toBe(0);
  });

  it('is put into a scene and taken out again without leaving anything behind', () => {
    const scene = new THREE.Scene();
    const lights = rig();
    const env = { ...DEFAULT_ENVIRONMENT, look: { outline: 2 }, weather: WEATHER_PRESETS.find((p) => p.id === 'storm')!.weather };
    const h = applyAuthoredEnvironment(scene, env, { lights, sunHome: SUN_HOME, loadSkyTexture: false });
    expect(getCelLook().outline).toBe(2);
    expect(scene.getObjectByName('__weather')!.children.length).toBe(3);
    expect(lights.ambient.intensity).toBeCloseTo((env.ambientIntensity ?? 0.55) * 0.55);
    expect((scene.fog as THREE.FogExp2).density).toBeCloseTo(0.016);
    h.dispose();
    expect(scene.getObjectByName('__weather')).toBeUndefined();
    expect(getCelLook().outline).toBe(1);
    applyAuthoredEnvironment(scene, DEFAULT_ENVIRONMENT, { lights, sunHome: SUN_HOME, loadSkyTexture: false }).dispose();
    expect(lights.sun.position.toArray()).toEqual([...SUN_HOME]);
  });
});
