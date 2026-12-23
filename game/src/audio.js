// Synthesised sound: engine hum, pickups, boosts, hits and fanfares, all
// from WebAudio oscillators and noise. No audio files, no network.

export class KartAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engineOscillator = null;
    this.engineGain = null;
  }

  /** Create the context on a user gesture, as browsers require. */
  unlock() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.context = new AudioCtor();
    this.master = this.context.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.context.destination);
    this.startEngine();
  }

  startEngine() {
    const ctx = this.context;
    this.engineOscillator = ctx.createOscillator();
    this.engineOscillator.type = 'sawtooth';
    this.engineOscillator.frequency.value = 62;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOscillator.connect(filter).connect(this.engineGain).connect(this.master);
    this.engineOscillator.start();
  }

  /** Engine pitch and volume follow the player's speed and boost. */
  updateEngine(speedRatio, boosting, racing) {
    if (!this.context || !this.engineOscillator) return;
    const now = this.context.currentTime;
    const pitch = 58 + speedRatio * 165 + (boosting ? 42 : 0);
    this.engineOscillator.frequency.setTargetAtTime(pitch, now, 0.06);
    const volume = this.muted || !racing ? 0 : 0.028 + speedRatio * 0.035;
    this.engineGain.gain.setTargetAtTime(volume, now, 0.09);
  }

  tone(frequency, seconds, type = 'sine', volume = 0.16, slideTo = null, delay = 0) {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  noise(seconds, volume = 0.14, filterFrequency = 900, delay = 0) {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    const start = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFrequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(start);
  }

  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.42 : 0.16, 'square', 0.12);
  }

  coin() {
    this.tone(1180, 0.09, 'sine', 0.11);
    this.tone(1760, 0.14, 'sine', 0.1, null, 0.055);
  }

  itemPickup() {
    [660, 880, 1100].forEach((note, i) => this.tone(note, 0.11, 'triangle', 0.13, null, i * 0.06));
  }

  boost(strong = false) {
    this.noise(strong ? 0.65 : 0.4, 0.16, 1400);
    this.tone(strong ? 320 : 260, strong ? 0.55 : 0.35, 'sawtooth', 0.07, strong ? 980 : 720);
  }

  hit() {
    this.noise(0.28, 0.2, 420);
    this.tone(160, 0.3, 'square', 0.12, 62);
  }

  shieldPop() {
    this.tone(920, 0.22, 'sine', 0.14, 340);
    this.noise(0.18, 0.08, 2400);
  }

  bump() {
    this.noise(0.12, 0.1, 300);
  }

  scrape() {
    this.noise(0.16, 0.07, 2600);
  }

  firefly() {
    this.tone(1320, 0.3, 'sine', 0.08, 1980);
  }

  lap(finalLap) {
    const notes = finalLap ? [784, 988, 1175, 1568] : [784, 988, 1175];
    notes.forEach((note, i) => this.tone(note, 0.16, 'triangle', 0.13, null, i * 0.09));
  }

  fanfare(won) {
    const notes = won ? [523, 659, 784, 1047, 784, 1047] : [392, 494, 587, 784];
    notes.forEach((note, i) => this.tone(note, 0.34, 'triangle', 0.15, null, i * 0.16));
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
