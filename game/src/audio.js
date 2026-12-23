// All sound is synthesised with WebAudio: a puttering kart engine whose
// pitch follows the player's speed, countdown beeps, pickup chimes, boost
// whooshes and a finish fanfare. No audio files, nothing from the network.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
  }

  // Browsers only allow audio after a gesture; call this from any input.
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, dur, { type = 'sine', gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, { gain = 0.2, from = 400, to = 2400, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  click() { this.tone(660, 0.07, { type: 'triangle', gain: 0.12 }); }
  countBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.42 : 0.16, { type: 'square', gain: 0.1 });
  }
  pickup() {
    this.tone(784, 0.1, { type: 'triangle', gain: 0.16 });
    this.tone(1175, 0.14, { type: 'triangle', gain: 0.16, delay: 0.07 });
  }
  itemRoll() { this.tone(520, 0.2, { type: 'sine', gain: 0.1, slide: 420 }); }
  boost() {
    this.noise(0.55, { gain: 0.22, from: 500, to: 3200 });
    this.tone(220, 0.5, { type: 'sawtooth', gain: 0.05, slide: 520 });
  }
  shieldUp() { this.tone(392, 0.35, { type: 'sine', gain: 0.14, slide: 392 }); }
  drop() { this.tone(300, 0.22, { type: 'sine', gain: 0.14, slide: -190 }); }
  gust() { this.noise(0.7, { gain: 0.2, from: 1800, to: 300 }); }
  spin() { this.tone(700, 0.55, { type: 'triangle', gain: 0.16, slide: -520 }); }
  bump() { this.noise(0.12, { gain: 0.16, from: 220, to: 90 }); }
  splash() { this.noise(0.25, { gain: 0.07, from: 900, to: 2400 }); }
  lap(final) {
    const notes = final ? [659, 784, 988] : [587, 880];
    notes.forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', gain: 0.15, delay: i * 0.11 }));
  }
  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      this.tone(f, i === 5 ? 0.6 : 0.18, { type: 'triangle', gain: 0.17, delay: i * 0.15 }));
  }

  // A little two-stroke engine: sawtooth through a lowpass, pitch and
  // loudness tracking speed, with a putter from an LFO on the gain.
  startEngine() {
    if (!this.ctx || this.engine) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 13;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain).connect(this.master);
    osc.start();
    sub.start();
    lfo.start();
    this.engine = { osc, sub, filter, gain, lfo };
  }

  updateEngine(speedRatio, boosting, running) {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 52 + speedRatio * 150 + (boosting ? 34 : 0);
    this.engine.osc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engine.sub.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.engine.filter.frequency.setTargetAtTime(420 + speedRatio * 900, t, 0.08);
    this.engine.lfo.frequency.setTargetAtTime(11 + speedRatio * 22, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(running ? 0.035 + speedRatio * 0.03 : 0, t, 0.12);
  }

  stopEngine() {
    if (!this.engine) return;
    const e = this.engine;
    this.engine = null;
    e.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => { try { e.osc.stop(); e.sub.stop(); e.lfo.stop(); } catch { /* already stopped */ } }, 300);
  }
}
