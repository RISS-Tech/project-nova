/**
 * AudioManager.js
 * Hybrid Web Audio API Sound Engine for PROJECT NOVA.
 * Features:
 *  - Automatic Browser Autoplay Policy unlock on first user interaction
 *  - Independent MUSIC (bgmGain) and FX (sfxGain + ambienceGain) volume controls + Master Mute
 *  - 4-Track Looped BGM Player (bgm_title, bgm_hangar, bgm_stage1, bgm_boss) with 1.2s Crossfade
 *    and silent Graceful Fallback when .mp3 files are not yet placed in public/assets/audio/bgm/
 *  - Synthesized Sci-Fi SFX: UI Hover/Click, Hologram Open, Locked Beep, Start Warp,
 *    Hangar Ambience, Nano-Assembly, Launch Ignition, Primary Laser, Combat Hit/Explosion/Damage,
 *    and 2.5s Boss Warning Siren + Sub-Drop with triggerBossMusicSequence()
 */

import { SynthBGM } from './SynthBGM.js';

export const BGM_TRACKS = Object.freeze({
  bgm_title: '/assets/audio/bgm/bgm_title.mp3',
  bgm_hangar: '/assets/audio/bgm/bgm_hangar.mp3',
  bgm_stage1: '/assets/audio/bgm/bgm_stage1.mp3',
  bgm_boss: '/assets/audio/bgm/bgm_boss.mp3',
});

function clamp01(val, fallback = 0.7) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

export class AudioManager {
  constructor({ enabled = true, musicVolume = 0.7, fxVolume = 0.8 } = {}) {
    this.enabled = Boolean(enabled);
    this.musicVolume = clamp01(musicVolume, 0.7);
    this.fxVolume = clamp01(fxVolume, 0.8);
    this.ctx = null;
    this.unlocked = false;

    // Master & Sub-Bus GainNodes
    this.masterGain = null;
    this.sfxGain = null;
    this.ambienceGain = null;
    this.fxAmbienceBus = null;
    this.bgmGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    // Continuous Loop States
    this.hangarAmbienceDesired = false;
    this.hangarNodes = null;

    this.assemblyActive = false;
    this.assemblyNodes = null;
    this._assemblySparkTimer = null;

    // 4-Track External BGM (.mp3) Override + Procedural Synthwave Fallback (SynthBGM)
    this.bgmBuffers = new Map();
    this.bgmLoadState = new Map(); // 'loading' | 'ready' | 'missing'
    this.bgmLoadPromises = new Map();
    this.currentBgm = null; // { key, src, gain }
    this.desiredBgmKey = null;
    this.desiredBgmFade = 1.0;
    this._bossSeqTimer = null;
    this.synthBgm = new SynthBGM(
      () => this.ctx,
      () => this.bgmGain
    );

    // Debounce timers so rapid hovers / rapid laser shots / multi-hits never clip or sound harsh
    this._lastHoverTime = 0;
    this._lastLaserTime = 0;
    this._lastHeavyCannonTime = 0;
    this._lastMissileTime = 0;
    this._lastNeedleTime = 0;
    this._lastRailgunTime = 0;
    this._lastFlakTime = 0;
    this._lastEnemyHitTime = 0;
    this._lastExplosionTime = 0;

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
    this.masterGain.gain.value = this.enabled ? 0.88 : 0.0;

    // Dedicated sub-buses controlled by independent FX and MUSIC sliders
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.fxVolume * 0.90;

    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.0;

    this.fxAmbienceBus = ctx.createGain();
    this.fxAmbienceBus.gain.value = this.fxVolume;

    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = this.musicVolume * 0.65;

    this.sfxGain.connect(this.masterGain);
    this.ambienceGain.connect(this.fxAmbienceBus);
    this.fxAmbienceBus.connect(this.masterGain);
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
      // Start queued BGM smoothly as soon as browser AudioContext unlocks
      if (this.desiredBgmKey && this.enabled) {
        this.playBGM(this.desiredBgmKey, { fadeSeconds: this.desiredBgmFade });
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
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.88 : 0.0, now, 0.045);

    if (this.enabled) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.hangarAmbienceDesired) {
        this._startHangarAmbienceNodes();
      }
      if (this.desiredBgmKey && this.getActiveBgmKey() !== this.desiredBgmKey) {
        this.playBGM(this.desiredBgmKey, { fadeSeconds: 0.9 });
      }
    } else {
      this.setAssemblyLoop(false);
    }
  }

  getActiveBgmKey() {
    if (this.currentBgm) return this.currentBgm.key;
    return this.synthBgm ? this.synthBgm.getActiveKey() : null;
  }

  /**
   * Controls BGM soundtrack bus volume independently (0.0 .. 1.0).
   */
  setMusicVolume(volume01) {
    this.musicVolume = clamp01(volume01, 0.7);
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(this.musicVolume * 0.65, now, 0.025);
  }

  /**
   * Controls SFX + Hangar Ambience buses independently (0.0 .. 1.0).
   */
  setFxVolume(volume01) {
    this.fxVolume = clamp01(volume01, 0.8);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxGain) {
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(this.fxVolume * 0.90, now, 0.025);
    }
    if (this.fxAmbienceBus) {
      this.fxAmbienceBus.gain.cancelScheduledValues(now);
      this.fxAmbienceBus.gain.setTargetAtTime(this.fxVolume, now, 0.025);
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
   * @param {'cyan'|'amber'|'violet'} tone
   */
  playHologramOpen(tone = 'cyan') {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, t);
    filter.connect(this.sfxGain);

    const notes =
      tone === 'amber'
        ? [440, 659.25, 880]
        : tone === 'violet'
          ? [587.33, 880, 1174.66]
          : [523.25, 783.99, 1046.5];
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

  /**
   * Compact, warm, non-fatiguing Sci-Fi twin-laser shot for rapid-fire Stage 1 Gameplay.
   */
  playLaserShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastLaserTime < 65) return;
    this._lastLaserTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const pitchJitter = 0.96 + Math.random() * 0.08;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, t);
    lp.frequency.exponentialRampToValueAtTime(680, t + 0.07);
    lp.connect(this.sfxGain);

    // Crisp warm primary laser chirp
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1120 * pitchJitter, t);
    osc.frequency.exponentialRampToValueAtTime(290 * pitchJitter, t + 0.068);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.058, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);

    osc.connect(gain);
    gain.connect(lp);
    osc.start(t);
    osc.stop(t + 0.078);

    // Subtle soft harmonic punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(420 * pitchJitter, t);
    sub.frequency.exponentialRampToValueAtTime(140 * pitchJitter, t + 0.05);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.036, t + 0.005);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

    sub.connect(subGain);
    subGain.connect(lp);
    sub.start(t);
    sub.stop(t + 0.062);
  }

  /**
   * Deep, punchy heavy plasma autocannon shot for CLASS 02: TITAN.
   */
  playHeavyCannonShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastHeavyCannonTime < 95) return;
    this._lastHeavyCannonTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.95 + Math.random() * 0.1;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.4;
    lp.frequency.setValueAtTime(1180 * jitter, t);
    lp.frequency.exponentialRampToValueAtTime(185, t + 0.16);
    lp.connect(this.sfxGain);

    // Layer A: Heavy low-end kinetic sub thump
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(180 * jitter, t);
    sub.frequency.exponentialRampToValueAtTime(46, t + 0.15);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.17, t + 0.007);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.185);

    // Layer B: Muscular mid-bass plasma cannon bark
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'sawtooth';
    body.frequency.setValueAtTime(420 * jitter, t);
    body.frequency.exponentialRampToValueAtTime(108 * jitter, t + 0.145);
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.linearRampToValueAtTime(0.095, t + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.155);
    body.connect(bodyGain);
    bodyGain.connect(lp);
    body.start(t);
    body.stop(t + 0.17);

    // Layer C: Short filtered percussive muzzle burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(760 * jitter, t);
      bp.Q.value = 1.1;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.085, t + 0.005);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.11);
    }
  }

  /**
   * Tactical twin micro-missile pod ignition whoosh + lock chirp for CLASS 02: TITAN.
   */
  playMissileLaunch() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastMissileTime < 160) return;
    this._lastMissileTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Rocket motor bandpass ignition swoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(520, t);
      bp.frequency.exponentialRampToValueAtTime(2150, t + 0.11);
      bp.frequency.exponentialRampToValueAtTime(640, t + 0.28);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.115, t + 0.028);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.0, 0.32);
    }

    // Layer B: Crisp dual homing-seeker lock chirp
    [740, 1080].forEach((freq, idx) => {
      const st = t + idx * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, st);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.24, st + 0.065);

      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.048, st + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.075);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.085);
    });
  }

  /**
   * Crisp high-velocity stealth plasma needle zip for CLASS 03: PHANTOM.
   */
  playPhantomNeedleShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastNeedleTime < 70) return;
    this._lastNeedleTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(320, t);
    hp.connect(this.sfxGain);

    // Primary high-velocity needle zip (1750 -> 580 Hz over 55ms)
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1750 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(580 * jitter, t + 0.055);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.058, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);
    osc.connect(g);
    g.connect(hp);
    osc.start(t);
    osc.stop(t + 0.068);

    // Crystalline stealth harmonic overtone
    const overtone = ctx.createOscillator();
    const og = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(2620 * jitter, t);
    overtone.frequency.exponentialRampToValueAtTime(1140 * jitter, t + 0.048);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.028, t + 0.003);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
    overtone.connect(og);
    og.connect(hp);
    overtone.start(t);
    overtone.stop(t + 0.058);
  }

  /**
   * Electromagnetic piercing sniper railgun crack for CLASS 03: PHANTOM.
   */
  playRailgunShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastRailgunTime < 180) return;
    this._lastRailgunTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Deep sub-bass electromagnetic recoil kick
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, t);
    sub.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.22, t + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.27);

    // Layer B: Supersonic sawtooth crack snap (2200 -> 190 Hz)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.0;
    lp.frequency.setValueAtTime(3400, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + 0.19);
    lp.connect(this.sfxGain);

    const snap = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snap.type = 'sawtooth';
    snap.frequency.setValueAtTime(2200, t);
    snap.frequency.exponentialRampToValueAtTime(190, t + 0.16);
    snapGain.gain.setValueAtTime(0.0001, t);
    snapGain.gain.linearRampToValueAtTime(0.115, t + 0.004);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.185);
    snap.connect(snapGain);
    snapGain.connect(lp);
    snap.start(t);
    snap.stop(t + 0.20);

    // Layer C: Filtered broadband crack noise (0.18s)
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(2600, t);
      bp.frequency.exponentialRampToValueAtTime(520, t + 0.18);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.14, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.185);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.21);
    }

    // Layer D: Violet capacitor harmonic ring tail (980 -> 1420 Hz)
    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(980, t + 0.02);
    ring.frequency.exponentialRampToValueAtTime(1420, t + 0.26);
    ringGain.gain.setValueAtTime(0.0001, t + 0.02);
    ringGain.gain.linearRampToValueAtTime(0.045, t + 0.036);
    ringGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
    ring.connect(ringGain);
    ringGain.connect(this.sfxGain);
    ring.start(t + 0.02);
    ring.stop(t + 0.32);
  }

  /**
   * Stealth phase-cloak warp whoosh for CLASS 03: PHANTOM active ability.
   */
  playPhaseShift() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Detuned sine/triangle downward-then-upward phase sweep (620 -> 210 -> 880 Hz)
    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'lowpass';
    sweepFilter.Q.value = 2.4;
    sweepFilter.frequency.setValueAtTime(1400, t);
    sweepFilter.frequency.exponentialRampToValueAtTime(580, t + 0.14);
    sweepFilter.frequency.exponentialRampToValueAtTime(2200, t + 0.34);
    sweepFilter.connect(this.sfxGain);

    [
      { type: 'sine', detune: -6, peak: 0.11 },
      { type: 'triangle', detune: 8, peak: 0.065 },
    ].forEach(({ type, detune, peak }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(620, t);
      osc.frequency.exponentialRampToValueAtTime(210, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(880, t + 0.36);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.024);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      osc.connect(g);
      g.connect(sweepFilter);
      osc.start(t);
      osc.stop(t + 0.40);
    });

    // Layer B: Soft bandpass stealth air whoosh over 0.38s
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.8;
      bp.frequency.setValueAtTime(1200, t);
      bp.frequency.exponentialRampToValueAtTime(340, t + 0.15);
      bp.frequency.exponentialRampToValueAtTime(1950, t + 0.36);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.095, t + 0.05);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.42);
    }
  }

  /**
   * Short, light metallic armor-impact ping when player lasers strike an enemy.
   */
  playEnemyHit() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastEnemyHitTime < 42) return;
    this._lastEnemyHitTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.14;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450 * jitter, t);
    bp.Q.value = 2.0;
    bp.connect(this.sfxGain);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(210 * jitter, t + 0.05);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.065, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.058);

    osc.connect(g);
    g.connect(bp);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  /**
   * Deep, controlled Sci-Fi explosion boom with soft plasma debris crackle (never clips).
   */
  playEnemyExplosion(scale = 1.0) {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastExplosionTime < 55) return;
    this._lastExplosionTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const s = Math.max(0.75, Math.min(1.35, scale));

    // Layer A: Deep punchy sub-bass shockwave
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125 / s, t);
    sub.frequency.exponentialRampToValueAtTime(32, t + 0.34 * s);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.20, t + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38 * s);

    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.42 * s);

    // Layer B: Lowpass-filtered pink-noise plasma burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.6;
      lp.frequency.setValueAtTime(1280, t);
      lp.frequency.exponentialRampToValueAtTime(160, t + 0.42 * s);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(0.17, t + 0.015);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.46 * s);

      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.52 * s);
    }
  }

  /**
   * Urgent hull/shield damage warning thump + descending alert pulse when player takes damage.
   */
  playPlayerHit() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Heavy metallic hull thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sawtooth';
    thud.frequency.setValueAtTime(165, t);
    thud.frequency.exponentialRampToValueAtTime(48, t + 0.22);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.24);

    thudGain.gain.setValueAtTime(0.0001, t);
    thudGain.gain.linearRampToValueAtTime(0.18, t + 0.01);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    thud.connect(lp);
    lp.connect(thudGain);
    thudGain.connect(this.sfxGain);
    thud.start(t);
    thud.stop(t + 0.28);

    // Layer B: Dual-tone shield-breach warning beep
    [520, 360].forEach((freq, idx) => {
      const st = t + idx * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.078, st + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.095);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.11);
    });
  }

  // ===========================================================================
  // 6. Boss Warning Siren (~2.5s Sci-Fi Klaxon + Sub-Drop) & Boss Music Sequence
  // ===========================================================================

  /**
   * Synthesized 2.5-second Sci-Fi Boss Warning Alarm (3 Klaxon pulses + deep Sub-Drop).
   */
  playBossWarning() {
    this.unlock();
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: 3 Dramatic Sci-Fi Klaxon Warning Pulses (0.0s, 0.72s, 1.44s)
    const klaxonFilter = ctx.createBiquadFilter();
    klaxonFilter.type = 'lowpass';
    klaxonFilter.Q.value = 3.2;
    klaxonFilter.frequency.setValueAtTime(1650, t);
    klaxonFilter.connect(this.sfxGain);

    [0.0, 0.72, 1.44].forEach((offset) => {
      const st = t + offset;
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const pulseGain = ctx.createGain();

      oscA.type = 'sawtooth';
      oscB.type = 'triangle';

      oscA.frequency.setValueAtTime(520, st);
      oscA.frequency.exponentialRampToValueAtTime(860, st + 0.24);
      oscA.frequency.exponentialRampToValueAtTime(490, st + 0.56);

      // Slight detune harmonic for rich metallic spaceship alarm resonance
      oscB.frequency.setValueAtTime(260.5, st);
      oscB.frequency.exponentialRampToValueAtTime(432, st + 0.24);
      oscB.frequency.exponentialRampToValueAtTime(246, st + 0.56);

      pulseGain.gain.setValueAtTime(0.0001, st);
      pulseGain.gain.linearRampToValueAtTime(0.125, st + 0.045);
      pulseGain.gain.setValueAtTime(0.115, st + 0.36);
      pulseGain.gain.exponentialRampToValueAtTime(0.0001, st + 0.60);

      oscA.connect(pulseGain);
      oscB.connect(pulseGain);
      pulseGain.connect(klaxonFilter);

      oscA.start(st);
      oscB.start(st);
      oscA.stop(st + 0.63);
      oscB.stop(st + 0.63);
    });

    // Layer B: Cinematic Deep Sub-Drop sweeping across full 2.5s warning window
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(102, t + 0.02);
    sub.frequency.exponentialRampToValueAtTime(34, t + 2.38);

    subGain.gain.setValueAtTime(0.0001, t + 0.02);
    subGain.gain.linearRampToValueAtTime(0.24, t + 0.14);
    subGain.gain.linearRampToValueAtTime(0.18, t + 1.85);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.50);

    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t + 0.02);
    sub.stop(t + 2.55);

    // Layer C: Filtered atmospheric tension rumble + final bass lock-in hit at 2.1s
    if (this.noiseBuffer) {
      const rumble = ctx.createBufferSource();
      rumble.buffer = this.noiseBuffer;
      rumble.loop = true;

      const rLp = ctx.createBiquadFilter();
      rLp.type = 'bandpass';
      rLp.Q.value = 1.4;
      rLp.frequency.setValueAtTime(180, t);
      rLp.frequency.exponentialRampToValueAtTime(520, t + 2.05);
      rLp.frequency.exponentialRampToValueAtTime(140, t + 2.50);

      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.0001, t);
      rGain.gain.linearRampToValueAtTime(0.095, t + 0.5);
      rGain.gain.linearRampToValueAtTime(0.14, t + 2.05);
      rGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.52);

      rumble.connect(rLp);
      rLp.connect(rGain);
      rGain.connect(this.sfxGain);
      rumble.start(t);
      rumble.stop(t + 2.56);
    }

    // Final tension lock-in sting right before Boss BGM kicks in
    const dropStart = t + 2.12;
    const dropOsc = ctx.createOscillator();
    const dropGain = ctx.createGain();
    dropOsc.type = 'sine';
    dropOsc.frequency.setValueAtTime(135, dropStart);
    dropOsc.frequency.exponentialRampToValueAtTime(38, dropStart + 0.38);
    dropGain.gain.setValueAtTime(0.0001, dropStart);
    dropGain.gain.linearRampToValueAtTime(0.24, dropStart + 0.018);
    dropGain.gain.exponentialRampToValueAtTime(0.0001, dropStart + 0.42);
    dropOsc.connect(dropGain);
    dropGain.connect(this.sfxGain);
    dropOsc.start(dropStart);
    dropOsc.stop(dropStart + 0.45);
  }

  /**
   * Industrial heavy flak turret cannon shot for Boss_AsteroidCore (debounced ~90ms).
   */
  playBossFlakShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - this._lastFlakTime < 90) return;
    this._lastFlakTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(48 * jitter, t + 0.14);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.0;
    lp.frequency.setValueAtTime(680 * jitter, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.16);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.19);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520 * jitter, t);
      bp.Q.value = 1.5;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.09, t + 0.006);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.2, 0.18);
    }
  }

  /**
   * Rising plasma capacitor charge whine (~0.8s) during Boss Phase 2 Telegraph Line.
   */
  playBossBeamCharge() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.78);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.5;
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(2400, t + 0.78);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.82);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.85);
  }

  /**
   * Heavy sustained dreadnought plasma beam roar (~1.05s) for Boss Phase 2 Heavy Laser.
   */
  playBossBeamFire() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(110, t);
    sub.frequency.exponentialRampToValueAtTime(52, t + 1.0);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 1.02);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.19, t + 0.03);
    subGain.gain.setValueAtTime(0.16, t + 0.78);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.06);

    sub.connect(lp);
    lp.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 1.10);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(840, t);
      bp.Q.value = 1.2;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.14, t + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t);
      noise.stop(t + 1.08);
    }
  }

  /**
   * Triumphant heroic Sci-Fi fanfare chord when Stage 1 Boss is defeated.
   */
  playVictoryChime() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      const st = t + i * 0.085;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, st);

      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.095, st + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.95);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 1.0);
    });
  }

  /**
   * Bright ascending Sci-Fi pickup chime tailored slightly per Power-Up type ('HEAL' | 'SHIELD' | 'SPREAD').
   */
  playPowerUp(type = 'HEAL') {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, t);
    filter.connect(this.sfxGain);

    let notes = [523.25, 659.25, 783.99, 1046.5]; // HEAL: bright C major crystalline lift
    let wave = 'sine';
    let step = 0.055;

    if (type === 'SHIELD') {
      notes = [587.33, 880.0, 1174.66]; // SHIELD: shimmering D5-A5-D6 barrier lock
      wave = 'triangle';
      step = 0.068;
    } else if (type === 'SPREAD') {
      notes = [659.25, 830.61, 987.77, 1318.51]; // SPREAD: energetic E major weapon charge
      wave = 'triangle';
      step = 0.048;
    }

    notes.forEach((freq, idx) => {
      const st = t + idx * step;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'sine' : wave;
      osc.frequency.setValueAtTime(freq, st);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.02, st + 0.22);

      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.088 - idx * 0.008, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.28);

      osc.connect(g);
      g.connect(filter);
      osc.start(st);
      osc.stop(st + 0.30);
    });
  }

  /**
   * Crisp plasma-glass barrier shatter + descending power-down when Energy Shield breaks.
   */
  playShieldBreak() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Layer A: Descending shield collapse sweep
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(145, t + 0.34);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.0;
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(320, t + 0.36);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.40);

    // Layer B: Crystalline high-mid shatter burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, t);
      bp.frequency.exponentialRampToValueAtTime(780, t + 0.24);
      bp.Q.value = 1.6;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.15, t + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.30);
    }
  }

  /**
   * Satisfying Sci-Fi ship upgrade confirmation (hydraulic lock thump + rising cyan-gold chime).
   */
  playUpgradeSuccess() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Tactile servo-lock bass pulse
    const lock = ctx.createOscillator();
    const lockGain = ctx.createGain();
    lock.type = 'sine';
    lock.frequency.setValueAtTime(140, t);
    lock.frequency.exponentialRampToValueAtTime(58, t + 0.14);
    lockGain.gain.setValueAtTime(0.0001, t);
    lockGain.gain.linearRampToValueAtTime(0.16, t + 0.01);
    lockGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    lock.connect(lockGain);
    lockGain.connect(this.sfxGain);
    lock.start(t);
    lock.stop(t + 0.20);

    // Rising futuristic harmonic triad
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, t);
    filter.connect(this.sfxGain);

    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
      const st = t + 0.03 + idx * 0.052;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx < 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, st);

      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.085 - idx * 0.008, st + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.34);

      osc.connect(g);
      g.connect(filter);
      osc.start(st);
      osc.stop(st + 0.38);
    });
  }

  /**
   * Rapidly fades out Stage 1 BGM (0.4s) -> plays 2.5s Boss Warning Siren ->
   * automatically switches into bgm_boss (gracefully skips if bgm_boss.mp3 is absent).
   */
  triggerBossMusicSequence({
    fadeOutSeconds = 0.4,
    warningDurationMs = 2500,
    bossFadeInSeconds = 1.0,
  } = {}) {
    this._clearBossSequenceTimer();
    this._fadeOutCurrentBgmOnly(fadeOutSeconds);
    this.desiredBgmKey = 'bgm_boss';
    this.desiredBgmFade = bossFadeInSeconds;

    this.playBossWarning();

    this._bossSeqTimer = window.setTimeout(() => {
      this._bossSeqTimer = null;
      if (this.desiredBgmKey === 'bgm_boss') {
        this.playBGM('bgm_boss', { fadeSeconds: bossFadeInSeconds });
      }
    }, warningDurationMs);
  }

  _clearBossSequenceTimer() {
    if (this._bossSeqTimer) {
      clearTimeout(this._bossSeqTimer);
      this._bossSeqTimer = null;
    }
  }

  // ===========================================================================
  // 7. 4-Track External BGM (.mp3) Loader, 1.2s Crossfade & Graceful Fallback
  // ===========================================================================

  async loadBGM(trackKey, url = BGM_TRACKS[trackKey]) {
    if (!url) return null;
    if (this.bgmBuffers.has(trackKey)) return this.bgmBuffers.get(trackKey);
    if (this.bgmLoadState.get(trackKey) === 'missing') return null;
    if (this.bgmLoadPromises.has(trackKey)) return this.bgmLoadPromises.get(trackKey);

    const ctx = this._ensureContext();
    if (!ctx) return null;

    this.bgmLoadState.set(trackKey, 'loading');

    const loadPromise = (async () => {
      try {
        const res = await fetch(url);
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        // Guard against 404 or Vite SPA fallback returning text/html when .mp3 is not yet placed
        if (!res.ok || contentType.includes('text/html')) {
          this.bgmLoadState.set(trackKey, 'missing');
          console.info(`[AudioManager] BGM track "${trackKey}" not found at ${url} — skipping gracefully.`);
          return null;
        }
        const arrayBuffer = await res.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        this.bgmBuffers.set(trackKey, audioBuffer);
        this.bgmLoadState.set(trackKey, 'ready');
        return audioBuffer;
      } catch {
        this.bgmLoadState.set(trackKey, 'missing');
        console.info(`[AudioManager] BGM track "${trackKey}" unavailable (${url}) — skipping gracefully.`);
        return null;
      } finally {
        this.bgmLoadPromises.delete(trackKey);
      }
    })();

    this.bgmLoadPromises.set(trackKey, loadPromise);
    return loadPromise;
  }

  /**
   * Plays one of the 4 soundtrack keys ('bgm_title', 'bgm_hangar', 'bgm_stage1', 'bgm_boss')
   * looping smoothly with a ~1.0s crossfade.
   * Priority: MP3 override in public/assets/audio/bgm/ -> automatic Procedural SynthBGM fallback.
   */
  async playBGM(trackKey, { loop = true, fadeSeconds = 1.0 } = {}) {
    if (!BGM_TRACKS[trackKey] && !this.bgmBuffers.has(trackKey) && !this.synthBgm.hasTrack(trackKey)) {
      return;
    }

    this._clearBossSequenceTimer();
    this.desiredBgmKey = trackKey;
    this.desiredBgmFade = fadeSeconds;

    // Already playing this exact track (either MP3 or Synth) — keep looping seamlessly
    if (this.getActiveBgmKey() === trackKey) return;

    if (!this._canPlay()) {
      // Wait cleanly until first user interaction triggers unlock()
      return;
    }

    // 1. Check MP3 override first (gracefully returns null if .mp3 is not placed yet)
    let buffer = this.bgmBuffers.get(trackKey) || null;
    if (!buffer && this.bgmLoadState.get(trackKey) !== 'missing') {
      buffer = await this.loadBGM(trackKey);
    }

    // Abort if scene switched away or audio was muted while checking MP3
    if (this.desiredBgmKey !== trackKey || !this._canPlay()) {
      return;
    }
    if (this.getActiveBgmKey() === trackKey) return;

    if (buffer) {
      // Play external .mp3 override with smooth crossfade
      const ctx = this.ctx;
      const t = ctx.currentTime;
      this._fadeOutCurrentBgmOnly(fadeSeconds);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = loop;

      const trackGain = ctx.createGain();
      trackGain.gain.setValueAtTime(0.0001, t);
      trackGain.gain.linearRampToValueAtTime(1.0, t + Math.max(0.05, fadeSeconds));

      src.connect(trackGain);
      trackGain.connect(this.bgmGain);
      src.start(t);

      this.currentBgm = { key: trackKey, src, gain: trackGain };
      return;
    }

    // 2. No MP3 override found -> play Procedural Web Audio Synthwave Track seamlessly!
    if (this.synthBgm.hasTrack(trackKey)) {
      this._fadeOutMp3Only(fadeSeconds);
      this.synthBgm.play(trackKey, { fadeSeconds });
    }
  }

  _fadeOutMp3Only(fadeSeconds = 1.0) {
    if (!this.currentBgm || !this.ctx) return;
    const { src, gain } = this.currentBgm;
    const t = this.ctx.currentTime;
    const dur = Math.max(0.05, fadeSeconds);

    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
    gain.gain.linearRampToValueAtTime(0.0001, t + dur);
    try {
      src.stop(t + dur + 0.08);
    } catch {
      // already stopped
    }
    this.currentBgm = null;
  }

  _fadeOutCurrentBgmOnly(fadeSeconds = 1.0) {
    this._fadeOutMp3Only(fadeSeconds);
    if (this.synthBgm) {
      this.synthBgm.stop(fadeSeconds);
    }
  }

  /**
   * Short crimson-gold Plasma Mine AoE blast for Stage 3 (debounced, never clips).
   */
  playMineBlast() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastMineBlastTime || 0) < 70) return;
    this._lastMineBlastTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + 0.26);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.2, t + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.32);

    const zap = ctx.createOscillator();
    const zapGain = ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(980, t);
    zap.frequency.exponentialRampToValueAtTime(120, t + 0.18);
    zapGain.gain.setValueAtTime(0.0001, t);
    zapGain.gain.linearRampToValueAtTime(0.07, t + 0.006);
    zapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    zap.connect(zapGain);
    zapGain.connect(this.sfxGain);
    zap.start(t);
    zap.stop(t + 0.22);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(200, t + 0.28);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.13, t + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      noise.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.32);
    }
  }

  /**
   * Resonant Singularity Nova Ring pulse for Boss_NovaSovereign's FX_Core radial burst.
   */
  playNovaRingPulse() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastNovaRingTime || 0) < 120) return;
    this._lastNovaRingTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(168, t);
    sub.frequency.exponentialRampToValueAtTime(46, t + 0.32);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.18, t + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.38);

    [440, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.48, t + 0.22);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.058 - idx * 0.015, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /**
   * Crisp sub-zero ice crack railgun shot for Boss_CryoLeviathan (debounced 90ms).
   */
  playCryoRailgunShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastCryoRailTime || 0) < 90) return;
    this._lastCryoRailTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.95 + Math.random() * 0.1;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140 * jitter, t);
    sub.frequency.exponentialRampToValueAtTime(44, t + 0.14);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.11, t + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.18);

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1950 * jitter, t);
    hp.Q.value = 1.8;
    hp.connect(this.sfxGain);

    const crack = ctx.createOscillator();
    const cg = ctx.createGain();
    crack.type = 'sawtooth';
    crack.frequency.setValueAtTime(1580 * jitter, t);
    crack.frequency.exponentialRampToValueAtTime(260 * jitter, t + 0.13);
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.linearRampToValueAtTime(0.085, t + 0.005);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    crack.connect(cg);
    cg.connect(hp);
    crack.start(t);
    crack.stop(t + 0.17);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'highpass';
      bp.frequency.setValueAtTime(1600, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.095, t + 0.005);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.2, 0.16);
    }
  }

  /**
   * Resonant glacial pulse + crystalline ice triad for Cryo Leviathan Frost Ring (debounced 120ms).
   */
  playCryoFrostRing() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastCryoRingTime || 0) < 120) return;
    this._lastCryoRingTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(180, t);
    sub.frequency.exponentialRampToValueAtTime(48, t + 0.34);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.16, t + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.40);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3800, t);
    filter.connect(this.sfxGain);

    [880, 1318.5, 1760].forEach((freq, idx) => {
      const st = t + idx * 0.04;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, st);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, st + 0.30);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.062 - idx * 0.012, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.32);
      osc.connect(g);
      g.connect(filter);
      osc.start(st);
      osc.stop(st + 0.35);
    });
  }

  /**
   * Rising icy harmonic resonance (0.95s) during Boss_CryoLeviathan Absolute Zero Beam telegraph.
   */
  playCryoBeamCharge() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.Q.value = 3.2;
    bp.frequency.setValueAtTime(720, t);
    bp.frequency.exponentialRampToValueAtTime(3400, t + 0.92);
    bp.connect(this.sfxGain);

    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(260, t);
    osc1.frequency.exponentialRampToValueAtTime(1580, t + 0.92);
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(0.095, t + 0.78);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.96);
    osc1.connect(g1);
    g1.connect(bp);
    osc1.start(t);
    osc1.stop(t + 0.98);

    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(520, t);
    osc2.frequency.exponentialRampToValueAtTime(2360, t + 0.92);
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(0.068, t + 0.78);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.96);
    osc2.connect(g2);
    g2.connect(bp);
    osc2.start(t);
    osc2.stop(t + 0.98);
  }

  /**
   * Freezing sub-zero glacial beam roar (1.10s) for Boss_CryoLeviathan Absolute Zero Beam.
   */
  playCryoBeamFire() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(140, t);
    sub.frequency.exponentialRampToValueAtTime(58, t + 1.05);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1420, t);
    lp.frequency.exponentialRampToValueAtTime(340, t + 1.08);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.18, t + 0.03);
    subGain.gain.setValueAtTime(0.15, t + 0.82);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.10);

    sub.connect(lp);
    lp.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 1.14);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(1900, t);
      bp.frequency.exponentialRampToValueAtTime(620, t + 1.05);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.14, t + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.08);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t);
      noise.stop(t + 1.12);
    }
  }

  /**
   * Heavy solar railgun discharge for Boss_DysonCore (debounced 90ms).
   */
  playDysonRailgunShot() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastDysonRailTime || 0) < 90) return;
    this._lastDysonRailTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.95 + Math.random() * 0.1;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150 * jitter, t);
    sub.frequency.exponentialRampToValueAtTime(42, t + 0.15);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.125, t + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.19);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.4;
    lp.frequency.setValueAtTime(2600 * jitter, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + 0.15);
    lp.connect(this.sfxGain);

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'sawtooth';
    body.frequency.setValueAtTime(1240 * jitter, t);
    body.frequency.exponentialRampToValueAtTime(210 * jitter, t + 0.14);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.09, t + 0.005);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    body.connect(bg);
    bg.connect(lp);
    body.start(t);
    body.stop(t + 0.18);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1550, t);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.09, t + 0.005);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.2, 0.16);
    }
  }

  /**
   * Resonant Dyson megastructure sub-hum + golden triad pulse for Dyson Ring Barrage (debounced 120ms).
   */
  playDysonRingPulse() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastDysonRingTime || 0) < 120) return;
    this._lastDysonRingTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, t);
    sub.frequency.exponentialRampToValueAtTime(40, t + 0.36);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.18, t + 0.018);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.40);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.42);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3000, t);
    filter.connect(this.sfxGain);

    [329.63, 493.88, 659.25].forEach((freq, idx) => {
      const st = t + idx * 0.036;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, st);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, st + 0.28);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.06 - idx * 0.01, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.32);
      osc.connect(g);
      g.connect(filter);
      osc.start(st);
      osc.stop(st + 0.35);
    });
  }

  /**
   * Scorching solar flare corona eruption for Boss_DysonCore (debounced 120ms).
   */
  playSolarCoronaBurst() {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    if (nowMs - (this._lastSolarBurstTime || 0) < 120) return;
    this._lastSolarBurstTime = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, t);
    sub.frequency.exponentialRampToValueAtTime(38, t + 0.30);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.17, t + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.36);

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.22);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.055, t + 0.014);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.28);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(2400, t);
      bp.frequency.exponentialRampToValueAtTime(420, t + 0.28);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.125, t + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t, Math.random() * 1.1, 0.33);
    }
  }

  /**
   * Monumental rising solar fusion charge (1.00s) for Boss_DysonCore Solar Beam telegraph.
   */
  playSolarBeamCharge() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.4;
    lp.frequency.setValueAtTime(540, t);
    lp.frequency.exponentialRampToValueAtTime(3200, t + 0.96);
    lp.connect(this.sfxGain);

    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(180, t);
    osc1.frequency.exponentialRampToValueAtTime(1420, t + 0.96);
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(0.105, t + 0.82);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 1.00);
    osc1.connect(g1);
    g1.connect(lp);
    osc1.start(t);
    osc1.stop(t + 1.02);

    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(360, t);
    osc2.frequency.exponentialRampToValueAtTime(2140, t + 0.96);
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(0.072, t + 0.82);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.00);
    osc2.connect(g2);
    g2.connect(lp);
    osc2.start(t);
    osc2.stop(t + 1.02);
  }

  /**
   * Molten solar fusion beam roar (1.15s) for Boss_DysonCore Solar Beam fire.
   */
  playSolarBeamFire() {
    if (!this._canPlay()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(120, t);
    sub.frequency.exponentialRampToValueAtTime(48, t + 1.12);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1280, t);
    lp.frequency.exponentialRampToValueAtTime(290, t + 1.12);

    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.19, t + 0.035);
    subGain.gain.setValueAtTime(0.16, t + 0.86);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);

    sub.connect(lp);
    lp.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 1.18);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.3;
      bp.frequency.setValueAtTime(1180, t);
      bp.frequency.exponentialRampToValueAtTime(420, t + 1.12);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.15, t + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.14);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(t);
      noise.stop(t + 1.16);
    }
  }

  stopBGM(fadeSeconds = 1.0) {
    this._clearBossSequenceTimer();
    this.desiredBgmKey = null;
    this._fadeOutCurrentBgmOnly(fadeSeconds);
  }
}
