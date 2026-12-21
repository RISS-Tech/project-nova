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

export const STAGES = Object.freeze({
  1: {
    id: 1,
    hudLabel: 'STAGE 1 // ORBIT',
    shortName: 'ORBIT',
    clearEyebrow: 'MISSION ACCOMPLISHED // STAGE 1 CLEARED',
    clearTitle: 'VOID HARBINGER DESTROYED',
    bonusLabel: 'BOSS BONUS',
    bonusScore: 2500,
    clearCreditsBonus: 200,
    bossWarningTitle: '⚠ WARNING // VOID HARBINGER DETECTED ⚠',
    bossWarningSub: 'CAPITAL-CLASS DREADNOUGHT ENTERING SECTOR • PREPARE FOR ENGAGEMENT',
  },
  2: {
    id: 2,
    hudLabel: 'STAGE 2 // ASTEROID BELT',
    shortName: 'ASTEROID BELT',
    clearEyebrow: 'MISSION ACCOMPLISHED // STAGE 2 CLEARED',
    clearTitle: 'ASTEROID CORE DESTROYED',
    bonusLabel: 'DREADNOUGHT BONUS',
    bonusScore: 4000,
    clearCreditsBonus: 400,
    bossWarningTitle: '⚠ WARNING // DREADNOUGHT APPROACHING ⚠',
    bossWarningSub: 'ASTEROID CORE FORTRESS DETECTED • PREPARE FOR ENGAGEMENT',
  },
  3: {
    id: 3,
    hudLabel: 'STAGE 3 // NOVA CORE',
    shortName: 'NOVA CORE',
    clearEyebrow: 'MISSION ACCOMPLISHED // STAGE 3 CLEARED',
    clearTitle: 'NOVA SOVEREIGN VANQUISHED',
    bonusLabel: 'SOVEREIGN BONUS',
    bonusScore: 6000,
    clearCreditsBonus: 600,
    bossWarningTitle: '⚠ WARNING // NOVA SOVEREIGN DETECTED ⚠',
    bossWarningSub: 'SINGULARITY CITADEL DREADNOUGHT ENTERING SECTOR • ENGAGE WITH CAUTION',
  },
  4: {
    id: 4,
    hudLabel: 'STAGE 4 // CRYO ORBIT',
    shortName: 'CRYO ORBIT',
    clearEyebrow: 'MISSION ACCOMPLISHED // STAGE 4 CLEARED',
    clearTitle: 'CRYO LEVIATHAN SHATTERED',
    bonusLabel: 'LEVIATHAN BONUS',
    bonusScore: 8000,
    clearCreditsBonus: 800,
    bossWarningTitle: '⚠ WARNING // CRYO LEVIATHAN DETECTED ⚠',
    bossWarningSub: 'GLACIAL DREADNOUGHT EMERGING FROM ICE RING • SUB-ZERO ENGAGEMENT',
  },
  5: {
    id: 5,
    hudLabel: 'STAGE 5 // DYSON REACTOR',
    shortName: 'DYSON REACTOR',
    clearEyebrow: 'GRAND FINALE COMPLETE // ALL 5 SECTORS LIBERATED',
    clearTitle: 'DYSON CORE ANNIHILATED',
    bonusLabel: 'DYSON FINALE BONUS',
    bonusScore: 12000,
    clearCreditsBonus: 1200,
    bossWarningTitle: '⚠ FINAL WARNING // DYSON CORE AWAKENING ⚠',
    bossWarningSub: 'SOLAR MEGASTRUCTURE REACTOR ONLINE • GRAND FINALE ENGAGEMENT',
  },
});

function clampStage(value) {
  const n = Math.floor(Number(value));
  if (n >= 5) return 5;
  if (n === 4) return 4;
  if (n === 3) return 3;
  return n === 2 ? 2 : 1;
}

export const SHIP_CLASSES = Object.freeze({
  VELOCITY: {
    id: 'VELOCITY',
    code: 'CLASS 01',
    name: 'VELOCITY',
    role: 'SPEED / INTERCEPTOR',
    weaponLabel: 'TWIN NOVA LASERS',
    tagline: 'Hyper-agile twin-engine starfighter engineered for precision evasion & rapid-fire overdrive.',
    unlocked: true,
    accentHex: '#00d2ff',
    accentInt: 0x00d2ff,
    secondaryHex: '#f5b942',
    baseStats: Object.freeze({
      baseHp: 105,
      baseDamage: 15,
      fireInterval: 0.14,
      moveSpeedMult: 1.0,
      hasMissiles: false,
      missileDamage: 0,
      missileInterval: 0,
      hasRailgun: false,
      railgunDamage: 0,
      railgunInterval: 0,
      hasPhaseShift: false,
      phaseDuration: 0,
      phaseCooldown: 0,
      phaseSpeedMult: 1.0,
    }),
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
    role: 'HEAVY GUNSHIP / VANGUARD',
    weaponLabel: 'HEAVY CANNONS + MISSILES',
    tagline: 'Armored heavy gunship equipped with twin heavy plasma cannons, triple thrusters & auto-homing micro-missiles.',
    unlocked: true,
    accentHex: '#ff5733',
    accentInt: 0xff5733,
    secondaryHex: '#ffb300',
    baseStats: Object.freeze({
      baseHp: 160,
      baseDamage: 24,
      fireInterval: 0.24,
      moveSpeedMult: 0.84,
      hasMissiles: true,
      missileDamage: 35,
      missileInterval: 1.8,
      hasRailgun: false,
      railgunDamage: 0,
      railgunInterval: 0,
      hasPhaseShift: false,
      phaseDuration: 0,
      phaseCooldown: 0,
      phaseSpeedMult: 1.0,
    }),
    stats: {
      SPEED: 52,
      ARMOR: 98,
      FIREPOWER: 94,
      TECH: 66,
    },
    abilities: ['HEAVY PLASMA', 'HOMING MISSILES', 'GUARDIAN CORE', 'FORTRESS HULL'],
  },
  PHANTOM: {
    id: 'PHANTOM',
    code: 'CLASS 03',
    name: 'PHANTOM',
    role: 'STEALTH / SNIPER',
    weaponLabel: 'RAILGUN + PHASE SHIFT',
    tagline: 'Ultra-agile faceted stealth sniper armed with high-velocity needles, piercing railgun lance & phase-shift cloak.',
    unlocked: true,
    accentHex: '#c84bff',
    accentInt: 0xc84bff,
    secondaryHex: '#e080ff',
    baseStats: Object.freeze({
      baseHp: 85,
      baseDamage: 16,
      fireInterval: 0.18,
      moveSpeedMult: 1.18,
      hasMissiles: false,
      missileDamage: 0,
      missileInterval: 0,
      hasRailgun: true,
      railgunDamage: 68,
      railgunInterval: 1.5,
      hasPhaseShift: true,
      phaseDuration: 1.15,
      phaseCooldown: 5.4,
      phaseSpeedMult: 1.35,
    }),
    stats: {
      SPEED: 99,
      ARMOR: 40,
      FIREPOWER: 92,
      TECH: 98,
    },
    abilities: ['PIERCING RAILGUN', 'PHASE SHIFT', 'STEALTH CHASSIS', 'HIGH-VEL NEEDLES'],
  },
});

export const UPGRADE_CONFIG = Object.freeze({
  maxLevel: 3,
  costs: Object.freeze([0, 300, 700]), // LV.1->2: 300 CR | LV.2->3: 700 CR
  stats: Object.freeze({
    hull: Object.freeze({
      key: 'hull',
      label: 'HULL ARMOR',
      unit: 'HP',
      multipliers: Object.freeze([1.0, 1.25, 1.5]), // VELOCITY: 100/125/150 | TITAN: 160/200/240
      values: Object.freeze([100, 125, 150]),
    }),
    weapon: Object.freeze({
      key: 'weapon',
      label: 'WEAPON OUTPUT',
      unit: 'DMG',
      multipliers: Object.freeze([1.0, 1.2667, 1.6]), // VELOCITY: 15/19/24 | TITAN: 24/30/38
      missileMultipliers: Object.freeze([1.0, 1.15, 1.3]), // TITAN Missiles: 35/40/46
      values: Object.freeze([15, 19, 24]),
    }),
    thruster: Object.freeze({
      key: 'thruster',
      label: 'THRUSTER DRIVE',
      unit: 'x',
      multipliers: Object.freeze([1.0, 1.15, 1.3]), // VELOCITY: 1.00/1.15/1.30x | TITAN: 0.78/0.90/1.01x
      values: Object.freeze([1.0, 1.15, 1.3]),
    }),
  }),
});

const AUDIO_STORAGE_KEY = 'project_nova_audio_enabled';
const MUSIC_VOL_STORAGE_KEY = 'project_nova_music_volume';
const FX_VOL_STORAGE_KEY = 'project_nova_fx_volume';
const PROGRESSION_STORAGE_KEY = 'project_nova_progression_v1';

function loadSavedProgression() {
  const defaults = {
    credits: 0,
    highScore: 0,
    stage1Cleared: false,
    stage2Cleared: false,
    stage3Cleared: false,
    stage4Cleared: false,
    stage5Cleared: false,
    stage2Unlocked: false,
    stage3Unlocked: false,
    stage4Unlocked: false,
    stage5Unlocked: false,
    upgrades: { hull: 1, weapon: 1, thruster: 1 },
  };
  try {
    const raw = window.localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const clampLv = (v) => {
      const n = Math.floor(Number(v));
      if (!Number.isFinite(n)) return 1;
      return Math.max(1, Math.min(UPGRADE_CONFIG.maxLevel, n));
    };
    const stage1Cleared = Boolean(parsed.stage1Cleared);
    const stage2Cleared = Boolean(parsed.stage2Cleared);
    const stage3Cleared = Boolean(parsed.stage3Cleared);
    const stage4Cleared = Boolean(parsed.stage4Cleared);
    const stage5Cleared = Boolean(parsed.stage5Cleared);
    return {
      credits: Math.max(0, Math.floor(Number(parsed.credits) || 0)),
      highScore: Math.max(0, Math.floor(Number(parsed.highScore) || 0)),
      stage1Cleared,
      stage2Cleared,
      stage3Cleared,
      stage4Cleared,
      stage5Cleared,
      stage2Unlocked: Boolean(parsed.stage2Unlocked || stage1Cleared || stage2Cleared || stage3Cleared || stage4Cleared || stage5Cleared),
      stage3Unlocked: Boolean(parsed.stage3Unlocked || stage2Cleared || stage3Cleared || stage4Cleared || stage5Cleared),
      stage4Unlocked: Boolean(parsed.stage4Unlocked || stage3Cleared || stage4Cleared || stage5Cleared),
      stage5Unlocked: Boolean(parsed.stage5Unlocked || stage4Cleared || stage5Cleared),
      upgrades: {
        hull: clampLv(parsed.upgrades?.hull),
        weapon: clampLv(parsed.upgrades?.weapon),
        thruster: clampLv(parsed.upgrades?.thruster),
      },
    };
  } catch {
    return defaults;
  }
}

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

    // Persistent Hangar Progression (Credits, High Score, Stage 1–5 Trophies & Unlocks, Ship Upgrades)
    const prog = loadSavedProgression();
    this.credits = prog.credits;
    this.highScore = prog.highScore;
    this.stage1Cleared = prog.stage1Cleared;
    this.stage2Cleared = prog.stage2Cleared;
    this.stage3Cleared = prog.stage3Cleared;
    this.stage4Cleared = prog.stage4Cleared;
    this.stage5Cleared = prog.stage5Cleared;
    this.stage2Unlocked = prog.stage2Unlocked;
    this.stage3Unlocked = prog.stage3Unlocked;
    this.stage4Unlocked = prog.stage4Unlocked;
    this.stage5Unlocked = prog.stage5Unlocked;
    this.selectedStage = 1;
    this.currentStage = 1;
    this.upgrades = prog.upgrades;
    this.lastRunRewards = {
      creditsEarned: 0,
      baseCredits: 0,
      clearBonus: 0,
      isNewHighScore: false,
      score: 0,
      isStageClear: false,
    };

    const effective = this.getEffectiveStats();
    this.hullHp = effective.maxHp;
    this.hullMaxHp = effective.maxHp;
    this.score = 0;
    this.enemiesDestroyed = 0;
    this.waveNumber = 1;
    this.autoFire = false;
    this.bossWarning = false;
    this.bossWarningTitle = STAGES[1].bossWarningTitle;
    this.bossWarningSub = STAGES[1].bossWarningSub;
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
    this.phaseShift = {
      available: false,
      active: false,
      activeTime: 0,
      activeMax: 1.1,
      cooldown: 0,
      cooldownMax: 6.0,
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
    const meta = SHIP_CLASSES[this.selectedShip];
    if (this.screen !== SCREENS.READY || !meta || !meta.unlocked) return;
    this.launchConfirmed = true;
    this.emit('launchConfirmed', { shipId: this.selectedShip, meta });
  }

  enterGameplay({ stage = null, preserveScore = false } = {}) {
    if (stage !== null) {
      this.currentStage = clampStage(stage);
    }
    const stats = this.getEffectiveStats();
    this.hullMaxHp = stats.maxHp;
    this.hullHp = stats.maxHp;
    if (!preserveScore) {
      this.score = 0;
      this.enemiesDestroyed = 0;
    }
    this.waveNumber = 1;
    this.bossWarning = false;
    this.bossActive = false;
    this.bossHp = 0;
    this.bossPhase = 1;
    this.lastRunRewards = {
      creditsEarned: 0,
      baseCredits: 0,
      clearBonus: 0,
      isNewHighScore: false,
      score: 0,
      isStageClear: false,
    };
    this.buffs = {
      shieldHits: 0,
      shieldTime: 0,
      shieldMaxTime: 10,
      spreadTime: 0,
      spreadMaxTime: 10,
    };
    this.phaseShift = {
      available: Boolean(stats.hasPhaseShift),
      active: false,
      activeTime: 0,
      activeMax: stats.phaseDuration || 1.1,
      cooldown: 0,
      cooldownMax: stats.phaseCooldown || 6.0,
    };
    this.setScreen(SCREENS.GAMEPLAY);
    this._emitGameplayStats();
    this._emitBossChange();
    this._emitBuffsChange();
    this._emitPhaseShiftChange();
  }

  selectStage(stageNumber = 1) {
    const target = clampStage(stageNumber);
    if (target === 2 && !(this.stage1Cleared || this.stage2Unlocked)) {
      return { ok: false, reason: 'LOCKED' };
    }
    if (target === 3 && !(this.stage2Cleared || this.stage3Unlocked)) {
      return { ok: false, reason: 'LOCKED' };
    }
    if (target === 4 && !(this.stage3Cleared || this.stage4Unlocked)) {
      return { ok: false, reason: 'LOCKED' };
    }
    if (target === 5 && !(this.stage4Cleared || this.stage5Unlocked)) {
      return { ok: false, reason: 'LOCKED' };
    }
    this.selectedStage = target;
    this.emit('stageSelected', { selectedStage: target });
    return { ok: true, selectedStage: target };
  }

  startStage(stageNumber = 1, { preserveScore = false } = {}) {
    const target = clampStage(stageNumber);
    this.currentStage = target;
    this.enterGameplay({ stage: target, preserveScore });
    return target;
  }

  nextStage() {
    const next = Math.min(5, (this.currentStage || 1) + 1);
    return this.startStage(next, { preserveScore: true });
  }

  returnToHangar() {
    this.launchConfirmed = false;
    const activeMeta = SHIP_CLASSES[this.selectedShip];
    if (!activeMeta || !activeMeta.unlocked) {
      this.selectedShip = 'VELOCITY';
    }
    this.assemblyProgress = 100;
    this.bossWarning = false;
    this.bossActive = false;
    this.buffs.shieldHits = 0;
    this.buffs.shieldTime = 0;
    this.buffs.spreadTime = 0;
    this.phaseShift.available = false;
    this.phaseShift.active = false;
    this.phaseShift.activeTime = 0;
    this.phaseShift.cooldown = 0;
    this.setScreen(SCREENS.READY);
    this._emitBossChange();
    this._emitBuffsChange();
    this._emitPhaseShiftChange();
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

  setBossWarning(active, { title = null, sub = null } = {}) {
    this.bossWarning = Boolean(active);
    const stageMeta = STAGES[this.currentStage] || STAGES[1];
    this.bossWarningTitle = title || stageMeta.bossWarningTitle;
    this.bossWarningSub = sub || stageMeta.bossWarningSub;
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

  triggerStageClear(bonusScore = null) {
    if (this.screen !== SCREENS.GAMEPLAY) return;
    const stageMeta = STAGES[this.currentStage] || STAGES[1];
    const resolvedBonus =
      typeof bonusScore === 'number' ? bonusScore : stageMeta.bonusScore;
    this.score = Math.max(0, this.score + Math.floor(resolvedBonus));
    if (this.currentStage >= 1 && this.currentStage <= 5) {
      this.enemiesDestroyed += 1;
    }
    this.bossWarning = false;
    this.bossActive = false;
    this.bossHp = 0;
    const rewards = this.awardRunRewards(this.score, true);
    this._emitGameplayStats();
    this._emitBossChange();
    this.setScreen(SCREENS.STAGE_CLEAR);
    this.emit('stageClear', {
      currentStage: this.currentStage,
      score: this.score,
      enemiesDestroyed: this.enemiesDestroyed,
      waveNumber: this.waveNumber,
      bonusScore: resolvedBonus,
      rewards,
    });
  }

  _emitBossChange() {
    this.emit('bossChange', {
      warning: this.bossWarning,
      warningTitle: this.bossWarningTitle,
      warningSub: this.bossWarningSub,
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
      const rewards = this.awardRunRewards(this.score, false);
      this.setScreen(SCREENS.GAME_OVER);
      this.emit('gameOver', {
        score: this.score,
        enemiesDestroyed: this.enemiesDestroyed,
        waveNumber: this.waveNumber,
        rewards,
      });
    }
    return this.hullHp;
  }

  // ===========================================================================
  // Hangar Progression: Effective Ship Stats, Run Rewards & Persistent Upgrades
  // ===========================================================================

  getEffectiveStats(shipId = null) {
    const targetId =
      shipId && SHIP_CLASSES[shipId]
        ? shipId
        : this.selectedShip && SHIP_CLASSES[this.selectedShip]?.unlocked
          ? this.selectedShip
          : 'VELOCITY';
    const shipMeta = SHIP_CLASSES[targetId] || SHIP_CLASSES.VELOCITY;
    const base = shipMeta.baseStats;

    const hullLv = this.upgrades?.hull ?? 1;
    const weaponLv = this.upgrades?.weapon ?? 1;
    const thrusterLv = this.upgrades?.thruster ?? 1;

    const hullMult = UPGRADE_CONFIG.stats.hull.multipliers[hullLv - 1] ?? 1.0;
    const weaponMult = UPGRADE_CONFIG.stats.weapon.multipliers[weaponLv - 1] ?? 1.0;
    const missileMult = UPGRADE_CONFIG.stats.weapon.missileMultipliers[weaponLv - 1] ?? 1.0;
    const thrusterUpgradeMult = UPGRADE_CONFIG.stats.thruster.multipliers[thrusterLv - 1] ?? 1.0;

    return {
      shipId: targetId,
      hullLevel: hullLv,
      weaponLevel: weaponLv,
      thrusterLevel: thrusterLv,
      maxHp: Math.round(base.baseHp * hullMult),
      laserDamage: Math.round(base.baseDamage * weaponMult),
      fireInterval: base.fireInterval,
      thrusterMult: Number((base.moveSpeedMult * thrusterUpgradeMult).toFixed(2)),
      baseMoveSpeedMult: base.moveSpeedMult,
      hasMissiles: Boolean(base.hasMissiles),
      missileDamage: base.hasMissiles ? Math.round(base.missileDamage * missileMult) : 0,
      missileInterval: base.missileInterval || 0,
      hasRailgun: Boolean(base.hasRailgun),
      railgunDamage: base.hasRailgun ? Math.round(base.railgunDamage * missileMult) : 0,
      railgunInterval: base.railgunInterval || 0,
      hasPhaseShift: Boolean(base.hasPhaseShift),
      phaseDuration: base.phaseDuration || 0,
      phaseCooldown: base.phaseCooldown || 0,
      phaseSpeedMult: base.phaseSpeedMult || 1.0,
    };
  }

  getUpgradeCost(statKey) {
    if (!UPGRADE_CONFIG.stats[statKey]) return null;
    const lv = this.upgrades[statKey] ?? 1;
    if (lv >= UPGRADE_CONFIG.maxLevel) return null;
    return UPGRADE_CONFIG.costs[lv];
  }

  upgradeStat(statKey) {
    const cost = this.getUpgradeCost(statKey);
    if (cost === null || this.credits < cost) {
      return { ok: false, reason: cost === null ? 'MAXED' : 'INSUFFICIENT_CREDITS' };
    }
    this.credits -= cost;
    this.upgrades[statKey] = (this.upgrades[statKey] ?? 1) + 1;
    const stats = this.getEffectiveStats();
    this.hullMaxHp = stats.maxHp;
    this._saveProgression();
    this._emitProgressionChange();
    this.emit('shipUpgraded', {
      statKey,
      level: this.upgrades[statKey],
      cost,
      credits: this.credits,
      effectiveStats: stats,
    });
    return { ok: true, statKey, level: this.upgrades[statKey], credits: this.credits };
  }

  awardRunRewards(score, isStageClear = false) {
    const cleanScore = Math.max(0, Math.floor(score || 0));
    const baseCredits = Math.floor(cleanScore / 10);
    const stageMeta = STAGES[this.currentStage] || STAGES[1];
    const clearBonus = isStageClear ? (stageMeta.clearCreditsBonus ?? 200) : 0;
    const creditsEarned = baseCredits + clearBonus;
    const isNewHighScore = cleanScore > this.highScore && cleanScore > 0;

    this.credits += creditsEarned;
    if (cleanScore > this.highScore) {
      this.highScore = cleanScore;
    }
    if (isStageClear && this.currentStage === 1) {
      this.stage1Cleared = true;
      this.stage2Unlocked = true;
    }
    if (isStageClear && this.currentStage === 2) {
      this.stage2Cleared = true;
      this.stage2Unlocked = true;
      this.stage3Unlocked = true;
    }
    if (isStageClear && this.currentStage === 3) {
      this.stage3Cleared = true;
      this.stage4Unlocked = true;
      this.stage3Unlocked = true;
      this.stage2Unlocked = true;
    }
    if (isStageClear && this.currentStage === 4) {
      this.stage4Cleared = true;
      this.stage5Unlocked = true;
      this.stage4Unlocked = true;
      this.stage3Unlocked = true;
      this.stage2Unlocked = true;
    }
    if (isStageClear && this.currentStage === 5) {
      this.stage5Cleared = true;
      this.stage5Unlocked = true;
      this.stage4Unlocked = true;
      this.stage3Unlocked = true;
      this.stage2Unlocked = true;
    }

    this.lastRunRewards = {
      creditsEarned,
      baseCredits,
      clearBonus,
      isNewHighScore,
      score: cleanScore,
      isStageClear: Boolean(isStageClear),
    };

    this._saveProgression();
    this._emitProgressionChange();
    return this.lastRunRewards;
  }

  _saveProgression() {
    try {
      window.localStorage.setItem(
        PROGRESSION_STORAGE_KEY,
        JSON.stringify({
          credits: this.credits,
          highScore: this.highScore,
          stage1Cleared: this.stage1Cleared,
          stage2Cleared: this.stage2Cleared,
          stage3Cleared: this.stage3Cleared,
          stage4Cleared: this.stage4Cleared,
          stage5Cleared: this.stage5Cleared,
          stage2Unlocked: this.stage2Unlocked,
          stage3Unlocked: this.stage3Unlocked,
          stage4Unlocked: this.stage4Unlocked,
          stage5Unlocked: this.stage5Unlocked,
          upgrades: this.upgrades,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  _emitProgressionChange() {
    this.emit('progressionChange', {
      credits: this.credits,
      highScore: this.highScore,
      stage1Cleared: this.stage1Cleared,
      stage2Cleared: this.stage2Cleared,
      stage3Cleared: this.stage3Cleared,
      stage4Cleared: this.stage4Cleared,
      stage5Cleared: this.stage5Cleared,
      stage2Unlocked: this.stage2Unlocked,
      stage3Unlocked: this.stage3Unlocked,
      stage4Unlocked: this.stage4Unlocked,
      stage5Unlocked: this.stage5Unlocked,
      upgrades: { ...this.upgrades },
      effectiveStats: this.getEffectiveStats(),
    });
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

  setPhaseShiftState(partial = {}) {
    if (typeof partial.available === 'boolean') this.phaseShift.available = partial.available;
    if (typeof partial.active === 'boolean') this.phaseShift.active = partial.active;
    if (typeof partial.activeTime === 'number') this.phaseShift.activeTime = Math.max(0, partial.activeTime);
    if (typeof partial.activeMax === 'number') this.phaseShift.activeMax = Math.max(0.1, partial.activeMax);
    if (typeof partial.cooldown === 'number') this.phaseShift.cooldown = Math.max(0, partial.cooldown);
    if (typeof partial.cooldownMax === 'number') this.phaseShift.cooldownMax = Math.max(0.1, partial.cooldownMax);
    this._emitPhaseShiftChange();
  }

  emitPickupToast(type, text) {
    this.emit('pickupToast', { type, text });
  }

  _emitBuffsChange() {
    this.emit('buffsChange', { ...this.buffs });
  }

  _emitPhaseShiftChange() {
    this.emit('phaseShiftChange', { ...this.phaseShift });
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
      currentStage: this.currentStage,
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
    this.selectedStage = 1;
    this.currentStage = 1;
    this.assemblyProgress = 0;
    this.launchConfirmed = false;
    this.bossWarning = false;
    this.bossActive = false;
    this.setScreen(SCREENS.TITLE);
    this._emitBossChange();
    this.emit('resetToTitle', {});
  }
}
