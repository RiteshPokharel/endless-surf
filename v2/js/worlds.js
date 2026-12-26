// The worlds you surf through, in order. After the last one it starts over.
//
// colors  the palette. line = neon, glass and lit = the track itself
// look    how much of each effect to show, mostly 0 to 1
// drift   which way the specks (lines) and dust (motes) move by themselves
// ride    gap = how long jumps are, float = how light you feel over bumps (1 = normal)
// calm, build, peak   the ramps used in each part, see designPiece in track.js
// music   notes are MIDI numbers (60 = middle C). A bar has 16 steps.
const WORLDS = [
  {
    name: 'Dusk',
    colors: {
      top: '#040f30', mid: '#0c4596', horizon: '#8fe6ff', mist: '#0d4c9b',
      line: '#5fd6ff', hot: '#eafbff', glass: '#071733', lit: '#174273',
    },
    look: {
      eclipse: 1, sun: 0, stars: 1, aurora: 0.4, shafts: 0, storm: 0, clouds: 0.55, caustics: 0, mirror: 0,
      across: 1, lengthwise: 1, exposure: 1.25, bloom: 0.3, water: 0, lines: 0.3, motes: 0.12,
    },
    drift: { lines: [0, 0, 0], motes: [0, 0.6, 0] },
    decor: 'towers',
    ride: { gap: 1, float: 1 },
    calm: ['pipe', 'hills', 'bowl'],
    build: ['wave', 'slant', 'snake', 'switch'],
    peak: ['tunnel', 'drop'],
    music: {
      bpm: 112,
      chords: [
        { bass: 38, notes: [50, 57, 61, 64, 66] },
        { bass: 45, notes: [49, 57, 61, 64, 69] },
        { bass: 42, notes: [54, 57, 61, 64, 69] },
        { bass: 40, notes: [52, 56, 59, 64, 66] },
      ],
      arp: [0, 2, 4, 3, 1, 3, 4, 2, 0, 3, 4, 2, 1, 4, 3, 2],
      voice: { type: 'triangle', up: 12, level: 0.035, length: 0.22, echo: 0.25, space: 0.15 },
      bass: [0, 2, 4, 6, 8, 10, 12, 14], kick: [0, 4, 8, 12], hat: [2, 6, 10, 14], sparkle: 'square',
      pad: 1, padTone: 380, tone: 18000, air: { frequency: 300, level: 0 },
    },
  },
  {
    name: 'Deep',
    colors: {
      top: '#1c86b4', mid: '#0d5c8c', horizon: '#2b9cbd', mist: '#04203f',
      line: '#7df3ea', hot: '#eafff9', glass: '#04222f', lit: '#0e5a74',
    },
    look: {
      eclipse: 0, sun: 0, stars: 0, aurora: 0, shafts: 1, storm: 0, clouds: 0.12, caustics: 1, mirror: 0,
      across: 0.22, lengthwise: 0, exposure: 1.3, bloom: 0.34, water: 1, lines: 0.05, motes: 1,
    },
    drift: { lines: [0, 0, 0], motes: [0, 5, 0] },
    decor: 'bubbles',
    ride: { gap: 1.45, float: 0.6 },
    calm: ['bowl', 'wave', 'hills'],
    build: ['steps', 'wave', 'snake', 'pipe'],
    peak: ['tunnel', 'glide'],
    music: {
      bpm: 84,
      chords: [
        { bass: 35, notes: [47, 54, 57, 61, 66] },
        { bass: 43, notes: [50, 55, 59, 62, 66] },
        { bass: 38, notes: [50, 57, 62, 66, 69] },
        { bass: 45, notes: [49, 52, 57, 61, 64] },
      ],
      arp: [0, null, 3, null, 2, null, 4, null, 1, null, 3, null, 2, 4, null, null],
      voice: { type: 'sine', up: 12, level: 0.075, length: 0.7, echo: 0.5, space: 0.5 },
      bass: [0, 6, 10], kick: [0, 10], hat: [], sparkle: 'sine',
      pad: 1.3, padTone: 260, tone: 2600, air: { frequency: 160, level: 0.09 },
    },
  },
  {
    name: 'Storm',
    colors: {
      top: '#080d20', mid: '#1b2f5c', horizon: '#6a94cf', mist: '#111f44',
      line: '#8db8ff', hot: '#ffffff', glass: '#070c1c', lit: '#1d3160',
    },
    look: {
      eclipse: 0, sun: 0, stars: 0, aurora: 0, shafts: 0, storm: 1, clouds: 0.3, caustics: 0, mirror: 0.12,
      across: 0.12, lengthwise: 0.75, exposure: 1.35, bloom: 0.36, water: 0, lines: 1, motes: 0,
    },
    drift: { lines: [6, -75, 0], motes: [0, 0, 0] },
    decor: 'spires',
    ride: { gap: 1, float: 1 },
    calm: ['pipe', 'wave'],
    build: ['switch', 'ridge', 'snake', 'slant', 'narrow'],
    peak: ['snake', 'drop'],
    music: {
      bpm: 120,
      chords: [
        { bass: 42, notes: [54, 57, 61, 64, 66] },
        { bass: 38, notes: [50, 57, 62, 64, 69] },
        { bass: 47, notes: [54, 59, 62, 66, 69] },
        { bass: 37, notes: [49, 56, 59, 64, 68] },
      ],
      arp: [0, 0, 2, 0, 3, 0, 2, 4, 0, 0, 2, 0, 4, 3, 2, 1],
      voice: { type: 'triangle', up: 0, level: 0.055, length: 0.16, echo: 0.18, space: 0.2 },
      bass: [0, 3, 6, 8, 11, 14], kick: [0, 6, 8], hat: [2, 4, 10, 12, 14, 15], sparkle: 'triangle',
      pad: 1, padTone: 320, tone: 12000, air: { frequency: 3800, level: 0.045 },
    },
  },
  {
    name: 'Night',
    colors: {
      top: '#020410', mid: '#071c42', horizon: '#2479a8', mist: '#041430',
      line: '#9deeff', hot: '#f4feff', glass: '#010309', lit: '#05142f',
    },
    look: {
      eclipse: 0, sun: 0, stars: 2, aurora: 2.8, shafts: 0, storm: 0, clouds: 0.1, caustics: 0, mirror: 1,
      across: 0.1, lengthwise: 0.12, exposure: 1.3, bloom: 0.3, water: 0, lines: 0.04, motes: 0.35,
    },
    drift: { lines: [0, 0, 0], motes: [0, -0.8, 0] },
    decor: 'crystals',
    ride: { gap: 1.35, float: 0.7 },
    calm: ['hills', 'bowl', 'pipe'],
    build: ['wave', 'steps', 'bowl', 'snake'],
    peak: ['glide', 'tunnel'],
    music: {
      bpm: 72,
      chords: [
        { bass: 45, notes: [57, 61, 64, 68, 71] },
        { bass: 44, notes: [52, 56, 59, 64, 71] },
        { bass: 42, notes: [54, 57, 61, 64, 68] },
        { bass: 38, notes: [50, 57, 61, 66, 69] },
      ],
      arp: [0, null, null, 2, null, null, 4, null, 3, null, null, 1, null, 4, null, null],
      voice: { type: 'sine', up: 24, level: 0.055, length: 1.5, echo: 0.55, space: 0.9 },
      bass: [0, 8], kick: [], hat: [], sparkle: 'sine',
      pad: 1.5, padTone: 420, tone: 16000, air: { frequency: 900, level: 0.012 },
    },
  },
  {
    name: 'Dawn',
    light: true,
    colors: {
      top: '#58a9e2', mid: '#93cbf2', horizon: '#eef9ff', mist: '#a9d6f3',
      line: '#3aa8ff', hot: '#ffffff', glass: '#1f62a6', lit: '#7fc0ec',
    },
    look: {
      eclipse: 0, sun: 1, stars: 0, aurora: 0, shafts: 0, storm: 0, clouds: 0.8, caustics: 0, mirror: 0.2,
      across: 0.8, lengthwise: 0.6, exposure: 1.6, bloom: 0.14, water: 0, lines: 0.12, motes: 0.5,
    },
    drift: { lines: [0, 0, 0], motes: [1.5, 0.8, 0] },
    decor: 'halos',
    ride: { gap: 1.15, float: 0.85 },
    calm: ['hills', 'wave', 'bowl'],
    build: ['slant', 'steps', 'switch', 'wave'],
    peak: ['drop', 'tunnel'],
    music: {
      bpm: 104,
      chords: [
        { bass: 38, notes: [50, 57, 62, 66, 69] },
        { bass: 40, notes: [52, 57, 59, 64, 66] },
        { bass: 45, notes: [52, 57, 61, 64, 69] },
        { bass: 42, notes: [54, 57, 61, 64, 69] },
      ],
      arp: [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 3, 4, 2, 3, 1, 2],
      voice: { type: 'triangle', up: 12, level: 0.04, length: 0.4, echo: 0.35, space: 0.4 },
      bass: [0, 6, 8, 14], kick: [0, 4, 8, 12], hat: [2, 6, 10, 14], sparkle: 'triangle',
      pad: 1.4, padTone: 700, tone: 18000, air: { frequency: 700, level: 0.012 },
    },
  },
];
const DANGER = '#ff5fb0'; // open edges
const worldAt = (count) => WORLDS[count % WORLDS.length];
