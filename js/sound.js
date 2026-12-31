// All the sound is made live in the browser, there are no audio files.
// This file has the instruments and the effects. The songs are in songs.js.

const midi = (note) => 440 * 2 ** ((note - 69) / 12);

// Some instruments are worked out once per note, then played back like a recording
const RATE = 32000;

// A plucked string: a burst of noise that keeps going round and slowly smooths out
function stringRecording(note) {
  const period = Math.floor(RATE / midi(note));
  const data = new Float32Array(Math.floor(RATE * clamp(2.5 - (note - 48) * 0.035, 0.8, 2.5)));
  let last = 0;
  let sum = 0;
  for (let i = 0; i < period; i++) { last = lerp(Math.random() * 2 - 1, last, 0.45); data[i] = last; sum += last; }
  for (let i = 0; i < period; i++) data[i] -= sum / period;
  const keep = 0.997 - (note - 48) * 0.00005;
  for (let i = period; i < data.length; i++) data[i] = keep * 0.5 * (data[i - period] + (i > period ? data[i - period - 1] : 0));
  return { data, speed: (midi(note) * (period + 0.5)) / RATE };
}

// A soft piano: a stack of overtones, the high ones dying away first
function pianoRecording(note) {
  const f = midi(note);
  const data = new Float32Array(Math.floor(RATE * clamp(5 - (note - 48) * 0.05, 2.4, 5)));
  for (let k = 1; k <= 9; k++) {
    const freq = f * k * Math.sqrt(1 + 0.0004 * k * k);
    if (freq > 7000) break;
    const w = (TAU * freq) / RATE;
    const fade = Math.exp(-1 / (RATE * (clamp(1.7 - (note - 60) * 0.02, 0.7, 2.2) / (1 + 0.45 * (k - 1)))));
    const a = 2 * fade * Math.cos(w);
    const b = fade * fade;
    let y1 = 0;
    let y2 = -Math.sin(w) * (0.9 ** k * Math.exp(-0.42 * (k - 1)));
    for (let i = 0; i < data.length; i++) { const y = a * y1 - b * y2; y2 = y1; y1 = y; data[i] += y; }
  }
  let felt = 0;
  for (let i = 0; i < RATE * 0.03; i++) { felt = lerp(Math.random() * 2 - 1, felt, 0.9); data[i] += felt * 0.25 * Math.exp(-i / (RATE * 0.006)); }
  for (let i = 0; i < 90; i++) data[i] *= i / 90;
  return { data, speed: 1 };
}

const RECORDINGS = { string: stringRecording, piano: pianoRecording };

class Sound {
  constructor() {
    this.ctx = null;
    this.on = store.get('sound', 'on') === 'on';
    this.song = SONGS[WORLDS[0].song];
    this.coming = null; // the next world's song, starts on the next bar
    this.level = 0;
    this.step = 0;
    this.beats = [];
    this.hop = 0;
    this.shelf = new Map(); // finished recordings
    this.wanted = [];
    // Work these out ahead of time, a little each frame (see prepare)
    for (let note = 48; note <= 96; note++) this.wanted.push(['piano', note], ['string', note]);
  }

  // Browsers only allow sound after a key press, so this runs on the first one
  start() {
    const Context = window.AudioContext || window.webkitAudioContext;
    // Without this an iPhone on silent plays nothing
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    if (!this.ctx && Context) this.build(new Context());
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
  }

  pause() { if (this.ctx) this.ctx.suspend(); }
  ready() { return Boolean(this.ctx) && this.ctx.state === 'running'; }

  toggle() {
    this.on = !this.on;
    store.set('sound', this.on ? 'on' : 'off');
    if (this.ctx) this.master.gain.setTargetAtTime(this.on ? 0.75 : 0, this.ctx.currentTime, 0.03);
    return this.on;
  }

  recording(kind, note) {
    const key = kind + note;
    if (!this.shelf.has(key)) {
      const { data, speed } = RECORDINGS[kind](note);
      const last = Math.min(2000, data.length);
      for (let i = 0; i < last; i++) data[data.length - 1 - i] *= i / last;
      const peak = data.reduce((most, x) => Math.max(most, Math.abs(x)), 0.001);
      const buffer = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: RATE });
      buffer.copyToChannel(data.map((x) => x / peak), 0);
      this.shelf.set(key, { buffer, speed });
    }
    return this.shelf.get(key);
  }

  prepare() { if (this.wanted.length && typeof AudioBuffer === 'function') this.recording(...this.wanted.pop()); }

  gain(value, to) {
    const node = this.ctx.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  }

  filter(type, frequency, q, to) {
    const node = this.ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  }

  build(ctx) {
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.connect(ctx.destination);
    this.master = this.gain(this.on ? 0.75 : 0, limiter);
    this.shine = this.filter('highshelf', 3000, 0, this.master);          // sparkles up when you're boosted
    this.tone = this.filter('lowpass', this.song.tone, 0.3, this.shine);  // closes underwater and when you fall
    this.cut = this.filter('highpass', 10, 0.4, this.tone);               // takes the drums away on big jumps
    this.music = this.gain(1, this.cut);
    this.duck = this.gain(1, this.music);                                 // dips a little on every kick
    this.fx = this.gain(1, this.tone);

    // A big soft room: two channels of noise fading out over three seconds
    const room = ctx.createBuffer(2, ctx.sampleRate * 3.2, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = room.getChannelData(side);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        last = lerp(Math.random() * 2 - 1, last, 0.35 + t * 0.6); // darker as it fades
        data[i] = last * (1 - t) ** 2.6;
      }
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = room;
    reverb.connect(this.gain(0.9, this.tone));
    this.space = this.gain(1, reverb);

    this.echo = ctx.createDelay(2);
    this.echo.connect(this.gain(0.38, this.echo));
    this.echo.connect(this.gain(0.5, this.tone));
    this.echo.connect(this.gain(0.25, this.space));

    // Wind, sliding and each world's air are all filtered noise
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (type, frequency, q) => {
      const level = this.gain(0, this.fx);
      const filter = this.filter(type, frequency, q, level);
      const source = ctx.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      source.connect(filter);
      source.start(0, Math.random());
      return { filter, level };
    };
    this.wind = loop('bandpass', 400, 0.6);
    this.scrape = loop('bandpass', 2600, 1.2);
    this.air = loop('bandpass', 300, 0.5);

    // The held chord at dusk
    this.padLevel = this.gain(0, this.music);
    this.padLevel.connect(this.gain(0.6, this.space));
    this.padFilter = this.filter('lowpass', 400, 0.7, this.padLevel);
    this.pad = SONGS.dusk.chords[0].notes.map((note, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = midi(note);
      osc.detune.value = (i - 2) * 5;
      osc.connect(this.padFilter);
      osc.start();
      return osc;
    });

    // Singers don't hold a note perfectly still
    this.vibrato = ctx.createOscillator();
    this.vibrato.frequency.value = 5.1;
    this.vibrato.start();

    this.nextTime = ctx.currentTime + 0.1;
    this.tuneTo(this.song);
  }

  sixteenth() { return 60 / this.song.bpm / 4; }

  tuneTo(song) {
    this.song = song;
    this.step = 0;
    this.chord = song.chords[0];
    const now = this.ctx.currentTime;
    this.echo.delayTime.setTargetAtTime(this.sixteenth() * 3, now, 0.1);
    this.music.gain.setTargetAtTime(song.mix, now, 0.05);
  }

  // A new world: let its song in on the next bar, or right away
  enter(count, now) {
    const song = SONGS[worldAt(count).song];
    if (now || !this.ctx) {
      this.coming = null;
      if (this.ctx) this.tuneTo(song);
      else this.song = song;
    } else if (song !== this.song) this.coming = song;
  }

  // ---- Instruments ----

  // Where a sound goes: straight out, to one side, into the echo and the big room
  send(node, { to = this.music, pan = 0, echo = 0, space = 0 }) {
    let out = node;
    if (pan && this.ctx.createStereoPanner) {
      out = this.ctx.createStereoPanner();
      out.pan.value = clamp(pan, -1, 1);
      node.connect(out);
    }
    out.connect(to);
    if (echo) out.connect(this.gain(echo, this.echo));
    if (space) out.connect(this.gain(space, this.space));
  }

  // Up fast, then fading away
  shape(time, level, attack, length) {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(level, time + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + attack + length);
    return env;
  }

  // Up slowly, held, then down slowly
  held(time, level, attack, length, release) {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + attack);
    env.gain.setValueAtTime(level, time + Math.max(attack, length));
    env.gain.linearRampToValueAtTime(0, time + Math.max(attack, length) + release);
    return env;
  }

  tonegen(type, frequency, time, end, to, detune = 0) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    osc.detune.value = detune;
    osc.connect(to);
    osc.start(time);
    osc.stop(end);
    return osc;
  }

  // One plain tone. Effects use this too, so it goes to fx unless told otherwise.
  note(note, time, { level = 0.1, length = 0.3, type = 'triangle', to = this.fx, attack = 0.006, echo = 0, space = 0, pan = 0 }) {
    const env = this.shape(time, level, attack, length);
    this.send(env, { to, pan, echo, space });
    return this.tonegen(type, midi(note), time, time + attack + length + 0.05, env);
  }

  // Electric piano: two hidden tones shake a third one, which gives it the bell in front
  keys(note, time, { level = 0.05, length = 1.8, echo = 0, space = 0.25, pan = 0 }) {
    const { ctx } = this;
    const f = midi(note);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(level, time + 0.005);
    env.gain.exponentialRampToValueAtTime(level * 0.42, time + 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, time + length);
    this.send(env, { pan, echo, space });
    const end = time + length + 0.05;
    const tone = this.tonegen('sine', f, time, end, env, Math.random() * 6 - 3);
    const warmth = ctx.createGain();
    warmth.gain.setValueAtTime(f * 1.1, time);
    warmth.gain.exponentialRampToValueAtTime(f * 0.18, time + 0.7);
    warmth.connect(tone.frequency);
    this.tonegen('sine', f, time, end, warmth);
    const bell = ctx.createGain();
    bell.gain.setValueAtTime(f * 1.3, time);
    bell.gain.exponentialRampToValueAtTime(0.01, time + 0.16);
    bell.connect(tone.frequency);
    this.tonegen('sine', Math.min(f * 14, 9000), time, time + 0.2, bell);
  }

  play(kind, note, time, { level, length, ...where }) {
    const { buffer, speed } = this.recording(kind, note);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const env = this.gain(level, this.ctx.destination);
    env.disconnect();
    source.connect(env);
    this.send(env, where);
    source.start(time);
  }

  string(note, time, options) { this.play('string', note, time, { level: 0.12, ...options }); }
  piano(note, time, options) { this.play('piano', note, time, { level: 0.12, space: 0.4, ...options }); }

  // A music box: a pure tone with a short bright one on top
  bell(note, time, { level = 0.05, length = 1.4, ...where }) {
    const env = this.shape(time, level, 0.004, length);
    this.send(env, where);
    this.tonegen('sine', midi(note), time, time + length + 0.05, env);
    const ping = this.shape(time, level * 0.35, 0.002, length * 0.22);
    this.send(ping, where);
    this.tonegen('sine', midi(note) * 2.76, time, time + length * 0.3 + 0.05, ping);
  }

  mallet(note, time, { level = 0.05, ...where }) {
    const env = this.shape(time, level, 0.003, 0.34);
    this.send(env, where);
    this.tonegen('sine', midi(note), time, time + 0.4, env);
    const knock = this.shape(time, level * 0.4, 0.002, 0.05);
    this.send(knock, where);
    this.tonegen('sine', midi(note) * 3.98, time, time + 0.1, knock);
  }

  // Soft strings holding a chord
  swell(notes, time, length, { level = 0.015, tone = 700, attack = 0.6, wide = 6, to = this.music }) {
    const env = this.held(time, level, attack, length, 0.9);
    this.send(env, { to, space: 0.5 });
    const dark = this.filter('lowpass', tone, 0.5, env);
    notes.forEach((note) => [-wide, wide].forEach((d) => this.tonegen('sawtooth', midi(note), time, time + length + 1, dark, d)));
  }

  // People singing: rough tones pushed through the shape of a mouth. open = ooh to aah
  choir(notes, time, length, { level = 0.02, open = 0 }) {
    const env = this.held(time, level, Math.min(1.3, length * 0.4), length, 1.6);
    this.send(env, { space: 0.9 });
    const mouth = this.gain(1, env);
    mouth.disconnect();
    [[lerp(360, 740, open), 1.6, 5], [lerp(800, 1180, open), lerp(0.7, 1.2, open), 7], [lerp(2300, 2750, open), lerp(0.12, 0.4, open), 9]].forEach(([frequency, loud, q]) => {
      mouth.connect(this.filter('bandpass', frequency, q, this.gain(loud, env)));
    });
    const wobble = this.gain(6, this.ctx.destination);
    wobble.disconnect();
    this.vibrato.connect(wobble);
    const end = time + length + 1.7;
    notes.forEach((note) => {
      [-7, 6].forEach((d) => wobble.connect(this.tonegen('sawtooth', midi(note), time, end, mouth, d).detune));
      this.tonegen('triangle', midi(note), time, end, this.gain(0.5, env));
    });
    // Let go of the wobble once they've finished
    this.tonegen('sine', 1, time, end, this.gain(0, env)).onended = () => { try { this.vibrato.disconnect(wobble); } catch { /* already gone */ } };
  }

  violin(note, time, { level = 0.03, length = 1 }) {
    const env = this.held(time, level, 0.09, length, 0.25);
    this.send(env, { space: 0.6, echo: 0.2 });
    const soft = this.filter('lowpass', 2600, 0.6, env);
    const wobble = this.ctx.createGain();
    wobble.gain.setValueAtTime(0, time);
    wobble.gain.linearRampToValueAtTime(9, time + 0.4);
    const lfo = this.tonegen('sine', 5.4, time, time + length + 0.3, wobble);
    [-6, 6].forEach((d) => wobble.connect(this.tonegen('sawtooth', midi(note), time, time + length + 0.3, soft, d).detune));
    return lfo;
  }

  whistle(note, time, { level = 0.05, length = 0.4 }) {
    const env = this.held(time, level, 0.03, length * 0.85, 0.12);
    this.send(env, { space: 0.45, echo: 0.22, pan: 0.1 });
    const osc = this.tonegen('sine', midi(note), time, time + length + 0.2, env);
    osc.frequency.setValueAtTime(midi(note) * 0.965, time);
    osc.frequency.exponentialRampToValueAtTime(midi(note), time + 0.05);
    this.tonegen('triangle', midi(note), time, time + length + 0.2, this.gain(0.35, env));
    const wobble = this.gain(7, osc.detune);
    this.tonegen('sine', 5.6, time + 0.12, time + length + 0.2, wobble);
    const breath = this.gain(0.1, env);
    this.noiseThrough('bandpass', midi(note) * 1.5, midi(note) * 1.5, 3, time, length, breath);
  }

  sub(note, time, { level = 0.18, length = 0.8, attack = 0.012 }) {
    const env = this.held(time, level, attack, length * 0.7, length * 0.3);
    this.send(env, {});
    this.tonegen('sine', midi(note), time, time + length + 0.05, env);
    this.tonegen('triangle', midi(note) * 2, time, time + length + 0.05, this.gain(0.16, env)); // so small speakers can play it too
  }

  pluckBass(note, time, { level = 0.2, length = 0.3 }) {
    const env = this.shape(time, level, 0.006, length);
    this.send(env, {});
    const round = this.filter('lowpass', 900, 2, env);
    round.frequency.setValueAtTime(900, time);
    round.frequency.exponentialRampToValueAtTime(180, time + length);
    this.tonegen('sawtooth', midi(note), time, time + length + 0.05, round);
    this.tonegen('sine', midi(note), time, time + length + 0.05, env);
  }

  growl(note, time, { level = 0.12, length = 0.4, tone = 400 }) {
    const env = this.held(time, level, 0.012, length * 0.8, length * 0.2 + 0.03);
    this.send(env, { to: this.duck });
    const dark = this.filter('lowpass', tone, 1.5, env);
    dark.frequency.setValueAtTime(tone, time);
    dark.frequency.linearRampToValueAtTime(tone * 0.6, time + length);
    [-13, 13].forEach((d) => this.tonegen('sawtooth', midi(note), time, time + length + 0.08, dark, d));
    this.tonegen('sine', midi(note), time, time + length + 0.08, env);
  }

  // ---- Drums ----

  noiseThrough(type, from, to, q, time, length, out) {
    const filter = this.filter(type, from, q, out);
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + length);
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.connect(filter);
    source.start(time, Math.random());
    source.stop(time + length + 0.05);
  }

  hiss(time, { level, length, type, from, to, space = 0, attack = 0.004, pan = 0, out = this.fx, q = 1 }) {
    const env = this.shape(time, level, attack, length);
    this.send(env, { to: out, space, pan });
    this.noiseThrough(type, from, to, q, time, attack + length, env);
  }

  thump(time, level, to = this.fx) {
    this.note(48, time, { level, length: 0.27, type: 'sine', to }).frequency.exponentialRampToValueAtTime(40, time + 0.13);
  }

  kick(time, level, length) {
    const osc = this.note(52, time, { level, length, type: 'sine', to: this.music, attack: 0.003 });
    osc.frequency.setValueAtTime(170, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.07);
  }

  tom(time, level) {
    const osc = this.note(45, time, { level, length: 0.7, type: 'sine', to: this.music, space: 0.7 });
    osc.frequency.setValueAtTime(120, time);
    osc.frequency.exponentialRampToValueAtTime(62, time + 0.2);
  }

  snare(time, level) {
    this.hiss(time, { level, length: 0.15, type: 'bandpass', from: 2600, to: 1700, q: 0.7, space: 0.12, out: this.music });
    this.note(55, time, { level: level * 0.8, length: 0.09, to: this.music }).frequency.exponentialRampToValueAtTime(140, time + 0.08);
  }

  brush(time, level) { this.hiss(time, { level, length: 0.2, type: 'bandpass', from: 1900, to: 1200, q: 0.8, attack: 0.012, space: 0.2, out: this.music }); }
  hat(time, level, length) { this.hiss(time, { level, length, type: 'highpass', from: 7800, to: 9000, out: this.music }); }
  shake(time, level) { this.hiss(time, { level, length: 0.05, type: 'highpass', from: 5200, to: 7000, attack: 0.022, pan: 0.25, out: this.music }); }
  clap(time, level) {
    [0, 0.011, 0.024].forEach((late, i) => this.hiss(time + late, { level: level * (i === 2 ? 1 : 0.6), length: i === 2 ? 0.16 : 0.012, type: 'bandpass', from: 1500, to: 1200, q: 1.1, space: 0.16, out: this.music }));
  }

  dip(time, amount, length) {
    this.duck.gain.setValueAtTime(1 - amount, time);
    this.duck.gain.linearRampToValueAtTime(1, time + length);
  }

  // ---- Playing ----

  playStep(time) {
    const s = this.step % 16;
    if (s === 0 && this.coming) {
      this.tuneTo(this.coming);
      this.coming = null;
    }
    const { song } = this;
    const bar = Math.floor(this.step / 16);
    const late = s % 2 ? (song.swing || 0) * this.sixteenth() : 0;
    this.chord = song.chords[Math.floor(bar / (song.hold || 1)) % song.chords.length];
    if (s % 4 === 0) this.beats.push(time);
    song.play(this, { time: time + late, s, bar, chord: this.chord, level: this.level, beat: this.sixteenth() * 4 });
    this.step++;
  }

  // under = 0 to 1, muffles everything while you're falling. above = over the clouds
  update(playing, player, under, above) {
    if (!this.ready()) return;
    const { ctx, song } = this;
    const now = ctx.currentTime;
    const { speed, grounded, drift, flow, energy, arc, airTime } = player;
    const rush = player.rush();
    this.level = energy * 4.1 + flow * 0.3 + rush * 0.8;
    const fast = clamp((speed - 20) / 75, 0, 1);
    const flying = !grounded && arc && arc.big && airTime > 0.2;
    const set = (param, value, time = 0.1) => param.setTargetAtTime(value, now, time);
    set(this.wind.level.gain, playing ? 0.012 + fast * fast * 0.15 + (grounded ? 0 : 0.045) + (flying ? 0.05 : 0) : 0);
    set(this.wind.filter.frequency, 260 + fast * 800 + rush * 500);
    set(this.scrape.level.gain, playing && grounded ? 0.006 + fast * 0.014 + drift * 0.06 : 0);
    set(this.scrape.filter.frequency, 1900 + drift * 2600);
    set(this.air.level.gain, song.air.level * (above ? 0.35 : 1), 1);
    set(this.air.filter.frequency, song.air.frequency, 1);
    set(this.padLevel.gain, 0.05 * (song.pad || 0), 0.6);
    set(this.padFilter.frequency, (song.padTone || 400) + energy * 900 + flow * 120 + (grounded ? 0 : 250), 0.4);
    set(this.tone.frequency, lerp(above ? song.toneAbove || 18000 : song.tone, 260, under), under > 0 ? 0.06 : 0.35);
    set(this.cut.frequency, flying ? 380 : 10, flying ? 0.35 : 0.03);
    set(this.shine.gain, rush * 4.5, 0.15);

    if (this.nextTime < now - 0.3) this.nextTime = now + 0.05; // after a pause
    while (this.nextTime < now + 0.13) {
      this.playStep(this.nextTime);
      this.nextTime += this.sixteenth();
    }
  }

  // 1 right on the beat, fading to 0. The lights pulse with this.
  beat(clock) {
    if (!this.ready()) return Math.exp(-(clock % (60 / this.song.bpm)) * 5) * 0.7;
    const now = this.ctx.currentTime;
    while (this.beats.length > 1 && this.beats[1] <= now) this.beats.shift();
    return this.beats.length && this.beats[0] <= now ? Math.exp(-(now - this.beats[0]) * 5) : 0;
  }

  // ---- What you do ----

  touch(note, time, level, pan = 0) { this.song.touch(this, note, time, level, pan); }

  // A turn up a wall. Higher up the wall means a higher note.
  carve(height, side) {
    if (!this.ready()) return;
    this.touch(this.chord.notes[clamp(Math.round(height * 4.4), 0, 4)] + 12, this.nextTime, 0.09, side * 0.5);
  }

  land({ quality, type, air }) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    const heavy = clamp(air / 2.5, 0, 1);
    this.thump(now, 0.3 + heavy * 0.35);
    this.hiss(now, { level: 0.07 + heavy * 0.06, length: 0.3 + heavy * 0.4, type: 'lowpass', from: 1800 + heavy * 1500, to: 200, space: heavy * 0.5 });
    if (type === 'step') this.touch(this.chord.notes[this.hop++ % 5] + 12, now, 0.12); // stepping stones play a tune
    else if (quality !== 'ok' || heavy > 0.8) {
      this.chord.notes.slice(quality === 'perfect' || heavy > 0.8 ? 1 : 3).forEach((n, i) => this.touch(n + 12, now + i * 0.045, 0.05, (i - 1.5) * 0.3));
    }
  }

  trick(turns) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4 + Math.min(turns, 4); i++) {
      this.note(this.chord.notes[i % 5] + 24 + Math.floor(i / 5) * 12, now + i * 0.055, { level: 0.04, length: 0.7, type: 'sine', echo: 0.4, space: 0.7, pan: Math.sin(i * 2) * 0.6 });
    }
  }

  whoosh(power) {
    if (!this.ready()) return;
    this.hiss(this.ctx.currentTime, { level: 0.05 + power * 0.09, length: 0.6, type: 'bandpass', from: 400, to: 2600, space: 0.4, attack: 0.05 });
  }

  // A >>> strip: a shove, a rush of air, and notes racing upward
  booster() {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.thump(now, 0.42);
    this.hiss(now, { level: 0.13, length: 1.1, type: 'bandpass', from: 500, to: 5200, space: 0.3, attack: 0.04 });
    for (let i = 0; i < 6; i++) this.touch(this.chord.notes[i % 5] + 12 + Math.floor(i / 5) * 12, now + i * 0.045, 0.035 + i * 0.006, i * 0.12 - 0.3);
  }

  launch() {
    if (!this.ready()) return;
    this.hiss(this.ctx.currentTime, { level: 0.12, length: 1.8, type: 'bandpass', from: 350, to: 2400, space: 0.7, attack: 0.12 });
  }

  // Through a layer of clouds, or the surface of the sea
  burst(water) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    if (water) {
      this.hiss(now, { level: 0.24, length: 1.1, type: 'lowpass', from: 5200, to: 380, space: 0.5, attack: 0.01 });
      for (let i = 0; i < 7; i++) this.note(70 + Math.random() * 20, now + 0.12 + i * 0.07, { level: 0.022, length: 0.09, type: 'sine', space: 0.6, pan: Math.random() * 2 - 1 });
    } else this.hiss(now, { level: 0.09, length: 1.4, type: 'bandpass', from: 900, to: 500, space: 0.8, attack: 0.25, q: 0.5 });
  }

  // Flying through the gate into a new world
  gate(count) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.hiss(now, { level: 0.16, length: 2.4, type: 'bandpass', from: 300, to: 3200, space: 0.8, attack: 0.25 });
    this.thump(now, 0.6);
    SONGS[worldAt(count).song].chords[0].notes.forEach((n, i) => {
      this.note(n + 12, now + i * 0.09, { level: 0.07, length: 3.4, type: 'sine', attack: 0.12, echo: 0.3, space: 1, pan: (i - 2) * 0.35 });
    });
  }

  fall() {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.note(this.chord.notes[2], now, { level: 0.13, length: 1.1, space: 0.8, type: 'sine' }).frequency.exponentialRampToValueAtTime(midi(33), now + 1);
  }

  back() {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    [0, 2, 4].forEach((k, i) => this.touch(this.chord.notes[k] + 12, now + i * 0.08, 0.07));
  }

  thunder() {
    if (!this.ready()) return;
    this.hiss(this.ctx.currentTime + 0.35, { level: 0.3, length: 3.2, type: 'lowpass', from: 240, to: 50, space: 0.7, attack: 0.12 });
  }
}
