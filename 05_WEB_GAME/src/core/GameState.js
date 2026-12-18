/**
 * GameState.js
 * Central reactive state machine for PROJECT NOVA (Milestone 1).
 * Screens: TITLE -> FLY_THROUGH -> HANGAR -> ASSEMBLING -> READY
 */

export const SCREENS = Object.freeze({
  TITLE: 'TITLE',
  FLY_THROUGH: 'FLY_THROUGH',
  HANGAR: 'HANGAR',
  ASSEMBLING: 'ASSEMBLING',
  READY: 'READY',
  GAMEPLAY: 'GAMEPLAY',
  GAME_OVER: 'GAME_OVER',
  STAGE_CLEAR: 'STAGE_CLEAR',
});

export const SHIP_CLASSES = Object.freeze({
  VELOCITY: {
    id: 'VELOCITY',
    code: 'CLASS 01',
    name: 'VELOCITY',
    role: 'SPEED / INTERCEPTOR',
    tagline: 'Hyper-agile twin-engine starfighter engineered for precision evasion & chain overdrive.',
    unlocked: true,
    accentHex: '#00d2ff',
    accentInt: 0x00d2ff,
    secondaryHex: '#f5b942',
    stats: {
      SPEED: 96,
      ARMOR: 54,
      FIREPOWER: 78,
      TECH: 72,
    },
    abilities: ['DASH DRIVE', 'AFTERIMAGE', 'CHAIN BOOST', 'NOVA RUSH'],
  },
  TITAN: {
    id: 'TITAN',
    code: 'CLASS 02',
    name: 'TITAN',
    role: 'HEAVY ARMOR / VANGUARD',
    tagline: 'Heavily armored dreadnought frame with frontal barrier matrices and quad siege thrusters.',
    unlocked: false,
    accentHex: '#ff3b3b',
    accentInt: 0xff3b3b,
    secondaryHex: '#ff7a45',
    stats: {
      SPEED: 52,
      ARMOR: 98,
      FIREPOWER: 92,
      TECH: 60,
    },
    abilities: ['ENERGY SHIELD', 'REFLECT FIELD', 'GUARDIAN CORE', 'FORTRESS MODE'],
  },
  PHANTOM: {
    id: 'PHANTOM',
    code: 'CLASS 03',
    name: 'PHANTOM',
    role: 'STEALTH / TACTICAL TECH',
    tagline: 'Forward-swept stealth interceptor featuring phase-warp drives and holographic decoy arrays.',
    unlocked: false,
    accentHex: '#b44cff',
    accentInt: 0xb44cff,
    secondaryHex: '#e879f9',
    stats: {
      SPEED: 84,
      ARMOR: 58,
      FIREPOWER: 74,
      TECH: 98,
    },
    abilities: ['ENERGY LINK', 'GRAVITY FIELD', 'ECHO CLONE', 'DIMENSION SHIFT'],
  },
});

const AUDIO_STORAGE_KEY = 'project_nova_audio_enabled';
const MUSIC_VOL_STORAGE_KEY = 'project_nova_music_volume';
const FX_VOL_STORAGE_KEY = 'project_nova_fx_volume';

function loadSavedAudioEnabled() {
  try {
    const saved = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (saved === null) return true;
    return saved !== 'false';
  } catch {
    return true;
  }
}

function loadSavedVolume(key, fallback) {
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === null) return fallback;
    const num = Number(saved);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(1, num));
  } catch {
    return fallback;
  }
}

export class GameState {
  constructor() {
    this.screen = SCREENS.TITLE;
    this.selectedShip = null;
    this.assemblyProgress = 0; // 0..100
    this.launchConfirmed = false;
    this.audioEnabled = loadSavedAudioEnabled();
    this.musicVolume = loadSavedVolume(MUSIC_VOL_STORAGE_KEY, 0.7);
    this.fxVolume = loadSavedVolume(FX_VOL_STORAGE_KEY, 0.8);
    this.hullHp = 100;
    this.hullMaxHp = 100;
    this.score = 0;
    this.enemiesDestroyed = 0;
    this.waveNumber = 1;
    this.autoFire = false;
    this.bossWarning = false;
    this.bossActive = false;
    this.bossName = 'VOID HARBINGER';
    this.bossHp = 0;
    this.bossMaxHp = 2800;
    this.bossPhase = 1;
    this.buffs = {
      shieldHits: 0,
      shieldTime: 0,
      shieldMaxTime: 10,
      spreadTime: 0,
      spreadMaxTime: 10,
    };
    this._listeners = new Map();
  }

  on(event, callback) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    const set = this._listeners.get(event);
    if (set) set.delete(callback);
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      cb(payload);
    }
  }

  setScreen(nextScreen) {
    if (this.screen === nextScreen) return;
    const prevScreen = this.screen;
    this.screen = nextScreen;
    this.launchConfirmed = false;
    this.emit('screenChange', { prevScreen, screen: nextScreen });
  }

  selectShip(shipId) {
    const shipMeta = SHIP_CLASSES[shipId];
    if (!shipMeta) return;

    this.selectedShip = shipId;
    this.launchConfirmed = false;

    if (shipMeta.unlocked) {
      this.assemblyProgress = 0;
      this.setScreen(SCREENS.ASSEMBLING);
      this.emit('shipSelected', { shipId, meta: shipMeta, triggerAssembly: true });
    } else {
      this.assemblyProgress = 0;
      this.setScreen(SCREENS.HANGAR);
      this.emit('shipSelected', { shipId, meta: shipMeta, triggerAssembly: false });
    }
  }

  setAssemblyProgress(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    this.assemblyProgress = clamped;
    this.emit('assemblyProgress', { progress: clamped });
    if (clamped >= 100 && this.screen === SCREENS.ASSEMBLING) {
      this.setScreen(SCREENS.READY);
    }
  }

  confirmLaunch() {
    if (this.screen !== SCREENS.READY || this.selectedShip !== 'VELOCITY') return;
    this.launchConfirmed = true;
    this.emit('launchConfirmed', { shipId: this.selectedShip });
  }

  enterGameplay() {
    this.hullHp = this.hullMaxHp;
    this.score = 0;
    this.enemiesDestroyed = 0;
    this.waveNumber = 1;
    this.bossWarning = false;
    this.bossActive = false;
    this.bossHp = 0;
    this.bossPhase = 1;
    this.buffs = {
      shieldHits: 0,
      shieldTime: 0,
      shieldMaxTime: 10,
      spreadTime: 0,
      spreadMaxTime: 10,
    };
    this.setScreen(SCREENS.GAMEPLAY);
    this._emitGameplayStats();
    this._emitBossChange();
    this._emitBuffsChange();
  }

  returnToHangar() {
    this.launchConfirmed = false;
    this.selectedShip = 'VELOCITY';
    this.assemblyProgress = 100;
    this.bossWarning = false;
    this.bossActive = false;
    this.buffs.shieldHits = 0;
    this.buffs.shieldTime = 0;
    this.buffs.spreadTime = 0;
    this.setScreen(SCREENS.READY);
    this._emitBossChange();
    this._emitBuffsChange();
  }

  toggleAutoFire() {
    this.autoFire = !this.autoFire;
    this._emitGameplayStats();
    return this.autoFire;
  }

  addScore(points, destroyedDelta = 0) {
    if (this.screen !== SCREENS.GAMEPLAY) return;
    this.score = Math.max(0, this.score + Math.floor(points));
    this.enemiesDestroyed += destroyedDelta;
    this._emitGameplayStats();
  }

  setWaveNumber(wave) {
    if (this.waveNumber === wave) return;
    this.waveNumber = wave;
    this._emitGameplayStats();
  }

  setBossWarning(active) {
    this.bossWarning = Boolean(active);
    this._emitBossChange();
  }

  setBossStatus({ active, hp, maxHp, phase, name } = {}) {
    if (typeof active === 'boolean') this.bossActive = active;
    if (typeof hp === 'number') this.bossHp = Math.max(0, Math.round(hp));
    if (typeof maxHp === 'number') this.bossMaxHp = Math.max(1, Math.round(maxHp));
    if (typeof phase === 'number') this.bossPhase = phase;
    if (typeof name === 'string') this.bossName = name;
    this._emitBossChange();
  }

  triggerStageClear(bonusScore = 2500) {
    if (this.screen !== SCREENS.GAMEPLAY) return;
    this.score = Math.max(0, this.score + Math.floor(bonusScore));
    this.enemiesDestroyed += 1;
    this.bossWarning = false;
    this.bossActive = false;
    this.bossHp = 0;
    this._emitGameplayStats();
    this._emitBossChange();
    this.setScreen(SCREENS.STAGE_CLEAR);
    this.emit('stageClear', {
      score: this.score,
      enemiesDestroyed: this.enemiesDestroyed,
      waveNumber: this.waveNumber,
      bonusScore,
    });
  }

  _emitBossChange() {
    this.emit('bossChange', {
      warning: this.bossWarning,
      active: this.bossActive,
      name: this.bossName,
      hp: this.bossHp,
      maxHp: this.bossMaxHp,
      phase: this.bossPhase,
    });
  }

  damagePlayer(amount) {
    if (this.screen !== SCREENS.GAMEPLAY) return this.hullHp;
    this.hullHp = Math.max(0, Math.round(this.hullHp - amount));
    this._emitGameplayStats();
    if (this.hullHp <= 0) {
      this.setScreen(SCREENS.GAME_OVER);
      this.emit('gameOver', {
        score: this.score,
        enemiesDestroyed: this.enemiesDestroyed,
        waveNumber: this.waveNumber,
      });
    }
    return this.hullHp;
  }

  healPlayer(amount) {
    if (this.screen !== SCREENS.GAMEPLAY) return this.hullHp;
    this.hullHp = Math.min(this.hullMaxHp, Math.round(this.hullHp + amount));
    this._emitGameplayStats();
    return this.hullHp;
  }

  setBuffs({ shieldHits = 0, shieldTime = 0, spreadTime = 0 } = {}) {
    this.buffs.shieldHits = Math.max(0, shieldHits);
    this.buffs.shieldTime = Math.max(0, shieldTime);
    this.buffs.spreadTime = Math.max(0, spreadTime);
    this._emitBuffsChange();
  }

  emitPickupToast(type, text) {
    this.emit('pickupToast', { type, text });
  }

  _emitBuffsChange() {
    this.emit('buffsChange', { ...this.buffs });
  }

  setGameplayStats({ hullHp, score } = {}) {
    if (typeof hullHp === 'number') {
      this.hullHp = Math.max(0, Math.min(this.hullMaxHp, hullHp));
    }
    if (typeof score === 'number') {
      this.score = Math.max(0, Math.floor(score));
    }
    this._emitGameplayStats();
  }

  _emitGameplayStats() {
    this.emit('gameplayStatsChange', {
      hullHp: this.hullHp,
      hullMaxHp: this.hullMaxHp,
      score: this.score,
      enemiesDestroyed: this.enemiesDestroyed,
      waveNumber: this.waveNumber,
      autoFire: this.autoFire,
    });
  }

  setAudioEnabled(enabled) {
    const next = Boolean(enabled);
    if (this.audioEnabled === next) return;
    this.audioEnabled = next;
    try {
      window.localStorage.setItem(AUDIO_STORAGE_KEY, String(next));
    } catch {
      // ignore storage quota / private mode errors
    }
    this.emit('audioChange', { enabled: next });
  }

  toggleAudio() {
    this.setAudioEnabled(!this.audioEnabled);
    return this.audioEnabled;
  }

  setMusicVolume(val) {
    const next = Math.max(0, Math.min(1, Number(val)));
    if (!Number.isFinite(next)) return;
    this.musicVolume = next;
    try {
      window.localStorage.setItem(MUSIC_VOL_STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
    this.emit('volumeChange', {
      musicVolume: this.musicVolume,
      fxVolume: this.fxVolume,
    });
  }

  setFxVolume(val) {
    const next = Math.max(0, Math.min(1, Number(val)));
    if (!Number.isFinite(next)) return;
    this.fxVolume = next;
    try {
      window.localStorage.setItem(FX_VOL_STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
    this.emit('volumeChange', {
      musicVolume: this.musicVolume,
      fxVolume: this.fxVolume,
    });
  }

  resetToTitle() {
    this.selectedShip = null;
    this.assemblyProgress = 0;
    this.launchConfirmed = false;
    this.bossWarning = false;
    this.bossActive = false;
    this.setScreen(SCREENS.TITLE);
    this._emitBossChange();
    this.emit('resetToTitle', {});
  }
}
