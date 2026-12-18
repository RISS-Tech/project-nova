/**
 * SynthBGM.js
 * Procedural Web Audio API Synthwave Sequencer for PROJECT NOVA.
 * Uses a precision Lookahead Scheduler (25ms tick / 120ms lookahead) locked to
 * AudioContext.currentTime so rhythm stays rock-solid even under heavy 3D load.
 *
 * 4 Seamless Looping Tracks routed through warm Lowpass + Compressor into AudioManager.bgmGain:
 *  - bgm_title  (120 BPM) — Upbeat Sci-Fi Adventure (Bright Arp + Bouncy Bass + Fun Drums)
 *  - bgm_hangar ( 85 BPM) — Chill Space Synth (Lush Slow Pads + Deep Bass + Gentle Plucks)
 *  - bgm_stage1 (130 BPM) — Mysterious Arcade Synthwave (16th-Note Bass + Minor Melody + Crisp Drums)
 *  - bgm_boss   (150 BPM) — High-Energy Dark Synth (Aggressive Saw Bass + Fast Arp + Heavy Drums)
 */

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.13;

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// =============================================================================
// 4-Track Musical Pattern Definitions (16th-note resolution, 64 steps = 4 bars)
// =============================================================================

const TRACK_COMPOSITIONS = {
  // 1. TITLE — 120 BPM Upbeat Sci-Fi Adventure (D Major / B Minor: D -> A -> Bm -> G)
  bgm_title: {
    bpm: 120,
    stepsPerLoop: 64,
    chords: [
      [62, 66, 69, 74], // Bar 1: Dmaj
      [57, 61, 64, 69], // Bar 2: Amaj
      [59, 62, 66, 71], // Bar 3: Bmin
      [55, 59, 62, 67], // Bar 4: Gmaj
    ],
    bassRoots: [38, 33, 35, 31], // D2, A1, B1, G1
    // Bouncy octave bass pattern per 16-step bar (0 = rest, 1 = root, 2 = octave up)
    bassRhythm: [1, 0, 2, 0, 1, 0, 2, 1, 0, 1, 2, 0, 1, 2, 0, 2],
    // Bright heroic lead melody across 64 steps (0 = rest)
    lead: [
      74, 0, 0, 78, 0, 0, 81, 0, 78, 0, 74, 0, 76, 0, 0, 0,
      73, 0, 0, 76, 0, 0, 81, 0, 76, 0, 73, 0, 74, 0, 0, 0,
      71, 0, 0, 74, 0, 0, 78, 0, 74, 0, 71, 0, 73, 0, 74, 0,
      79, 0, 0, 78, 0, 0, 74, 0, 76, 0, 78, 0, 81, 0, 0, 0,
    ],
    kick:  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    arpOrder: [0, 1, 2, 3, 2, 1, 0, 2, 1, 2, 3, 2, 1, 3, 2, 1],
    style: 'title',
  },

  // 2. HANGAR — 85 BPM Chill Space Synth (Am9 -> Fmaj7 -> Dm9 -> Em7)
  bgm_hangar: {
    bpm: 85,
    stepsPerLoop: 64,
    chords: [
      [57, 60, 64, 67, 71], // Bar 1: Am9
      [53, 57, 60, 64, 67], // Bar 2: Fmaj9
      [50, 53, 57, 60, 64], // Bar 3: Dm9
      [52, 55, 59, 62, 67], // Bar 4: Em7
    ],
    bassRoots: [33, 29, 38, 40], // A1, F1, D2, E2
    bassRhythm: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    // Sparse glassy space-lounge bell notes
    lead: [
      76, 0, 0, 0, 0, 0, 79, 0, 0, 0, 76, 0, 72, 0, 0, 0,
      72, 0, 0, 0, 0, 0, 76, 0, 0, 0, 72, 0, 69, 0, 0, 0,
      69, 0, 0, 0, 0, 0, 72, 0, 0, 0, 76, 0, 74, 0, 0, 0,
      71, 0, 0, 0, 0, 0, 74, 0, 0, 0, 79, 0, 76, 0, 0, 0,
    ],
    kick:  [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hat:   [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    arpOrder: [0, -1, 2, -1, 3, -1, 4, -1, 2, -1, 3, -1, 1, -1, 4, -1],
    style: 'hangar',
  },

  // 3. STAGE 1 — 130 BPM Mysterious Arcade Synthwave (Em -> C -> D -> Bm)
  bgm_stage1: {
    bpm: 130,
    stepsPerLoop: 64,
    chords: [
      [52, 55, 59, 64], // Bar 1: Em
      [48, 52, 55, 60], // Bar 2: Cmaj
      [50, 54, 57, 62], // Bar 3: Dmaj
      [47, 50, 54, 59], // Bar 4: Bm
    ],
    bassRoots: [40, 36, 38, 35], // E2, C2, D2, B1
    // Relentless 16th-note driving Synthwave bass (1 = root, 2 = octave)
    bassRhythm: [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 2, 1, 2],
    // Mysterious arcade minor melody
    lead: [
      76, 0, 79, 0, 78, 0, 76, 0, 71, 0, 0, 74, 76, 0, 0, 0,
      72, 0, 76, 0, 79, 0, 76, 0, 72, 0, 0, 71, 72, 0, 0, 0,
      74, 0, 78, 0, 81, 0, 78, 0, 74, 0, 0, 76, 78, 0, 0, 0,
      71, 0, 74, 0, 78, 0, 76, 0, 74, 0, 71, 0, 67, 0, 69, 0,
    ],
    kick:  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    arpOrder: [0, 2, 1, 3, 0, 2, 3, 1, 0, 2, 1, 3, 2, 3, 1, 2],
    style: 'stage1',
  },

  // 4. BOSS — 150 BPM High-Energy Dark Synth (F#m -> D -> E -> C#7 Phrygian tension)
  bgm_boss: {
    bpm: 150,
    stepsPerLoop: 64,
    chords: [
      [54, 57, 61, 66], // Bar 1: F#m
      [50, 54, 57, 62], // Bar 2: Dmaj
      [52, 56, 59, 64], // Bar 3: Emaj
      [49, 53, 56, 61], // Bar 4: C#maj (dominant tension)
    ],
    bassRoots: [42, 38, 40, 37], // F#2, D2, E2, C#2
    // Aggressive sawtooth galloping boss bass
    bassRhythm: [1, 1, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 1, 2, 2, 1],
    // Urgent dark boss riff
    lead: [
      78, 0, 78, 81, 0, 78, 76, 0, 73, 0, 76, 0, 78, 0, 81, 0,
      74, 0, 74, 78, 0, 74, 73, 0, 69, 0, 73, 0, 74, 0, 78, 0,
      76, 0, 76, 80, 0, 76, 74, 0, 71, 0, 74, 0, 76, 0, 80, 0,
      73, 0, 77, 0, 80, 0, 81, 0, 80, 0, 77, 0, 73, 76, 77, 0,
    ],
    kick:  [1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:   [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    arpOrder: [0, 1, 2, 3, 3, 2, 1, 0, 1, 2, 3, 2, 3, 2, 1, 3],
    style: 'boss',
  },
};

export class SynthBGM {
  constructor(getContext, getOutputBus) {
    this.getContext = getContext;
    this.getOutputBus = getOutputBus;

    this.masterChain = null; // { input, lowpass, comp }
    this.noiseBuffer = null;
    this.activeTrack = null; // { key, timerId, trackGain, nextStepTime, stepIndex, stopping }
  }

  hasTrack(trackKey) {
    return Boolean(TRACK_COMPOSITIONS[trackKey]);
  }

  getActiveKey() {
    return this.activeTrack && !this.activeTrack.stopping ? this.activeTrack.key : null;
  }

  _ensureChain() {
    const ctx = this.getContext();
    const out = this.getOutputBus();
    if (!ctx || !out) return null;

    if (!this.masterChain) {
      // Warm Synthwave conditioning bus: smooth lowpass + gentle glue compressor
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 5400;
      lowpass.Q.value = 0.65;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.01;
      comp.release.value = 0.14;

      lowpass.connect(comp);
      comp.connect(out);
      this.masterChain = { input: lowpass, lowpass, comp };
    }

    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    return { ctx, input: this.masterChain.input };
  }

  /**
   * Starts playing one of the 4 Synthwave tracks with smooth crossfade (~1.0s).
   */
  play(trackKey, { fadeSeconds = 1.0 } = {}) {
    const comp = TRACK_COMPOSITIONS[trackKey];
    if (!comp) return false;

    // Already playing this exact track
    if (this.activeTrack && !this.activeTrack.stopping && this.activeTrack.key === trackKey) {
      return true;
    }

    const chain = this._ensureChain();
    if (!chain) return false;
    const { ctx, input } = chain;

    // Crossfade out any previously playing synth track
    this.stop(fadeSeconds);

    const now = ctx.currentTime;
    const fade = Math.max(0.05, fadeSeconds);

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(1.0, now + fade);
    trackGain.connect(input);

    const stepDuration = 60 / comp.bpm / 4; // 16th-note duration in seconds
    const session = {
      key: trackKey,
      comp,
      stepDuration,
      trackGain,
      nextStepTime: now + 0.04,
      stepIndex: 0,
      stopping: false,
      timerId: null,
    };

    const tick = () => {
      if (session.stopping) return;
      const curCtx = this.getContext();
      if (!curCtx || curCtx.state !== 'running') return;

      // Catch up gracefully if tab was backgrounded
      if (session.nextStepTime < curCtx.currentTime - 0.25) {
        session.nextStepTime = curCtx.currentTime + 0.03;
      }

      while (session.nextStepTime < curCtx.currentTime + SCHEDULE_AHEAD_SEC) {
        this._scheduleStep(curCtx, session, session.stepIndex, session.nextStepTime);
        session.nextStepTime += session.stepDuration;
        session.stepIndex = (session.stepIndex + 1) % comp.stepsPerLoop;
      }
    };

    session.timerId = window.setInterval(tick, LOOKAHEAD_MS);
    tick(); // Prime initial notes immediately

    this.activeTrack = session;
    return true;
  }

  /**
   * Smoothly fades out and stops the active procedural synth track.
   */
  stop(fadeSeconds = 1.0) {
    if (!this.activeTrack) return;
    const session = this.activeTrack;
    this.activeTrack = null;

    const ctx = this.getContext();
    const fade = Math.max(0.05, fadeSeconds);

    if (ctx && session.trackGain) {
      const now = ctx.currentTime;
      session.trackGain.gain.cancelScheduledValues(now);
      session.trackGain.gain.setValueAtTime(Math.max(0.0001, session.trackGain.gain.value), now);
      session.trackGain.gain.linearRampToValueAtTime(0.0001, now + fade);
    }

    // Keep notes gently decaying during fadeout, then stop scheduler & disconnect
    window.setTimeout(() => {
      session.stopping = true;
      if (session.timerId) {
        clearInterval(session.timerId);
        session.timerId = null;
      }
      try {
        session.trackGain.disconnect();
      } catch {
        // already disconnected
      }
    }, Math.ceil((fade + 0.12) * 1000));
  }

  // ===========================================================================
  // Step Scheduler & Warm Synthwave Instrument Voices
  // ===========================================================================

  _scheduleStep(ctx, session, step, time) {
    const { comp, stepDuration, trackGain } = session;
    const barIdx = Math.floor(step / 16) % comp.chords.length;
    const stepInBar = step % 16;
    const chord = comp.chords[barIdx];
    const style = comp.style;

    // 1. Lush Pad Chord triggered at start of each bar (stepInBar === 0)
    if (stepInBar === 0) {
      const barDur = stepDuration * 16;
      const padVol = style === 'hangar' ? 0.085 : style === 'boss' ? 0.048 : 0.055;
      const padCutoff = style === 'hangar' ? 1050 : style === 'boss' ? 1400 : 1350;
      this._playPadChord(ctx, trackGain, chord, time, barDur, padVol, padCutoff);
    }

    // 2. Synth Bassline
    const bassHit = comp.bassRhythm[stepInBar];
    if (bassHit > 0) {
      const rootMidi = comp.bassRoots[barIdx] + (bassHit === 2 ? 12 : 0);
      this._playBassNote(ctx, trackGain, midiToFreq(rootMidi), time, stepDuration, style);
    }

    // 3. Arpeggiator
    const arpDegree = comp.arpOrder[stepInBar];
    if (arpDegree >= 0) {
      const noteMidi = chord[arpDegree % chord.length] + (style === 'boss' ? 12 : 0);
      this._playArpNote(ctx, trackGain, midiToFreq(noteMidi), time, stepDuration, style);
    }

    // 4. Melody / Lead Synth
    const leadMidi = comp.lead[step];
    if (leadMidi > 0) {
      this._playLeadNote(ctx, trackGain, midiToFreq(leadMidi), time, stepDuration, style);
    }

    // 5. Percussion (Kick, Snare, Hi-Hat)
    if (comp.kick[stepInBar]) {
      this._playKick(ctx, trackGain, time, style);
    }
    if (comp.snare[stepInBar]) {
      this._playSnare(ctx, trackGain, time, style);
    }
    if (comp.hat[stepInBar]) {
      this._playHat(ctx, trackGain, time, style, stepInBar % 4 === 2);
    }
  }

  _playPadChord(ctx, dest, midiNotes, time, duration, volume, cutoffHz) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz * 0.7, time);
    filter.frequency.linearRampToValueAtTime(cutoffHz, time + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(cutoffHz * 0.78, time + duration);

    const g = ctx.createGain();
    const perNoteGain = volume / Math.max(1, midiNotes.length);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(perNoteGain * midiNotes.length, time + Math.min(0.45, duration * 0.25));
    g.gain.setValueAtTime(perNoteGain * midiNotes.length * 0.85, time + duration * 0.78);
    g.gain.linearRampToValueAtTime(0.0001, time + duration + 0.12);

    filter.connect(g);
    g.connect(dest);

    for (let i = 0; i < midiNotes.length; i++) {
      const freq = midiToFreq(midiNotes[i]);
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime(i % 2 === 0 ? -5 : 5, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.16);
    }
  }

  _playBassNote(ctx, dest, freq, time, stepDur, style) {
    const isBoss = style === 'boss';
    const isHangar = style === 'hangar';

    const osc = ctx.createOscillator();
    osc.type = isHangar ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = isBoss ? 4.2 : isHangar ? 0.8 : 2.6;
    const peakCut = isBoss ? 1280 : isHangar ? 320 : 860;
    const endCut = isBoss ? 260 : isHangar ? 180 : 210;
    const dur = isHangar ? stepDur * 3.2 : stepDur * 0.88;

    filter.frequency.setValueAtTime(peakCut, time);
    filter.frequency.exponentialRampToValueAtTime(endCut, time + dur);

    const g = ctx.createGain();
    const peakGain = isBoss ? 0.22 : isHangar ? 0.17 : 0.17;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.02);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.04);

    // Warm sub-octave reinforcement for punchy low end
    if (!isHangar) {
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(freq, time);
      sg.gain.setValueAtTime(0.0001, time);
      sg.gain.linearRampToValueAtTime(isBoss ? 0.14 : 0.10, time + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.015);
      sub.connect(sg);
      sg.connect(dest);
      sub.start(time);
      sub.stop(time + dur + 0.03);
    }
  }

  _playArpNote(ctx, dest, freq, time, stepDur, style) {
    const osc = ctx.createOscillator();
    osc.type = style === 'boss' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const cut = style === 'boss' ? 2400 : style === 'title' ? 2900 : 1850;
    filter.frequency.setValueAtTime(cut, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + stepDur * 1.1);

    const g = ctx.createGain();
    const vol = style === 'hangar' ? 0.048 : style === 'boss' ? 0.075 : 0.068;
    const dur = style === 'hangar' ? stepDur * 2.2 : stepDur * 0.92;

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  _playLeadNote(ctx, dest, freq, time, stepDur, style) {
    const isBoss = style === 'boss';
    const isHangar = style === 'hangar';

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = isHangar ? 'sine' : isBoss ? 'sawtooth' : 'triangle';
    osc2.type = isHangar ? 'triangle' : 'square';

    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc2.detune.setValueAtTime(isBoss ? 9 : 6, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = isBoss ? 2.8 : 1.5;
    const dur = isHangar ? stepDur * 3.8 : stepDur * 1.95;

    filter.frequency.setValueAtTime(isBoss ? 2600 : isHangar ? 1900 : 2200, time);
    filter.frequency.exponentialRampToValueAtTime(isHangar ? 750 : 900, time + dur);

    const g = ctx.createGain();
    const vol = isHangar ? 0.068 : isBoss ? 0.105 : 0.092;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + (isHangar ? 0.025 : 0.012));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const mix2 = ctx.createGain();
    mix2.gain.value = isHangar ? 0.35 : 0.28;

    osc1.connect(filter);
    osc2.connect(mix2);
    mix2.connect(filter);
    filter.connect(g);
    g.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.04);
    osc2.stop(time + dur + 0.04);
  }

  _playKick(ctx, dest, time, style) {
    const isHangar = style === 'hangar';
    const isBoss = style === 'boss';

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isBoss ? 148 : isHangar ? 95 : 132, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.11);

    const vol = isHangar ? 0.14 : isBoss ? 0.32 : 0.25;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + (isHangar ? 0.16 : 0.18));

    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.20);
  }

  _playSnare(ctx, dest, time, style) {
    if (!this.noiseBuffer) return;
    const isBoss = style === 'boss';

    // Crisp filtered noise snap (80s synthwave gated snare feel)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isBoss ? 1550 : 1800, time);
    bp.Q.value = 0.9;

    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, time);
    ng.gain.linearRampToValueAtTime(isBoss ? 0.16 : 0.12, time + 0.005);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    src.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    src.start(time, 0, 0.16);

    // Warm snare body tone
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.075);
    bg.gain.setValueAtTime(0.0001, time);
    bg.gain.linearRampToValueAtTime(isBoss ? 0.12 : 0.085, time + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

    body.connect(bg);
    bg.connect(dest);
    body.start(time);
    body.stop(time + 0.10);
  }

  _playHat(ctx, dest, time, style, accent = false) {
    if (!this.noiseBuffer) return;
    const isHangar = style === 'hangar';

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(isHangar ? 4800 : 6200, time);

    const g = ctx.createGain();
    const vol = isHangar ? 0.022 : accent ? 0.055 : 0.032;
    const dur = accent && !isHangar ? 0.065 : 0.038;

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time, Math.random() * 0.25, dur + 0.015);
  }
}
