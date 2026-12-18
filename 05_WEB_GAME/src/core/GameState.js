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

function loadSavedAudioEnabled() {
  try {
    const saved = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (saved === null) return true;
    return saved !== 'false';
  } catch {
    return true;
  }
}

export class GameState {
  constructor() {
    this.screen = SCREENS.TITLE;
    this.selectedShip = null;
    this.assemblyProgress = 0; // 0..100
    this.launchConfirmed = false;
    this.audioEnabled = loadSavedAudioEnabled();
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

  resetToTitle() {
    this.selectedShip = null;
    this.assemblyProgress = 0;
    this.launchConfirmed = false;
    this.setScreen(SCREENS.TITLE);
    this.emit('resetToTitle', {});
  }
}
