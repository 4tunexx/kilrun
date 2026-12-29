/**
 * Comic-book look: bold ink outlines, banded cartoon light and a few pen ticks in the darkest shade.
 *
 * Light and hatching are patched into three's own lighting code, so every model, skin
 * and map piece gets them without touching its material. Install before anything is drawn.
 * The outlines are drawn over the finished picture from its depth.
 */
import * as THREE from 'three';
import { keepPrograms } from './keep-programs';
import { FINISH_LIGHT, FINISH_SURFACE } from './skin-finish';

const BANDS = /* glsl */ `
// x: shine, y: pen ticks. Shared by every material, see setCelLook.
uniform vec4 celLook;
#ifdef CEL_OBJECT
// One object's own: x: shine, y: outline code.
uniform vec2 celObject;
#endif
float celShine() {
  float shine = celLook.x;
#ifdef CEL_OBJECT
  shine *= celObject.x;
#endif
#ifdef CEL_SKIN
  shine *= celSkinLight.x;
#endif
  return shine;
}
float celBand( const in float nl ) {
  return ( smoothstep( 0.02, 0.07, nl ) * 0.68 + smoothstep( 0.5, 0.55, nl ) * 0.32 ) * 1.18;
}
`;

// Player skins: the finish an admin set for all of them, see skin-finish.ts.
const SKIN = /* glsl */ `
#ifdef CEL_SKIN
uniform vec4 celSkin; // roughness, metalness, strength, keep metal
uniform vec4 celSkinLight; // shine, silk, pearl, edge light
#endif
`;

const HATCH = /* glsl */ `
float celNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  vec4 h = fract( sin( vec4( dot( i, vec2( 127.1, 311.7 ) ), dot( i + vec2( 1.0, 0.0 ), vec2( 127.1, 311.7 ) ),
    dot( i + vec2( 0.0, 1.0 ), vec2( 127.1, 311.7 ) ), dot( i + 1.0, vec2( 127.1, 311.7 ) ) ) ) * 43758.5453 );
  return mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y );
}
// A few pen ticks, in small clusters with bare paint between them. Never whole striped surfaces.
float celStrokes( vec2 p, float dark ) {
  float along = p.x * 0.8 + p.y;
  float across = ( p.x - p.y * 0.8 ) * 3.6 + celNoise( p * 1.3 ) * 1.2;
  float line = abs( fract( across ) - 0.5 ) * 2.0;
  float lift = celNoise( vec2( floor( across ) * 7.3, along * 1.7 ) );
  float cluster = smoothstep( 0.66, 0.82, celNoise( p * 0.7 + 17.0 ) );
  float width = dark * cluster * smoothstep( 0.35, 0.65, lift ) * 0.3;
  float aa = clamp( fwidth( across ) * 2.0, 0.02, 1.0 );
  float ink = 1.0 - smoothstep( width - aa * 0.5, width + aa * 0.5, line );
  // Too far away to draw separate strokes: leave them out instead of shimmering.
  return ink * step( 0.01, width ) * ( 1.0 - smoothstep( 0.35, 0.9, fwidth( across ) ) );
}
`;

const INK = /* glsl */ `
#if ( defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) ) && ! defined( CEL_OFF )
{
  float celLit = dot( reflectedLight.directDiffuse, vec3( 0.3, 0.6, 0.1 ) )
    / max( 0.02, dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) );
  float celShade = 1.0 - smoothstep( 0.0, 0.08, celLit );
  // Things that glow are not in the shade.
  celShade *= 1.0 - smoothstep( 0.05, 0.4, dot( totalEmissiveRadiance, vec3( 0.34 ) ) );
#ifdef CEL_SKIN
  float celRim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
  // Silk: a wide soft light that grows towards the edges, stronger where light falls.
  float celSilk = celRim * celRim * celSkinLight.y * ( 0.35 + 0.65 * smoothstep( 0.0, 0.5, celLit ) );
  vec3 celSheen = mix( mix( diffuseColor.rgb, vec3( 1.0 ), 0.45 ), 0.6 + 0.4 * cos( 6.2832 * ( celRim * 1.3 + vec3( 0.0, 0.33, 0.67 ) ) ), celSkinLight.z );
  outgoingLight += celSheen * celSilk * 0.55;
  outgoingLight += mix( diffuseColor.rgb, vec3( 1.0 ), 0.6 ) * smoothstep( 0.62, 0.7, celRim ) * celSkinLight.w * 0.6;
#endif
  vec3 celN = abs( normalize( cross( dFdx( vCelPos ), dFdy( vCelPos ) ) ) );
  vec2 celUv = celN.y > 0.6 ? vCelPos.xz : ( celN.x > celN.z ? vCelPos.zy : vCelPos.xy );
  float ink = celStrokes( celUv, celShade );
  float grey = dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) );
  outgoingLight = max( vec3( 0.0 ), mix( vec3( grey ), outgoingLight, 1.22 ) );
  // Warm in the light, cool in the shade.
  outgoingLight *= mix( vec3( 1.1, 1.1, 1.16 ), vec3( 1.12, 1.03, 0.86 ), smoothstep( 0.1, 0.7, celLit ) );
  // Glass keeps its colour but takes no pen strokes.
  outgoingLight *= 1.0 - 0.6 * celLook.y * ink * step( 0.98, diffuseColor.a );
}
#endif
`;

/** The cartoon look of a whole map, or of one object on top of it. 1 is the house style. */
export interface CelLook {
  /** Outline thickness, 0–3. */
  outline: number;
  /** How dark the outline is, 0–1. */
  outlineOpacity: number;
  /** Thin lines along hard folds, 0–2. */
  folds: number;
  /** Pen ticks in the shade, 0–2. */
  ticks: number;
  /** Bright highlights, 0–3. */
  shine: number;
}

export const DEFAULT_CEL_LOOK: CelLook = { outline: 1, outlineOpacity: 1, folds: 1, ticks: 1, shine: 1 };

export type ObjectInk = Pick<CelLook, 'outline' | 'outlineOpacity' | 'shine'>;

const within = (v: unknown, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : fallback;

export function cleanCelLook(raw?: Partial<CelLook> | null): CelLook {
  return {
    outline: within(raw?.outline, 3, 1),
    outlineOpacity: within(raw?.outlineOpacity, 1, 1),
    folds: within(raw?.folds, 2, 1),
    ticks: within(raw?.ticks, 2, 1),
    shine: within(raw?.shine, 3, 1),
  };
}

const GLOBAL_LOOK = new Float32Array([1, 1, 0, 0]);
let look = DEFAULT_CEL_LOOK;

/** The look of everything drawn from now on; nothing for the house style. */
export function setCelLook(next?: Partial<CelLook> | null): void {
  look = cleanCelLook(next);
  GLOBAL_LOOK[0] = look.shine;
  GLOBAL_LOOK[1] = look.ticks;
}

export const getCelLook = (): CelLook => look;

/**
 * One object's outline as a single number, above 1 so ordinary surfaces (alpha 1) stand apart:
 * 2 + quarter steps of thickness + opacity in the fraction. Small enough for a half float.
 */
export function encodeInk(outline: number, opacity: number): number {
  return 2 + Math.round(within(outline, 3, 1) * 4) + within(opacity, 1, 1) * 0.75;
}

const objectUniforms = new WeakMap<THREE.Material, { value: THREE.Vector2 }>();
/** Set once any object on screen has its own outline; until then the ink pass skips looking for them. */
let anyObjectInk = false;

/** Give one object's materials (which it must not share) their own outline and shine, or take them away again. */
export function setObjectInk(root: THREE.Object3D, ink?: Partial<ObjectInk> | null): void {
  const own = cleanCelLook(ink);
  const plain = own.outline === 1 && own.outlineOpacity === 1 && own.shine === 1;
  if (!plain) anyObjectInk = true;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial || m instanceof THREE.MeshLambertMaterial)) continue;
      let u = objectUniforms.get(m);
      if (!u) {
        if (plain) continue;
        objectUniforms.set(m, (u = { value: new THREE.Vector2(1, 2) }));
        const uniform = u;
        const before = m.onBeforeCompile;
        const key = m.customProgramCacheKey;
        const ownKey = key === THREE.Material.prototype.customProgramCacheKey ? before.toString() : null;
        m.onBeforeCompile = (shader, renderer) => {
          before.call(m, shader, renderer);
          shader.uniforms.celObject = uniform;
        };
        m.customProgramCacheKey = () => `cel|${ownKey ?? key.call(m)}`;
        m.defines = { ...m.defines, CEL_OBJECT: '' };
        m.needsUpdate = true;
      }
      u.value.set(own.shine, encodeInk(own.outline, own.outlineOpacity));
    }
  });
}

let installed = false;

/** Swap three's smooth light for banded light and pen strokes. Affects every shader compiled afterwards. */
export function installCelShading(): void {
  if (installed) return;
  installed = true;
  const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
  const patch = (name: string, from: string, to: string) => {
    if (!chunk[name]?.includes(from)) throw new Error(`cel shading: ${name} changed in this version of three`);
    chunk[name] = chunk[name].replace(from, to);
  };
  const smoothLight = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
  for (const name of ['lights_physical_pars_fragment', 'lights_phong_pars_fragment', 'lights_lambert_pars_fragment']) {
    patch(name, smoothLight, 'float dotNL = celBand( dot( geometryNormal, directLight.direction ) );');
    chunk[name] = SKIN + BANDS + chunk[name];
  }
  chunk.metalnessmap_fragment += /* glsl */ `
#ifdef CEL_SKIN
{
  float celMix = celSkin.z * ( 1.0 - celSkin.w * step( 0.45, metalnessFactor ) );
  roughnessFactor = mix( roughnessFactor, celSkin.x, celMix );
  metalnessFactor = mix( metalnessFactor, celSkin.y, celMix );
}
#endif
`;
  chunk.lights_phong_fragment += /* glsl */ `
#ifdef CEL_SKIN
  material.specularShininess = mix( material.specularShininess, mix( 120.0, 6.0, celSkin.x ), celSkin.z );
#endif
`;
  // One crisp highlight in place of a soft gradient.
  patch(
    'lights_physical_pars_fragment',
    'reflectedLight.directSpecular += irradiance * BRDF_GGX_Multiscatter( directLight.direction, geometryViewDir, geometryNormal, material );',
    `vec3 celSpec = BRDF_GGX_Multiscatter( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directSpecular += irradiance * min( celSpec, vec3( 0.9 ) ) * smoothstep( 0.1, 0.16, max3( celSpec ) ) * celShine();`
  );
  patch(
    'lights_phong_pars_fragment',
    'reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;',
    `vec3 celSpec = BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
	reflectedLight.directSpecular += irradiance * 0.22 * celShine() * smoothstep( 0.16, 0.2, max( celSpec.r, max( celSpec.g, celSpec.b ) ) );`
  );
  chunk.common += '\n#define CEL_POS\nvarying vec3 vCelPos;\n';
  // Strokes stick to the surface: map pieces by place in the world, bodies by place on the body.
  chunk.begin_vertex += /* glsl */ `
#if ! defined( CEL_POS )
  // One of three's own shaders (the sky) that never draws a surface.
#elif defined( USE_SKINNING )
  vCelPos = position * length( modelMatrix[ 0 ].xyz ) * 6.0;
#else
  vCelPos = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
#endif
`;
  // A solid surface has no use for its alpha: it carries that object's outline to the ink pass.
  chunk.opaque_fragment = INK + chunk.opaque_fragment + '\n#if defined( CEL_OBJECT ) && defined( OPAQUE )\n\tgl_FragColor.a = celObject.y;\n#endif\n';
  chunk.lights_pars_begin = HATCH + chunk.lights_pars_begin;
  for (const lib of ['physical', 'standard', 'phong', 'lambert', 'toon']) {
    // A plain array is handed to every material as is, so one change reaches them all without a recompile.
    const uniforms = THREE.ShaderLib[lib as 'physical']?.uniforms;
    if (uniforms) Object.assign(uniforms, { celLook: { value: GLOBAL_LOOK }, celSkin: { value: FINISH_SURFACE }, celSkinLight: { value: FINISH_LIGHT } });
  }
}

installCelShading();

export type InkRenderer = {
  /** `glow` runs once the scene is drawn; its picture is added on top before the ink. */
  render: (scene: THREE.Scene, camera: THREE.Camera, glow?: (() => THREE.Texture) | null) => void;
  /** What the scene is drawn into before the ink. */
  target: THREE.WebGLRenderTarget;
  dispose: () => void;
};

/** Draws the scene, then ink around every silhouette and along every hard fold. */
export function createInkRenderer(renderer: THREE.WebGLRenderer): InkRenderer {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: renderer.getPixelRatio() >= 2 ? 2 : 4,
  });
  target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tColor: { value: target.texture },
      tDepth: { value: target.depthTexture },
      tGlow: { value: null as THREE.Texture | null },
      glow: { value: 0 },
      haze: { value: new THREE.Vector3() },
      hazeColor: { value: new THREE.Color() },
      texel: { value: new THREE.Vector2() },
      line: { value: 1 },
      nearFar: { value: new THREE.Vector2() },
      look: { value: new THREE.Vector3(1, 1, 1) },
      perObject: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tColor;
      uniform highp sampler2D tDepth;
      uniform sampler2D tGlow;
      uniform float glow;
      uniform vec3 haze; // density, near, far
      uniform vec3 hazeColor;
      uniform vec2 texel;
      uniform float line;
      uniform vec2 nearFar;
      uniform vec3 look; // thickness, opacity, folds
      uniform float perObject;
      // One over distance. It changes evenly across any flat surface, so a flat wall never gets a line.
      float inv( vec2 o ) {
        float d = texture2D( tDepth, vUv + o * texel ).x;
        return mix( 1.0 / nearFar.x, 1.0 / nearFar.y, d );
      }
      float bend( float r, float c ) {
        float h = abs( inv( vec2( r, 0.0 ) ) + inv( vec2( -r, 0.0 ) ) - 2.0 * c );
        float v = abs( inv( vec2( 0.0, r ) ) + inv( vec2( 0.0, -r ) ) - 2.0 * c );
        return max( h, v ) / c;
      }
      // The nearest thing around this pixel decides how its edge is drawn: thickness and opacity.
      vec2 ownInk( float c ) {
        float r = line * 1.5 * max( 1.0, look.x );
        vec2 at[ 4 ]; at[ 0 ] = vec2( r, 0.0 ); at[ 1 ] = vec2( -r, 0.0 ); at[ 2 ] = vec2( 0.0, r ); at[ 3 ] = vec2( 0.0, -r );
        float near = c; float code = texture2D( tColor, vUv ).a;
        // Three rings: pixels right on an edge blend two numbers, so look past it as well.
        for ( int ring = 1; ring < 4; ring ++ ) for ( int i = 0; i < 4; i ++ ) {
          vec2 o = at[ i ] * float( ring ) * 1.4;
          float d = inv( o );
          float a = texture2D( tColor, vUv + o * texel ).a;
          if ( d > near * 1.05 ) { near = d; code = a; }
          else if ( d > near * 0.95 ) code = max( code, a );
        }
        if ( code < 1.99 ) return vec2( 1.0 );
        float x = code - 2.0;
        float steps = floor( x + 0.1 );
        return vec2( steps * 0.25, clamp( ( x - steps ) / 0.75, 0.0, 1.0 ) );
      }
      void main() {
        vec4 color = texture2D( tColor, vUv );
        float c = inv( vec2( 0.0 ) );
        vec2 own = perObject > 0.5 ? ownInk( c ) : vec2( 1.0 );
        float thick = look.x * own.x;
        float dark = look.y * own.y * step( 0.01, thick );
        float dist = 1.0 / c;
        float reach = line * 1.5 * max( 0.3, thick );
        float jump = bend( reach, c );
        // A thick line needs a look closer in too, or it splits into two.
        if ( thick > 1.3 ) jump = max( jump, max( bend( reach * 0.66, c ), bend( reach * 0.33, c ) ) );
        float outline = smoothstep( 0.05, 0.12, jump );
        // Folds: thinner, and only near enough to read.
        float fold = smoothstep( 0.0022, 0.0042, bend( line * 0.8, c ) ) * ( 1.0 - smoothstep( 14.0, 34.0, dist ) );
        float ink = dark * max( outline * ( 1.0 - smoothstep( 60.0, 130.0, dist ) * 0.7 ), min( 1.0, fold * 0.8 * look.z ) );
        gl_FragColor = vec4( mix( color.rgb, vec3( 0.004, 0.004, 0.008 ), ink ), max( min( color.a, 1.0 ), ink ) );
        if ( glow > 0.0 ) {
          float far = haze.x > 0.0 ? 1.0 - exp( - haze.x * haze.x * dist * dist ) : ( haze.z > 0.0 ? smoothstep( haze.y, haze.z, dist ) : 0.0 );
          bool sky = texture2D( tDepth, vUv ).x >= 0.999999;
          gl_FragColor.rgb += ( texture2D( tGlow, vUv ).rgb + ( sky ? color.rgb : hazeColor * far ) ) * glow;
        }
        // The sky was painted in its final colours already.
        if ( texture2D( tDepth, vUv ).x < 0.999999 ) {
          #include <tonemapping_fragment>
        }
        #include <colorspace_fragment>
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const page = new THREE.Scene().add(quad);
  const flat = new THREE.OrthographicCamera();
  const part = new THREE.Vector4();
  return {
    target,
    render(scene, camera, glow = null) {
      // Only as big as the part of the canvas it goes to: the editor can show several views at once.
      renderer.getViewport(part).multiplyScalar(renderer.getPixelRatio());
      const width = Math.max(1, Math.floor(part.z));
      const height = Math.max(1, Math.floor(part.w));
      if (target.width !== width || target.height !== height) target.setSize(width, height);
      const u = material.uniforms;
      u.texel!.value.set(1 / width, 1 / height);
      u.line!.value = Math.max(1.4, height / 620);
      const lens = camera as THREE.PerspectiveCamera;
      u.nearFar!.value.set(lens.near, lens.far);
      // Flat (plan) cameras store depth differently; they are for measuring, not for looks.
      const deep = lens.isPerspectiveCamera;
      u.look!.value.set(look.outline, deep ? look.outlineOpacity : 0, look.folds);
      u.perObject!.value = anyObjectInk ? 1 : 0;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      u.tGlow!.value = glow ? glow() : null;
      u.glow!.value = glow ? 0.5 : 0;
      // Maps with something glowing on them have always had a brighter sky and haze; keep that.
      const fog = glow && deep ? (scene.fog as (THREE.FogExp2 & THREE.Fog) | null) : null;
      u.haze!.value.set(fog?.isFogExp2 ? fog.density : 0, fog?.isFog ? fog.near : 0, fog?.isFog ? fog.far : 0);
      if (fog) u.hazeColor!.value.copy(fog.color);
      renderer.setRenderTarget(null);
      renderer.render(page, flat);
      keepPrograms(renderer);
    },
    dispose() {
      target.depthTexture?.dispose();
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}

const inkOf = new WeakMap<THREE.WebGLRenderer, InkRenderer>();

/** The one set of outline buffers that belongs to a renderer. */
export function inkFor(renderer: THREE.WebGLRenderer): InkRenderer {
  let ink = inkOf.get(renderer);
  if (!ink) inkOf.set(renderer, (ink = createInkRenderer(renderer)));
  return ink;
}

/** Drop-in for `renderer.render` for a single picture. Views that keep drawing use `renderLive`. */
export function renderInked(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  inkFor(renderer).render(scene, camera);
}

/** Free the outline buffers; call before disposing the renderer. */
export function disposeInk(renderer: THREE.WebGLRenderer): void {
  inkOf.get(renderer)?.dispose();
  inkOf.delete(renderer);
}
