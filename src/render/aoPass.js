/**
 * Ambient occlusion, half resolution, from the scene's depth buffer.
 *
 * three r188 no longer ships SSAOPass in examples/jsm/postprocessing (the
 * screen-space AO passes moved to the WebGPU node path), so the pass is here:
 * a depth-only occlusion estimate rendered at half resolution into its own
 * target, then multiplied into the full-resolution colour with a four-tap
 * blur that hides the half-resolution grain.
 *
 * How it reads: the scene pass writes a depth texture. A tap whose neighbour
 * is nearer to the camera than the pixel itself is an occluder; the sum of
 * those taps, scaled by the intensity, darkens the pixel. Taps are on a
 * rotated spiral so the pattern does not line up between pixels, and the
 * occlusion fades out with distance so the far end of a corridor does not go
 * black.
 *
 * Numbers: CONFIG.render.ao.
 */
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const AO_FRAGMENT = /* glsl */ `
#include <packing>

uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uIntensity;
uniform float uBias;
uniform float uFalloff;
uniform float uFadeStart;
uniform float uFadeEnd;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;

// View-space distance of the depth buffer at this uv, in metres.
float viewDistance(vec2 uv) {
  float fragCoordZ = texture2D(tDepth, clamp(uv, 0.0, 1.0)).x;
  return -perspectiveDepthToViewZ(fragCoordZ, uNear, uFar);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  float center = viewDistance(vUv);

  // Nothing in front of the camera (background or beyond the far plane).
  if (center >= uFar * 0.999) {
    gl_FragColor = vec4(1.0);
    return;
  }

  // Rotate the spiral per pixel so neighbouring pixels do not line up.
  float rot = hash(vUv * 1000.0) * 6.2831853;
  float occlusion = 0.0;

  for (int i = 0; i < AO_SAMPLES; i++) {
    float t = (float(i) + 0.5) / float(AO_SAMPLES);
    float angle = rot + t * 12.5663706;
    float radius = sqrt(t) * uRadius;
    vec2 offset = vec2(cos(angle), sin(angle)) * radius * uTexel;
    float neighbour = viewDistance(vUv + offset);

    // Positive when the neighbour is nearer to the camera than this pixel.
    float difference = center - neighbour;
    occlusion += smoothstep(uBias, uBias + uFalloff, difference);
  }

  occlusion /= float(AO_SAMPLES);

  // Fade the effect out with distance.
  float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, center);
  float ao = clamp(1.0 - occlusion * uIntensity * fade, 0.0, 1.0);

  gl_FragColor = vec4(vec3(ao), 1.0);
}
`;

const COMPOSITE_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tAo;
uniform vec2 uAoTexel;
uniform float uStrength;
varying vec2 vUv;

void main() {
  vec4 color = texture2D(tDiffuse, vUv);

  // Four-tap box blur while upsampling the half-resolution occlusion.
  vec2 step = uAoTexel * 0.5;
  float ao = 0.0;
  ao += texture2D(tAo, vUv + vec2(-step.x, -step.y)).r;
  ao += texture2D(tAo, vUv + vec2( step.x, -step.y)).r;
  ao += texture2D(tAo, vUv + vec2(-step.x,  step.y)).r;
  ao += texture2D(tAo, vUv + vec2( step.x,  step.y)).r;
  ao *= 0.25;

  gl_FragColor = vec4(color.rgb * mix(1.0, ao, uStrength), color.a);
}
`;

/**
 * The half-resolution ambient occlusion pass: depth in, occlusion out at half
 * size, multiplied back into the colour at full size.
 */
export class AmbientOcclusionPass extends Pass {
  /**
   * @param {object} options
   * @param {object} options.cfg CONFIG.render.ao
   * @param {number} options.near the camera's near plane
   * @param {number} options.far the camera's far plane
   */
  constructor({ cfg, near = 0.1, far = 100 }) {
    super();
    this.needsSwap = true;
    this.cfg = cfg;
    this.resolutionScale = cfg.resolutionScale;

    this.aoTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.aoTarget.texture.name = 'Overtime.ao';

    this.aoMaterial = new THREE.ShaderMaterial({
      name: 'OvertimeAOMaterial',
      defines: { AO_SAMPLES: Math.max(1, Math.round(cfg.samples)) },
      uniforms: {
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uRadius: { value: cfg.radiusFraction },
        uIntensity: { value: cfg.intensity },
        uBias: { value: cfg.bias },
        uFalloff: { value: cfg.falloff },
        uFadeStart: { value: cfg.fadeStart },
        uFadeEnd: { value: cfg.fadeEnd },
        uNear: { value: near },
        uFar: { value: far },
      },
      vertexShader: VERTEX,
      fragmentShader: AO_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMaterial = new THREE.ShaderMaterial({
      name: 'OvertimeAOCompositeMaterial',
      uniforms: {
        tDiffuse: { value: null },
        tAo: { value: null },
        uAoTexel: { value: new THREE.Vector2(1, 1) },
        uStrength: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.aoMaterial);
    this.depthSize = new THREE.Vector2(1, 1);
  }

  /**
   * @param {number} width the composer's buffer width, in device pixels
   * @param {number} height
   */
  setSize(width, height) {
    const w = Math.max(1, Math.round(width * this.resolutionScale));
    const h = Math.max(1, Math.round(height * this.resolutionScale));
    this.aoTarget.setSize(w, h);
    this.depthSize.set(Math.max(1, width), Math.max(1, height));

    // Offsets are measured in depth-buffer texels, the radius in a fraction
    // of the frame height so it looks the same at every resolution.
    this.aoMaterial.uniforms.uTexel.value.set(1 / this.depthSize.x, 1 / this.depthSize.y);
    this.aoMaterial.uniforms.uRadius.value = this.cfg.radiusFraction * this.depthSize.y;
    this.compositeMaterial.uniforms.uAoTexel.value.set(1 / w, 1 / h);
  }

  /** The target the occlusion is rendered into, at half resolution. */
  get halfResolution() {
    return { width: this.aoTarget.width, height: this.aoTarget.height };
  }

  render(renderer, writeBuffer, readBuffer) {
    const depth = readBuffer.depthTexture;

    if (!depth) {
      // No depth to read: pass the colour through untouched.
      this.compositeMaterial.uniforms.uStrength.value = 0;
    } else {
      this.compositeMaterial.uniforms.uStrength.value = 1;
      this.aoMaterial.uniforms.tDepth.value = depth;
    }

    const previousTarget = renderer.getRenderTarget();

    if (depth) {
      renderer.setRenderTarget(this.aoTarget);
      renderer.clear();
      this.fsQuad.material = this.aoMaterial;
      this.fsQuad.render(renderer);
    }

    this.compositeMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMaterial.uniforms.tAo.value = this.aoTarget.texture;

    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.material = this.compositeMaterial;
    this.fsQuad.render(renderer);
    renderer.setRenderTarget(previousTarget);
  }

  dispose() {
    this.aoTarget.dispose();
    this.aoMaterial.dispose();
    this.compositeMaterial.dispose();
    this.fsQuad.dispose();
  }
}
