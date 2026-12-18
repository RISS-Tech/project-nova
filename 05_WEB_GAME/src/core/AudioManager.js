/**
 * AudioManager.js
 * Procedural Web Audio API Sci-Fi Sound Engine for PROJECT NOVA.
 * Features:
 *  - Automatic Browser Autoplay Policy unlock on first user interaction
 *  - Click-free smooth GainNode fades on Mute/Unmute and scene transitions
 *  - Synthesized Sci-Fi SFX: UI Hover, UI Click, Hologram Open, Locked Beep,
 *    Start/Portal Warp Fly-Through, Hangar Reactor Ambience, Nano-Assembly Scan/Weld,
 *    Assembly Complete Chime, and Confirm & Launch Afterburner Ignition
 *  - Ready-to-use external BGM (.mp3 / .ogg) loader & crossfade player for future tracks
 */

export class AudioManager {
  constructor({ enabled = true } = {}) {
    this.enabled = Boolean(enabled);
    this.ctx = null;
    this.unlocked = false;

    // Master & Sub-Bus GainNodes
    this.masterGain = null;
    this.sfxGain = null;
    this.ambienceGain = null;
    this.bgmGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    // Continuous Loop States
    this.hangarAmbienceDesired = false;
    this.hangarNodes = null;

    this.assemblyActive = false;
    this.assemblyNodes = null;
    this._assemblySparkTimer = null;

    // Future external BGM (.mp3 / .ogg) registry
    this.bgmBuffers = new Map();
    this.currentBgm = null;

    // Debounce timers so rapid hovers never clip or spam
    this._lastHoverTime = 0;

    this._bindUnlockListeners();
  }

  // ===========================================================================
  // Autoplay Unlock & Master Audio Graph
  // ===========================================================================

  _bindUnlockListeners() {
    const unlockHandler = () => {
      this.unlock();
    };
    const opts = { capture: true, passive: true };
    window.addEventListener('pointerdown', unlockHandler, opts);
    window.addEventListener('touchstart', unlockHandler, opts);
    window.addEventListener('keydown', unlockHandler, opts);
    this._unlockCleanup = () => {
      window.removeEventListener('pointerdown', unlockHandler, opts);
      window.removeEventListener('touchstart', unlockHandler, opts);
      window.removeEventListener('keydown', unlockHandler, opts);
    };
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master anti-clipping compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.16;

    // Master volume bus (smoothly ramped on mute/unmute)
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.85 : 0.0;

    // Dedicated sub-buses
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.80;

    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.0;

    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = 0.42;

    this.sfxGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.bgmGain.connect(this.masterGain);
    this.masterGain.connect(this.compressor);
    this.compressor.connect(ctx.destination);

    // Pre-generate 2-second filtered pink-ish noise buffer for thrusters & welding sparks
    this.noiseBuffer = this._createNoiseBuffer(ctx, 2.0);
    return ctx;
  }

  _createNoiseBuffer(ctx, durationSec) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-weighted noise (much warmer & smoother than raw white noise)
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.16) * 1.6));
    }
    return buffer;
  }

  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const finalizeUnlock = () => {
      this.unlocked = true;
      if (this._unlockCleanup) {
        this._unlockCleanup();
        this._unlockCleanup = null;
      }
      // If user already entered Hangar before first click unlocked audio, gently fade in ambience
      if (this.hangarAmbienceDesired && this.enabled) {
        this._startHangarAmbienceNodes();
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(finalizeUnlock).catch(() => {});
    } else if (!this.unlocked) {
      finalizeUnlock();
    }
  }

  _canPlay() {
    if (!this.enabled) return false;
    const ctx = this._ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      return false;
    }
    return true;
  }

  /**
   * Smoothly Mute / Unmute master audio without pops or clicks.
   */
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.85 : 0.0, now, 0.045);

    if (this.enabled) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.hangarAmbienceDesired) {
        this._startHangarAmbienceNodes();
      }
    } else {
      this.setAssemblyLoop(false);
    }
  }

  // ===========================================================================
  // 1. UI Hover & Click / Hologram Interaction SFX
  // ===========================================================================

  /**
   * Subtle short Sci-Fi tick for UI buttons & 3D Raycaster hover.
   */
  playHover() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastHoverTime < 60) return;
    this._lastHoverTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(1020, t + 0.038);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.048, t + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.046);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.052);
  }

  /**
   * Clean tactile sci-fi confirmation click for HUD buttons & ship cards.
   */
  playClick() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t);
    filter.connect(this.sfxGain);

    // Primary crisp pulse
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(520, t);
    osc1.frequency.exponentialRampToValueAtTime(840, t + 0.055);
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(0.085, t + 0.006);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc1.connect(g1);
    g1.connect(filter);
    osc1.start(t);
    osc1.stop(t + 0.085);

    // Soft confirmation tail harmonic
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1040, t + 0.032);
    g2.gain.setValueAtTime(0.0001, t + 0.032);
    g2.gain.linearRampToValueAtTime(0.042, t + 0.042);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.115);
    osc2.connect(g2);
    g2.connect(filter);
    osc2.start(t + 0.032);
    osc2.stop(t + 0.125);
  }

  /**
   * Shimmering holographic modal / 3D Raycaster inspect chime.
   * @param {'cyan'|'amber'} tone
   */
  playHologramOpen(tone = 'cyan') {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, t);
    filter.connect(this.sfxGain);

    const notes = tone === 'amber' ? [440, 659.25, 880] : [523.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = t + idx * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.015, start + 0.18);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.062 - idx * 0.01, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /**
   * Subtle low dual-tone for locked blueprint cards (TITAN / PHANTOM).
   */
  playLockedBeep() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    [290, 235].forEach((freq, i) => {
      const st = t + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, st);
      gain.gain.setValueAtTime(0.0001, st);
      gain.gain.linearRampToValueAtTime(0.065, st + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, st + 0.085);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.095);
    });
  }

  // ===========================================================================
  // 2. START & Hexagonal Energy Portal Warp Fly-Through (~2.85s)
  // ===========================================================================

  playStartWarp() {
    this.unlock();
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Deep thruster ignition sub-engine sweep
    const engOsc = ctx.createOscillator();
    const engSub = ctx.createOscillator();
    const engFilter = ctx.createBiquadFilter();
    const engGain = ctx.createGain();

    engOsc.type = 'sawtooth';
    engOsc.frequency.setValueAtTime(58, t);
    engOsc.frequency.exponentialRampToValueAtTime(168, t + 1.95);
    engOsc.frequency.exponentialRampToValueAtTime(92, t + 2.75);

    engSub.type = 'sine';
    engSub.frequency.setValueAtTime(42, t);
    engSub.frequency.exponentialRampToValueAtTime(95, t + 1.95);
    engSub.frequency.exponentialRampToValueAtTime(54, t + 2.75);

    engFilter.type = 'lowpass';
    engFilter.Q.value = 3.2;
    engFilter.frequency.setValueAtTime(160, t);
    engFilter.frequency.exponentialRampToValueAtTime(1150, t + 1.95);
    engFilter.frequency.exponentialRampToValueAtTime(220, t + 2.8);

    engGain.gain.setValueAtTime(0.0001, t);
    engGain.gain.linearRampToValueAtTime(0.16, t + 0.28);
    engGain.gain.linearRampToValueAtTime(0.22, t + 1.95);
    engGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.85);

    engOsc.connect(engFilter);
    engSub.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(this.sfxGain);
    engOsc.start(t);
    engSub.start(t);
    engOsc.stop(t + 2.9);
    engSub.stop(t + 2.9);

    // Layer B: Filtered jet-whoosh rushing through hexagonal tunnel
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;

      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.Q.value = 1.4;
      nFilter.frequency.setValueAtTime(240, t);
      nFilter.frequency.exponentialRampToValueAtTime(1750, t + 2.0);
      nFilter.frequency.exponentialRampToValueAtTime(360, t + 2.85);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(0.08, t + 0.5);
      nGain.gain.linearRampToValueAtTime(0.15, t + 2.02);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.85);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(t);
      noise.stop(t + 2.9);
    }

    // Layer C: Hexagonal Portal harmonic charge-up + luminous warp flash chime at t = 2.0s
    const portalOsc = ctx.createOscillator();
    const portalGain = ctx.createGain();
    portalOsc.type = 'sine';
    portalOsc.frequency.setValueAtTime(260, t + 0.35);
    portalOsc.frequency.exponentialRampToValueAtTime(784, t + 2.02);
    portalOsc.frequency.exponentialRampToValueAtTime(523.25, t + 2.75);

    portalGain.gain.setValueAtTime(0.0001, t + 0.35);
    portalGain.gain.linearRampToValueAtTime(0.055, t + 1.85);
    portalGain.gain.linearRampToValueAtTime(0.095, t + 2.05);
    portalGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);

    portalOsc.connect(portalGain);
    portalGain.connect(this.sfxGain);
    portalOsc.start(t + 0.35);
    portalOsc.stop(t + 2.85);
  }

  // ===========================================================================
  // 3. Hangar Ambience (Subtle Continuous Reactor Hum inside Hangar ONLY)
  // ===========================================================================

  setHangarAmbience(active) {
    this.hangarAmbienceDesired = Boolean(active);
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (this.hangarAmbienceDesired && this.enabled) {
      this._startHangarAmbienceNodes();
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.setTargetAtTime(1.0, now, 0.42);
    } else if (this.ambienceGain) {
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.setTargetAtTime(0.0, now, 0.28);
    }
  }

  _startHangarAmbienceNodes() {
    if (!this.ctx || this.hangarNodes) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Warm orbital reactor low-frequency harmonic drone
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = 54.0;

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = 'sine';
    fifthOsc.frequency.value = 81.15;

    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.value = 108.3;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 175;
    lp.Q.value = 1.8;

    // Ultra-slow breathing LFO modulating filter warmth
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.16;
    lfoGain.gain.value = 34;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.055;
    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.028;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.018;

    subOsc.connect(subGain);
    fifthOsc.connect(fifthGain);
    bodyOsc.connect(bodyGain);
    subGain.connect(lp);
    fifthGain.connect(lp);
    bodyGain.connect(lp);
    lp.connect(this.ambienceGain);

    // Subtle air-circulation soft noise floor
    let airNoise = null;
    if (this.noiseBuffer) {
      airNoise = ctx.createBufferSource();
      airNoise.buffer = this.noiseBuffer;
      airNoise.loop = true;
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.value = 220;
      airFilter.Q.value = 0.9;
      const airGain = ctx.createGain();
      airGain.gain.value = 0.016;
      airNoise.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(this.ambienceGain);
      airNoise.start(t);
    }

    subOsc.start(t);
    fifthOsc.start(t);
    bodyOsc.start(t);
    lfo.start(t);

    this.hangarNodes = { subOsc, fifthOsc, bodyOsc, lfo, airNoise };

    this.ambienceGain.gain.cancelScheduledValues(t);
    this.ambienceGain.gain.setTargetAtTime(1.0, t, 0.45);
  }

  // ===========================================================================
  // 4. Nano-Assembly Scanner / Welding Loop & Completion Chime
  // ===========================================================================

  setAssemblyLoop(active) {
    const next = Boolean(active);
    if (next === this.assemblyActive) return;
    this.assemblyActive = next;

    if (next) {
      if (!this._canPlay()) {
        this.assemblyActive = false;
        return;
      }
      this._startAssemblyLoopNodes();
    } else {
      this._stopAssemblyLoopNodes();
    }
  }

  _startAssemblyLoopNodes() {
    this._stopAssemblyLoopNodes();
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const scanOsc = ctx.createOscillator();
    scanOsc.type = 'sine';
    scanOsc.frequency.setValueAtTime(280, t);

    const modOsc = ctx.createOscillator();
    const modGain = ctx.createGain();
    modOsc.type = 'sine';
    modOsc.frequency.value = 6.5;
    modGain.gain.value = 18;
    modOsc.connect(modGain);
    modGain.connect(scanOsc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 720;
    filter.Q.value = 1.6;

    const loopGain = ctx.createGain();
    loopGain.gain.setValueAtTime(0.0001, t);
    loopGain.gain.linearRampToValueAtTime(0.048, t + 0.22);

    scanOsc.connect(filter);
    filter.connect(loopGain);
    loopGain.connect(this.sfxGain);

    scanOsc.start(t);
    modOsc.start(t);

    this.assemblyNodes = { scanOsc, modOsc, loopGain, filter };

    // Gentle periodic plasma-welding micro-crackle ticks while assembling
    this._assemblySparkTimer = window.setInterval(() => {
      if (!this.assemblyActive || !this._canPlay()) return;
      this._playWeldMicroSpark();
    }, 170);
  }

  _playWeldMicroSpark() {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400 + Math.random() * 1400, t);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    const peak = 0.022 + Math.random() * 0.022;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(t, Math.random() * 1.5, 0.08);
  }

  updateAssemblyProgress(progress0to100) {
    if (!this.assemblyActive || !this.assemblyNodes || !this.ctx) return;
    const p = Math.max(0, Math.min(1, progress0to100 / 100));
    const t = this.ctx.currentTime;
    this.assemblyNodes.scanOsc.frequency.setTargetAtTime(280 + p * 340, t, 0.08);
    this.assemblyNodes.filter.frequency.setTargetAtTime(680 + p * 820, t, 0.08);
  }

  _stopAssemblyLoopNodes() {
    if (this._assemblySparkTimer) {
      clearInterval(this._assemblySparkTimer);
      this._assemblySparkTimer = null;
    }
    if (!this.assemblyNodes || !this.ctx) {
      this.assemblyNodes = null;
      return;
    }
    const { scanOsc, modOsc, loopGain } = this.assemblyNodes;
    const t = this.ctx.currentTime;
    loopGain.gain.cancelScheduledValues(t);
    loopGain.gain.setTargetAtTime(0.0001, t, 0.06);
    try {
      scanOsc.stop(t + 0.25);
      modOsc.stop(t + 0.25);
    } catch {
      // already stopped
    }
    this.assemblyNodes = null;
  }

  /**
   * Clean 3-note heroic power-up lock chime when Nano-Assembly reaches 100%.
   */
  playAssemblyComplete() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Warm sub-lock thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(110, t);
    thump.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.linearRampToValueAtTime(0.14, t + 0.012);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    thump.connect(thumpGain);
    thumpGain.connect(this.sfxGain);
    thump.start(t);
    thump.stop(t + 0.26);

    // Rising triad confirmation
    [523.25, 659.25, 1046.5].forEach((freq, i) => {
      const st = t + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, st);
      gain.gain.setValueAtTime(0.0001, st);
      gain.gain.linearRampToValueAtTime(0.075, st + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, st + 0.42);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.45);
    });
  }

  // ===========================================================================
  // 5. CONFIRM & LAUNCH — Heavy Starfighter Twin-Engine Ignition Roar
  // ===========================================================================

  playLaunchIgnition() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Heavy bass ignition boom
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(120, t);
    boom.frequency.exponentialRampToValueAtTime(34, t + 0.65);
    boomGain.gain.setValueAtTime(0.0001, t);
    boomGain.gain.linearRampToValueAtTime(0.28, t + 0.025);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    boom.connect(boomGain);
    boomGain.connect(this.sfxGain);
    boom.start(t);
    boom.stop(t + 0.9);

    // Layer B: Dual detuned turbine spool-up
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.6;
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.exponentialRampToValueAtTime(1650, t + 0.85);
    lp.frequency.exponentialRampToValueAtTime(420, t + 1.9);

    const turbGain = ctx.createGain();
    turbGain.gain.setValueAtTime(0.0001, t);
    turbGain.gain.linearRampToValueAtTime(0.16, t + 0.18);
    turbGain.gain.linearRampToValueAtTime(0.19, t + 0.9);
    turbGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.95);
    lp.connect(turbGain);
    turbGain.connect(this.sfxGain);

    [96, 144.5].forEach((baseFreq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 2.45, t + 1.15);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.4, t + 1.9);
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + 2.0);
    });

    // Layer C: Afterburner filtered roar swell
    if (this.noiseBuffer) {
      const roar = ctx.createBufferSource();
      roar.buffer = this.noiseBuffer;
      roar.loop = true;

      const rFilter = ctx.createBiquadFilter();
      rFilter.type = 'bandpass';
      rFilter.Q.value = 0.95;
      rFilter.frequency.setValueAtTime(280, t);
      rFilter.frequency.exponentialRampToValueAtTime(1350, t + 0.72);
      rFilter.frequency.exponentialRampToValueAtTime(340, t + 1.9);

      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.0001, t);
      rGain.gain.linearRampToValueAtTime(0.20, t + 0.22);
      rGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.95);

      roar.connect(rFilter);
      rFilter.connect(rGain);
      rGain.connect(this.sfxGain);
      roar.start(t);
      roar.stop(t + 2.0);
    }

    // Layer D: Golden launch-armed confirmation chord
    [440, 659.25, 880].forEach((freq, idx) => {
      const st = t + 0.08 + idx * 0.05;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.055, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.55);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.6);
    });
  }

  // ===========================================================================
  // 6. Future External BGM (.mp3 / .ogg) Loader & Crossfade Player
  // ===========================================================================

  async loadBGM(trackKey, url) {
    const ctx = this._ensureContext();
    if (!ctx) return null;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch BGM (${res.status}): ${url}`);
    const arrayBuffer = await res.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    this.bgmBuffers.set(trackKey, audioBuffer);
    return audioBuffer;
  }

  playBGM(trackKey, { loop = true, fadeSeconds = 1.4, volume = 0.42 } = {}) {
    if (!this.bgmBuffers.has(trackKey)) return;
    if (!this._canPlay()) return;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.stopBGM(fadeSeconds * 0.6);

    const src = ctx.createBufferSource();
    src.buffer = this.bgmBuffers.get(trackKey);
    src.loop = loop;

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, t);
    trackGain.gain.linearRampToValueAtTime(volume, t + fadeSeconds);

    src.connect(trackGain);
    trackGain.connect(this.bgmGain);
    src.start(t);

    this.currentBgm = { key: trackKey, src, gain: trackGain };
  }

  stopBGM(fadeSeconds = 1.0) {
    if (!this.currentBgm || !this.ctx) return;
    const { src, gain } = this.currentBgm;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0.0001, t, Math.max(0.05, fadeSeconds * 0.35));
    try {
      src.stop(t + fadeSeconds + 0.15);
    } catch {
      // already stopped
    }
    this.currentBgm = null;
  }
}
