// Catalog of ~176 timbrally distinct physical-model, modal, formant, keyboard, electronic, and particle instruments.
// Pure JS ES module with zero Node imports and zero Math.random usage so browser.js can bundle it.
// Non-exported top-level symbols use the ins/Ins/INS_ prefix to prevent collisions in a shared scope.

export const MODEL_FAMILIES = {
  plucked_strings: 'Acoustic, folk, world, and electric plucked chordophones (guitars, harps, lutes, zithers, banjos)',
  struck_strings: 'Hammered and tapped string instruments (dulcimer, berimbau, Chapman Stick)',
  bowed_strings: 'Orchestral, folk, and sympathetic bowed string instruments',
  woodwinds: 'Air-jet flutes, whistles, bamboo flutes, ocarina, and didgeridoo',
  reeds: 'Cylindrical and conical single/double-reed bore woodwinds and bagpipes',
  free_reeds: 'Bellows and breath-driven metal free-reed instruments (harmonica, accordion, melodica, mouth organs)',
  brass: 'Lip-reed orchestral brass, muted trumpets, historical wood-horns, and natural horns',
  keyboards: 'Acoustic pianos, early pianos, harpsichord, clavinet, electric pianos, celesta, and Mellotron',
  organs: 'Tonewheel, pipe, and pump-reed sustained keyboard organs',
  mallets: 'Tuned wood, metal, and bronze bar/tine/shell idiophones and gamelan',
  bells: 'Church bells, crotales, singing bowls, glass armonica, tam-tam, and agogo',
  drums: 'Acoustic drum kit, timpani, taiko, and frame drums',
  hand_drums: 'Tunable and expressive hand-struck drums (tabla, djembe, conga, bongo, cajon, udu, cuica)',
  percussion: 'Shakers, scrapers, rattles, castanets, angklung, flexatone, and jaw harp',
  voices: 'Formant-preserving choirs, solo voices, Tuvan throat singing, and beatbox kit',
  synths: 'Core electronic oscillators, DX FM, acid 303, Reese, supersaw, playable noise, and early electronic synths',
  electronic_drums: 'Pitched 808 sub-bass kick boom and TR-909 style electronic drum kit',
  experimental: 'Bowed saw, waterphone, thunder sheet, and aerodynamic bullroarer',
};

export const ARTICULATIONS = {
  normal: 'Standard attack, sustain, and release for the instrument',
  legato: 'Monophonic smooth pitch glide across overlapping notes without re-triggering the attack',
  portamento: 'Continuous pitch glide from the previous note into the new note over glide seconds',
  staccato: 'Short, detached note with tightly damped decay and fast release',
  mute: 'Damped/palm-muted/con-sordino tone with reduced high frequencies and shortened ring',
  pizzicato: 'Plucked impulsive string articulation (switches bowed strings to finger pluck)',
  tremolo: 'Rapid 12 Hz re-articulation or amplitude modulation (mandolin picking, bowed tremolo, mallet roll)',
  flutter: 'Flutter-tongue / rough 22 Hz breath growl modulation for winds and brass',
  harmonics: 'Natural harmonics / overblown mode suppressing the fundamental and boosting 2nd/3rd harmonics',
  roll: 'Rapid ~16 Hz percussive re-strike roll for drums and mallets',
};

export const TUNINGS = {
  equal: 'Standard 12-tone equal temperament (100 cents per semitone)',
  just: '5-limit Just Intonation pure harmonic ratios relative to tuning_root',
  pythagorean: '3-limit Pythagorean pure fifths tuning relative to tuning_root',
  pelog: 'Javanese 7-tone gamelan Pelog scale intervals relative to tuning_root',
  slendro: 'Javanese 5-tone near-equidistant gamelan Slendro scale relative to tuning_root',
  maqam: 'Middle Eastern quarter-tone Maqam neutral intervals (supports fractional MIDI pitches)',
};

// Helper to keep instrument entries concise and guaranteed to carry engine: 'model'.
function insDef(model, family, description, params) {
  return { engine: 'model', model, family, description, ...params };
}

export const MODEL_INSTRUMENTS = {
  // ==========================================================================
  // 1. PLUCKED STRINGS (27)
  // ==========================================================================
  acoustic_guitar_steel: insDef('plucked_string', 'plucked_strings',
    'Bright metallic steel-string acoustic guitar with crisp pick transient and long ring', {
      excitation: 'pluck', pick_pos: 0.16, damping: 0.24, stiffness: 0.14, ring_s: 3.1,
      brightness: 0.78, body_mix: 0.52, body_freqs: [104, 212, 920], body_qs: [3.2, 3.6, 2.2],
      body_g1: 0.65, body_g2: 0.5, body_g3: 0.38, release: 0.28, stereo_width: 0.22, gain: 0.76,
      range: [40, 84], demo_note: 60,
    }),
  acoustic_guitar_nylon: insDef('plucked_string', 'plucked_strings',
    'Warm classical nylon-string guitar with rounded finger attack and fast HF decay', {
      excitation: 'nylon', pick_pos: 0.27, damping: 0.62, stiffness: 0.02, ring_s: 1.9,
      brightness: 0.42, body_mix: 0.62, body_freqs: [96, 192, 680], body_qs: [3.0, 3.4, 2.0],
      body_g1: 0.75, body_g2: 0.58, body_g3: 0.25, release: 0.22, stereo_width: 0.2, gain: 0.78,
      range: [40, 81], demo_note: 60,
    }),
  twelve_string_guitar: insDef('plucked_string', 'plucked_strings',
    'Shimmering 12-string acoustic guitar with octave-paired chorus courses', {
      excitation: 'pluck', pick_pos: 0.14, damping: 0.22, stiffness: 0.16, ring_s: 3.3,
      course_mix: 0.82, course_semi: 12, course_cents: 8, brightness: 0.84,
      body_mix: 0.48, body_freqs: [106, 220, 1080], body_qs: [3.0, 3.2, 2.3],
      body_g1: 0.6, body_g2: 0.48, body_g3: 0.42, release: 0.32, stereo_width: 0.58, gain: 0.74,
      range: [40, 84], demo_note: 60,
    }),
  electric_guitar_clean: insDef('plucked_string', 'plucked_strings',
    'Clean solid-body electric guitar with glassy magnetic pickup resonance and no acoustic body', {
      excitation: 'pluck', pick_pos: 0.21, damping: 0.2, stiffness: 0.11, ring_s: 3.4,
      pickup: true, pickup_hz: 3250, pickup_q: 2.4, overdrive: 0.25, cab_hz: 5800,
      brightness: 0.74, vel_drive: 0.45, release: 0.25, stereo_width: 0.18, gain: 0.74,
      range: [40, 88], demo_note: 60,
    }),
  electric_guitar_overdrive: insDef('plucked_string', 'plucked_strings',
    'Overdriven rock electric guitar with hot magnetic pickup, tube grit, and cabinet rolloff', {
      excitation: 'plectrum', pick_pos: 0.13, damping: 0.16, stiffness: 0.12, ring_s: 4.0,
      pickup: true, pickup_hz: 2650, pickup_q: 2.8, overdrive: 6.2, cab_hz: 3600,
      brightness: 0.8, vel_drive: 0.85, release: 0.24, stereo_width: 0.26, gain: 0.68,
      range: [40, 88], demo_note: 60,
    }),
  electric_bass_finger: insDef('plucked_string', 'plucked_strings',
    'Warm fingerstyle electric bass with heavy fundamental low-end and deep pickup roundness', {
      excitation: 'finger', pick_pos: 0.28, damping: 0.58, stiffness: 0.04, ring_s: 2.6,
      pickup: true, pickup_hz: 820, pickup_q: 1.5, overdrive: 0.15, cab_hz: 2200,
      brightness: 0.34, vel_drive: 0.3, release: 0.2, stereo_width: 0.08, gain: 0.82,
      range: [28, 67], demo_note: 40,
    }),
  electric_bass_slap: insDef('plucked_string', 'plucked_strings',
    'Funky slap electric bass with sharp percussive thumb pop transient and scooped mids', {
      excitation: 'slap', pick_pos: 0.12, damping: 0.26, stiffness: 0.14, ring_s: 2.1,
      slap: 0.92, pickup: true, pickup_hz: 2800, pickup_q: 2.6, overdrive: 1.2, cab_hz: 5200,
      brightness: 0.86, vel_drive: 0.65, release: 0.18, stereo_width: 0.12, gain: 0.78,
      range: [28, 67], demo_note: 40,
    }),
  pedal_steel: insDef('plucked_string', 'plucked_strings',
    'Vocal-like pedal steel guitar with smooth volume swells and singing continuous pitch glides', {
      excitation: 'finger', pick_pos: 0.24, damping: 0.14, stiffness: 0.06, ring_s: 4.6,
      pedal_swell: true, pickup: true, pickup_hz: 2350, pickup_q: 2.5, overdrive: 0.3, cab_hz: 4500,
      brightness: 0.66, vibrato: 0.35, vibrato_rate: 5.4, glide: 0.14, default_articulation: 'legato',
      slow_attack: true, release: 0.55, stereo_width: 0.38, gain: 0.74,
      range: [45, 88], demo_note: 64,
    }),
  concert_harp: insDef('plucked_string', 'plucked_strings',
    'Pure ringing concert harp with lush warm fundamental, minimal noise, and wide stereo bloom', {
      excitation: 'finger', pick_pos: 0.36, damping: 0.38, stiffness: 0.03, ring_s: 3.9,
      brightness: 0.54, body_mix: 0.44, body_freqs: [128, 280, 760], body_qs: [2.6, 2.8, 2.0],
      body_g1: 0.65, body_g2: 0.45, body_g3: 0.2, release: 0.65, stereo_width: 0.72, gain: 0.76,
      range: [24, 96], demo_note: 60,
    }),
  banjo: insDef('plucked_string', 'plucked_strings',
    'Nasal punchy 5-string banjo with fast decay and resonant taut drum-head chamber', {
      excitation: 'plectrum', pick_pos: 0.15, damping: 0.3, stiffness: 0.18, ring_s: 0.72,
      nail_snap: 0.55, brightness: 0.86, body_mix: 0.72, body_freqs: [380, 1180, 2650], body_qs: [5.5, 4.2, 2.8],
      body_g1: 0.78, body_g2: 0.68, body_g3: 0.42, release: 0.14, stereo_width: 0.18, gain: 0.78,
      range: [50, 86], demo_note: 62,
    }),
  sitar: insDef('plucked_string', 'plucked_strings',
    'Indian sitar with jawari flat-bridge buzz, gourd resonance, and shimmering sympathetic strings', {
      excitation: 'plectrum', pick_pos: 0.17, damping: 0.18, stiffness: 0.24, ring_s: 3.6,
      buzz: 0.78, sympathetic: 0.85, brightness: 0.84, glide: 0.1,
      body_mix: 0.58, body_freqs: [240, 1380, 3150], body_qs: [3.8, 4.8, 3.6],
      body_g1: 0.55, body_g2: 0.72, body_g3: 0.58, release: 0.45, stereo_width: 0.48, gain: 0.72,
      range: [48, 86], demo_note: 60,
    }),
  electric_sitar: insDef('plucked_string', 'plucked_strings',
    'Solid-body Coral electric sitar with psychedelic buzzing bridge and magnetic pickup bite', {
      excitation: 'plectrum', pick_pos: 0.14, damping: 0.2, stiffness: 0.2, ring_s: 2.8,
      buzz: 0.84, pickup: true, pickup_hz: 2950, pickup_q: 3.4, overdrive: 1.4, cab_hz: 5600,
      brightness: 0.88, release: 0.26, stereo_width: 0.28, gain: 0.72,
      range: [45, 86], demo_note: 60,
    }),
  koto: insDef('plucked_string', 'plucked_strings',
    'Japanese koto / guzheng silk-string zither with crisp plectrum attack, wood bridge, and pitch bends', {
      excitation: 'nail', pick_pos: 0.2, damping: 0.34, stiffness: 0.15, ring_s: 2.4,
      nail_snap: 0.62, brightness: 0.72, glide: 0.11,
      body_mix: 0.58, body_freqs: [175, 520, 1650], body_qs: [3.6, 3.8, 2.8],
      body_g1: 0.62, body_g2: 0.58, body_g3: 0.42, release: 0.36, stereo_width: 0.44, gain: 0.76,
      range: [48, 88], demo_note: 60,
    }),
  oud: insDef('plucked_string', 'plucked_strings',
    'Fretless Middle Eastern oud with deep hollow bowl resonance and warm expressive glides', {
      excitation: 'plectrum', pick_pos: 0.24, damping: 0.48, stiffness: 0.05, ring_s: 1.75,
      course_mix: 0.45, course_semi: 0, course_cents: 4, brightness: 0.52, glide: 0.07,
      body_mix: 0.66, body_freqs: [135, 340, 1120], body_qs: [4.2, 3.8, 2.4],
      body_g1: 0.78, body_g2: 0.58, body_g3: 0.32, release: 0.24, stereo_width: 0.3, gain: 0.78,
      range: [41, 79], demo_note: 60,
    }),
  lute: insDef('plucked_string', 'plucked_strings',
    'Renaissance paired-course gut-string lute with delicate woody warmth and intimate decay', {
      excitation: 'finger', pick_pos: 0.26, damping: 0.54, stiffness: 0.04, ring_s: 1.45,
      course_mix: 0.55, course_semi: 0, course_cents: 6, brightness: 0.48,
      body_mix: 0.6, body_freqs: [160, 410, 1340], body_qs: [3.5, 3.4, 2.2],
      body_g1: 0.68, body_g2: 0.52, body_g3: 0.28, release: 0.2, stereo_width: 0.32, gain: 0.78,
      range: [43, 81], demo_note: 60,
    }),
  mandolin: insDef('plucked_string', 'plucked_strings',
    'Bright crisp double-course mandolin with stiff steel chime and short punchy sustain', {
      excitation: 'plectrum', pick_pos: 0.14, damping: 0.26, stiffness: 0.26, ring_s: 1.15,
      course_mix: 0.78, course_semi: 0, course_cents: 7, nail_snap: 0.42, brightness: 0.88,
      body_mix: 0.56, body_freqs: [290, 690, 2150], body_qs: [4.0, 3.8, 2.8],
      body_g1: 0.56, body_g2: 0.62, body_g3: 0.52, release: 0.16, stereo_width: 0.34, gain: 0.76,
      range: [55, 96], demo_note: 67,
    }),
  zither: insDef('plucked_string', 'plucked_strings',
    'Alpine concert zither combining crisp metallic plucked melody with shimmering open resonance', {
      excitation: 'plectrum', pick_pos: 0.16, damping: 0.2, stiffness: 0.22, ring_s: 2.9,
      course_mix: 0.42, course_semi: 0, course_cents: 5, sympathetic: 0.45, brightness: 0.82,
      body_mix: 0.46, body_freqs: [215, 620, 1980], body_qs: [3.5, 3.4, 2.6],
      body_g1: 0.55, body_g2: 0.55, body_g3: 0.48, release: 0.42, stereo_width: 0.52, gain: 0.75,
      range: [48, 91], demo_note: 64,
    }),
  autoharp: insDef('plucked_string', 'plucked_strings',
    'Chord-bar-damped autoharp with sweeping lush zither strings and wooden damper bar-click', {
      excitation: 'pluck', pick_pos: 0.22, damping: 0.28, stiffness: 0.16, ring_s: 2.5,
      course_mix: 0.62, course_semi: 0, course_cents: 9, bar_click: 0.78, brightness: 0.74,
      body_mix: 0.5, body_freqs: [190, 480, 1520], body_qs: [3.2, 3.0, 2.4],
      body_g1: 0.62, body_g2: 0.52, body_g3: 0.38, release: 0.34, stereo_width: 0.58, gain: 0.74,
      range: [45, 88], demo_note: 60,
    }),
  balalaika: insDef('plucked_string', 'plucked_strings',
    'Triangular-body Russian balalaika with bright percussive snap and very tight decay', {
      excitation: 'plectrum', pick_pos: 0.18, damping: 0.44, stiffness: 0.2, ring_s: 0.62,
      nail_snap: 0.58, brightness: 0.85,
      body_mix: 0.62, body_freqs: [330, 880, 2400], body_qs: [4.6, 4.0, 2.8],
      body_g1: 0.64, body_g2: 0.62, body_g3: 0.44, release: 0.12, stereo_width: 0.22, gain: 0.78,
      range: [52, 88], demo_note: 64,
    }),
  domra: insDef('plucked_string', 'plucked_strings',
    'Round-bodied Russian domra lute with warm singing midrange and brisk tremolo capability', {
      excitation: 'plectrum', pick_pos: 0.17, damping: 0.32, stiffness: 0.18, ring_s: 1.05,
      course_mix: 0.35, course_semi: 0, course_cents: 5, tremolo_pick: true, tremolo_rate: 13.0,
      brightness: 0.76, body_mix: 0.6, body_freqs: [240, 590, 1720], body_qs: [3.8, 3.6, 2.5],
      body_g1: 0.66, body_g2: 0.62, body_g3: 0.38, release: 0.18, stereo_width: 0.28, gain: 0.76,
      range: [52, 91], demo_note: 64,
    }),
  bouzouki: insDef('plucked_string', 'plucked_strings',
    'Long-necked Greek bouzouki with ringing metallic double courses and Mediterranean sparkle', {
      excitation: 'plectrum', pick_pos: 0.13, damping: 0.21, stiffness: 0.24, ring_s: 2.1,
      course_mix: 0.86, course_semi: 0, course_cents: 10, nail_snap: 0.48, brightness: 0.9,
      body_mix: 0.54, body_freqs: [210, 560, 2050], body_qs: [3.8, 3.6, 3.0],
      body_g1: 0.55, body_g2: 0.62, body_g3: 0.58, release: 0.26, stereo_width: 0.46, gain: 0.74,
      range: [48, 88], demo_note: 62,
    }),
  charango: insDef('plucked_string', 'plucked_strings',
    'Small Andean charango with ultra-bright sparkling high-register chime and tight shell body', {
      excitation: 'pluck', pick_pos: 0.15, damping: 0.25, stiffness: 0.28, ring_s: 1.3,
      course_mix: 0.75, course_semi: 12, course_cents: 6, brightness: 0.94,
      body_mix: 0.58, body_freqs: [440, 1120, 2950], body_qs: [4.8, 4.2, 3.2],
      body_g1: 0.52, body_g2: 0.68, body_g3: 0.62, release: 0.18, stereo_width: 0.42, gain: 0.74,
      range: [60, 96], demo_note: 67,
    }),
  kora: insDef('plucked_string', 'plucked_strings',
    'West African 21-string calabash bridge-harp blending crystalline harp ring with woody lute pluck', {
      excitation: 'finger', pick_pos: 0.23, damping: 0.36, stiffness: 0.08, ring_s: 2.3,
      sympathetic: 0.38, brightness: 0.64,
      body_mix: 0.64, body_freqs: [165, 515, 1480], body_qs: [4.2, 3.8, 2.4],
      body_g1: 0.78, body_g2: 0.6, body_g3: 0.34, release: 0.35, stereo_width: 0.62, gain: 0.76,
      range: [41, 86], demo_note: 60,
    }),
  pipa: insDef('plucked_string', 'plucked_strings',
    'Chinese pear-shaped pipa lute with dramatic snapping nail transients and resonant wood twang', {
      excitation: 'nail', pick_pos: 0.12, damping: 0.32, stiffness: 0.22, ring_s: 1.4,
      nail_snap: 0.92, brightness: 0.88, glide: 0.08,
      body_mix: 0.62, body_freqs: [255, 760, 2380], body_qs: [4.2, 4.4, 3.2],
      body_g1: 0.58, body_g2: 0.66, body_g3: 0.54, release: 0.18, stereo_width: 0.28, gain: 0.76,
      range: [45, 88], demo_note: 60,
    }),
  shamisen: insDef('plucked_string', 'plucked_strings',
    'Japanese spike lute with taut drum-skin slap, bachi strike, and signature sawari buzz', {
      excitation: 'nail', pick_pos: 0.14, damping: 0.36, stiffness: 0.16, ring_s: 1.15,
      buzz: 0.62, slap: 0.74, brightness: 0.82,
      body_mix: 0.7, body_freqs: [480, 1380, 2850], body_qs: [5.2, 4.4, 3.0],
      body_g1: 0.74, body_g2: 0.68, body_g3: 0.45, release: 0.16, stereo_width: 0.22, gain: 0.76,
      range: [48, 84], demo_note: 60,
    }),
  biwa: insDef('plucked_string', 'plucked_strings',
    'Short-necked Japanese biwa with heavy buzzing sawari drone and aggressive wooden plectrum strikes', {
      excitation: 'plectrum', pick_pos: 0.16, damping: 0.28, stiffness: 0.18, ring_s: 2.3,
      buzz: 0.9, nail_snap: 0.82, sympathetic: 0.45, brightness: 0.78,
      body_mix: 0.66, body_freqs: [205, 640, 1920], body_qs: [4.6, 4.2, 3.0],
      body_g1: 0.72, body_g2: 0.65, body_g3: 0.48, release: 0.32, stereo_width: 0.32, gain: 0.74,
      range: [43, 79], demo_note: 57,
    }),
  sasando: insDef('plucked_string', 'plucked_strings',
    'Indonesian tube zither with lontar-leaf resonator producing delicate bell-like harp shimmer', {
      excitation: 'finger', pick_pos: 0.25, damping: 0.2, stiffness: 0.18, ring_s: 3.2,
      sympathetic: 0.55, brightness: 0.74,
      body_mix: 0.52, body_freqs: [310, 940, 2750], body_qs: [4.0, 4.5, 3.8],
      body_g1: 0.58, body_g2: 0.56, body_g3: 0.54, release: 0.52, stereo_width: 0.66, gain: 0.74,
      range: [48, 91], demo_note: 64,
    }),

  // ==========================================================================
  // 2. STRUCK STRINGS (3)
  // ==========================================================================
  dulcimer: insDef('plucked_string', 'struck_strings',
    'Hammered dulcimer / cimbalom / yangqin with shimmering undamped metallic struck courses', {
      excitation: 'hammer_hard', pick_pos: 0.15, damping: 0.14, stiffness: 0.28, ring_s: 3.9,
      course_mix: 0.82, course_semi: 0, course_cents: 8, sympathetic: 0.52, brightness: 0.88,
      body_mix: 0.48, body_freqs: [185, 580, 2100], body_qs: [3.4, 3.6, 2.8],
      body_g1: 0.58, body_g2: 0.55, body_g3: 0.54, release: 0.65, stereo_width: 0.6, gain: 0.74,
      range: [45, 93], demo_note: 62,
    }),
  berimbau: insDef('plucked_string', 'struck_strings',
    'Brazilian single-string musical bow with gourd resonator, buzzing coin stop, and caxixi rattle', {
      excitation: 'hammer_hard', pick_pos: 0.18, damping: 0.26, stiffness: 0.22, ring_s: 1.6,
      buzz: 0.72, nail_snap: 0.65, brightness: 0.74, glide: 0.06,
      body_mix: 0.74, body_freqs: [290, 860, 2450], body_qs: [6.2, 5.4, 3.2],
      body_g1: 0.82, body_g2: 0.74, body_g3: 0.36, release: 0.22, stereo_width: 0.22, gain: 0.76,
      range: [48, 76], demo_note: 57,
    }),
  chapman_stick: insDef('plucked_string', 'struck_strings',
    'Two-handed tapped Chapman Stick with crisp piano-like magnetic attack and extended bass-to-treble range', {
      excitation: 'tap', pick_pos: 0.25, damping: 0.18, stiffness: 0.14, ring_s: 3.5,
      pickup: true, pickup_hz: 2450, pickup_q: 2.0, overdrive: 0.35, cab_hz: 6200,
      brightness: 0.76, vel_drive: 0.35, release: 0.28, stereo_width: 0.42, gain: 0.76,
      range: [28, 88], demo_note: 60,
    }),

  // ==========================================================================
  // 3. BOWED STRINGS (12)
  // ==========================================================================
  violin: insDef('bowed_string', 'bowed_strings',
    'Solo orchestral violin with bright wooden Helmholtz body, singing bridge hill, and expressive vibrato', {
      bow_pos: 0.12, bow_pressure: 0.68, bow_attack: 0.042, rosin_noise: 0.14, rosin_hz: 3100,
      brightness: 0.78, vibrato: 0.32, vibrato_rate: 5.6, vibrato_delay: 0.18,
      body_freqs: [276, 492, 2650], body_qs: [4.2, 4.4, 3.4],
      body_g1: 0.82, body_g2: 0.58, body_g3: 0.52, dry_mix: 0.3, release: 0.34, stereo_width: 0.24, gain: 0.76,
      range: [55, 96], demo_note: 67,
    }),
  viola: insDef('bowed_string', 'bowed_strings',
    'Warm dark solo viola with rich alto wood cavity and mellow bridge resonance', {
      bow_pos: 0.14, bow_pressure: 0.66, bow_attack: 0.048, rosin_noise: 0.13, rosin_hz: 2300,
      brightness: 0.58, vibrato: 0.28, vibrato_rate: 5.1, vibrato_delay: 0.2,
      body_freqs: [222, 385, 1920], body_qs: [4.5, 5.0, 3.0],
      body_g1: 0.66, body_g2: 0.72, body_g3: 0.42, dry_mix: 0.22, release: 0.36, stereo_width: 0.24, gain: 0.78,
      range: [48, 86], demo_note: 60,
    }),
  cello: insDef('bowed_string', 'bowed_strings',
    'Deep expressive solo cello with resonant chest cavity and warm singing baritone presence', {
      bow_pos: 0.15, bow_pressure: 0.72, bow_attack: 0.055, rosin_noise: 0.12, rosin_hz: 1650,
      brightness: 0.48, vibrato: 0.3, vibrato_rate: 4.8, vibrato_delay: 0.2,
      body_freqs: [106, 214, 1380], body_qs: [4.8, 5.2, 2.8],
      body_g1: 0.78, body_g2: 0.72, body_g3: 0.38, dry_mix: 0.26, release: 0.42, stereo_width: 0.24, gain: 0.8,
      range: [36, 76], demo_note: 48,
    }),
  double_bass: insDef('bowed_string', 'bowed_strings',
    'Orchestral bowed contrabass with massive low cavity resonance and dark woody rosin weight', {
      bow_pos: 0.17, bow_pressure: 0.78, bow_attack: 0.072, rosin_noise: 0.11, rosin_hz: 980,
      brightness: 0.3, vibrato: 0.16, vibrato_rate: 4.2, vibrato_delay: 0.24,
      body_freqs: [68, 136, 720], body_qs: [4.2, 4.4, 2.4],
      body_g1: 0.88, body_g2: 0.72, body_g3: 0.24, dry_mix: 0.32, release: 0.46, stereo_width: 0.16, gain: 0.84,
      range: [28, 60], demo_note: 40,
    }),
  erhu: insDef('bowed_string', 'bowed_strings',
    'Chinese two-stringed erhu with snakeskin resonator producing a crying vocal nasal timbre', {
      bow_pos: 0.11, bow_pressure: 0.64, bow_attack: 0.045, rosin_noise: 0.16, rosin_hz: 2800,
      scoop_semi: -1.4, scoop_s: 0.055, brightness: 0.72, vibrato: 0.52, vibrato_rate: 5.9, vibrato_delay: 0.12,
      glide: 0.1, body_freqs: [860, 1980, 3450], body_qs: [6.8, 7.2, 4.2],
      body_g1: 1.05, body_g2: 0.95, body_g3: 0.42, dry_mix: 0.18, release: 0.3, stereo_width: 0.2, gain: 0.95,
      range: [62, 96], demo_note: 67,
    }),
  morin_khuur: insDef('bowed_string', 'bowed_strings',
    'Mongolian horsehead fiddle with deep breathy raspy horsehair bow noise and open wooden box', {
      bow_pos: 0.18, bow_pressure: 0.76, bow_attack: 0.058, rosin_noise: 0.38, rosin_hz: 1550,
      scoop_semi: -0.9, scoop_s: 0.05, brightness: 0.52, vibrato: 0.28, vibrato_rate: 4.9,
      body_freqs: [185, 680, 1780], body_qs: [4.2, 4.6, 2.8],
      body_g1: 0.78, body_g2: 0.7, body_g3: 0.4, dry_mix: 0.26, release: 0.38, stereo_width: 0.28, gain: 0.78,
      range: [43, 79], demo_note: 55,
    }),
  hurdy_gurdy: insDef('bowed_string', 'bowed_strings',
    'Mechanical wheel-bowed hurdy-gurdy with continuous drone strings and buzzing trompette bridge', {
      bow_pos: 0.1, bow_pressure: 0.82, bow_attack: 0.028, rosin_noise: 0.26, rosin_hz: 2400,
      drone_mix: 0.72, drone_semi: -12, trompette_buzz: 0.78, brightness: 0.76,
      body_freqs: [260, 740, 2250], body_qs: [4.2, 4.5, 3.0],
      body_g1: 0.65, body_g2: 0.7, body_g3: 0.52, dry_mix: 0.32, release: 0.28, stereo_width: 0.4, gain: 0.72,
      range: [50, 86], demo_note: 62,
    }),
  nyckelharpa: insDef('bowed_string', 'bowed_strings',
    'Swedish keyed fiddle with crisp key-tangent click and haunting silver sympathetic shimmer', {
      bow_pos: 0.13, bow_pressure: 0.65, bow_attack: 0.036, rosin_noise: 0.16, rosin_hz: 3200,
      sympathetic: 0.78, key_click: 0.52, brightness: 0.82, vibrato: 0.24, vibrato_rate: 5.4,
      body_freqs: [295, 590, 2850], body_qs: [4.8, 5.0, 3.6],
      body_g1: 0.56, body_g2: 0.66, body_g3: 0.64, dry_mix: 0.22, release: 0.52, stereo_width: 0.54, gain: 0.74,
      range: [48, 88], demo_note: 62,
    }),
  hardanger_fiddle: insDef('bowed_string', 'bowed_strings',
    'Norwegian Hardanger violin with lush ghostly sympathetic under-string harmonic halo', {
      bow_pos: 0.11, bow_pressure: 0.7, bow_attack: 0.038, rosin_noise: 0.15, rosin_hz: 3000,
      sympathetic: 0.92, brightness: 0.84, vibrato: 0.3, vibrato_rate: 5.5,
      body_freqs: [305, 540, 2780], body_qs: [4.6, 5.2, 3.8],
      body_g1: 0.54, body_g2: 0.66, body_g3: 0.64, dry_mix: 0.24, release: 0.58, stereo_width: 0.62, gain: 0.74,
      range: [55, 96], demo_note: 67,
    }),
  sarangi: insDef('bowed_string', 'bowed_strings',
    'Indian fretless bowed sarangi with ultra-vocal weeping glides and dense sympathetic resonance', {
      bow_pos: 0.14, bow_pressure: 0.68, bow_attack: 0.052, rosin_noise: 0.2, rosin_hz: 2200,
      sympathetic: 0.88, scoop_semi: -1.8, scoop_s: 0.075, brightness: 0.64,
      vibrato: 0.45, vibrato_rate: 5.2, glide: 0.12,
      body_freqs: [640, 1480, 2750], body_qs: [6.2, 6.4, 3.8],
      body_g1: 0.8, body_g2: 0.78, body_g3: 0.42, dry_mix: 0.16, release: 0.52, stereo_width: 0.54, gain: 0.76,
      range: [48, 84], demo_note: 60,
    }),
  viol_da_gamba: insDef('bowed_string', 'bowed_strings',
    'Baroque fretted six-string viol da gamba with soft reedy gut-string intimacy', {
      bow_pos: 0.19, bow_pressure: 0.52, bow_attack: 0.052, rosin_noise: 0.15, rosin_hz: 1950,
      brightness: 0.54, vibrato: 0.14, vibrato_rate: 4.5,
      body_freqs: [148, 340, 1520], body_qs: [4.4, 4.8, 3.0],
      body_g1: 0.68, body_g2: 0.7, body_g3: 0.46, dry_mix: 0.24, release: 0.36, stereo_width: 0.26, gain: 0.78,
      range: [38, 76], demo_note: 52,
    }),
  baryton: insDef('bowed_string', 'bowed_strings',
    'Classical baryton viol combining warm bowed tone with harp-like plucked sympathetic strings', {
      bow_pos: 0.16, bow_pressure: 0.58, bow_attack: 0.045, rosin_noise: 0.14, rosin_hz: 2100,
      sympathetic: 0.68, baryton_pluck: 0.75, brightness: 0.62, vibrato: 0.18, vibrato_rate: 4.8,
      body_freqs: [162, 390, 1680], body_qs: [4.4, 4.8, 3.0],
      body_g1: 0.66, body_g2: 0.68, body_g3: 0.46, dry_mix: 0.25, release: 0.48, stereo_width: 0.48, gain: 0.76,
      range: [38, 79], demo_note: 55,
    }),

  // ==========================================================================
  // 4. WOODWINDS / AIR-JET (10)
  // ==========================================================================
  concert_flute: insDef('air_jet', 'woodwinds',
    'Pure airy silver concert flute with clean fundamental, gentle chiff, and silver vibrato', {
      jet_drive: 0.42, h2_amt: 0.24, h3_amt: 0.07, breath_noise: 0.14, chiff_amt: 0.36,
      chiff_mult: 2.3, chiff_decay: 0.028, breath_hz: 2900, jet_attack: 0.028,
      brightness: 0.68, vibrato: 0.28, vibrato_rate: 5.3, release: 0.2, stereo_width: 0.18, gain: 0.8,
      range: [60, 96], demo_note: 72,
    }),
  pan_flute: insDef('air_jet', 'woodwinds',
    'Andean pan flute with prominent breathy air flow and brisk open-pipe attack chiff', {
      jet_drive: 0.32, h2_amt: 0.14, h3_amt: 0.11, breath_noise: 0.42, chiff_amt: 0.68,
      chiff_mult: 2.8, chiff_decay: 0.042, breath_hz: 2350, jet_attack: 0.022,
      brightness: 0.6, vibrato: 0.22, vibrato_rate: 5.0, release: 0.22, stereo_width: 0.28, gain: 0.8,
      range: [57, 93], demo_note: 67,
    }),
  shakuhachi: insDef('air_jet', 'woodwinds',
    'Japanese bamboo shakuhachi with heavy expressive breath turbulence, sharp chiff, and pitch scoop', {
      jet_drive: 0.58, h2_amt: 0.28, h3_amt: 0.16, breath_noise: 0.56, chiff_amt: 0.88,
      chiff_mult: 2.1, chiff_decay: 0.055, breath_hz: 1950, jet_attack: 0.036, scoop_semi: -1.6,
      brightness: 0.56, vibrato: 0.32, vibrato_rate: 4.8, glide: 0.1, release: 0.28, stereo_width: 0.24, gain: 0.78,
      range: [55, 86], demo_note: 62,
    }),
  ney: insDef('air_jet', 'woodwinds',
    'Middle Eastern end-blown reed ney with smoky breathy lows and microtonal vocal expression', {
      jet_drive: 0.5, h2_amt: 0.32, h3_amt: 0.14, breath_noise: 0.48, chiff_amt: 0.62,
      chiff_mult: 2.5, chiff_decay: 0.045, breath_hz: 2200, jet_attack: 0.034, scoop_semi: -1.0,
      brightness: 0.52, vibrato: 0.36, vibrato_rate: 5.5, glide: 0.09, release: 0.26, stereo_width: 0.22, gain: 0.78,
      range: [55, 88], demo_note: 64,
    }),
  ocarina: insDef('air_jet', 'woodwinds',
    'Closed-chamber ceramic vessel ocarina with pure hollow near-sine tone and zero harsh overtones', {
      jet_drive: 0.06, h2_amt: 0.03, h3_amt: 0.01, breath_noise: 0.16, chiff_amt: 0.22,
      chiff_mult: 1.8, chiff_decay: 0.022, breath_hz: 1650, jet_attack: 0.024,
      brightness: 0.32, vibrato: 0.24, vibrato_rate: 5.4, release: 0.18, stereo_width: 0.14, gain: 0.82,
      range: [60, 88], demo_note: 72,
    }),
  tin_whistle: insDef('air_jet', 'woodwinds',
    'Irish tin whistle fipple flute with crisp bright metallic chiff and agile airy chime', {
      jet_drive: 0.56, h2_amt: 0.36, h3_amt: 0.16, breath_noise: 0.22, chiff_amt: 0.58,
      chiff_mult: 3.1, chiff_decay: 0.02, breath_hz: 3800, jet_attack: 0.014,
      brightness: 0.86, vibrato: 0.18, vibrato_rate: 5.8, release: 0.14, stereo_width: 0.18, gain: 0.78,
      range: [62, 98], demo_note: 74,
    }),
  recorder: insDef('air_jet', 'woodwinds',
    'Wooden baroque recorder fipple flute with sweet pure fundamental and soft woody breath', {
      jet_drive: 0.24, h2_amt: 0.12, h3_amt: 0.09, breath_noise: 0.16, chiff_amt: 0.32,
      chiff_mult: 2.2, chiff_decay: 0.024, breath_hz: 2400, jet_attack: 0.018,
      brightness: 0.48, vibrato: 0.1, vibrato_rate: 4.8, release: 0.16, stereo_width: 0.16, gain: 0.8,
      range: [60, 96], demo_note: 72,
    }),
  bansuri: insDef('air_jet', 'woodwinds',
    'Indian side-blown bamboo bansuri with warm breathy lows and fluid microtonal glides', {
      jet_drive: 0.38, h2_amt: 0.22, h3_amt: 0.06, breath_noise: 0.34, chiff_amt: 0.42,
      chiff_mult: 2.0, chiff_decay: 0.036, breath_hz: 1850, jet_attack: 0.038, scoop_semi: -1.2,
      brightness: 0.48, vibrato: 0.26, vibrato_rate: 4.9, glide: 0.12, release: 0.28, stereo_width: 0.22, gain: 0.8,
      range: [52, 86], demo_note: 62,
    }),
  dizi: insDef('air_jet', 'woodwinds',
    'Chinese bamboo dizi flute with vibrating dimo reed membrane adding a bright buzzing edge', {
      jet_drive: 0.62, h2_amt: 0.34, h3_amt: 0.22, breath_noise: 0.2, chiff_amt: 0.48,
      chiff_mult: 2.9, chiff_decay: 0.025, breath_hz: 3400, dimo_buzz: 0.82,
      formant2_hz: 3650, formant2_q: 4.2, jet_attack: 0.02,
      brightness: 0.88, vibrato: 0.3, vibrato_rate: 5.8, release: 0.18, stereo_width: 0.22, gain: 0.76,
      range: [60, 96], demo_note: 72,
    }),
  didgeridoo: insDef('air_jet', 'woodwinds',
    'Australian didgeridoo low eucalyptus drone modulated by moving vocal-tract vowel formants', {
      didg_mode: true, didg_rate: 1.9, jet_attack: 0.085, slow_attack: true,
      brightness: 0.56, release: 0.36, stereo_width: 0.24, gain: 0.8,
      range: [32, 60], demo_note: 40,
    }),

  // ==========================================================================
  // 5. REEDS (13)
  // ==========================================================================
  clarinet: insDef('reed_wind', 'reeds',
    'Cylindrical-bore single-reed clarinet dominated by hollow woody odd harmonics', {
      bore: 'cylindrical', even_mix: 0.015, reed_stiff: 2.8, formant_mix: 0.45,
      formants: [1180, 2750], formant_qs: [2.6, 3.2], lp_hz: 4800, breath_noise: 0.06,
      reed_attack: 0.022, brightness: 0.56, vibrato: 0.12, vibrato_rate: 5.0, release: 0.18,
      stereo_width: 0.16, gain: 0.8, range: [50, 91], demo_note: 60,
    }),
  contrabass_clarinet: insDef('reed_wind', 'reeds',
    'Sub-octave cylindrical contrabass clarinet with dark woody odd harmonics and rattling low reed growl', {
      bore: 'cylindrical', even_mix: 0.03, reed_stiff: 3.4, formant_mix: 0.52,
      formants: [420, 1180], formant_qs: [3.2, 3.0], lp_hz: 2400, breath_noise: 0.1,
      growl_rate: 26, growl_depth: 0.68, reed_attack: 0.042, brightness: 0.36, release: 0.28,
      stereo_width: 0.16, gain: 0.82, range: [24, 58], demo_note: 36,
    }),
  alto_sax: insDef('reed_wind', 'reeds',
    'Conical-bore alto saxophone rich in odd and even harmonics with vocal brassy edge', {
      bore: 'conical', even_mix: 0.86, reed_stiff: 2.7, formant_mix: 0.62,
      formants: [920, 2380], formant_qs: [3.2, 3.4], lp_hz: 6200, breath_noise: 0.1,
      reed_attack: 0.024, brightness: 0.7, vibrato: 0.3, vibrato_rate: 5.4, glide: 0.06,
      release: 0.2, stereo_width: 0.18, gain: 0.78, range: [49, 84], demo_note: 60,
    }),
  tenor_sax: insDef('reed_wind', 'reeds',
    'Warm smoky conical tenor saxophone with rich breathy chest formant and singing jazz vibrato', {
      bore: 'conical', even_mix: 0.82, reed_stiff: 2.5, formant_mix: 0.66,
      formants: [640, 1780], formant_qs: [3.4, 3.2], lp_hz: 4800, breath_noise: 0.14,
      reed_attack: 0.028, brightness: 0.58, vibrato: 0.34, vibrato_rate: 5.0, glide: 0.07,
      release: 0.24, stereo_width: 0.18, gain: 0.8, range: [44, 79], demo_note: 55,
    }),
  baritone_sax: insDef('reed_wind', 'reeds',
    'Deep growling baritone saxophone with punchy honking conical low-mid presence', {
      bore: 'conical', even_mix: 0.9, reed_stiff: 3.3, formant_mix: 0.68,
      formants: [410, 1320], formant_qs: [3.6, 3.0], lp_hz: 3600, breath_noise: 0.12,
      growl_rate: 31, growl_depth: 0.32, reed_attack: 0.032, brightness: 0.5,
      vibrato: 0.2, vibrato_rate: 4.6, release: 0.26, stereo_width: 0.18, gain: 0.82,
      range: [36, 72], demo_note: 48,
    }),
  oboe: insDef('reed_wind', 'reeds',
    'Narrow conical double-reed oboe with piercing nasal formants and prominent upper harmonics', {
      bore: 'conical', even_mix: 0.92, reed_stiff: 3.6, fund_cut: 0.45, formant_mix: 0.78,
      formants: [1180, 2920], formant_qs: [5.4, 5.0], lp_hz: 7800, breath_noise: 0.05,
      reed_attack: 0.022, brightness: 0.8, vibrato: 0.26, vibrato_rate: 5.5, release: 0.18,
      stereo_width: 0.16, gain: 0.78, range: [58, 91], demo_note: 67,
    }),
  bassoon: insDef('reed_wind', 'reeds',
    'Deep dry woody double-reed bassoon with distinctive baritone vocal formant', {
      bore: 'conical', even_mix: 0.84, reed_stiff: 2.9, fund_cut: 0.22, formant_mix: 0.72,
      formants: [475, 1180], formant_qs: [4.8, 4.2], lp_hz: 3600, breath_noise: 0.06,
      reed_attack: 0.03, brightness: 0.46, vibrato: 0.18, vibrato_rate: 4.8, release: 0.22,
      stereo_width: 0.16, gain: 0.82, range: [34, 72], demo_note: 48,
    }),
  contrabassoon: insDef('reed_wind', 'reeds',
    'Sub-octave double-reed contrabassoon with gravelly rattling low-end woody growl', {
      bore: 'conical', even_mix: 0.88, reed_stiff: 3.8, fund_cut: 0.18, formant_mix: 0.7,
      formants: [285, 840], formant_qs: [4.4, 3.8], lp_hz: 2200, breath_noise: 0.09,
      growl_rate: 23, growl_depth: 0.74, reed_attack: 0.048, brightness: 0.34, release: 0.3,
      stereo_width: 0.16, gain: 0.84, range: [22, 55], demo_note: 34,
    }),
  duduk: insDef('reed_wind', 'reeds',
    'Armenian cylindrical apricot-wood double-reed duduk with warm mournful velvety vocal timbre', {
      bore: 'cylindrical', even_mix: 0.18, reed_stiff: 2.1, formant_mix: 0.74,
      formants: [620, 1420], formant_qs: [4.8, 4.6], lp_hz: 3200, breath_noise: 0.14,
      bend_onset: -1.1, reed_attack: 0.055, brightness: 0.4, vibrato: 0.36, vibrato_rate: 5.1,
      glide: 0.11, release: 0.34, stereo_width: 0.22, gain: 0.8, range: [53, 74], demo_note: 60,
    }),
  shehnai: insDef('reed_wind', 'reeds',
    'Indian conical double-reed shehnai / zurna horn with piercing festive nasal wail', {
      bore: 'conical', even_mix: 0.95, reed_stiff: 4.8, fund_cut: 0.52, formant_mix: 0.8,
      formants: [1580, 3350], formant_qs: [5.6, 5.2], lp_hz: 9200, breath_noise: 0.08,
      bend_onset: -1.5, reed_attack: 0.02, brightness: 0.9, vibrato: 0.42, vibrato_rate: 6.2,
      glide: 0.08, release: 0.2, stereo_width: 0.2, gain: 0.74, range: [57, 88], demo_note: 65,
    }),
  suona: insDef('reed_wind', 'reeds',
    'Chinese brass-belled conical double-reed suona with searing bright cutting celebratory tone', {
      bore: 'conical', even_mix: 0.96, reed_stiff: 5.4, fund_cut: 0.56, formant_mix: 0.82,
      formants: [1920, 3950], formant_qs: [5.8, 5.0], lp_hz: 10800, breath_noise: 0.07,
      bend_onset: 0.8, reed_attack: 0.016, brightness: 0.95, vibrato: 0.38, vibrato_rate: 6.5,
      release: 0.16, stereo_width: 0.2, gain: 0.72, range: [60, 91], demo_note: 67,
    }),
  highland_bagpipes: insDef('reed_wind', 'reeds',
    'Great Highland bagpipes with piercing reeded chanter over continuous octave and fifth drones', {
      bore: 'conical', even_mix: 0.94, reed_stiff: 4.5, fund_cut: 0.35, formant_mix: 0.74,
      formants: [1420, 3100], formant_qs: [4.8, 4.4], lp_hz: 8200, breath_noise: 0.06,
      drone_mix: 0.82, drone_semi: -12, velocity_sensitive: false, reed_attack: 0.014,
      brightness: 0.86, release: 0.24, stereo_width: 0.42, gain: 0.72, range: [67, 81], demo_note: 69,
    }),
  uilleann_pipes: insDef('reed_wind', 'reeds',
    'Irish bellows-blown uilleann pipes with sweeter, warmer indoor chanter and mellow drones', {
      bore: 'conical', even_mix: 0.8, reed_stiff: 3.1, fund_cut: 0.22, formant_mix: 0.68,
      formants: [1080, 2380], formant_qs: [4.4, 4.0], lp_hz: 5800, breath_noise: 0.05,
      drone_mix: 0.65, drone_semi: -12, velocity_sensitive: false, reed_attack: 0.018,
      brightness: 0.68, release: 0.26, stereo_width: 0.38, gain: 0.76, range: [62, 86], demo_note: 64,
    }),

  // ==========================================================================
  // 6. FREE REEDS (8)
  // ==========================================================================
  harmonica: insDef('reed_wind', 'free_reeds',
    'Blues/diatonic metal free-reed harmonica with expressive breath bend and throat vibrato', {
      bore: 'free_reed', reed_stiff: 3.2, formant_mix: 0.62, formants: [1350, 2950], formant_qs: [4.0, 3.8],
      lp_hz: 6800, breath_noise: 0.14, bend_onset: -0.7, reed_attack: 0.018,
      brightness: 0.76, vibrato: 0.42, vibrato_rate: 5.8, glide: 0.06, release: 0.16,
      stereo_width: 0.18, gain: 0.78, range: [60, 96], demo_note: 64,
    }),
  accordion: insDef('reed_wind', 'free_reeds',
    'Bellows-driven French musette accordion with detuned reed chorus and mechanical key clacks', {
      bore: 'free_reed', reed_stiff: 2.8, musette_voices: 3, musette_cents: 13, key_click: 0.48,
      formant_mix: 0.54, formants: [920, 2250], formant_qs: [3.2, 3.0], lp_hz: 6400, breath_noise: 0.06,
      reed_attack: 0.02, brightness: 0.72, release: 0.22, stereo_width: 0.46, gain: 0.76,
      range: [41, 88], demo_note: 60,
    }),
  bandoneon: insDef('reed_wind', 'free_reeds',
    'Argentine tango button bandoneon with punchy sharp dry attack and intense octave-reed bite', {
      bore: 'free_reed', reed_stiff: 3.6, musette_voices: 1, octave_reed: 0.52, key_click: 0.66,
      formant_mix: 0.62, formants: [1120, 2680], formant_qs: [3.8, 3.6], lp_hz: 7400, breath_noise: 0.07,
      reed_attack: 0.01, brightness: 0.8, release: 0.16, stereo_width: 0.34, gain: 0.76,
      range: [38, 86], demo_note: 60,
    }),
  concertina: insDef('reed_wind', 'free_reeds',
    'Hexagonal English/Anglo button concertina with snappy folk reed articulation and bright body', {
      bore: 'free_reed', reed_stiff: 3.3, musette_voices: 2, musette_cents: 5, key_click: 0.62,
      formant_mix: 0.58, formants: [1280, 3050], formant_qs: [3.6, 3.4], lp_hz: 7800, breath_noise: 0.08,
      reed_attack: 0.009, brightness: 0.84, release: 0.14, stereo_width: 0.32, gain: 0.76,
      range: [50, 91], demo_note: 64,
    }),
  melodica: insDef('reed_wind', 'free_reeds',
    'Breath-blown plastic-body melodica with charming toy-like nasal reed buzz and airy bite', {
      bore: 'free_reed', reed_stiff: 3.1, musette_voices: 1, key_click: 0.36,
      formant_mix: 0.68, formants: [1380, 2720], formant_qs: [4.8, 3.8], lp_hz: 5800, breath_noise: 0.18,
      reed_attack: 0.014, brightness: 0.7, vibrato: 0.18, vibrato_rate: 5.5, release: 0.14,
      stereo_width: 0.18, gain: 0.78, range: [53, 89], demo_note: 62,
    }),
  hulusi: insDef('reed_wind', 'free_reeds',
    'Chinese gourd free-reed hulusi with smooth mellow clarinet-like melody over soft constant drones', {
      bore: 'free_reed', reed_stiff: 1.6, musette_voices: 1, drone_mix: 0.42, drone_semi: -5,
      formant_mix: 0.64, formants: [740, 1620], formant_qs: [4.2, 3.8], lp_hz: 3600, breath_noise: 0.1,
      reed_attack: 0.032, brightness: 0.44, vibrato: 0.28, vibrato_rate: 5.2, release: 0.24,
      stereo_width: 0.32, gain: 0.78, range: [57, 79], demo_note: 62,
    }),
  sheng: insDef('reed_wind', 'free_reeds',
    'Chinese brass-reed bamboo mouth organ sheng with crisp sparkling chordal pipe clarity', {
      bore: 'free_reed', reed_stiff: 2.9, musette_voices: 1, octave_reed: 0.34,
      formant_mix: 0.66, formants: [1620, 3550], formant_qs: [5.2, 4.6], lp_hz: 8600, breath_noise: 0.09,
      reed_attack: 0.015, brightness: 0.84, release: 0.2, stereo_width: 0.38, gain: 0.76,
      range: [55, 91], demo_note: 64,
    }),
  khaen: insDef('reed_wind', 'free_reeds',
    'Lao/Thai long bamboo mouth organ khaen with warm earthy reedy drones and hollow pipe chime', {
      bore: 'free_reed', reed_stiff: 2.5, musette_voices: 2, musette_cents: 6, drone_mix: 0.38, drone_semi: -12,
      formant_mix: 0.62, formants: [980, 2240], formant_qs: [4.4, 4.0], lp_hz: 5800, breath_noise: 0.12,
      reed_attack: 0.022, brightness: 0.64, release: 0.24, stereo_width: 0.42, gain: 0.76,
      range: [50, 84], demo_note: 60,
    }),

  // ==========================================================================
  // 7. BRASS (15)
  // ==========================================================================
  trumpet: insDef('lip_brass', 'brass',
    'Bright directional concert Bb trumpet with crisp lip attack and brilliant high-velocity blare', {
      cutoff_hz: 4400, buzz: 0.45, conical: 0.15, bell_mix: 0.58,
      bell_f1: 1220, bell_f2: 2680, bell_q1: 2.6, bell_q2: 2.8, lip_attack: 0.022,
      brightness: 0.82, vibrato: 0.2, vibrato_rate: 5.5, vel_drive: 0.72, release: 0.18,
      stereo_width: 0.16, gain: 0.78, range: [52, 86], demo_note: 64,
    }),
  trumpet_harmon_mute: insDef('lip_brass', 'brass',
    'Jazz Harmon-muted trumpet with extreme narrow bandpass resonance and metallic stemless buzz', {
      cutoff_hz: 5200, buzz: 0.92, conical: 0.08, bell_mix: 0.45, muted_bell: true,
      mute_hz: 2350, mute_q: 4.8, mute_mix: 0.92, bell_f1: 1820, bell_f2: 3420, bell_q1: 3.8, bell_q2: 3.6,
      lip_attack: 0.018, brightness: 0.88, vibrato: 0.22, vibrato_rate: 5.3, release: 0.16,
      stereo_width: 0.16, gain: 0.76, range: [55, 86], demo_note: 64,
    }),
  trumpet_cup_mute: insDef('lip_brass', 'brass',
    'Warm cup-muted trumpet with muffled velvety midrange bandpass and gentle jazz edge', {
      cutoff_hz: 2800, buzz: 0.35, conical: 0.35, bell_mix: 0.55, muted_bell: true,
      mute_hz: 1280, mute_q: 2.4, mute_mix: 0.76, bell_f1: 980, bell_f2: 2050, bell_q1: 2.6, bell_q2: 2.4,
      lip_attack: 0.028, brightness: 0.52, vibrato: 0.18, vibrato_rate: 5.1, release: 0.2,
      stereo_width: 0.16, gain: 0.78, range: [52, 84], demo_note: 64,
    }),
  flugelhorn: insDef('lip_brass', 'brass',
    'Wide conical-bore flugelhorn with dark round mellow lyric warmth softer than trumpet', {
      cutoff_hz: 2350, buzz: 0.2, conical: 0.72, bell_mix: 0.58,
      bell_f1: 720, bell_f2: 1580, bell_q1: 2.2, bell_q2: 2.2, lip_attack: 0.036,
      brightness: 0.48, vibrato: 0.24, vibrato_rate: 5.0, release: 0.24,
      stereo_width: 0.18, gain: 0.8, range: [52, 82], demo_note: 60,
    }),
  french_horn: insDef('lip_brass', 'brass',
    'Orchestral French horn with long conical tubing, noble dark blend, and backward-bell warmth', {
      cutoff_hz: 1850, buzz: 0.22, conical: 0.82, bell_mix: 0.62,
      bell_f1: 440, bell_f2: 1080, bell_q1: 2.4, bell_q2: 2.2, lip_attack: 0.048,
      brightness: 0.4, vibrato: 0.12, vibrato_rate: 4.7, release: 0.3,
      stereo_width: 0.24, gain: 0.82, range: [36, 77], demo_note: 55,
    }),
  trombone: insDef('lip_brass', 'brass',
    'Tenor slide trombone with rich brassy mid-low projection and smooth continuous glissando', {
      cutoff_hz: 3100, buzz: 0.52, conical: 0.28, bell_mix: 0.56,
      bell_f1: 620, bell_f2: 1620, bell_q1: 2.4, bell_q2: 2.5, lip_attack: 0.03, glide: 0.1,
      brightness: 0.66, vibrato: 0.16, vibrato_rate: 4.9, vel_drive: 0.68, release: 0.24,
      stereo_width: 0.18, gain: 0.8, range: [40, 74], demo_note: 52,
    }),
  euphonium: insDef('lip_brass', 'brass',
    'Conical-bore baritone euphonium with creamy velvet low-mid fullness rounder than trombone', {
      cutoff_hz: 1750, buzz: 0.18, conical: 0.86, bell_mix: 0.6,
      bell_f1: 390, bell_f2: 960, bell_q1: 2.2, bell_q2: 2.0, lip_attack: 0.042,
      brightness: 0.38, vibrato: 0.22, vibrato_rate: 4.8, release: 0.28,
      stereo_width: 0.2, gain: 0.82, range: [34, 70], demo_note: 48,
    }),
  tuba: insDef('lip_brass', 'brass',
    'Concert contrabass tuba with massive warm foundational sub-bass brass resonance', {
      cutoff_hz: 1120, buzz: 0.28, conical: 0.9, bell_mix: 0.62,
      bell_f1: 215, bell_f2: 540, bell_q1: 2.4, bell_q2: 2.0, lip_attack: 0.055,
      brightness: 0.28, release: 0.32, stereo_width: 0.14, gain: 0.86,
      range: [26, 58], demo_note: 38,
    }),
  sousaphone: insDef('lip_brass', 'brass',
    'Marching-band forward-bell sousaphone with punchier, brighter oompah brass bark than concert tuba', {
      cutoff_hz: 1850, buzz: 0.58, conical: 0.62, bell_mix: 0.58,
      bell_f1: 310, bell_f2: 920, bell_q1: 2.8, bell_q2: 2.6, lip_attack: 0.026,
      brightness: 0.48, vel_drive: 0.6, release: 0.22, stereo_width: 0.16, gain: 0.84,
      range: [28, 58], demo_note: 38,
    }),
  alphorn: insDef('lip_brass', 'brass',
    'Long wooden Alpine alphorn playing pure natural harmonics with hollow pastoral horn echo', {
      cutoff_hz: 1550, buzz: 0.22, conical: 0.78, bell_mix: 0.66,
      bell_f1: 360, bell_f2: 880, bell_q1: 3.4, bell_q2: 2.8, lip_attack: 0.055,
      natural_harmonics: true, natural_base_hz: 65.406, pitch_wobble: 0.25,
      brightness: 0.42, release: 0.42, stereo_width: 0.28, gain: 0.82,
      range: [36, 72], demo_note: 60,
    }),
  shofar: insDef('lip_brass', 'brass',
    'Ancient ram-horn shofar with raw unrefined hollow natural-harmonic blast and organic pitch wobble', {
      cutoff_hz: 2950, buzz: 0.88, conical: 0.35, bell_mix: 0.72,
      bell_f1: 780, bell_f2: 1960, bell_q1: 4.4, bell_q2: 3.8, lip_attack: 0.032,
      natural_harmonics: true, natural_base_hz: 130.813, pitch_wobble: 0.65,
      brightness: 0.72, release: 0.24, stereo_width: 0.22, gain: 0.78,
      range: [48, 79], demo_note: 60,
    }),
  cornett: insDef('lip_brass', 'brass',
    'Renaissance curved wooden cornett blending human-voice warmth with delicate cup-mouthpiece buzz', {
      cutoff_hz: 2650, buzz: 0.34, conical: 0.56, bell_mix: 0.7, wood_body: 0.7,
      bell_f1: 840, bell_f2: 2080, bell_q1: 4.2, bell_q2: 3.6, lip_attack: 0.024,
      brightness: 0.6, vibrato: 0.2, vibrato_rate: 5.2, release: 0.2,
      stereo_width: 0.18, gain: 0.78, range: [57, 88], demo_note: 67,
    }),
  serpent: insDef('lip_brass', 'brass',
    'Historical bass wooden serpent horn with dark woody vocal-brass rumble and soft fuzzy edge', {
      cutoff_hz: 1320, buzz: 0.38, conical: 0.76, bell_mix: 0.72, wood_body: 0.8,
      bell_f1: 310, bell_f2: 860, bell_q1: 4.0, bell_q2: 3.4, lip_attack: 0.048,
      brightness: 0.34, pitch_wobble: 0.22, release: 0.3, stereo_width: 0.18, gain: 0.82,
      range: [33, 62], demo_note: 45,
    }),
  conch_shell: insDef('lip_brass', 'brass',
    'Blown ocean conch shell with hollow spiral cavity formant and raw breathy ceremonial call', {
      cutoff_hz: 1950, buzz: 0.62, conical: 0.5, bell_mix: 0.78,
      bell_f1: 680, bell_f2: 1450, bell_q1: 5.6, bell_q2: 4.4, lip_attack: 0.045,
      pitch_wobble: 0.45, brightness: 0.5, release: 0.32, stereo_width: 0.24, gain: 0.8,
      range: [48, 76], demo_note: 60,
    }),
  vuvuzela: insDef('lip_brass', 'brass',
    'Plastic stadium vuvuzela horn with raw buzzing nasal drone blast and slight chorus rattle', {
      cutoff_hz: 4600, buzz: 1.35, conical: 0.12, bell_mix: 0.68, vuvu_chorus: 0.85,
      bell_f1: 890, bell_f2: 2150, bell_q1: 4.5, bell_q2: 4.0, lip_attack: 0.018,
      pitch_wobble: 0.3, brightness: 0.86, release: 0.16, stereo_width: 0.32, gain: 0.74,
      range: [46, 74], demo_note: 58,
    }),

  // ==========================================================================
  // 8. KEYBOARDS & ELECTRO-MECHANICAL (12)
  // ==========================================================================
  grand_piano: insDef('keyboard', 'keyboards',
    '9-foot concert grand piano with velocity-sensitive felt hammers, stretched strings, and wooden soundboard', {
      sub: 'piano', inharm_b: 0.00024, unison_cents: 1.9, hammer_hard: 0.78, ring_s: 3.1,
      board_mix: 0.36, board_f1: 235, board_f2: 1420, brightness: 0.64,
      vel_drive: 0.32, release: 0.34, stereo_width: 0.38, gain: 0.8,
      range: [21, 108], demo_note: 60,
    }),
  upright_piano: insDef('keyboard', 'keyboards',
    'Warm parlor upright piano with shorter stiffer strings, brighter punchy attack, and intimate cabinet', {
      sub: 'piano', inharm_b: 0.00068, unison_cents: 4.2, hammer_hard: 0.94, ring_s: 2.2,
      board_mix: 0.48, board_f1: 310, board_f2: 1820, brightness: 0.74,
      vel_drive: 0.4, release: 0.26, stereo_width: 0.28, gain: 0.8,
      range: [21, 108], demo_note: 60,
    }),
  honky_tonk_piano: insDef('keyboard', 'keyboards',
    'Saloon honky-tonk tack piano with heavy out-of-tune unison strings and metallic bright attack', {
      sub: 'piano', inharm_b: 0.00095, unison_cents: 19.5, hammer_hard: 1.32, ring_s: 1.95,
      board_mix: 0.42, board_f1: 360, board_f2: 2350, brightness: 0.88,
      vel_drive: 0.52, release: 0.22, stereo_width: 0.48, gain: 0.76,
      range: [21, 108], demo_note: 60,
    }),
  fortepiano: insDef('keyboard', 'keyboards',
    '18th-century Viennese fortepiano with thin leather hammers, crisp articulate attack, and quick wooden fade', {
      sub: 'piano', inharm_b: 0.00045, unison_cents: 2.8, hammer_hard: 1.08, ring_s: 1.28,
      board_mix: 0.52, board_f1: 290, board_f2: 1980, brightness: 0.78,
      vel_drive: 0.25, release: 0.18, stereo_width: 0.3, gain: 0.8,
      range: [29, 89], demo_note: 60,
    }),
  tangent_piano: insDef('keyboard', 'keyboards',
    'Historical tangent piano struck by wooden slips sitting right between harpsichord and fortepiano', {
      sub: 'piano', inharm_b: 0.00062, unison_cents: 3.4, hammer_hard: 1.38, ring_s: 1.45,
      release_click: 0.42, board_mix: 0.5, board_f1: 340, board_f2: 2480, brightness: 0.86,
      vel_drive: 0.35, release: 0.16, stereo_width: 0.3, gain: 0.78,
      range: [29, 89], demo_note: 60,
    }),
  harpsichord: insDef('keyboard', 'keyboards',
    'Baroque quill-plucked harpsichord with zero velocity sensitivity, metallic chime, and jack release click', {
      sub: 'harpsichord', inharm_b: 0.00042, unison_cents: 2.2, hammer_hard: 1.15, ring_s: 1.65,
      release_click: 0.85, board_mix: 0.38, board_f1: 380, board_f2: 2850, brightness: 0.9,
      velocity_sensitive: false, fixed_velocity: true, release: 0.12, stereo_width: 0.32, gain: 0.76,
      range: [29, 89], demo_note: 60,
    }),
  clavinet: insDef('keyboard', 'keyboards',
    'Funky Hohner Clavinet with percussive rubber-tipped tangent strike, hollow pickup bite, and sharp release click', {
      sub: 'clavinet', inharm_b: 0.00035, unison_cents: 0, hammer_hard: 1.25, ring_s: 0.95,
      release_click: 0.95, board_mix: 0.26, board_f1: 420, board_f2: 2650, brightness: 0.88,
      vel_drive: 0.65, release: 0.08, stereo_width: 0.18, gain: 0.78,
      range: [29, 88], demo_note: 60,
    }),
  rhodes: insDef('keyboard', 'keyboards',
    'Fender Rhodes tine-and-tonebar electric piano with glassy bell attack, warm sine sustain, and soft stereo tremolo', {
      sub: 'rhodes', bell_ratio: 7.0, bell_amt: 0.34, bell_decay: 0.075, bark_drive: 1.2,
      ring_s: 2.35, lp_hz: 6800, brightness: 0.62, vel_drive: 0.45, release: 0.34,
      stereo_width: 0.52, gain: 0.8, range: [28, 100], demo_note: 60,
    }),
  wurlitzer: insDef('keyboard', 'keyboards',
    'Wurlitzer 200A struck-metal-reed electric piano with punchy midrange and gritty barking overdrive when played hard', {
      sub: 'wurlitzer', bell_ratio: 5.0, bell_amt: 0.22, bell_decay: 0.048, bark_drive: 3.2,
      ring_s: 1.45, lp_hz: 5200, brightness: 0.72, vel_drive: 0.75, release: 0.22,
      stereo_width: 0.24, gain: 0.78, range: [33, 96], demo_note: 60,
    }),
  celesta: insDef('keyboard', 'keyboards',
    'Orchestral celesta with felt piano hammers striking steel plates for delicate sparkling bell shimmer', {
      sub: 'celesta', inharm_b: 0, unison_cents: 0, hammer_hard: 0.42, ring_s: 1.65,
      board_mix: 0.32, board_f1: 480, board_f2: 2400, brightness: 0.78,
      release: 0.42, stereo_width: 0.36, gain: 0.82, range: [60, 108], demo_note: 72,
    }),
  toy_piano: insDef('modal', 'keyboards',
    'Plinky out-of-tune miniature toy piano with plastic hammers striking tiny metal rods', {
      ratios: [1.0, 2.74, 5.88, 9.95, 14.3], amps: [1.0, 0.56, 0.38, 0.26, 0.16],
      taus: [0.55, 0.32, 0.2, 0.12, 0.07], mallet_amt: 0.58, mallet_hz: 4800, mallet_decay: 0.004,
      brightness: 0.9, detune: 9, release: 0.22, stereo_width: 0.26, gain: 0.78,
      range: [60, 96], demo_note: 72,
    }),
  mellotron: insDef('keyboard', 'keyboards',
    'Vintage analog tape-playback Mellotron with warbly wow/flutter, lo-fi hiss, warm saturation, and 8s tape stop', {
      sub: 'mellotron', wow_depth: 0.0065, tape_cutoff_s: 8.0, board_f2: 1450,
      lp_hz: 3800, hp_hz: 210, brightness: 0.54, release: 0.32, stereo_width: 0.34, gain: 0.78,
      range: [43, 77], demo_note: 60,
    }),

  // ==========================================================================
  // 9. ORGANS (3)
  // ==========================================================================
  hammond_organ: insDef('keyboard', 'organs',
    'Hammond B3 tonewheel organ with 9 additive drawbars, crisp key-click, and 3rd-harmonic percussion', {
      sub: 'hammond', drawbars: [0.95, 0.45, 1.0, 0.72, 0.25, 0.48, 0.12, 0.14, 0.28],
      key_click: 0.72, perc_harm: 4, lp_hz: 8500, velocity_sensitive: false,
      brightness: 0.74, release: 0.06, stereo_width: 0.28, gain: 0.78,
      range: [36, 96], demo_note: 60,
    }),
  pipe_organ: insDef('keyboard', 'organs',
    'Cathedral pipe organ with sub-bass 16-foot pedal, principal ranks, sparkling mixtures, and air-chiff speech', {
      sub: 'pipe_organ', drawbars: [1.0, 0.35, 1.0, 0.85, 0.45, 0.72, 0.3, 0.36, 0.55],
      chiff_amt: 0.65, board_f2: 2600, lp_hz: 11500, velocity_sensitive: false,
      brightness: 0.78, release: 0.48, stereo_width: 0.62, gain: 0.78,
      range: [24, 96], demo_note: 60,
    }),
  harmonium: insDef('reed_wind', 'organs',
    'Foot-pumped Indian/Victorian reed harmonium with warm breathy wheezing sustained chords', {
      bore: 'free_reed', reed_stiff: 2.2, musette_voices: 2, musette_cents: 8, octave_reed: 0.42,
      formant_mix: 0.64, formants: [680, 1680], formant_qs: [3.6, 3.2], lp_hz: 4200, breath_noise: 0.16,
      velocity_sensitive: false, reed_attack: 0.048, brightness: 0.48, release: 0.34,
      stereo_width: 0.36, gain: 0.78, range: [36, 84], demo_note: 60,
    }),

  // ==========================================================================
  // 10. MALLETS & TUNED IDIOPHONES (13)
  // ==========================================================================
  marimba_wood: insDef('modal', 'mallets',
    'Rosewood concert marimba with warm woody fundamental, tuned 4th-harmonic bar, and soft yarn mallet', {
      ratios: [1.0, 4.0, 9.2, 10.0], amps: [1.0, 0.26, 0.07, 0.03],
      taus: [0.58, 0.16, 0.06, 0.035], mallet_amt: 0.24, mallet_hz: 1350, mallet_decay: 0.009,
      brightness: 0.42, release: 0.32, stereo_width: 0.28, gain: 0.84,
      range: [33, 96], demo_note: 60,
    }),
  xylophone: insDef('modal', 'mallets',
    'Bright brittle padauk/rosewood xylophone with prominent 3rd harmonic and crisp hard-mallet snap', {
      ratios: [1.0, 3.0, 6.02, 9.6], amps: [0.9, 0.94, 0.34, 0.16],
      taus: [0.22, 0.17, 0.08, 0.04], mallet_amt: 0.82, mallet_hz: 4600, mallet_decay: 0.004,
      brightness: 0.92, release: 0.16, stereo_width: 0.26, gain: 0.8,
      range: [65, 108], demo_note: 72,
    }),
  vibraphone: insDef('modal', 'mallets',
    'Aluminum-bar jazz vibraphone with long metallic sustain and motor-driven butterfly valve tremolo', {
      ratios: [1.0, 4.0, 9.82, 16.5], amps: [1.0, 0.34, 0.12, 0.05],
      taus: [2.45, 0.95, 0.32, 0.12], motor_rate: 5.5, motor_depth: 0.42,
      mallet_amt: 0.22, mallet_hz: 2100, mallet_decay: 0.008, brightness: 0.64,
      release: 0.65, stereo_width: 0.44, gain: 0.82, range: [53, 89], demo_note: 60,
    }),
  glockenspiel: insDef('modal', 'mallets',
    'Steel-bar orchestral glockenspiel with piercing crystalline beam overtones and long sparkle', {
      ratios: [1.0, 2.756, 5.404, 8.933], amps: [1.0, 0.48, 0.28, 0.14],
      taus: [1.85, 0.95, 0.46, 0.2], mallet_amt: 0.48, mallet_hz: 6800, mallet_decay: 0.003,
      brightness: 0.96, release: 0.72, stereo_width: 0.36, gain: 0.78,
      range: [79, 108], demo_note: 72,
    }),
  kalimba_thumb: insDef('modal', 'mallets',
    'Plucked steel-tine kalimba thumb piano over wooden soundbox with warm thumb-thump transient', {
      ratios: [1.0, 2.02, 6.27, 17.55], amps: [1.0, 0.24, 0.36, 0.1],
      taus: [1.1, 0.48, 0.18, 0.05], mallet_amt: 0.36, mallet_hz: 920, mallet_decay: 0.007,
      buzz: 0.08, brightness: 0.68, release: 0.34, stereo_width: 0.32, gain: 0.82,
      range: [55, 88], demo_note: 64,
    }),
  mbira_dzavadzimu: insDef('modal', 'mallets',
    'Zimbabwean mbira dzavadzimu lamellophone with heavy bottle-cap metallic buzz sizzle', {
      ratios: [1.0, 2.04, 3.08, 5.82, 14.2], amps: [1.0, 0.38, 0.24, 0.32, 0.12],
      taus: [1.35, 0.68, 0.38, 0.22, 0.07], mallet_amt: 0.42, mallet_hz: 1180, mallet_decay: 0.007,
      buzz: 0.76, brightness: 0.74, release: 0.42, stereo_width: 0.4, gain: 0.78,
      range: [48, 84], demo_note: 60,
    }),
  steelpan: insDef('modal', 'mallets',
    'Trinidadian hammered concave steelpan with bright tropical tuned octave/fifth harmonic shimmer', {
      ratios: [1.0, 2.0, 3.0, 4.02, 5.12, 2.98], amps: [1.0, 0.66, 0.38, 0.24, 0.14, 0.18],
      taus: [0.95, 0.68, 0.42, 0.26, 0.16, 0.36], mallet_amt: 0.34, mallet_hz: 2800, mallet_decay: 0.006,
      brightness: 0.84, release: 0.42, stereo_width: 0.42, gain: 0.78,
      range: [50, 91], demo_note: 64,
    }),
  handpan: insDef('modal', 'mallets',
    'Helmholtz-resonating steel handpan / hang drum with warm hollow meditative compound-fifth ring', {
      ratios: [1.0, 2.0, 2.996, 3.98], amps: [1.0, 0.48, 0.32, 0.12],
      taus: [1.75, 1.15, 0.72, 0.35], mallet_amt: 0.28, mallet_hz: 680, mallet_decay: 0.012,
      brightness: 0.5, release: 0.65, stereo_width: 0.46, gain: 0.82,
      range: [48, 79], demo_note: 57,
    }),
  gamelan_bonang: insDef('modal', 'mallets',
    'Javanese gamelan bonang bronze kettle gongs with shimmering ombak detuned beating pairs', {
      ratios: [1.0, 2.01, 2.94, 4.18, 5.62], amps: [1.0, 0.48, 0.3, 0.2, 0.12],
      taus: [1.65, 1.05, 0.58, 0.32, 0.16], beat_hz: 6.4, mallet_amt: 0.38, mallet_hz: 2400, mallet_decay: 0.007,
      brightness: 0.74, release: 0.58, stereo_width: 0.56, gain: 0.78,
      range: [52, 88], demo_note: 64,
    }),
  gamelan_gender: insDef('modal', 'mallets',
    'Javanese gamelan gender suspended bronze metallophone over bamboo tubes with gentle beating pairs', {
      ratios: [1.0, 2.68, 5.12, 8.4], amps: [1.0, 0.36, 0.18, 0.08],
      taus: [2.1, 0.92, 0.4, 0.18], beat_hz: 4.6, mallet_amt: 0.22, mallet_hz: 1650, mallet_decay: 0.009,
      brightness: 0.62, release: 0.68, stereo_width: 0.58, gain: 0.8,
      range: [48, 84], demo_note: 60,
    }),
  gamelan_saron: insDef('modal', 'mallets',
    'Bright cutting gamelan saron bronze slab metallophone struck with wooden mallet and crisp beating shimmer', {
      ratios: [1.0, 2.78, 5.45, 8.95, 12.6], amps: [1.0, 0.58, 0.34, 0.2, 0.1],
      taus: [0.95, 0.52, 0.28, 0.14, 0.07], beat_hz: 7.8, mallet_amt: 0.58, mallet_hz: 4200, mallet_decay: 0.004,
      brightness: 0.9, release: 0.36, stereo_width: 0.5, gain: 0.78,
      range: [60, 91], demo_note: 67,
    }),
  balafon: insDef('modal', 'mallets',
    'West African wooden gourd-resonated balafon with warm marimba tone and spider-silk buzzing sizzle', {
      ratios: [1.0, 3.85, 8.6, 2.05], amps: [1.0, 0.36, 0.14, 0.2],
      taus: [0.54, 0.2, 0.08, 0.28], mallet_amt: 0.42, mallet_hz: 2200, mallet_decay: 0.007,
      buzz: 0.62, brightness: 0.62, release: 0.28, stereo_width: 0.36, gain: 0.8,
      range: [48, 84], demo_note: 60,
    }),
  log_drum: insDef('modal', 'mallets',
    'Hollowed wooden log / slit drum with warm resonant woody thud and hollow pitched overtone', {
      ratios: [1.0, 2.38, 4.15, 5.9], amps: [1.0, 0.38, 0.16, 0.06],
      taus: [0.34, 0.16, 0.07, 0.035], mallet_amt: 0.4, mallet_hz: 1150, mallet_decay: 0.008,
      brightness: 0.42, release: 0.22, stereo_width: 0.24, gain: 0.84,
      range: [40, 76], demo_note: 55,
    }),

  // ==========================================================================
  // 11. BELLS, GONGS & FRICTION IDIOPHONES (6)
  // ==========================================================================
  tubular_bells: insDef('modal', 'bells',
    'Heavy orchestral tubular bells / chimes with complex inharmonic church-bell partial spectrum', {
      ratios: [0.5, 1.0, 1.183, 1.506, 2.0, 2.514, 2.662, 3.011, 4.166],
      amps: [0.45, 0.9, 0.85, 0.65, 1.0, 0.52, 0.44, 0.34, 0.24],
      taus: [3.2, 2.8, 2.2, 1.85, 2.4, 1.4, 1.1, 0.85, 0.55],
      mallet_amt: 0.52, mallet_hz: 3600, mallet_decay: 0.005, brightness: 0.86,
      release: 1.4, stereo_width: 0.5, gain: 0.72, range: [48, 84], demo_note: 60,
    }),
  crotales: insDef('modal', 'bells',
    'Antique bronze crotales discs with laser-sharp ultra-high bell purity and huge sustain', {
      ratios: [1.0, 2.756, 5.404, 8.933, 13.34], amps: [1.0, 0.52, 0.32, 0.18, 0.1],
      taus: [4.2, 2.6, 1.4, 0.65, 0.28], pitch_offset: 12,
      mallet_amt: 0.45, mallet_hz: 8200, mallet_decay: 0.003, brightness: 0.98,
      release: 1.8, stereo_width: 0.46, gain: 0.76, range: [72, 108], demo_note: 72,
    }),
  singing_bowl: insDef('modal', 'bells',
    'Tibetan bronze singing bowl with slow friction-rubbed eerie beating harmonic swell', {
      sub: 'friction', ratios: [1.0, 2.77, 5.43, 8.95], amps: [1.0, 0.42, 0.2, 0.08],
      taus: [3.8, 2.6, 1.4, 0.7], beat_hz: 3.2, friction_attack: 0.22, friction_drive: 0.018,
      slow_attack: true, brightness: 0.56, release: 1.6, stereo_width: 0.56, gain: 0.82,
      range: [48, 84], demo_note: 60,
    }),
  glass_armonica: insDef('modal', 'bells',
    'Friction-rubbed crystal glass armonica with pure ethereal slowly swelling sine-like shimmer', {
      sub: 'friction', ratios: [1.0, 2.0, 3.02, 4.08], amps: [1.0, 0.18, 0.1, 0.04],
      taus: [3.2, 1.9, 0.95, 0.45], beat_hz: 1.4, friction_attack: 0.2, friction_drive: 0.02,
      slow_attack: true, brightness: 0.64, release: 1.2, stereo_width: 0.52, gain: 0.82,
      range: [60, 96], demo_note: 72,
    }),
  tam_tam: insDef('modal', 'bells',
    'Massive hammered bronze tam-tam gong with blooming chaotic inharmonic metallic wash', {
      ratios: [0.63, 1.0, 1.37, 1.71, 2.19, 2.63, 3.24, 3.89, 4.71, 5.83],
      amps: [0.75, 0.85, 0.78, 0.72, 0.66, 0.58, 0.52, 0.46, 0.38, 0.3],
      taus: [4.2, 3.8, 3.5, 3.2, 2.8, 2.4, 2.0, 1.7, 1.4, 1.1], pitch_offset: -12,
      bloom_s: 0.32, slow_attack: true, mallet_amt: 0.38, mallet_hz: 620, mallet_decay: 0.028,
      brightness: 0.78, release: 1.8, stereo_width: 0.68, gain: 0.7, range: [30, 66], demo_note: 48,
    }),
  agogo: insDef('modal', 'bells',
    'Brazilian double metal agogo cowbells with crisp high/low clank and tight dry decay', {
      ratios: [1.0, 1.48, 2.31, 3.62, 5.14], amps: [1.0, 0.68, 0.44, 0.26, 0.14],
      taus: [0.16, 0.11, 0.075, 0.045, 0.025], mallet_amt: 0.72, mallet_hz: 4600, mallet_decay: 0.003,
      brightness: 0.88, release: 0.1, stereo_width: 0.22, gain: 0.8, range: [60, 88], demo_note: 67,
    }),

  // ==========================================================================
  // 12. DRUMS (4)
  // ==========================================================================
  acoustic_drum_kit: insDef('electronic', 'drums',
    'General MIDI acoustic drum kit (36 kick, 38 snare, 42/46 hats, 41/45/48 toms, 49 crash, 51 ride)', {
      sub: 'kit_acoustic', brightness: 0.72, release: 0.18, stereo_width: 0.28, gain: 0.86,
      range: [35, 60], demo_note: 38,
    }),
  timpani: insDef('modal', 'drums',
    'Tunable copper-bowl concert timpani with booming low pitch drop and warm felt mallet thud', {
      ratios: [1.0, 1.5, 1.98, 2.44, 2.91], amps: [1.0, 0.54, 0.34, 0.18, 0.1],
      taus: [1.55, 0.92, 0.54, 0.3, 0.16], pitch_offset: -12, pitch_drop: 0.18, pitch_drop_s: 0.068,
      mallet_amt: 0.56, mallet_hz: 320, mallet_decay: 0.018, brightness: 0.42,
      release: 0.55, stereo_width: 0.26, gain: 0.86, range: [36, 62], demo_note: 48,
    }),
  taiko: insDef('modal', 'drums',
    'Massive Japanese taiko drum with thunderous sub-bass skin impact and wooden rim ka strike', {
      ratios: [1.0, 1.59, 2.14, 2.65, 3.16], amps: [1.0, 0.52, 0.36, 0.22, 0.14],
      taus: [0.82, 0.42, 0.24, 0.14, 0.08], pitch_offset: -18, pitch_drop: 0.38, pitch_drop_s: 0.045,
      mallet_amt: 0.72, mallet_hz: 420, mallet_decay: 0.014, rim_amt: 0.72,
      brightness: 0.52, release: 0.38, stereo_width: 0.32, gain: 0.86, range: [32, 72], demo_note: 48,
    }),
  bodhran: insDef('modal', 'drums',
    'Irish frame drum played with double-ended tipper for warm muffled low thud and hand-pressure bend', {
      ratios: [1.0, 1.54, 2.12, 2.76], amps: [1.0, 0.44, 0.22, 0.1],
      taus: [0.32, 0.18, 0.1, 0.055], pitch_offset: -12, pitch_drop: 0.24, pitch_drop_s: 0.05,
      mallet_amt: 0.54, mallet_hz: 520, mallet_decay: 0.012, hand_drum: true,
      brightness: 0.36, release: 0.2, stereo_width: 0.2, gain: 0.86, range: [36, 64], demo_note: 48,
    }),

  // ==========================================================================
  // 13. HAND DRUMS (11)
  // ==========================================================================
  tabla_dayan: insDef('modal', 'hand_drums',
    'Indian treble tabla dayan drum with weighted syahi membrane yielding clear tunable bell-like harmonics', {
      ratios: [1.0, 2.0, 3.0, 4.02, 5.05], amps: [1.0, 0.76, 0.48, 0.28, 0.16],
      taus: [0.68, 0.48, 0.32, 0.2, 0.12], pitch_drop: 0.09, pitch_drop_s: 0.028,
      mallet_amt: 0.52, mallet_hz: 2850, mallet_decay: 0.005, hand_drum: true,
      brightness: 0.74, release: 0.26, stereo_width: 0.2, gain: 0.82, range: [52, 76], demo_note: 60,
    }),
  tabla_bayan: insDef('modal', 'hand_drums',
    'Indian bass tabla bayan kettle with sweeping vocal pitch bend and warm resonant low thump', {
      ratios: [1.0, 1.58, 2.18, 2.82], amps: [1.0, 0.46, 0.24, 0.12],
      taus: [0.72, 0.38, 0.2, 0.1], pitch_offset: -14, pitch_drop: 0.42, pitch_drop_s: 0.095,
      pitch_swell: true, mallet_amt: 0.44, mallet_hz: 480, mallet_decay: 0.012,
      brightness: 0.4, release: 0.3, stereo_width: 0.2, gain: 0.86, range: [36, 60], demo_note: 48,
    }),
  djembe: insDef('modal', 'hand_drums',
    'West African goblet djembe shifting dynamically from deep bass to open tone and sharp slap by velocity', {
      ratios: [1.0, 1.59, 2.14, 2.68, 3.35], amps: [1.0, 0.56, 0.36, 0.22, 0.14],
      taus: [0.36, 0.2, 0.12, 0.075, 0.045], pitch_offset: -7, pitch_drop: 0.32, pitch_drop_s: 0.032,
      mallet_amt: 0.66, mallet_hz: 2450, mallet_decay: 0.006, hand_drum: true,
      brightness: 0.68, release: 0.18, stereo_width: 0.22, gain: 0.84, range: [42, 72], demo_note: 55,
    }),
  conga: insDef('modal', 'hand_drums',
    'Afro-Cuban tall wooden conga drum with warm resonant open tone and snappy velocity-triggered slap', {
      ratios: [1.0, 1.56, 2.1, 2.62], amps: [1.0, 0.48, 0.26, 0.14],
      taus: [0.34, 0.18, 0.1, 0.055], pitch_offset: -5, pitch_drop: 0.24, pitch_drop_s: 0.028,
      mallet_amt: 0.54, mallet_hz: 1950, mallet_decay: 0.006, hand_drum: true,
      brightness: 0.56, release: 0.18, stereo_width: 0.2, gain: 0.84, range: [45, 72], demo_note: 57,
    }),
  bongo: insDef('modal', 'hand_drums',
    'Tight high-pitched Afro-Cuban bongo pair with crisp dry percussive pop and short woody decay', {
      ratios: [1.0, 1.62, 2.22, 2.94], amps: [1.0, 0.54, 0.32, 0.18],
      taus: [0.16, 0.095, 0.055, 0.03], pitch_offset: 5, pitch_drop: 0.26, pitch_drop_s: 0.018,
      mallet_amt: 0.68, mallet_hz: 3250, mallet_decay: 0.004, hand_drum: true,
      brightness: 0.78, release: 0.12, stereo_width: 0.24, gain: 0.84, range: [55, 81], demo_note: 64,
    }),
  talking_drum: insDef('modal', 'hand_drums',
    'West African hourglass talking drum (dundun) mimicking speech pitch contours with expressive tension bends', {
      ratios: [1.0, 1.62, 2.25, 3.05], amps: [1.0, 0.5, 0.28, 0.14],
      taus: [0.58, 0.34, 0.18, 0.1], pitch_offset: -5, pitch_drop: 0.48, pitch_drop_s: 0.11,
      pitch_swell: true, glide: 0.09, mallet_amt: 0.48, mallet_hz: 1550, mallet_decay: 0.008,
      brightness: 0.56, release: 0.26, stereo_width: 0.22, gain: 0.84, range: [45, 74], demo_note: 57,
    }),
  cajon: insDef('modal', 'hand_drums',
    'Peruvian wooden box cajon with tight dry bass thump and crispy internal snare-wire rattle', {
      ratios: [1.0, 1.82, 2.75, 4.1], amps: [1.0, 0.42, 0.24, 0.14],
      taus: [0.22, 0.12, 0.07, 0.04], pitch_offset: -12, pitch_drop: 0.22, pitch_drop_s: 0.022,
      mallet_amt: 0.64, mallet_hz: 2200, mallet_decay: 0.005, snare_wire: 0.88,
      brightness: 0.68, release: 0.14, stereo_width: 0.2, gain: 0.84, range: [38, 68], demo_note: 52,
    }),
  udu: insDef('modal', 'hand_drums',
    'Nigerian clay-pot udu drum with iconic upward watery Helmholtz bloop resonance and ceramic tap', {
      ratios: [1.0, 2.15, 3.8], amps: [1.0, 0.34, 0.14],
      taus: [0.46, 0.18, 0.08], pitch_offset: -10, pitch_drop: -0.32, pitch_drop_s: 0.045,
      mallet_amt: 0.46, mallet_hz: 2900, mallet_decay: 0.004, brightness: 0.48,
      release: 0.24, stereo_width: 0.22, gain: 0.86, range: [40, 72], demo_note: 52,
    }),
  ghatam: insDef('modal', 'hand_drums',
    'South Indian clay-pot ghatam drum with crisp metallic-ceramic clicks and deep open pot bass', {
      ratios: [1.0, 1.92, 3.35, 5.2, 7.6], amps: [0.95, 0.62, 0.46, 0.3, 0.18],
      taus: [0.28, 0.18, 0.12, 0.075, 0.045], pitch_drop: -0.14, pitch_drop_s: 0.025,
      mallet_amt: 0.78, mallet_hz: 4400, mallet_decay: 0.003, hand_drum: true,
      brightness: 0.82, release: 0.16, stereo_width: 0.22, gain: 0.82, range: [45, 79], demo_note: 57,
    }),
  mridangam: insDef('modal', 'hand_drums',
    'South Indian double-headed barrel drum mridangam / pakhawaj with harmonic treble snap and resonant gumki bass', {
      ratios: [1.0, 2.0, 2.98, 4.05, 5.15, 1.52], amps: [1.0, 0.72, 0.46, 0.28, 0.16, 0.38],
      taus: [0.56, 0.38, 0.24, 0.15, 0.09, 0.32], pitch_offset: -4, pitch_drop: 0.28, pitch_drop_s: 0.048,
      mallet_amt: 0.62, mallet_hz: 3100, mallet_decay: 0.005, hand_drum: true,
      brightness: 0.72, release: 0.24, stereo_width: 0.24, gain: 0.82, range: [45, 76], demo_note: 57,
    }),
  cuica: insDef('modal', 'hand_drums',
    'Brazilian friction drum cuica producing squeaky monkey-like vocal pitch bends via internal bamboo stick', {
      sub: 'friction', ratios: [1.0, 2.0, 3.05], amps: [1.0, 0.56, 0.24],
      taus: [0.24, 0.16, 0.1], pitch_offset: 5, pitch_drop: 0.46, pitch_drop_s: 0.09,
      pitch_swell: true, friction_attack: 0.022, friction_drive: 0.048, glide: 0.07,
      brightness: 0.74, release: 0.12, stereo_width: 0.18, gain: 0.82, range: [55, 86], demo_note: 64,
    }),

  // ==========================================================================
  // 14. PERCUSSION (10)
  // ==========================================================================
  jaw_harp: insDef('modal', 'percussion',
    'Plucked mouth-resonated jaw harp (Jews harp) with twangy metallic buzz sculpted into moving vowel harmonics', {
      sub: 'jaw_harp', ratios: [1.0, 2.0], amps: [1.0, 0.5], taus: [0.6, 0.4],
      pitch_offset: -12, brightness: 0.78, release: 0.22, stereo_width: 0.18, gain: 0.82,
      range: [36, 64], demo_note: 48,
    }),
  angklung: insDef('modal', 'percussion',
    'Indonesian shaken bamboo angklung tubes with rattling woody hollow pitched tremolo clacks', {
      ratios: [1.0, 2.01, 3.12, 4.4], amps: [1.0, 0.52, 0.24, 0.1],
      taus: [0.18, 0.11, 0.06, 0.035], rattle_rate: 16.5, rattle_decay: 0.85,
      mallet_amt: 0.56, mallet_hz: 1950, mallet_decay: 0.005, brightness: 0.66,
      release: 0.18, stereo_width: 0.34, gain: 0.82, range: [55, 88], demo_note: 64,
    }),
  flexatone: insDef('modal', 'percussion',
    'Flexible struck metal sheet flexatone with cartoon-like wobbly pitch-bending ring and wooden beaters', {
      ratios: [1.0, 2.65, 5.2, 8.3], amps: [1.0, 0.46, 0.24, 0.12],
      taus: [0.85, 0.48, 0.24, 0.12], rattle_rate: 13.5, rattle_decay: 0.75,
      wobble_rate: 6.2, wobble_semi: 3.4, mallet_amt: 0.48, mallet_hz: 3800, mallet_decay: 0.004,
      brightness: 0.86, release: 0.32, stereo_width: 0.26, gain: 0.8, range: [60, 91], demo_note: 69,
    }),
  vibraslap: insDef('modal', 'percussion',
    'Jawbone-style vibraslap with iconic decaying wooden-teeth rattle burst inside a resonant box', {
      ratios: [1.0, 1.72, 2.95, 4.4, 6.2], amps: [0.82, 0.9, 0.72, 0.5, 0.32],
      taus: [0.11, 0.085, 0.06, 0.04, 0.025], rattle_rate: 31.0, rattle_decay: 0.38,
      mallet_amt: 0.82, mallet_hz: 2950, mallet_decay: 0.004, brightness: 0.8,
      release: 0.2, stereo_width: 0.26, gain: 0.8, range: [48, 79], demo_note: 60,
    }),
  castanets: insDef('modal', 'percussion',
    'Spanish hardwood castanets with sharp dry high-frequency flam click-doublet', {
      ratios: [1.0, 1.46, 2.28, 3.45], amps: [0.85, 1.0, 0.62, 0.34],
      taus: [0.028, 0.022, 0.016, 0.01], pitch_offset: 16, flam_s: 0.026,
      mallet_amt: 0.96, mallet_hz: 4600, mallet_decay: 0.0025, brightness: 0.92,
      release: 0.08, stereo_width: 0.24, gain: 0.84, range: [60, 96], demo_note: 67,
    }),
  cabasa: insDef('particle', 'percussion',
    'Steel-beaded cabasa shaker with crisp rhythmic scraping sandpaper-like metallic rattle', {
      sub: 'shaker', density: 0.28, res_f1: 3800, res_q1: 2.6, res_f2: 7200, res_q2: 3.2,
      res_f3: 1600, gourd_mix: 0.12, shake_s: 0.24, shake_attack: 0.012,
      brightness: 0.9, release: 0.12, stereo_width: 0.26, gain: 0.84, range: [48, 84], demo_note: 60,
    }),
  shekere: insDef('particle', 'percussion',
    'West African beaded gourd shekere blending hollow woody calabash resonance with crisp bead bursts', {
      sub: 'shaker', density: 0.22, res_f1: 2650, res_q1: 3.2, res_f2: 5400, res_q2: 3.8,
      res_f3: 520, gourd_mix: 0.72, shake_s: 0.34, shake_attack: 0.016,
      brightness: 0.74, release: 0.16, stereo_width: 0.3, gain: 0.84, range: [48, 84], demo_note: 60,
    }),
  maracas: insDef('particle', 'percussion',
    'Pair of dried-seed maracas with rhythmic swelling high-frequency seed rattle and dry shell body', {
      sub: 'shaker', density: 0.34, res_f1: 4400, res_q1: 2.2, res_f2: 8100, res_q2: 2.6,
      res_f3: 1250, gourd_mix: 0.34, shake_s: 0.19, shake_attack: 0.022,
      brightness: 0.86, release: 0.1, stereo_width: 0.38, gain: 0.84, range: [48, 84], demo_note: 60,
    }),
  guiro: insDef('particle', 'percussion',
    'Notched gourd guiro scraped with a wooden stick producing a dry rhythmic ratcheting zip', {
      sub: 'guiro', ridge_rate: 46, res_f1: 1120, res_q1: 4.8, res_f2: 2680, res_q2: 5.2,
      res_f3: 640, shake_s: 0.42, shake_attack: 0.01, brightness: 0.76,
      release: 0.14, stereo_width: 0.22, gain: 0.84, range: [48, 84], demo_note: 60,
    }),
  rainstick: insDef('particle', 'percussion',
    'Hollow cactus rainstick filled with tumbling pebbles creating a cascading water-like trickle', {
      sub: 'rainstick', density: 0.16, res_f1: 2100, res_q1: 2.0, res_f2: 5600, res_q2: 2.2,
      res_f3: 720, shake_s: 1.6, shake_attack: 0.14, slow_attack: true,
      brightness: 0.72, release: 0.55, stereo_width: 0.56, gain: 0.84, range: [48, 84], demo_note: 60,
    }),

  // ==========================================================================
  // 15. VOICES & CHOIR (7)
  // ==========================================================================
  choir_aah: insDef('formant_voice', 'voices',
    'Lush classical mixed choir singing open vowel Aah with formant-preserving pitch and stereo ensemble spread', {
      sub: 'choir', voice_type: 'female', vowel: 'a', choir_spread: 11, breathiness: 0.09,
      voice_attack: 0.085, brightness: 0.66, vibrato: 0.26, vibrato_rate: 5.1, vibrato_delay: 0.22,
      release: 0.58, stereo_width: 0.68, gain: 0.82, range: [43, 84], demo_note: 60,
    }),
  choir_ooh: insDef('formant_voice', 'voices',
    'Warm ethereal classical choir singing rounded vowel Ooh with dark intimate choral blend', {
      sub: 'choir', voice_type: 'male', vowel: 'u', choir_spread: 10, breathiness: 0.11,
      voice_attack: 0.095, brightness: 0.44, vibrato: 0.24, vibrato_rate: 4.9, vibrato_delay: 0.24,
      release: 0.62, stereo_width: 0.66, gain: 0.84, range: [40, 81], demo_note: 60,
    }),
  solo_female_voice: insDef('formant_voice', 'voices',
    'Expressive solo female soprano/alto legato voice with formant-preserving pitch and vowel/formant_shift control', {
      sub: 'voice', voice_type: 'soprano', vowel: 'a', breathiness: 0.08,
      voice_attack: 0.055, brightness: 0.7, vibrato: 0.36, vibrato_rate: 5.5, vibrato_delay: 0.16,
      glide: 0.09, release: 0.34, stereo_width: 0.22, gain: 0.82, range: [55, 88], demo_note: 64,
    }),
  solo_male_voice: insDef('formant_voice', 'voices',
    'Expressive solo male tenor/baritone legato voice with warm chest formants and formant_shift control', {
      sub: 'voice', voice_type: 'male', vowel: 'a', breathiness: 0.07,
      voice_attack: 0.055, brightness: 0.56, vibrato: 0.32, vibrato_rate: 5.1, vibrato_delay: 0.18,
      glide: 0.09, release: 0.34, stereo_width: 0.2, gain: 0.84, range: [40, 74], demo_note: 55,
    }),
  throat_singing: insDef('formant_voice', 'voices',
    'Tuvan khoomei overtone throat singing with low gravelly drone and piercing flute-like whistle harmonic', {
      sub: 'khoomei', voice_type: 'bass', vowel: 'o', whistle_hz: 1980, breathiness: 0.12,
      voice_attack: 0.075, brightness: 0.78, vibrato: 0.12, vibrato_rate: 4.5,
      release: 0.42, stereo_width: 0.28, gain: 0.82, range: [36, 64], demo_note: 48,
    }),
  throat_singing_kargyraa: insDef('formant_voice', 'voices',
    'Tuvan kargyraa deep subharmonic throat singing with period-doubled gravelly growl and resonant throat cavity', {
      sub: 'kargyraa', voice_type: 'bass', vowel: 'o', subharm_mix: 0.78, breathiness: 0.14,
      voice_attack: 0.085, brightness: 0.52, release: 0.45, stereo_width: 0.26, gain: 0.84,
      range: [32, 60], demo_note: 45,
    }),
  beatbox_kit: insDef('formant_voice', 'voices',
    'Human beatbox vocal percussion kit (mouth kick, lip snare, sibilant hats, vocal rim mapped to MIDI notes)', {
      sub: 'beatbox', voice_type: 'male', vowel: 'a', brightness: 0.72,
      release: 0.12, stereo_width: 0.2, gain: 0.88, range: [35, 64], demo_note: 36,
    }),

  // ==========================================================================
  // 16. ELECTRONIC & SYNTH CORE (16)
  // ==========================================================================
  pure_sine: insDef('electronic', 'synths',
    'Mathematically pure sine wave oscillator for clean sub-bass, additive layering, and test tones', {
      sub: 'sine', brightness: 0.5, velocity_sensitive: false, release: 0.12, stereo_width: 0, gain: 0.82,
      range: [21, 108], demo_note: 60,
    }),
  sawtooth_synth: insDef('electronic', 'synths',
    'Anti-aliased PolyBLEP raw sawtooth synth with velocity-responsive lowpass filter', {
      sub: 'saw', cutoff_hz: 7200, resonance: 1.2, brightness: 0.78, vel_drive: 0.35,
      release: 0.16, stereo_width: 0.12, gain: 0.76, range: [24, 100], demo_note: 60,
    }),
  square_pwm: insDef('electronic', 'synths',
    'Hollow pulse/square wave synth with animated LFO pulse-width modulation', {
      sub: 'square_pwm', cutoff_hz: 6400, resonance: 1.1, pwm_rate: 1.8, pwm_depth: 0.32,
      brightness: 0.74, release: 0.16, stereo_width: 0.16, gain: 0.76, range: [24, 100], demo_note: 60,
    }),
  triangle_synth: insDef('electronic', 'synths',
    'Soft anti-aliased PolyBLAMP triangle wave synth for mellow flute-like and retro bass tones', {
      sub: 'triangle', brightness: 0.5, release: 0.14, stereo_width: 0.08, gain: 0.82,
      range: [24, 100], demo_note: 60,
    }),
  fm_epiano: insDef('electronic', 'synths',
    'Classic 1980s DX-style glassy FM electric piano with crystalline 1:14 bell tine and warm body', {
      sub: 'fm_epiano', mod_ratio: 14, mod_index: 2.4, mod_decay: 0.24, ring_s: 1.8,
      brightness: 0.76, release: 0.36, stereo_width: 0.32, gain: 0.8, range: [28, 100], demo_note: 60,
    }),
  fm_bell: insDef('electronic', 'synths',
    'Classic 1980s DX crystalline FM bell with inharmonic glassy partials and long shimmering tail', {
      sub: 'fm_bell', mod_ratio: 3.5, mod_index: 4.6, mod_decay: 0.85, ring_s: 2.2,
      brightness: 0.88, release: 0.65, stereo_width: 0.42, gain: 0.78, range: [48, 100], demo_note: 67,
    }),
  acid_303: insDef('electronic', 'synths',
    'TB-303 resonant squelch acid bass with steep 24 dB filter envelope sweep, velocity accent, and legato slide', {
      sub: 'acid_303', cutoff_hz: 520, resonance: 6.4, env_mod: 4400, flt_decay: 0.16, flt_sustain: 0.06,
      drive: 1.85, amp_decay: 0.28, sustain: 0.55, glide: 0.065, brightness: 0.78,
      vel_drive: 0.65, release: 0.1, stereo_width: 0.12, gain: 0.78, range: [28, 72], demo_note: 48,
    }),
  reese_bass: insDef('electronic', 'synths',
    'Heavy phasing DnB Reese bass built from detuned stereo saws through warm saturated lowpass', {
      sub: 'reese', cutoff_hz: 1180, resonance: 1.4, detune_spread: 26, drive: 1.9,
      brightness: 0.56, release: 0.2, stereo_width: 0.52, gain: 0.8, range: [24, 60], demo_note: 40,
    }),
  supersaw: insDef('electronic', 'synths',
    'Massive 7-oscillator detuned stereo supersaw lead and chord synth for EDM and trance', {
      sub: 'supersaw', cutoff_hz: 9600, resonance: 1.0, detune_spread: 22,
      brightness: 0.86, release: 0.24, stereo_width: 0.84, gain: 0.76, range: [36, 96], demo_note: 60,
    }),
  white_noise: insDef('electronic', 'synths',
    'Playable filtered white noise generator tuned by MIDI pitch for risers, wind, and crisp percussion', {
      sub: 'white_noise', brightness: 0.82, release: 0.22, stereo_width: 0.3, gain: 0.76,
      range: [24, 96], demo_note: 60,
    }),
  pink_noise: insDef('electronic', 'synths',
    'Playable warm 1/f pink noise tuned by MIDI pitch for ocean surf, soft breath, and ambient texture', {
      sub: 'pink_noise', brightness: 0.58, release: 0.26, stereo_width: 0.34, gain: 0.8,
      range: [24, 96], demo_note: 60,
    }),
  vinyl_noise: insDef('electronic', 'synths',
    'Lo-fi analog vinyl dust hiss with deterministic crackle and pops filtered by note pitch', {
      sub: 'vinyl_noise', brightness: 0.54, release: 0.22, stereo_width: 0.28, gain: 0.8,
      range: [24, 96], demo_note: 60,
    }),
  wavetable_pad: insDef('electronic', 'synths',
    'Evolving modern wavetable digital pad morphing smoothly across glassy, metallic, and airy spectra', {
      sub: 'wavetable', cutoff_hz: 4600, resonance: 1.3, slow_attack: true,
      brightness: 0.68, release: 0.72, stereo_width: 0.76, gain: 0.78, range: [36, 88], demo_note: 60,
    }),
  theremin: insDef('electronic', 'synths',
    'Electromagnetic theremin with eerie pure sine/triangle glide, expressive vibrato, and vocal swell', {
      sub: 'theremin', brightness: 0.52, vibrato: 0.54, vibrato_rate: 6.1, vibrato_delay: 0.08,
      glide: 0.12, default_articulation: 'portamento', release: 0.26, stereo_width: 0.16, gain: 0.82,
      range: [48, 96], demo_note: 69,
    }),
  ondes_martenot: insDef('keyboard', 'synths',
    'Early French electronic ondes Martenot with silky ribbon glides and shimmering metallic gong diffuser', {
      sub: 'ondes', diffuser_mix: 0.72, brightness: 0.66, vibrato: 0.38, vibrato_rate: 5.5,
      glide: 0.13, default_articulation: 'portamento', release: 0.52, stereo_width: 0.54, gain: 0.78,
      range: [36, 96], demo_note: 64,
    }),
  trautonium: insDef('keyboard', 'synths',
    'Monophonic German resistor-wire Trautonium with tunable subharmonic mixture and vocal saw formants', {
      sub: 'trautonium', subharm_ratio: 0.3333, board_f1: 580, board_f2: 1620, lp_hz: 5200,
      brightness: 0.68, vibrato: 0.24, vibrato_rate: 5.2, glide: 0.09, release: 0.24,
      stereo_width: 0.22, gain: 0.78, range: [36, 88], demo_note: 57,
    }),

  // ==========================================================================
  // 17. ELECTRONIC DRUMS (2)
  // ==========================================================================
  kick_808: insDef('electronic', 'electronic_drums',
    'Pitched TR-808 sub-bass kick boom with fast initial pitch drop and long saturated sine tail', {
      sub: 'kick_808', ring_s: 0.95, brightness: 0.36, release: 0.24, stereo_width: 0.06, gain: 0.86,
      range: [24, 60], demo_note: 36,
    }),
  drum_kit_909: insDef('electronic', 'electronic_drums',
    'Punchy classic TR-909 electronic dance drum kit mapped to General MIDI drum notes', {
      sub: 'kit_909', brightness: 0.76, release: 0.14, stereo_width: 0.22, gain: 0.86,
      range: [35, 60], demo_note: 36,
    }),

  // ==========================================================================
  // 18. EXPERIMENTAL & FRICTION / EFFECTS (4)
  // ==========================================================================
  musical_saw: insDef('modal', 'experimental',
    'Bowed flexible steel musical saw with eerie pure sine-like glissando and deep trembling vibrato', {
      sub: 'friction', ratios: [1.0, 2.95], amps: [1.0, 0.16], taus: [2.2, 0.85],
      friction_attack: 0.12, friction_drive: 0.028, wobble_rate: 5.8, wobble_semi: 0.52,
      glide: 0.16, default_articulation: 'portamento', slow_attack: true,
      brightness: 0.56, release: 0.55, stereo_width: 0.28, gain: 0.82, range: [55, 91], demo_note: 67,
    }),
  waterphone: insDef('modal', 'experimental',
    'Stainless-steel waterphone bowed bronze rods with eerie sci-fi/horror microtonal water-slosh bends', {
      sub: 'friction', ratios: [1.0, 1.41, 2.23, 3.17, 4.62, 6.18],
      amps: [0.85, 0.72, 0.58, 0.44, 0.32, 0.22], taus: [3.2, 2.6, 2.1, 1.6, 1.1, 0.75],
      friction_attack: 0.18, friction_drive: 0.022, wobble_rate: 1.45, wobble_semi: 1.35,
      slow_attack: true, brightness: 0.8, release: 1.2, stereo_width: 0.6, gain: 0.76,
      range: [55, 96], demo_note: 67,
    }),
  thunder_sheet: insDef('modal', 'experimental',
    'Suspended thin metal thunder sheet producing a booming roaring low-frequency metallic rumble', {
      ratios: [0.42, 0.71, 1.0, 1.29, 1.67, 2.13, 2.78, 3.45],
      amps: [0.95, 0.88, 0.82, 0.7, 0.58, 0.44, 0.32, 0.22],
      taus: [3.8, 3.4, 3.0, 2.5, 2.0, 1.5, 1.1, 0.8], pitch_offset: -22,
      bloom_s: 0.28, slow_attack: true, mallet_amt: 0.52, mallet_hz: 280, mallet_decay: 0.038,
      brightness: 0.48, release: 1.5, stereo_width: 0.64, gain: 0.74, range: [24, 58], demo_note: 40,
    }),
  bullroarer: insDef('particle', 'experimental',
    'Whirled wooden-slat bullroarer creating a deep pulsing helicopter-like aerodynamic roar', {
      sub: 'bullroarer', roar_rate: 5.4, res_f1: 380, res_q1: 2.2, res_f2: 920, res_q2: 2.4,
      res_f3: 240, shake_s: 1.8, shake_attack: 0.18, slow_attack: true,
      brightness: 0.46, release: 0.55, stereo_width: 0.5, gain: 0.82, range: [28, 60], demo_note: 45,
    }),
};

// Common names, alternate spellings, languages, and related instruments mapped to MODEL_INSTRUMENTS keys.
export const MODEL_INSTRUMENT_ALIASES = {
  // Short and common names people use
  uilleann: 'uilleann_pipes', tuvan: 'throat_singing', jew_harp: 'jaw_harp', jaws_harp: 'jaw_harp',
  glass_harmonica: 'glass_armonica', leslie_organ: 'hammond_organ', kick_drum: 'kick_808',
  // Strings
  steel_guitar: 'acoustic_guitar_steel',
  steel_string_guitar: 'acoustic_guitar_steel',
  acoustic_steel_guitar: 'acoustic_guitar_steel',
  classical_guitar: 'acoustic_guitar_nylon',
  nylon_guitar: 'acoustic_guitar_nylon',
  nylon_string_guitar: 'acoustic_guitar_nylon',
  spanish_guitar: 'acoustic_guitar_nylon',
  '12_string_guitar': 'twelve_string_guitar',
  twelve_string: 'twelve_string_guitar',
  clean_guitar: 'electric_guitar_clean',
  jazz_guitar: 'electric_guitar_clean',
  electric_guitar: 'electric_guitar_clean',
  overdrive_guitar: 'electric_guitar_overdrive',
  rock_guitar: 'electric_guitar_overdrive',
  distorted_guitar: 'electric_guitar_overdrive',
  electric_bass: 'electric_bass_finger',
  finger_bass: 'electric_bass_finger',
  fingerstyle_bass: 'electric_bass_finger',
  slap_bass: 'electric_bass_slap',
  funk_bass: 'electric_bass_slap',
  pedal_steel_guitar: 'pedal_steel',
  lap_steel: 'pedal_steel',
  harp: 'concert_harp',
  celtic_harp: 'concert_harp',
  guzheng: 'koto',
  zheng: 'koto',
  gayageum: 'koto',
  cimbalom: 'dulcimer',
  hammered_dulcimer: 'dulcimer',
  yangqin: 'dulcimer',
  santoor: 'dulcimer',
  santur: 'dulcimer',
  coral_sitar: 'electric_sitar',
  irish_bouzouki: 'bouzouki',
  greek_bouzouki: 'bouzouki',
  alpine_zither: 'zither',
  concert_zither: 'zither',
  stick: 'chapman_stick',
  // Bowed
  fiddle: 'violin',
  upright_bass: 'double_bass',
  contrabass: 'double_bass',
  string_bass: 'double_bass',
  horsehead_fiddle: 'morin_khuur',
  morin_huur: 'morin_khuur',
  hardingfele: 'hardanger_fiddle',
  gamba: 'viol_da_gamba',
  viola_da_gamba: 'viol_da_gamba',
  saw: 'musical_saw',
  singing_saw: 'musical_saw',
  // Woodwinds & Reeds
  flute: 'concert_flute',
  panpipes: 'pan_flute',
  pan_pipes: 'pan_flute',
  siku: 'pan_flute',
  zampona: 'pan_flute',
  quena: 'shakuhachi',
  nai: 'ney',
  penny_whistle: 'tin_whistle',
  irish_whistle: 'tin_whistle',
  fipple_flute: 'recorder',
  bamboo_flute: 'bansuri',
  didjeridu: 'didgeridoo',
  didge: 'didgeridoo',
  sax: 'alto_sax',
  saxophone: 'alto_sax',
  alto_saxophone: 'alto_sax',
  tenor_saxophone: 'tenor_sax',
  baritone_saxophone: 'baritone_sax',
  bari_sax: 'baritone_sax',
  zurna: 'shehnai',
  shawm: 'shehnai',
  bagpipes: 'highland_bagpipes',
  bagpipe: 'highland_bagpipes',
  great_highland_bagpipes: 'highland_bagpipes',
  uilleann_bagpipes: 'uilleann_pipes',
  mouth_organ: 'harmonica',
  blues_harp: 'harmonica',
  squeezebox: 'accordion',
  musette: 'accordion',
  pump_organ: 'harmonium',
  reed_organ: 'harmonium',
  // Brass
  muted_trumpet: 'trumpet_harmon_mute',
  harmon_mute: 'trumpet_harmon_mute',
  harmon_trumpet: 'trumpet_harmon_mute',
  cup_mute: 'trumpet_cup_mute',
  horn: 'french_horn',
  slide_trombone: 'trombone',
  baritone_horn: 'euphonium',
  cornetto: 'cornett',
  conch: 'conch_shell',
  // Keyboards & Organs
  acoustic_piano: 'grand_piano',
  concert_grand: 'grand_piano',
  honky_tonk: 'honky_tonk_piano',
  tack_piano: 'honky_tonk_piano',
  saloon_piano: 'honky_tonk_piano',
  cembalo: 'harpsichord',
  clav: 'clavinet',
  rhodes_ep: 'rhodes',
  fender_rhodes: 'rhodes',
  wurli: 'wurlitzer',
  wurlitzer_ep: 'wurlitzer',
  hammond: 'hammond_organ',
  b3: 'hammond_organ',
  tonewheel_organ: 'hammond_organ',
  church_organ: 'pipe_organ',
  cathedral_organ: 'pipe_organ',
  celeste: 'celesta',
  martenot: 'ondes_martenot',
  // Mallets & Bells
  rosewood_marimba: 'marimba_wood',
  vibes: 'vibraphone',
  glock: 'glockenspiel',
  orchestra_bells: 'glockenspiel',
  chimes: 'tubular_bells',
  church_bells: 'tubular_bells',
  antique_cymbals: 'crotales',
  thumb_piano: 'kalimba_thumb',
  mbira: 'kalimba_thumb',
  sansa: 'kalimba_thumb',
  steel_drum: 'steelpan',
  steel_pan: 'steelpan',
  hang: 'handpan',
  hang_drum: 'handpan',
  gamelan: 'gamelan_gender',
  bonang: 'gamelan_bonang',
  gender: 'gamelan_gender',
  saron: 'gamelan_saron',
  slit_drum: 'log_drum',
  tongue_drum: 'log_drum',
  tibetan_bowl: 'singing_bowl',
  glass_harp: 'glass_armonica',
  gong: 'tam_tam',
  tamtam: 'tam_tam',
  agogo_bells: 'agogo',
  cowbell: 'agogo',
  // Drums & Percussion
  drum_kit: 'acoustic_drum_kit',
  drums: 'acoustic_drum_kit',
  kettledrum: 'timpani',
  kettle_drum: 'timpani',
  taiko_drum: 'taiko',
  odaiko: 'taiko',
  tabla: 'tabla_dayan',
  dayan: 'tabla_dayan',
  bayan: 'tabla_bayan',
  congas: 'conga',
  bongos: 'bongo',
  dundun: 'talking_drum',
  tama: 'talking_drum',
  cajon_drum: 'cajon',
  udu_drum: 'udu',
  pakhawaj: 'mridangam',
  jews_harp: 'jaw_harp',
  mouth_harp: 'jaw_harp',
  shaker: 'maracas',
  // Voices
  choir: 'choir_aah',
  aah_choir: 'choir_aah',
  ooh_choir: 'choir_ooh',
  female_voice: 'solo_female_voice',
  soprano_voice: 'solo_female_voice',
  male_voice: 'solo_male_voice',
  tenor_voice: 'solo_male_voice',
  khoomei: 'throat_singing',
  tuvan_throat_singing: 'throat_singing',
  kargyraa: 'throat_singing_kargyraa',
  beatbox: 'beatbox_kit',
  vocal_percussion: 'beatbox_kit',
  // Synths & Electronic Drums
  sine: 'pure_sine',
  sine_wave: 'pure_sine',
  sawtooth: 'sawtooth_synth',
  saw_wave: 'sawtooth_synth',
  square: 'square_pwm',
  pulse: 'square_pwm',
  pwm: 'square_pwm',
  triangle: 'triangle_synth',
  triangle_wave: 'triangle_synth',
  dx7: 'fm_epiano',
  dx_epiano: 'fm_epiano',
  dx_bell: 'fm_bell',
  '303': 'acid_303',
  tb303: 'acid_303',
  tb_303: 'acid_303',
  reese: 'reese_bass',
  super_saw: 'supersaw',
  noise: 'white_noise',
  vinyl: 'vinyl_noise',
  wavetable: 'wavetable_pad',
  '808_kick': 'kick_808',
  boom_808: 'kick_808',
  '909': 'drum_kit_909',
  '909_kit': 'drum_kit_909',
  tr909: 'drum_kit_909',
};

// Normalizes user/model strings forgiving case, spaces, dashes, apostrophes, and accents (e.g. "Cajón" -> "cajon").
function insNormKey(name) {
  if (typeof name !== 'string') return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[\s/-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Clones an instrument entry (including nested numeric arrays) so caller overrides never mutate the catalog.
function insCloneEntry(entry) {
  const out = {};
  for (const [k, v] of Object.entries(entry)) {
    out[k] = Array.isArray(v) ? v.slice() : v;
  }
  return out;
}

// Resolves a model instrument by canonical key or alias (forgiving case, accents, spaces, and dashes).
export function resolveModelInstrument(name) {
  const key = insNormKey(name);
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(MODEL_INSTRUMENTS, key)) {
    return insCloneEntry(MODEL_INSTRUMENTS[key]);
  }
  if (Object.prototype.hasOwnProperty.call(MODEL_INSTRUMENT_ALIASES, key)) {
    const canon = MODEL_INSTRUMENT_ALIASES[key];
    if (Object.prototype.hasOwnProperty.call(MODEL_INSTRUMENTS, canon)) {
      return insCloneEntry(MODEL_INSTRUMENTS[canon]);
    }
  }
  return null;
}
