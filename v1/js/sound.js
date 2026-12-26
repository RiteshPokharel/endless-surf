// All the sound is made live in the browser, there are no audio files.
// The music gains a layer for each level of flow, and the lights you collect
// play notes from the same scale, so they always fit.

const midi = (note) => 440 * 2 ** ((note - 69) / 12);
const CHORDS = [
  { bass: 38, notes: [50, 57, 61, 64, 66] },
  { bass: 45, notes: [49, 57, 61, 64, 69] },
  { bass: 42, notes: [54, 57, 61, 64, 69] },
  { bass: 40, notes: [52, 56, 59, 64, 66] },
];
const SCALE = [69, 71, 73, 76, 78, 81, 83, 85, 88, 90, 93];
const ARP = [0, 2, 4, 3, 1, 3, 4, 2, 0, 3, 4, 2, 1, 4, 3, 2];
const BEAT = 60 / 112 / 4; // one 16th note

class Sound {
  constructor() {
    this.ctx = null;
    this.on = store.get('sound', 'on') === 'on';
    this.flow = 0;
  }

  // Browsers only allow sound after a key press, so this runs on the first one
  start() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
  }

  pause() { if (this.ctx) this.ctx.suspend(); }

  toggle() {
    this.on = !this.on;
    store.set('sound', this.on ? 'on' : 'off');
    if (this.ctx) this.master.gain.setTargetAtTime(this.on ? 0.7 : 0, this.ctx.currentTime, 0.03);
    return this.on;
  }

  build() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = (this.ctx = new Context());
    const gain = (value, to) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.connect(ctx.destination);
    this.master = gain(this.on ? 0.7 : 0, limiter);
    this.fx = gain(1, this.master);
    this.music = gain(0, this.master);

    // Echo, for a sense of space
    const delay = ctx.createDelay(1);
    delay.delayTime.value = BEAT * 3;
    delay.connect(gain(0.38, delay));
    delay.connect(gain(0.5, this.master));
    this.echo = delay;

    // Wind and sliding are both filtered noise
    const length = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (type, frequency, q) => {
      const source = ctx.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const level = gain(0, this.fx);
      source.connect(filter).connect(level);
      source.start();
      return { filter, level };
    };
    this.wind = loop('bandpass', 400, 0.6);
    this.scrape = loop('bandpass', 2600, 1.2);

    // A soft held chord underneath
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 500;
    this.padFilter.connect(gain(0.05, this.music));
    this.pad = CHORDS[0].notes.map((note, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = midi(note);
      osc.detune.value = (i - 2) * 5;
      osc.connect(this.padFilter);
      osc.start();
      return osc;
    });

    this.step = 0;
    this.nextTime = ctx.currentTime + 0.1;
  }

  note(frequency, time, level, length, type, to, echo = 0) {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(level, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(env).connect(to);
    if (echo) {
      const send = ctx.createGain();
      send.gain.value = echo;
      env.connect(send).connect(this.echo);
    }
    osc.start(time);
    osc.stop(time + length + 0.05);
    return osc;
  }

  hiss(time, level, length, type, from, to2) {
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to2, time + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(level, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + length);
    source.connect(filter).connect(env).connect(this.fx);
    source.start(time, Math.random());
    source.stop(time + length + 0.05);
  }

  thump(time, level, from, to) {
    const osc = this.note(from, time, level, 0.28, 'sine', to);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.13);
  }

  playStep(step, time) {
    const { flow } = this;
    const chord = CHORDS[Math.floor(step / 16) % CHORDS.length];
    const s = step % 16;
    if (s === 0) this.pad.forEach((osc, i) => osc.frequency.setTargetAtTime(midi(chord.notes[i]), time, 0.05));
    const accent = s % 4 === 0 ? 1.3 : 0.8;
    this.note(midi(chord.notes[ARP[s]] + 12), time, 0.035 * accent, 0.22, 'triangle', this.music, 0.25);
    if (flow > 0.6 && s % 2 === 0) this.note(midi(chord.bass), time, 0.16, 0.2, 'triangle', this.music);
    if (flow > 1.5 && s % 4 === 0) this.thump(time, 0.4, 130, this.music);
    if (flow > 2.5 && s % 4 === 2) this.hiss(time, 0.05, 0.05, 'highpass', 8000, 9000);
    if (flow > 3.5) this.note(midi(chord.notes[ARP[(s + 5) % 16]] + 24), time, 0.022, 0.16, 'square', this.music, 0.3);
  }

  update(playing, speed, grounded, drift, flow) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.flow = flow;
    const fast = clamp((speed - 20) / 80, 0, 1);
    const set = (param, value) => param.setTargetAtTime(value, now, 0.08);
    set(this.wind.level.gain, playing ? 0.02 + fast * fast * 0.3 + (grounded ? 0 : 0.05) : 0);
    set(this.wind.filter.frequency, 280 + fast * 1100);
    set(this.scrape.level.gain, playing && grounded ? 0.012 + fast * 0.03 + drift * 0.09 : 0);
    set(this.scrape.filter.frequency, 1900 + drift * 2600);
    set(this.padFilter.frequency, 380 + fast * 900 + flow * 260);
    set(this.music.gain, playing ? 1 : 0.4);

    if (this.nextTime < now - 0.3) this.nextTime = now + 0.05; // after a pause
    while (this.nextTime < now + 0.13) {
      this.playStep(this.step++, this.nextTime);
      this.nextTime += BEAT;
    }
  }

  ready() { return this.ctx && this.ctx.state === 'running'; }

  orb(chain) {
    if (!this.ready()) return;
    const note = SCALE[Math.min(chain - 1, SCALE.length - 1)];
    const now = this.ctx.currentTime;
    this.note(midi(note), now, 0.15, 0.32, 'triangle', this.fx, 0.4);
    this.note(midi(note + 12), now, 0.05, 0.2, 'sine', this.fx, 0.3);
  }

  land(quality) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.thump(now, quality === 'hard' ? 0.8 : 0.5, 150, this.fx);
    this.hiss(now, quality === 'hard' ? 0.35 : 0.14, 0.25, 'lowpass', 2400, 200);
    if (quality === 'smooth' || quality === 'perfect') {
      const notes = quality === 'perfect' ? [69, 73, 76, 81] : [69, 76];
      notes.forEach((n, i) => this.note(midi(n), now + i * 0.05, 0.12, 0.6, 'triangle', this.fx, 0.5));
    }
  }

  whoosh(power) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.hiss(now, 0.16 + power * 0.16, 0.5, 'bandpass', 500, 3800);
    this.note(midi(57), now, 0.12, 0.45, 'sawtooth', this.fx, 0.3).frequency.exponentialRampToValueAtTime(midi(69), now + 0.25);
  }

  fall() {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    this.note(midi(64), now, 0.2, 1.1, 'triangle', this.fx, 0.5).frequency.exponentialRampToValueAtTime(midi(33), now + 1);
  }
}
