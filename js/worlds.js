// The worlds you surf through, in order. After the last one it starts over.
//
// colors   the palette. line = neon, glass and lit = the track itself,
//          accent = a second color for the scenery, boost = the >>> strips,
//          danger = edges without a rail
// look     how much of each effect to show, mostly 0 to 1
// above    what changes once you climb over the clouds (or out of the water)
// drift    which way the specks (lines) and dust (motes) move by themselves
// gap, float   how long jumps are, and how light you feel over bumps (1 = normal)
// calm, build  the ramps to pick from, see designPiece in track.js
// ride     the order of things. "calm" and "build" pick from the lists above.
// The scenery is in scenery.js and the songs are in songs.js.
const WORLDS = [
  {
    name: 'Dusk',
    song: 'dusk',
    scenery: 'city',
    colors: {
      top: '#040f30', mid: '#0c4596', horizon: '#8fe6ff', mist: '#0d4c9b',
      line: '#5fd6ff', hot: '#eafbff', glass: '#071733', lit: '#174273',
      accent: '#ffb765', boost: '#ffd056', danger: '#ff5fb0', aurora1: '#1f8fd0', aurora2: '#1a33ff',
    },
    look: {
      eclipse: 1, sun: 0, stars: 1, aurora: 0.3, shafts: 0, storm: 0, clouds: 0.55, caustics: 0, mirror: 0,
      sea: 0, peaks: 0, skyline: 1, across: 1, lengthwise: 1, exposure: 1.25, bloom: 0.3, water: 0, lines: 0.3, motes: 0.12,
    },
    above: {
      colors: { top: '#020a24', mid: '#0a357f', mist: '#2a72c4' },
      look: { stars: 1.8, aurora: 0.9, skyline: 0, clouds: 0.8 },
    },
    drift: { lines: [0, 0, 0], motes: [0, 0.6, 0] },
    gap: 1,
    float: 1,
    calm: ['pipe', 'hills', 'bowl'],
    build: ['wave', 'slant', 'snake', 'switch'],
    ride: ['calm', 'launch', 'build', 'rush', 'build', 'tower', 'launch', 'climb', 'crest', 'drop', 'glide'],
  },
  {
    name: 'Deep',
    song: 'deep',
    scenery: 'reef',
    colors: {
      top: '#1a9fa4', mid: '#075a68', horizon: '#46d9b4', mist: '#02222e',
      line: '#6bffd2', hot: '#f1fff8', glass: '#021a22', lit: '#0a4a50',
      accent: '#ff8d76', boost: '#ffd76e', danger: '#ff5a74', aurora1: '#1f8fd0', aurora2: '#1a33ff',
    },
    look: {
      eclipse: 0, sun: 0, stars: 0, aurora: 0, shafts: 1, storm: 0, clouds: 0.12, caustics: 1, mirror: 0,
      sea: 1, peaks: 0, skyline: 0, across: 0.22, lengthwise: 0, exposure: 1.25, bloom: 0.32, water: 1, lines: 0.05, motes: 1,
    },
    above: {
      colors: { top: '#40539c', mid: '#ee8674', horizon: '#ffd9ae', mist: '#0e7f7c', glass: '#0b3b3d', lit: '#2f9c8f' },
      look: { sun: 0.9, shafts: 0, caustics: 0.4, water: 0, motes: 0.1, lines: 0.2, exposure: 1.4, bloom: 0.2 },
    },
    drift: { lines: [0, 0, 0], motes: [0, 5, 0] },
    gap: 1.25,
    float: 0.6,
    calm: ['bowl', 'wave', 'hills'],
    build: ['wave', 'snake', 'pipe', 'bowl'],
    ride: ['calm', 'launch', 'steps', 'whale', 'rush', 'build', 'launch', 'build', 'breach', 'plunge', 'calm', 'glide'],
  },
  {
    name: 'Storm',
    song: 'storm',
    scenery: 'islands',
    colors: {
      top: '#0c0620', mid: '#32186a', horizon: '#8d62dd', mist: '#180a38',
      line: '#b892ff', hot: '#fff3d6', glass: '#0b0518', lit: '#321a63',
      accent: '#ffcf5e', boost: '#ffd35c', danger: '#ff4d7d', aurora1: '#7a3cff', aurora2: '#ffb84a',
    },
    look: {
      eclipse: 0, sun: 0, stars: 0, aurora: 0, shafts: 0, storm: 1, clouds: 0.3, caustics: 0, mirror: 0.12,
      sea: 0, peaks: 0, skyline: 0, across: 0.12, lengthwise: 0.75, exposure: 1.35, bloom: 0.34, water: 0, lines: 1, motes: 0,
    },
    above: {
      colors: { top: '#070520', mid: '#3d2b8a', horizon: '#ffc98a', mist: '#54359a' },
      look: { storm: 0, sun: 0.75, stars: 1.8, lines: 0.04, motes: 0.3, clouds: 0.5, bloom: 0.26 },
    },
    drift: { lines: [6, -75, 0], motes: [0, 0.4, 0] },
    gap: 1,
    float: 1,
    calm: ['pipe', 'wave'],
    build: ['switch', 'ridge', 'snake', 'slant', 'narrow'],
    ride: ['build', 'launch', 'calm', 'build', 'rush', 'launch', 'build', 'spiral', 'crest', 'drop', 'build', 'glide'],
  },
  {
    name: 'Night',
    song: 'night',
    scenery: 'mountains',
    colors: {
      top: '#010209', mid: '#030f1a', horizon: '#0f4a4a', mist: '#020c14',
      line: '#bfeee6', hot: '#ffffff', glass: '#010306', lit: '#05171a',
      accent: '#37ff9b', boost: '#ffd78a', danger: '#ff5c8f', aurora1: '#2bff94', aurora2: '#8a4bff',
    },
    look: {
      eclipse: 0, sun: 0, stars: 2, aurora: 2.8, shafts: 0, storm: 0, clouds: 0.1, caustics: 0, mirror: 0.75,
      sea: 0, peaks: 1, skyline: 0, across: 0.1, lengthwise: 0.12, exposure: 1.3, bloom: 0.3, water: 0, lines: 0.04, motes: 0.4,
    },
    above: {
      colors: { mid: '#05202d', horizon: '#1f7f74', mist: '#0a2b3a' },
      look: { aurora: 3.8, clouds: 0.4 },
    },
    drift: { lines: [0, 0, 0], motes: [0.4, -1.4, 0] },
    gap: 1.2,
    float: 0.7,
    calm: ['hills', 'bowl', 'pipe'],
    build: ['wave', 'bowl', 'snake', 'hills'],
    ride: ['calm', 'launch', 'calm', 'cave', 'build', 'steps', 'climb', 'crest', 'launch', 'drop', 'calm', 'glide'],
  },
  {
    name: 'Dawn',
    song: 'dawn',
    scenery: 'balloons',
    light: true,
    colors: {
      top: '#4a62d8', mid: '#ff8296', horizon: '#ffcf8f', mist: '#f79ab2',
      line: '#ffeab8', hot: '#fffaf0', glass: '#561c56', lit: '#d85b68',
      accent: '#ff5a5f', boost: '#ffe14d', danger: '#4b1fff', aurora1: '#1f8fd0', aurora2: '#1a33ff',
    },
    look: {
      eclipse: 0, sun: 1, stars: 0, aurora: 0, shafts: 0, storm: 0, clouds: 0.7, caustics: 0, mirror: 0.1,
      sea: 0, peaks: 0, skyline: 0, across: 0.5, lengthwise: 0.45, exposure: 1.6, bloom: 0.18, water: 0, lines: 0.12, motes: 0.5,
    },
    above: {
      colors: { top: '#3f66dc', mid: '#ff98a0', horizon: '#ffdfa6', mist: '#e889b4' },
      look: { clouds: 1, exposure: 1.7 },
    },
    drift: { lines: [0, 0, 0], motes: [1.5, 0.8, 0] },
    gap: 1.1,
    float: 0.85,
    calm: ['hills', 'wave', 'bowl'],
    build: ['slant', 'switch', 'wave', 'snake'],
    ride: ['calm', 'launch', 'build', 'rush', 'launch', 'build', 'climb', 'crest', 'launch', 'calm', 'drop', 'steps', 'glide'],
  },
];
const worldAt = (count) => WORLDS[count % WORLDS.length];
