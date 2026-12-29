// Procedural foley materials (impacts, footsteps, liquids, friction),
// sonic characters (effect recipes), and SFX layer cookbook.
// Pure JS ES module with no Node imports so it bundles cleanly into browser pages.

import {
  TAU,
  clamp,
  sanitizeSample,
  equalPowerPan,
  XorShift32,
  NoiseGenerator,
  StateVariableFilter,
} from './dsp.js';

// ============================================================================
// Physical Material Catalog (32 distinct materials) & Aliases
// ============================================================================

export const MATERIALS = {
  metal_sheet: {
    description: 'Thin resonant sheet metal with shimmering inharmonic modes and long metallic ring',
    baseFreq: 285,
    ratios: [1.0, 1.58, 2.27, 2.91, 3.74, 4.82, 6.13, 7.65, 9.4],
    modeAmps: [0.55, 0.85, 1.0, 0.82, 0.74, 0.62, 0.48, 0.34, 0.22],
    decay: 0.74,
    highDecayRatio: 0.55,
    noiseAmount: 0.32,
    noiseFreq: 4200,
    noiseQ: 0.35,
    noiseDecay: 0.032,
    noiseColor: 'white',
    bodyThump: 0.14,
    ringDefault: 0.88,
    grainCount: 0,
  },
  metal_pipe: {
    description: 'Hollow steel pipe or bar with clear high-Q bell-like inharmonic overtones and long sustain',
    baseFreq: 420,
    ratios: [1.0, 2.756, 5.404, 8.933, 13.34, 18.64],
    modeAmps: [1.0, 0.88, 0.72, 0.52, 0.32, 0.18],
    decay: 1.05,
    highDecayRatio: 0.62,
    noiseAmount: 0.22,
    noiseFreq: 5200,
    noiseQ: 0.45,
    noiseDecay: 0.018,
    noiseColor: 'white',
    bodyThump: 0.10,
    ringDefault: 0.94,
    grainCount: 0,
  },
  metal_plate: {
    description: 'Heavy steel plate or catwalk grate with dense midrange clang and sustained ring',
    baseFreq: 195,
    ratios: [1.0, 1.49, 2.13, 2.86, 3.68, 4.71, 5.95, 7.38],
    modeAmps: [0.90, 1.0, 0.84, 0.70, 0.55, 0.42, 0.30, 0.20],
    decay: 0.58,
    highDecayRatio: 0.48,
    noiseAmount: 0.38,
    noiseFreq: 2800,
    noiseQ: 0.30,
    noiseDecay: 0.036,
    noiseColor: 'white',
    bodyThump: 0.36,
    ringDefault: 0.82,
    grainCount: 0,
  },
  metal_can: {
    description: 'Thin tin or aluminum can with hollow clattery upper-mid ring and quick metallic tail',
    baseFreq: 640,
    ratios: [1.0, 1.41, 1.97, 2.63, 3.44, 4.52, 5.88],
    modeAmps: [0.80, 1.0, 0.88, 0.68, 0.50, 0.34, 0.20],
    decay: 0.29,
    highDecayRatio: 0.45,
    noiseAmount: 0.42,
    noiseFreq: 3800,
    noiseQ: 0.42,
    noiseDecay: 0.025,
    noiseColor: 'white',
    bodyThump: 0.12,
    ringDefault: 0.74,
    grainCount: 2,
    grainSpread: 0.03,
  },
  wood_hollow: {
    description: 'Hollow wooden box or log with resonant woody knock and crisp mid-low modes',
    baseFreq: 185,
    ratios: [1.0, 1.72, 2.58, 3.65, 5.10, 6.90],
    modeAmps: [1.0, 0.78, 0.54, 0.34, 0.18, 0.09],
    decay: 0.095,
    highDecayRatio: 0.32,
    noiseAmount: 0.45,
    noiseFreq: 1350,
    noiseQ: 0.40,
    noiseDecay: 0.024,
    noiseColor: 'pink',
    bodyThump: 0.52,
    ringDefault: 0.48,
    grainCount: 0,
  },
  wood_solid: {
    description: 'Dense hardwood block with tight dry knock and rapid natural decay',
    baseFreq: 290,
    ratios: [1.0, 1.92, 3.15, 4.70, 6.45],
    modeAmps: [0.95, 0.75, 0.48, 0.26, 0.12],
    decay: 0.056,
    highDecayRatio: 0.28,
    noiseAmount: 0.52,
    noiseFreq: 1650,
    noiseQ: 0.38,
    noiseDecay: 0.018,
    noiseColor: 'pink',
    bodyThump: 0.42,
    ringDefault: 0.34,
    grainCount: 0,
  },
  wood_floor: {
    description: 'Suspended wooden floorboards with resonant low thud and occasional board creak',
    baseFreq: 128,
    ratios: [1.0, 1.64, 2.48, 3.72, 5.20, 7.10],
    modeAmps: [1.0, 0.72, 0.48, 0.28, 0.14, 0.07],
    decay: 0.115,
    highDecayRatio: 0.30,
    noiseAmount: 0.48,
    noiseFreq: 1100,
    noiseQ: 0.32,
    noiseDecay: 0.030,
    noiseColor: 'pink',
    bodyThump: 0.68,
    ringDefault: 0.42,
    grainCount: 2,
    grainSpread: 0.04,
    creakAmount: 0.35,
  },
  glass: {
    description: 'Brittle crystalline glass with very high-frequency chiming partials and crisp transient',
    baseFreq: 2250,
    ratios: [1.0, 1.48, 2.09, 2.77, 3.58, 4.46],
    modeAmps: [0.92, 1.0, 0.86, 0.68, 0.52, 0.36],
    decay: 0.36,
    highDecayRatio: 0.65,
    noiseAmount: 0.44,
    noiseFreq: 7200,
    noiseQ: 0.35,
    noiseDecay: 0.014,
    noiseColor: 'white',
    bodyThump: 0.02,
    ringDefault: 0.85,
    grainCount: 3,
    grainSpread: 0.028,
  },
  ceramic: {
    description: 'Hard glazed porcelain or ceramic with bright clean upper-mid clink and short ring',
    baseFreq: 1380,
    ratios: [1.0, 1.62, 2.38, 3.31, 4.45],
    modeAmps: [1.0, 0.85, 0.62, 0.38, 0.22],
    decay: 0.18,
    highDecayRatio: 0.50,
    noiseAmount: 0.46,
    noiseFreq: 4800,
    noiseQ: 0.40,
    noiseDecay: 0.015,
    noiseColor: 'white',
    bodyThump: 0.08,
    ringDefault: 0.68,
    grainCount: 0,
  },
  stone: {
    description: 'Heavy dense stone or rock with crisp dry click, solid low-mid thud, and tight decay',
    baseFreq: 520,
    ratios: [1.0, 1.85, 2.94, 4.35, 6.20],
    modeAmps: [0.65, 0.82, 0.68, 0.45, 0.26],
    decay: 0.042,
    highDecayRatio: 0.32,
    noiseAmount: 0.72,
    noiseFreq: 2400,
    noiseQ: 0.28,
    noiseDecay: 0.022,
    noiseColor: 'white',
    bodyThump: 0.58,
    ringDefault: 0.24,
    grainCount: 2,
    grainSpread: 0.025,
  },
  concrete: {
    description: 'Hard rough concrete slab with gritty broadband slap and muted solid low impact',
    baseFreq: 310,
    ratios: [1.0, 1.78, 2.88, 4.42, 6.50],
    modeAmps: [0.55, 0.62, 0.52, 0.34, 0.18],
    decay: 0.036,
    highDecayRatio: 0.28,
    noiseAmount: 0.82,
    noiseFreq: 1950,
    noiseQ: 0.22,
    noiseDecay: 0.026,
    noiseColor: 'pink',
    bodyThump: 0.66,
    ringDefault: 0.18,
    grainCount: 3,
    grainSpread: 0.032,
  },
  brick: {
    description: 'Porous clay brick with dry gritty mid-high clack and brief hollow tap',
    baseFreq: 690,
    ratios: [1.0, 1.66, 2.52, 3.74, 5.15],
    modeAmps: [0.75, 0.88, 0.64, 0.40, 0.22],
    decay: 0.048,
    highDecayRatio: 0.34,
    noiseAmount: 0.76,
    noiseFreq: 2750,
    noiseQ: 0.36,
    noiseDecay: 0.024,
    noiseColor: 'white',
    bodyThump: 0.38,
    ringDefault: 0.28,
    grainCount: 3,
    grainSpread: 0.03,
  },
  plastic: {
    description: 'Hollow molded plastic with light boxy mid-high clack and fast damped resonance',
    baseFreq: 460,
    ratios: [1.0, 1.54, 2.28, 3.35, 4.80],
    modeAmps: [0.82, 1.0, 0.74, 0.42, 0.20],
    decay: 0.052,
    highDecayRatio: 0.30,
    noiseAmount: 0.62,
    noiseFreq: 2500,
    noiseQ: 0.48,
    noiseDecay: 0.020,
    noiseColor: 'white',
    bodyThump: 0.22,
    ringDefault: 0.38,
    grainCount: 0,
  },
  cardboard: {
    description: 'Corrugated hollow cardboard box with papery slap and low damped thump',
    baseFreq: 155,
    ratios: [1.0, 1.68, 2.65, 3.90],
    modeAmps: [1.0, 0.68, 0.36, 0.16],
    decay: 0.058,
    highDecayRatio: 0.22,
    noiseAmount: 0.74,
    noiseFreq: 1200,
    noiseQ: 0.25,
    noiseDecay: 0.038,
    noiseColor: 'pink',
    bodyThump: 0.72,
    ringDefault: 0.26,
    grainCount: 0,
  },
  paper: {
    description: 'Crisp thin paper sheet with bright high-frequency crinkle noise and no tonal ring',
    baseFreq: 1250,
    ratios: [1.0, 1.9, 3.3],
    modeAmps: [0.18, 0.14, 0.10],
    decay: 0.040,
    highDecayRatio: 0.40,
    noiseAmount: 0.98,
    noiseFreq: 4400,
    noiseQ: 0.26,
    noiseDecay: 0.048,
    noiseColor: 'white',
    bodyThump: 0.04,
    ringDefault: 0.05,
    grainCount: 6,
    grainSpread: 0.055,
  },
  fabric: {
    description: 'Soft woven cloth with gentle low-mid puff and muffled rustle',
    baseFreq: 180,
    ratios: [1.0, 1.8],
    modeAmps: [0.22, 0.10],
    decay: 0.034,
    highDecayRatio: 0.20,
    noiseAmount: 0.92,
    noiseFreq: 850,
    noiseQ: 0.18,
    noiseDecay: 0.042,
    noiseColor: 'pink',
    bodyThump: 0.28,
    ringDefault: 0.04,
    grainCount: 0,
  },
  leather: {
    description: 'Supple thick leather with tight damped slap and warm low-mid body',
    baseFreq: 215,
    ratios: [1.0, 1.62, 2.55, 3.85],
    modeAmps: [0.76, 0.52, 0.28, 0.12],
    decay: 0.045,
    highDecayRatio: 0.24,
    noiseAmount: 0.78,
    noiseFreq: 1450,
    noiseQ: 0.30,
    noiseDecay: 0.028,
    noiseColor: 'pink',
    bodyThump: 0.64,
    ringDefault: 0.18,
    grainCount: 0,
  },
  rubber: {
    description: 'Elastic rubber with bouncy low-frequency thump and heavily damped high end',
    baseFreq: 112,
    ratios: [1.0, 1.88, 2.95],
    modeAmps: [1.0, 0.42, 0.14],
    decay: 0.068,
    highDecayRatio: 0.18,
    noiseAmount: 0.42,
    noiseFreq: 680,
    noiseQ: 0.28,
    noiseDecay: 0.024,
    noiseColor: 'brown',
    bodyThump: 0.88,
    ringDefault: 0.24,
    grainCount: 0,
  },
  carpet: {
    description: 'Thick soft carpet over pad with deeply muffled low thud and fastest energy decay',
    baseFreq: 92,
    ratios: [1.0, 1.6],
    modeAmps: [0.35, 0.10],
    decay: 0.015,
    highDecayRatio: 0.15,
    noiseAmount: 0.82,
    noiseFreq: 340,
    noiseQ: 0.12,
    noiseDecay: 0.014,
    noiseColor: 'brown',
    bodyThump: 0.78,
    ringDefault: 0.02,
    grainCount: 0,
  },
  dirt: {
    description: 'Packed earth or soil with dull low thud and dry granular grit scatter',
    baseFreq: 125,
    ratios: [1.0, 1.75, 2.9],
    modeAmps: [0.42, 0.24, 0.10],
    decay: 0.046,
    highDecayRatio: 0.25,
    noiseAmount: 0.90,
    noiseFreq: 1350,
    noiseQ: 0.20,
    noiseDecay: 0.052,
    noiseColor: 'pink',
    bodyThump: 0.68,
    ringDefault: 0.08,
    grainCount: 7,
    grainSpread: 0.065,
  },
  gravel: {
    description: 'Loose crushed stones with crisp multi-grain crunching clatter and rocky bursts',
    baseFreq: 980,
    ratios: [1.0, 1.57, 2.34, 3.45, 4.90],
    modeAmps: [0.40, 0.55, 0.48, 0.35, 0.22],
    decay: 0.036,
    highDecayRatio: 0.38,
    noiseAmount: 0.92,
    noiseFreq: 3200,
    noiseQ: 0.28,
    noiseDecay: 0.065,
    noiseColor: 'white',
    bodyThump: 0.38,
    ringDefault: 0.15,
    grainCount: 14,
    grainSpread: 0.085,
  },
  sand: {
    description: 'Fine dry sand with soft high-frequency sifting hiss and gentle muted impact',
    baseFreq: 145,
    ratios: [1.0, 1.8],
    modeAmps: [0.24, 0.10],
    decay: 0.055,
    highDecayRatio: 0.35,
    noiseAmount: 0.96,
    noiseFreq: 4800,
    noiseQ: 0.22,
    noiseDecay: 0.075,
    noiseColor: 'white',
    bodyThump: 0.45,
    ringDefault: 0.04,
    grainCount: 10,
    grainSpread: 0.08,
  },
  snow: {
    description: 'Compacted cold snow with crisp granular crunch and high-mid compression squeak',
    baseFreq: 2150,
    ratios: [1.0, 1.38, 1.84, 2.42],
    modeAmps: [0.45, 0.52, 0.36, 0.20],
    decay: 0.062,
    highDecayRatio: 0.34,
    noiseAmount: 0.90,
    noiseFreq: 2600,
    noiseQ: 0.46,
    noiseDecay: 0.072,
    noiseColor: 'white',
    bodyThump: 0.46,
    ringDefault: 0.20,
    grainCount: 11,
    grainSpread: 0.075,
    squeakHz: 2450,
  },
  grass: {
    description: 'Grass blades with airy mid-high rustling swish over soft earth thump',
    baseFreq: 130,
    ratios: [1.0, 1.7],
    modeAmps: [0.25, 0.10],
    decay: 0.058,
    highDecayRatio: 0.30,
    noiseAmount: 0.95,
    noiseFreq: 3400,
    noiseQ: 0.26,
    noiseDecay: 0.078,
    noiseColor: 'white',
    bodyThump: 0.50,
    ringDefault: 0.04,
    grainCount: 6,
    grainSpread: 0.075,
  },
  leaves: {
    description: 'Dry autumn leaves with brittle crackly high-frequency bursts and papery crunch',
    baseFreq: 1650,
    ratios: [1.0, 1.75, 2.8],
    modeAmps: [0.24, 0.20, 0.14],
    decay: 0.052,
    highDecayRatio: 0.42,
    noiseAmount: 0.96,
    noiseFreq: 4900,
    noiseQ: 0.32,
    noiseDecay: 0.070,
    noiseColor: 'white',
    bodyThump: 0.18,
    ringDefault: 0.06,
    grainCount: 14,
    grainSpread: 0.09,
  },
  mud: {
    description: 'Wet sticky mud with low squelchy suction, wet splatter, and thick damped slap',
    baseFreq: 165,
    ratios: [1.0, 1.65, 2.45],
    modeAmps: [0.55, 0.38, 0.20],
    decay: 0.072,
    highDecayRatio: 0.25,
    noiseAmount: 0.85,
    noiseFreq: 920,
    noiseQ: 0.52,
    noiseDecay: 0.082,
    noiseColor: 'pink',
    bodyThump: 0.72,
    ringDefault: 0.12,
    grainCount: 7,
    grainSpread: 0.085,
    squelchAmount: 0.75,
  },
  water_shallow: {
    description: 'Shallow puddle with bright splash burst, droplets, and bubbly liquid resonance',
    baseFreq: 520,
    ratios: [1.0, 1.52, 2.35, 3.60],
    modeAmps: [0.35, 0.30, 0.22, 0.14],
    decay: 0.085,
    highDecayRatio: 0.40,
    noiseAmount: 0.92,
    noiseFreq: 2400,
    noiseQ: 0.24,
    noiseDecay: 0.11,
    noiseColor: 'white',
    bodyThump: 0.42,
    ringDefault: 0.10,
    grainCount: 9,
    grainSpread: 0.11,
    splashAmount: 0.85,
  },
  ice: {
    description: 'Solid brittle ice with crystalline high crack, glassy ring, and sharp crunch',
    baseFreq: 1820,
    ratios: [1.0, 1.53, 2.24, 3.12, 4.25],
    modeAmps: [0.85, 0.92, 0.72, 0.50, 0.32],
    decay: 0.16,
    highDecayRatio: 0.52,
    noiseAmount: 0.68,
    noiseFreq: 5800,
    noiseQ: 0.36,
    noiseDecay: 0.045,
    noiseColor: 'white',
    bodyThump: 0.22,
    ringDefault: 0.58,
    grainCount: 7,
    grainSpread: 0.06,
  },
  tile: {
    description: 'Hard ceramic floor tile with bright crisp click, sharp upper-mid snap, and tight decay',
    baseFreq: 1120,
    ratios: [1.0, 1.68, 2.55, 3.72, 5.10],
    modeAmps: [0.85, 1.0, 0.74, 0.48, 0.28],
    decay: 0.068,
    highDecayRatio: 0.40,
    noiseAmount: 0.60,
    noiseFreq: 3900,
    noiseQ: 0.36,
    noiseDecay: 0.018,
    noiseColor: 'white',
    bodyThump: 0.26,
    ringDefault: 0.44,
    grainCount: 0,
  },
  bone: {
    description: 'Hard dense bone with dry hollow clack and prominent crisp mid-high snap',
    baseFreq: 760,
    ratios: [1.0, 1.74, 2.68, 3.85, 5.30],
    modeAmps: [0.92, 0.88, 0.58, 0.34, 0.16],
    decay: 0.064,
    highDecayRatio: 0.34,
    noiseAmount: 0.54,
    noiseFreq: 2650,
    noiseQ: 0.42,
    noiseDecay: 0.020,
    noiseColor: 'white',
    bodyThump: 0.28,
    ringDefault: 0.46,
    grainCount: 0,
  },
  flesh: {
    description: 'Heavy soft body impact (punch thud) with deep damped sub-bass thump and brief skin slap',
    baseFreq: 86,
    ratios: [1.0, 1.65, 2.55],
    modeAmps: [1.0, 0.45, 0.18],
    decay: 0.072,
    highDecayRatio: 0.18,
    noiseAmount: 0.56,
    noiseFreq: 780,
    noiseQ: 0.22,
    noiseDecay: 0.028,
    noiseColor: 'pink',
    bodyThump: 0.96,
    ringDefault: 0.16,
    grainCount: 0,
  },
  rope: {
    description: 'Heavy braided fiber rope with dull dry fibrous thwap and brief coarse rustle',
    baseFreq: 235,
    ratios: [1.0, 1.82, 3.05],
    modeAmps: [0.52, 0.32, 0.14],
    decay: 0.052,
    highDecayRatio: 0.26,
    noiseAmount: 0.86,
    noiseFreq: 1680,
    noiseQ: 0.28,
    noiseDecay: 0.048,
    noiseColor: 'pink',
    bodyThump: 0.48,
    ringDefault: 0.12,
    grainCount: 4,
    grainSpread: 0.045,
  },
};

export const MATERIAL_ALIASES = {
  steel: 'metal_sheet',
  sheet_metal: 'metal_sheet',
  aluminum: 'metal_sheet',
  aluminium: 'metal_sheet',
  copper: 'metal_sheet',
  brass: 'metal_pipe',
  pipe: 'metal_pipe',
  bar: 'metal_pipe',
  iron: 'metal_plate',
  metal: 'metal_plate',
  grate: 'metal_plate',
  catwalk: 'metal_plate',
  tin: 'metal_can',
  can: 'metal_can',
  wood: 'wood_solid',
  wooden: 'wood_solid',
  hardwood: 'wood_solid',
  timber: 'wood_solid',
  plank: 'wood_hollow',
  crate: 'wood_hollow',
  box: 'wood_hollow',
  floorboards: 'wood_floor',
  wood_boards: 'wood_floor',
  hardwood_floor: 'wood_floor',
  parquet: 'wood_floor',
  deck: 'wood_floor',
  crystal: 'glass',
  bottle: 'glass',
  window: 'glass',
  porcelain: 'ceramic',
  pottery: 'ceramic',
  clay: 'ceramic',
  mug: 'ceramic',
  plate: 'ceramic',
  rock: 'stone',
  marble: 'stone',
  granite: 'stone',
  cobblestone: 'stone',
  pavement: 'concrete',
  asphalt: 'concrete',
  cement: 'concrete',
  sidewalk: 'concrete',
  cinderblock: 'brick',
  terracotta: 'brick',
  pvc: 'plastic',
  acrylic: 'plastic',
  vinyl: 'plastic',
  carton: 'cardboard',
  corrugated: 'cardboard',
  sheet: 'paper',
  parchment: 'paper',
  cloth: 'fabric',
  cotton: 'fabric',
  wool: 'fabric',
  felt: 'fabric',
  hide: 'leather',
  suede: 'leather',
  tire: 'rubber',
  silicone: 'rubber',
  rug: 'carpet',
  mat: 'carpet',
  moquette: 'carpet',
  earth: 'dirt',
  soil: 'dirt',
  ground: 'dirt',
  trail: 'dirt',
  pebbles: 'gravel',
  stones: 'gravel',
  shingle: 'gravel',
  crushed_stone: 'gravel',
  beach: 'sand',
  dune: 'sand',
  powder: 'snow',
  slush: 'snow',
  lawn: 'grass',
  turf: 'grass',
  meadow: 'grass',
  brush: 'grass',
  dry_leaves: 'leaves',
  foliage: 'leaves',
  forest_floor: 'leaves',
  mire: 'mud',
  swamp: 'mud',
  sludge: 'mud',
  puddle: 'water_shallow',
  water: 'water_shallow',
  shallow_water: 'water_shallow',
  stream: 'water_shallow',
  frozen: 'ice',
  glacier: 'ice',
  frost: 'ice',
  tiles: 'tile',
  linoleum: 'tile',
  ceramic_tile: 'tile',
  bathroom_tile: 'tile',
  skull: 'bone',
  ivory: 'bone',
  body: 'flesh',
  skin: 'flesh',
  meat: 'flesh',
  punch: 'flesh',
  cord: 'rope',
  twine: 'rope',
  hemp: 'rope',
};

// ============================================================================
// Internal Helpers
// ============================================================================

function matNum(val, fallback, min, max) {
  const n = typeof val === 'number' ? val : (val !== undefined && val !== null && val !== '' ? Number(val) : NaN);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function matSeed(val, fallback = 1) {
  if (typeof val === 'number' && Number.isFinite(val)) return (Math.floor(val) >>> 0) || 1;
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val);
    if (Number.isFinite(n)) return (Math.floor(n) >>> 0) || 1;
    let h = 2166136261;
    for (let i = 0; i < val.length; i++) {
      h ^= val.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  }
  return (fallback >>> 0) || 1;
}

function matKey(str) {
  if (typeof str !== 'string') return '';
  return str.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function matResolveMaterial(raw) {
  const k = matKey(raw);
  if (Object.prototype.hasOwnProperty.call(MATERIALS, k)) return k;
  if (Object.prototype.hasOwnProperty.call(MATERIAL_ALIASES, k)) return MATERIAL_ALIASES[k];
  return 'wood_solid';
}

// Adds a physically modeled Minnaert resonating bubble chirp into stereo buffers.
function matAddBubble(L, R, startIdx, sr, baseFreq, amp, pan, chirpAmt = 0.42, decayScale = 1.0) {
  const f0 = clamp(baseFreq, 120, Math.min(9500, sr * 0.4));
  // Smaller bubbles (higher freq) decay faster by viscous/radiation damping.
  const tau = clamp((0.036 / Math.pow(f0 / 1000, 0.62)) * decayScale, 0.004, 0.085);
  const durSamples = Math.min(L.length - startIdx, Math.ceil(tau * 7.0 * sr));
  if (durSamples <= 4 || startIdx < 0 || startIdx >= L.length) return;

  const [pL, pR] = equalPowerPan(pan);
  const invSr = 1 / sr;
  const attSamples = Math.max(2, Math.round(0.0012 * sr));
  let phase = 0;
  for (let i = 0; i < durSamples; i++) {
    const t = i * invSr;
    const attack = i < attSamples ? i / attSamples : 1;
    const env = attack * Math.exp(-t / tau);
    if (env < 1e-4 && i > attSamples) break;
    // Bubble pitch rises smoothly as it approaches the water surface.
    const instFreq = Math.min(sr * 0.44, f0 * (1 + chirpAmt * (1 - Math.exp(-t / (tau * 1.4)))));
    phase += instFreq * TAU * invSr;
    const s = Math.sin(phase) * env * amp;
    const idx = startIdx + i;
    L[idx] += s * pL;
    R[idx] += s * pR;
  }
}

// Soft peak control keeps every generator safely within [-0.98, 0.98] without hard clipping.
function matFinalizeStereo(L, R, targetMax = 0.92, targetMin = 0) {
  const n = Math.min(L.length, R.length);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const l = sanitizeSample(L[i]);
    const r = sanitizeSample(R[i]);
    L[i] = l; R[i] = r;
    const p = Math.max(Math.abs(l), Math.abs(r));
    if (p > peak) peak = p;
  }
  if (peak < 1e-9) return;

  let scale = 1;
  if (peak > targetMax) scale = targetMax / peak;
  else if (targetMin > 0 && peak < targetMin) scale = targetMin / peak;

  // Apply gentle 2 ms end fade to avoid edge clicks.
  const fade = Math.min(n >> 2, 96);
  for (let i = 0; i < n; i++) {
    let w = scale;
    if (i >= n - fade && fade > 1) {
      w *= (n - 1 - i) / (fade - 1);
    }
    L[i] = sanitizeSample(clamp(L[i] * w, -0.99, 0.99));
    R[i] = sanitizeSample(clamp(R[i] * w, -0.99, 0.99));
  }
}

// Core impact adder writing directly into destination stereo buffers at offset startIdx.
function matSynthesizeImpactInto(L, R, startIdx, sr, matName, opts, rng) {
  const mat = MATERIALS[matName] || MATERIALS.wood_solid;
  const force = matNum(opts.force, 0.8, 0.02, 1);
  const size = matNum(opts.size, 0.5, 0, 1);
  const hardness = matNum(opts.hardness, 0.6, 0, 1);
  const damping = matNum(opts.damping, 0.3, 0, 1);
  const ring = matNum(opts.ring, mat.ringDefault, 0, 1);
  const pan = matNum(opts.pan, 0, -1, 1);
  const ampScale = matNum(opts.ampScale, 1, 0, 2);

  const [pL, pR] = equalPowerPan(pan);
  const invSr = 1 / sr;
  // Small objects shift modal frequencies up and decay faster; large objects go deeper and longer.
  const sizeFreqMul = Math.pow(2, (0.5 - size) * 1.45) * rng.range(0.96, 1.04);
  const sizeDecayMul = Math.pow(2, (size - 0.5) * 0.85);
  const dampMul = clamp(1.35 - damping * 0.95, 0.22, 1.5);
  let baseDecay = clamp(mat.decay * sizeDecayMul * dampMul, 0.008, 3.2);
  if (opts.maxDecay !== undefined && Number.isFinite(opts.maxDecay)) {
    baseDecay = Math.min(baseDecay, Math.max(0.012, opts.maxDecay));
  }
  const ringLevel = (0.12 + 0.88 * ring) * (0.35 + 0.65 * force) * ampScale;

  // 1. Modal resonator bank (damped sinusoids weighted by striker hardness).
  const modeCount = mat.ratios.length;
  for (let m = 0; m < modeCount; m++) {
    const ratio = mat.ratios[m];
    const jitter = 1 + rng.nextBipolar() * 0.018;
    const freq = mat.baseFreq * ratio * sizeFreqMul * jitter;
    if (freq > sr * 0.44 || freq < 22) continue;

    // Soft strikers roll off upper modes (Hertzian contact time acts as lowpass).
    const hardWeight = Math.pow(ratio, -(1 - hardness) * 1.35);
    const modeAmp = mat.modeAmps[m] * hardWeight * ringLevel * 0.42;
    if (modeAmp < 1e-4) continue;

    const modeTau = clamp(baseDecay * Math.pow(mat.highDecayRatio, Math.log2(Math.max(1, ratio))), 0.004, 2.8);
    const stopIdx = Math.min(L.length - startIdx, Math.ceil(modeTau * 7.5 * sr));
    if (stopIdx <= 1) continue;

    const decayMul = Math.exp(-invSr / modeTau);
    const w = TAU * freq * invSr;
    const cosW = Math.cos(w);
    const sinW = Math.sin(w);
    const phi = rng.range(0, 0.4);
    let s = Math.sin(phi) * modeAmp;
    let c = Math.cos(phi) * modeAmp;
    // Slight stereo modal spread for metallic/wide bodies.
    const [mpL, mpR] = equalPowerPan(clamp(pan + rng.nextBipolar() * 0.14 * ring, -1, 1));
    const attN = Math.max(1, Math.round((0.0003 + (1 - hardness) * 0.0035) * sr));

    for (let i = 0; i < stopIdx; i++) {
      const att = i < attN ? i / attN : 1;
      const v = s * att;
      const idx = startIdx + i;
      L[idx] += v * mpL;
      R[idx] += v * mpR;
      const ns = (s * cosW + c * sinW) * decayMul;
      const nc = (c * cosW - s * sinW) * decayMul;
      s = ns; c = nc;
    }
  }

  // 2. Contact transient noise burst (colored & band-shaped by material and striker hardness).
  const noiseTau = clamp(mat.noiseDecay * (0.75 + size * 0.5) * clamp(1.2 - damping * 0.5, 0.45, 1.3), 0.006, 0.35);
  const noiseLen = Math.min(L.length - startIdx, Math.ceil(noiseTau * 7.0 * sr));
  if (noiseLen > 2 && mat.noiseAmount > 0.01) {
    const nGen = new NoiseGenerator(mat.noiseColor || 'white', rng.nextU32());
    const cutoff = clamp(mat.noiseFreq * (0.45 + hardness * 1.15) * Math.pow(2, (0.5 - size) * 0.45), 140, sr * 0.43);
    const filterMode = mat.noiseFreq > 3200 ? 'highpass' : mat.noiseFreq < 550 ? 'lowpass' : 'bandpass';
    const svf = new StateVariableFilter(filterMode, cutoff, clamp(mat.noiseQ || 0.25, 0.05, 0.72));
    const nGain = mat.noiseAmount * (0.35 + 0.65 * force) * (0.55 + 0.55 * hardness) * ampScale * 0.72;
    const attN = Math.max(1, Math.round((0.0004 + (1 - hardness) * 0.004) * sr));
    const stepDec = Math.exp(-invSr / noiseTau);
    let env = 1;

    for (let i = 0; i < noiseLen; i++) {
      const att = i < attN ? i / attN : 1;
      const raw = nGen.nextSample();
      const flt = svf.process(raw, sr);
      const v = flt * env * att * nGain;
      const idx = startIdx + i;
      L[idx] += v * pL;
      R[idx] += v * pR;
      env *= stepDec;
    }
  }

  // 3. Low-frequency impact body thump (pitch-dropping contact impulse).
  if (mat.bodyThump > 0.05) {
    const thumpTau = clamp(Math.min(baseDecay * 0.9, 0.032 * (0.7 + size * 0.7)), 0.007, 0.075);
    const thumpLen = Math.min(L.length - startIdx, Math.ceil(thumpTau * 6.5 * sr));
    const fStart = clamp((120 + hardness * 110) * Math.pow(2, (0.5 - size) * 0.5), 60, 420);
    const fEnd = clamp(fStart * 0.45, 38, 180);
    const tGain = mat.bodyThump * (0.3 + 0.7 * force) * ampScale * 0.55;
    let phase = 0;
    for (let i = 0; i < thumpLen; i++) {
      const t = i * invSr;
      const env = Math.exp(-t / thumpTau);
      const freq = fEnd + (fStart - fEnd) * Math.exp(-t / 0.008);
      phase += freq * TAU * invSr;
      const v = Math.sin(phase) * env * tGain;
      const idx = startIdx + i;
      L[idx] += v * pL;
      R[idx] += v * pR;
    }
  }

  // 4. Granular scatter / material-specific secondary physics (gravel, snow squeak, splash, squelch, creak).
  if (mat.grainCount > 0) {
    const count = Math.max(1, Math.round(mat.grainCount * (0.55 + 0.65 * force)));
    const spread = mat.grainSpread || 0.06;
    for (let g = 0; g < count; g++) {
      const gTime = rng.range(0.002, spread) * (0.7 + 0.5 * size);
      const gStart = startIdx + Math.round(gTime * sr);
      if (gStart >= L.length - 8) continue;
      const gPan = clamp(pan + rng.nextBipolar() * 0.35, -1, 1);

      if (mat.splashAmount) {
        matAddBubble(L, R, gStart, sr, rng.range(480, 2900), rng.range(0.10, 0.26) * force * ampScale, gPan, 0.48, 0.85);
      } else if (mat.squelchAmount) {
        matAddBubble(L, R, gStart, sr, rng.range(240, 1100), rng.range(0.12, 0.28) * force * ampScale, gPan, -0.25, 1.1);
      } else {
        const gTau = rng.range(0.003, 0.014);
        const gLen = Math.min(L.length - gStart, Math.ceil(gTau * 6 * sr));
        const gFreq = clamp(mat.noiseFreq * rng.range(0.6, 1.55), 400, sr * 0.42);
        const gSvf = new StateVariableFilter('bandpass', gFreq, rng.range(0.35, 0.72));
        const [gpL, gpR] = equalPowerPan(gPan);
        const gAmp = rng.range(0.14, 0.38) * force * ampScale;
        const gStep = Math.exp(-invSr / gTau);
        let gEnv = 1;
        for (let i = 0; i < gLen; i++) {
          const v = gSvf.process(rng.nextBipolar(), sr) * gEnv * gAmp;
          L[gStart + i] += v * gpL;
          R[gStart + i] += v * gpR;
          gEnv *= gStep;
        }
      }
    }
  }

  // Snow compression squeak (narrowband high-mid granular stick-slip).
  if (mat.squeakHz) {
    const sqLen = Math.min(L.length - startIdx, Math.round(0.065 * sr));
    const sqSvf = new StateVariableFilter('bandpass', mat.squeakHz * rng.range(0.88, 1.15), 0.78);
    const sqAmp = 0.28 * force * ampScale;
    for (let i = 0; i < sqLen; i++) {
      const u = i / Math.max(1, sqLen);
      const env = Math.sin(Math.PI * u) * Math.exp(-u * 1.8);
      const v = sqSvf.process(rng.nextBipolar(), sr) * env * sqAmp;
      L[startIdx + i] += v * pL;
      R[startIdx + i] += v * pR;
    }
  }

  // Subtle floorboard micro-creak when stepping on wood_floor.
  if (mat.creakAmount && rng.nextFloat() < 0.65) {
    const cStart = startIdx + Math.round(rng.range(0.018, 0.045) * sr);
    const cLen = Math.min(L.length - cStart, Math.round(0.07 * sr));
    if (cLen > 16) {
      const cFreq = rng.range(180, 420);
      const cSvf = new StateVariableFilter('bandpass', cFreq * 2.2, 0.74);
      const cAmp = mat.creakAmount * 0.26 * force * ampScale;
      let slipPhase = 0;
      for (let i = 0; i < cLen; i++) {
        const u = i / cLen;
        const rate = (35 + 65 * (1 - u)) * invSr;
        slipPhase += rate;
        let pulse = 0;
        if (slipPhase >= 1) {
          slipPhase -= 1;
          pulse = rng.range(0.6, 1.0);
        }
        const v = cSvf.process(pulse, sr) * Math.sin(Math.PI * u) * cAmp;
        L[cStart + i] += v * pL;
        R[cStart + i] += v * pR;
      }
    }
  }
}

// ============================================================================
// Public Material Generators
// ============================================================================

export function renderImpact(params = {}, sampleRate = 48000) {
  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const p = params && typeof params === 'object' ? params : {};
  const matName = matResolveMaterial(p.material ?? p.surface ?? 'wood_solid');
  const mat = MATERIALS[matName];
  const size = matNum(p.size, 0.5, 0, 1);
  const damping = matNum(p.damping, 0.3, 0, 1);
  const force = matNum(p.force, 0.8, 0.05, 1);
  const seed = matSeed(p.seed, 1);
  const rng = new XorShift32(seed ^ 0x243f6a88);

  const sizeDecayMul = Math.pow(2, (size - 0.5) * 0.85);
  const dampMul = clamp(1.35 - damping * 0.95, 0.22, 1.5);
  const estDecay = Math.max(mat.decay * sizeDecayMul * dampMul, mat.noiseDecay * (0.75 + size * 0.5));
  const spread = mat.grainSpread || 0;
  const dur = clamp(
    p.duration !== undefined ? matNum(p.duration, estDecay * 6, 0.04, 8) : Math.max(0.09, estDecay * 6.2 + spread + 0.04),
    0.05,
    6.0,
  );

  const len = Math.max(64, Math.round(dur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);

  matSynthesizeImpactInto(L, R, 0, sr, matName, { ...p, force, size, damping }, rng);
  // Keep every material peak cleanly within [0.08, 0.94] (scaled by force).
  const targetPeak = clamp(0.22 + 0.72 * force, 0.08, 0.94);
  matFinalizeStereo(L, R, targetPeak, Math.min(0.18, targetPeak * 0.5));
  return { left: L, right: R };
}

const MAT_SHOE_PROFILES = {
  barefoot: { hardness: 0.16, heelWeight: 0.70, toeRatio: 0.34, toeGapMs: 74, clickAmt: 0.04, slapAmt: 0.42 },
  sneaker:  { hardness: 0.44, heelWeight: 0.85, toeRatio: 0.36, toeGapMs: 82, clickAmt: 0.16, slapAmt: 0.34 },
  boot:     { hardness: 0.74, heelWeight: 1.00, toeRatio: 0.40, toeGapMs: 96, clickAmt: 0.48, slapAmt: 0.26 },
  heel:     { hardness: 0.94, heelWeight: 0.88, toeRatio: 0.32, toeGapMs: 68, clickAmt: 0.92, slapAmt: 0.12 },
  sandal:   { hardness: 0.52, heelWeight: 0.76, toeRatio: 0.38, toeGapMs: 78, clickAmt: 0.26, slapAmt: 0.68 },
};

export function renderFootsteps(params = {}, sampleRate = 48000) {
  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const p = params && typeof params === 'object' ? params : {};
  const surface = matResolveMaterial(p.surface ?? p.material ?? 'concrete');
  const shoeKey = matKey(p.shoe ?? 'sneaker');
  const shoe = Object.hasOwn(MAT_SHOE_PROFILES, shoeKey) ? MAT_SHOE_PROFILES[shoeKey] : MAT_SHOE_PROFILES.sneaker;

  let pace = 1.85;
  let paceEnergy = 1.0;
  let paceGapMul = 1.0;
  if (typeof p.pace === 'string') {
    const pk = matKey(p.pace);
    if (pk === 'run' || pk === 'sprint' || pk === 'jog') {
      pace = pk === 'sprint' ? 3.8 : 3.1;
      paceEnergy = 1.2;
      paceGapMul = 0.76;
    } else if (pk === 'sneak' || pk === 'creep' || pk === 'slow') {
      pace = 1.15;
      paceEnergy = 0.58;
      paceGapMul = 1.24;
    } else {
      pace = 1.85;
    }
  } else if (p.pace !== undefined) {
    pace = matNum(p.pace, 1.85, 0.4, 5.5);
    paceEnergy = clamp(0.65 + (pace - 1) * 0.22, 0.5, 1.25);
    paceGapMul = clamp(1.25 - pace * 0.14, 0.68, 1.25);
  }

  const weight = matNum(p.weight, 0.65, 0.1, 1);
  const wetness = matNum(p.wetness, 0, 0, 1);
  const basePan = matNum(p.pan, 0, -1, 1);
  const travel = matNum(p.travel, 0, -1, 1);
  const seed = matSeed(p.seed, 1);
  const rng = new XorShift32(seed ^ 0x6a09e667);

  let count;
  if (p.count !== undefined && p.count !== null) {
    count = Math.round(matNum(p.count, 4, 1, 128));
  } else if (p.duration !== undefined && p.duration !== null) {
    const reqDur = matNum(p.duration, 2.5, 0.25, 60);
    count = clamp(Math.max(1, Math.floor(reqDur * pace)), 1, 128);
  } else {
    count = 4;
  }

  const stepInterval = 1 / pace;
  const mat = MATERIALS[surface];
  const tailPad = clamp(Math.max(0.32, mat.decay * 1.4 + wetness * 0.2), 0.3, 1.4);
  const computedDur = (count - 1) * stepInterval + 0.04 + tailPad;
  const totalDur = p.duration !== undefined && p.count === undefined
    ? clamp(matNum(p.duration, computedDur, 0.25, 60), 0.25, 60)
    : clamp(computedDur, 0.3, 60);

  const len = Math.max(256, Math.round(totalDur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const invSr = 1 / sr;

  for (let s = 0; s < count; s++) {
    // Organic timing jitter bounded so step spacing stays rhythmic and non-overlapping.
    const jitter = s === 0 ? 0 : rng.nextBipolar() * Math.min(0.024, stepInterval * 0.06);
    const tStep = Math.max(0.01, 0.02 + s * stepInterval + jitter);
    const heelIdx = Math.round(tStep * sr);
    if (heelIdx >= len - 16) break;

    const u = count > 1 ? s / (count - 1) : 0.5;
    // Left/right foot alternation + smooth travel across stereo field.
    const footSide = (s % 2 === 0 ? -1 : 1) * 0.08;
    const stepPan = clamp(basePan + travel * (u - 0.5) * 1.6 + footSide, -1, 1);
    const stepLevel = clamp((0.86 + rng.nextFloat() * 0.24) * (s % 2 === 0 ? 1.0 : 0.94), 0.5, 1.25);
    const stepForce = clamp(weight * paceEnergy * shoe.heelWeight * stepLevel, 0.15, 1.0);

    // 1. Heel strike: shoe contact naturally damps ringing surfaces so each step has a crisp transient decay.
    const heelDamp = surface.startsWith('metal') ? 0.78 : 0.52;
    const heelRing = surface.startsWith('metal') ? Math.min(mat.ringDefault, 0.50) : mat.ringDefault;
    const stepMaxDecay = Math.min(0.068, stepInterval * 0.22);
    matSynthesizeImpactInto(L, R, heelIdx, sr, surface, {
      force: stepForce,
      size: clamp(0.42 + weight * 0.30 + rng.nextBipolar() * 0.05, 0.1, 0.95),
      hardness: clamp(shoe.hardness + rng.nextBipolar() * 0.04, 0.05, 1.0),
      damping: heelDamp,
      ring: heelRing,
      maxDecay: stepMaxDecay,
      pan: stepPan,
      ampScale: 1.0,
    }, rng);

    // Sharp heel click for dress heels / boots on hard surfaces.
    if (shoe.clickAmt > 0.2 && !['carpet', 'snow', 'sand', 'grass', 'mud', 'water_shallow'].includes(surface)) {
      const clickLen = Math.min(len - heelIdx, Math.round(0.014 * sr));
      const cSvf = new StateVariableFilter('bandpass', shoeKey === 'heel' ? 3800 * rng.range(0.92, 1.08) : 2100, 0.55);
      const [cpL, cpR] = equalPowerPan(stepPan);
      const cAmp = shoe.clickAmt * stepForce * 0.72;
      for (let i = 0; i < clickLen; i++) {
        const env = Math.exp(-(i * invSr) / 0.0028);
        const v = cSvf.process(rng.nextBipolar(), sr) * env * cAmp;
        L[heelIdx + i] += v * cpL;
        R[heelIdx + i] += v * cpR;
      }
    }

    // 2. Mid-foot roll + Toe roll (60-115 ms after heel) completes the natural two-contact footstep.
    const toeDelaySec = clamp(shoe.toeGapMs * 0.001 * paceGapMul * rng.range(0.9, 1.1), 0.06, Math.min(0.118, stepInterval * 0.34));
    const toeIdx = heelIdx + Math.round(toeDelaySec * sr);

    // Subtle mid-sole transfer friction bridges heel to toe without masking heel transient decay.
    const bridgeLen = Math.min(len - heelIdx, Math.round((toeDelaySec + 0.02) * sr));
    if (bridgeLen > 16) {
      const brSvf = new StateVariableFilter('bandpass', clamp(mat.noiseFreq * 0.72, 260, 4200), 0.25);
      const [bpL, bpR] = equalPowerPan(stepPan);
      const brAmp = 0.065 * stepForce;
      for (let i = 0; i < bridgeLen; i++) {
        const bu = i / bridgeLen;
        const env = Math.sin(Math.PI * bu) * (1 - 0.35 * bu);
        const v = brSvf.process(rng.nextBipolar(), sr) * env * brAmp;
        L[heelIdx + i] += v * bpL;
        R[heelIdx + i] += v * bpR;
      }
    }

    // Toe plant / push-off contact: scaled gently relative to heel so each step reads as one rhythmic onset.
    if (toeIdx < len - 16) {
      matSynthesizeImpactInto(L, R, toeIdx, sr, surface, {
        force: stepForce * shoe.toeRatio,
        size: clamp(0.4 + weight * 0.25, 0.1, 0.9),
        hardness: clamp(shoe.hardness * (shoeKey === 'heel' ? 0.55 : 0.75), 0.05, 0.95),
        damping: clamp(heelDamp + 0.18, 0.2, 0.92),
        ring: heelRing * 0.4,
        maxDecay: stepMaxDecay * 0.65,
        pan: stepPan,
        ampScale: 0.32,
      }, rng);

      // Sandal slap / grass swish push-off nuance.
      if (shoe.slapAmt > 0.35) {
        const slLen = Math.min(len - toeIdx, Math.round(0.025 * sr));
        const slSvf = new StateVariableFilter('bandpass', 1600, 0.32);
        const [spL, spR] = equalPowerPan(stepPan);
        const slAmp = shoe.slapAmt * stepForce * 0.24;
        for (let i = 0; i < slLen; i++) {
          const v = slSvf.process(rng.nextBipolar(), sr) * Math.exp(-(i * invSr) / 0.006) * slAmp;
          L[toeIdx + i] += v * spL;
          R[toeIdx + i] += v * spR;
        }
      }
    }

    // 3. Wetness layer: splash spray, squelch sweep, and rising Minnaert water droplets.
    if (wetness > 0.02) {
      const splashLen = Math.min(len - heelIdx, Math.round((0.065 + wetness * 0.085) * sr));
      const spSvf = new StateVariableFilter('bandpass', 1800 + wetness * 2200, 0.28);
      const [wpL, wpR] = equalPowerPan(stepPan);
      const spAmp = wetness * stepForce * 0.58;
      for (let i = 0; i < splashLen; i++) {
        const t = i * invSr;
        const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / (0.024 + wetness * 0.032));
        const v = spSvf.process(rng.nextBipolar(), sr) * env * spAmp;
        L[heelIdx + i] += v * wpL;
        R[heelIdx + i] += v * wpR;
      }
      // Rising-pitch puddle droplets & wet heel-lift squelch bubbles.
      const dropCount = Math.max(2, Math.round(2 + wetness * 7));
      for (let d = 0; d < dropCount; d++) {
        const dOff = Math.round(rng.range(0.006, 0.075 + wetness * 0.05) * sr);
        const dStart = heelIdx + dOff;
        if (dStart < len - 16) {
          const fDrop = rng.range(550, 3400);
          const dPan = clamp(stepPan + rng.nextBipolar() * 0.28, -1, 1);
          matAddBubble(L, R, dStart, sr, fDrop, wetness * stepForce * rng.range(0.08, 0.22), dPan, 0.45, 0.75);
        }
      }
    }
  }

  matFinalizeStereo(L, R, 0.92, 0.20);
  return { left: L, right: R };
}

export function renderLiquid(params = {}, sampleRate = 48000) {
  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const p = params && typeof params === 'object' ? params : {};
  const rawKind = matKey(p.kind ?? 'drip');
  const validKinds = ['drip', 'drops', 'pour', 'splash', 'bubbles', 'stream', 'rain', 'boil', 'gulp'];
  const kind = validKinds.includes(rawKind) ? rawKind : 'drip';

  const intensity = matNum(p.intensity, 0.7, 0.05, 1);
  const size = matNum(p.size, 0.5, 0, 1);
  const pan = matNum(p.pan, 0, -1, 1);
  const seed = matSeed(p.seed, 1);
  const rng = new XorShift32(seed ^ 0xbb67ae85);

  const defaultDur = kind === 'drip' ? 0.28 : kind === 'splash' ? 0.85 : kind === 'gulp' ? 0.9 : 2.0;
  const dur = clamp(matNum(p.duration, defaultDur, 0.08, 20), 0.08, 20);
  const len = Math.max(128, Math.round(dur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const invSr = 1 / sr;
  const [pL, pR] = equalPowerPan(pan);
  // Larger size lowers bubble pitch (f ~ 3 / radius).
  const sizePitchMul = Math.pow(2, (0.5 - size) * 1.4);

  if (kind === 'drip') {
    // Crisp surface entry micro-click + clear rising Minnaert bubble plip. A drip given a longer duration keeps
    // dripping, slowly and unevenly, like a leak in a cave ({type: "drip", duration: 4} is several drops, not one).
    const starts = [0];
    if (dur > 0.6) {
      let t = rng.range(0.45, 1.1);
      while (t < dur - 0.25 && starts.length < 64) { starts.push(t); t += rng.range(0.45, 1.3); }
    }
    const basePitch = rng.range(0.9, 1.12);
    for (const t0 of starts) {
      const at = Math.round(t0 * sr);
      const clickLen = Math.min(len - at, Math.round(0.004 * sr));
      const cSvf = new StateVariableFilter('highpass', 3200, 0.3);
      const amp = t0 === 0 ? 1 : rng.range(0.6, 1);
      for (let i = 0; i < clickLen; i++) {
        const v = cSvf.process(rng.nextBipolar(), sr) * Math.exp(-(i * invSr) / 0.0012) * 0.28 * intensity * amp;
        L[at + i] += v * pL; R[at + i] += v * pR;
      }
      const bFreq = clamp(1280 * sizePitchMul * basePitch * (t0 === 0 ? 1 : rng.range(0.94, 1.06)), 260, 4800);
      matAddBubble(L, R, at + Math.round(0.002 * sr), sr, bFreq, 0.85 * intensity * amp, pan, 0.58, 1.15);
    }
  } else if (kind === 'drops') {
    const rate = 2.5 + intensity * 7.5;
    const count = clamp(Math.round(dur * rate), 2, 180);
    for (let d = 0; d < count; d++) {
      const t = rng.range(0.01, Math.max(0.02, dur - 0.06));
      const idx = Math.round(t * sr);
      const dPan = clamp(pan + rng.nextBipolar() * 0.65, -1, 1);
      const f = clamp(rng.range(620, 2900) * sizePitchMul, 240, 6200);
      matAddBubble(L, R, idx, sr, f, rng.range(0.28, 0.85) * intensity, dPan, rng.range(0.35, 0.68), rng.range(0.7, 1.2));
    }
  } else if (kind === 'pour') {
    // Turbulent pouring stream + rising-pitch bubbles simulating a filling container.
    const nGen = new NoiseGenerator('pink', rng.nextU32());
    const svfA = new StateVariableFilter('bandpass', 1450 * Math.pow(sizePitchMul, 0.4), 0.35);
    const svfB = new StateVariableFilter('highpass', 3200, 0.2);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 14) * Math.min(1, (1 - u) * 12);
      const raw = nGen.nextSample();
      const body = svfA.processModulated(raw, clamp((900 + u * 950) * Math.pow(sizePitchMul, 0.4), 300, 6000), 0.4, sr);
      const fizz = svfB.process(raw, sr) * 0.35;
      const v = (body * 0.65 + fizz) * env * intensity * 0.48;
      L[i] += v * pL; R[i] += v * pR;
    }
    const bubCount = clamp(Math.round(dur * (28 + intensity * 65)), 8, 500);
    for (let b = 0; b < bubCount; b++) {
      const u = rng.range(0.02, 0.94);
      const idx = Math.round(u * (len - 32));
      const fillLift = 1 + u * 0.75; // Vessel pitch climbs as it fills
      const f = clamp(rng.range(420, 2400) * sizePitchMul * fillLift, 200, 6800);
      const bPan = clamp(pan + rng.nextBipolar() * 0.25, -1, 1);
      matAddBubble(L, R, idx, sr, f, rng.range(0.10, 0.34) * intensity, bPan, rng.range(0.35, 0.65), 0.75);
    }
  } else if (kind === 'splash') {
    // Low plunge thump + bright broadband water spray + cascading droplets.
    const nGen = new NoiseGenerator('white', rng.nextU32());
    const sprayFlt = new StateVariableFilter('bandpass', 2200, 0.22);
    const lowFlt = new StateVariableFilter('lowpass', 420, 0.3);
    for (let i = 0; i < len; i++) {
      const t = i * invSr;
      const raw = nGen.nextSample();
      const plunge = lowFlt.process(raw, sr) * Math.exp(-t / (0.045 + size * 0.045)) * 0.85;
      const sprayEnv = (1 - Math.exp(-t / 0.008)) * Math.exp(-t / (0.11 + intensity * 0.14));
      const spray = sprayFlt.processModulated(raw, clamp(3400 - t * 2400, 750, 5000), 0.24, sr) * sprayEnv * 0.9;
      const v = (plunge + spray) * intensity * 0.68;
      L[i] += v * pL; R[i] += v * pR;
    }
    const dropCount = clamp(Math.round(14 + intensity * 34), 8, 120);
    for (let d = 0; d < dropCount; d++) {
      const t = Math.pow(rng.nextFloat(), 1.5) * Math.min(dur - 0.04, 0.65);
      const idx = Math.round((0.015 + t) * sr);
      const f = clamp(rng.range(360, 3200) * sizePitchMul, 180, 7000);
      const dPan = clamp(pan + rng.nextBipolar() * 0.6, -1, 1);
      matAddBubble(L, R, idx, sr, f, rng.range(0.12, 0.38) * intensity * Math.exp(-t * 2.5), dPan, 0.5, 0.9);
    }
  } else if (kind === 'bubbles') {
    // Submerged resonant rising bubbles over muffled low underwater motion.
    const nGen = new NoiseGenerator('brown', rng.nextU32());
    const subFlt = new StateVariableFilter('lowpass', 380, 0.25);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 16) * Math.min(1, (1 - u) * 16);
      const v = subFlt.process(nGen.nextSample(), sr) * env * 0.22 * intensity;
      L[i] += v * pL; R[i] += v * pR;
    }
    const count = clamp(Math.round(dur * (10 + intensity * 28)), 4, 300);
    for (let b = 0; b < count; b++) {
      const idx = Math.round(rng.range(0.01, Math.max(0.02, dur - 0.06)) * sr);
      const f = clamp(rng.range(220, 1250) * sizePitchMul, 140, 3600);
      const bPan = clamp(pan + rng.nextBipolar() * 0.5, -1, 1);
      matAddBubble(L, R, idx, sr, f, rng.range(0.18, 0.55) * intensity, bPan, rng.range(0.32, 0.62), rng.range(0.9, 1.4));
    }
  } else if (kind === 'stream') {
    // Babbling brook: slowly modulated turbulent stereo water bed + sparkle bubbles.
    const nL = new NoiseGenerator('pink', rng.nextU32());
    const nR = new NoiseGenerator('pink', rng.nextU32());
    const svfL = new StateVariableFilter('bandpass', 1200, 0.22);
    const svfR = new StateVariableFilter('bandpass', 1350, 0.22);
    for (let i = 0; i < len; i++) {
      const t = i * invSr;
      const u = i / len;
      const env = Math.min(1, u * 16) * Math.min(1, (1 - u) * 16);
      const modL = 0.72 + 0.28 * Math.sin(TAU * 0.7 * t) * Math.cos(TAU * 1.9 * t);
      const modR = 0.72 + 0.28 * Math.sin(TAU * 0.85 * t + 1.4) * Math.cos(TAU * 1.6 * t);
      L[i] += svfL.processModulated(nL.nextSample(), 900 + 600 * modL, 0.25, sr) * modL * env * intensity * 0.52;
      R[i] += svfR.processModulated(nR.nextSample(), 980 + 600 * modR, 0.25, sr) * modR * env * intensity * 0.52;
    }
    const count = clamp(Math.round(dur * (16 + intensity * 36)), 6, 360);
    for (let b = 0; b < count; b++) {
      const idx = Math.round(rng.range(0.01, Math.max(0.02, dur - 0.05)) * sr);
      const f = clamp(rng.range(520, 3200) * sizePitchMul, 240, 6800);
      const bPan = clamp(pan + rng.nextBipolar() * 0.85, -1, 1);
      matAddBubble(L, R, idx, sr, f, rng.range(0.06, 0.20) * intensity, bPan, 0.42, 0.7);
    }
  } else if (kind === 'rain') {
    // Stereo rain-sheet noise bed + dense stochastic pitter-patter drop hits.
    const nL = new NoiseGenerator('pink', rng.nextU32());
    const nR = new NoiseGenerator('pink', rng.nextU32());
    const bedL = new StateVariableFilter('bandpass', 2400, 0.16);
    const bedR = new StateVariableFilter('bandpass', 2550, 0.16);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 14) * Math.min(1, (1 - u) * 14);
      L[i] += bedL.process(nL.nextSample(), sr) * env * intensity * 0.44;
      R[i] += bedR.process(nR.nextSample(), sr) * env * intensity * 0.44;
    }
    const dropCount = clamp(Math.round(dur * (35 + intensity * 120)), 12, 800);
    for (let d = 0; d < dropCount; d++) {
      const idx = Math.round(rng.range(0.005, Math.max(0.01, dur - 0.03)) * sr);
      const dPan = clamp(pan + rng.nextBipolar() * 0.9, -1, 1);
      const [dpL, dpR] = equalPowerPan(dPan);
      const amp = rng.range(0.07, 0.24) * intensity;
      if (rng.nextFloat() < 0.35) {
        matAddBubble(L, R, idx, sr, clamp(rng.range(1200, 4800) * sizePitchMul, 500, 8200), amp, dPan, 0.38, 0.45);
      } else {
        const hitLen = Math.min(len - idx, Math.round(0.008 * sr));
        const hSvf = new StateVariableFilter('highpass', rng.range(2600, 6200), 0.25);
        for (let i = 0; i < hitLen; i++) {
          const v = hSvf.process(rng.nextBipolar(), sr) * Math.exp(-(i * invSr) / 0.0022) * amp;
          L[idx + i] += v * dpL; R[idx + i] += v * dpR;
        }
      }
    }
  } else if (kind === 'boil') {
    // Boiling liquid: low turbulent rumble + steam hiss + rapid popping bubbles.
    const nGen = new NoiseGenerator('pink', rng.nextU32());
    const rumFlt = new StateVariableFilter('lowpass', 480, 0.35);
    const stmFlt = new StateVariableFilter('highpass', 3600, 0.2);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 14) * Math.min(1, (1 - u) * 14);
      const raw = nGen.nextSample();
      const v = (rumFlt.process(raw, sr) * 0.55 + stmFlt.process(raw, sr) * 0.26) * env * intensity;
      L[i] += v * pL; R[i] += v * pR;
    }
    const bubCount = clamp(Math.round(dur * (22 + intensity * 58)), 8, 500);
    for (let b = 0; b < bubCount; b++) {
      const idx = Math.round(rng.range(0.01, Math.max(0.02, dur - 0.05)) * sr);
      const f = clamp(rng.range(200, 1750) * sizePitchMul, 140, 4800);
      const bPan = clamp(pan + rng.nextBipolar() * 0.45, -1, 1);
      matAddBubble(L, R, idx, sr, f, rng.range(0.14, 0.44) * intensity, bPan, rng.range(0.28, 0.60), rng.range(0.6, 1.0));
    }
  } else {
    // 'gulp': rhythmic bottle/throat glug pulses with hollow rising cavity resonance.
    const glugCount = clamp(Math.round(dur * (2.6 + intensity * 1.4)), 1, 12);
    const gap = dur / Math.max(1, glugCount);
    for (let g = 0; g < glugCount; g++) {
      const gStart = Math.round((g * gap + 0.015) * sr);
      if (gStart >= len - 32) break;
      const gLen = Math.min(len - gStart, Math.round(Math.min(gap * 0.78, 0.22) * sr));
      const f0 = clamp(155 * sizePitchMul * rng.range(0.92, 1.08), 85, 420);
      let phase = 0;
      const wetSvf = new StateVariableFilter('bandpass', f0 * 3.2, 0.65);
      for (let i = 0; i < gLen; i++) {
        const u = i / gLen;
        const env = Math.sin(Math.PI * Math.pow(u, 0.75)) * Math.exp(-u * 1.4);
        const freq = f0 * (1 + 1.15 * Math.pow(u, 1.4));
        phase += freq * TAU * invSr;
        const tone = Math.sin(phase) * 0.72 + Math.sin(phase * 2) * 0.22;
        const wet = wetSvf.process(rng.nextBipolar(), sr) * 0.35;
        const v = (tone + wet) * env * intensity * 0.75;
        L[gStart + i] += v * pL; R[gStart + i] += v * pR;
      }
      matAddBubble(L, R, gStart + Math.round(gLen * 0.55), sr, f0 * 3.4, 0.28 * intensity, pan, 0.45, 0.7);
    }
  }

  matFinalizeStereo(L, R, 0.92, 0.16);
  return { left: L, right: R };
}

export function renderFriction(params = {}, sampleRate = 48000) {
  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const p = params && typeof params === 'object' ? params : {};
  const rawKind = matKey(p.kind ?? 'scrape');
  const validKinds = ['scrape', 'slide', 'creak', 'squeak', 'rub', 'zipper', 'tear'];
  const kind = validKinds.includes(rawKind) ? rawKind : 'scrape';

  const defaultMat = kind === 'creak' ? 'wood_floor' : kind === 'squeak' ? 'rubber' : kind === 'zipper' ? 'metal_can' : kind === 'tear' ? 'paper' : 'wood_solid';
  const matName = matResolveMaterial(p.material ?? p.surface ?? defaultMat);
  const mat = MATERIALS[matName];

  const speed = matNum(p.speed, 0.5, 0.05, 1);
  const pressure = matNum(p.pressure, 0.65, 0.05, 1);
  const pan = matNum(p.pan, 0, -1, 1);
  const seed = matSeed(p.seed, 1);
  const rng = new XorShift32(seed ^ 0x3c6ef372);

  const defaultDur = kind === 'tear' ? 0.55 : kind === 'zipper' ? 0.65 : kind === 'squeak' ? 0.42 : 1.1;
  const dur = clamp(matNum(p.duration, defaultDur, 0.08, 12), 0.08, 12);
  const len = Math.max(128, Math.round(dur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const invSr = 1 / sr;
  const [pL, pR] = equalPowerPan(pan);

  if (kind === 'creak') {
    // Stick-slip door/floorboard creak: irregular tension-release impulse train exciting wood/metal body modes.
    const modes = [
      new StateVariableFilter('bandpass', clamp(mat.baseFreq * 1.6, 160, 1800), 0.88),
      new StateVariableFilter('bandpass', clamp(mat.baseFreq * 2.9, 320, 3400), 0.86),
      new StateVariableFilter('bandpass', clamp(mat.baseFreq * 4.7, 540, 5200), 0.80),
    ];
    let slipAccum = 0;
    const baseRate = 18 + speed * 85;
    let wobblePhase = rng.range(0, TAU);
    let wobblePhase2 = rng.range(0, TAU);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 18) * Math.min(1, (1 - u) * 14);
      // Organic door-swing speed arc: accelerates in the middle then stalls into distinct slow clicks at the end.
      const arc = 0.45 + 0.95 * Math.sin(Math.PI * Math.pow(u, 0.8));
      wobblePhase += (2.4 + speed * 2.5) * TAU * invSr;
      wobblePhase2 += 6.1 * TAU * invSr;
      const mod = 1 + 0.28 * Math.sin(wobblePhase) + 0.14 * Math.sin(wobblePhase2);
      const instRate = clamp(baseRate * arc * mod * (0.7 + 0.5 * pressure), 9, 260);

      slipAccum += instRate * invSr;
      let exc = rng.nextBipolar() * 0.035 * speed;
      if (slipAccum >= 1) {
        slipAccum -= 1;
        // Sharp stick-slip snap pulse excites the resonant modes.
        exc += (0.8 + 0.4 * rng.nextFloat()) * (0.4 + 0.6 * pressure);
      }
      const sig = modes[0].process(exc, sr) * 0.55 + modes[1].process(exc, sr) * 0.35 + modes[2].process(exc, sr) * 0.22;
      const v = Math.tanh(sig * 2.2) * env * 0.85;
      L[i] += v * pL; R[i] += v * pR;
    }
  } else if (kind === 'squeak') {
    // High-frequency stick-slip squeak (rubber on tile, rusty hinge, wet glass).
    const fBase = clamp(1500 + speed * 2100 + pressure * 750, 900, 5600);
    const resFlt = new StateVariableFilter('bandpass', fBase, 0.82);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(Math.PI * Math.pow(u, 0.7)) * Math.exp(-u * 0.5);
      const pitchArc = 1 + 0.22 * Math.sin(Math.PI * u) - 0.14 * u + 0.03 * Math.sin(TAU * 28 * i * invSr);
      const freq = clamp(fBase * pitchArc, 600, sr * 0.42);
      phase += freq * TAU * invSr;
      // Rich stick-slip saw-sine hybrid + frictional grit.
      const harmonic = Math.sin(phase) * 0.65 + Math.sin(phase * 2) * 0.25 + Math.sin(phase * 3) * 0.10;
      const grit = resFlt.processModulated(rng.nextBipolar(), freq, 0.78, sr) * 0.35;
      const v = (harmonic + grit) * env * (0.4 + 0.6 * pressure) * 0.78;
      L[i] += v * pL; R[i] += v * pR;
    }
  } else if (kind === 'scrape') {
    // Coarse rough scraping: textured noise through material's modal resonances + micro-grit catches.
    const nGen = new NoiseGenerator(mat.noiseColor || 'white', rng.nextU32());
    const f1 = clamp(mat.baseFreq * 1.4, 140, 4500);
    const f2 = clamp(mat.noiseFreq * (0.65 + speed * 0.75), 500, sr * 0.42);
    const svf1 = new StateVariableFilter('bandpass', f1, 0.68);
    const svf2 = new StateVariableFilter('bandpass', f2, 0.42);
    let gritPhase = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 16) * Math.min(1, (1 - u) * 14);
      gritPhase += (45 + speed * 140 + 30 * Math.sin(u * 17)) * invSr;
      let catchPulse = 0;
      if (gritPhase >= 1) {
        gritPhase -= 1;
        catchPulse = rng.nextBipolar() * 0.9 * pressure;
      }
      const raw = nGen.nextSample() * (0.55 + 0.45 * pressure) + catchPulse;
      const v = (svf1.process(raw, sr) * 0.48 + svf2.process(raw, sr) * 0.68) * env * (0.45 + 0.55 * speed) * 0.85;
      L[i] += v * pL; R[i] += v * pR;
    }
  } else if (kind === 'slide') {
    // Smooth continuous surface glide with velocity-tracked filter cutoff.
    const nGen = new NoiseGenerator('pink', rng.nextU32());
    const svf = new StateVariableFilter('bandpass', clamp(mat.noiseFreq * 0.8, 350, 6000), 0.34);
    const body = new StateVariableFilter('bandpass', clamp(mat.baseFreq * 1.2, 120, 2200), 0.52);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const vel = Math.sin(Math.PI * Math.pow(u, 0.85));
      const fc = clamp(mat.noiseFreq * (0.4 + 0.95 * speed * (0.5 + 0.5 * vel)), 260, sr * 0.42);
      const raw = nGen.nextSample();
      const v = (svf.processModulated(raw, fc, 0.34, sr) * 0.72 + body.process(raw, sr) * 0.32) * vel * (0.4 + 0.6 * pressure) * 0.82;
      L[i] += v * pL; R[i] += v * pR;
    }
  } else if (kind === 'rub') {
    // Soft periodic back-and-forth rubbing gesture.
    const nGen = new NoiseGenerator('pink', rng.nextU32());
    const svf = new StateVariableFilter('bandpass', clamp(mat.noiseFreq * 0.65, 320, 4200), 0.28);
    const strokes = Math.max(1, Math.round(dur * (1.2 + speed * 2.8)));
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 14) * Math.min(1, (1 - u) * 14);
      const stroke = Math.abs(Math.sin(Math.PI * strokes * u));
      const fc = clamp(mat.noiseFreq * (0.35 + 0.65 * stroke * (0.5 + 0.5 * speed)), 240, 6500);
      const v = svf.processModulated(nGen.nextSample(), fc, 0.28, sr) * (0.15 + 0.85 * stroke) * env * (0.4 + 0.6 * pressure) * 0.82;
      L[i] += v * pL; R[i] += v * pR;
    }
  } else if (kind === 'zipper') {
    // Rapid metallic tooth clicks sweeping in rate + fabric slide bed.
    const toothSvf = new StateVariableFilter('bandpass', 4800, 0.72);
    const clothSvf = new StateVariableFilter('bandpass', 2100, 0.28);
    let toothPhase = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 20) * Math.min(1, (1 - u) * 18);
      // Slight pitch/speed rise mimics pulling a zipper smoothly.
      const toothRate = (55 + speed * 145) * (0.75 + 0.55 * Math.sin(Math.PI * u));
      toothPhase += toothRate * invSr;
      let click = 0;
      if (toothPhase >= 1) {
        toothPhase -= 1;
        click = rng.range(0.7, 1.0);
      }
      const metal = toothSvf.processModulated(click, 4200 + toothRate * 14, 0.74, sr);
      const cloth = clothSvf.process(rng.nextBipolar(), sr) * 0.18;
      const v = (metal * 1.4 + cloth) * env * (0.45 + 0.55 * pressure) * 0.82;
      L[i] += v * pL; R[i] += v * pR;
    }
  } else {
    // 'tear': jagged stochastic fiber-ripping snaps + bright ragged paper/cloth burst.
    const ripSvf = new StateVariableFilter('highpass', clamp(mat.noiseFreq * 0.75, 1600, 6200), 0.32);
    const midSvf = new StateVariableFilter('bandpass', clamp(mat.noiseFreq * 0.45, 700, 3200), 0.42);
    let ripProb = (260 + speed * 420) * invSr;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u * 24) * Math.min(1, (1 - u) * 16) * (0.65 + 0.5 * u);
      const burst = rng.nextFloat() < ripProb * (0.7 + 0.8 * u) ? rng.nextBipolar() * 2.6 : 0;
      const raw = rng.nextBipolar() * (0.45 + 0.45 * pressure) + burst;
      const v = (ripSvf.process(raw, sr) * 0.65 + midSvf.process(raw, sr) * 0.45) * env * 0.78;
      L[i] += v * pL; R[i] += v * pR;
    }
  }

  matFinalizeStereo(L, R, 0.92, 0.16);
  return { left: L, right: R };
}

// Single dispatcher for render.js material layers.
export function renderMaterialLayer(layer, sampleRate = 48000) {
  if (!layer || typeof layer !== 'object') return null;
  const type = matKey(layer.type);
  if (type === 'impact') {
    const merged = layer.impact && typeof layer.impact === 'object' ? { ...layer, ...layer.impact } : layer;
    return renderImpact(merged, sampleRate);
  }
  if (type === 'footsteps' || type === 'footstep') {
    const merged = layer.footsteps && typeof layer.footsteps === 'object' ? { ...layer, ...layer.footsteps } : layer;
    return renderFootsteps(merged, sampleRate);
  }
  if (type === 'liquid') {
    const merged = layer.liquid && typeof layer.liquid === 'object' ? { ...layer, ...layer.liquid } : layer;
    return renderLiquid(merged, sampleRate);
  }
  if (type === 'friction') {
    const merged = layer.friction && typeof layer.friction === 'object' ? { ...layer, ...layer.friction } : layer;
    return renderFriction(merged, sampleRate);
  }
  return null;
}

// ============================================================================
// Sonic Characters (Reusable Effect Chains using render.js + space.js effects)
// ============================================================================

export const CHARACTERS = {
  wet: {
    description: 'Slick, humid, dripping wet coloration with bright tight reflections and subtle liquid shimmer',
    effects: [
      { type: 'flanger', rate: 1.4, depth_ms: 1.8, delay_ms: 2.2, feedback: 0.35, mix: 0.25 },
      { type: 'eq', low: -2, mid: 3, high: -1, mid_freq: 2200 },
      { type: 'space', kind: 'bathroom', mix: 0.38, decay: 0.55, brightness: 0.78 },
    ],
  },
  dry: {
    description: 'Close, dead, tightly controlled studio sound with clean low-cut and subtle leveling',
    effects: [
      { type: 'filter', mode: 'highpass', cutoff: 70, q: 0.707, mix: 1 },
      { type: 'compressor', threshold_db: -14, ratio: 2.5, attack_ms: 6, release_ms: 70, mix: 0.7 },
    ],
  },
  underwater: {
    description: 'Deep submerged sound muffled below ~500 Hz with slow fluid wobble and dark ambient wash',
    effects: [
      { type: 'filter', mode: 'lowpass', cutoff: 500, q: 1.4, mix: 1 },
      { type: 'chorus', rate: 0.65, depth_ms: 4.5, delay_ms: 14, feedback: 0.22, mix: 0.45 },
      { type: 'space', kind: 'cave', mix: 0.32, damping: 0.9, brightness: 0.15, decay: 1.4 },
    ],
  },
  muffled: {
    description: 'Heard from behind a wall or closed door with steep high rolloff and subtle room leakage',
    effects: [
      { type: 'filter', mode: 'lowpass', cutoff: 680, q: 0.9, mix: 1 },
      { type: 'eq', low: 2, mid: -5, high: -12, mid_freq: 1400 },
      { type: 'space', kind: 'small_room', mix: 0.22, damping: 0.85, brightness: 0.2 },
    ],
  },
  distant: {
    description: 'Far away source with air-absorption treble loss, heavier space ambience, and reduced level',
    effects: [
      { type: 'filter', mode: 'lowpass', cutoff: 2600, q: 0.707, mix: 1 },
      { type: 'space', kind: 'hall', mix: 0.52, predelay: 32, damping: 0.7, brightness: 0.35 },
      { type: 'gain', gain: '-6dB' },
    ],
  },
  close: {
    description: 'Intimate close-mic proximity with warm low-end boost, crisp presence, and tight dynamics',
    effects: [
      { type: 'bass_boost', freq: 110, gain: 1.2, ratio: 1.5, mix: 0.45 },
      { type: 'eq', low: 3, mid: 1.5, high: 2.5, low_freq: 140, mid_freq: 3200, high_freq: 8000 },
      { type: 'compressor', threshold_db: -16, ratio: 3, attack_ms: 4, release_ms: 60, mix: 0.65 },
    ],
  },
  telephone: {
    description: 'Classic narrowband landline telephone handset with crisp midrange and slight carbon-mic grit',
    effects: [
      { type: 'space', kind: 'telephone', mix: 1.0 },
      { type: 'saturator', drive: 2.4, tone: 0.35, mode: 'tanh', mix: 0.45 },
      { type: 'compressor', threshold_db: -18, ratio: 5, attack_ms: 3, release_ms: 60, mix: 0.85 },
    ],
  },
  radio: {
    description: 'Vintage AM/transistor radio speaker with honky midrange and warm tube compression',
    effects: [
      { type: 'space', kind: 'radio', mix: 1.0 },
      { type: 'saturator', drive: 2.8, tone: 0.2, mode: 'tube', mix: 0.55 },
      { type: 'compressor', threshold_db: -16, ratio: 4, attack_ms: 4, release_ms: 80, mix: 0.8 },
    ],
  },
  walkie_talkie: {
    description: 'Gritty handheld two-way radio with narrow harsh midrange, slight crush, and hard limiting',
    effects: [
      { type: 'space', kind: 'radio', mix: 1.0, brightness: 0.68 },
      { type: 'bitcrush', bits: 9, downsample: 2, drive_db: 2, mix: 0.35 },
      { type: 'saturator', drive: 4.0, tone: 0.4, mode: 'soft_clip', mix: 0.65 },
      { type: 'limiter', threshold_db: -6, ratio: 20, ceiling_db: -0.5, mix: 1 },
    ],
  },
  megaphone: {
    description: 'Piercing bullhorn loudspeaker with horn resonance, overdrive grit, and outdoor slapback',
    effects: [
      { type: 'space', kind: 'megaphone', mix: 1.0 },
      { type: 'saturator', drive: 4.5, tone: 0.5, mode: 'soft_clip', mix: 0.72 },
      { type: 'delay', delay_ms: 115, feedback: 0.18, feedback_lp_hz: 2400, mix: 0.18 },
    ],
  },
  cave: {
    description: 'Deep cavernous rocky space with dark irregular echoes and heavy stone rumble',
    effects: [
      { type: 'space', kind: 'cave', mix: 0.52, damping: 0.68, brightness: 0.28 },
      { type: 'eq', low: 2.5, high: -3, low_freq: 140, high_freq: 5000 },
    ],
  },
  cathedral: {
    description: 'Massive stone cathedral with long blooming dark reverberation',
    effects: [
      { type: 'space', kind: 'cathedral', mix: 0.48, damping: 0.62, predelay: 34 },
    ],
  },
  small_room: {
    description: 'Natural intimate small room ambience with short close reflections',
    effects: [
      { type: 'space', kind: 'small_room', mix: 0.28, size: 0.3 },
    ],
  },
  bathroom: {
    description: 'Bright tiled bathroom acoustics with lively flutter and short decay',
    effects: [
      { type: 'space', kind: 'bathroom', mix: 0.42, brightness: 0.85 },
    ],
  },
  outdoor: {
    description: 'Open-air exterior sound with sparse reflections and gentle distant treble rolloff',
    effects: [
      { type: 'space', kind: 'outdoor', mix: 0.32 },
      { type: 'eq', high: -2.5, high_freq: 6500 },
    ],
  },
  metallic: {
    description: 'Ringing metallic coloration from tight resonant comb feedback and steel plate sheen',
    effects: [
      { type: 'flanger', rate: 0.12, depth_ms: 0.35, delay_ms: 3.2, feedback: 0.80, mix: 0.68 },
      { type: 'eq', low: -3, mid: 4, high: 3, mid_freq: 2600 },
      { type: 'space', kind: 'plate', mix: 0.26, brightness: 0.9 },
    ],
  },
  robotic: {
    description: 'Synthetic mechanical robot timbre using comb resonance, bitcrush, and formant shift',
    effects: [
      { type: 'formant_shift', formant_shift: -2, mix: 1 },
      { type: 'flanger', rate: 0.2, depth_ms: 0.25, delay_ms: 4.5, feedback: 0.82, mix: 0.65 },
      { type: 'bitcrush', bits: 7, downsample: 3, mix: 0.45 },
    ],
  },
  lofi: {
    description: 'Dusty lo-fi crunch with reduced bit depth, warm lowpass rolloff, and subtle saturation',
    effects: [
      { type: 'bitcrush', bits: 8, downsample: 3, mix: 0.55 },
      { type: 'filter', mode: 'lowpass', cutoff: 3400, q: 0.8, mix: 1 },
      { type: 'saturator', drive: 2.2, tone: -0.25, mode: 'tube', mix: 0.5 },
      { type: 'width', width: 0.7, mix: 1 },
    ],
  },
  vintage_tape: {
    description: 'Warm analog tape coloration with tube saturation, gentle wow chorus, and soft highs',
    effects: [
      { type: 'saturator', drive: 2.1, tone: -0.2, mode: 'tube', mix: 0.6 },
      { type: 'chorus', rate: 0.55, depth_ms: 1.6, delay_ms: 8, feedback: 0.08, mix: 0.22 },
      { type: 'eq', low: 2.5, mid: 0.5, high: -4.5, low_freq: 120, high_freq: 5500 },
    ],
  },
  giant: {
    description: 'Towering massive giant voice/SFX pitched and formant-shifted down with sub weight and hall',
    effects: [
      { type: 'pitch_shift', semitones: -6, preserve_formants: true, formant_shift: -5, mix: 1 },
      { type: 'bass_boost', freq: 95, gain: 2.2, ratio: 1.8, mix: 0.55 },
      { type: 'space', kind: 'hall', mix: 0.34, size: 0.85, damping: 0.6 },
    ],
  },
  tiny: {
    description: 'Miniature pixie/toy scale pitched and formant-shifted upward with lightweight bass cut',
    effects: [
      { type: 'pitch_shift', semitones: 8, preserve_formants: true, formant_shift: 6, mix: 1 },
      { type: 'filter', mode: 'highpass', cutoff: 260, q: 0.707, mix: 1 },
    ],
  },
  ghost: {
    description: 'Haunting ghostly apparition with eerie formant lift, shimmering chorus, echo, and cathedral',
    effects: [
      { type: 'formant_shift', formant_shift: 3, mix: 0.85 },
      { type: 'chorus', rate: 0.9, depth_ms: 4.5, delay_ms: 15, feedback: 0.28, mix: 0.45 },
      { type: 'delay', delay_ms: 260, stereo_offset_ms: 25, feedback: 0.42, ping_pong: true, feedback_lp_hz: 3200, mix: 0.28 },
      { type: 'space', kind: 'cathedral', mix: 0.58, damping: 0.55 },
    ],
  },
  ethereal: {
    description: 'Dreamy shimmering celestial atmosphere with wide chorus and bright cathedral wash',
    effects: [
      { type: 'chorus', rate: 0.75, depth_ms: 5.0, delay_ms: 14, feedback: 0.22, mix: 0.42 },
      { type: 'eq', high: 3.5, low: -2, high_freq: 6500 },
      { type: 'space', kind: 'cathedral', mix: 0.55, damping: 0.25, brightness: 0.82 },
      { type: 'width', width: 1.5, haas: 0.2, mix: 1 },
    ],
  },
  monster: {
    description: 'Deep ferocious monster growl with downward pitch/formants, heavy tube grit, and cavern space',
    effects: [
      { type: 'pitch_shift', semitones: -5, preserve_formants: true, formant_shift: -4, mix: 1 },
      { type: 'saturator', drive: 4.2, tone: -0.15, mode: 'tube', mix: 0.65 },
      { type: 'bass_boost', freq: 85, gain: 2.4, ratio: 2.0, mix: 0.5 },
      { type: 'space', kind: 'cave', mix: 0.34, damping: 0.7 },
    ],
  },
  broken_speaker: {
    description: 'Buzzing blown speaker cone with tiny cabinet response, harsh distortion, and bitcrush crackle',
    effects: [
      { type: 'space', kind: 'laptop_speaker', mix: 1.0 },
      { type: 'saturator', drive: 7.5, tone: 0.35, mode: 'soft_clip', mix: 0.8 },
      { type: 'bitcrush', bits: 6, downsample: 2, mix: 0.4 },
      { type: 'eq', mid: 5, mid_freq: 1900, high: -4 },
    ],
  },
  leslie: {
    description: 'Classic swirling Hammond rotary speaker cabinet with warm tube drive and studio ambience',
    effects: [
      { type: 'rotary', speed: 'fast', width: 0.9, drive: 0.28, mix: 1.0 },
      { type: 'space', kind: 'studio', mix: 0.22 },
    ],
  },
  stadium: {
    description: 'Massive open-air PA stadium announcement with horn cut and distant bowl echoes',
    effects: [
      { type: 'space', kind: 'megaphone', mix: 0.65 },
      { type: 'space', kind: 'stadium', mix: 0.52, predelay: 60 },
      { type: 'delay', delay_ms: 240, feedback: 0.24, feedback_lp_hz: 2800, mix: 0.22 },
    ],
  },
};

const MAT_CHARACTER_ALIASES = {
  submerged: 'underwater',
  behind_wall: 'muffled',
  through_wall: 'muffled',
  far: 'distant',
  far_away: 'distant',
  intimate: 'close',
  phone: 'telephone',
  landline: 'telephone',
  am_radio: 'radio',
  intercom: 'walkie_talkie',
  bullhorn: 'megaphone',
  pa: 'megaphone',
  cavern: 'cave',
  shower: 'bathroom',
  outside: 'outdoor',
  open_air: 'outdoor',
  robot: 'robotic',
  lo_fi: 'lofi',
  tape: 'vintage_tape',
  cassette: 'vintage_tape',
  spooky: 'ghost',
  haunted: 'ghost',
  dreamy: 'ethereal',
  beast: 'monster',
  creature: 'monster',
  blown_speaker: 'broken_speaker',
  rotary: 'leslie',
};

function matCloneEffect(fx) {
  const out = {};
  for (const [k, v] of Object.entries(fx)) {
    if (Array.isArray(v)) out[k] = v.map((item) => (item && typeof item === 'object' ? { ...item } : item));
    else if (v && typeof v === 'object') out[k] = { ...v };
    else out[k] = v;
  }
  return out;
}

export function characterEffects(name) {
  const k = matKey(name);
  const resolved = Object.prototype.hasOwnProperty.call(CHARACTERS, k)
    ? k
    : (Object.prototype.hasOwnProperty.call(MAT_CHARACTER_ALIASES, k) ? MAT_CHARACTER_ALIASES[k] : null);
  if (!resolved) return null;
  return CHARACTERS[resolved].effects.map(matCloneEffect);
}

// ============================================================================
// Sound Effects Cookbook (25 compact JSON-able layer recipes for AI models)
// ============================================================================

export const SOUND_RECIPES = {
  footsteps_metal_catwalk: {
    description: 'Heavy boots clanging across an industrial metal grate catwalk with warehouse reverb',
    spec_hint: {
      layers: [
        { type: 'footsteps', surface: 'metal_plate', shoe: 'boot', pace: 'walk', count: 6, weight: 0.8, travel: 0.5 },
      ],
      effects: [
        { type: 'space', kind: 'warehouse', mix: 0.34, brightness: 0.7 },
      ],
    },
  },
  footsteps_wood_floor: {
    description: 'Sneakers or boots walking across creaky wooden floorboards in a small room',
    spec_hint: {
      layers: [
        { type: 'footsteps', surface: 'wood_floor', shoe: 'boot', pace: 'walk', count: 6, weight: 0.7 },
      ],
      effects: [
        { type: 'space', kind: 'small_room', mix: 0.25 },
      ],
    },
  },
  footsteps_gravel: {
    description: 'Crunching footsteps walking across a loose gravel path outdoors',
    spec_hint: {
      layers: [
        { type: 'footsteps', surface: 'gravel', shoe: 'sneaker', pace: 'walk', count: 6, weight: 0.7 },
      ],
      effects: [
        { type: 'space', kind: 'outdoor', mix: 0.22 },
      ],
    },
  },
  footsteps_snow: {
    description: 'Crisp squeaky footsteps trudging through cold compacted snow',
    spec_hint: {
      layers: [
        { type: 'footsteps', surface: 'snow', shoe: 'boot', pace: 1.5, count: 6, weight: 0.75 },
      ],
      effects: [
        { type: 'space', kind: 'outdoor', mix: 0.18 },
      ],
    },
  },
  wet_footsteps: {
    description: 'Splashing footsteps walking across wet pavement and shallow puddles',
    spec_hint: {
      layers: [
        { type: 'footsteps', surface: 'concrete', shoe: 'boot', pace: 'walk', count: 6, weight: 0.72, wetness: 0.85 },
      ],
      effects: [
        { type: 'space', kind: 'outdoor', mix: 0.26 },
      ],
    },
  },
  door_creak: {
    description: 'Slow eerie wooden door hinge creak using stick-slip friction in a small room',
    spec_hint: {
      layers: [
        { type: 'friction', kind: 'creak', material: 'wood_floor', speed: 0.35, pressure: 0.75, duration: 1.2 },
      ],
      effects: [
        { type: 'space', kind: 'small_room', mix: 0.3 },
      ],
    },
  },
  door_slam_wood: {
    description: 'Heavy wooden door slamming shut with latch click and resonant room boom',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'wood_hollow', force: 0.95, size: 0.85, hardness: 0.75, damping: 0.35 },
        { type: 'impact', material: 'metal_can', force: 0.45, size: 0.2, hardness: 0.9, start: 0.008 },
        { type: 'drum', drum: { kind: 'kick', tune: -5, decay: 0.6, snap: 0.3 }, gain: 0.45 },
      ],
      effects: [
        { type: 'space', kind: 'room', mix: 0.32 },
      ],
    },
  },
  metal_clang: {
    description: 'Loud resonant steel impact with ringing metallic overtones',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'metal_plate', force: 0.92, size: 0.65, hardness: 0.9, ring: 0.9 },
        { type: 'impact', material: 'metal_pipe', force: 0.55, size: 0.45, hardness: 0.95, ring: 0.85 },
      ],
      effects: [
        { type: 'space', kind: 'warehouse', mix: 0.25 },
      ],
    },
  },
  glass_break: {
    description: 'Shattering glass pane combining bright initial fracture and cascading glass shards',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'glass', force: 0.95, size: 0.5, hardness: 0.95, ring: 0.85 },
        { type: 'impact', material: 'glass', force: 0.65, size: 0.22, hardness: 0.9, start: 0.04, pan: -0.35 },
        { type: 'impact', material: 'glass', force: 0.55, size: 0.18, hardness: 0.9, start: 0.09, pan: 0.4 },
        { type: 'noise', noise: 'white', start: 0, duration: 0.14, envelope: 'perc', filter: { type: 'highpass', cutoff: 4200, q: 0.9 }, gain: 0.45 },
      ],
    },
  },
  punch: {
    description: 'Meaty cinematic body punch combining low flesh thump, bone snap, and wind whoosh',
    spec_hint: {
      layers: [
        { type: 'noise', noise: 'pink', start: 0, duration: 0.09, envelope: 'swell', filter: { type: 'bandpass', cutoff: 450, cutoff_end: 1800, q: 1.5 }, gain: 0.35 },
        { type: 'impact', material: 'flesh', force: 0.95, size: 0.72, hardness: 0.55, start: 0.05 },
        { type: 'impact', material: 'leather', force: 0.7, size: 0.35, hardness: 0.75, start: 0.052 },
        { type: 'drum', drum: { kind: 'kick', tune: -6, decay: 0.45, snap: 0.4 }, start: 0.05, gain: 0.55 },
      ],
    },
  },
  body_fall: {
    description: 'Heavy body thudding onto wooden floorboards with secondary cloth/limb settle',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'flesh', force: 0.92, size: 0.9, hardness: 0.32 },
        { type: 'impact', material: 'wood_floor', force: 0.85, size: 0.82, hardness: 0.45, start: 0.005 },
        { type: 'impact', material: 'fabric', force: 0.55, size: 0.6, hardness: 0.25, start: 0.14 },
      ],
      effects: [
        { type: 'space', kind: 'room', mix: 0.24 },
      ],
    },
  },
  water_drip_cave: {
    description: 'Echoing cave water droplets with rising Minnaert bubble plips and cavern reverb',
    spec_hint: {
      layers: [
        { type: 'liquid', kind: 'drops', intensity: 0.35, size: 0.45, duration: 2.4 },
      ],
      effects: [
        { type: 'space', kind: 'cave', mix: 0.58, decay: 3.2 },
      ],
    },
  },
  rain_on_window: {
    description: 'Steady rain tapping against glass windows heard from a cozy interior room',
    spec_hint: {
      layers: [
        { type: 'liquid', kind: 'rain', intensity: 0.65, size: 0.38, duration: 3.0 },
        { type: 'noise', noise: 'brown', start: 0, duration: 3.0, envelope: 'pad', filter: { type: 'lowpass', cutoff: 650 }, gain: 0.22 },
      ],
      effects: [
        { type: 'filter', mode: 'lowpass', cutoff: 4200, q: 0.75, mix: 1 },
        { type: 'space', kind: 'small_room', mix: 0.22 },
      ],
    },
  },
  splash: {
    description: 'Energetic water splash with heavy plunge and scattered droplets',
    spec_hint: {
      layers: [
        { type: 'liquid', kind: 'splash', intensity: 0.88, size: 0.65, duration: 1.0 },
      ],
      effects: [
        { type: 'space', kind: 'outdoor', mix: 0.24 },
      ],
    },
  },
  campfire_crackle: {
    description: 'Warm crackling campfire combining low flame rumble with crisp wood-ember pops',
    spec_hint: {
      layers: [
        { type: 'noise', noise: 'brown', start: 0, duration: 2.5, envelope: 'pad', filter: { type: 'lowpass', cutoff: 320, q: 0.9 }, gain: 0.48 },
        { type: 'impact', material: 'leaves', force: 0.65, size: 0.18, hardness: 0.85, start: 0.08, repeat: { count: 14, every: 0.16, gain_decay: 0.96 } },
        { type: 'impact', material: 'wood_solid', force: 0.5, size: 0.12, hardness: 0.9, start: 0.3, repeat: { count: 6, every: 0.34 } },
      ],
    },
  },
  sword_clang: {
    description: 'Sharp steel blades clashing with bright metallic scrape and ringing pipe overtones',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'metal_pipe', force: 0.95, size: 0.28, hardness: 0.98, ring: 0.95 },
        { type: 'impact', material: 'metal_sheet', force: 0.75, size: 0.35, hardness: 0.95, ring: 0.88, start: 0.004 },
        { type: 'friction', kind: 'scrape', material: 'metal_sheet', speed: 0.85, pressure: 0.7, duration: 0.24, start: 0.01 },
      ],
      effects: [
        { type: 'space', kind: 'hall', mix: 0.26 },
      ],
    },
  },
  coin_drop: {
    description: 'Small metallic coin hitting a hard table and bouncing to rest',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'metal_pipe', force: 0.7, size: 0.06, hardness: 0.95, ring: 0.9, start: 0 },
        { type: 'impact', material: 'metal_pipe', force: 0.5, size: 0.06, hardness: 0.92, ring: 0.85, start: 0.11 },
        { type: 'impact', material: 'metal_pipe', force: 0.35, size: 0.06, hardness: 0.9, ring: 0.8, start: 0.18 },
        { type: 'impact', material: 'metal_pipe', force: 0.22, size: 0.06, hardness: 0.88, ring: 0.75, start: 0.23 },
      ],
    },
  },
  paper_crumple: {
    description: 'Crisp sheet of paper being crumpled and torn with bright high-frequency crackle',
    spec_hint: {
      layers: [
        { type: 'friction', kind: 'tear', material: 'paper', speed: 0.6, pressure: 0.7, duration: 0.55 },
        { type: 'impact', material: 'paper', force: 0.8, size: 0.45, hardness: 0.6, start: 0.05, repeat: { count: 5, every: 0.09 } },
      ],
    },
  },
  keyboard_typing: {
    description: 'Rapid mechanical keyboard keystrokes with crisp plastic clacks',
    spec_hint: {
      layers: [
        { type: 'impact', material: 'plastic', force: 0.65, size: 0.12, hardness: 0.82, damping: 0.55, start: 0, repeat: { count: 10, every: 0.095, pitch_step: 0.3 } },
      ],
    },
  },
  wind: {
    description: 'Howling outdoor wind built from swept resonant filtered pink noise',
    spec_hint: {
      layers: [
        { type: 'noise', noise: 'pink', start: 0, duration: 3.0, envelope: 'pad', filter: { type: 'bandpass', cutoff: 320, cutoff_end: 880, q: 3.2, sweep_time: 1.8 }, gain: 0.72 },
        { type: 'noise', noise: 'brown', start: 0, duration: 3.0, envelope: 'pad', filter: { type: 'lowpass', cutoff: 260 }, gain: 0.52 },
      ],
      effects: [
        { type: 'space', kind: 'outdoor', mix: 0.25 },
      ],
    },
  },
  thunder: {
    description: 'Distant rolling thunderclap with sharp lightning crack and long sub-bass cavern rumble',
    spec_hint: {
      layers: [
        { type: 'noise', noise: 'white', start: 0, duration: 0.35, envelope: 'perc', filter: { type: 'bandpass', cutoff: 1800, cutoff_end: 300, q: 1.2 }, gain: 0.85 },
        { type: 'noise', noise: 'brown', start: 0.06, duration: 2.8, envelope: { attack: 0.08, decay: 2.4, sustain: 0.05, release: 0.4 }, filter: { type: 'lowpass', cutoff: 280, cutoff_end: 95 }, gain: 0.95 },
      ],
      effects: [
        { type: 'space', kind: 'canyon', mix: 0.55, decay: 2.8 },
        { type: 'bass_boost', freq: 75, gain: 2.0, ratio: 1.8, mix: 0.5 },
      ],
    },
  },
  explosion: {
    description: 'Massive fiery explosion with sub-bass punch, debris clatter, and roaring broadband tail',
    spec_hint: {
      layers: [
        { type: 'drum', drum: { kind: 'sub808', tune: -8, decay: 1.2, snap: 0.6 }, gain: 0.9 },
        { type: 'noise', noise: 'brown', start: 0, duration: 1.9, envelope: { attack: 0.004, decay: 1.6, sustain: 0.05, release: 0.3 }, filter: { type: 'lowpass', cutoff: 2400, cutoff_end: 160, sweep_time: 1.4 }, gain: 0.95 },
        { type: 'impact', material: 'gravel', force: 0.85, size: 0.65, start: 0.08 },
      ],
      effects: [
        { type: 'saturator', drive: 3.0, tone: -0.2, mode: 'tanh', mix: 0.6 },
        { type: 'space', kind: 'canyon', mix: 0.35 },
      ],
    },
  },
  engine_hum: {
    description: 'Steady idling combustion engine with low pulsing sawtooth harmonics and exhaust rumble',
    spec_hint: {
      layers: [
        { type: 'osc', wave: 'saw', freq: 52, start: 0, duration: 2.5, envelope: 'pad', filter: { type: 'lowpass', cutoff: 280, q: 1.8 }, tremolo: { rate: 17, depth: 0.32 }, gain: 0.72 },
        { type: 'osc', wave: 'triangle', freq: 104, start: 0, duration: 2.5, envelope: 'pad', filter: { type: 'lowpass', cutoff: 420 }, gain: 0.35 },
        { type: 'noise', noise: 'brown', start: 0, duration: 2.5, envelope: 'pad', filter: { type: 'lowpass', cutoff: 340 }, gain: 0.38 },
      ],
      effects: [
        { type: 'saturator', drive: 2.4, tone: -0.3, mode: 'tube', mix: 0.5 },
      ],
    },
  },
  sci_fi_laser: {
    description: 'Classic futuristic laser zap using rapid exponential pitch sweep and FM shimmer',
    spec_hint: {
      layers: [
        { type: 'osc', wave: 'saw', freq: 2400, freq_end: 140, sweep: 'exp', duration: 0.24, envelope: 'perc', filter: { type: 'lowpass', cutoff: 5200, cutoff_end: 600, q: 2.2 }, gain: 0.78 },
        { type: 'fm', freq: 1600, freq_end: 220, fm: { ratio: 2.5, index: 5, index_end: 0.5 }, duration: 0.22, envelope: 'perc', gain: 0.52 },
      ],
      effects: [
        { type: 'delay', delay_ms: 45, feedback: 0.3, mix: 0.22 },
      ],
    },
  },
  ui_click: {
    description: 'Crisp tactile UI click combining a brief high-pitch sine pop and tiny plastic tap',
    spec_hint: {
      layers: [
        { type: 'osc', wave: 'sine', freq: 1850, freq_end: 680, duration: 0.018, envelope: 'perc', gain: 0.75 },
        { type: 'impact', material: 'plastic', force: 0.45, size: 0.08, hardness: 0.85, damping: 0.7 },
      ],
    },
  },
};
