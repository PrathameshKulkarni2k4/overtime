/**
 * The post-processing chain, in the order the design book gives (chapter 25):
 *
 *   1. scene        RenderPass - the scene into a half-float target, linear
 *   2. ao           ambient occlusion, half resolution   (preset: high)
 *   3. bloom        UnrealBloomPass, strength 0.35, radius 0.6
 *   4. film         grain 4 percent + vignette 15 percent, one pass
 *   5. grade        colour grade (lift/gain, contrast, saturation, tint)
 *   6. output       OutputPass - ACES filmic tone mapping + sRGB
 *
 * Every effect pass is a toggle: the preset sets the flags, a pass that is off
 * is skipped by the composer, and the pass that is off but still in the chain
 * has its strengths set to zero. OutputPass is always on: it is where the
 * tone mapping and the sRGB conversion happen once the scene has been drawn
 * into a render target.
 *
 * The HUD is DOM, outside the canvas, so no pass here can touch it.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AmbientOcclusionPass } from './aoPass.js';
import { GrainVignetteShader, ColorGradeShader } from './shaders.js';
import { CONFIG } from '../config.js';

/** The chain, in order. */
export const POST_ORDER = ['scene', 'ao', 'bloom', 'film', 'grade', 'output'];

/**
 * The scene's render target: half float (bloom needs values over 1), with a
 * depth texture for the occlusion pass and MSAA samples from the config.
 * @param {number} width
 * @param {number} height
 * @param {object} cfg CONFIG.render
 * @returns {THREE.WebGLRenderTarget}
 */
export function createSceneTarget(width, height, cfg = CONFIG.render) {
  const target = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    samples: cfg.msaaSamples,
  });
  target.texture.name = 'Overtime.scene';
  target.depthTexture = new THREE.DepthTexture(Math.max(1, width), Math.max(1, height));
  target.depthTexture.name = 'Overtime.scene.depth';
  return target;
}

/**
 * Build the chain on a renderer.
 * @param {{renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, cfg?: object}} options
 * @returns {object} the chain: composer, passes, order, flags and the methods below
 */
export function createPostChain({ renderer, scene, camera, cfg = CONFIG.render }) {
  const size = renderer.getSize(new THREE.Vector2());
  const width = Math.max(1, Math.round(size.x));
  const height = Math.max(1, Math.round(size.y));

  const composer = new EffectComposer(renderer, createSceneTarget(width, height, cfg));

  const passes = {
    scene: new RenderPass(scene, camera),
    ao: new AmbientOcclusionPass({ cfg: cfg.ao, near: camera.near, far: camera.far }),
    bloom: new UnrealBloomPass(
      new THREE.Vector2(width, height),
      cfg.bloom.strength,
      cfg.bloom.radius,
      cfg.bloom.threshold,
    ),
    film: new ShaderPass(GrainVignetteShader),
    grade: new ShaderPass(ColorGradeShader),
    output: new OutputPass(),
  };

  for (const name of POST_ORDER) composer.addPass(passes[name]);

  // Grain and vignette strengths come from the config; the preset sets them
  // to their number or to zero.
  const film = passes.film.uniforms;
  film.uResolution.value = new THREE.Vector2(1, 1);
  film.uGrain.value = cfg.grain.amount;
  // The grain cell is in device pixels: at a 3x phone pixel ratio a 1 px cell is
  // a third of a CSS pixel and reads as TV static. Scale it with the ratio.
  film.uGrainCell.value = cfg.grain.cellSize * renderer.getPixelRatio();
  film.uVignette.value = cfg.vignette.amount;
  film.uVignetteInner.value = cfg.vignette.inner;

  const grade = passes.grade.uniforms;
  grade.uContrast.value = cfg.grade.contrast;
  grade.uSaturation.value = cfg.grade.saturation;
  grade.uLift.value = cfg.grade.lift;
  grade.uGain.value = cfg.grade.gain;
  grade.uPivot.value = cfg.grade.pivot;
  grade.uTint.value = new THREE.Vector3().fromArray(cfg.grade.tint);

  /** The chain's own state: which effects are on, the grain's clock and the MSAA count. */
  const state = {
    flags: { ao: false, bloom: false, grain: false, vignette: false, grade: true },
    time: 0,
    width,
    height,
    pixelRatio: renderer.getPixelRatio(),
    samples: cfg.msaaSamples,
  };

  const chain = {
    composer,
    passes,
    order: POST_ORDER,
    cfg,
    state,

    /** The flags as they are now: ao, bloom, grain, vignette, grade. */
    get flags() {
      return { ...state.flags };
    },

    /**
     * Switch the passes on or off. OutputPass is never switched off.
     * @param {{ao?: boolean, bloom?: boolean, grain?: boolean, vignette?: boolean, grade?: boolean}} flags
     */
    setFlags(flags = {}) {
      state.flags = {
        ao: Boolean(flags.ao),
        bloom: Boolean(flags.bloom),
        grain: Boolean(flags.grain),
        vignette: Boolean(flags.vignette),
        grade: flags.grade === undefined ? true : Boolean(flags.grade),
      };

      passes.ao.enabled = state.flags.ao;
      passes.bloom.enabled = state.flags.bloom;
      passes.film.enabled = state.flags.grain || state.flags.vignette;
      passes.grade.enabled = state.flags.grade;
      passes.output.enabled = true;

      film.uGrain.value = state.flags.grain ? cfg.grain.amount : 0;
      film.uVignette.value = state.flags.vignette ? cfg.vignette.amount : 0;
      return chain;
    },

    /**
     * @param {number} width logical pixels
     * @param {number} height logical pixels
     * @param {number} [pixelRatio] the renderer's current pixel ratio
     */
    setSize(w, h, pixelRatio) {
      state.width = w;
      state.height = h;
      if (Number.isFinite(pixelRatio) && pixelRatio > 0) state.pixelRatio = pixelRatio;
      composer.setPixelRatio(state.pixelRatio);
      composer.setSize(w, h);

      const bufferWidth = Math.max(1, Math.round(w * state.pixelRatio));
      const bufferHeight = Math.max(1, Math.round(h * state.pixelRatio));
      film.uResolution.value.set(bufferWidth, bufferHeight);
      film.uGrainCell.value = cfg.grain.cellSize * renderer.getPixelRatio();
      film.uAspect.value = bufferWidth / bufferHeight;
      return chain;
    },

    /**
     * The MSAA sample count of the scene target (0 = off). The low preset
     * runs without MSAA: on a software rasteriser the 4x half-float target is
     * the most expensive thing in the frame, and it measured 250 ms a frame
     * against 366 ms with it. The target is rebuilt through the composer's
     * own reset(), so the depth texture the AO pass reads is rebuilt with it.
     * @param {number} samples
     */
    setSamples(samples) {
      const n = Number.isFinite(samples) ? Math.max(0, Math.round(samples)) : 0;
      if (n === state.samples) return chain;
      state.samples = n;
      const target = createSceneTarget(
        Math.round(state.width * state.pixelRatio),
        Math.round(state.height * state.pixelRatio),
        { ...cfg, msaaSamples: n },
      );
      composer.reset(target);
      composer.setPixelRatio(state.pixelRatio);
      composer.setSize(state.width, state.height);
      return chain;
    },

    /**
     * Advance the grain's clock. The grain steps at its own frame rate, so a
     * still frame and a moving one look the same at any frame rate.
     * @param {number} dt seconds
     */
    update(dt) {
      state.time += dt;
      film.uTime.value = Math.floor(state.time * cfg.grain.framesPerSecond);
      return chain;
    },

    /** Draw one frame through the whole chain. */
    render(dt = 0) {
      chain.update(dt);
      composer.render(dt);
      return chain;
    },

    /** The passes that are switched on, in chain order. */
    enabledPasses() {
      return POST_ORDER.filter((name) => passes[name].enabled);
    },

    dispose() {
      for (const name of POST_ORDER) {
        const pass = passes[name];
        if (pass && typeof pass.dispose === 'function') pass.dispose();
      }
      composer.dispose();
    },
  };

  chain.setSize(width, height, renderer.getPixelRatio());
  return chain;
}
