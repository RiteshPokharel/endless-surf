// The five songs. Each one is written for its world, with its own key, speed,
// instruments, beat and melody. The instruments themselves are in sound.js.
//
// Notes are MIDI numbers (60 = middle C). A bar has 16 steps.
//   hold   how many bars each chord lasts     swing  how late the off-steps come
//   tone   how bright it is, 18000 = fully    air    the sound of the place itself
//   mix    evens out the loudness between songs
//   play   called on every step. level goes from 0 (calm) to about 5 (big
//          moments) and decides which instruments join in.
//   touch  the sound your carves, landings and tricks make

// A melody: one row per bar, each note is [step, note, length in steps]
const melody = (rows) => {
  const at = new Map();
  rows.forEach((row, bar) => row.forEach(([step, note, length]) => at.set(bar * 16 + step, { note, length })));
  return { bars: rows.length, at: (bar, step) => at.get((bar % rows.length) * 16 + step) };
};

const SONGS = {
  // Neon and steady: running notes over a warm held chord. In A major.
  dusk: {
    bpm: 112, tone: 18000, air: { frequency: 300, level: 0 }, mix: 1, pad: 1, padTone: 380,
    chords: [
      { bass: 38, notes: [50, 57, 61, 64, 66] },
      { bass: 45, notes: [49, 57, 61, 64, 69] },
      { bass: 42, notes: [54, 57, 61, 64, 69] },
      { bass: 40, notes: [52, 56, 59, 64, 66] },
    ],
    arp: [0, 2, 4, 3, 1, 3, 4, 2, 0, 3, 4, 2, 1, 4, 3, 2],
    play(o, { time, s, bar, chord, level }) {
      const step = bar * 16 + s;
      if (s === 0) o.pad.forEach((osc, i) => osc.frequency.setTargetAtTime(midi(chord.notes[i]), time, 0.09));
      o.note(chord.notes[this.arp[s]] + 12, time, {
        level: 0.035 * (s % 4 === 0 ? 1.3 : 0.85), length: 0.22, to: o.music, echo: 0.25, space: 0.15, pan: Math.sin(step * 0.7) * 0.4,
      });
      if (level > 0.6 && s % 2 === 0) o.note(chord.bass, time, { level: 0.17, length: 0.24, to: o.music });
      if (level > 1.6 && s % 4 === 0) o.thump(time, 0.36, o.music);
      if (level > 2.5 && s % 4 === 2) o.hiss(time, { level: 0.035, length: 0.05, type: 'highpass', from: 8000, to: 9000, out: o.music });
      if (level > 3.4 && s % 2 === 0) {
        o.note(chord.notes[(s / 2 + bar) % 5] + 24, time, {
          level: 0.02, length: 0.2, type: 'square', to: o.music, echo: 0.3, space: 0.4, pan: Math.cos(step) * 0.5,
        });
      }
    },
    touch(o, note, time, level, pan) { o.note(note, time, { level, length: 1.2, type: 'sine', attack: 0.012, echo: 0.45, space: 0.7, pan }); },
  },

  // Slow and dreamy: electric piano, round bass, a lazy beat. In A flat major.
  deep: {
    bpm: 78, swing: 0.3, tone: 3800, toneAbove: 16000, air: { frequency: 160, level: 0.07 }, mix: 1,
    chords: [
      { bass: 37, notes: [53, 56, 60, 63, 68] }, // D flat maj9
      { bass: 36, notes: [51, 55, 58, 60, 63] }, // C m7
      { bass: 41, notes: [56, 60, 63, 67, 72] }, // F m9
      { bass: 39, notes: [53, 56, 58, 61, 65] }, // E flat 9 sus
      { bass: 37, notes: [53, 56, 60, 63, 68] },
      { bass: 44, notes: [55, 58, 60, 63, 67] }, // A flat maj9
      { bass: 34, notes: [53, 56, 60, 61, 65] }, // B flat m9
      { bass: 39, notes: [53, 56, 58, 61, 65] },
    ],
    tune: melody([
      [[4, 75, 4], [8, 72, 4], [12, 68, 4]],
      [[2, 70, 6], [8, 67, 6]],
      [[4, 72, 4], [8, 75, 2], [10, 79, 6]],
      [[0, 77, 6], [6, 73, 6], [12, 70, 4]],
      [[4, 68, 4], [8, 72, 4], [12, 77, 4]],
      [[0, 75, 8], [8, 72, 6]],
      [[2, 73, 4], [6, 72, 4], [10, 68, 6]],
      [[0, 70, 10]],
    ]),
    play(o, { time, s, bar, chord, level, beat }) {
      const odd = bar % 2 === 1;
      const n = chord.notes;
      const strum = (list, loud, length) => list.forEach((k, j) => {
        o.keys(n[k], time + j * 0.014, { level: loud * (0.9 + Math.random() * 0.2), length, pan: (k - 2) * 0.16, echo: 0.1 });
      });
      if (s === 0) {
        strum([0, 1, 2, 3], 0.085, 3);
        o.swell(n.slice(0, 3), time, beat * 4, { level: 0.016 + level * 0.004, tone: 480 + level * 150 });
      }
      if (s === (odd ? 7 : 6)) strum([2, 3, 4], 0.066, 1.6);
      if (s === (odd ? 10 : 11)) strum(odd ? [1, 3] : [3], 0.058, 1.3);
      if (odd && s === 14) strum([4], 0.056, 1);

      if (level > 0.5) {
        if (s === 0) o.sub(chord.bass, time, { level: 0.085, length: beat * 2.2 });
        if (s === 10) o.sub(chord.bass, time, { level: 0.066, length: beat * 1.1 });
        if (odd && s === 14) o.sub(chord.bass + 7, time, { level: 0.055, length: beat * 0.45 });
      }
      if (level > 1.1) {
        if (s === 0 || s === 10) o.kick(time, 0.24, 0.2);
        if (s === 4 || s === 12) o.brush(time, 0.075);
        if (odd && s === 7) o.kick(time, 0.16, 0.2);
      }
      if (level > 1.9 && s % 2 === 0) o.hat(time, s % 4 === 2 ? 0.02 : 0.01, 0.045);
      const sung = this.tune.at(bar, s);
      if (level > 1 && sung) o.bell(sung.note, time, { level: 0.075, length: 1.6, echo: 0.5, space: 0.5, pan: Math.sin(bar) * 0.3 });
      if (level > 3 && s === 0) o.choir(n.slice(1, 4).map((k) => k + 12), time, beat * 4, { level: 0.02, open: 0.2 });
    },
    touch(o, note, time, level, pan) { o.bell(note, time, { level: level * 1.1, length: 1.5, echo: 0.55, space: 0.6, pan }); },
  },

  // Fast and rolling: drum and bass, with strings above it. In D minor.
  storm: {
    bpm: 172, hold: 2, tone: 16000, air: { frequency: 3800, level: 0.035 }, mix: 1,
    chords: [
      { bass: 38, notes: [53, 57, 60, 64, 69] }, // D m9
      { bass: 34, notes: [53, 57, 60, 62, 69] }, // B flat maj9
      { bass: 41, notes: [52, 57, 60, 67, 69] }, // F maj9
      { bass: 36, notes: [52, 55, 60, 62, 69] }, // C 6/9
    ],
    arp: [0, 2, 4, 1, 3, 4, 2, 0, 1, 3, 4, 2, 3, 1, 4, 2],
    tune: melody([
      [[0, 81, 14]], [[4, 79, 4], [8, 76, 8]],
      [[0, 77, 14]], [[4, 72, 4], [8, 74, 8]],
      [[0, 79, 14]], [[4, 77, 4], [8, 76, 8]],
      [[0, 74, 10], [10, 76, 6]], [[0, 79, 14]],
    ]),
    play(o, { time, s, bar, chord, level, beat }) {
      const odd = bar % 2 === 1;
      const n = chord.notes;
      if (!odd && s === 0) o.swell(n, time, beat * 8, { level: 0.024 + level * 0.002, tone: 800 + level * 330, attack: 0.35, wide: 9 });
      if (s % 2 === 0 || level > 2.2) {
        o.string(n[this.arp[(s + bar * 3) % 16]] + 12, time, { level: 0.075 + (s % 4 === 0 ? 0.03 : 0), pan: Math.sin((bar * 16 + s) * 0.9) * 0.55, echo: 0.22, space: 0.25 });
      }

      if (level > 1.1) { // the two-step beat
        if (s === 0 || s === 10) { o.kick(time, 0.3, 0.13); o.dip(time, 0.45, beat * 0.45); }
        if (s === 4 || s === 12) o.snare(time, 0.15);
        if (level > 2 && (s === 7 || (odd && (s === 9 || s === 15)))) o.snare(time, 0.045);
        if (bar % 8 === 7 && s > 11) o.snare(time, 0.05 + (s - 11) * 0.025);
      }
      if (level > 0.5 && s % 2 === 0) o.hat(time, (s % 4 === 2 ? 0.026 : 0.014) + (level > 3 ? 0.006 : 0), s === 14 ? 0.12 : 0.035);
      if (level > 3 && s % 2 === 1) o.hat(time, 0.009, 0.025);

      const riff = odd ? { 0: 3, 6: 3, 12: 2, 14: 2 } : { 0: 6, 7: 2, 10: 5 };
      if (riff[s]) {
        const root = chord.bass + (odd && s === 14 ? 7 : 0);
        if (level > 1.1) o.growl(root, time, { level: 0.042, length: (riff[s] * beat) / 4, tone: 300 + level * 90 });
        else if (s === 0 && !odd) o.sub(root, time, { level: 0.05, length: beat * 5 });
      }
      const sung = this.tune.at(bar, s);
      if (level > 2.9 && sung) o.violin(sung.note, time, { level: 0.04, length: (sung.length * beat) / 4 });
    },
    touch(o, note, time, level, pan) { o.string(note + 12, time, { level: level * 1.5, echo: 0.45, space: 0.5, pan }); },
  },

  // Quiet and huge: felt piano and a choir, hardly any drums. In E minor.
  night: {
    bpm: 63, tone: 15000, air: { frequency: 900, level: 0.01 }, mix: 1,
    chords: [
      { bass: 36, notes: [55, 59, 62, 64, 71] }, // C maj9
      { bass: 35, notes: [50, 55, 59, 62, 69] }, // G over B
      { bass: 33, notes: [52, 55, 59, 60, 67] }, // A m9
      { bass: 40, notes: [55, 59, 62, 66, 71] }, // E m9
      { bass: 36, notes: [55, 59, 62, 64, 71] },
      { bass: 42, notes: [57, 62, 64, 66, 69] }, // D over F sharp
      { bass: 40, notes: [55, 59, 62, 66, 71] },
      { bass: 38, notes: [57, 62, 64, 69, 74] }, // D sus2
    ],
    tune: melody([
      [[4, 76, 4], [8, 79, 4], [12, 83, 4]],
      [[0, 81, 8], [8, 74, 8]],
      [[4, 72, 4], [8, 76, 4], [12, 79, 4]],
      [[0, 78, 8], [8, 71, 8]],
      [[4, 76, 4], [8, 79, 6], [14, 81, 2]],
      [[0, 78, 6], [6, 76, 4], [10, 74, 6]],
      [[0, 76, 8], [8, 83, 8]],
      [[0, 81, 8], [8, 76, 8]],
    ]),
    play(o, { time, s, bar, chord, level, beat }) {
      const n = chord.notes;
      const human = () => Math.random() * 0.022;
      if (s === 0) {
        o.piano(chord.bass + 12, time + human(), { level: 0.17, pan: -0.25 });
        o.choir(n.slice(0, 4), time, beat * 4, { level: 0.02 + level * 0.004, open: clamp((level - 1) / 3, 0, 1) });
      }
      const rolling = { 2: 0, 4: 2, 6: 3, 8: 4, 10: 3, 12: 2, 14: 1 };
      if (s in rolling && (level > 0.9 || s % 4 === 0)) {
        o.piano(n[rolling[s]], time + human(), { level: 0.085 + Math.random() * 0.025, pan: (rolling[s] - 2) * 0.13 });
      }
      const sung = this.tune.at(bar, s);
      if (level > 0.55 && sung) o.piano(sung.note, time + human(), { level: 0.13 + level * 0.008, pan: 0.2, echo: 0.16 });

      if (level > 1 && s === 0) o.sub(chord.bass, time, { level: 0.045, length: beat * 3.4, attack: 0.2 });
      if (level > 2 && (s === 0 || s === 3)) o.kick(time, s ? 0.08 : 0.14, 0.3); // a heartbeat
      if (level > 2.6 && s % 4 === 2) o.shake(time, 0.018);
      if (level > 2.9 && s === 0) o.choir(n.slice(1, 4).map((k) => k + 12), time, beat * 4, { level: 0.022, open: 0.8 });
      if (level > 3.3 && (s === 8 || (bar % 2 && s === 14))) o.tom(time, 0.22);
      if ((bar * 7 + s * 3) % 11 === 0 && s % 2 === 0) o.bell(n[(bar + s) % 5] + 24, time, { level: 0.012, length: 2.2, space: 1, echo: 0.4, pan: Math.sin(s * 3 + bar) * 0.8 });
    },
    touch(o, note, time, level, pan) { o.piano(note, time, { level: level * 1.9, pan, echo: 0.4, space: 0.9 }); },
  },

  // Bright and bouncy: plucked strings, claps and a whistled tune. In F sharp major.
  dawn: {
    bpm: 118, tone: 18000, air: { frequency: 700, level: 0.01 }, mix: 1.2,
    chords: [
      { bass: 42, notes: [58, 61, 66, 68, 73] },
      { bass: 41, notes: [56, 61, 65, 68, 73] },
      { bass: 39, notes: [58, 61, 63, 66, 70] },
      { bass: 35, notes: [59, 61, 63, 66, 71] },
      { bass: 46, notes: [58, 61, 66, 68, 73] },
      { bass: 35, notes: [59, 63, 66, 70, 75] },
      { bass: 37, notes: [56, 61, 66, 68, 73] },
      { bass: 37, notes: [56, 61, 65, 68, 73] },
    ],
    tune: melody([
      [[0, 82, 3], [3, 80, 3], [6, 78, 2], [8, 73, 5], [14, 78, 2]],
      [[0, 80, 6], [8, 77, 4], [12, 73, 3]],
      [[0, 82, 3], [3, 80, 3], [6, 78, 2], [8, 75, 5], [14, 78, 2]],
      [[0, 78, 6], [8, 75, 6]],
      [[0, 82, 3], [3, 85, 3], [6, 82, 2], [8, 80, 4], [12, 78, 4]],
      [[0, 75, 3], [3, 78, 3], [6, 80, 2], [8, 82, 7]],
      [[0, 80, 6], [8, 78, 4], [12, 80, 4]],
      [[0, 73, 9]],
    ]),
    play(o, { time, s, bar, chord, level, beat }) {
      const n = chord.notes;
      const picked = { 0: 0, 3: 2, 6: 4, 8: 1, 11: 3, 14: 4 };
      if (s in picked) {
        o.string(n[picked[s]], time, { level: 0.15, pan: -0.3, space: 0.16, to: o.duck });
        if (level > 1.2) o.string(n[(picked[s] + 2) % 5] + 12, time + 0.012, { level: 0.085, pan: 0.35, space: 0.25, echo: 0.12, to: o.duck });
      }
      if (level > 2.4 && s % 2 === 0) o.mallet(n[(s / 2 + bar * 3) % 5] + 12, time, { level: 0.045, pan: Math.sin(s) * 0.5, space: 0.2 });
      if (s === 0) o.swell(n.slice(0, 4), time, beat * 4, { level: 0.012 + level * 0.002, tone: 700 + level * 260, to: o.duck });

      if (level > 0.6 && [0, 3, 6, 8, 11, 14].includes(s)) {
        o.pluckBass(chord.bass + (s === 6 || s === 14 ? 12 : 0), time, { level: 0.14, length: beat * 0.55 });
      }
      if (level > 1.2) {
        if (s % 4 === 0) { o.kick(time, 0.32, 0.18); o.dip(time, 0.4, beat * 0.7); }
        if (s === 4 || s === 12) o.clap(time, 0.1);
      }
      if (level > 1.9 && s % 4 === 2) o.hat(time, 0.032, 0.09);
      if (level > 2.7) o.shake(time, s % 4 === 2 ? 0.022 : 0.011);
      const sung = this.tune.at(bar, s);
      if (level > 1.5 && sung) o.whistle(sung.note, time, { level: 0.06, length: (sung.length * beat) / 4 });
    },
    touch(o, note, time, level, pan) { o.string(note, time, { level: level * 2, echo: 0.35, space: 0.5, pan }); },
  },
};
