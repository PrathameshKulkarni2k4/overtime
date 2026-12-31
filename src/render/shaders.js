/**
 * The two screen-space shaders of the post chain: the film pass (grain plus
 * vignette) and the colour grade. Both run on the linear HDR buffer, before
 * OutputPass does the tone mapping and the sRGB conversion.
 *
 * Every strength is a uniform fed from CONFIG.render: the grain and the
 * vignette can be switched off by setting their uniform to zero, so the pass
 * stays in the chain and the preset decides what it does.
 */

const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

/**
 * Grain + vignette, one pass. Grain is a per-pixel hash of the pixel's own
 * cell and a frame counter, +- the grain amount around the colour (4 percent
 * on the default preset). The vignette darkens towards the corners by up to
 * its amount (15 percent), with a smooth inner edge.
 */
export const GrainVignetteShader = {
  name: 'OvertimeGrainVignette',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: null },
    uGrain: { value: 0 },
    uGrainCell: { value: 1 },
    uVignette: { value: 0 },
    uVignetteInner: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: FULLSCREEN_VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uGrain;
    uniform float uGrainCell;
    uniform float uVignette;
    uniform float uVignetteInner;
    uniform float uAspect;
    varying vec2 vUv;

    // A cheap hash: the same pixel and the same frame give the same speck.
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;

      // Grain: one hash per grain cell, moved on every frame.
      vec2 cell = floor(vUv * uResolution / max(uGrainCell, 1.0)) + vec2(uTime);
      float speck = hash(cell) - 0.5;
      color += speck * 2.0 * uGrain;

      // Vignette: 0 at the centre, 1 at the corners of the frame.
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      float d = length(p) / length(vec2(uAspect, 1.0) * 0.5);
      float falloff = smoothstep(uVignetteInner, 1.0, d);
      color *= 1.0 - uVignette * falloff;

      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `,
};

/**
 * The colour grade: lift and gain, contrast around a pivot, saturation, then a
 * tint. A horror grade by default - a little contrast, a little less colour,
 * cool shadows.
 */
export const ColorGradeShader = {
  name: 'OvertimeColorGrade',
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1 },
    uSaturation: { value: 1 },
    uLift: { value: 0 },
    uGain: { value: 1 },
    uPivot: { value: 0.18 },
    uTint: { value: null },
  },
  vertexShader: FULLSCREEN_VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uLift;
    uniform float uGain;
    uniform float uPivot;
    uniform vec3 uTint;
    varying vec2 vUv;

    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;

      color = color * uGain + uLift;
      color = (color - uPivot) * uContrast + uPivot;

      // Rec. 709 luma, so the saturation leaves the brightness alone.
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);

      color *= uTint;

      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `,
};
