// Public API for the Comedy Harness procedural audio engine.

export { renderSound, checkSoundSpec } from './render.js';
export { SFX, INSTRUMENTS, INSTRUMENT_ALIASES, resolveInstrumentPreset, listPresets } from './presets.js';
export { ModelSynth, MODEL_ENGINE_LIST, midiToTunedHz } from './models.js';
export { MODEL_INSTRUMENTS, MODEL_INSTRUMENT_ALIASES, MODEL_FAMILIES, ARTICULATIONS, TUNINGS, resolveModelInstrument } from './instruments.js';
export { SPACE_KINDS, SPACE_ALIASES, makeImpulseResponse, convolveStereo, applySpace, rotarySpeaker, pitchShift, formantShift } from './space.js';
export { MATERIALS, MATERIAL_ALIASES, renderImpact, renderFootsteps, renderLiquid, renderFriction, renderMaterialLayer, CHARACTERS, characterEffects, SOUND_RECIPES } from './materials.js';
export {
  NOTE_NAMES,
  SCALES,
  CHORD_INTERVALS,
  midiToNoteName,
  parsePitchClass,
  noteToMidi,
  midiToHz,
  hzToMidi,
  noteToHz,
  hzToNoteName,
  getScaleIntervals,
  scalePitches,
  snapPitchToScale,
  parseChord,
  generateEuclideanSteps,
  arpeggiateNotes,
} from './theory.js';
export {
  TAU,
  clamp,
  sanitizeSample,
  wrap01,
  dbToLinear,
  linearToDb,
  equalPowerPan,
  stereoBalancePan,
  XorShift32,
  NoiseGenerator,
  polyBlep,
  polyBlamp,
  Oscillator,
  DahdsrEnvelope,
  StateVariableFilter,
  StereoStateVariableFilter,
  qToResonance,
  KarplusPluck,
  DRUM_KINDS,
  renderDrumHit,
  DrumSynthKit,
  ThreeXOscSynth,
  FmSynth,
  PluckSynth,
  StereoDelay,
  AlgorithmicReverb,
  CompressorLimiter,
  SoftSaturator,
  ParametricEq,
  Bitcrusher,
  StereoChorus,
  StereoEnhancer,
  BassBooster,
  resampleStereo,
} from './dsp.js';
export { encodeWav, decodeWav } from './wav.js';
export { analyzeSound, describeSound, drawSoundImage } from './analyze.js';
export { buildBrowserModule } from './browser.js';
