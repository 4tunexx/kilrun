/**
 * Draws a map's weather. The editor, Play Test and matches all use this, so it
 * looks the same everywhere. Everything moves on the graphics card, no light is
 * ever added while playing, and each effect is one draw call.
 */
import * as THREE from 'three';
import { playLoopedSound, playSound, stopLoopedSound } from '../effects/soundboard';
import type { LensWeather } from '../effects/screen-fx';
import { flashAt, lensWeather, skyDirection, smokeSpots, weatherEffect, type WeatherSettings } from './weather';

/** Colour blends as usual, but alpha is left alone: it carries the outlines of what is behind. */
const BLEND = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

const OUTPUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

const NOISE = /* glsl */ `
float hash21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash21( i ), hash21( i + vec2( 1, 0 ) ), f.x ), mix( hash21( i + vec2( 0, 1 ) ), hash21( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float fbm( vec2 p ) { float v = 0.0, a = 0.5; for ( int i = 0; i < 4; i ++ ) { v += a * vnoise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
`;

/** Height of the highest thing at a spot, from a picture of the map taken from above. */
const GROUND = /* glsl */ `
uniform sampler2D tTop;
uniform vec4 uTop; // centre x, centre z, half width (0 = no picture yet), height of the camera
float groundAt( vec2 xz ) {
  if ( uTop.z < 1.0 ) return -10000.0;
  vec2 uv = vec2( xz.x - uTop.x, uTop.y - xz.y ) / ( 2.0 * uTop.z ) + 0.5;
  if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return -10000.0;
  float d = texture2D( tTop, uv ).r;
  return d > 0.9999 ? -10000.0 : uTop.w - d * ${'400.0'};
}
`;

const TOP_DEPTH = 400;
const TOP_HALF = 90;
const TOP_SIZE = 512;

function quads(count: number, seedSize: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  // A fixed sequence, so the same map looks the same every time.
  let s = 11;
  const data = new Float32Array(count * seedSize).map(() => ((s = (s * 16807) % 2147483647) - 1) / 2147483646);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(data, seedSize));
  g.instanceCount = count;
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);

/** What falls on the camera now: nothing under a roof, and more when it looks up. */
export function createLensFeed(weather: WeatherSettings | undefined): (camera: THREE.Camera, roofs: THREE.Object3D[], dt: number) => LensWeather | undefined {
  const full = lensWeather(weather);
  if (!(full.rain + full.snow + full.mist > 0)) return () => undefined;
  const ray = new THREE.Raycaster();
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const now: LensWeather = { ...full };
  let wait = 0;
  let open = true;
  return (camera, roofs, dt) => {
    camera.getWorldPosition(eye);
    if ((wait -= dt) <= 0) {
      wait = 0.35;
      ray.set(eye, UP);
      ray.far = 60;
      open = !(full.rain + full.snow > 0) || ray.intersectObjects(roofs, true).length === 0;
    }
    camera.getWorldDirection(look);
    const facing = open ? 0.7 + Math.max(-0.4, look.y) : 0;
    now.rain = full.rain * facing;
    now.snow = full.snow * facing;
    return now;
  };
}

export interface WeatherFx {
  group: THREE.Group;
  /** Call once a frame before drawing. Seconds since the last call. */
  tick(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, dt: number): void;
  dispose(): void;
}

export interface WeatherFxOpts {
  /** Lights a lightning flash brightens; no light is ever added. */
  hemi?: THREE.HemisphereLight;
  /** Rain, wind and thunder are heard. Off in the editor. */
  sound?: boolean;
}

export function createWeatherFx(weather: WeatherSettings, opts: WeatherFxOpts = {}): WeatherFx {
  const group = new THREE.Group();
  group.name = '__weather';
  group.userData.skipBloom = true;
  const trash: { dispose(): void }[] = [];
  const fx = (kind: Parameters<typeof weatherEffect>[1]) => weatherEffect(weather, kind);
  const n = (v: unknown) => v as number;
  const col = (v: unknown) => new THREE.Color(v as string);

  const time = { value: 0 };
  const windNow = { value: new THREE.Vector3() };
  /** How far the wind has carried things, so a gust never makes them jump. */
  const drift = { value: new THREE.Vector3() };
  const top = { value: new THREE.Vector4(0, 0, 0, 0) };
  const topTex: { value: THREE.Texture | null } = { value: null };
  const shared = { uTime: time, uWind: windNow, uDrift: drift, uTop: top, tTop: topTex };

  const add = (geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial, order: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.renderOrder = order;
    group.add(mesh);
    trash.push(geometry, material);
    return mesh;
  };

  const wind = fx('wind');
  const windTo = new THREE.Vector3(...skyDirection(0, n(wind.turn)));

  // ── Sky: sun, moon, stars, clouds and bolts in one pass, only where the sky shows ──
  const paint = fx('sky');
  const sun = fx('sun');
  const moon = fx('moon');
  const stars = fx('stars');
  const clouds = fx('clouds');
  const storm = fx('storm');
  const flash = { value: 0 };
  const bolt = { value: new THREE.Vector3(0, 0, 0) };
  if (paint.on || sun.on || moon.on || stars.on || clouds.on || storm.on) {
    const material = new THREE.ShaderMaterial({
      ...BLEND,
      side: THREE.BackSide,
      uniforms: {
        ...shared,
        uSkyTop: { value: col(paint.top) },
        uSkyLow: { value: col(paint.horizon) },
        uSky: { value: new THREE.Vector2(paint.on ? n(paint.opacity) : 0, n(paint.bands)) },
        uSunDir: { value: new THREE.Vector3(...skyDirection(n(sun.height), n(sun.turn))) },
        uSunCol: { value: col(sun.color) },
        uSun: { value: new THREE.Vector3(sun.on ? 1 : 0, (n(sun.size) * Math.PI) / 360, n(sun.glow)) },
        uMoonDir: { value: new THREE.Vector3(...skyDirection(n(moon.height), n(moon.turn))) },
        uMoonCol: { value: col(moon.color) },
        uMoon: { value: new THREE.Vector4(moon.on ? 1 : 0, (n(moon.size) * Math.PI) / 360, n(moon.glow), n(moon.phase)) },
        uStarCol: { value: col(stars.color) },
        uStars: { value: new THREE.Vector3(stars.on ? n(stars.amount) : 0, n(stars.opacity), n(stars.twinkle)) },
        uCloudCol: { value: col(clouds.color) },
        uCloudShade: { value: col(clouds.shade) },
        uCloud: { value: new THREE.Vector4(clouds.on ? n(clouds.cover) : 0, n(clouds.opacity), n(clouds.size), n(clouds.outline)) },
        uCloudSpeed: { value: n(clouds.speed) },
        uBoltCol: { value: col(storm.color) },
        uFlash: flash,
        uBolt: bolt,
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
          gl_Position.z = gl_Position.w * 0.99999;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform float uTime, uCloudSpeed, uFlash;
        uniform vec3 uDrift, uSunDir, uSunCol, uSun, uMoonDir, uMoonCol, uStarCol, uStars, uCloudCol, uCloudShade, uBoltCol, uBolt;
        uniform vec4 uMoon, uCloud;
        uniform vec3 uSkyTop, uSkyLow;
        uniform vec2 uSky;
        ${NOISE}
        vec4 over( vec4 under, vec3 c, float a ) {
          float o = a + under.a * ( 1.0 - a );
          return vec4( ( c * a + under.rgb * under.a * ( 1.0 - a ) ) / max( o, 0.0001 ), o );
        }
        void main() {
          vec3 d = normalize( vDir );
          float rise = pow( clamp( d.y, 0.0, 1.0 ), 0.6 );
          if ( uSky.y > 0.5 ) rise = floor( rise * uSky.y + 0.5 ) / uSky.y;
          vec4 sky = vec4( mix( uSkyLow, uSkyTop, rise ), uSky.x );
          float up = smoothstep( -0.02, 0.12, d.y );
          if ( uStars.x > 0.0 && d.y > -0.05 ) {
            vec2 g = vec2( atan( d.x, d.z ) * 40.0 * max( 0.15, sqrt( 1.0 - d.y * d.y ) ), asin( d.y ) * 40.0 );
            vec2 id = floor( g );
            float r = hash21( id );
            vec2 at = vec2( hash21( id + 3.7 ), hash21( id + 9.1 ) ) * 0.7 + 0.15;
            float star = step( 1.0 - uStars.x * 0.35, r ) * ( 1.0 - smoothstep( 0.03, 0.11, length( fract( g ) - at ) ) );
            star *= 1.0 - uStars.z * ( 0.5 + 0.5 * sin( uTime * ( 1.0 + r * 4.0 ) + r * 90.0 ) );
            sky = over( sky, uStarCol, star * uStars.y * up );
          }
          if ( uMoon.x > 0.0 ) {
            float a = acos( clamp( dot( d, uMoonDir ), -1.0, 1.0 ) ) / uMoon.y;
            vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.001 ), uMoonDir ) );
            vec3 above = cross( uMoonDir, side );
            vec2 p = vec2( dot( d, side ), dot( d, above ) ) / sin( uMoon.y );
            sky = over( sky, uMoonCol, uMoon.z * 0.35 * exp( -max( 0.0, a - 1.0 ) * 1.1 ) );
            float disc = 1.0 - smoothstep( 0.96, 1.0, a );
            float edge = sqrt( max( 0.0, 1.0 - p.y * p.y ) ) * ( 1.0 - 2.0 * uMoon.w );
            float lit = smoothstep( -0.04, 0.04, p.x - edge );
            float crater = smoothstep( 0.56, 0.6, vnoise( p * 3.1 + 4.0 ) ) * 0.22;
            sky = over( sky, uMoonCol * ( 1.0 - crater ) * mix( 0.1, 1.0, lit ), disc );
          }
          if ( uSun.x > 0.0 ) {
            float a = acos( clamp( dot( d, uSunDir ), -1.0, 1.0 ) ) / uSun.y;
            // Two flat rings, as a comic would draw the glare.
            float rings = 0.28 * ( 1.0 - smoothstep( 1.5, 1.56, a ) ) + 0.16 * ( 1.0 - smoothstep( 2.3, 2.38, a ) );
            sky = over( sky, uSunCol, clamp( uSun.z * ( rings + 0.5 * exp( -max( 0.0, a - 1.0 ) * 0.45 ) ), 0.0, 1.0 ) );
            sky = over( sky, mix( uSunCol, vec3( 1.0 ), 0.55 ) * 1.6, 1.0 - smoothstep( 0.95, 1.0, a ) );
          }
          if ( uCloud.x > 0.0 && d.y > 0.0 ) {
            vec2 p = d.xz / ( d.y + 0.16 ) * 1.5 / uCloud.z - ( uDrift.xz * 0.004 + uTime * 0.006 ) * uCloudSpeed;
            float need = mix( 0.78, 0.22, uCloud.x );
            float f = fbm( p );
            float a = smoothstep( need, need + 0.035, f );
            float thick = step( need + 0.1, fbm( p + vec2( 0.09, 0.14 ) ) );
            float rim = ( 1.0 - smoothstep( need + 0.02, need + 0.05, f ) ) * uCloud.w;
            vec3 c = mix( uCloudCol, uCloudShade, thick ) * ( 1.0 - 0.85 * rim ) + uBoltCol * uFlash * 0.5;
            sky = over( sky, c, a * uCloud.y * smoothstep( 0.02, 0.2, d.y ) );
          }
          if ( uFlash > 0.0 ) {
            sky = over( sky, uBoltCol, min( 0.35, uFlash * 0.22 ) );
            float turn = atan( d.x, d.z ) - uBolt.x;
            turn = atan( sin( turn ), cos( turn ) );
            float zig = ( vnoise( vec2( d.y * 14.0, uBolt.y ) ) - 0.5 ) * 0.22 + ( vnoise( vec2( d.y * 50.0, uBolt.y ) ) - 0.5 ) * 0.05;
            float line = abs( turn - zig );
            float fork = abs( turn + zig * 1.4 - 0.05 + d.y * 0.2 ) + step( 0.32, d.y );
            float core = max( 1.0 - smoothstep( 0.002, 0.006, line ), 1.0 - smoothstep( 0.001, 0.004, fork ) );
            float halo = exp( -min( line, fork ) * 45.0 ) * 0.5;
            float show = step( -0.05, d.y ) * ( 1.0 - smoothstep( 0.5, 0.7, d.y ) ) * min( 1.0, uFlash * 1.6 ) * uBolt.z;
            sky = over( sky, mix( uBoltCol, vec3( 1.0 ), core ) * 1.5, max( core, halo ) * show );
          }
          if ( sky.a < 0.004 ) discard;
          gl_FragColor = sky;${OUTPUT}
        }`,
    });
    add(new THREE.SphereGeometry(1, 48, 24), material, -50);
  }

  // ── Rain and snow ──
  const falling = (o: { count: number; box: number; tall: number; fall: number; color: unknown; opacity: number; size: [number, number]; sway: number; flake: boolean; push: number }) => {
    const material = new THREE.ShaderMaterial({
      ...BLEND,
      side: THREE.DoubleSide,
      defines: o.flake ? { FLAKE: '' } : {},
      uniforms: {
        ...shared,
        uBox: { value: new THREE.Vector3(o.box, o.tall, o.box) },
        uFall: { value: o.fall },
        uPush: { value: o.push },
        uSize: { value: new THREE.Vector2(...o.size) },
        uSway: { value: o.sway },
        uColor: { value: col(o.color) },
        uOpacity: { value: o.opacity },
      },
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        uniform float uTime, uFall, uSway, uPush;
        uniform vec3 uWind, uDrift, uBox;
        uniform vec2 uSize;
        varying vec2 vAt;
        varying float vFade;
        ${GROUND}
        void main() {
          vec3 p = seed.xyz * uBox + uDrift * uPush;
          p.y -= uTime * uFall * ( 0.85 + 0.3 * seed.w );
          p.x += sin( uTime * ( 0.5 + seed.w ) + seed.w * 40.0 ) * uSway;
          p.z += cos( uTime * ( 0.4 + seed.w ) + seed.w * 23.0 ) * uSway;
          // Wrapped around the camera, so any size of map is filled.
          p = mod( p - cameraPosition + uBox * 0.5, uBox ) - uBox * 0.5 + cameraPosition;
          vec3 look = normalize( p - cameraPosition );
          #ifdef FLAKE
            vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
            vec3 along = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
            float grow = 0.5 + seed.w;
          #else
            vec3 along = normalize( uWind * uPush - vec3( 0.0, uFall, 0.0 ) );
            vec3 right = normalize( cross( along, look ) );
            float grow = 1.0;
          #endif
          float dist = distance( p, cameraPosition );
          vFade = smoothstep( 1.5, 5.0, dist ) * ( 1.0 - smoothstep( uBox.x * 0.32, uBox.x * 0.5, dist ) );
          // Under a roof there is none.
          vFade *= step( groundAt( p.xz ), p.y );
          vAt = position.xy;
          vec3 at = p + right * position.x * uSize.x * grow + along * position.y * uSize.y * grow;
          gl_Position = vFade < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( at, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vAt;
        varying float vFade;
        void main() {
          #ifdef FLAKE
            float a = 1.0 - smoothstep( 0.7, 1.0, length( vAt ) );
          #else
            float a = ( 1.0 - abs( vAt.x ) ) * smoothstep( -1.0, 0.6, vAt.y );
          #endif
          gl_FragColor = vec4( uColor, a * vFade * uOpacity );${OUTPUT}
        }`,
    });
    add(quads(Math.round(o.count), 4), material, 40);
  };

  const rain = fx('rain');
  if (rain.on && n(rain.amount) > 0) {
    falling({
      count: 200 + n(rain.amount) * 4800, box: 44, tall: 26, fall: n(rain.speed), color: rain.color, opacity: n(rain.opacity),
      size: [n(rain.width), n(rain.length) / 2], sway: 0, flake: false, push: 1,
    });
    if (n(rain.splash) > 0) {
      const material = new THREE.ShaderMaterial({
        ...BLEND,
        side: THREE.DoubleSide,
        uniforms: { ...shared, uColor: { value: col(rain.color) }, uOpacity: { value: n(rain.opacity) } },
        vertexShader: /* glsl */ `
          attribute vec2 seed;
          uniform float uTime;
          varying vec2 vAt;
          varying float vLife;
          ${NOISE}
          ${GROUND}
          void main() {
            float t = uTime * 2.6 + seed.x * 57.0;
            vLife = fract( t );
            float nth = mod( floor( t ), 997.0 );
            vec2 r = vec2( hash21( seed + nth * 0.137 ), hash21( seed.yx + nth * 0.291 ) );
            vec2 xz = mod( r * 34.0 - cameraPosition.xz + 17.0, 34.0 ) - 17.0 + cameraPosition.xz;
            float y = groundAt( xz );
            vAt = position.xy;
            float size = 0.04 + 0.16 * vLife;
            vec3 at = vec3( xz.x + position.x * size, y + 0.03, xz.y + position.y * size );
            gl_Position = y < -5000.0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( at, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vAt;
          varying float vLife;
          void main() {
            float d = length( vAt );
            float ring = smoothstep( 0.55, 0.8, d ) * ( 1.0 - smoothstep( 0.85, 1.0, d ) );
            gl_FragColor = vec4( uColor, ring * ( 1.0 - vLife ) * uOpacity );${OUTPUT}
          }`,
      });
      add(quads(Math.round(60 + n(rain.splash) * n(rain.amount) * 700), 2), material, 41);
    }
  }

  const snow = fx('snow');
  if (snow.on && n(snow.amount) > 0) {
    falling({
      count: 200 + n(snow.amount) * 4800, box: 40, tall: 22, fall: n(snow.speed), color: snow.color, opacity: n(snow.opacity),
      size: [n(snow.size) / 2, n(snow.size) / 2], sway: n(snow.sway), flake: true, push: 0.7,
    });
  }

  // ── Smoke and mist ──
  const puffs = (o: { count: number; size: number; tall: number; spread: number; speed: number; color: unknown; shade: unknown; opacity: number; spots: ReturnType<typeof smokeSpots>; mist: boolean }) => {
    const geometry = quads(Math.round(o.count), 4);
    if (o.spots.length) {
      const place = new Float32Array(Math.round(o.count) * 4);
      for (let i = 0; i < place.length / 4; i += 1) place.set(o.spots[i % o.spots.length]!, i * 4);
      geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(place, 4));
    }
    const material = new THREE.ShaderMaterial({
      ...BLEND,
      defines: { ...(o.spots.length ? { SPOTS: '' } : {}), ...(o.mist ? { MIST: '' } : {}) },
      uniforms: {
        ...shared,
        uSize: { value: o.size },
        uTall: { value: o.tall },
        uSpread: { value: o.spread },
        uSpeed: { value: o.speed },
        uColor: { value: col(o.color) },
        uShade: { value: col(o.shade) },
        uOpacity: { value: o.opacity },
      },
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        #ifdef SPOTS
        attribute vec4 spot;
        #endif
        uniform float uTime, uSize, uTall, uSpread, uSpeed;
        uniform vec3 uWind, uDrift;
        varying vec2 vAt;
        varying float vFade, vSeed, vAbove;
        ${GROUND}
        void main() {
          vec3 p; float size = uSize * ( 0.7 + 0.6 * seed.w ); vFade = 1.0; float floorY = -10000.0;
          #ifdef SPOTS
            float life = fract( uTime * uSpeed * 0.12 + seed.w * 7.0 + seed.x );
            float turn = seed.y * 6.2832;
            p = spot.xyz + vec3( cos( turn ), 0.0, sin( turn ) ) * seed.z * uSpread * spot.w * ( 0.4 + life );
            p.y += life * uTall * spot.w;
            p += uWind * life * life * 1.2;
            size *= spot.w * ( 0.35 + life );
            vFade = smoothstep( 0.0, 0.12, life ) * ( 1.0 - smoothstep( 0.55, 1.0, life ) );
          #else
            vec3 box = vec3( 80.0, uTall, 80.0 );
            p = seed.xyz * box;
            p.xz += uDrift.xz * 0.25 * uSpeed + vec2( sin( uTime * 0.07 + seed.w * 30.0 ), cos( uTime * 0.06 + seed.w * 50.0 ) ) * 3.0 * uSpeed;
            p.xz = mod( p.xz - cameraPosition.xz + 40.0, 80.0 ) - 40.0 + cameraPosition.xz;
            floorY = groundAt( p.xz );
            p.y = ( floorY < -5000.0 ? 0.0 : floorY ) + seed.y * uTall;
          #endif
          float dist = distance( p, cameraPosition );
          vFade *= smoothstep( size * 0.6, size * 1.6 + 1.0, dist );
          #ifndef SPOTS
            vFade *= 1.0 - smoothstep( 28.0, 40.0, dist );
          #endif
          vAt = position.xy;
          vSeed = seed.w * 37.0;
          vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
          vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
          #ifdef MIST
            up.y *= 0.3; // banks lie flat
          #endif
          vec3 at = p + right * position.x * size + up * position.y * size;
          // Thins out towards the floor instead of being cut off by it.
          vAbove = floorY < -5000.0 ? 1.0 : at.y - floorY;
          gl_Position = vFade < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( at, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uShade;
        uniform float uOpacity, uTime;
        varying vec2 vAt;
        varying float vFade, vSeed, vAbove;
        ${NOISE}
        void main() {
          float lump = fbm( vAt * 1.7 + vSeed + uTime * 0.05 );
          float d = length( vAt ) + ( lump - 0.5 ) * 0.75;
          #ifdef MIST
            float a = 1.0 - smoothstep( 0.1, 0.95, d );
            vec3 c = uColor;
          #else
            float a = 1.0 - smoothstep( 0.62, 0.85, d );
            vec3 c = mix( uShade, uColor, smoothstep( 0.0, 0.08, vAt.y * 0.6 + vAt.x * 0.25 + lump - 0.45 ) );
          #endif
          a *= smoothstep( 0.0, 0.7, vAbove ) * vFade * uOpacity;
          if ( a < 0.004 ) discard;
          gl_FragColor = vec4( c, a );${OUTPUT}
        }`,
    });
    add(geometry, material, 30);
  };

  const mist = fx('mist');
  if (mist.on && n(mist.amount) > 0) {
    puffs({ count: 12 + n(mist.amount) * 90, size: n(mist.size), tall: n(mist.height), spread: 0, speed: n(mist.speed), color: mist.color, shade: mist.color, opacity: n(mist.opacity), spots: [], mist: true });
  }
  const smoke = fx('smoke');
  if (smoke.on && n(smoke.amount) > 0) {
    const spots = smokeSpots(weather);
    puffs({
      count: spots.length ? spots.length * (8 + n(smoke.amount) * 32) : 10 + n(smoke.amount) * 70, size: n(smoke.size), tall: n(smoke.height),
      spread: n(smoke.spread), speed: n(smoke.speed), color: smoke.color, shade: smoke.shade, opacity: n(smoke.opacity), spots, mist: false,
    });
  }

  // ── The picture from above ──
  const wantsTop = rain.on || snow.on || mist.on || (smoke.on && !smokeSpots(weather).length);
  let topTarget: THREE.WebGLRenderTarget | null = null;
  const topCam = new THREE.OrthographicCamera(-TOP_HALF, TOP_HALF, TOP_HALF, -TOP_HALF, 0, TOP_DEPTH);
  topCam.up.set(0, 0, -1);
  const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  trash.push(plain);
  /** Seconds after the start at which to look again: models arrive one by one. */
  const looks = [0.3, 2, 6, 15];
  const seenFrom = new THREE.Vector2();
  const eye = new THREE.Vector3();

  const lookFromAbove = (renderer: THREE.WebGLRenderer, scene: THREE.Scene) => {
    if (!topTarget) {
      topTarget = new THREE.WebGLRenderTarget(TOP_SIZE, TOP_SIZE, { depthTexture: new THREE.DepthTexture(TOP_SIZE, TOP_SIZE, THREE.UnsignedIntType) });
      topTex.value = topTarget.depthTexture;
    }
    const height = eye.y + TOP_DEPTH / 2;
    topCam.position.set(eye.x, height, eye.z);
    topCam.lookAt(eye.x, height - 1, eye.z);
    topCam.updateMatrixWorld();
    const was = { target: renderer.getRenderTarget(), override: scene.overrideMaterial, background: scene.background, shadows: renderer.shadowMap.autoUpdate };
    group.visible = false;
    scene.overrideMaterial = plain;
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(topTarget);
    renderer.clear();
    renderer.render(scene, topCam);
    renderer.setRenderTarget(was.target);
    renderer.shadowMap.autoUpdate = was.shadows;
    scene.background = was.background;
    scene.overrideMaterial = was.override;
    group.visible = true;
    top.value.set(eye.x, eye.z, TOP_HALF, height);
    seenFrom.set(eye.x, eye.z);
  };

  // ── Sound and lightning ──
  const loops: string[] = [];
  if (opts.sound) {
    const loop = (key: string, volume: number) => {
      if (volume <= 0) return;
      playLoopedSound(key, { volume });
      loops.push(key);
    };
    if (rain.on && n(rain.amount) > 0) loop('weather_rain', n(rain.volume) * (0.4 + 0.6 * n(rain.amount)));
    if (wind.on && n(wind.strength) > 0) loop('weather_wind', n(wind.volume) * (0.4 + (0.6 * n(wind.strength)) / 25));
  }
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sinceStrike = 10;
  let nextStrike = 2 + Math.random() * 4;
  let thunderIn = -1;
  let thunderFar = 0;
  let added = 0;

  return {
    group,
    tick(renderer, scene, camera, dt) {
      const step = Math.min(0.1, Math.max(0, dt));
      time.value = (time.value + step) % 3600;
      const gust = 1 + n(wind.gusts) * (Math.sin(time.value * 0.7) * 0.6 + Math.sin(time.value * 1.9 + 1) * 0.4);
      windNow.value.copy(windTo).multiplyScalar(wind.on ? n(wind.strength) * gust : 0);
      drift.value.addScaledVector(windNow.value, step);

      if (wantsTop) {
        camera.getWorldPosition(eye);
        const due = looks.length > 0 && time.value > looks[0]!;
        if (due) looks.shift();
        if (due || (topTarget && Math.hypot(eye.x - seenFrom.x, eye.z - seenFrom.y) > TOP_HALF * 0.45)) lookFromAbove(renderer, scene);
      }

      if (storm.on && n(storm.rate) > 0) {
        sinceStrike += step;
        nextStrike -= step;
        if (nextStrike <= 0) {
          const gap = 60 / n(storm.rate);
          nextStrike = Math.max(1.5, gap * (0.4 + Math.random() * 1.2));
          sinceStrike = 0;
          thunderFar = Math.random();
          thunderIn = 0.15 + thunderFar * 2.5;
          bolt.value.set(Math.random() * Math.PI * 2, Math.random() * 100, 1);
        }
        flash.value = flashAt(sinceStrike) * n(storm.flash) * (calm ? 0.25 : 1);
        if (thunderIn >= 0 && (thunderIn -= step) < 0 && opts.sound && n(storm.volume) > 0) {
          playSound('weather_thunder', { volume: n(storm.volume) * (1 - thunderFar * 0.6), pitch: 1.05 - thunderFar * 0.25 });
        }
        if (opts.hemi) {
          const extra = flash.value * 1.6;
          opts.hemi.intensity += extra - added;
          added = extra;
        }
      }
    },
    dispose() {
      for (const key of loops) stopLoopedSound(key);
      if (opts.hemi) opts.hemi.intensity -= added;
      group.removeFromParent();
      for (const t of trash) t.dispose();
      topTarget?.depthTexture?.dispose();
      topTarget?.dispose();
    },
  };
}
