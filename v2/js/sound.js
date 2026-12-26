// All the sound is made live in the browser, there are no audio files.
//
// Every world has its own song (see worlds.js), built from the same few parts:
// a soft held chord, a pattern of plucked notes, bass, and light drums. The
// calm parts only have the first two, and more joins in as things build up.
// What you do plays along, in key and in time.

const midi = (note) => 440 * 2 ** ((note - 69) / 12);

class Sound {
  constructor() {
    this.ctx = null;
    this.on = store.get('sound', 'on') === 'on';
    this.song = WORLDS[0].music;
    this.coming = null; // the next world's song, starts on the next bar
    this.level = 0;
    this.step = 0;
    this.beats = [];
    this.hop = 0;
  }

  // Browsers only allow sound after a key press, so this runs on the first one
  start() {
    if (!this.ctx) this.build();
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

  build() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = (this.ctx = new Context());

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.connect(ctx.destination);
    this.master = this.gain(this.on ? 0.75 : 0, limiter);
    this.tone = this.filter('lowpass', this.song.tone, 0.3, this.master); // closes underwater and when you fall
    this.music = this.gain(1, this.tone);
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

    // The held chord
    this.padLevel = this.gain(0, this.music);
    this.padLevel.connect(this.gain(0.6, this.space));
    this.padFilter = this.filter('lowpass', 400, 0.7, this.padLevel);
    this.pad = this.song.chords[0].notes.map((note, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = midi(note);
      osc.detune.value = (i - 2) * 5;
      osc.connect(this.padFilter);
      osc.start();
      return osc;
    });
    this.chord = this.song.chords[0];
    this.nextTime = ctx.currentTime + 0.1;
    this.tuneTo(this.song);
  }

  sixteenth() { return 60 / this.song.bpm / 4; }

  tuneTo(song) {
    this.song = song;
    this.step = 0;
    this.echo.delayTime.setTargetAtTime(this.sixteenth() * 3, this.ctx.currentTime, 0.1);
  }

  // A new world: let its song in on the next bar, or right away
  enter(count, now) {
    const { music } = worldAt(count);
    if (now || !this.ctx) {
      this.coming = null;
      if (this.ctx) this.tuneTo(music);
      else this.song = music;
    } else if (music !== this.song) this.coming = music;
  }

  note(note, time, { level = 0.1, length = 0.3, type = 'triangle', to = this.fx, attack = 0.006, echo = 0, space = 0, pan = 0 }) {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = midi(note);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(level, time + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + attack + length);
    osc.connect(env);
    let out = env;
    if (pan && ctx.createStereoPanner) {
      out = ctx.createStereoPanner();
      out.pan.value = pan;
      env.connect(out);
    }
    out.connect(to);
    if (echo) out.connect(this.gain(echo, this.echo));
    if (space) out.connect(this.gain(space, this.space));
    osc.start(time);
    osc.stop(time + attack + length + 0.05);
    return osc;
  }

  hiss(time, { level, length, type, from, to, space = 0, attack = 0.004 }) {
    const { ctx } = this;
    const env = this.gain(0, this.fx);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(level, time + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + attack + length);
    if (space) env.connect(this.gain(space, this.space));
    const filter = this.filter(type, from, 1, env);
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + attack + length);
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.connect(filter);
    source.start(time, Math.random());
    source.stop(time + attack + length + 0.05);
  }

  thump(time, level, to = this.fx) {
    this.note(48, time, { level, length: 0.27, type: 'sine', to }).frequency.exponentialRampToValueAtTime(40, time + 0.13);
  }

  playStep(time) {
    if (this.step % 16 === 0 && this.coming) {
      this.tuneTo(this.coming);
      this.coming = null;
    }
    const { song, level, step } = this;
    const { voice } = song;
    const s = step % 16;
    const chord = (this.chord = song.chords[Math.floor(step / 16) % song.chords.length]);
    if (s === 0) this.pad.forEach((osc, i) => osc.frequency.setTargetAtTime(midi(chord.notes[i]), time, 0.09));
    if (s % 4 === 0) this.beats.push(time);

    const pluck = song.arp[s];
    if (pluck !== null) {
      this.note(chord.notes[pluck] + voice.up, time, {
        level: voice.level * (s % 4 === 0 ? 1.3 : 0.85), length: voice.length, type: voice.type,
        to: this.music, echo: voice.echo, space: voice.space, pan: Math.sin(step * 0.7) * 0.4,
      });
    }
    if (level > 0.6 && song.bass.includes(s)) this.note(chord.bass, time, { level: 0.17, length: 0.24, to: this.music });
    if (level > 1.6 && song.kick.includes(s)) this.thump(time, 0.36, this.music);
    if (level > 2.5 && song.hat.includes(s)) this.hiss(time, { level: 0.035, length: 0.05, type: 'highpass', from: 8000, to: 9000 });
    if (level > 3.4 && s % 2 === 0) {
      this.note(chord.notes[(s / 2 + Math.floor(step / 16)) % 5] + 24, time, {
        level: 0.02, length: 0.2, type: song.sparkle, to: this.music, echo: 0.3, space: 0.4, pan: Math.cos(step) * 0.5,
      });
    }
    this.step++;
  }

  // under = 0 to 1, muffles everything while you're falling
  update(playing, player, under) {
    if (!this.ready()) return;
    const { ctx, song } = this;
    const now = ctx.currentTime;
    const { speed, grounded, drift, flow, energy } = player;
    this.level = energy * 4.1 + flow * 0.3;
    const fast = clamp((speed - 20) / 70, 0, 1);
    const set = (param, value, time = 0.1) => param.setTargetAtTime(value, now, time);
    set(this.wind.level.gain, playing ? 0.012 + fast * fast * 0.15 + (grounded ? 0 : 0.045) : 0);
    set(this.wind.filter.frequency, 260 + fast * 800);
    set(this.scrape.level.gain, playing && grounded ? 0.006 + fast * 0.014 + drift * 0.06 : 0);
    set(this.scrape.filter.frequency, 1900 + drift * 2600);
    set(this.air.level.gain, song.air.level, 1);
    set(this.air.filter.frequency, song.air.frequency, 1);
    set(this.padLevel.gain, 0.05 * song.pad, 0.6);
    set(this.padFilter.frequency, song.padTone + energy * 900 + flow * 120 + (grounded ? 0 : 250), 0.4);
    set(this.tone.frequency, lerp(song.tone, 260, under), under > 0 ? 0.06 : 0.5);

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

  // A turn up a wall. Higher up the wall means a higher note.
  carve(height, side) {
    if (!this.ready()) return;
    const note = this.chord.notes[clamp(Math.round(height * 4.4), 0, 4)] + 12;
    this.note(note, this.nextTime, { level: 0.1, length: 1.3, type: 'sine', attack: 0.015, echo: 0.5, space: 0.7, pan: side * 0.5 });
    this.note(note + 12, this.nextTime, { level: 0.025, length: 0.7, type: 'sine', echo: 0.4, space: 0.6, pan: side * 0.5 });
  }

  land({ quality, type }) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.thump(now, 0.34);
    this.hiss(now, { level: 0.07, length: 0.3, type: 'lowpass', from: 1800, to: 200 });
    if (type === 'step') { // stepping stones play a tune
      this.note(this.chord.notes[this.hop++ % 5] + 12, now, { level: 0.13, length: 0.9, type: 'sine', echo: 0.5, space: 0.6 });
    } else if (quality !== 'ok') {
      this.chord.notes.slice(quality === 'perfect' ? 1 : 3).forEach((n, i) => {
        this.note(n + 12, now + i * 0.045, { level: 0.055, length: 1.1, type: 'sine', echo: 0.35, space: 0.7, pan: (i - 1.5) * 0.3 });
      });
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

  // Flying through the gate into a new world
  gate(count) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.hiss(now, { level: 0.16, length: 2.4, type: 'bandpass', from: 300, to: 3200, space: 0.8, attack: 0.25 });
    this.thump(now, 0.6);
    worldAt(count).music.chords[0].notes.forEach((n, i) => {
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
    [0, 2, 4].forEach((k, i) => this.note(this.chord.notes[k] + 12, now + i * 0.08, { level: 0.07, length: 1.2, type: 'sine', echo: 0.4, space: 0.8 }));
  }

  thunder() {
    if (!this.ready()) return;
    this.hiss(this.ctx.currentTime + 0.35, { level: 0.3, length: 3.2, type: 'lowpass', from: 240, to: 50, space: 0.7, attack: 0.12 });
  }
}
