/**
 * Comic-book look: bold ink outlines, banded cartoon light and a few pen ticks in the darkest shade.
 *
 * Light and hatching are patched into three's own lighting code, so every model, skin
 * and map piece gets them without touching its material. Install before anything is drawn.
 * The outlines are drawn over the finished picture from its depth.
 */
import * as THREE from 'three';

const BANDS = /* glsl */ `
float celBand( const in float nl ) {
  return ( smoothstep( 0.02, 0.07, nl ) * 0.68 + smoothstep( 0.5, 0.55, nl ) * 0.32 ) * 1.18;
}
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
  vec3 celN = abs( normalize( cross( dFdx( vCelPos ), dFdy( vCelPos ) ) ) );
  vec2 celUv = celN.y > 0.6 ? vCelPos.xz : ( celN.x > celN.z ? vCelPos.zy : vCelPos.xy );
  float ink = celStrokes( celUv, celShade );
  float grey = dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) );
  outgoingLight = max( vec3( 0.0 ), mix( vec3( grey ), outgoingLight, 1.22 ) );
  // Warm in the light, cool in the shade.
  outgoingLight *= mix( vec3( 1.1, 1.1, 1.16 ), vec3( 1.12, 1.03, 0.86 ), smoothstep( 0.1, 0.7, celLit ) );
  // Glass keeps its colour but takes no pen strokes.
  outgoingLight *= 1.0 - 0.6 * ink * step( 0.98, diffuseColor.a );
}
#endif
`;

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
    chunk[name] = BANDS + chunk[name];
  }
  // One crisp highlight in place of a soft gradient.
  patch(
    'lights_physical_pars_fragment',
    'reflectedLight.directSpecular += irradiance * BRDF_GGX_Multiscatter( directLight.direction, geometryViewDir, geometryNormal, material );',
    `vec3 celSpec = BRDF_GGX_Multiscatter( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directSpecular += irradiance * min( celSpec, vec3( 0.9 ) ) * smoothstep( 0.1, 0.16, max3( celSpec ) );`
  );
  patch(
    'lights_phong_pars_fragment',
    'reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;',
    `vec3 celSpec = BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
	reflectedLight.directSpecular += irradiance * 0.22 * smoothstep( 0.16, 0.2, max( celSpec.r, max( celSpec.g, celSpec.b ) ) );`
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
  chunk.opaque_fragment = INK + chunk.opaque_fragment;
  chunk.lights_pars_begin = HATCH + chunk.lights_pars_begin;
}

installCelShading();

export type InkRenderer = {
  /** `glow` is added on top before the ink is drawn. */
  render: (scene: THREE.Scene, camera: THREE.Camera, glow?: THREE.Texture | null) => void;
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
      texel: { value: new THREE.Vector2() },
      line: { value: 1 },
      nearFar: { value: new THREE.Vector2() },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tColor;
      uniform highp sampler2D tDepth;
      uniform sampler2D tGlow;
      uniform float glow;
      uniform vec2 texel;
      uniform float line;
      uniform vec2 nearFar;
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
      void main() {
        vec4 color = texture2D( tColor, vUv );
        float c = inv( vec2( 0.0 ) );
        float dist = 1.0 / c;
        float outline = smoothstep( 0.05, 0.12, bend( line * 1.5, c ) );
        // Folds: thinner, and only near enough to read.
        float fold = smoothstep( 0.0022, 0.0042, bend( line * 0.8, c ) ) * ( 1.0 - smoothstep( 14.0, 34.0, dist ) );
        float ink = max( outline * ( 1.0 - smoothstep( 60.0, 130.0, dist ) * 0.7 ), fold * 0.8 );
        gl_FragColor = vec4( mix( color.rgb, vec3( 0.004, 0.004, 0.008 ), ink ), max( color.a, ink ) );
        if ( glow > 0.0 ) gl_FragColor.rgb += texture2D( tGlow, vUv ).rgb * glow;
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
  const drawn = new THREE.Vector2();
  return {
    render(scene, camera, glow = null) {
      // Flat (plan) cameras store depth differently; they are for measuring, not for looks.
      if (!(camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        renderer.render(scene, camera);
        return;
      }
      renderer.getDrawingBufferSize(drawn);
      const width = Math.max(1, drawn.x);
      const height = Math.max(1, drawn.y);
      if (target.width !== width || target.height !== height) target.setSize(width, height);
      const u = material.uniforms;
      u.texel!.value.set(1 / width, 1 / height);
      u.line!.value = Math.max(1.4, height / 620);
      const lens = camera as THREE.PerspectiveCamera;
      u.nearFar!.value.set(lens.near, lens.far);
      u.tGlow!.value = glow;
      u.glow!.value = glow ? 0.5 : 0;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(page, flat);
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

/** Drop-in for `renderer.render` in the studios and previews. */
export function renderInked(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  let ink = inkOf.get(renderer);
  if (!ink) inkOf.set(renderer, (ink = createInkRenderer(renderer)));
  ink.render(scene, camera);
}

/** Free the outline buffers; call before disposing the renderer. */
export function disposeInk(renderer: THREE.WebGLRenderer): void {
  inkOf.get(renderer)?.dispose();
  inkOf.delete(renderer);
}
