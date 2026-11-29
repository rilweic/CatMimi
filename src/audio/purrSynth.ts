import meowSampleUrl from './tail_poke_yowl.mp3';

/**
 * Procedural Web Audio API cat purr synthesizer (inspired by KuroCat's cozy pet-and-purr UX),
 * paired with the real cat meow sample (`tail_poke_yowl.mp3`) for rapid multi-click pokes.
 */
export class PurrSynthesizer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private meowBuffer: AudioBuffer | null = null;
  private meowLoadPromise: Promise<AudioBuffer | null> | null = null;
  private activeMeowSource: AudioBufferSourceNode | null = null;
  private meowPlaying = false;
  private meowCooldownUntil = 0;
  private enabled = true;
  private volume = 0.78;
  private active = false;
  private initialized = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.setPurring(false);
      this.stopActiveMeow();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.active) {
      this.applyTargetGain(this.volume);
    }
  }

  /** Call inside a pointer/key user gesture to unlock AudioContext cleanly. */
  unlock(): void {
    if (!this.enabled) return;
    this.ensureGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    void this.preloadMeowBuffer();
  }

  setPurring(purring: boolean, intensity = 0.85): void {
    const shouldPlay = purring && this.enabled;
    if (shouldPlay === this.active && !shouldPlay) return;

    if (shouldPlay) {
      this.ensureGraph();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.active = true;
      const target =
        this.volume * (0.72 + Math.min(1, Math.max(0, intensity)) * 0.28);
      this.applyTargetGain(target, 0.14);
    } else {
      this.active = false;
      this.applyTargetGain(0, 0.26);
    }
  }

  /**
   * Plays the real cat meow audio sample (`tail_poke_yowl.mp3`) only if no meow
   * is currently playing and at least 1 second has elapsed since the last one ended.
   * Never queues or overlaps.
   */
  playMeow(nowMs = performance.now()): boolean {
    if (!this.enabled) return false;
    if (this.meowPlaying || nowMs < this.meowCooldownUntil) {
      return false;
    }

    this.ensureGraph();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.meowBuffer) {
      this.playDecodedMeow(this.meowBuffer, nowMs);
      return true;
    }

    // Reserve lock while decoding so rapid clicks don't stack multiple fetches
    this.meowPlaying = true;
    void this.preloadMeowBuffer().then((buf) => {
      if (buf && this.enabled) {
        this.playDecodedMeow(buf, performance.now());
      } else {
        this.meowPlaying = false;
      }
    });
    return true;
  }

  private playDecodedMeow(buffer: AudioBuffer, startedAtMs: number): void {
    if (!this.ctx) {
      this.meowPlaying = false;
      return;
    }

    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const dur = buffer.duration;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    // Keep natural pitch (tiny ±1.5% organic variance so it never sounds robotic)
    source.playbackRate.value = 0.985 + Math.random() * 0.03;

    // Gentle warmth filter to smooth 24kHz MP3 harshness + soft fade-in/out envelope
    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.frequency.value = 4800;
    warmthFilter.Q.value = 0.7;

    const env = ctx.createGain();
    const peak = Math.min(1, this.volume * 0.95);
    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.035);
    env.gain.setValueAtTime(peak, Math.max(t0 + 0.04, t0 + dur - 0.14));
    env.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    source.connect(warmthFilter);
    warmthFilter.connect(env);
    env.connect(ctx.destination);

    this.meowPlaying = true;
    this.activeMeowSource = source;
    // Enforce a full 1000ms silent gap AFTER playback finishes
    this.meowCooldownUntil = startedAtMs + dur * 1000 + 1000;
    source.onended = () => {
      if (this.activeMeowSource === source) {
        this.activeMeowSource = null;
      }
      this.meowPlaying = false;
      this.meowCooldownUntil = performance.now() + 1000;
    };

    source.start(t0);
  }

  private stopActiveMeow(): void {
    if (this.activeMeowSource) {
      try {
        this.activeMeowSource.stop();
      } catch {
        // Already stopped
      }
      this.activeMeowSource = null;
    }
    this.meowPlaying = false;
  }

  private preloadMeowBuffer(): Promise<AudioBuffer | null> {
    if (this.meowBuffer) return Promise.resolve(this.meowBuffer);
    if (this.meowLoadPromise) return this.meowLoadPromise;
    if (!this.ctx) return Promise.resolve(null);

    const ctx = this.ctx;
    this.meowLoadPromise = fetch(meowSampleUrl)
      .then((res) => res.arrayBuffer())
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        this.meowBuffer = decoded;
        return decoded;
      })
      .catch(() => null);

    return this.meowLoadPromise;
  }

  dispose(): void {
    this.active = false;
    this.stopActiveMeow();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.initialized = false;
    }
  }

  private applyTargetGain(target: number, timeConstant = 0.16): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, timeConstant);
  }

  private ensureGraph(): void {
    if (this.initialized) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    // Natural breathing swell (~0.55 Hz = ~1.8s inhale/exhale cycle)
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.72;
    breathGain.connect(masterGain);

    const breathLfo = ctx.createOscillator();
    breathLfo.type = 'sine';
    breathLfo.frequency.value = 0.55;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.30;
    breathLfo.connect(breathDepth);
    breathDepth.connect(breathGain.gain);
    breathLfo.start();

    // 25 Hz feline vocal-fold flutter oscillator
    const flutterLfo = ctx.createOscillator();
    flutterLfo.type = 'sine';
    flutterLfo.frequency.value = 25;
    flutterLfo.start();

    // Layer 1: Warm chest resonance (54 Hz + 108 Hz + 162 Hz so built-in laptop speakers reproduce it richly)
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 320;
    toneFilter.Q.value = 1.4;

    const toneModGain = ctx.createGain();
    toneModGain.gain.value = 0.24;
    const toneFlutterDepth = ctx.createGain();
    toneFlutterDepth.gain.value = 0.19;
    flutterLfo.connect(toneFlutterDepth);
    toneFlutterDepth.connect(toneModGain.gain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.value = 54;
    osc1.connect(toneFilter);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 108;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.55;
    osc2.connect(osc2Gain);
    osc2Gain.connect(toneFilter);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.value = 162;
    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.24;
    osc3.connect(osc3Gain);
    osc3Gain.connect(toneFilter);

    toneFilter.connect(toneModGain);
    toneModGain.connect(breathGain);
    osc1.start();
    osc2.start();
    osc3.start();

    // Layer 2: Velvety throaty breath flutter ("prrrrrr...") clearly audible at 25 Hz
    const noiseBuffer = createPinkNoiseBuffer(ctx, 2.0);
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const noiseBand = ctx.createBiquadFilter();
    noiseBand.type = 'bandpass';
    noiseBand.frequency.value = 390;
    noiseBand.Q.value = 1.1;

    const noiseLow = ctx.createBiquadFilter();
    noiseLow.type = 'lowpass';
    noiseLow.frequency.value = 820;

    const noiseModGain = ctx.createGain();
    noiseModGain.gain.value = 0.36;
    const noiseFlutterDepth = ctx.createGain();
    noiseFlutterDepth.gain.value = 0.32;
    flutterLfo.connect(noiseFlutterDepth);
    noiseFlutterDepth.connect(noiseModGain.gain);

    noiseSource.connect(noiseBand);
    noiseBand.connect(noiseLow);
    noiseLow.connect(noiseModGain);
    noiseModGain.connect(breathGain);
    noiseSource.start();

    this.initialized = true;
  }
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}
