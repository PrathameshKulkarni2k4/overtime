/**
 * Parallax occlusion mapping (M6): fake depth on the flat wall, floor and dado.
 *
 * The three layers a real game uses on a flat surface are a colour map, a
 * normal map and a height map. The first two are already in ./textures.js; this
 * file adds the third one's job — the fragment shader walks the view ray
 * through the height map and shifts the texture lookups along the way, so a
 * brick's mortar looks sunk into the wall instead of painted on it.
 *
 * It is a shader patch on the existing THREE.MeshStandardMaterial, through
 * onBeforeCompile:
 *
 *   - no extra geometry, no extra draw call, no second material;
 *   - the step count is 4..16 (12 by default), so the cost is bounded;
 *   - the march stops as soon as the ray is under the surface, and the loop
 *     runs at most PARALLAX_MAX_STEPS times;
 *   - the height map is sampled at 512 px, the same map the normal map comes
 *     from, so nothing new is generated for it.
 *
 * The three lookups the material already makes — colour, roughness and normal
 * — are re-pointed at the offset UV; everything else in three's shader is left
 * exactly as it was.
 *
 * Turning it off is one flag: `{ enabled: false }`, which drops the patch and
 * gives back the plain standard material (see setParallax() in ./materials.js).
 */

import { ShaderChunk } from 'three';

/** The materials that get parallax: the wall, the floor and the dado. */
export const PARALLAX_MATERIALS = Object.freeze(['plaster', 'carpet', 'dado']);

/** The default switch. `strength` is a multiplier on the material's own depth. */
export const PARALLAX_DEFAULTS = Object.freeze({ enabled: true, strength: 1, steps: 12 });

/** The cheapest march worth running, and the dearest the frame budget allows. */
export const PARALLAX_MIN_STEPS = 4;
export const PARALLAX_MAX_STEPS = 16;
export const PARALLAX_MAX_STRENGTH = 2;

/** The loop's own ceiling, as a compile-time constant so the shader is valid
 *  GLSL on both WebGL2 and a WebGL1 fallback. */
export const PARALLAX_LOOP_BOUND = PARALLAX_MAX_STEPS;

/** The uniform names the patch adds to a material. */
export const PARALLAX_UNIFORMS = Object.freeze({
  height: 'heightMap',
  strength: 'parallaxStrength',
  steps: 'parallaxSteps',
});

/**
 * Read a parallax config into the numbers the shader takes, clamping anything
 * silly so a bad config cannot cost frames or break the march.
 *
 * @param {{enabled?:boolean, strength?:number, steps?:number}} [options]
 * @returns {{enabled:boolean, strength:number, steps:number}}
 */
export function normalizeParallax(options = {}) {
  const source = options && typeof options === 'object' ? options : {};
  const strength = Number.isFinite(source.strength) ? source.strength : PARALLAX_DEFAULTS.strength;
  const steps = Number.isFinite(source.steps) ? source.steps : PARALLAX_DEFAULTS.steps;
  return {
    enabled: source.enabled === undefined ? PARALLAX_DEFAULTS.enabled : Boolean(source.enabled),
    strength: Math.min(PARALLAX_MAX_STRENGTH, Math.max(0, strength)),
    steps: Math.min(PARALLAX_MAX_STEPS, Math.max(PARALLAX_MIN_STEPS, Math.round(steps))),
  };
}

/** True when a material name takes the patch. */
export function hasParallax(name) {
  return PARALLAX_MATERIALS.includes(name);
}

/**
 * The GLSL the patch adds to the top of the fragment shader: the three
 * uniforms and the loop's bound.
 */
export const PARALLAX_PARS = /* glsl */ `
#define PARALLAX_ENABLED
#define PARALLAX_MAX_STEPS ${PARALLAX_LOOP_BOUND}

uniform sampler2D heightMap;
uniform float parallaxStrength;
uniform int parallaxSteps;
`;

/**
 * The GLSL that runs before the colour lookup: build the tangent frame the
 * normal map already uses (from screen-space derivatives, so no vertex data is
 * needed), take the view direction into it, and march.
 *
 * The march is the standard one: step down through the height field in
 * fixed layers, moving the UV along the view ray's projection, and stop when
 * the ray passes under the surface. The depth is `parallaxStrength` in tile
 * units, so it is independent of the texture's repeat.
 *
 * `parallaxUv` is what the three lookups below use in place of the mesh's own
 * UV.
 */
export const PARALLAX_BODY = /* glsl */ `
vec2 parallaxUv = vec2( 0.0 );
#ifdef USE_MAP
	parallaxUv = vMapUv;
	#ifdef PARALLAX_ENABLED
	{
		// The tangent frame, exactly as three's getTangentFrame() builds it.
		vec3 pomN = normalize( vNormal );
		vec3 pomDx = dFdx( - vViewPosition );
		vec3 pomDy = dFdy( - vViewPosition );
		vec2 pomSx = dFdx( vMapUv );
		vec2 pomSy = dFdy( vMapUv );
		vec3 pomCrossY = cross( pomDy, pomN );
		vec3 pomCrossX = cross( pomN, pomDx );
		vec3 pomT = pomCrossY * pomSx.x + pomCrossX * pomSy.x;
		vec3 pomB = pomCrossY * pomSx.y + pomCrossX * pomSy.y;
		float pomDet = max( dot( pomT, pomT ), dot( pomB, pomB ) );
		float pomScale = pomDet > 1e-12 ? inversesqrt( pomDet ) : 0.0;
		pomT *= pomScale;
		pomB *= pomScale;

		// The eye, in tangent space. vViewPosition points at the camera.
		vec3 pomView = normalize( vViewPosition );
		vec3 pomDir = vec3( dot( pomView, pomT ), dot( pomView, pomB ), dot( pomView, pomN ) );

		int pomSteps = clamp( parallaxSteps, 1, PARALLAX_MAX_STEPS );
		float pomLayers = float( pomSteps );
		float pomLayer = 1.0 / pomLayers;
		// How far the UV slides per layer: the ray's slope, flattened at a
		// grazing angle so a single texel cannot be walked off the tile.
		vec2 pomDelta = ( pomDir.xy / max( pomDir.z, 0.25 ) ) * ( parallaxStrength * pomLayer );

		vec2 pomUvCur = vMapUv;
		float pomDepth = 0.0;
		float pomBelow = 1.0 - texture2D( heightMap, pomUvCur ).r;
		for ( int i = 0; i < PARALLAX_MAX_STEPS; i ++ ) {
			if ( i >= pomSteps || pomDepth >= pomBelow ) break;
			pomUvCur -= pomDelta;
			pomBelow = 1.0 - texture2D( heightMap, pomUvCur ).r;
			pomDepth += pomLayer;
		}
		parallaxUv = pomUvCur;
	}
	#endif
#endif
`;

/**
 * Swap one of three's own chunks for a copy that reads the parallax UV.
 *
 * The chunk text is taken from three itself rather than retyped here, so a
 * three upgrade that changes a lookup keeps working: only the UV variable's
 * name is replaced.
 */
function retarget(chunkName, uvName) {
  return ShaderChunk[chunkName].replaceAll(uvName, 'parallaxUv');
}

/** The names of the chunks the patch rewrites, and the UV each one reads. */
export const PARALLAX_CHUNKS = Object.freeze({
  map_fragment: 'vMapUv',
  roughnessmap_fragment: 'vRoughnessMapUv',
  normal_fragment_maps: 'vNormalMapUv',
});

/**
 * Patch a compiled-shader description in place: add the uniforms, the pars and
 * the march, and point the colour, roughness and normal lookups at the offset
 * UV.
 *
 * @param {{uniforms:object, fragmentShader:string, vertexShader:string}} shader
 *   what three hands to onBeforeCompile
 * @param {{heightTexture?:object, strength?:number, steps?:number}} [options]
 *   the height map to march through, the depth in tile units, and the steps
 * @returns {object} the same shader object, patched
 */
export function patchParallaxShader(shader, options = {}) {
  const config = normalizeParallax({ enabled: true, strength: options.strength, steps: options.steps });

  shader.uniforms.heightMap = { value: options.heightTexture ?? null };
  shader.uniforms.parallaxStrength = { value: options.strength ?? config.strength };
  shader.uniforms.parallaxSteps = { value: config.steps };

  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARALLAX_PARS}`)
    .replace(
      '#include <map_fragment>',
      `${PARALLAX_BODY}\n${retarget('map_fragment', PARALLAX_CHUNKS.map_fragment)}`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      retarget('roughnessmap_fragment', PARALLAX_CHUNKS.roughnessmap_fragment),
    )
    .replace(
      '#include <normal_fragment_maps>',
      retarget('normal_fragment_maps', PARALLAX_CHUNKS.normal_fragment_maps),
    );

  return shader;
}

/**
 * Install the patch on one material.
 *
 * The uniform objects are kept on `material.userData.parallaxUniforms` so the
 * depth and the step count can be changed later without recompiling anything:
 * three re-reads the uniform values on every draw. Only switching the patch on
 * or off changes the program, which is why the cache key carries that flag.
 *
 * @param {object} material a THREE.MeshStandardMaterial
 * @param {{enabled:boolean, strength:number, steps:number}} config normalized
 * @param {object} heightTexture the material's height map
 * @param {number} [depth] the material's own depth, in tile units, at strength 1
 * @returns {{enabled:boolean, strength:number, steps:number, depth:number,
 *            applied:boolean, uniforms:object}}
 */
export function installParallax(material, config, heightTexture, depth = 0.03) {
  // One object is the record and the closure's state alike, so a later
  // setParallax() changes what the hook and the cache key read.
  const record = {
    enabled: config.enabled !== false,
    strength: config.strength,
    steps: config.steps,
    depth,
    applied: false,
    uniforms: null,
  };

  const uniforms = {
    heightMap: { value: heightTexture },
    parallaxStrength: { value: record.strength * record.depth },
    parallaxSteps: { value: record.steps },
  };
  record.uniforms = uniforms;
  record.applied = record.enabled && !!heightTexture;
  material.userData.parallaxUniforms = uniforms;

  material.onBeforeCompile = function overtimeParallax(shader) {
    if (!record.enabled) return;
    patchParallaxShader(shader, {
      heightTexture: uniforms.heightMap.value,
      strength: uniforms.parallaxStrength.value,
      steps: uniforms.parallaxSteps.value,
    });
    // patchParallaxShader() writes fresh uniform objects; put ours back so a
    // later setParallax() is seen on the next draw without a recompile.
    shader.uniforms.heightMap = uniforms.heightMap;
    shader.uniforms.parallaxStrength = uniforms.parallaxStrength;
    shader.uniforms.parallaxSteps = uniforms.parallaxSteps;
  };

  // Three caches a program by this key, so the flag has to be in it: turning
  // the patch off has to give back a different program, not the patched one.
  material.customProgramCacheKey = () => `overtime-parallax:${record.enabled ? 'on' : 'off'}`;

  material.userData.parallax = record;
  return record;
}

/**
 * Change the parallax switch on an already-installed material.
 *
 * The depth and the step count are uniform values, so they cost nothing to
 * change; switching `enabled` changes which program three uses, so that alone
 * asks for a recompile.
 *
 * @param {object} material
 * @param {{enabled?:boolean, strength?:number, steps?:number}} [options]
 * @returns {object} the material's parallax record
 */
export function setMaterialParallax(material, options = {}) {
  const record = material?.userData?.parallax;
  if (!record) return null;
  const next = normalizeParallax({
    enabled: options.enabled === undefined ? record.enabled : options.enabled,
    strength: options.strength === undefined ? record.strength : options.strength,
    steps: options.steps === undefined ? record.steps : options.steps,
  });
  const toggled = next.enabled !== record.enabled;
  record.enabled = next.enabled;
  record.strength = next.strength;
  record.steps = next.steps;
  record.applied = next.enabled && !!record.uniforms?.heightMap?.value;
  if (record.uniforms) {
    record.uniforms.parallaxStrength.value = next.strength * record.depth;
    record.uniforms.parallaxSteps.value = next.steps;
  }
  if (toggled) material.needsUpdate = true;
  return record;
}
