/**
 * The audio module's public face. Game.js needs `createSound` and the mix
 * helpers (`duckAmount`, `distanceBetween`, `panFor`); the rest is exported so
 * the tests and the tools can read the sound list.
 */

export { createSound, default } from './Sound.js';
export { RECIPES, SOUND_KEYS, PRIORITY_ORDER, PRIORITY_CUE, recipeFor } from './recipes.js';
export {
  MIX,
  PAUSE_LOOPS,
  isPauseLoop,
  computeGain,
  computeGainDb,
  voiceDeviationDb,
  duckAmount,
  duckGain,
  rolloffGain,
  playerScaleDb,
  panFor,
  distanceBetween,
  dbToGain,
  gainToDb,
} from './mix.js';
export { subtitleFor, subtitleTable, subtitleText, directionFor } from './subtitles.js';
export { VOICES, hasVoice, noiseBuffer } from './voices.js';
export { attackDecay, sampleEnvelope } from './envelopes.js';
