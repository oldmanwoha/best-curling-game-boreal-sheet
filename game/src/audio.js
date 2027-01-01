// Pure Web Audio API procedural sound synthesizer for Boreal Sheet:
// granite-on-pebble ice rumble, rhythmic broom sweep, crisp stone clacks, and scoring chimes.

/** Local persistence key for the mute preference (zero external files). */
export const MUTE_STORAGE_KEY = 'boreal-sheet-muted';

/** Load the muted preference from localStorage (safe in Node / private mode). */
export function loadMutedPreference() {
  try {
    const store = globalThis.localStorage;
    if (!store) return false;
    const v = store.getItem(MUTE_STORAGE_KEY);
    return v === '1' || v === 'true';
  } catch {
    return false;
  }
}

/** Persist the muted preference locally; silently no-ops when storage is unavailable. */
export function saveMutedPreference(muted) {
  try {
    const store = globalThis.localStorage;
    if (!store) return;
    store.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* storage unavailable — preference simply won't persist */
  }
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
    this.slideNode = null;
    this.slideFilter = null;
    this.slideGain = null;
    this.sweepFilter = null;
    this.sweepGain = null;
    this.sandFilter = null;
    this.sandGain = null;
    this.noiseBuffer = null;
    this._sweepDuckUntil = 0;
    this._prevSweepActive = false;
  }

  /** Lazily initialize AudioContext on first user gesture (browser autoplay safe). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2 seconds of smooth pink-tinted noise for ice & broom layers
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.4));
    }

    this._initContinuousLoops();
  }

  _initContinuousLoops() {
    // Low granite-on-pebbled-ice rumble
    const slideSrc = this.ctx.createBufferSource();
    slideSrc.buffer = this.noiseBuffer;
    slideSrc.loop = true;

    this.slideFilter = this.ctx.createBiquadFilter();
    this.slideFilter.type = 'bandpass';
    this.slideFilter.frequency.value = 175;
    this.slideFilter.Q.value = 1.4;

    this.slideGain = this.ctx.createGain();
    this.slideGain.gain.value = 0;

    slideSrc.connect(this.slideFilter);
    this.slideFilter.connect(this.slideGain);
    this.slideGain.connect(this.masterGain);
    slideSrc.start();
    this.slideNode = slideSrc;

    // Crisp high-frequency broom-on-ice brushing swish
    const sweepSrc = this.ctx.createBufferSource();
    sweepSrc.buffer = this.noiseBuffer;
    sweepSrc.loop = true;

    this.sweepFilter = this.ctx.createBiquadFilter();
    this.sweepFilter.type = 'bandpass';
    this.sweepFilter.frequency.value = 2400;
    this.sweepFilter.Q.value = 2.1;

    this.sweepGain = this.ctx.createGain();
    this.sweepGain.gain.value = 0;

    sweepSrc.connect(this.sweepFilter);
    this.sweepFilter.connect(this.sweepGain);
    this.sweepGain.connect(this.masterGain);
    sweepSrc.start();

    // Tail ice-sand hiss: airy bright layer that swells as the stone sheds speed
    const sandSrc = this.ctx.createBufferSource();
    sandSrc.buffer = this.noiseBuffer;
    sandSrc.loop = true;

    this.sandFilter = this.ctx.createBiquadFilter();
    this.sandFilter.type = 'highpass';
    this.sandFilter.frequency.value = 5200;

    this.sandGain = this.ctx.createGain();
    this.sandGain.gain.value = 0;

    sandSrc.connect(this.sandFilter);
    this.sandFilter.connect(this.sandGain);
    this.sandGain.connect(this.masterGain);
    sandSrc.start();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    saveMutedPreference(this.muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Modulate continuous ice glide, tail sand, and rhythmic broom sweep layers each frame. */
  updateMotion(maxStoneSpeed, sweepIntensity, oscPhase) {
    if (!this.ctx || !this.slideGain || !this.sweepGain) return;
    const now = this.ctx.currentTime;

    const speedNorm = Math.min(1, maxStoneSpeed / 560);
    const targetSlide = maxStoneSpeed > 8 ? 0.04 + speedNorm * 0.22 : 0;
    this.slideGain.gain.setTargetAtTime(targetSlide, now, 0.045);
    this.slideFilter.frequency.setTargetAtTime(110 + speedNorm * 240, now, 0.05);

    // Tail ice-sand feel: the slower the stone gets, the more pebble grit hisses
    if (this.sandGain) {
      const tail = maxStoneSpeed > 8 && maxStoneSpeed < 190 ? 1 - maxStoneSpeed / 190 : 0;
      this.sandGain.gain.setTargetAtTime(tail * 0.05, now, 0.09);
      this.sandFilter.frequency.setTargetAtTime(4600 + tail * 1800, now, 0.12);
    }

    // Short brush bristle contact tick on broom down / lift transitions
    const sweepingNow = sweepIntensity > 0.06;
    if (sweepingNow !== this._prevSweepActive) {
      this._playBristleTick(sweepingNow ? 1 : 0.55);
      this._prevSweepActive = sweepingNow;
    }

    const rhythm = 0.45 + 0.55 * Math.abs(Math.sin(oscPhase));
    // Duck the sweep bed momentarily under granite clacks so the hit reads clearly
    const duck = now < this._sweepDuckUntil ? 0.22 : 1;
    const targetSweep = sweepIntensity > 0.06 ? sweepIntensity * rhythm * 0.24 * duck : 0;
    this.sweepGain.gain.setTargetAtTime(targetSweep, now, 0.025);
    this.sweepFilter.frequency.setTargetAtTime(1950 + rhythm * 1250, now, 0.03);
  }

  /** Short brush-bristle contact tick (broom-down louder than lift-off). */
  _playBristleTick(amp) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 3300;
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13 * amp, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.8, 0.09);
  }

  /**
   * Play crisp multi-harmonic granite-on-granite impact clack.
   * Heavy hits (>= 140 px/s impact) layer a low granite thump + body noise and
   * duck the continuous sweep bed briefly so the collision stays identifiable.
   * Light grazes keep the original soft tier (strength-scaled, quiet).
   */
  playGraniteClack(impactSpeed) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const strength = Math.max(0.18, Math.min(1, impactSpeed / 360));
    const heavy = impactSpeed >= 140;

    // Momentary sweep duck at the collision instant (presentation-layer only)
    this._sweepDuckUntil = now + (heavy ? 0.18 : 0.1);

    // Sharp resonant stone knock (two inharmonic partials give authentic granite timber)
    const freqs = [960 + Math.random() * 70, 1740 + Math.random() * 120, 2980];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.065);

      const amp = strength * (idx === 0 ? 0.42 : idx === 1 ? 0.25 : 0.12);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075 - idx * 0.015);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
    });

    // Heavy hits add a low granite thump + broadband body under the crack
    if (heavy) {
      const thump = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(84, now);
      thump.frequency.exponentialRampToValueAtTime(46, now + 0.2);
      thumpGain.gain.setValueAtTime(0.001, now);
      thumpGain.gain.linearRampToValueAtTime(strength * 0.5, now + 0.006);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      thump.connect(thumpGain);
      thumpGain.connect(this.masterGain);
      thump.start(now);
      thump.stop(now + 0.26);

      if (this.noiseBuffer) {
        const body = this.ctx.createBufferSource();
        body.buffer = this.noiseBuffer;
        const bodyFilter = this.ctx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.value = 900;
        const bodyGain = this.ctx.createGain();
        bodyGain.gain.setValueAtTime(strength * 0.3, now);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        body.connect(bodyFilter);
        bodyFilter.connect(bodyGain);
        bodyGain.connect(this.masterGain);
        body.start(now, Math.random() * 0.8, 0.12);
      }
    }

    // Short percussive click transient
    if (this.noiseBuffer) {
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1800;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(strength * 0.34, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

      click.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      click.start(now, Math.random() * 0.8, 0.04);
    }
  }

  /** Subtle stone release push sound from the hack. */
  playRelease() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Warm alpine chime chord for end scoring or match victory. */
  playScoreChime(points = 1) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = points === 0 ? [330, 392] : points === 1 ? [392, 493.88, 587.33] : [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      const start = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  }
}
