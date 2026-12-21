/**
 * GameplayScene.js
 * Stage 1 Horizontal 2.5D Side-Scrolling Space Shooter:
 *  - Phase 1: 2.5D Side-Top Perspective (+X Forward), Ship_Velocity.glb v2 (Landing_Gear hidden,
 *    centered on FX_Core), Keyboard + Mouse/Touch controls, dynamic Banking/Pitch,
 *    Object-Pooled Nova Cyan twin lasers from Muzzle_Primary_L & Muzzle_Primary_R, Parallax Space.
 *  - Phase 2: Choreographed Enemy Wave Spawner (ScoutDrone, StrikerGunship, MountedTurret),
 *    Object-Pooled Enemy Plasma Bolts (#FF4D4D / #FFB300), Hit Flash, Particle Burst Explosions,
 *    Collision Detection, Player Invulnerability Frames (~1.25s Blink), Micro Screen Shake,
 *    and clean Game Over transition when Hull Integrity reaches 0.
 */

import * as THREE from 'three';
import { ENEMY_SPECS, BOSS_SPEC, BOSS_SPECS } from '../core/AssetLoader.js';

const BOSS_TRIGGER_AFTER_WAVE = 3;
const BOSS_WARNING_DURATION = 2.5;
const BOSS_ENTRANCE_DURATION = 2.1;
const BOSS_DEATH_DURATION = 2.35;

const ASTEROID_POOL_SIZE = 16;
const ASTEROID_MAX_ACTIVE = 9;
const ASTEROID_DROP_CHANCE = 0.08;
const ASTEROID_DROP_GRACE_SEC = 10.0;
const ASTEROID_DROP_COOLDOWN_SEC = 8.0;
const MAX_ACTIVE_POWERUPS = 2;
const ASTEROID_SCORE = 80;
const ASTEROID_CONTACT_DAMAGE = 20;

// Stage 3 // NOVA CORE: Destructible Plasma Mines & Elite enemies
const MINE_POOL_SIZE = 12;
const MINE_MAX_ACTIVE = 5;
const MINE_AOE_RADIUS = 4.0;
const MINE_AOE_DAMAGE = 60;
const MINE_CONTACT_DAMAGE = 18;
const MINE_SCORE = 120;
const ELITE_HP_MULT = 1.25;

const LASER_POOL_SIZE = 130;
const LASER_SPEED = 84;
const HEAVY_BOLT_SPEED = 72;
const PHANTOM_NEEDLE_SPEED = 112;
const PLAYER_LASER_DAMAGE = 15;
const FIRE_COOLDOWN = 0.14;

const MISSILE_POOL_SIZE = 24;
const MISSILE_BASE_DAMAGE = 35;
const MISSILE_INTERVAL = 1.8;
const MISSILE_MAX_SPEED = 44;
const MISSILE_TURN_RATE = 3.55; // Smooth soft-homing angular steering (rad/s)

const RAILGUN_POOL_SIZE = 10;
const RAILGUN_BASE_DAMAGE = 55;
const RAILGUN_INTERVAL = 1.6;
const RAILGUN_SPEED = 152;

const PHASE_DEFAULT_DURATION = 1.1;
const PHASE_DEFAULT_COOLDOWN = 6.0;
const PHASE_DEFAULT_SPEED_MULT = 1.35;

const ENEMY_BULLET_POOL_SIZE = 90;
const EXPLOSION_POOL_SIZE = 16;
const HIT_SPARK_POOL_SIZE = 24;

const SHIELD_MAX_DURATION = 10.0;
const SHIELD_MAX_HITS = 2;
const SPREAD_MAX_DURATION = 10.0;
const POWERUP_DROP_RATES = Object.freeze({
  SCOUT_DRONE: 0.15,
  STRIKER_GUNSHIP: 0.35,
  MOUNTED_TURRET: 0.45,
});
const POWERUP_POOL_PER_TYPE = 4;

const SHIP_MAX_SPEED_X = 24;
const SHIP_MAX_SPEED_Y = 21;
const PLAYER_HIT_RADIUS = 1.15;
const INVULN_DURATION = 1.25;

// Pre-allocated enemy pool sizes (zero runtime allocation / zero GC leaks)
const ENEMY_POOL_COUNTS = Object.freeze({
  SCOUT_DRONE: 14,
  STRIKER_GUNSHIP: 6,
  MOUNTED_TURRET_BOTTOM: 4,
  MOUNTED_TURRET_TOP: 4,
});

export class GameplayScene {
  constructor(worldScene, assetLoader, audioManager, callbacks = {}) {
    this.world = worldScene;
    this.assetLoader = assetLoader;
    this.audio = audioManager;
    this.callbacks = callbacks; // { onScore, onPlayerDamage, onWaveChange }

    this.group = new THREE.Group();
    this.group.name = 'Stage1_Gameplay_Zone';
    this.group.visible = false;
    this.world.add(this.group);

    // 2.5D Side-Top Camera configuration (elevated ~10° so player sees 3D hull & banking)
    this.cameraFov = 42;
    this.cameraBasePos = new THREE.Vector3(0, 5.2, 34.0);
    this.cameraBaseLook = new THREE.Vector3(0, -0.35, 0);

    // Dynamic screen-fitted flight bounds on Z = 0 plane
    this.bounds = {
      minX: -20.5,
      maxX: 16.5,
      minY: -10.2,
      maxY: 10.2,
    };

    // Player ship rig & physics state (supports VELOCITY, TITAN & PHANTOM)
    this.shipPivot = null;
    this.shipModels = { VELOCITY: null, TITAN: null, PHANTOM: null };
    this.shipModel = null;
    this.activeShipId = 'VELOCITY';
    this.muzzleL = null;
    this.muzzleR = null;
    this.muzzleMissileL = null;
    this.muzzleMissileR = null;
    this.muzzleRailCenter = null;
    this.muzzleFlashL = null;
    this.muzzleFlashR = null;
    this.muzzleFlashRail = null;
    this.muzzleFlashTimer = 0;
    this.railgunFlashTimer = 0;

    this.shipPos = new THREE.Vector3(-12.0, 0, 0);
    this.shipVel = new THREE.Vector3(0, 0, 0);
    this.currentBank = 0;
    this.currentPitch = 0;
    this.playerAlive = true;
    this.playerHitRadius = PLAYER_HIT_RADIUS;
    this.invulnTimer = 0;
    this.screenShake = 0;
    this.playerStats = {
      shipId: 'VELOCITY',
      maxHp: 100,
      laserDamage: PLAYER_LASER_DAMAGE,
      fireInterval: FIRE_COOLDOWN,
      thrusterMult: 1.0,
      hasMissiles: false,
      missileDamage: MISSILE_BASE_DAMAGE,
      missileInterval: MISSILE_INTERVAL,
      hasRailgun: false,
      railgunDamage: RAILGUN_BASE_DAMAGE,
      railgunInterval: RAILGUN_INTERVAL,
      hasPhaseShift: false,
      phaseDuration: PHASE_DEFAULT_DURATION,
      phaseCooldown: PHASE_DEFAULT_COOLDOWN,
      phaseSpeedMult: PHASE_DEFAULT_SPEED_MULT,
    };

    // Active Power-Up Buffs (Shield Dome + 5-Way Spread Laser)
    this.buffs = {
      shieldHits: 0,
      shieldTimer: 0,
      shieldFlashTimer: 0,
      spreadTimer: 0,
      uiSyncTimer: 0,
    };
    this.shieldDome = null; // { group, shellMat, wireMat }

    // PHANTOM Active Ability: Phase Shift (invulnerable + speed boost + translucent violet cloak)
    this.phaseShift = {
      available: false,
      activeTimer: 0,
      duration: PHASE_DEFAULT_DURATION,
      cooldownTimer: 0,
      cooldown: PHASE_DEFAULT_COOLDOWN,
      speedMult: PHASE_DEFAULT_SPEED_MULT,
      uiSyncTimer: 0,
      cloakApplied: false,
    };

    // Input state (Keyboard + Pointer/Touch + Firing)
    this.keys = new Set();
    this.pointerControl = {
      active: false,
      firing: false,
      isTouch: false,
      target: new THREE.Vector3(-12.0, 0, 0),
    };
    this.autoFire = false;
    this.fireTimer = 0;
    this.missileTimer = 0;
    this.railgunTimer = 0;

    // Object pools
    this.laserPool = [];
    this.activeLasers = [];

    this.missilePool = [];
    this.activeMissiles = [];

    this.railgunPool = [];
    this.activeRailguns = [];

    this.enemyBulletPool = [];
    this.activeEnemyBullets = [];

    this.enemyPools = {
      SCOUT_DRONE: [],
      STRIKER_GUNSHIP: [],
      MOUNTED_TURRET_BOTTOM: [],
      MOUNTED_TURRET_TOP: [],
    };
    this.activeEnemies = [];

    this.explosionPool = [];
    this.activeExplosions = [];

    this.hitSparkPool = [];
    this.activeHitSparks = [];

    this.powerUpPools = {
      HEAL: [],
      SHIELD: [],
      SPREAD: [],
    };
    this.activePowerUps = [];

    // Wave Spawner State
    this.waveState = {
      waveIndex: 0,
      pendingSpawns: [],
      intermissionTimer: 1.35,
    };

    // Bosses (Stage 1..5: VoidHarbinger | AsteroidCore | NovaSovereign | CryoLeviathan | DysonCore) & Telegraph Beam
    this.bossModels = {
      void_harbinger: null,
      asteroid_core: null,
      nova_sovereign: null,
      cryo_leviathan: null,
      dyson_core: null,
    };
    this.boss = {
      id: 'void_harbinger',
      spec: BOSS_SPEC,
      root: null,
      materials: [],
      coreMaterials: [],
      muzzles: {},
      thrusterMeshes: [],
      coreAuraMesh: null,
      coreAuraMat: null,
      coreFrostRing: null,
      coreSolarRingA: null,
      coreSolarRingB: null,
      novaRingWave: 0,
      cryoRingWave: 0,
      dysonRingWave: 0,
      state: 'inactive', // 'inactive' | 'warning' | 'entering' | 'fighting' | 'dying' | 'defeated'
      stateTimer: 0,
      hp: BOSS_SPEC.maxHp,
      maxHp: BOSS_SPEC.maxHp,
      phase: 1,
      age: 0,
      holdX: 12.5,
      startX: 28.0,
      hitFlashTimer: 0,
      attackCooldown: 1.6,
      attackIndex: 0,
      burstRemaining: 0,
      burstTimer: 0,
      burstMode: 'aimed',
      // Phase 2 Heavy Beam + Telegraph Line state
      beamState: 'none', // 'none' | 'telegraph' | 'firing'
      beamTimer: 0,
      beamGroup: null,
      telegraphMesh: null,
      telegraphMat: null,
      chargeSphere: null,
      chargeMat: null,
      beamCoreMesh: null,
      beamCoreMat: null,
      beamOuterMesh: null,
      beamOuterMat: null,
      // Chain explosion timer during defeat
      deathBurstCount: 0,
      deathBurstTimer: 0,
    };

    // Stage state & pre-allocated Destructible Asteroids Pool (Stage 2: Asteroid Belt)
    this.currentStage = 1;
    this.stage2Complete = false;
    this.stageElapsed = 0;
    this.lastAsteroidDropTime = -999;
    this.currentHp = 100;
    this.asteroidPool = [];
    this.activeAsteroids = [];
    this.asteroidSpawnTimer = 0.9;
    this.minePool = [];
    this.activeMines = [];
    this.mineSpawnTimer = 2.5;
    this.stage3Fx = null;
    this.stage4Fx = null;
    this.stage5Fx = null;

    // Parallax scrolling space layers & lights
    this.starLayers = [];
    this.nebulaLayers = [];
    this.horizonPlanet = null;
    this.horizonAtmoMesh = null;
    this.hemiLight = null;
    this.keyLight = null;
    this.rimLight = null;

    // Reusable math helpers (zero per-frame allocations)
    this._playPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this._raycaster = new THREE.Raycaster();
    this._rayNdc = new THREE.Vector2();
    this._tmpIntersect = new THREE.Vector3();
    this._tmpWorldPos = new THREE.Vector3();

    this._buildLighting();
    this._buildParallaxSpace();
    this._buildLaserPool();
    this._buildMissilePool();
    this._buildRailgunPool();
    this._buildEnemyBulletPool();
    this._buildExplosionPools();
    this._buildPowerUpPools();
    this._buildAsteroidPool();
    this._buildMinePool();
    this._buildStage3Fx();
    this._buildStage4Fx();
    this._buildStage5Fx();
    this._buildBossBeamVisuals();
  }

  /**
   * Instantiates player ships (VELOCITY & TITAN) and pre-warms pools of all enemy 3D models.
   * Called once after AssetLoader.preloadCoreAssets() resolves.
   */
  initAssets() {
    // 1. Player Ship Pivot hosting both VELOCITY & TITAN (Landing_Gear hidden, centered on FX_Core)
    this.shipPivot = new THREE.Group();
    this.shipPivot.name = 'Player_Ship_Flight_Pivot';

    const buildShipRig = (shipId, scale, flashColorHex) => {
      const model = this.assetLoader.createShipModel(shipId, {
        scale,
        hideLandingGear: true,
        centerOnCore: true,
      });
      // Rotate -90° around Y so native nose (-Z) points Right (+X) with dorsal top (+Y) up
      model.rotation.y = -Math.PI / 2;
      model.visible = false;

      const att = model.userData.attachments || {};
      const flashRadius = shipId === 'TITAN' ? 0.46 : 0.32;
      const flashGeo = new THREE.SphereGeometry(flashRadius, 10, 10);
      const createFlash = () =>
        new THREE.Mesh(
          flashGeo,
          new THREE.MeshBasicMaterial({
            color: flashColorHex,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
      const flashL = createFlash();
      const flashR = createFlash();
      if (att.muzzleLeft) att.muzzleLeft.add(flashL);
      if (att.muzzleRight) att.muzzleRight.add(flashR);
      model.userData.muzzleFlashL = flashL;
      model.userData.muzzleFlashR = flashR;

      if (shipId === 'PHANTOM' && att.muzzleRailCenter) {
        const railFlash = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 10, 10),
          new THREE.MeshBasicMaterial({
            color: 0xe080ff,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        att.muzzleRailCenter.add(railFlash);
        model.userData.muzzleFlashRail = railFlash;
      } else {
        model.userData.muzzleFlashRail = null;
      }

      this.shipPivot.add(model);
      return model;
    };

    this.shipModels.VELOCITY = buildShipRig('VELOCITY', 0.42, 0x7ef6ff);
    this.shipModels.TITAN = buildShipRig('TITAN', 0.41, 0xff9a2e);
    this.shipModels.PHANTOM = buildShipRig('PHANTOM', 0.415, 0xe080ff);

    // Default active ship = VELOCITY
    this._selectActiveShipModel('VELOCITY');

    // Translucent 3D Energy Shield Dome attached to shipPivot (shown while SHIELD buff is active)
    this.shieldDome = this._createShieldDome();
    this.shipPivot.add(this.shieldDome.group);

    this.shipPivot.position.copy(this.shipPos);
    this.group.add(this.shipPivot);

    // 2. Pre-allocate Enemy 3D Pools (ScoutDrone, StrikerGunship, MountedTurret Top & Bottom)
    this._prewarmEnemyPool('SCOUT_DRONE', 'SCOUT_DRONE', ENEMY_POOL_COUNTS.SCOUT_DRONE);
    this._prewarmEnemyPool('STRIKER_GUNSHIP', 'STRIKER_GUNSHIP', ENEMY_POOL_COUNTS.STRIKER_GUNSHIP);
    this._prewarmEnemyPool('MOUNTED_TURRET_BOTTOM', 'MOUNTED_TURRET', ENEMY_POOL_COUNTS.MOUNTED_TURRET_BOTTOM, {
      mountSide: 'bottom',
    });
    this._prewarmEnemyPool('MOUNTED_TURRET_TOP', 'MOUNTED_TURRET', ENEMY_POOL_COUNTS.MOUNTED_TURRET_TOP, {
      mountSide: 'top',
    });

    // 3. Stage 1, Stage 2, Stage 3 & Stage 4 Boss Models
    this.bossModels.void_harbinger = this.assetLoader.createBossModel('void_harbinger');
    this.bossModels.void_harbinger.visible = false;
    this.group.add(this.bossModels.void_harbinger);

    this.bossModels.asteroid_core = this.assetLoader.createBossModel('asteroid_core');
    this.bossModels.asteroid_core.visible = false;
    this.group.add(this.bossModels.asteroid_core);

    this.bossModels.nova_sovereign = this.assetLoader.createBossModel('nova_sovereign');
    this.bossModels.nova_sovereign.visible = false;
    this.group.add(this.bossModels.nova_sovereign);

    this.bossModels.cryo_leviathan = this.assetLoader.createBossModel('cryo_leviathan');
    this.bossModels.cryo_leviathan.visible = false;
    this.group.add(this.bossModels.cryo_leviathan);

    this.bossModels.dyson_core = this.assetLoader.createBossModel('dyson_core');
    this.bossModels.dyson_core.visible = false;
    this.group.add(this.bossModels.dyson_core);

    this._selectActiveBossModel('void_harbinger');
  }

  _selectActiveBossModel(bossId = 'void_harbinger') {
    const key =
      bossId === 'dyson_core'
        ? 'dyson_core'
        : bossId === 'cryo_leviathan'
          ? 'cryo_leviathan'
          : bossId === 'nova_sovereign'
            ? 'nova_sovereign'
            : bossId === 'asteroid_core'
              ? 'asteroid_core'
              : 'void_harbinger';
    for (const [id, mdl] of Object.entries(this.bossModels)) {
      if (mdl) mdl.visible = false;
      void id;
    }
    const root = this.bossModels[key] || this.bossModels.void_harbinger;
    const spec = BOSS_SPECS[key] || BOSS_SPEC;
    this.boss.id = key;
    this.boss.spec = spec;
    this.boss.root = root;
    this.boss.materials = root?.userData?.materials || [];
    this.boss.coreMaterials = root?.userData?.coreMaterials || [];
    this.boss.muzzles = root?.userData?.muzzles || {};
    this.boss.thrusterMeshes = root?.userData?.thrusterMeshes || [];
    this.boss.coreAuraMesh = root?.userData?.coreAuraMesh || null;
    this.boss.coreAuraMat = root?.userData?.coreAuraMat || null;
    this.boss.coreFrostRing = root?.userData?.coreFrostRing || null;
    this.boss.coreSolarRingA = root?.userData?.coreSolarRingA || null;
    this.boss.coreSolarRingB = root?.userData?.coreSolarRingB || null;
    this._applyBossBeamTheme(key);
  }

  _applyBossBeamTheme(bossId = 'void_harbinger') {
    const b = this.boss;
    const isDysonCore = bossId === 'dyson_core';
    const isCryoLeviathan = bossId === 'cryo_leviathan';
    const isNovaSovereign = bossId === 'nova_sovereign';
    const isAsteroidCore = bossId === 'asteroid_core';
    if (b.telegraphMat) {
      b.telegraphMat.color.setHex(
        isDysonCore
          ? 0xffd166
          : isCryoLeviathan
            ? 0x4de8ff
            : isNovaSovereign
              ? 0xff2e4d
              : isAsteroidCore
                ? 0xc84bff
                : 0xff3b3b
      );
    }
    if (b.chargeMat) {
      b.chargeMat.color.setHex(
        isDysonCore
          ? 0xfff2be
          : isCryoLeviathan
            ? 0x9ef6ff
            : isNovaSovereign
              ? 0xffd166
              : isAsteroidCore
                ? 0xff7a1a
                : 0xff9a3c
      );
    }
    if (b.beamCoreMat) {
      b.beamCoreMat.color.setHex(
        isDysonCore
          ? 0xfffbe6
          : isCryoLeviathan
            ? 0xf0fdff
            : isNovaSovereign
              ? 0xfff4d2
              : isAsteroidCore
                ? 0xffe3ff
                : 0xfff5dc
      );
    }
    if (b.beamOuterMat) {
      b.beamOuterMat.color.setHex(
        isDysonCore
          ? 0xff8c1a
          : isCryoLeviathan
            ? 0x00b8ff
            : isNovaSovereign
              ? 0xff2e4d
              : isAsteroidCore
                ? 0xc84bff
                : 0xff3b1f
      );
    }
  }

  _prewarmEnemyPool(poolKey, enemyType, count, options = {}) {
    const pool = this.enemyPools[poolKey];
    for (let i = 0; i < count; i++) {
      const root = this.assetLoader.createEnemyModel(enemyType, options);
      root.visible = false;
      this.group.add(root);
      pool.push({
        poolKey,
        type: enemyType,
        root,
        materials: root.userData.materials || [],
        muzzles: root.userData.muzzles || [],
        turretAimPivot: root.userData.turretAimPivot || null,
        mountSide: options.mountSide || 'bottom',
        hp: 10,
        maxHp: 10,
        score: 100,
        hitRadius: 1.5,
        contactDamage: 15,
        age: 0,
        phase: 0,
        baseY: 0,
        vx: -10,
        vy: 0,
        holdX: 6,
        holdDuration: 6,
        state: 'enter',
        fireCooldown: 1.0,
        burstRemaining: 0,
        burstTimer: 0,
        hitFlashTimer: 0,
      });
    }
  }

  _selectActiveShipModel(shipId = 'VELOCITY') {
    if (this.phaseShift.cloakApplied) {
      this._applyPhaseShiftVisuals(false, 0);
    }

    const rawKey = String(shipId || 'VELOCITY').toUpperCase();
    const key = rawKey === 'TITAN' ? 'TITAN' : rawKey === 'PHANTOM' ? 'PHANTOM' : 'VELOCITY';
    this.activeShipId = key;
    const isTitan = key === 'TITAN';
    const isPhantom = key === 'PHANTOM';

    for (const [id, mdl] of Object.entries(this.shipModels)) {
      if (!mdl) continue;
      mdl.visible = id === key;
      if (mdl.userData.muzzleFlashL) mdl.userData.muzzleFlashL.material.opacity = 0;
      if (mdl.userData.muzzleFlashR) mdl.userData.muzzleFlashR.material.opacity = 0;
      if (mdl.userData.muzzleFlashRail) mdl.userData.muzzleFlashRail.material.opacity = 0;
    }

    this.shipModel = this.shipModels[key] || this.shipModels.VELOCITY;
    const att = this.shipModel?.userData?.attachments || {};
    this.muzzleL = att.muzzleLeft || null;
    this.muzzleR = att.muzzleRight || null;
    this.muzzleMissileL = att.muzzleMissileLeft || null;
    this.muzzleMissileR = att.muzzleMissileRight || null;
    this.muzzleRailCenter = att.muzzleRailCenter || null;
    this.muzzleFlashL = this.shipModel?.userData?.muzzleFlashL || null;
    this.muzzleFlashR = this.shipModel?.userData?.muzzleFlashR || null;
    this.muzzleFlashRail = this.shipModel?.userData?.muzzleFlashRail || null;

    // Tune Energy Shield Dome radius to wrap each ship hull cleanly
    if (this.shieldDome && this.shieldDome.group) {
      this.shieldDome.group.scale.setScalar(isTitan ? 1.24 : isPhantom ? 1.08 : 1.0);
    }
    this.playerHitRadius = isTitan ? 1.24 : isPhantom ? 1.02 : PLAYER_HIT_RADIUS;
  }

  /**
   * Resets player ship, enemies, projectiles, explosions, applies upgraded ship stats,
   * and starts Wave 1 cleanly.
   */
  enter(camera, autoFire = false, effectiveStats = null, stageNumber = 1) {
    this.group.visible = true;
    const nStage = Number(stageNumber);
    this.currentStage = nStage >= 5 ? 5 : nStage === 4 ? 4 : nStage === 3 ? 3 : nStage === 2 ? 2 : 1;
    this.stage2Complete = false;
    this.asteroidSpawnTimer = 0.8;
    this.mineSpawnTimer = 2.5;
    this._applyStageTheme(this.currentStage);

    this.autoFire = Boolean(autoFire);
    const shipId = effectiveStats?.shipId || 'VELOCITY';
    if (effectiveStats) {
      this.playerStats.shipId = shipId;
      this.playerStats.maxHp = effectiveStats.maxHp ?? 100;
      this.playerStats.laserDamage = effectiveStats.laserDamage ?? PLAYER_LASER_DAMAGE;
      this.playerStats.fireInterval = effectiveStats.fireInterval ?? FIRE_COOLDOWN;
      this.playerStats.thrusterMult = effectiveStats.thrusterMult ?? 1.0;
      this.playerStats.hasMissiles = Boolean(effectiveStats.hasMissiles);
      this.playerStats.missileDamage = effectiveStats.missileDamage ?? MISSILE_BASE_DAMAGE;
      this.playerStats.missileInterval = effectiveStats.missileInterval || MISSILE_INTERVAL;
      this.playerStats.hasRailgun = Boolean(effectiveStats.hasRailgun);
      this.playerStats.railgunDamage = effectiveStats.railgunDamage ?? RAILGUN_BASE_DAMAGE;
      this.playerStats.railgunInterval = effectiveStats.railgunInterval || RAILGUN_INTERVAL;
      this.playerStats.hasPhaseShift = Boolean(effectiveStats.hasPhaseShift);
      this.playerStats.phaseDuration = effectiveStats.phaseDuration || PHASE_DEFAULT_DURATION;
      this.playerStats.phaseCooldown = effectiveStats.phaseCooldown || PHASE_DEFAULT_COOLDOWN;
      this.playerStats.phaseSpeedMult = effectiveStats.phaseSpeedMult || PHASE_DEFAULT_SPEED_MULT;
    } else {
      this.playerStats.shipId = 'VELOCITY';
      this.playerStats.maxHp = 100;
      this.playerStats.laserDamage = PLAYER_LASER_DAMAGE;
      this.playerStats.fireInterval = FIRE_COOLDOWN;
      this.playerStats.thrusterMult = 1.0;
      this.playerStats.hasMissiles = false;
      this.playerStats.missileDamage = MISSILE_BASE_DAMAGE;
      this.playerStats.missileInterval = MISSILE_INTERVAL;
      this.playerStats.hasRailgun = false;
      this.playerStats.railgunDamage = RAILGUN_BASE_DAMAGE;
      this.playerStats.railgunInterval = RAILGUN_INTERVAL;
      this.playerStats.hasPhaseShift = false;
      this.playerStats.phaseDuration = PHASE_DEFAULT_DURATION;
      this.playerStats.phaseCooldown = PHASE_DEFAULT_COOLDOWN;
      this.playerStats.phaseSpeedMult = PHASE_DEFAULT_SPEED_MULT;
    }
    this._selectActiveShipModel(this.playerStats.shipId);

    this.playerAlive = true;
    this.invulnTimer = 0;
    this.screenShake = 0;
    this.stageElapsed = 0;
    this.lastAsteroidDropTime = -999;
    this.currentHp = this.playerStats.maxHp;

    // Reset PHANTOM Phase Shift ability state cleanly
    this.phaseShift.available = Boolean(this.playerStats.hasPhaseShift);
    this.phaseShift.activeTimer = 0;
    this.phaseShift.duration = this.playerStats.phaseDuration || PHASE_DEFAULT_DURATION;
    this.phaseShift.cooldownTimer = 0;
    this.phaseShift.cooldown = this.playerStats.phaseCooldown || PHASE_DEFAULT_COOLDOWN;
    this.phaseShift.speedMult = this.playerStats.phaseSpeedMult || PHASE_DEFAULT_SPEED_MULT;
    this.phaseShift.uiSyncTimer = 0;
    this._applyPhaseShiftVisuals(false, 0);
    this._emitPhaseShiftToHUD();

    // Active Power-Up Buffs (Shield Dome + 5-Way Spread Laser)
    this.buffs = {
      shieldHits: 0,
      shieldTimer: 0,
      shieldFlashTimer: 0,
      spreadTimer: 0,
      uiSyncTimer: 0,
    };
    this.keys.clear();
    this.pointerControl.active = false;
    this.pointerControl.firing = false;
    this.fireTimer = 0;
    this.missileTimer = 0.45; // First twin missile salvo launches briskly once player begins firing!
    this.railgunTimer = 0.35; // First piercing railgun lance fires briskly once player begins firing!
    this.railgunFlashTimer = 0;

    this.updateViewportBounds(camera);

    this.shipPos.set(this.bounds.minX * 0.62, 0, 0);
    this.shipVel.set(0, 0, 0);
    this.currentBank = 0;
    this.currentPitch = 0;

    if (this.shipPivot) {
      this.shipPivot.visible = true;
      this.shipPivot.position.copy(this.shipPos);
      this.shipPivot.rotation.set(0, 0, 0);
    }

    this._clearAllCombatEntities();
    this._resetBossState();
    this._resetPlayerBuffs();

    // Queue Wave 1 after a crisp 1.1s launch settle
    this.waveState.waveIndex = 0;
    this.waveState.pendingSpawns = [];
    this.waveState.intermissionTimer = 1.1;
  }

  exit() {
    this.group.visible = false;
    this.keys.clear();
    this.pointerControl.active = false;
    this.pointerControl.firing = false;
    this.invulnTimer = 0;
    this.screenShake = 0;
    this.stage2Complete = false;
    this.stageElapsed = 0;
    this.lastAsteroidDropTime = -999;
    this.phaseShift.available = false;
    this.phaseShift.activeTimer = 0;
    this.phaseShift.cooldownTimer = 0;
    this._applyPhaseShiftVisuals(false, 0);
    this._emitPhaseShiftToHUD();
    this._clearAllCombatEntities();
    this._resetBossState();
    this._resetPlayerBuffs();
    // Restore default Stage 1 / deep-space background & fog for Hangar / Title
    if (this.world.background) this.world.background.setHex(0x020714);
    if (this.world.fog) this.world.fog.color.setHex(0x040d1d);
  }

  _clearAllCombatEntities() {
    for (let i = this.activeLasers.length - 1; i >= 0; i--) this._recycleLaser(i);
    for (let i = this.activeMissiles.length - 1; i >= 0; i--) this._recycleMissile(i);
    for (let i = this.activeRailguns.length - 1; i >= 0; i--) this._recycleRailgun(i);
    for (let i = this.activeEnemyBullets.length - 1; i >= 0; i--) this._recycleEnemyBullet(i);
    for (let i = this.activeEnemies.length - 1; i >= 0; i--) this._recycleEnemy(i);
    for (let i = this.activeAsteroids.length - 1; i >= 0; i--) this._recycleAsteroid(i);
    for (let i = this.activeMines.length - 1; i >= 0; i--) this._recycleMine(i);
    for (let i = this.activeExplosions.length - 1; i >= 0; i--) this._recycleExplosion(i);
    for (let i = this.activeHitSparks.length - 1; i >= 0; i--) this._recycleHitSpark(i);
    for (let i = this.activePowerUps.length - 1; i >= 0; i--) this._recyclePowerUp(i);
    this.waveState.pendingSpawns = [];
  }

  setAutoFire(enabled) {
    this.autoFire = Boolean(enabled);
  }

  updateViewportBounds(camera) {
    const dist = this.cameraBasePos.z;
    const vFovRad = THREE.MathUtils.degToRad(this.cameraFov);
    const halfH = Math.tan(vFovRad * 0.5) * dist;
    const halfW = halfH * (camera ? camera.aspect : window.innerWidth / window.innerHeight);

    this.bounds.minX = -halfW + 3.0;
    this.bounds.maxX = halfW - 4.2;
    this.bounds.minY = -halfH + 2.4;
    this.bounds.maxY = halfH - 3.0;
  }

  // ===========================================================================
  // Input Hooks (called by main.js when screen === SCREENS.GAMEPLAY)
  // ===========================================================================

  onKeyDown(code) {
    if (!this.playerAlive) return;
    this.keys.add(code);
    if (
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight'
    ) {
      this.pointerControl.active = false;
    }
  }

  onKeyUp(code) {
    this.keys.delete(code);
  }

  onPointerDown(clientX, clientY, camera, isTouch = false) {
    if (!this.playerAlive) return;
    this.pointerControl.active = true;
    this.pointerControl.firing = true;
    this.pointerControl.isTouch = isTouch;
    this._projectPointerToArena(clientX, clientY, camera, isTouch);
  }

  onPointerMove(clientX, clientY, camera, isPressed, isTouch = false) {
    if (!this.playerAlive || !isPressed) return;
    this.pointerControl.active = true;
    this.pointerControl.isTouch = isTouch;
    this._projectPointerToArena(clientX, clientY, camera, isTouch);
  }

  onPointerUp() {
    this.pointerControl.firing = false;
    this.pointerControl.active = false;
  }

  _projectPointerToArena(clientX, clientY, camera, isTouch) {
    if (!camera) return;
    this._rayNdc.set(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this._raycaster.setFromCamera(this._rayNdc, camera);
    if (this._raycaster.ray.intersectPlane(this._playPlane, this._tmpIntersect)) {
      const touchOffsetX = isTouch ? 3.2 : 0.0;
      this.pointerControl.target.set(
        THREE.MathUtils.clamp(this._tmpIntersect.x + touchOffsetX, this.bounds.minX, this.bounds.maxX),
        THREE.MathUtils.clamp(this._tmpIntersect.y, this.bounds.minY, this.bounds.maxY),
        0
      );
    }
  }

  // ===========================================================================
  // Per-Frame Update Loop
  // ===========================================================================

  update(dt, elapsed, camera) {
    if (!this.group.visible) return;

    this._updateParallaxSpace(dt, elapsed);

    if (this.playerAlive) {
      this.stageElapsed += dt;
      this._updatePhaseShift(dt, elapsed);
      this._updateShipFlight(dt, elapsed);
      this._updateWaveSpawner(dt);
    }

    this._updatePrimaryLasers(dt);
    this._updatePlayerMissiles(dt, elapsed);
    this._updateRailgunBolts(dt);
    this._updateEnemies(dt, elapsed);
    this._updateAsteroids(dt);
    this._updateMines(dt, elapsed);
    this._updateBoss(dt, elapsed);
    this._updateEnemyBullets(dt);
    this._updatePowerUps(dt, elapsed);
    this._updatePlayerBuffs(dt, elapsed);

    if (this.playerAlive) {
      this._resolveCollisions();
    }

    this._updateExplosions(dt);
    this._updateHitSparks(dt);

    // Subtle 2.5D camera tracking + crisp Micro Screen Shake on hits/explosions
    if (camera) {
      let shakeX = 0;
      let shakeY = 0;
      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 2.2);
        const mag = this.screenShake * this.screenShake * 0.95;
        shakeX = (Math.random() - 0.5) * 2 * mag;
        shakeY = (Math.random() - 0.5) * 2 * mag;
      }

      const targetCamY = this.cameraBasePos.y + this.shipPos.y * 0.14;
      const targetCamX = this.shipPos.x * 0.06;
      const camDamp = 1 - Math.exp(-dt * 4.5);
      camera.position.x += (targetCamX - camera.position.x) * camDamp + shakeX;
      camera.position.y += (targetCamY - camera.position.y) * camDamp + shakeY;
      camera.position.z += (this.cameraBasePos.z - camera.position.z) * camDamp;
      camera.lookAt(
        this.cameraBaseLook.x + targetCamX * 0.35 + shakeX * 0.25,
        this.cameraBaseLook.y + this.shipPos.y * 0.08 + shakeY * 0.25,
        0
      );
    }
  }

  // ===========================================================================
  // Player Flight & Primary Twin Lasers
  // ===========================================================================

  _updateShipFlight(dt, elapsed) {
    if (!this.shipPivot) return;

    // Invulnerability blink feedback (~16Hz flicker) — kept solid translucent during Phase Shift
    if (this.phaseShift.activeTimer > 0) {
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.shipPivot.visible = true;
    } else if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.shipPivot.visible = this.invulnTimer === 0 || Math.floor(elapsed * 18) % 2 === 0;
    } else {
      this.shipPivot.visible = true;
    }

    let desiredVx = 0;
    let desiredVy = 0;

    const kUp = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const kDown = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const kLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const kRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');

    const phaseSpeedBoost = this.phaseShift.activeTimer > 0 ? this.phaseShift.speedMult : 1.0;
    const maxSpeedX = SHIP_MAX_SPEED_X * this.playerStats.thrusterMult * phaseSpeedBoost;
    const maxSpeedY = SHIP_MAX_SPEED_Y * this.playerStats.thrusterMult * phaseSpeedBoost;

    if (kUp || kDown || kLeft || kRight) {
      const ix = (kRight ? 1 : 0) - (kLeft ? 1 : 0);
      const iy = (kUp ? 1 : 0) - (kDown ? 1 : 0);
      const len = Math.hypot(ix, iy) || 1;
      desiredVx = (ix / len) * maxSpeedX;
      desiredVy = (iy / len) * maxSpeedY;
    } else if (this.pointerControl.active) {
      const dx = this.pointerControl.target.x - this.shipPos.x;
      const dy = this.pointerControl.target.y - this.shipPos.y;
      const followGain = 11.5 * this.playerStats.thrusterMult;
      desiredVx = THREE.MathUtils.clamp(dx * followGain, -maxSpeedX * 1.25, maxSpeedX * 1.25);
      desiredVy = THREE.MathUtils.clamp(dy * followGain, -maxSpeedY * 1.25, maxSpeedY * 1.25);
    }

    const isTitan = this.activeShipId === 'TITAN';
    const accelRate = isTitan ? 11.2 : 15.0;
    const accelDamp = 1 - Math.exp(-dt * accelRate);
    this.shipVel.x += (desiredVx - this.shipVel.x) * accelDamp;
    this.shipVel.y += (desiredVy - this.shipVel.y) * accelDamp;

    this.shipPos.x = THREE.MathUtils.clamp(this.shipPos.x + this.shipVel.x * dt, this.bounds.minX, this.bounds.maxX);
    this.shipPos.y = THREE.MathUtils.clamp(this.shipPos.y + this.shipVel.y * dt, this.bounds.minY, this.bounds.maxY);

    const microBob = Math.sin(elapsed * 3.4) * 0.08;
    this.shipPivot.position.set(this.shipPos.x, this.shipPos.y + microBob, 0);

    const bankGain = isTitan ? 0.025 : 0.032;
    const maxBank = isTitan ? 0.44 : 0.58;
    const targetBank = THREE.MathUtils.clamp(this.shipVel.y * bankGain, -maxBank, maxBank);
    const targetPitch = THREE.MathUtils.clamp(this.shipVel.y * 0.011, -0.18, 0.18);
    const rotDamp = 1 - Math.exp(-dt * (isTitan ? 8.5 : 11.0));
    this.currentBank += (targetBank - this.currentBank) * rotDamp;
    this.currentPitch += (targetPitch - this.currentPitch) * rotDamp;
    this.shipPivot.rotation.set(this.currentBank, 0, this.currentPitch);

    if (this.shipModel && this.shipModel.userData.thrusterFX) {
      const forwardBoost = THREE.MathUtils.clamp(this.shipVel.x / SHIP_MAX_SPEED_X, -0.35, 1.0);
      const power = THREE.MathUtils.clamp(0.76 + forwardBoost * 0.30, 0.45, 1.0);
      this.shipModel.userData.thrusterFX.setIntensity(power, elapsed);
    }

    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.missileTimer > 0) this.missileTimer -= dt;
    if (this.railgunTimer > 0) this.railgunTimer -= dt;

    const wantsFire =
      this.boss.state !== 'defeated' &&
      (this.autoFire || this.keys.has('Space') || this.pointerControl.firing);

    if (wantsFire && this.fireTimer <= 0) {
      this._fireTwinLasers();
      this.fireTimer = this.playerStats.fireInterval || FIRE_COOLDOWN;
    }

    // TITAN Secondary Weapon: Auto-firing Twin Soft-Homing Micro-Missiles while firing (~1.8s)
    if (this.playerStats.hasMissiles && wantsFire && this.missileTimer <= 0) {
      this._fireTitanMissiles();
      this.missileTimer = this.playerStats.missileInterval || MISSILE_INTERVAL;
    }

    // PHANTOM Secondary Weapon: Auto-firing Piercing Railgun Lance while firing (~1.6s)
    if (this.playerStats.hasRailgun && wantsFire && this.railgunTimer <= 0) {
      this._firePhantomRailgun();
      this.railgunTimer = this.playerStats.railgunInterval || RAILGUN_INTERVAL;
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      const alpha = (this.muzzleFlashTimer / 0.065) * 0.88;
      if (this.muzzleFlashL) this.muzzleFlashL.material.opacity = alpha;
      if (this.muzzleFlashR) this.muzzleFlashR.material.opacity = alpha;
    }

    if (this.railgunFlashTimer > 0) {
      this.railgunFlashTimer = Math.max(0, this.railgunFlashTimer - dt);
      if (this.muzzleFlashRail) {
        const alpha = (this.railgunFlashTimer / 0.11) * 0.95;
        this.muzzleFlashRail.material.opacity = alpha;
        this.muzzleFlashRail.scale.setScalar(0.85 + alpha * 0.75);
      }
    }
  }

  _fireTwinLasers() {
    if (!this.shipPivot) return;
    this.shipPivot.updateMatrixWorld(true);

    const isTitan = this.activeShipId === 'TITAN';
    const isPhantom = this.activeShipId === 'PHANTOM';
    const spreadActive = this.buffs.spreadTimer > 0;
    const boltSpeed = isTitan ? HEAVY_BOLT_SPEED : isPhantom ? PHANTOM_NEEDLE_SPEED : LASER_SPEED;
    const scaleX = isTitan ? 1.38 : isPhantom ? (spreadActive ? 1.55 : 1.65) : 1.0;
    const scaleYZ = isTitan ? 2.25 : isPhantom ? (spreadActive ? 0.72 : 0.68) : 1.0;
    const coreHex = isTitan ? 0xfff0be : isPhantom ? (spreadActive ? 0xffe6ff : 0xf6dcff) : 0xe6fdff;

    if (spreadActive) {
      // 5-Way Spread Laser (Molten orange-gold for TITAN, High-Velocity Violet for PHANTOM, Amber for VELOCITY)
      let originX = this.shipPos.x + 1.55;
      let originY = this.shipPos.y;
      if (this.muzzleL && this.muzzleR) {
        this.muzzleL.getWorldPosition(this._tmpWorldPos);
        const lx = this._tmpWorldPos.x;
        const ly = this._tmpWorldPos.y;
        this.muzzleR.getWorldPosition(this._tmpWorldPos);
        originX = (lx + this._tmpWorldPos.x) * 0.5;
        originY = (ly + this._tmpWorldPos.y) * 0.5;
      }

      const spreadAnglesDeg = isPhantom ? [-18, -9, 0, 9, 18] : [-20, -10, 0, 10, 20];
      const spreadGlowHex = isTitan ? 0xff7a1a : isPhantom ? 0xd966ff : 0xffb300;
      for (const deg of spreadAnglesDeg) {
        const rad = THREE.MathUtils.degToRad(deg);
        this._spawnLaserBolt(
          originX,
          originY,
          0,
          Math.cos(rad) * boltSpeed,
          Math.sin(rad) * boltSpeed,
          rad,
          spreadGlowHex,
          coreHex,
          scaleX,
          scaleYZ
        );
      }
    } else {
      // Primary Twin Weapons from real GLB Muzzle_Primary_L & Muzzle_Primary_R
      const primaryGlowHex = isTitan ? 0xff6b10 : isPhantom ? 0xc84bff : 0x00e5ff;
      const spawnFromNode = (node, fallbackOffset) => {
        if (node) {
          node.getWorldPosition(this._tmpWorldPos);
        } else {
          this._tmpWorldPos.copy(this.shipPos).add(fallbackOffset);
        }
        this._spawnLaserBolt(
          this._tmpWorldPos.x,
          this._tmpWorldPos.y,
          0,
          boltSpeed,
          0,
          0,
          primaryGlowHex,
          coreHex,
          scaleX,
          scaleYZ
        );
      };

      spawnFromNode(this.muzzleL, new THREE.Vector3(1.2, -0.18, 0));
      spawnFromNode(this.muzzleR, new THREE.Vector3(1.2, -0.18, 0));
    }

    this.muzzleFlashTimer = isTitan ? 0.068 : isPhantom ? 0.05 : 0.055;
    if (this.audio) {
      if (isTitan) this.audio.playHeavyCannonShot();
      else if (isPhantom) this.audio.playPhantomNeedleShot();
      else this.audio.playLaserShot();
    }
  }

  _spawnLaserBolt(
    x,
    y,
    z,
    vx = LASER_SPEED,
    vy = 0,
    angleRad = 0,
    glowHex = 0x00e5ff,
    coreHex = 0xe6fdff,
    scaleX = 1.0,
    scaleYZ = 1.0
  ) {
    if (this.laserPool.length === 0) {
      if (this.activeLasers.length > 0) this._recycleLaser(0);
      else return;
    }
    const bolt = this.laserPool.pop();
    bolt.group.position.set(x, y, z);
    bolt.group.rotation.set(0, 0, angleRad);
    bolt.group.scale.set(scaleX, scaleYZ, scaleYZ);
    bolt.vx = vx;
    bolt.vy = vy;
    bolt.glowMat.color.setHex(glowHex);
    bolt.coreMat.color.setHex(coreHex);
    bolt.group.visible = true;
    this.activeLasers.push(bolt);
  }

  // ===========================================================================
  // TITAN Secondary Weapon — Twin Soft-Homing Micro-Missiles (Object Pooled)
  // ===========================================================================

  _fireTitanMissiles() {
    if (!this.shipPivot) return;
    this.shipPivot.updateMatrixWorld(true);

    const launchSide = (node, verticalKick, fallbackOffset) => {
      if (node) {
        node.getWorldPosition(this._tmpWorldPos);
      } else {
        this._tmpWorldPos.copy(this.shipPos).add(fallbackOffset);
      }
      this._spawnPlayerMissile(
        this._tmpWorldPos.x,
        this._tmpWorldPos.y,
        18.5,
        verticalKick,
        this.playerStats.missileDamage || MISSILE_BASE_DAMAGE
      );
    };

    launchSide(this.muzzleMissileL, 7.6, new THREE.Vector3(0.4, 0.75, 0));
    launchSide(this.muzzleMissileR, -7.6, new THREE.Vector3(0.4, -0.75, 0));
    if (this.audio) this.audio.playMissileLaunch();
  }

  _spawnPlayerMissile(x, y, vx, vy, damage) {
    if (this.missilePool.length === 0) {
      if (this.activeMissiles.length > 0) this._recycleMissile(0);
      else return;
    }
    const m = this.missilePool.pop();
    m.group.position.set(x, y, 0);
    m.vx = vx;
    m.vy = vy;
    m.speed = Math.hypot(vx, vy);
    m.damage = damage;
    m.age = 0;
    m.group.rotation.set(0, 0, Math.atan2(vy, vx));
    m.group.visible = true;

    for (const puff of m.trailPuffs) {
      puff.mesh.position.set(x, y, 0);
      puff.mesh.visible = true;
    }
    this.activeMissiles.push(m);
  }

  _recycleMissile(activeIdx) {
    const m = this.activeMissiles[activeIdx];
    m.group.visible = false;
    for (const puff of m.trailPuffs) {
      puff.mesh.visible = false;
    }
    this.activeMissiles.splice(activeIdx, 1);
    this.missilePool.push(m);
  }

  _findNearestMissileTarget(mx, my) {
    let bestX = null;
    let bestY = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.activeEnemies.length; i++) {
      const e = this.activeEnemies[i];
      const ex = e.root.position.x;
      const ey = e.root.position.y;
      if (ex < mx - 3.5) continue; // Prefer enemies ahead or flanking
      const dx = ex - mx;
      const dy = ey - my;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = ex;
        bestY = ey;
      }
    }

    if (this.boss.root && this.boss.state === 'fighting') {
      const bx = this.boss.root.position.x;
      const by = this.boss.root.position.y;
      const dx = bx - mx;
      const dy = by - my;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestX = bx;
        bestY = by;
      }
    }

    // Fallback: lock nearest ahead asteroid when no enemy or boss is active
    if (bestX === null && this.activeAsteroids.length > 0) {
      for (let i = 0; i < this.activeAsteroids.length; i++) {
        const a = this.activeAsteroids[i];
        const ax = a.mesh.position.x;
        const ay = a.mesh.position.y;
        if (ax < mx - 2.5) continue;
        const dx = ax - mx;
        const dy = ay - my;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = ax;
          bestY = ay;
        }
      }
    }

    return bestX !== null ? { x: bestX, y: bestY } : null;
  }

  _updatePlayerMissiles(dt, elapsed) {
    const cullMaxX = this.bounds.maxX + 11.0;
    const cullMinX = this.bounds.minX - 9.0;
    const minY = this.bounds.minY - 9.0;
    const maxY = this.bounds.maxY + 9.0;

    for (let i = this.activeMissiles.length - 1; i >= 0; i--) {
      const m = this.activeMissiles[i];
      m.age += dt;

      // Accelerate smoothly up to cruising missile speed
      m.speed = Math.min(MISSILE_MAX_SPEED, m.speed + 52.0 * dt);
      let heading = Math.atan2(m.vy, m.vx);

      // Soft Homing engages smoothly after a tiny 0.08s launch clearance arc
      if (m.age > 0.08) {
        const target = this._findNearestMissileTarget(m.group.position.x, m.group.position.y);
        if (target) {
          const desired = Math.atan2(target.y - m.group.position.y, target.x - m.group.position.x);
          let diff = desired - heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = MISSILE_TURN_RATE * dt;
          heading += THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
        } else {
          // Gently level out horizontally along +X if no targets on screen
          heading += (0 - heading) * Math.min(1, dt * 2.8);
        }
      }

      m.vx = Math.cos(heading) * m.speed;
      m.vy = Math.sin(heading) * m.speed;
      m.group.position.x += m.vx * dt;
      m.group.position.y += m.vy * dt;
      m.group.rotation.set(0, 0, heading);

      // Flickering amber-orange exhaust flame
      const flicker = 0.82 + Math.sin(elapsed * 58 + i * 2.1) * 0.22;
      m.flameMesh.scale.set(flicker, 1.0, 1.0);

      // Smooth orange smoke/ember trailing orbs following behind missile tail
      const tailX = m.group.position.x - Math.cos(heading) * 0.65;
      const tailY = m.group.position.y - Math.sin(heading) * 0.65;
      let prevX = tailX;
      let prevY = tailY;
      for (let p = 0; p < m.trailPuffs.length; p++) {
        const puff = m.trailPuffs[p];
        const follow = 1 - Math.exp(-dt * (22 - p * 4.5));
        puff.mesh.position.x += (prevX - puff.mesh.position.x) * follow;
        puff.mesh.position.y += (prevY - puff.mesh.position.y) * follow;
        prevX = puff.mesh.position.x;
        prevY = puff.mesh.position.y;
      }

      if (
        m.age > 3.6 ||
        m.group.position.x > cullMaxX ||
        m.group.position.x < cullMinX ||
        m.group.position.y < minY ||
        m.group.position.y > maxY
      ) {
        this._recycleMissile(i);
      }
    }
  }

  _recycleLaser(activeIdx) {
    const bolt = this.activeLasers[activeIdx];
    bolt.group.visible = false;
    this.activeLasers.splice(activeIdx, 1);
    this.laserPool.push(bolt);
  }

  // ===========================================================================
  // PHANTOM Secondary Weapon — Piercing Railgun Lance (Object Pooled)
  // ===========================================================================

  _firePhantomRailgun() {
    if (!this.shipPivot) return;
    this.shipPivot.updateMatrixWorld(true);

    if (this.muzzleRailCenter) {
      this.muzzleRailCenter.getWorldPosition(this._tmpWorldPos);
    } else {
      this._tmpWorldPos.copy(this.shipPos).add(new THREE.Vector3(2.3, 0, 0));
    }

    if (this.railgunPool.length === 0) {
      if (this.activeRailguns.length > 0) this._recycleRailgun(0);
      else return;
    }

    const r = this.railgunPool.pop();
    r.group.position.set(this._tmpWorldPos.x + 2.4, this._tmpWorldPos.y, 0.1);
    r.prevX = r.group.position.x;
    r.damage = this.playerStats.railgunDamage || RAILGUN_BASE_DAMAGE;
    r.hitTargets.clear();
    r.group.visible = true;
    this.activeRailguns.push(r);

    this.railgunFlashTimer = 0.11;
    this.screenShake = Math.max(this.screenShake, 0.12);
    if (this.audio) this.audio.playRailgunShot();
  }

  _recycleRailgun(activeIdx) {
    const r = this.activeRailguns[activeIdx];
    r.group.visible = false;
    r.hitTargets.clear();
    this.activeRailguns.splice(activeIdx, 1);
    this.railgunPool.push(r);
  }

  _updateRailgunBolts(dt) {
    const cullX = this.bounds.maxX + 14.0;
    for (let i = this.activeRailguns.length - 1; i >= 0; i--) {
      const r = this.activeRailguns[i];
      r.prevX = r.group.position.x;
      r.group.position.x += RAILGUN_SPEED * dt;
      if (r.group.position.x > cullX) {
        this._recycleRailgun(i);
      }
    }
  }

  // ===========================================================================
  // PHANTOM Active Ability — Phase Shift (Cloak + Invulnerable + Speed Boost)
  // ===========================================================================

  triggerPhaseShift() {
    const ps = this.phaseShift;
    if (
      !this.group.visible ||
      !this.playerAlive ||
      !ps.available ||
      ps.activeTimer > 0 ||
      ps.cooldownTimer > 0
    ) {
      return false;
    }

    ps.activeTimer = ps.duration;
    ps.cooldownTimer = ps.cooldown;
    ps.uiSyncTimer = 0;
    this._applyPhaseShiftVisuals(true, 0);
    this._spawnHitSpark(this.shipPos.x, this.shipPos.y, 0xe080ff);
    this.screenShake = Math.max(this.screenShake, 0.16);

    if (this.audio) this.audio.playPhaseShift();
    if (this.callbacks.onPickupToast) {
      this.callbacks.onPickupToast('PHASE', 'PHASE SHIFT!');
    }
    this._emitPhaseShiftToHUD();
    return true;
  }

  _applyPhaseShiftVisuals(active, elapsed) {
    const mats = this.shipModels.PHANTOM?.userData?.materials || this.shipModel?.userData?.materials || [];
    if (active) {
      const endingWarn =
        this.phaseShift.activeTimer > 0 && this.phaseShift.activeTimer < 0.25
          ? Math.sin(elapsed * 42) * 0.12
          : 0;
      const cloakOpacity = 0.36 + Math.sin(elapsed * 22) * 0.06 + endingWarn;
      for (const m of mats) {
        if (!this.phaseShift.cloakApplied) {
          m.transparent = true;
          m.depthWrite = false;
          m.needsUpdate = true;
        }
        m.opacity = THREE.MathUtils.clamp(cloakOpacity, 0.24, 0.56);
        if (m.emissive) {
          m.emissive.setHex(0xc84bff);
          m.emissiveIntensity = (m.userData.baseEmissiveIntensity ?? 0) > 0.2 ? 1.85 : 0.72;
        }
      }
      this.phaseShift.cloakApplied = true;
    } else if (this.phaseShift.cloakApplied) {
      for (const m of mats) {
        m.opacity = m.userData.baseOpacity ?? 1.0;
        m.transparent = Boolean(m.userData.baseTransparent);
        m.depthWrite = m.userData.baseDepthWrite !== undefined ? m.userData.baseDepthWrite : true;
        if (m.emissive) {
          m.emissive.setHex(m.userData.baseEmissiveHex ?? 0x000000);
          m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? 0;
        }
        m.needsUpdate = true;
      }
      this.phaseShift.cloakApplied = false;
    }
  }

  _updatePhaseShift(dt, elapsed) {
    const ps = this.phaseShift;
    if (!ps.available) return;

    let transition = false;
    if (ps.activeTimer > 0) {
      ps.activeTimer = Math.max(0, ps.activeTimer - dt);
      if (ps.activeTimer === 0) {
        this._applyPhaseShiftVisuals(false, elapsed);
        transition = true;
      } else {
        this._applyPhaseShiftVisuals(true, elapsed);
      }
    }

    if (ps.cooldownTimer > 0) {
      const prevCd = ps.cooldownTimer;
      ps.cooldownTimer = Math.max(0, ps.cooldownTimer - dt);
      if (prevCd > 0 && ps.cooldownTimer === 0) transition = true;
    }

    if (transition) {
      ps.uiSyncTimer = 0;
      this._emitPhaseShiftToHUD();
    } else if (ps.activeTimer > 0 || ps.cooldownTimer > 0) {
      ps.uiSyncTimer += dt;
      if (ps.uiSyncTimer >= 0.065) {
        ps.uiSyncTimer = 0;
        this._emitPhaseShiftToHUD();
      }
    }
  }

  _emitPhaseShiftToHUD() {
    if (this.callbacks.onPhaseShiftChange) {
      this.callbacks.onPhaseShiftChange({
        available: this.phaseShift.available,
        active: this.phaseShift.activeTimer > 0,
        activeTime: this.phaseShift.activeTimer,
        activeMax: this.phaseShift.duration,
        cooldown: this.phaseShift.cooldownTimer,
        cooldownMax: this.phaseShift.cooldown,
      });
    }
  }

  _updatePrimaryLasers(dt) {
    const cullX = this.bounds.maxX + 10.0;
    const minY = this.bounds.minY - 8.0;
    const maxY = this.bounds.maxY + 8.0;
    for (let i = this.activeLasers.length - 1; i >= 0; i--) {
      const bolt = this.activeLasers[i];
      bolt.group.position.x += bolt.vx * dt;
      bolt.group.position.y += bolt.vy * dt;
      if (
        bolt.group.position.x > cullX ||
        bolt.group.position.y < minY ||
        bolt.group.position.y > maxY
      ) {
        this._recycleLaser(i);
      }
    }
  }

  // ===========================================================================
  // Wave Spawner (ScoutDrone Swarms, StrikerGunships, MountedTurrets)
  // ===========================================================================

  _updateWaveSpawner(dt) {
    // Pause normal waves once Boss Warning / Boss Fight or Stage 2 Wave Clear has begun
    if (this.boss.state !== 'inactive' || this.stage2Complete) return;

    const ws = this.waveState;

    // 1. Drain timed spawns in current wave
    if (ws.pendingSpawns.length > 0) {
      for (let i = ws.pendingSpawns.length - 1; i >= 0; i--) {
        ws.pendingSpawns[i].delay -= dt;
        if (ws.pendingSpawns[i].delay <= 0) {
          const item = ws.pendingSpawns.splice(i, 1)[0];
          this._spawnEnemy(item);
        }
      }
      return;
    }

    // 2. When arena clears, trigger Boss Warning (Stage 1: VoidHarbinger | Stage 2: AsteroidCore | Stage 3: NovaSovereign) or next wave
    if (this.activeEnemies.length === 0) {
      ws.intermissionTimer -= dt;
      if (ws.intermissionTimer <= 0) {
        if (ws.waveIndex >= BOSS_TRIGGER_AFTER_WAVE) {
          this._startBossWarning();
        } else {
          this._queueNextWave();
        }
      }
    }
  }

  _queueNextWave() {
    const ws = this.waveState;
    ws.waveIndex += 1;
    if (this.callbacks.onWaveChange) {
      this.callbacks.onWaveChange(ws.waveIndex);
    }

    const pattern = (ws.waveIndex - 1) % 5;
    const minY = this.bounds.minY;
    const maxY = this.bounds.maxY;
    const midY = (minY + maxY) * 0.5;
    const spanY = maxY - minY;
    const spawns = [];

    if (this.currentStage === 5) {
      // Stage 5: Dyson Reactor — Grand Finale gauntlet with Dyson-Elite gunships, turrets & fast scouts
      if (ws.waveIndex === 1) {
        const laneY = midY + (Math.random() - 0.5) * spanY * 0.22;
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: i * 0.2, baseY: laneY, phase: i * 0.48, amp: 3.1, speed: 18.2 });
        }
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.45, baseY: midY + spanY * 0.2, holdX: this.bounds.maxX * 0.52, phase: 0.2, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.2, holdX: this.bounds.maxX * 0.62, phase: 2.4, elite: 'dyson' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 1.25, elite: 'dyson' });
      } else if (ws.waveIndex === 2) {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: 'dyson' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.55, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.45, baseY: midY + spanY * 0.24, holdX: this.bounds.maxX * 0.5, phase: 0.7, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.24, holdX: this.bounds.maxX * 0.6, phase: 2.9, elite: 'dyson' });
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.25 + i * 0.22, baseY: midY, phase: i * 0.6, amp: 3.2, speed: 18.4 });
        }
      } else {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: 'dyson' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.5, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.4, baseY: midY + spanY * 0.26, holdX: this.bounds.maxX * 0.48, phase: 0.3, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.85, baseY: midY, holdX: this.bounds.maxX * 0.6, phase: 1.6, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 1.35, baseY: midY - spanY * 0.26, holdX: this.bounds.maxX * 0.54, phase: 3.0, elite: 'dyson' });
        for (let i = 0; i < 7; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.55 + i * 0.2, baseY: i % 2 === 0 ? midY + spanY * 0.14 : midY - spanY * 0.14, phase: i * 0.5, amp: 3.0, speed: 18.8 });
        }
      }
      ws.pendingSpawns = spawns;
      ws.intermissionTimer = 1.1;
      return;
    }

    if (this.currentStage === 4) {
      // Stage 4: Cryo Orbit — agile glacial gauntlet with Cryo-Elite gunships, turrets & fast scouts
      if (ws.waveIndex === 1) {
        const laneY = midY + (Math.random() - 0.5) * spanY * 0.22;
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: i * 0.2, baseY: laneY, phase: i * 0.48, amp: 3.1, speed: 18.0 });
        }
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.45, baseY: midY + spanY * 0.2, holdX: this.bounds.maxX * 0.52, phase: 0.2, elite: 'cryo' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.2, holdX: this.bounds.maxX * 0.62, phase: 2.4, elite: 'cryo' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 1.25, elite: 'cryo' });
      } else if (ws.waveIndex === 2) {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: 'cryo' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.55, elite: 'cryo' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.45, baseY: midY + spanY * 0.24, holdX: this.bounds.maxX * 0.5, phase: 0.7, elite: 'cryo' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.24, holdX: this.bounds.maxX * 0.6, phase: 2.9, elite: 'cryo' });
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.25 + i * 0.22, baseY: midY, phase: i * 0.6, amp: 3.2, speed: 18.2 });
        }
      } else {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: 'cryo' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.5, elite: 'cryo' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.4, baseY: midY + spanY * 0.26, holdX: this.bounds.maxX * 0.48, phase: 0.3, elite: 'cryo' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.85, baseY: midY, holdX: this.bounds.maxX * 0.6, phase: 1.6, elite: 'cryo' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 1.35, baseY: midY - spanY * 0.26, holdX: this.bounds.maxX * 0.54, phase: 3.0, elite: 'cryo' });
        for (let i = 0; i < 7; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.55 + i * 0.2, baseY: i % 2 === 0 ? midY + spanY * 0.14 : midY - spanY * 0.14, phase: i * 0.5, amp: 3.0, speed: 18.6 });
        }
      }
      ws.pendingSpawns = spawns;
      ws.intermissionTimer = 1.1;
      return;
    }

    if (this.currentStage === 3) {
      // Stage 3: Nova Core — final gauntlet: dense formations, Elite (crimson-gold, 1.25x HP) gunships & turrets
      if (ws.waveIndex === 1) {
        const laneY = midY + (Math.random() - 0.5) * spanY * 0.22;
        for (let i = 0; i < 7; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: i * 0.2, baseY: laneY, phase: i * 0.48, amp: 3.2, speed: 17.5 });
        }
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.4, baseY: midY + spanY * 0.2, holdX: this.bounds.maxX * 0.5, phase: 0.2, elite: true });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.2, holdX: this.bounds.maxX * 0.62, phase: 2.4, elite: true });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 1.3, elite: true });
      } else if (ws.waveIndex === 2) {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: true });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.6, elite: true });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.5, baseY: midY + spanY * 0.24, holdX: this.bounds.maxX * 0.5, phase: 0.7, elite: true });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 1.0, baseY: midY - spanY * 0.24, holdX: this.bounds.maxX * 0.6, phase: 2.9, elite: true });
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.3 + i * 0.22, baseY: midY, phase: i * 0.6, amp: 3.3, speed: 18.0 });
        }
      } else {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: true });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.5, elite: true });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.4, baseY: midY + spanY * 0.26, holdX: this.bounds.maxX * 0.48, phase: 0.3, elite: true });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.9, baseY: midY, holdX: this.bounds.maxX * 0.6, phase: 1.6, elite: true });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 1.4, baseY: midY - spanY * 0.26, holdX: this.bounds.maxX * 0.54, phase: 3.0, elite: true });
        for (let i = 0; i < 8; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.6 + i * 0.2, baseY: i % 2 === 0 ? midY + spanY * 0.14 : midY - spanY * 0.14, phase: i * 0.5, amp: 3.0, speed: 18.5 });
        }
      }
      ws.pendingSpawns = spawns;
      ws.intermissionTimer = 1.1;
      return;
    }

    if (this.currentStage === 2) {
      // Stage 2: Asteroid Belt — tighter, tougher enemy formations with more Gunships & Turrets
      if (ws.waveIndex === 1) {
        const laneY = midY + (Math.random() - 0.5) * spanY * 0.28;
        for (let i = 0; i < 5; i++) {
          spawns.push({
            type: 'SCOUT_DRONE',
            delay: i * 0.24,
            baseY: laneY,
            phase: i * 0.52,
            amp: 3.1,
            speed: 16.5,
          });
        }
        spawns.push({
          type: 'STRIKER_GUNSHIP',
          delay: 0.55,
          baseY: midY + spanY * 0.16,
          holdX: this.bounds.maxX * 0.56,
          phase: 0.4,
        });
      } else if (ws.waveIndex === 2) {
        spawns.push({
          type: 'STRIKER_GUNSHIP',
          delay: 0.1,
          baseY: midY + spanY * 0.24,
          holdX: this.bounds.maxX * 0.5,
          phase: 0.2,
        });
        spawns.push({
          type: 'STRIKER_GUNSHIP',
          delay: 0.55,
          baseY: midY - spanY * 0.24,
          holdX: this.bounds.maxX * 0.62,
          phase: 2.3,
        });
        spawns.push({
          type: 'MOUNTED_TURRET',
          mountSide: 'bottom',
          delay: 0.85,
        });
        for (let i = 0; i < 4; i++) {
          spawns.push({
            type: 'SCOUT_DRONE',
            delay: 1.15 + i * 0.26,
            baseY: midY,
            phase: i * 0.65,
            amp: 3.0,
            speed: 16.8,
          });
        }
      } else {
        // Wave 3: Full Asteroid Belt Gauntlet (Top + Bottom Turrets, Twin Gunships, 6 Fast Scouts)
        spawns.push({
          type: 'MOUNTED_TURRET',
          mountSide: 'bottom',
          delay: 0.1,
        });
        spawns.push({
          type: 'STRIKER_GUNSHIP',
          delay: 0.45,
          baseY: midY + spanY * 0.22,
          holdX: this.bounds.maxX * 0.52,
          phase: 0.8,
        });
        spawns.push({
          type: 'MOUNTED_TURRET',
          mountSide: 'top',
          delay: 0.85,
        });
        spawns.push({
          type: 'STRIKER_GUNSHIP',
          delay: 1.05,
          baseY: midY - spanY * 0.22,
          holdX: this.bounds.maxX * 0.62,
          phase: 2.9,
        });
        for (let i = 0; i < 6; i++) {
          spawns.push({
            type: 'SCOUT_DRONE',
            delay: 1.4 + i * 0.24,
            baseY: midY,
            phase: i * 0.55,
            amp: 3.2,
            speed: 17.2,
          });
        }
      }

      ws.pendingSpawns = spawns;
      ws.intermissionTimer = 1.2;
      return;
    }

    if (pattern === 0) {
      // Wave A: Classic 4-ship ScoutDrone Sine Wave Squad
      const laneY = midY + (Math.random() - 0.5) * spanY * 0.35;
      for (let i = 0; i < 4; i++) {
        spawns.push({
          type: 'SCOUT_DRONE',
          delay: i * 0.32,
          baseY: laneY,
          phase: i * 0.55,
          amp: 2.9,
          speed: 14.2,
        });
      }
    } else if (pattern === 1) {
      // Wave B: StrikerGunship Mid-Range Suppressor + 3 Scout Escorts
      spawns.push({
        type: 'STRIKER_GUNSHIP',
        delay: 0.1,
        baseY: midY + 1.8,
        holdX: this.bounds.maxX * 0.56,
        phase: 0,
      });
      for (let i = 0; i < 3; i++) {
        spawns.push({
          type: 'SCOUT_DRONE',
          delay: 0.95 + i * 0.34,
          baseY: midY - spanY * 0.22,
          phase: i * 0.6,
          amp: 2.4,
          speed: 15.0,
        });
      }
    } else if (pattern === 2) {
      // Wave C: Orbital Perimeter MountedTurrets (Bottom + Top) + 4 ScoutDrones weaving center
      spawns.push({
        type: 'MOUNTED_TURRET',
        mountSide: 'bottom',
        delay: 0.15,
      });
      spawns.push({
        type: 'MOUNTED_TURRET',
        mountSide: 'top',
        delay: 1.45,
      });
      for (let i = 0; i < 4; i++) {
        spawns.push({
          type: 'SCOUT_DRONE',
          delay: 0.7 + i * 0.34,
          baseY: midY,
          phase: i * 0.7,
          amp: 2.6,
          speed: 14.5,
        });
      }
    } else if (pattern === 3) {
      // Wave D: Twin StrikerGunship Pincer + 5 Fast ScoutDrones
      spawns.push({
        type: 'STRIKER_GUNSHIP',
        delay: 0.1,
        baseY: midY + spanY * 0.24,
        holdX: this.bounds.maxX * 0.52,
        phase: 0.3,
      });
      spawns.push({
        type: 'STRIKER_GUNSHIP',
        delay: 0.65,
        baseY: midY - spanY * 0.24,
        holdX: this.bounds.maxX * 0.64,
        phase: 2.6,
      });
      for (let i = 0; i < 5; i++) {
        spawns.push({
          type: 'SCOUT_DRONE',
          delay: 1.4 + i * 0.28,
          baseY: midY,
          phase: i * 0.5,
          amp: 3.2,
          speed: 15.6,
        });
      }
    } else {
      // Wave E: Combined Perimeter Blitz (Top/Bottom Turrets + Gunship + 4 Scouts)
      spawns.push({
        type: 'MOUNTED_TURRET',
        mountSide: 'bottom',
        delay: 0.1,
      });
      spawns.push({
        type: 'STRIKER_GUNSHIP',
        delay: 0.5,
        baseY: midY + 0.8,
        holdX: this.bounds.maxX * 0.58,
        phase: 1.1,
      });
      spawns.push({
        type: 'MOUNTED_TURRET',
        mountSide: 'top',
        delay: 1.5,
      });
      for (let i = 0; i < 4; i++) {
        spawns.push({
          type: 'SCOUT_DRONE',
          delay: 1.1 + i * 0.3,
          baseY: midY - 1.5,
          phase: i * 0.65,
          amp: 2.7,
          speed: 15.2,
        });
      }
    }

    ws.pendingSpawns = spawns;
    ws.intermissionTimer = Math.max(1.25, 2.05 - ws.waveIndex * 0.08);
  }

  _spawnEnemy(cfg) {
    const poolKey =
      cfg.type === 'MOUNTED_TURRET'
        ? cfg.mountSide === 'top'
          ? 'MOUNTED_TURRET_TOP'
          : 'MOUNTED_TURRET_BOTTOM'
        : cfg.type;

    const pool = this.enemyPools[poolKey];
    if (!pool || pool.length === 0) return;

    const enemy = pool.pop();
    const spec = ENEMY_SPECS[cfg.type];

    enemy.hp = spec.maxHp;
    enemy.maxHp = spec.maxHp;
    enemy.score = spec.score;
    enemy.hitRadius = spec.hitRadius;
    enemy.contactDamage = spec.contactDamage;
    enemy.age = 0;
    enemy.phase = cfg.phase ?? Math.random() * Math.PI * 2;
    enemy.hitFlashTimer = 0;
    if (cfg.elite) {
      enemy.hp = Math.round(spec.maxHp * ELITE_HP_MULT);
      enemy.maxHp = enemy.hp;
      enemy.score = Math.round(spec.score * ELITE_HP_MULT);
    }
    this._applyEliteTint(enemy, cfg.elite || false);
    this._resetEnemyMaterials(enemy);

    const spawnX = this.bounds.maxX + 7.2;

    if (cfg.type === 'SCOUT_DRONE') {
      enemy.baseY = THREE.MathUtils.clamp(cfg.baseY ?? 0, this.bounds.minY + 2.6, this.bounds.maxY - 2.6);
      enemy.vx = -(cfg.speed ?? 14.5);
      enemy.amp = cfg.amp ?? 2.8;
      enemy.state = 'fly';
      enemy.root.position.set(spawnX, enemy.baseY, 0);
      enemy.root.rotation.set(0, 0, 0);
    } else if (cfg.type === 'STRIKER_GUNSHIP') {
      enemy.baseY = THREE.MathUtils.clamp(cfg.baseY ?? 0, this.bounds.minY + 2.5, this.bounds.maxY - 2.5);
      enemy.holdX = cfg.holdX ?? this.bounds.maxX * 0.56;
      enemy.holdDuration = 8.0;
      enemy.vx = -12.5;
      enemy.state = 'enter';
      enemy.fireCooldown = 1.05;
      enemy.burstRemaining = 0;
      enemy.burstTimer = 0;
      enemy.root.position.set(spawnX + 1.5, enemy.baseY, 0);
      enemy.root.rotation.set(0, 0, 0);
    } else if (cfg.type === 'MOUNTED_TURRET') {
      const edgeY =
        enemy.mountSide === 'top' ? this.bounds.maxY + 0.35 : this.bounds.minY - 0.35;
      enemy.baseY = edgeY;
      enemy.vx = -4.6;
      enemy.state = 'drift';
      enemy.fireCooldown = 1.15;
      enemy.root.position.set(spawnX + 1.0, edgeY, 0);
      enemy.root.rotation.set(0, 0, 0);
      if (enemy.turretAimPivot) {
        enemy.turretAimPivot.rotation.set(0, 0, 0);
      }
    }

    enemy.root.visible = true;
    this.activeEnemies.push(enemy);
  }

  _recycleEnemy(activeIdx) {
    const enemy = this.activeEnemies[activeIdx];
    this._resetEnemyMaterials(enemy);
    enemy.root.visible = false;
    this.activeEnemies.splice(activeIdx, 1);
    this.enemyPools[enemy.poolKey].push(enemy);
  }

  // ===========================================================================
  // Enemy AI, Aiming, Hit Flash & Enemy Plasma Projectiles
  // ===========================================================================

  _updateEnemies(dt, elapsed) {
    const cullLeftX = this.bounds.minX - 9.0;

    for (let i = this.activeEnemies.length - 1; i >= 0; i--) {
      const e = this.activeEnemies[i];
      e.age += dt;

      // Update Hit Flash decay
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        if (e.hitFlashTimer === 0) {
          this._resetEnemyMaterials(e);
        }
      }

      if (e.type === 'SCOUT_DRONE') {
        e.root.position.x += e.vx * dt;
        const targetY = e.baseY + Math.sin(e.age * 4.1 + e.phase) * e.amp;
        const prevY = e.root.position.y;
        e.root.position.y = THREE.MathUtils.clamp(targetY, this.bounds.minY + 0.6, this.bounds.maxY - 0.6);
        const dyRate = (e.root.position.y - prevY) / Math.max(dt, 0.001);
        // Agile 2.5D bank roll around X
        e.root.rotation.x = THREE.MathUtils.clamp(-dyRate * 0.045, -0.62, 0.62);
        e.root.rotation.z = THREE.MathUtils.clamp(-dyRate * 0.015, -0.22, 0.22);
      } else if (e.type === 'STRIKER_GUNSHIP') {
        if (e.state === 'enter') {
          e.root.position.x += e.vx * dt;
          if (e.root.position.x <= e.holdX) {
            e.root.position.x = e.holdX;
            e.state = 'hold';
            e.age = 0;
          }
        } else if (e.state === 'hold') {
          const strafeY = e.baseY + Math.sin(e.age * 1.45 + e.phase) * 2.5;
          const prevY = e.root.position.y;
          e.root.position.y = THREE.MathUtils.clamp(strafeY, this.bounds.minY + 1.4, this.bounds.maxY - 1.4);
          const dyRate = (e.root.position.y - prevY) / Math.max(dt, 0.001);
          e.root.rotation.x = THREE.MathUtils.clamp(-dyRate * 0.04, -0.35, 0.35);

          // Rhythmic 2-round plasma bursts toward player
          if (this.playerAlive) {
            e.fireCooldown -= dt;
            if (e.fireCooldown <= 0 && e.burstRemaining === 0) {
              e.burstRemaining = 2;
              e.burstTimer = 0;
              e.fireCooldown = 1.85;
            }
            if (e.burstRemaining > 0) {
              e.burstTimer -= dt;
              if (e.burstTimer <= 0) {
                this._fireGunshipPlasma(e);
                e.burstRemaining -= 1;
                e.burstTimer = 0.24;
              }
            }
          }

          if (e.age >= e.holdDuration) {
            e.state = 'leave';
          }
        } else {
          // Leave smoothly off left edge
          e.root.position.x -= 13.5 * dt;
        }
      } else if (e.type === 'MOUNTED_TURRET') {
        e.root.position.x += e.vx * dt;

        // Smoothly rotate turret barrels toward player in XY plane
        if (e.turretAimPivot && this.playerAlive) {
          const dx = this.shipPos.x - e.root.position.x;
          const dy = this.shipPos.y - e.root.position.y;
          // Native barrels point -X: bottom mount uses atan2(-dy, -dx); flipped top mount uses atan2(dy, -dx)
          const rawAngle =
            e.mountSide === 'top' ? Math.atan2(dy, -dx) : Math.atan2(-dy, -dx);
          const clampedAngle = THREE.MathUtils.clamp(rawAngle, -1.25, 0.12);
          e.turretAimPivot.rotation.z += (clampedAngle - e.turretAimPivot.rotation.z) * (1 - Math.exp(-dt * 8.0));
        }

        // Fire aimed amber plasma volley while inside visible arena
        if (
          this.playerAlive &&
          e.root.position.x < this.bounds.maxX + 1.0 &&
          e.root.position.x > this.bounds.minX + 1.5
        ) {
          e.fireCooldown -= dt;
          if (e.fireCooldown <= 0) {
            this._fireTurretPlasma(e);
            e.fireCooldown = 1.65;
          }
        }
      }

      if (e.root.position.x < cullLeftX) {
        this._recycleEnemy(i);
      }
    }
  }

  _fireGunshipPlasma(enemy) {
    enemy.root.updateMatrixWorld(true);
    const muzzle = enemy.muzzles[0] || null;
    if (muzzle) {
      muzzle.getWorldPosition(this._tmpWorldPos);
    } else {
      this._tmpWorldPos.copy(enemy.root.position).add(new THREE.Vector3(-1.8, 0, 0));
    }

    const dx = this.shipPos.x - this._tmpWorldPos.x;
    const dy = this.shipPos.y - this._tmpWorldPos.y;
    const len = Math.hypot(dx, dy) || 1;
    // Slight angular clamp so gunship always shoots generally leftward toward player
    const speed = 22.5;
    const dirX = Math.min(-0.45, dx / len);
    const dirY = dy / len;
    const norm = Math.hypot(dirX, dirY) || 1;

    this._spawnEnemyBullet(
      this._tmpWorldPos.x,
      this._tmpWorldPos.y,
      (dirX / norm) * speed,
      (dirY / norm) * speed,
      14,
      0xff4d4d
    );
  }

  _fireTurretPlasma(enemy) {
    enemy.root.updateMatrixWorld(true);
    const muzzles = enemy.muzzles.length > 0 ? enemy.muzzles : [null];
    const speed = 20.5;

    for (const muzzle of muzzles) {
      if (muzzle) {
        muzzle.getWorldPosition(this._tmpWorldPos);
      } else {
        this._tmpWorldPos.copy(enemy.root.position);
      }
      const dx = this.shipPos.x - this._tmpWorldPos.x;
      const dy = this.shipPos.y - this._tmpWorldPos.y;
      const len = Math.hypot(dx, dy) || 1;
      this._spawnEnemyBullet(
        this._tmpWorldPos.x,
        this._tmpWorldPos.y,
        (dx / len) * speed,
        (dy / len) * speed,
        15,
        0xffb300
      );
    }
  }

  _spawnEnemyBullet(x, y, vx, vy, damage, colorHex = 0xff4d4d) {
    if (this.enemyBulletPool.length === 0) {
      if (this.activeEnemyBullets.length > 0) this._recycleEnemyBullet(0);
      else return;
    }
    const b = this.enemyBulletPool.pop();
    b.mesh.position.set(x, y, 0);
    b.vx = vx;
    b.vy = vy;
    b.damage = damage;
    b.haloMat.color.setHex(colorHex);
    b.mesh.visible = true;
    this.activeEnemyBullets.push(b);
  }

  _recycleEnemyBullet(activeIdx) {
    const b = this.activeEnemyBullets[activeIdx];
    b.mesh.visible = false;
    this.activeEnemyBullets.splice(activeIdx, 1);
    this.enemyBulletPool.push(b);
  }

  _updateEnemyBullets(dt) {
    const minX = this.bounds.minX - 9.0;
    const maxX = this.bounds.maxX + 11.0;
    const minY = this.bounds.minY - 8.0;
    const maxY = this.bounds.maxY + 8.0;

    for (let i = this.activeEnemyBullets.length - 1; i >= 0; i--) {
      const b = this.activeEnemyBullets[i];
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;

      if (
        b.mesh.position.x < minX ||
        b.mesh.position.x > maxX ||
        b.mesh.position.y < minY ||
        b.mesh.position.y > maxY
      ) {
        this._recycleEnemyBullet(i);
      }
    }
  }

  // ===========================================================================
  // Combat Collision Resolution (Lasers vs Enemies, Bullets/Enemies vs Player)
  // ===========================================================================

  _resolveCollisions() {
    // 1. Player Cyan/Spread Lasers vs Active Enemies
    for (let li = this.activeLasers.length - 1; li >= 0; li--) {
      const laser = this.activeLasers[li];
      const lx = laser.group.position.x;
      const ly = laser.group.position.y;
      let consumed = false;

      for (let ei = this.activeEnemies.length - 1; ei >= 0; ei--) {
        const enemy = this.activeEnemies[ei];
        const ex = enemy.root.position.x;
        const ey = enemy.root.position.y;
        const dx = lx - ex;
        const dy = ly - ey;
        const hitR = enemy.hitRadius + 0.65;

        if (dx * dx + dy * dy <= hitR * hitR) {
          this._recycleLaser(li);
          consumed = true;
          this._damageEnemy(ei, this.playerStats.laserDamage, lx, ly);
          break;
        }
      }

      if (consumed) continue;

      // 1b. Player Lasers vs Active Boss (invulnerable while entering, damageable while fighting)
      if (this.boss.root && (this.boss.state === 'entering' || this.boss.state === 'fighting')) {
        const bSpec = this.boss.spec || BOSS_SPEC;
        const bx = this.boss.root.position.x;
        const by = this.boss.root.position.y;
        const dx = (lx - bx) / (bSpec.hitRadiusX + 0.7);
        const dy = (ly - by) / (bSpec.hitRadiusY + 0.6);
        if (dx * dx + dy * dy <= 1.0) {
          this._recycleLaser(li);
          if (this.boss.state === 'fighting') {
            this._damageBoss(this.playerStats.laserDamage, lx, ly);
          } else {
            // Deflected spark while boss is gliding into battle position
            this._spawnHitSpark(lx, ly, 0x99d6ff);
          }
          continue;
        }
      }

      // 1b-2. Player Lasers vs Stage 2 Destructible Asteroids
      for (let ai = this.activeAsteroids.length - 1; ai >= 0; ai--) {
        const ast = this.activeAsteroids[ai];
        const dx = lx - ast.mesh.position.x;
        const dy = ly - ast.mesh.position.y;
        const hitR = ast.hitRadius + 0.55;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this._recycleLaser(li);
          this._damageAsteroid(ai, this.playerStats.laserDamage, lx, ly);
          consumed = true;
          break;
        }
      }
      if (consumed) continue;

      // 1b-3. Player Lasers vs Stage 3 Destructible Plasma Mines
      for (let mi = this.activeMines.length - 1; mi >= 0; mi--) {
        const mine = this.activeMines[mi];
        const dx = lx - mine.group.position.x;
        const dy = ly - mine.group.position.y;
        const hitR = mine.hitRadius + 0.55;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this._recycleLaser(li);
          this._damageMine(mi, this.playerStats.laserDamage, lx, ly);
          consumed = true;
          break;
        }
      }
      if (consumed) continue;
    }

    // 1c. TITAN Soft-Homing Micro-Missiles vs Active Enemies, Boss & Asteroids
    for (let mi = this.activeMissiles.length - 1; mi >= 0; mi--) {
      const missile = this.activeMissiles[mi];
      const mx = missile.group.position.x;
      const my = missile.group.position.y;
      const mDmg = missile.damage;
      let hit = false;

      for (let ei = this.activeEnemies.length - 1; ei >= 0; ei--) {
        const enemy = this.activeEnemies[ei];
        const dx = mx - enemy.root.position.x;
        const dy = my - enemy.root.position.y;
        const hitR = enemy.hitRadius + 0.85;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this._recycleMissile(mi);
          this._spawnHitSpark(mx, my, 0xff8c24);
          this._spawnExplosion(mx, my, 0.2, 0.54);
          this._damageEnemy(ei, mDmg, mx, my);
          hit = true;
          break;
        }
      }
      if (hit) continue;

      if (this.boss.root && (this.boss.state === 'entering' || this.boss.state === 'fighting')) {
        const bSpec = this.boss.spec || BOSS_SPEC;
        const bx = this.boss.root.position.x;
        const by = this.boss.root.position.y;
        const dx = (mx - bx) / (bSpec.hitRadiusX + 0.85);
        const dy = (my - by) / (bSpec.hitRadiusY + 0.75);
        if (dx * dx + dy * dy <= 1.0) {
          this._recycleMissile(mi);
          this._spawnHitSpark(mx, my, 0xff8c24);
          this._spawnExplosion(mx, my, 0.3, 0.6);
          if (this.boss.state === 'fighting') {
            this._damageBoss(mDmg, mx, my);
          }
          continue;
        }
      }

      for (let ai = this.activeAsteroids.length - 1; ai >= 0; ai--) {
        const ast = this.activeAsteroids[ai];
        const dx = mx - ast.mesh.position.x;
        const dy = my - ast.mesh.position.y;
        const hitR = ast.hitRadius + 0.8;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this._recycleMissile(mi);
          this._spawnHitSpark(mx, my, 0xff8c24);
          this._spawnExplosion(mx, my, 0.2, 0.5);
          this._damageAsteroid(ai, mDmg, mx, my);
          hit = true;
          break;
        }
      }
      if (hit) continue;

      for (let mni = this.activeMines.length - 1; mni >= 0; mni--) {
        const mine = this.activeMines[mni];
        const dx = mx - mine.group.position.x;
        const dy = my - mine.group.position.y;
        const hitR = mine.hitRadius + 0.8;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this._recycleMissile(mi);
          this._damageMine(mni, mDmg, mx, my);
          break;
        }
      }
    }

    // 1d. PHANTOM Piercing Railgun Lances (swept collision, passes through multiple targets!)
    for (let ri = this.activeRailguns.length - 1; ri >= 0; ri--) {
      const rail = this.activeRailguns[ri];
      const rx = rail.group.position.x;
      const ry = rail.group.position.y;
      const spanMinX = Math.min(rail.prevX, rx) - 2.6;
      const spanMaxX = Math.max(rail.prevX, rx) + 2.8;
      const rDmg = rail.damage;

      // Enemies (do NOT consume bolt)
      for (let ei = this.activeEnemies.length - 1; ei >= 0; ei--) {
        const enemy = this.activeEnemies[ei];
        if (rail.hitTargets.has(enemy)) continue;
        const ex = enemy.root.position.x;
        const ey = enemy.root.position.y;
        const er = enemy.hitRadius + 0.55;
        if (ex >= spanMinX - er && ex <= spanMaxX + er && Math.abs(ey - ry) <= er + 0.55) {
          rail.hitTargets.add(enemy);
          this._spawnHitSpark(ex, ry, 0xe080ff);
          this._damageEnemy(ei, rDmg, ex, ry);
        }
      }

      // Boss (do NOT consume bolt)
      if (this.boss.root && (this.boss.state === 'entering' || this.boss.state === 'fighting')) {
        if (!rail.hitTargets.has(this.boss)) {
          const bSpec = this.boss.spec || BOSS_SPEC;
          const bx = this.boss.root.position.x;
          const by = this.boss.root.position.y;
          const rxPad = bSpec.hitRadiusX + 0.7;
          const ryPad = bSpec.hitRadiusY + 0.55;
          if (bx >= spanMinX - rxPad && bx <= spanMaxX + rxPad && Math.abs(by - ry) <= ryPad) {
            rail.hitTargets.add(this.boss);
            this._spawnHitSpark(bx - bSpec.hitRadiusX * 0.4, ry, 0xe080ff);
            if (this.boss.state === 'fighting') {
              this._damageBoss(rDmg, bx, ry);
            }
          }
        }
      }

      // Stage 2 Destructible Asteroids (do NOT consume bolt)
      for (let ai = this.activeAsteroids.length - 1; ai >= 0; ai--) {
        const ast = this.activeAsteroids[ai];
        if (rail.hitTargets.has(ast)) continue;
        const ax = ast.mesh.position.x;
        const ay = ast.mesh.position.y;
        const ar = ast.hitRadius + 0.55;
        if (ax >= spanMinX - ar && ax <= spanMaxX + ar && Math.abs(ay - ry) <= ar + 0.55) {
          rail.hitTargets.add(ast);
          this._spawnHitSpark(ax, ry, 0xe080ff);
          this._damageAsteroid(ai, rDmg, ax, ry);
        }
      }

      // Stage 3 Plasma Mines (do NOT consume bolt)
      for (let mni = this.activeMines.length - 1; mni >= 0; mni--) {
        const mine = this.activeMines[mni];
        if (rail.hitTargets.has(mine)) continue;
        const mxp = mine.group.position.x;
        const myp = mine.group.position.y;
        const mr = mine.hitRadius + 0.55;
        if (mxp >= spanMinX - mr && mxp <= spanMaxX + mr && Math.abs(myp - ry) <= mr + 0.55) {
          rail.hitTargets.add(mine);
          this._damageMine(mni, rDmg, mxp, ry);
        }
      }
    }

    // 2. Enemy Plasma Bullets vs Player Ship (skipped during Invulnerability Frames or Phase Shift)
    const playerInvuln = this.invulnTimer > 0 || this.phaseShift.activeTimer > 0;
    if (!playerInvuln && this.playerAlive) {
      const px = this.shipPos.x;
      const py = this.shipPos.y;

      for (let bi = this.activeEnemyBullets.length - 1; bi >= 0; bi--) {
        const b = this.activeEnemyBullets[bi];
        const dx = b.mesh.position.x - px;
        const dy = b.mesh.position.y - py;
        const hitR = this.playerHitRadius + 0.45;
        if (dx * dx + dy * dy <= hitR * hitR) {
          const dmg = b.damage;
          this._spawnHitSpark(b.mesh.position.x, b.mesh.position.y, 0xff5533);
          this._recycleEnemyBullet(bi);
          this._applyPlayerDamage(dmg);
          break;
        }
      }
    }

    // 2b. Boss Phase 2 Heavy Void Beam vs Player Ship
    if (
      !playerInvuln &&
      this.invulnTimer <= 0 &&
      this.playerAlive &&
      this.boss.state === 'fighting' &&
      this.boss.beamState === 'firing' &&
      this.boss.beamGroup
    ) {
      const beamY = this.boss.beamGroup.position.y;
      const beamStartX = this.boss.beamGroup.position.x;
      if (this.shipPos.x < beamStartX + 0.5 && Math.abs(this.shipPos.y - beamY) < 1.38) {
        this._spawnHitSpark(this.shipPos.x, this.shipPos.y, 0xff3b3b);
        this._applyPlayerDamage(24);
      }
    }

    // 3. Enemy Hull Collision vs Player Ship (skipped during Invulnerability Frames or Phase Shift)
    if (!playerInvuln && this.invulnTimer <= 0 && this.playerAlive) {
      const px = this.shipPos.x;
      const py = this.shipPos.y;

      for (let ei = this.activeEnemies.length - 1; ei >= 0; ei--) {
        const e = this.activeEnemies[ei];
        const dx = e.root.position.x - px;
        const dy = e.root.position.y - py;
        const hitR = this.playerHitRadius + e.hitRadius * 0.72;
        if (dx * dx + dy * dy <= hitR * hitR) {
          const dmg = e.contactDamage;
          // Ramming also deals heavy shock damage to the enemy
          this._damageEnemy(ei, 35, px + dx * 0.5, py + dy * 0.5);
          this._applyPlayerDamage(dmg);
          break;
        }
      }

      // 3b. Boss Hull Contact vs Player Ship
      if (this.invulnTimer <= 0 && this.boss.root && this.boss.state === 'fighting') {
        const bSpec = this.boss.spec || BOSS_SPEC;
        const dx = (px - this.boss.root.position.x) / (bSpec.hitRadiusX * 0.82 + this.playerHitRadius);
        const dy = (py - this.boss.root.position.y) / (bSpec.hitRadiusY * 0.82 + this.playerHitRadius);
        if (dx * dx + dy * dy <= 1.0) {
          this._applyPlayerDamage(bSpec.contactDamage);
        }
      }

      // 3c. Stage 2 Destructible Asteroid Collision vs Player Ship (damage + knockback bounce)
      if (this.invulnTimer <= 0 && this.playerAlive) {
        for (let ai = this.activeAsteroids.length - 1; ai >= 0; ai--) {
          const ast = this.activeAsteroids[ai];
          const dx = ast.mesh.position.x - px;
          const dy = ast.mesh.position.y - py;
          const hitR = this.playerHitRadius + ast.hitRadius * 0.85;
          if (dx * dx + dy * dy <= hitR * hitR) {
            const dmg = ast.contactDamage;
            // Bounce asteroid outward & spin harder on impact
            ast.vx = Math.abs(ast.vx) * 0.65 + 7.5;
            ast.vy = (dy >= 0 ? 1 : -1) * (8.5 + Math.random() * 3.5);
            ast.rotX *= 1.8;
            ast.rotY *= 1.8;
            ast.knocked = true;
            this._damageAsteroid(ai, 25, px + dx * 0.5, py + dy * 0.5);
            this._applyPlayerDamage(dmg);
            break;
          }
        }
      }

      // 3d. Stage 3 Plasma Mine contact vs Player Ship (damage + knockback bounce)
      if (this.invulnTimer <= 0 && this.playerAlive) {
        for (let mi = this.activeMines.length - 1; mi >= 0; mi--) {
          const mine = this.activeMines[mi];
          const dx = mine.group.position.x - px;
          const dy = mine.group.position.y - py;
          const hitR = this.playerHitRadius + mine.hitRadius * 0.85;
          if (dx * dx + dy * dy <= hitR * hitR) {
            mine.vx = Math.abs(mine.vx) * 0.6 + 8.0;
            mine.vy = (dy >= 0 ? 1 : -1) * (8.0 + Math.random() * 3.0);
            this._damageMine(mi, 20, px + dx * 0.5, py + dy * 0.5);
            this._applyPlayerDamage(MINE_CONTACT_DAMAGE);
            break;
          }
        }
      }
    }
  }

  _damageEnemy(activeIdx, dmg, hitX, hitY) {
    const enemy = this.activeEnemies[activeIdx];
    enemy.hp -= dmg;

    if (enemy.hp <= 0) {
      const pos = enemy.root.position;
      const burstScale = enemy.type === 'SCOUT_DRONE' ? 0.95 : 1.35;
      this._spawnExplosion(pos.x, pos.y, pos.z, burstScale);
      if (this.audio) this.audio.playEnemyExplosion(burstScale);
      this.screenShake = Math.max(this.screenShake, enemy.type === 'SCOUT_DRONE' ? 0.16 : 0.30);

      const enemyType = enemy.type;
      const dropX = pos.x;
      const dropY = pos.y;
      const pts = enemy.score;
      this._recycleEnemy(activeIdx);

      this._trySpawnEnemyPowerUp(enemyType, dropX, dropY);
      if (this.callbacks.onScore) {
        this.callbacks.onScore(pts, 1);
      }
    } else {
      this._triggerEnemyHitFlash(enemy);
      const sparkHex =
        this.activeShipId === 'TITAN'
          ? 0xff9e3d
          : this.activeShipId === 'PHANTOM'
            ? 0xe080ff
            : 0x7ef6ff;
      this._spawnHitSpark(hitX, hitY, sparkHex);
      if (this.audio) this.audio.playEnemyHit();
    }
  }

  _applyPlayerDamage(amount) {
    // Active Energy Shield intercepts damage first (up to 2 hits within 10s)
    if (this.buffs.shieldHits > 0 && this.buffs.shieldTimer > 0) {
      this.buffs.shieldHits -= 1;
      this.buffs.shieldFlashTimer = 0.24;
      this.screenShake = Math.max(this.screenShake, 0.36);

      if (this.buffs.shieldHits <= 0) {
        // Shield shattered! Play shatter SFX + cyan burst + short safety invulnerability
        this.buffs.shieldHits = 0;
        this.buffs.shieldTimer = 0;
        this.invulnTimer = 0.95;
        if (this.shieldDome) this.shieldDome.group.visible = false;
        this._spawnHitSpark(this.shipPos.x, this.shipPos.y, 0x00e5ff);
        this._spawnExplosion(this.shipPos.x, this.shipPos.y, 0.2, 0.9);
        if (this.audio) this.audio.playShieldBreak();
        if (this.callbacks.onPickupToast) {
          this.callbacks.onPickupToast('SHIELD', 'SHIELD BROKEN!');
        }
      } else {
        // Shield absorbed hit cleanly (1 hit left)
        this.invulnTimer = 0.72;
        this._spawnHitSpark(this.shipPos.x + 0.6, this.shipPos.y, 0x7ef6ff);
        if (this.audio) this.audio.playEnemyHit();
      }

      this._emitBuffsToHUD();
      return;
    }

    this.invulnTimer = INVULN_DURATION;
    this.screenShake = Math.max(this.screenShake, 0.65);
    if (this.audio) this.audio.playPlayerHit();

    let remainingHp = 100;
    if (this.callbacks.onPlayerDamage) {
      remainingHp = this.callbacks.onPlayerDamage(amount);
    }
    this.currentHp = remainingHp;

    if (remainingHp <= 0) {
      this.playerAlive = false;
      this.phaseShift.activeTimer = 0;
      this._applyPhaseShiftVisuals(false, 0);
      this.keys.clear();
      this.pointerControl.active = false;
      this.pointerControl.firing = false;
      this._resetPlayerBuffs();
      if (this.shipPivot) this.shipPivot.visible = false;
      this._spawnExplosion(this.shipPos.x, this.shipPos.y, 0, 1.65);
      if (this.audio) this.audio.playEnemyExplosion(1.35);
      this.screenShake = 0.95;
    }
  }

  _triggerEnemyHitFlash(enemy) {
    enemy.hitFlashTimer = 0.085;
    for (const m of enemy.materials) {
      if (m.emissive) {
        m.emissive.setHex(0xffd28a);
        m.emissiveIntensity = 2.4;
      }
    }
  }

  _resetEnemyMaterials(enemy) {
    for (const m of enemy.materials) {
      if (m.emissive) {
        m.emissive.setHex(m.userData.baseEmissiveHex ?? 0x000000);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? 0;
      }
    }
  }

  // ===========================================================================
  // Bosses — Stage 1 (VoidHarbinger) & Stage 2 (AsteroidCore)
  // ===========================================================================

  _resetBossState() {
    const b = this.boss;
    const spec = b.spec || BOSS_SPEC;
    b.state = 'inactive';
    b.stateTimer = 0;
    b.hp = spec.maxHp;
    b.maxHp = spec.maxHp;
    b.phase = 1;
    b.age = 0;
    b.hitFlashTimer = 0;
    b.attackCooldown = 1.6;
    b.attackIndex = 0;
    b.burstRemaining = 0;
    b.burstTimer = 0;
    b.burstMode = 'aimed';
    b.beamState = 'none';
    b.beamTimer = 0;
    b.deathBurstCount = 0;
    b.deathBurstTimer = 0;

    for (const mdl of Object.values(this.bossModels)) {
      if (mdl) {
        mdl.visible = false;
        mdl.rotation.set(0, 0, 0);
      }
    }
    if (b.root) {
      this._restoreBossMaterials(0);
    }
    if (b.beamGroup) {
      b.beamGroup.visible = false;
    }
  }

  _startBossWarning() {
    const bossId =
      this.currentStage === 5
        ? 'dyson_core'
        : this.currentStage === 4
          ? 'cryo_leviathan'
          : this.currentStage === 3
            ? 'nova_sovereign'
            : this.currentStage === 2
              ? 'asteroid_core'
              : 'void_harbinger';
    this._selectActiveBossModel(bossId);
    const b = this.boss;
    b.state = 'warning';
    b.stateTimer = BOSS_WARNING_DURATION;
    b.novaRingWave = 0;
    b.cryoRingWave = 0;
    b.dysonRingWave = 0;

    if (this.callbacks.onBossWarning) {
      this.callbacks.onBossWarning(true);
    }
    if (this.audio) {
      this.audio.triggerBossMusicSequence({
        fadeOutSeconds: 0.4,
        warningDurationMs: 2500,
        bossFadeInSeconds: 1.0,
      });
    }
  }

  _beginBossEntrance() {
    const b = this.boss;
    const spec = b.spec || BOSS_SPEC;
    b.state = 'entering';
    b.stateTimer = 0;
    b.hp = spec.maxHp;
    b.maxHp = spec.maxHp;
    b.phase = 1;
    b.age = 0;
    b.hitFlashTimer = 0;
    b.attackCooldown = 1.35;
    b.attackIndex = 0;
    b.burstRemaining = 0;
    b.burstMode = b.id === 'asteroid_core' ? 'flak' : 'aimed';
    b.beamState = 'none';

    b.holdX = Math.max(8.5, this.bounds.maxX - 3.6);
    b.startX = this.bounds.maxX + 14.5;

    if (b.root) {
      b.root.position.set(b.startX, 0, 0);
      b.root.rotation.set(0, 0, 0);
      b.root.visible = true;
      this._restoreBossMaterials(0);
    }
    if (b.beamGroup) b.beamGroup.visible = false;

    if (this.callbacks.onBossWarning) {
      this.callbacks.onBossWarning(false);
    }
  }

  _updateBoss(dt, elapsed) {
    const b = this.boss;
    if (b.state === 'inactive' || b.state === 'defeated') return;

    // 1. Boss Warning Banner Countdown (2.5s)
    if (b.state === 'warning') {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) {
        this._beginBossEntrance();
      }
      return;
    }

    if (!b.root) return;

    // Animate dreadnought thruster flicker (+ FX_Core aura pulse for Nova Sovereign, Cryo Leviathan & Dyson Core)
    const isDysonCore = b.id === 'dyson_core';
    const isCryoLeviathan = b.id === 'cryo_leviathan';
    const isNovaSovereign = b.id === 'nova_sovereign';
    const isAsteroidCore = b.id === 'asteroid_core';
    const thrusterFlicker = 0.86 + Math.sin(elapsed * 38) * 0.14;
    const p2Alt = Math.sin(elapsed * 18) > 0 ? 0xc84bff : 0xff4500;
    const sovAlt = Math.sin(elapsed * 22) > 0 ? 0xff2e4d : 0xffd166;
    const cryoAlt = Math.sin(elapsed * 20) > 0 ? 0x00c8ff : 0x8cf4ff;
    const dysonAlt = Math.sin(elapsed * 22) > 0 ? 0xff7800 : 0xffe066;
    const phaseThrusterLen =
      b.phase >= 3
        ? isDysonCore
          ? 1.48
          : isCryoLeviathan
            ? 1.45
            : 1.42
        : b.phase === 2
          ? 1.25
          : 1.0;
    for (const th of b.thrusterMeshes) {
      th.mesh.scale.set(1, 1, thrusterFlicker * phaseThrusterLen);
      if (isDysonCore) {
        th.mat.color.setHex(b.phase >= 2 ? dysonAlt : 0xff8818);
      } else if (isCryoLeviathan) {
        th.mat.color.setHex(b.phase >= 2 ? cryoAlt : 0x00c8ff);
      } else if (isNovaSovereign) {
        th.mat.color.setHex(b.phase >= 2 ? sovAlt : 0xff5a1f);
      } else if (isAsteroidCore) {
        th.mat.color.setHex(b.phase === 2 ? p2Alt : 0xff6a00);
      } else {
        th.mat.color.setHex(b.phase === 2 ? 0xff2a1a : 0xff6b24);
      }
    }

    if (b.coreAuraMesh && b.coreAuraMat) {
      const auraSpeed = b.phase >= 3 ? 14 : b.phase === 2 ? 8 : 4;
      const auraPulse = 1.0 + Math.sin(elapsed * auraSpeed) * 0.16;
      b.coreAuraMesh.scale.setScalar(auraPulse * (b.phase >= 3 ? 1.24 : b.phase === 2 ? 1.12 : 1.0));
      b.coreAuraMat.opacity = (b.phase >= 3 ? 0.42 : b.phase === 2 ? 0.32 : 0.22) + Math.sin(elapsed * auraSpeed) * 0.08;
      if (isDysonCore) {
        b.coreAuraMat.color.setHex(b.phase >= 3 && Math.sin(elapsed * 20) > 0 ? 0xffe066 : 0xff8c1a);
      } else if (isCryoLeviathan) {
        b.coreAuraMat.color.setHex(b.phase >= 3 && Math.sin(elapsed * 20) > 0 ? 0xc8f8ff : 0x00d8ff);
      } else {
        b.coreAuraMat.color.setHex(b.phase >= 3 && Math.sin(elapsed * 20) > 0 ? 0xffd166 : 0xff2e4d);
      }
    }
    if (b.coreFrostRing) {
      const ringSpeed = b.phase >= 3 ? 2.8 : b.phase === 2 ? 1.7 : 0.9;
      b.coreFrostRing.rotation.z = elapsed * ringSpeed;
      b.coreFrostRing.rotation.x = Math.PI * 0.35 + Math.sin(elapsed * (ringSpeed * 0.6)) * 0.22;
    }
    if (b.coreSolarRingA) {
      const sSpeed = b.phase >= 3 ? 2.9 : b.phase === 2 ? 1.8 : 0.95;
      b.coreSolarRingA.rotation.z = elapsed * sSpeed;
      b.coreSolarRingA.rotation.x = Math.PI * 0.34 + Math.sin(elapsed * (sSpeed * 0.5)) * 0.20;
    }
    if (b.coreSolarRingB) {
      const sSpeedB = b.phase >= 3 ? -2.4 : b.phase === 2 ? -1.45 : -0.78;
      b.coreSolarRingB.rotation.z = elapsed * sSpeedB;
      b.coreSolarRingB.rotation.y = -Math.PI * 0.22 + Math.cos(elapsed * 1.1) * 0.22;
    }

    // 2. Smooth Boss Entrance Glide (invulnerable while entering)
    if (b.state === 'entering') {
      b.stateTimer += dt;
      const p = Math.min(1, b.stateTimer / BOSS_ENTRANCE_DURATION);
      const easeOut = 1 - Math.pow(1 - p, 3);
      b.root.position.x = THREE.MathUtils.lerp(b.startX, b.holdX, easeOut);
      b.root.position.y = Math.sin(elapsed * 2.2) * 0.35;
      b.root.rotation.set(0, 0, 0);

      if (p >= 1) {
        b.state = 'fighting';
        b.age = 0;
        if (this.callbacks.onBossStatus) {
          this.callbacks.onBossStatus({
            active: true,
            hp: b.hp,
            maxHp: b.maxHp,
            phase: 1,
            name: (b.spec || BOSS_SPEC).name,
          });
        }
      }
      return;
    }

    // 3. Boss Active 2-Phase Combat
    if (b.state === 'fighting') {
      b.age += dt;

      // Hit flash decay or Phase 2/3 enraged core pulse
      if (b.hitFlashTimer > 0) {
        b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
        if (b.hitFlashTimer === 0) {
          this._restoreBossMaterials(elapsed);
        }
      } else if (b.phase >= 2) {
        this._restoreBossMaterials(elapsed);
      }

      // Movement: slows gently during Heavy Beam telegraph/fire so player can dodge fairly
      const moveScale = b.beamState !== 'none' ? 0.18 : 1.0;
      const speedMult = b.phase >= 3 ? 1.72 : b.phase === 2 ? 1.52 : 1.0;
      const verticalSpan = (this.bounds.maxY - this.bounds.minY) * (b.phase >= 2 ? 0.34 : 0.28);
      const targetY = Math.sin(b.age * 1.15 * speedMult) * verticalSpan;
      const targetX = b.holdX + Math.cos(b.age * 0.72 * speedMult) * (b.phase >= 2 ? 1.55 : 1.0);

      const prevY = b.root.position.y;
      const posDamp = 1 - Math.exp(-dt * (b.phase >= 2 ? 4.8 : 3.2) * moveScale);
      b.root.position.x += (targetX - b.root.position.x) * posDamp;
      b.root.position.y += (targetY - b.root.position.y) * posDamp;
      const dyRate = (b.root.position.y - prevY) / Math.max(dt, 0.001);
      b.root.rotation.x = THREE.MathUtils.clamp(-dyRate * 0.032, -0.28, 0.28);

      // Update active Telegraph / Heavy Beam
      if (b.beamState !== 'none') {
        this._updateBossBeam(dt, elapsed);
      }

      // Update active multi-shot burst (Dyson Railguns/Solar Ring | Cryo Railguns/Frost Ring | Sovereign Railguns/Nova Ring | Flak | Aimed)
      if (b.burstRemaining > 0 && this.playerAlive) {
        b.burstTimer -= dt;
        if (b.burstTimer <= 0) {
          if (b.burstMode === 'dyson_rail') {
            this._fireBossDysonRailguns();
            b.burstTimer = b.phase >= 3 ? 0.17 : 0.21;
          } else if (b.burstMode === 'dyson_ring') {
            const offset = b.dysonRingWave % 2 === 1 ? Math.PI / 8 : 0;
            this._fireBossDysonRing(8, 18.8, offset);
            b.dysonRingWave += 1;
            b.burstTimer = 0.38;
          } else if (b.burstMode === 'cryo_rail') {
            this._fireBossCryoRailguns();
            b.burstTimer = b.phase >= 3 ? 0.17 : 0.21;
          } else if (b.burstMode === 'cryo_ring') {
            const offset = b.cryoRingWave % 2 === 1 ? Math.PI / 8 : 0;
            this._fireBossCryoFrostRing(8, 18.5, offset);
            b.cryoRingWave += 1;
            b.burstTimer = 0.40;
          } else if (b.burstMode === 'sovereign_rail') {
            this._fireBossSovereignRailguns();
            b.burstTimer = b.phase >= 3 ? 0.16 : 0.21;
          } else if (b.burstMode === 'nova_ring') {
            const offset = b.novaRingWave % 2 === 1 ? Math.PI / 8 : 0;
            this._fireBossNovaRing(8, 19.0, offset);
            b.novaRingWave += 1;
            b.burstTimer = 0.38;
          } else if (b.burstMode === 'flak') {
            this._fireBossFlakSalvo();
            b.burstTimer = b.phase === 2 ? 0.18 : 0.24;
          } else {
            this._fireBossAimedPair();
            b.burstTimer = b.phase === 2 ? 0.18 : 0.23;
          }
          b.burstRemaining -= 1;
        }
      }

      // Trigger next attack pattern when idle
      if (this.playerAlive && b.beamState === 'none' && b.burstRemaining === 0) {
        b.attackCooldown -= dt;
        if (b.attackCooldown <= 0) {
          this._executeBossAttackPattern();
        }
      }
      return;
    }

    // 4. Boss Defeat Chain Explosions (5-6 bursts -> Stage Clear)
    if (b.state === 'dying') {
      b.stateTimer += dt;
      b.deathBurstTimer -= dt;

      // Dramatic shudder & slow downward listing tilt
      b.root.position.x = b.holdX + (Math.random() - 0.5) * 0.45;
      b.root.position.y -= dt * 0.45;
      b.root.rotation.z = Math.sin(elapsed * 24) * 0.06 - b.stateTimer * 0.08;

      const maxDeathBursts =
        b.id === 'dyson_core' ? 8 : b.id === 'nova_sovereign' || b.id === 'cryo_leviathan' ? 7 : 6;
      if (b.deathBurstTimer <= 0 && b.deathBurstCount < maxDeathBursts) {
        const ox = (Math.random() - 0.5) * 7.2;
        const oy = (Math.random() - 0.5) * 4.0;
        const oz = (Math.random() - 0.5) * 2.5;
        this._spawnExplosion(
          b.root.position.x + ox,
          b.root.position.y + oy,
          oz,
          1.35 + Math.random() * 0.35
        );
        if (this.audio) this.audio.playEnemyExplosion(1.25);
        this.screenShake = Math.max(this.screenShake, 0.58);
        b.deathBurstCount += 1;
        b.deathBurstTimer = 0.34;
      }

      if (b.stateTimer >= BOSS_DEATH_DURATION) {
        // Final massive core detonation
        this._spawnExplosion(b.root.position.x, b.root.position.y, 0, 2.45);
        if (this.audio) {
          this.audio.playEnemyExplosion(1.35);
          this.audio.playVictoryChime();
        }
        this.screenShake = 1.0;

        b.root.visible = false;
        b.state = 'defeated';
        if (this.callbacks.onStageClear) {
          this.callbacks.onStageClear((b.spec || BOSS_SPEC).score);
        }
      }
    }
  }

  _executeBossAttackPattern() {
    const b = this.boss;
    const idx = b.attackIndex;
    b.attackIndex += 1;

    if (b.id === 'dyson_core') {
      if (b.phase === 1) {
        // Phase 1 (100%-66% HP): 5-Way Solar Corona Spread -> 3-Round Twin Solar Railguns -> Side Solar Emitters
        const cycle = idx % 3;
        if (cycle === 0) {
          this._fireBossSpread(5, 0.56, 20.8, 0xff8c1a, 0xffe066);
          if (this.audio) this.audio.playSolarCoronaBurst();
          b.attackCooldown = 1.75;
        } else if (cycle === 1) {
          b.burstMode = 'dyson_rail';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.85;
        } else {
          this._fireBossDysonSideEmitters(false);
          b.attackCooldown = 1.95;
        }
      } else if (b.phase === 2) {
        // Phase 2 (66%-33% HP): Solar Fusion Beam -> 10-Way Dyson Ring Pulse (FX_Core) -> Twin Solar Railguns -> Enraged Side Emitters
        const cycle = idx % 4;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.35;
        } else if (cycle === 1) {
          this._fireBossDysonRing(10, 17.8, 0);
          b.attackCooldown = 1.45;
        } else if (cycle === 2) {
          b.burstMode = 'dyson_rail';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.45;
        } else {
          this._fireBossDysonSideEmitters(true);
          b.attackCooldown = 1.50;
        }
      } else {
        // Phase 3 (<33% HP): Solar Fusion Beam -> Dual Staggered Supernova Rings (FX_Core) -> Rapid 4-Round Spread Solar Railguns + Enraged Side Emitters
        const cycle = idx % 3;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.25;
        } else if (cycle === 1) {
          b.burstMode = 'dyson_ring';
          b.burstRemaining = 2;
          b.burstTimer = 0;
          b.dysonRingWave = 0;
          b.attackCooldown = 1.35;
        } else {
          b.burstMode = 'dyson_rail';
          b.burstRemaining = 4;
          b.burstTimer = 0;
          this._fireBossDysonSideEmitters(true);
          b.attackCooldown = 1.40;
        }
      }
      return;
    }

    if (b.id === 'cryo_leviathan') {
      if (b.phase === 1) {
        // Phase 1 (100%-66% HP): 5-Way Glacial Spread -> 3-Round Twin Cryo Railguns -> Side Cryo Shard Pods
        const cycle = idx % 3;
        if (cycle === 0) {
          this._fireBossSpread(5, 0.56, 20.5, 0x00d8ff, 0x9ef6ff);
          if (this.audio) this.audio.playCryoFrostRing();
          b.attackCooldown = 1.75;
        } else if (cycle === 1) {
          b.burstMode = 'cryo_rail';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.85;
        } else {
          this._fireBossCryoSidePods(false);
          b.attackCooldown = 1.95;
        }
      } else if (b.phase === 2) {
        // Phase 2 (66%-33% HP): Absolute Zero Beam -> 10-Way Frost Ring (FX_Core) -> Twin Cryo Railguns -> Side Shards + Frost Bolts
        const cycle = idx % 4;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.35;
        } else if (cycle === 1) {
          this._fireBossCryoFrostRing(10, 17.5, 0);
          b.attackCooldown = 1.45;
        } else if (cycle === 2) {
          b.burstMode = 'cryo_rail';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.45;
        } else {
          this._fireBossCryoSidePods(true);
          b.attackCooldown = 1.50;
        }
      } else {
        // Phase 3 (<33% HP): Absolute Zero Beam -> Dual Staggered Frost Rings -> 4-Round Spread Cryo Railguns + Side Shards
        const cycle = idx % 3;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.25;
        } else if (cycle === 1) {
          b.burstMode = 'cryo_ring';
          b.burstRemaining = 2;
          b.burstTimer = 0;
          b.cryoRingWave = 0;
          b.attackCooldown = 1.35;
        } else {
          b.burstMode = 'cryo_rail';
          b.burstRemaining = 4;
          b.burstTimer = 0;
          this._fireBossCryoSidePods(true);
          b.attackCooldown = 1.40;
        }
      }
      return;
    }

    if (b.id === 'nova_sovereign') {
      if (b.phase === 1) {
        // Phase 1 (100%-66% HP): 5-Way Crown Spread -> 3-Round Twin Imperial Railguns -> Side Plasma Mines
        const cycle = idx % 3;
        if (cycle === 0) {
          this._fireBossSpread(5, 0.56, 20.5, 0xff2e4d);
          b.attackCooldown = 1.75;
        } else if (cycle === 1) {
          b.burstMode = 'sovereign_rail';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.85;
        } else {
          this._fireBossSideMines(false);
          b.attackCooldown = 1.95;
        }
      } else if (b.phase === 2) {
        // Phase 2 (66%-33% HP): Singularity Beam -> 10-Way Nova Ring (FX_Core) -> Twin Railguns -> Mines + Escort Bolts
        const cycle = idx % 4;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.35;
        } else if (cycle === 1) {
          this._fireBossNovaRing(10, 17.5, 0);
          b.attackCooldown = 1.45;
        } else if (cycle === 2) {
          b.burstMode = 'sovereign_rail';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.45;
        } else {
          this._fireBossSideMines(true);
          b.attackCooldown = 1.50;
        }
      } else {
        // Phase 3 (<33% HP): Singularity Beam -> Dual-Wave Staggered Nova Ring -> Rapid 4-Round Railguns + Side Mines
        const cycle = idx % 3;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.20;
        } else if (cycle === 1) {
          b.burstMode = 'nova_ring';
          b.burstRemaining = 2;
          b.burstTimer = 0;
          b.novaRingWave = 0;
          b.attackCooldown = 1.30;
        } else {
          b.burstMode = 'sovereign_rail';
          b.burstRemaining = 4;
          b.burstTimer = 0;
          this._fireBossSideMines(true);
          b.attackCooldown = 1.35;
        }
      }
      return;
    }

    if (b.id === 'asteroid_core') {
      if (b.phase === 1) {
        // Stage 2 Phase 1 (100%-50% HP): Twin Heavy Flak Turrets + Side Destructible Meteors
        if (idx % 2 === 0) {
          b.burstMode = 'flak';
          b.burstRemaining = 2;
          b.burstTimer = 0;
          b.attackCooldown = 1.95;
        } else {
          this._fireBossSideMeteors(false);
          b.attackCooldown = 2.05;
        }
      } else {
        // Stage 2 Phase 2 (<50% HP): Neon Violet-Orange Core Beam + Rapid Flak + Meteor-Missile Barrage
        const cycle = idx % 3;
        if (cycle === 0) {
          this._startBossTelegraphBeam();
          b.attackCooldown = 1.35;
        } else if (cycle === 1) {
          b.burstMode = 'flak';
          b.burstRemaining = 3;
          b.burstTimer = 0;
          b.attackCooldown = 1.35;
        } else {
          this._fireBossSideMeteors(true);
          b.attackCooldown = 1.45;
        }
      }
      return;
    }

    if (b.phase === 1) {
      // Phase 1: Alternates 5-way Spread Volley & 3-round Aimed Railgun Burst
      if (idx % 2 === 0) {
        this._fireBossSpread(5, 0.52, 19.5, 0xff4d4d);
        b.attackCooldown = 1.85;
      } else {
        b.burstMode = 'aimed';
        b.burstRemaining = 3;
        b.burstTimer = 0;
        b.attackCooldown = 2.05;
      }
    } else {
      // Phase 2 (Enraged): Leads immediately with Heavy Void Beam so player sees 2-3+ beams!
      // Cycles: Heavy Void Beam -> Wide 7-Way Fan Barrage -> Rapid 4-Round Aimed Railgun Volley
      const cycle = idx % 3;
      if (cycle === 0) {
        this._startBossTelegraphBeam();
        b.attackCooldown = 1.45;
      } else if (cycle === 1) {
        this._fireBossSpread(7, 0.78, 21.5, 0xff3b3b);
        b.attackCooldown = 1.35;
      } else {
        b.burstMode = 'aimed';
        b.burstRemaining = 4;
        b.burstTimer = 0;
        b.attackCooldown = 1.45;
      }
    }
  }

  _getBossMuzzlePos(key, fallbackOffset) {
    const node = this.boss.muzzles[key];
    if (node && this.boss.root) {
      this.boss.root.updateMatrixWorld(true);
      node.getWorldPosition(this._tmpWorldPos);
      return this._tmpWorldPos;
    }
    return this._tmpWorldPos.copy(this.boss.root.position).add(fallbackOffset);
  }

  _fireBossSpread(count, maxHalfAngleRad, speed, colorHex, altColorHex = 0xffb300) {
    const origin = this._getBossMuzzlePos('main', new THREE.Vector3(-4.8, 0, 0));
    const ox = origin.x;
    const oy = origin.y;

    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0 : (i / (count - 1)) * 2 - 1; // -1 .. +1
      const ang = Math.PI + frac * maxHalfAngleRad; // Centered along -X
      const vx = Math.cos(ang) * speed;
      const vy = Math.sin(ang) * speed;
      const col = i % 2 === 0 ? colorHex : altColorHex;
      this._spawnEnemyBullet(ox, oy, vx, vy, 14, col);
    }
  }

  _fireBossAimedPair() {
    const speed = this.boss.phase === 2 ? 25.0 : 22.0;
    const muzzleKeys = ['railgunL', 'railgunR'];
    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(muzzleKeys[k], new THREE.Vector3(-4.6, k === 0 ? 0.6 : -0.6, 0));
      const dx = this.shipPos.x - pos.x;
      const dy = this.shipPos.y - pos.y;
      const dirX = Math.min(-0.4, dx / (Math.hypot(dx, dy) || 1));
      const dirY = dy / (Math.hypot(dx, dy) || 1);
      const norm = Math.hypot(dirX, dirY) || 1;
      this._spawnEnemyBullet(pos.x, pos.y, (dirX / norm) * speed, (dirY / norm) * speed, 15, 0xffb300);
    }
  }

  _fireBossFlakSalvo() {
    const isP2 = this.boss.phase === 2;
    const speed = isP2 ? 23.5 : 20.5;
    const spreadRad = THREE.MathUtils.degToRad(isP2 ? 12 : 9);
    const muzzleKeys = ['railgunL', 'railgunR'];

    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-5.0, k === 0 ? 2.6 : -2.6, 0)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy;
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.45, dx / len);
      const dirY = dy / len;
      const baseAng = Math.atan2(dirY, dirX);

      // Primary aimed flak shell + flanking industrial orange-gold splinters
      for (const offsetAng of [-spreadRad, 0, spreadRad]) {
        const ang = baseAng + offsetAng;
        const isCenter = offsetAng === 0;
        this._spawnEnemyBullet(
          ox,
          oy,
          Math.cos(ang) * (isCenter ? speed : speed * 0.92),
          Math.sin(ang) * (isCenter ? speed : speed * 0.92),
          isCenter ? 16 : 12,
          isCenter ? 0xff7a1a : 0xffb300
        );
      }
      this._spawnHitSpark(ox, oy, 0xff9a2e);
    }

    if (this.audio) this.audio.playBossFlakShot();
  }

  _fireBossSideMeteors(enraged = false) {
    const muzzleKeys = ['sideL', 'sideR'];
    const speed = enraged ? 16.5 : 13.5;

    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-3.0, k === 0 ? 4.8 : -4.8, 0)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy + (k === 0 ? 1.4 : -1.4);
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.55, dx / len);
      const dirY = THREE.MathUtils.clamp(dy / len, -0.58, 0.58);
      const norm = Math.hypot(dirX, dirY) || 1;

      this._spawnBossMeteor(ox, oy, (dirX / norm) * speed, (dirY / norm) * speed);
      this._spawnHitSpark(ox, oy, 0xff7a1a);

      // Phase 2 adds escort neon-violet plasma bolts flanking each meteor
      if (enraged) {
        this._spawnEnemyBullet(
          ox - 0.35,
          oy,
          (dirX / norm) * 22.0,
          (dirY / norm) * 22.0 + (k === 0 ? -2.2 : 2.2),
          14,
          0xc84bff
        );
      }
    }

    if (this.audio) this.audio.playMissileLaunch();
  }

  _fireBossSovereignRailguns() {
    const isP3 = this.boss.phase >= 3;
    const speed = isP3 ? 27.0 : this.boss.phase === 2 ? 25.0 : 22.5;
    const muzzleKeys = ['railgunL', 'railgunR'];
    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-4.5, k === 0 ? 3.2 : -3.2, 0)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy;
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.42, dx / len);
      const dirY = dy / len;
      const norm = Math.hypot(dirX, dirY) || 1;
      const baseAng = Math.atan2(dirY / norm, dirX / norm);

      this._spawnEnemyBullet(
        ox,
        oy,
        Math.cos(baseAng) * speed,
        Math.sin(baseAng) * speed,
        16,
        0xff2e4d
      );
      if (isP3) {
        const sOff = THREE.MathUtils.degToRad(9);
        this._spawnEnemyBullet(
          ox,
          oy,
          Math.cos(baseAng + (k === 0 ? sOff : -sOff)) * (speed * 0.92),
          Math.sin(baseAng + (k === 0 ? sOff : -sOff)) * (speed * 0.92),
          13,
          0xffd166
        );
      }
      this._spawnHitSpark(ox, oy, 0xffd166);
    }
    if (this.audio) this.audio.playBossFlakShot();
  }

  _fireBossSideMines(enraged = false) {
    const muzzleKeys = ['sideL', 'sideR'];
    const speed = enraged ? 13.5 : 10.8;

    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-2.8, k === 0 ? 4.9 : -4.9, 0)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy + (k === 0 ? 1.5 : -1.5);
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.55, dx / len);
      const dirY = THREE.MathUtils.clamp(dy / len, -0.55, 0.55);
      const norm = Math.hypot(dirX, dirY) || 1;

      this._spawnBossMine(ox, oy, (dirX / norm) * speed, (dirY / norm) * speed);
      this._spawnHitSpark(ox, oy, 0xff2e4d);

      if (enraged) {
        this._spawnEnemyBullet(
          ox - 0.3,
          oy,
          (dirX / norm) * 22.5,
          (dirY / norm) * 22.5 + (k === 0 ? -2.0 : 2.0),
          14,
          0xffd166
        );
      }
    }
    if (this.audio) this.audio.playMissileLaunch();
  }

  _fireBossNovaRing(count = 10, speed = 17.5, phaseOffset = 0) {
    const corePos = this._getBossMuzzlePos('core', new THREE.Vector3(-0.5, 1.1, 0));
    const cx = corePos.x;
    const cy = corePos.y;

    for (let i = 0; i < count; i++) {
      const ang = phaseOffset + (i / count) * Math.PI * 2;
      const col = i % 2 === 0 ? 0xff2e4d : 0xffd166;
      this._spawnEnemyBullet(cx, cy, Math.cos(ang) * speed, Math.sin(ang) * speed, 15, col);
    }

    if (this.boss.coreAuraMesh) {
      this.boss.coreAuraMesh.scale.setScalar(1.65);
    }
    this._spawnHitSpark(cx, cy, 0xffd166);
    if (this.audio) this.audio.playNovaRingPulse();
  }

  _fireBossCryoRailguns() {
    const isP3 = this.boss.phase >= 3;
    const speed = isP3 ? 27.5 : this.boss.phase === 2 ? 25.0 : 22.5;
    const muzzleKeys = ['railgunL', 'railgunR'];
    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-6.2, k === 0 ? 1.35 : -1.35, 0)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy;
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.42, dx / len);
      const dirY = dy / len;
      const norm = Math.hypot(dirX, dirY) || 1;
      const baseAng = Math.atan2(dirY / norm, dirX / norm);

      this._spawnEnemyBullet(
        ox,
        oy,
        Math.cos(baseAng) * speed,
        Math.sin(baseAng) * speed,
        16,
        0x00d8ff
      );
      if (isP3) {
        const sOff = THREE.MathUtils.degToRad(9);
        this._spawnEnemyBullet(
          ox,
          oy,
          Math.cos(baseAng + (k === 0 ? sOff : -sOff)) * (speed * 0.92),
          Math.sin(baseAng + (k === 0 ? sOff : -sOff)) * (speed * 0.92),
          13,
          0x9ef6ff
        );
      }
      this._spawnHitSpark(ox, oy, 0x9ef6ff);
    }
    if (this.audio) this.audio.playCryoRailgunShot();
  }

  _fireBossCryoSidePods(enraged = false) {
    const muzzleKeys = ['sideL', 'sideR'];
    const speed = enraged ? 15.5 : 12.8;

    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-1.3, k === 0 ? 2.7 : -2.7, 0)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy + (k === 0 ? 1.4 : -1.4);
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.55, dx / len);
      const dirY = THREE.MathUtils.clamp(dy / len, -0.55, 0.55);
      const norm = Math.hypot(dirX, dirY) || 1;

      this._spawnBossIceShard(ox, oy, (dirX / norm) * speed, (dirY / norm) * speed);
      this._spawnHitSpark(ox, oy, 0x8ef4ff);

      if (enraged) {
        this._spawnEnemyBullet(
          ox - 0.3,
          oy,
          (dirX / norm) * 23.0,
          (dirY / norm) * 23.0 + (k === 0 ? -2.0 : 2.0),
          14,
          0x7ae8ff
        );
      }
    }
    if (this.audio) this.audio.playCryoRailgunShot();
  }

  _fireBossCryoFrostRing(count = 10, speed = 17.5, phaseOffset = 0) {
    const corePos = this._getBossMuzzlePos('core', new THREE.Vector3(-1.9, 0.15, 0));
    const cx = corePos.x;
    const cy = corePos.y;

    for (let i = 0; i < count; i++) {
      const ang = phaseOffset + (i / count) * Math.PI * 2;
      const col = i % 2 === 0 ? 0x00d8ff : 0xb4f8ff;
      this._spawnEnemyBullet(cx, cy, Math.cos(ang) * speed, Math.sin(ang) * speed, 15, col);
    }

    if (this.boss.coreAuraMesh) {
      this.boss.coreAuraMesh.scale.setScalar(1.7);
    }
    this._spawnHitSpark(cx, cy, 0x9ef6ff);
    if (this.audio) this.audio.playCryoFrostRing();
  }

  _fireBossDysonRailguns() {
    const isP3 = this.boss.phase >= 3;
    const speed = isP3 ? 28.0 : this.boss.phase === 2 ? 25.5 : 23.0;
    const muzzleKeys = ['railgunL', 'railgunR'];
    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-6.0, k === 0 ? 3.5 : -3.5, 0.5)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy;
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.42, dx / len);
      const dirY = dy / len;
      const norm = Math.hypot(dirX, dirY) || 1;
      const baseAng = Math.atan2(dirY / norm, dirX / norm);

      this._spawnEnemyBullet(
        ox,
        oy,
        Math.cos(baseAng) * speed,
        Math.sin(baseAng) * speed,
        16,
        0xff8c1a
      );
      if (isP3) {
        const sOff = THREE.MathUtils.degToRad(9);
        this._spawnEnemyBullet(
          ox,
          oy,
          Math.cos(baseAng + (k === 0 ? sOff : -sOff)) * (speed * 0.92),
          Math.sin(baseAng + (k === 0 ? sOff : -sOff)) * (speed * 0.92),
          13,
          0xffe066
        );
      }
      this._spawnHitSpark(ox, oy, 0xffe066);
    }
    if (this.audio) this.audio.playDysonRailgunShot();
  }

  _fireBossDysonSideEmitters(enraged = false) {
    const muzzleKeys = ['sideL', 'sideR'];
    const mineSpeed = enraged ? 13.8 : 11.2;

    for (let k = 0; k < muzzleKeys.length; k++) {
      const pos = this._getBossMuzzlePos(
        muzzleKeys[k],
        new THREE.Vector3(-0.8, k === 0 ? 5.9 : -5.9, 0.1)
      );
      const ox = pos.x;
      const oy = pos.y;
      const dx = this.shipPos.x - ox;
      const dy = this.shipPos.y - oy + (k === 0 ? 1.4 : -1.4);
      const len = Math.hypot(dx, dy) || 1;
      const dirX = Math.min(-0.55, dx / len);
      const dirY = THREE.MathUtils.clamp(dy / len, -0.55, 0.55);
      const norm = Math.hypot(dirX, dirY) || 1;

      this._spawnBossMine(ox, oy, (dirX / norm) * mineSpeed, (dirY / norm) * mineSpeed);
      this._spawnHitSpark(ox, oy, 0xffd166);

      if (enraged) {
        this._spawnEnemyBullet(
          ox - 0.3,
          oy,
          (dirX / norm) * 23.0,
          (dirY / norm) * 23.0 + (k === 0 ? -2.0 : 2.0),
          14,
          0x2ee8a5
        );
      }
    }
    if (this.audio) this.audio.playSolarCoronaBurst();
  }

  _fireBossDysonRing(count = 10, speed = 17.8, phaseOffset = 0) {
    const corePos = this._getBossMuzzlePos('core', new THREE.Vector3(0, 0, 0));
    const cx = corePos.x;
    const cy = corePos.y;

    for (let i = 0; i < count; i++) {
      const ang = phaseOffset + (i / count) * Math.PI * 2;
      const col = i % 2 === 0 ? 0xff8c1a : 0xffe066;
      this._spawnEnemyBullet(cx, cy, Math.cos(ang) * speed, Math.sin(ang) * speed, 15, col);
    }

    if (this.boss.coreAuraMesh) {
      this.boss.coreAuraMesh.scale.setScalar(1.75);
    }
    this._spawnHitSpark(cx, cy, 0xffe066);
    if (this.audio) this.audio.playDysonRingPulse();
  }

  _startBossTelegraphBeam() {
    const b = this.boss;
    const isDysonCore = b.id === 'dyson_core';
    const isCryoLeviathan = b.id === 'cryo_leviathan';
    const isNovaSovereign = b.id === 'nova_sovereign';
    const isAsteroidCore = b.id === 'asteroid_core';
    const teleDur = isDysonCore ? 1.00 : isCryoLeviathan ? 0.98 : isNovaSovereign ? 0.95 : isAsteroidCore ? 0.90 : 0.82;
    b.beamState = 'telegraph';
    b.beamTimer = teleDur;
    this._applyBossBeamTheme(b.id);
    if (b.beamGroup) {
      const origin = this._getBossMuzzlePos('main', new THREE.Vector3(-4.8, 0, 0));
      b.beamGroup.position.set(origin.x, origin.y, 0);
      b.beamGroup.visible = true;
      b.telegraphMesh.visible = true;
      b.chargeSphere.visible = true;
      b.beamCoreMesh.visible = false;
      b.beamOuterMesh.visible = false;
    }
    if (this.audio) {
      if (isDysonCore) this.audio.playSolarBeamCharge();
      else if (isCryoLeviathan) this.audio.playCryoBeamCharge();
      else this.audio.playBossBeamCharge();
    }
  }

  _updateBossBeam(dt, elapsed) {
    const b = this.boss;
    if (!b.beamGroup) return;

    const isDysonCore = b.id === 'dyson_core';
    const isCryoLeviathan = b.id === 'cryo_leviathan';
    const isNovaSovereign = b.id === 'nova_sovereign';
    const isAsteroidCore = b.id === 'asteroid_core';
    const teleDur = isDysonCore ? 1.00 : isCryoLeviathan ? 0.98 : isNovaSovereign ? 0.95 : isAsteroidCore ? 0.90 : 0.82;
    const fireDur = isDysonCore ? 1.15 : isCryoLeviathan ? 1.10 : isNovaSovereign ? 1.10 : isAsteroidCore ? 1.05 : 0.95;

    const origin = this._getBossMuzzlePos('main', new THREE.Vector3(-4.8, 0, 0));
    b.beamGroup.position.set(origin.x, origin.y, 0);

    b.beamTimer -= dt;

    if (b.beamState === 'telegraph') {
      const progress = 1 - Math.max(0, b.beamTimer / teleDur);
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(elapsed * 32));
      b.telegraphMat.opacity = (0.35 + progress * 0.55) * pulse;
      b.telegraphMesh.scale.y = 0.7 + progress * 1.4;
      b.chargeSphere.scale.setScalar(
        0.35 + progress * (isDysonCore ? 2.15 : isCryoLeviathan ? 2.0 : isNovaSovereign ? 1.95 : isAsteroidCore ? 1.8 : 1.55)
      );
      b.chargeMat.opacity = 0.45 + progress * 0.5;

      if (b.beamTimer <= 0) {
        // Snap into full Heavy Core / Singularity / Absolute Zero / Solar Fusion Beam!
        b.beamState = 'firing';
        b.beamTimer = fireDur;
        b.telegraphMesh.visible = false;
        b.chargeSphere.visible = true;
        b.beamCoreMesh.visible = true;
        b.beamOuterMesh.visible = true;
        if (this.audio) {
          if (isDysonCore) this.audio.playSolarBeamFire();
          else if (isCryoLeviathan) this.audio.playCryoBeamFire();
          else this.audio.playBossBeamFire();
        }
        this.screenShake = Math.max(
          this.screenShake,
          isDysonCore ? 0.68 : isCryoLeviathan ? 0.64 : isNovaSovereign ? 0.62 : isAsteroidCore ? 0.56 : 0.45
        );
      }
    } else if (b.beamState === 'firing') {
      const flicker = 0.88 + Math.sin(elapsed * 65) * 0.14;
      const tailFade = Math.min(1, b.beamTimer / 0.16);
      const widthBoost = isDysonCore ? 1.30 : isCryoLeviathan ? 1.26 : isNovaSovereign ? 1.24 : isAsteroidCore ? 1.18 : 1.0;
      b.beamCoreMesh.scale.y = flicker * tailFade * widthBoost;
      b.beamOuterMesh.scale.y = (1.0 + Math.cos(elapsed * 48) * 0.12) * tailFade * widthBoost;
      if (isDysonCore && b.beamOuterMat) {
        const mixT = 0.5 + 0.5 * Math.sin(elapsed * 30);
        b.beamOuterMat.color.setHex(mixT > 0.45 ? 0xff8c1a : 0xffe066);
      } else if (isCryoLeviathan && b.beamOuterMat) {
        const mixT = 0.5 + 0.5 * Math.sin(elapsed * 28);
        b.beamOuterMat.color.setHex(mixT > 0.45 ? 0x00b8ff : 0x8cf4ff);
      } else if (isNovaSovereign && b.beamOuterMat) {
        const mixT = 0.5 + 0.5 * Math.sin(elapsed * 28);
        b.beamOuterMat.color.setHex(mixT > 0.42 ? 0xff2e4d : 0xffd166);
      } else if (isAsteroidCore && b.beamOuterMat) {
        const mixT = 0.5 + 0.5 * Math.sin(elapsed * 26);
        b.beamOuterMat.color.setHex(mixT > 0.45 ? 0xc84bff : 0xff6a00);
      }
      b.beamOuterMat.opacity = 0.82 * tailFade;
      b.chargeSphere.scale.setScalar(
        (isDysonCore ? 2.40 : isCryoLeviathan ? 2.30 : isNovaSovereign ? 2.25 : isAsteroidCore ? 2.15 : 1.85) * flicker * tailFade
      );
      this.screenShake = Math.max(this.screenShake, 0.22 * tailFade);

      if (b.beamTimer <= 0) {
        b.beamState = 'none';
        b.beamGroup.visible = false;
      }
    }
  }

  _damageBoss(dmg, hitX, hitY) {
    const b = this.boss;
    if (b.state !== 'fighting') return;

    b.hp = Math.max(0, b.hp - dmg);
    const sparkCol =
      b.id === 'dyson_core'
        ? 0xffe066
        : b.id === 'cryo_leviathan'
          ? 0xc8f8ff
          : b.phase >= 2
            ? 0xffb300
            : 0x7ef6ff;
    this._spawnHitSpark(hitX, hitY, sparkCol);

    // Hit Flash white-gold / icy cyan briefly
    b.hitFlashTimer = 0.065;
    for (const m of b.materials) {
      if (m.emissive) {
        m.emissive.setHex(
          b.id === 'dyson_core' ? 0xfff4c2 : b.id === 'cryo_leviathan' ? 0xd8faff : 0xffdf99
        );
        m.emissiveIntensity = 2.2;
      }
    }
    if (this.audio) this.audio.playEnemyHit();

    // Phase transitions
    if (b.id === 'nova_sovereign' || b.id === 'cryo_leviathan' || b.id === 'dyson_core') {
      const hpRatio = this.currentHp / Math.max(1, this.playerStats.maxHp);
      const isDyson = b.id === 'dyson_core';
      const isCryo = b.id === 'cryo_leviathan';
      if (b.phase === 1 && b.hp > 0 && b.hp <= b.maxHp * 0.66) {
        b.phase = 2;
        b.attackIndex = 0;
        b.attackCooldown = 0.85;
        b.burstRemaining = 0;
        this.screenShake = Math.max(this.screenShake, 0.72);
        if (b.root) {
          this._spawnExplosion(b.root.position.x, b.root.position.y, 0.6, 1.55);
          this._spawnPowerUp(
            hpRatio < (isDyson ? 0.76 : isCryo ? 0.75 : 0.72) ? 'HEAL' : 'SPREAD',
            b.root.position.x - 2.6,
            b.root.position.y
          );
        }
        if (this.audio) {
          if (isDyson) this.audio.playSolarBeamCharge();
          else if (isCryo) this.audio.playCryoBeamCharge();
          else this.audio.playBossBeamCharge();
        }
      } else if (b.phase === 2 && b.hp > 0 && b.hp <= b.maxHp * 0.33) {
        b.phase = 3;
        b.attackIndex = 0;
        b.attackCooldown = 0.75;
        b.burstRemaining = 0;
        b.beamState = 'none';
        if (b.beamGroup) b.beamGroup.visible = false;
        this.screenShake = Math.max(this.screenShake, 0.88);
        if (b.root) {
          this._spawnExplosion(b.root.position.x, b.root.position.y, 0.6, 1.85);
          this._spawnPowerUp(
            hpRatio < (isDyson ? 0.80 : isCryo ? 0.78 : 0.75) ? 'HEAL' : 'SHIELD',
            b.root.position.x - 2.6,
            b.root.position.y
          );
        }
        if (this.audio) {
          if (isDyson) this.audio.playSolarBeamCharge();
          else if (isCryo) this.audio.playCryoBeamCharge();
          else this.audio.playBossBeamCharge();
        }
      }
    } else if (b.phase === 1 && b.hp > 0 && b.hp <= b.maxHp * 0.5) {
      b.phase = 2;
      b.attackIndex = 0; // Immediately showcase Heavy Void Beam on first Phase 2 attack!
      b.attackCooldown = 0.85;
      b.burstRemaining = 0;
      this.screenShake = Math.max(this.screenShake, 0.78);
      if (b.root) {
        this._spawnExplosion(b.root.position.x, b.root.position.y, 0.6, 1.55);
        // Guaranteed Phase 2 Helper Drop (random HEAL or SPREAD LASER)
        const helperType = Math.random() < 0.5 ? 'HEAL' : 'SPREAD';
        this._spawnPowerUp(helperType, b.root.position.x - 2.6, b.root.position.y);
      }
      if (this.audio) this.audio.playBossBeamCharge();
    }

    if (this.callbacks.onBossStatus) {
      this.callbacks.onBossStatus({
        active: true,
        hp: b.hp,
        maxHp: b.maxHp,
        phase: b.phase,
        name: (b.spec || BOSS_SPEC).name,
      });
    }

    // Check Boss Defeat (HP === 0)
    if (b.hp <= 0) {
      b.state = 'dying';
      b.stateTimer = 0;
      b.deathBurstCount = 0;
      b.deathBurstTimer = 0.05;
      b.beamState = 'none';
      b.burstRemaining = 0;
      if (b.beamGroup) b.beamGroup.visible = false;

      // Clear remaining enemy bullets, boss meteors & plasma mines so player celebrates safely
      for (let i = this.activeEnemyBullets.length - 1; i >= 0; i--) {
        this._recycleEnemyBullet(i);
      }
      for (let i = this.activeAsteroids.length - 1; i >= 0; i--) {
        if (this.activeAsteroids[i].isBossMeteor) {
          const p = this.activeAsteroids[i].mesh.position;
          this._spawnExplosion(p.x, p.y, p.z, 0.72);
          this._recycleAsteroid(i);
        }
      }
      for (let i = this.activeMines.length - 1; i >= 0; i--) {
        const p = this.activeMines[i].group.position;
        this._spawnExplosion(p.x, p.y, 0, 0.85);
        this._recycleMine(i);
      }
    }
  }

  _restoreBossMaterials(elapsed) {
    const b = this.boss;
    const isDysonCore = b.id === 'dyson_core';
    const isCryoLeviathan = b.id === 'cryo_leviathan';
    const isNovaSovereign = b.id === 'nova_sovereign';
    const isAsteroidCore = b.id === 'asteroid_core';
    const enraged = b.phase >= 2;
    const pulseRate = b.phase >= 3 ? 20 : 12;
    const pulse = enraged ? (b.phase >= 3 ? 2.4 : 2.0) + Math.sin(elapsed * pulseRate) * 0.65 : 1.0;
    const enragedHex = isDysonCore
      ? Math.sin(elapsed * pulseRate) > 0 ? 0xff9a18 : 0xffe066
      : isCryoLeviathan
        ? Math.sin(elapsed * pulseRate) > 0 ? 0x00d4ff : 0x9ef8ff
        : isNovaSovereign
          ? Math.sin(elapsed * pulseRate) > 0 ? 0xff2e4d : 0xffd166
          : isAsteroidCore
            ? Math.sin(elapsed * 12) > 0 ? 0xc84bff : 0xff6a00
            : 0xff2b14;

    for (const m of b.materials) {
      if (!m.emissive) continue;
      if (enraged && m.userData.isCoreOrEmissive) {
        m.emissive.setHex(enragedHex);
        m.emissiveIntensity = pulse;
      } else {
        m.emissive.setHex(m.userData.baseEmissiveHex ?? 0x000000);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? 0;
      }
    }
  }

  _buildBossBeamVisuals() {
    const beamLen = 52.0;
    const group = new THREE.Group();
    group.name = 'Boss_Heavy_Beam_Group';
    group.visible = false;

    // 1. Telegraph Aim Line (stretching left along -X from Muzzle_Main)
    const teleGeo = new THREE.PlaneGeometry(beamLen, 0.28);
    teleGeo.translate(-beamLen * 0.5, 0, 0);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const telegraphMesh = new THREE.Mesh(teleGeo, teleMat);
    group.add(telegraphMesh);

    // 2. Charging Core Sphere at Muzzle_Main
    const chargeMat = new THREE.MeshBasicMaterial({
      color: 0xff9a3c,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const chargeSphere = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), chargeMat);
    group.add(chargeSphere);

    // 3. Active Heavy Void / Core Beam Core (White-Hot) + Sheath
    const coreGeo = new THREE.PlaneGeometry(beamLen, 0.82);
    coreGeo.translate(-beamLen * 0.5, 0, 0.05);
    const beamCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff5dc,
      side: THREE.DoubleSide,
    });
    const beamCoreMesh = new THREE.Mesh(coreGeo, beamCoreMat);
    beamCoreMesh.visible = false;
    group.add(beamCoreMesh);

    const outerGeo = new THREE.PlaneGeometry(beamLen, 2.25);
    outerGeo.translate(-beamLen * 0.5, 0, 0);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamOuterMesh = new THREE.Mesh(outerGeo, outerMat);
    beamOuterMesh.visible = false;
    group.add(beamOuterMesh);

    this.group.add(group);
    this.boss.beamGroup = group;
    this.boss.telegraphMesh = telegraphMesh;
    this.boss.telegraphMat = teleMat;
    this.boss.chargeSphere = chargeSphere;
    this.boss.chargeMat = chargeMat;
    this.boss.beamCoreMesh = beamCoreMesh;
    this.boss.beamCoreMat = beamCoreMat;
    this.boss.beamOuterMesh = beamOuterMesh;
    this.boss.beamOuterMat = outerMat;
  }

  // ===========================================================================
  // Particle Burst Explosions & Hit Sparks (Object Pooled)
  // ===========================================================================

  _spawnExplosion(x, y, z, scale = 1.0) {
    if (this.explosionPool.length === 0) {
      if (this.activeExplosions.length > 0) this._recycleExplosion(0);
      else return;
    }
    const exp = this.explosionPool.pop();
    exp.group.position.set(x, y, z);
    exp.age = 0;
    exp.duration = 0.56 * Math.sqrt(scale);
    exp.scale = scale;

    exp.flashMesh.scale.setScalar(0.35 * scale);
    exp.flashMat.opacity = 0.95;
    exp.ringMesh.scale.setScalar(0.3 * scale);
    exp.ringMat.opacity = 0.85;

    for (const p of exp.particles) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (6.5 + Math.random() * 14.5) * scale;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.vz = (Math.random() - 0.5) * 6.0 * scale;
      p.mesh.position.set(0, 0, 0);
      p.mesh.scale.setScalar((0.65 + Math.random() * 0.75) * scale);
      p.mesh.visible = true;
    }

    exp.group.visible = true;
    this.activeExplosions.push(exp);
  }

  _recycleExplosion(activeIdx) {
    const exp = this.activeExplosions[activeIdx];
    exp.group.visible = false;
    this.activeExplosions.splice(activeIdx, 1);
    this.explosionPool.push(exp);
  }

  _updateExplosions(dt) {
    for (let i = this.activeExplosions.length - 1; i >= 0; i--) {
      const exp = this.activeExplosions[i];
      exp.age += dt;
      const t = exp.age / exp.duration;

      if (t >= 1) {
        this._recycleExplosion(i);
        continue;
      }

      const easeOut = 1 - Math.pow(1 - t, 3);
      exp.flashMesh.scale.setScalar((0.35 + easeOut * 2.4) * exp.scale);
      exp.flashMat.opacity = Math.max(0, (1 - t * 1.45) * 0.92);

      exp.ringMesh.scale.setScalar((0.35 + easeOut * 3.8) * exp.scale);
      exp.ringMat.opacity = Math.max(0, (1 - t) * 0.75);

      const drag = Math.exp(-dt * 3.6);
      const pFade = Math.max(0, 1 - t);
      exp.particleMatHot.opacity = pFade;
      exp.particleMatCore.opacity = pFade;

      for (const p of exp.particles) {
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(Math.max(0.01, pFade * exp.scale));
      }
    }
  }

  _spawnHitSpark(x, y, colorHex = 0x7ef6ff) {
    if (this.hitSparkPool.length === 0) {
      if (this.activeHitSparks.length > 0) this._recycleHitSpark(0);
      else return;
    }
    const sp = this.hitSparkPool.pop();
    sp.mesh.position.set(x, y, 0.2);
    sp.age = 0;
    sp.mat.color.setHex(colorHex);
    sp.mat.opacity = 0.9;
    sp.mesh.scale.setScalar(0.35);
    sp.mesh.visible = true;
    this.activeHitSparks.push(sp);
  }

  _recycleHitSpark(activeIdx) {
    const sp = this.activeHitSparks[activeIdx];
    sp.mesh.visible = false;
    this.activeHitSparks.splice(activeIdx, 1);
    this.hitSparkPool.push(sp);
  }

  _updateHitSparks(dt) {
    for (let i = this.activeHitSparks.length - 1; i >= 0; i--) {
      const sp = this.activeHitSparks[i];
      sp.age += dt;
      const t = sp.age / 0.14;
      if (t >= 1) {
        this._recycleHitSpark(i);
        continue;
      }
      sp.mesh.scale.setScalar(0.35 + t * 1.05);
      sp.mat.opacity = (1 - t) * 0.85;
    }
  }

  // ===========================================================================
  // Pool Builders, Parallax Space & Lighting
  // ===========================================================================

  _buildLaserPool() {
    const coreGeo = new THREE.BoxGeometry(2.1, 0.09, 0.09);
    const glowGeo = new THREE.BoxGeometry(2.55, 0.24, 0.24);

    for (let i = 0; i < LASER_POOL_SIZE; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xe6fdff });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.64,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      group.add(new THREE.Mesh(coreGeo, coreMat));
      group.add(new THREE.Mesh(glowGeo, glowMat));
      group.visible = false;
      this.group.add(group);
      this.laserPool.push({
        group,
        coreMat,
        glowMat,
        vx: LASER_SPEED,
        vy: 0,
      });
    }
  }

  _buildMissilePool() {
    const bodyGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.92, 8);
    bodyGeo.rotateZ(-Math.PI / 2); // Align along +X
    const noseGeo = new THREE.ConeGeometry(0.115, 0.34, 8);
    noseGeo.rotateZ(-Math.PI / 2);
    noseGeo.translate(0.62, 0, 0);
    const flameGeo = new THREE.ConeGeometry(0.14, 0.72, 8, 1, true);
    flameGeo.rotateZ(Math.PI / 2);
    flameGeo.translate(-0.78, 0, 0);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4656,
      metalness: 0.75,
      roughness: 0.32,
    });
    const noseMat = new THREE.MeshBasicMaterial({ color: 0xff5722 });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffb300,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const puffGeo = new THREE.SphereGeometry(0.18, 6, 6);

    for (let i = 0; i < MISSILE_POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(bodyGeo, bodyMat));
      group.add(new THREE.Mesh(noseGeo, noseMat));
      const flameMesh = new THREE.Mesh(flameGeo, flameMat);
      group.add(flameMesh);
      group.visible = false;
      this.group.add(group);

      // 3 Soft orange smoke/ember trail orbs following behind each micro-missile
      const trailPuffs = [];
      for (let p = 0; p < 3; p++) {
        const puffMat = new THREE.MeshBasicMaterial({
          color: p === 0 ? 0xffb300 : p === 1 ? 0xff6b10 : 0xff4500,
          transparent: true,
          opacity: 0.62 - p * 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const puffMesh = new THREE.Mesh(puffGeo, puffMat);
        puffMesh.scale.setScalar(1.0 + p * 0.35);
        puffMesh.visible = false;
        this.group.add(puffMesh);
        trailPuffs.push({ mesh: puffMesh });
      }

      this.missilePool.push({
        group,
        flameMesh,
        trailPuffs,
        vx: 20,
        vy: 0,
        speed: 20,
        damage: MISSILE_BASE_DAMAGE,
        age: 0,
      });
    }
  }

  _buildRailgunPool() {
    const coreGeo = new THREE.BoxGeometry(7.8, 0.14, 0.14);
    const sheathGeo = new THREE.BoxGeometry(8.6, 0.46, 0.36);
    const railGeo = new THREE.BoxGeometry(6.4, 0.06, 0.06);

    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe8ff });
    const sheathMat = new THREE.MeshBasicMaterial({
      color: 0xc84bff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const railMat = new THREE.MeshBasicMaterial({
      color: 0xe080ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (let i = 0; i < RAILGUN_POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(coreGeo, coreMat));
      group.add(new THREE.Mesh(sheathGeo, sheathMat));

      const topRail = new THREE.Mesh(railGeo, railMat);
      topRail.position.set(-0.35, 0.24, 0);
      const botRail = new THREE.Mesh(railGeo, railMat);
      botRail.position.set(-0.35, -0.24, 0);
      group.add(topRail, botRail);

      group.visible = false;
      this.group.add(group);

      this.railgunPool.push({
        group,
        prevX: 0,
        damage: RAILGUN_BASE_DAMAGE,
        hitTargets: new Set(),
      });
    }
  }

  // ===========================================================================
  // 3D Power-Up Drops (HEAL, SHIELD, SPREAD), Magnet Pull & Active Ship Buffs
  // ===========================================================================

  _createShieldDome() {
    const group = new THREE.Group();
    group.name = 'Player_Energy_Shield_Dome';
    group.visible = false;

    const shellGeo = new THREE.IcosahedronGeometry(2.65, 2);
    const shellMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    group.add(shellMesh);

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x7ef6ff,
      wireframe: true,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wireMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(2.72, 1), wireMat);
    group.add(wireMesh);

    return { group, shellMesh, shellMat, wireMesh, wireMat };
  }

  _buildPowerUpPools() {
    const types = ['HEAL', 'SHIELD', 'SPREAD'];
    for (const type of types) {
      const pool = this.powerUpPools[type];
      for (let i = 0; i < POWERUP_POOL_PER_TYPE; i++) {
        const mesh = this._createPowerUpCapsuleMesh(type);
        mesh.visible = false;
        this.group.add(mesh);
        pool.push({
          type,
          mesh,
          baseY: 0,
          age: 0,
          vx: -4.2,
          vy: 0,
        });
      }
    }
  }

  _createPowerUpCapsuleMesh(type) {
    const root = new THREE.Group();
    root.name = `PowerUp_${type}`;

    if (type === 'HEAL') {
      // Neon Green (#00FF88) 3D Medical Cross + Rotating Energy Ring
      const coreMat = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x00ff88,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      root.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.30, 0.30), coreMat));
      root.add(new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.95, 0.30), coreMat));
      root.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.88, 0), glowMat));
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.96, 0.06, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0x9effcc })
      );
      root.add(ring);
    } else if (type === 'SHIELD') {
      // Bright Nova Cyan (#00E5FF) Faceted Shield Orb + Dual Tilted Orbital Rings
      const coreMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, wireframe: true });
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0x7ef6ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      root.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.76, 1), coreMat));
      root.add(new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), innerMat));
      const r1 = new THREE.Mesh(
        new THREE.TorusGeometry(0.98, 0.055, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff })
      );
      r1.rotation.x = Math.PI / 3;
      const r2 = r1.clone();
      r2.rotation.y = Math.PI / 2;
      root.add(r1, r2);
    } else {
      // Safety Amber (#FFB300) Diamond Weapon Core + 3 Fanned Prongs + Gold Ring
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffb300 });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xffd266,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      root.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), coreMat));
      root.add(new THREE.Mesh(new THREE.SphereGeometry(0.86, 10, 10), glowMat));
      for (const deg of [-24, 0, 24]) {
        const prong = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 0.14, 0.14),
          new THREE.MeshBasicMaterial({ color: 0xfff0b8 })
        );
        const rad = THREE.MathUtils.degToRad(deg);
        prong.position.set(Math.cos(rad) * 0.45, Math.sin(rad) * 0.45, 0);
        prong.rotation.z = rad;
        root.add(prong);
      }
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.98, 0.06, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xffb300 })
      );
      root.add(ring);
    }

    return root;
  }

  _trySpawnEnemyPowerUp(enemyType, x, y) {
    const chance = POWERUP_DROP_RATES[enemyType] ?? 0;
    if (chance <= 0 || Math.random() > chance) return;

    const r = Math.random();
    const type = r < 0.34 ? 'HEAL' : r < 0.67 ? 'SHIELD' : 'SPREAD';
    this._spawnPowerUp(type, x, y);
  }

  _spawnPowerUp(type, x, y) {
    const pool = this.powerUpPools[type];
    if (!pool || pool.length === 0) return;
    const item = pool.pop();
    item.age = 0;
    item.baseY = THREE.MathUtils.clamp(y, this.bounds.minY + 1.5, this.bounds.maxY - 1.5);
    item.vx = -4.2;
    item.vy = 0;
    item.mesh.position.set(x, item.baseY, 0);
    item.mesh.rotation.set(0, 0, 0);
    item.mesh.visible = true;
    this.activePowerUps.push(item);
  }

  _recyclePowerUp(activeIdx) {
    const item = this.activePowerUps[activeIdx];
    item.mesh.visible = false;
    this.activePowerUps.splice(activeIdx, 1);
    this.powerUpPools[item.type].push(item);
  }

  _updatePowerUps(dt, elapsed) {
    const cullLeftX = this.bounds.minX - 6.5;
    const magnetRadius = 7.4;
    const pickupRadius = 1.95;

    for (let i = this.activePowerUps.length - 1; i >= 0; i--) {
      const p = this.activePowerUps[i];
      p.age += dt;

      // Gentle 3D rotation & luminous pulse
      p.mesh.rotation.y = elapsed * 2.4 + i;
      p.mesh.rotation.x = Math.sin(elapsed * 2.0 + i) * 0.35;
      const pulse = 0.94 + Math.sin(elapsed * 6.5 + i) * 0.08;
      p.mesh.scale.setScalar(pulse);

      // Magnet Pull smoothly draws capsule toward player ship when flying nearby
      if (this.playerAlive) {
        const dx = this.shipPos.x - p.mesh.position.x;
        const dy = this.shipPos.y - p.mesh.position.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= pickupRadius) {
          this._collectPowerUp(p.type);
          this._recyclePowerUp(i);
          continue;
        }

        if (dist < magnetRadius && dist > 0.01) {
          const pullStrength = 1 - dist / magnetRadius;
          const pullSpeed = 10.0 + pullStrength * 22.0;
          p.mesh.position.x += (dx / dist) * pullSpeed * dt;
          p.mesh.position.y += (dy / dist) * pullSpeed * dt;
        } else {
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y = p.baseY + Math.sin(p.age * 3.2) * 0.55;
        }
      } else {
        p.mesh.position.x += p.vx * dt;
      }

      if (p.mesh.position.x < cullLeftX) {
        this._recyclePowerUp(i);
      }
    }
  }

  _collectPowerUp(type) {
    if (this.audio) this.audio.playPowerUp(type);

    if (type === 'HEAL') {
      this._spawnHitSpark(this.shipPos.x, this.shipPos.y, 0x00ff88);
      if (this.callbacks.onPlayerHeal) {
        const updatedHp = this.callbacks.onPlayerHeal(30);
        if (typeof updatedHp === 'number') this.currentHp = updatedHp;
      } else {
        this.currentHp = Math.min(this.playerStats.maxHp, this.currentHp + 30);
      }
      if (this.callbacks.onPickupToast) this.callbacks.onPickupToast('HEAL', '+30 HULL');
    } else if (type === 'SHIELD') {
      this.buffs.shieldHits = SHIELD_MAX_HITS;
      this.buffs.shieldTimer = SHIELD_MAX_DURATION;
      this.buffs.shieldFlashTimer = 0.2;
      if (this.shieldDome) this.shieldDome.group.visible = true;
      this._spawnHitSpark(this.shipPos.x, this.shipPos.y, 0x00e5ff);
      if (this.callbacks.onPickupToast) this.callbacks.onPickupToast('SHIELD', 'SHIELD UP // 2 HITS');
      this._emitBuffsToHUD();
    } else if (type === 'SPREAD') {
      this.buffs.spreadTimer = SPREAD_MAX_DURATION;
      this._spawnHitSpark(this.shipPos.x, this.shipPos.y, 0xffb300);
      if (this.callbacks.onPickupToast) this.callbacks.onPickupToast('SPREAD', 'SPREAD LASER!');
      this._emitBuffsToHUD();
    }
  }

  _resetPlayerBuffs() {
    this.buffs.shieldHits = 0;
    this.buffs.shieldTimer = 0;
    this.buffs.shieldFlashTimer = 0;
    this.buffs.spreadTimer = 0;
    this.buffs.uiSyncTimer = 0;
    if (this.shieldDome) this.shieldDome.group.visible = false;
    this._emitBuffsToHUD();
  }

  _updatePlayerBuffs(dt, elapsed) {
    const b = this.buffs;
    let changed = false;

    if (b.shieldTimer > 0) {
      b.shieldTimer = Math.max(0, b.shieldTimer - dt);
      if (b.shieldTimer === 0) {
        b.shieldHits = 0;
        changed = true;
      }
    }

    if (b.spreadTimer > 0) {
      b.spreadTimer = Math.max(0, b.spreadTimer - dt);
      if (b.spreadTimer === 0) changed = true;
    }

    if (b.shieldFlashTimer > 0) {
      b.shieldFlashTimer = Math.max(0, b.shieldFlashTimer - dt);
    }

    // Animate 3D Energy Shield Dome on Ship_Velocity
    if (this.shieldDome) {
      const shieldActive = this.playerAlive && b.shieldHits > 0 && b.shieldTimer > 0;
      this.shieldDome.group.visible = shieldActive;
      if (shieldActive) {
        this.shieldDome.wireMesh.rotation.y = elapsed * 1.1;
        this.shieldDome.wireMesh.rotation.x = elapsed * 0.55;
        const lowWarn = b.shieldTimer < 2.5 ? 0.55 + 0.45 * Math.abs(Math.sin(elapsed * 16)) : 1.0;
        const hitBoost = b.shieldFlashTimer > 0 ? 0.45 : 0;
        const hitsTint = b.shieldHits === 1 ? 0x66f0ff : 0x00e5ff;
        this.shieldDome.shellMat.color.setHex(b.shieldFlashTimer > 0 ? 0xffffff : hitsTint);
        this.shieldDome.shellMat.opacity = (0.15 + hitBoost) * lowWarn;
        this.shieldDome.wireMat.opacity = (0.36 + hitBoost * 0.9) * lowWarn;
      }
    }

    // Throttle smooth HUD countdown updates (~15Hz while buffs are ticking)
    const anyActive = b.shieldTimer > 0 || b.spreadTimer > 0;
    if (changed) {
      this._emitBuffsToHUD();
      b.uiSyncTimer = 0;
    } else if (anyActive) {
      b.uiSyncTimer += dt;
      if (b.uiSyncTimer >= 0.065) {
        b.uiSyncTimer = 0;
        this._emitBuffsToHUD();
      }
    }
  }

  _emitBuffsToHUD() {
    if (this.callbacks.onBuffsChange) {
      this.callbacks.onBuffsChange({
        shieldHits: this.buffs.shieldHits,
        shieldTime: this.buffs.shieldTimer,
        spreadTime: this.buffs.spreadTimer,
      });
    }
  }

  _buildEnemyBulletPool() {
    const coreGeo = new THREE.SphereGeometry(0.24, 10, 10);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff3cc });
    const haloGeo = new THREE.SphereGeometry(0.52, 10, 10);

    for (let i = 0; i < ENEMY_BULLET_POOL_SIZE; i++) {
      const mesh = new THREE.Group();
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xff4d4d,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mesh.add(new THREE.Mesh(coreGeo, coreMat));
      mesh.add(new THREE.Mesh(haloGeo, haloMat));
      mesh.visible = false;
      this.group.add(mesh);

      this.enemyBulletPool.push({
        mesh,
        haloMat,
        vx: -20,
        vy: 0,
        damage: 14,
      });
    }
  }

  _buildExplosionPools() {
    const flashGeo = new THREE.SphereGeometry(0.95, 14, 12);
    const ringGeo = new THREE.RingGeometry(0.68, 0.96, 24);
    const particleGeo = new THREE.OctahedronGeometry(0.24, 0);

    for (let i = 0; i < EXPLOSION_POOL_SIZE; i++) {
      const group = new THREE.Group();

      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xffdf99,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flashMesh = new THREE.Mesh(flashGeo, flashMat);
      group.add(flashMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff8c24,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      group.add(ringMesh);

      const particleMatHot = new THREE.MeshBasicMaterial({
        color: 0xff5a24,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const particleMatCore = new THREE.MeshBasicMaterial({
        color: 0xffd266,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const particles = [];
      for (let p = 0; p < 14; p++) {
        const pm = new THREE.Mesh(particleGeo, p % 2 === 0 ? particleMatHot : particleMatCore);
        group.add(pm);
        particles.push({ mesh: pm, vx: 0, vy: 0, vz: 0 });
      }

      group.visible = false;
      this.group.add(group);
      this.explosionPool.push({
        group,
        flashMesh,
        flashMat,
        ringMesh,
        ringMat,
        particleMatHot,
        particleMatCore,
        particles,
        age: 0,
        duration: 0.55,
        scale: 1,
      });
    }

    const sparkGeo = new THREE.SphereGeometry(0.36, 8, 8);
    for (let i = 0; i < HIT_SPARK_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7ef6ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.hitSparkPool.push({ mesh, mat, age: 0 });
    }
  }

  _createNebulaTexture(innerColor, midColor, seed = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 256);

    let s = 4201 + seed * 131;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    for (let i = 0; i < 24; i++) {
      const cx = 64 + rand() * 384;
      const cy = 40 + rand() * 176;
      const r = 45 + rand() * 95;
      const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      g.addColorStop(0.0, innerColor);
      g.addColorStop(0.45, midColor);
      g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildParallaxSpace() {
    const bgGroup = new THREE.Group();
    bgGroup.name = 'Stage1_Parallax_Space';
    this.group.add(bgGroup);

    const starSpecs = [
      { count: 420, zMin: -44, zMax: -34, spanX: 140, spanY: 66, size: 0.28, speed: 4.5, color: 0x8cc2ff },
      { count: 300, zMin: -28, zMax: -18, spanX: 120, spanY: 54, size: 0.36, speed: 12.0, color: 0xc8eeff },
      { count: 160, zMin: -14, zMax: -6,  spanX: 100, spanY: 42, size: 0.44, speed: 24.0, color: 0xffffff },
    ];

    for (const spec of starSpecs) {
      const positions = new Float32Array(spec.count * 3);
      for (let i = 0; i < spec.count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * spec.spanX;
        positions[i * 3 + 1] = (Math.random() - 0.5) * spec.spanY;
        positions[i * 3 + 2] = spec.zMin + Math.random() * (spec.zMax - spec.zMin);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: spec.color,
        size: spec.size,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        fog: false,
      });
      const points = new THREE.Points(geo, mat);
      bgGroup.add(points);
      this.starLayers.push({ points, positions, spanX: spec.spanX, speed: spec.speed });
    }

    const nebSpecs = [
      {
        x: -18, y: 6, z: -36, w: 68, h: 34, speed: 1.6,
        inner: 'rgba(20, 68, 175, 0.34)', mid: 'rgba(10, 32, 95, 0.14)',
        s2Inner: 'rgba(82, 24, 148, 0.40)', s2Mid: 'rgba(34, 12, 80, 0.18)',
        seed: 1,
      },
      {
        x: 28, y: -4, z: -30, w: 62, h: 32, speed: 2.4,
        inner: 'rgba(102, 46, 172, 0.28)', mid: 'rgba(42, 18, 92, 0.11)',
        s2Inner: 'rgba(38, 16, 98, 0.36)', s2Mid: 'rgba(22, 10, 64, 0.16)',
        seed: 2,
      },
      {
        x: 66, y: 4, z: -24, w: 54, h: 26, speed: 3.5,
        inner: 'rgba(0, 205, 255, 0.22)', mid: 'rgba(12, 92, 168, 0.08)',
        s2Inner: 'rgba(156, 62, 34, 0.26)', s2Mid: 'rgba(84, 24, 18, 0.12)',
        seed: 3,
      },
    ];

    for (const n of nebSpecs) {
      const texStage1 = this._createNebulaTexture(n.inner, n.mid, n.seed);
      const texStage2 = this._createNebulaTexture(n.s2Inner, n.s2Mid, n.seed + 11);
      const s3 = [
        ['rgba(255, 46, 77, 0.32)', 'rgba(110, 14, 40, 0.14)'],
        ['rgba(22, 28, 110, 0.38)', 'rgba(10, 12, 52, 0.16)'],
        ['rgba(255, 209, 102, 0.22)', 'rgba(150, 60, 30, 0.10)'],
      ][(n.seed - 1) % 3];
      const texStage3 = this._createNebulaTexture(s3[0], s3[1], n.seed + 23);
      const s4 = [
        ['rgba(40, 195, 255, 0.36)', 'rgba(14, 72, 148, 0.16)'],
        ['rgba(16, 98, 178, 0.38)', 'rgba(8, 38, 86, 0.16)'],
        ['rgba(170, 240, 255, 0.28)', 'rgba(32, 142, 210, 0.12)'],
      ][(n.seed - 1) % 3];
      const texStage4 = this._createNebulaTexture(s4[0], s4[1], n.seed + 37);
      const s5 = [
        ['rgba(24, 152, 128, 0.36)', 'rgba(10, 66, 58, 0.16)'],
        ['rgba(255, 168, 48, 0.30)', 'rgba(128, 68, 16, 0.14)'],
        ['rgba(54, 232, 168, 0.24)', 'rgba(14, 96, 78, 0.10)'],
      ][(n.seed - 1) % 3];
      const texStage5 = this._createNebulaTexture(s5[0], s5[1], n.seed + 53);
      const mat = new THREE.MeshBasicMaterial({
        map: texStage1,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(n.w, n.h), mat);
      mesh.position.set(n.x, n.y, n.z);
      bgGroup.add(mesh);
      this.nebulaLayers.push({ mesh, speed: n.speed, wrapHalf: 78, texStage1, texStage2, texStage3, texStage4, texStage5 });
    }

    const pGeo = new THREE.SphereGeometry(38, 48, 32);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0x0c2c58,
      emissive: 0x071d3d,
      emissiveIntensity: 0.65,
      roughness: 0.82,
      metalness: 0.12,
      fog: false,
    });
    this.horizonPlanet = new THREE.Mesh(pGeo, pMat);
    this.horizonPlanet.position.set(16, -44, -54);
    bgGroup.add(this.horizonPlanet);

    const atmoGeo = new THREE.SphereGeometry(39.4, 48, 32);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x00d8ff) } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 3.6);
          gl_FragColor = vec4(uColor, rim * 0.85);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.horizonAtmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    this.horizonAtmoMesh.position.copy(this.horizonPlanet.position);
    bgGroup.add(this.horizonAtmoMesh);
  }

  // ===========================================================================
  // Stage 3 // NOVA CORE, Stage 4 // CRYO ORBIT & Stage 5 // DYSON REACTOR
  // ===========================================================================

  _applyEliteTint(enemy, eliteMode) {
    const mode =
      eliteMode === 'dyson'
        ? 'dyson'
        : eliteMode === 'cryo'
          ? 'cryo'
          : eliteMode
            ? 'crimson'
            : null;
    for (const m of enemy.materials) {
      if (!m.emissive) continue;
      if (m.userData.origEmissiveHex === undefined) {
        m.userData.origEmissiveHex = m.userData.baseEmissiveHex ?? 0x000000;
        m.userData.origEmissiveInt = m.userData.baseEmissiveIntensity ?? 0;
      }
      if (mode === 'dyson') {
        m.userData.baseEmissiveHex = 0xffb830;
        m.userData.baseEmissiveIntensity = 0.68;
      } else if (mode === 'cryo') {
        m.userData.baseEmissiveHex = 0x28d8ff;
        m.userData.baseEmissiveIntensity = 0.62;
      } else if (mode === 'crimson') {
        m.userData.baseEmissiveHex = 0xff2e4d;
        m.userData.baseEmissiveIntensity = 0.6;
      } else {
        m.userData.baseEmissiveHex = m.userData.origEmissiveHex;
        m.userData.baseEmissiveIntensity = m.userData.origEmissiveInt;
      }
    }
  }

  _completeStage3() {
    this.stage2Complete = true; // halts wave spawning, asteroid & mine spawning
    for (let i = this.activeEnemyBullets.length - 1; i >= 0; i--) this._recycleEnemyBullet(i);
    for (let i = this.activeMines.length - 1; i >= 0; i--) {
      const p = this.activeMines[i].group.position;
      this._spawnExplosion(p.x, p.y, 0, 1.1);
      this._recycleMine(i);
    }
    if (this.audio) this.audio.playVictoryChime();
    if (this.callbacks.onStageClear) this.callbacks.onStageClear(null);
  }

  _buildMinePool() {
    const coreGeo = new THREE.OctahedronGeometry(0.72, 0);
    const shellGeo = new THREE.IcosahedronGeometry(0.98, 0);
    const ringGeo = new THREE.TorusGeometry(1.12, 0.06, 6, 24);
    for (let i = 0; i < MINE_POOL_SIZE; i++) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x3a0a14,
        emissive: 0xff2e4d,
        emissiveIntensity: 1.0,
        roughness: 0.4,
        metalness: 0.3,
        flatShading: true,
      });
      const shellMat = new THREE.MeshBasicMaterial({
        color: 0xff2e4d,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      const shell = new THREE.Mesh(shellGeo, shellMat);
      const ring1 = new THREE.Mesh(ringGeo, ringMat);
      const ring2 = new THREE.Mesh(ringGeo, ringMat);
      ring2.rotation.y = Math.PI / 2;
      group.add(core, shell, ring1, ring2);
      group.visible = false;
      this.group.add(group);
      this.minePool.push({
        group, core, shell, rings: [ring1, ring2], coreMat, shellMat, ringMat,
        hp: 36, maxHp: 36, hitRadius: 1.15, vx: -6, vy: 0, age: 0, hitFlashTimer: 0,
      });
    }
  }

  _spawnMine() {
    if (this.minePool.length === 0) return;
    const m = this.minePool.pop();
    m.hp = 30 + Math.floor(Math.random() * 16);
    m.maxHp = m.hp;
    m.vx = -(5.4 + Math.random() * 3.2);
    m.vy = (Math.random() - 0.5) * 1.6;
    m.age = 0;
    m.hitFlashTimer = 0;
    const y = THREE.MathUtils.lerp(this.bounds.minY + 2.0, this.bounds.maxY - 2.0, Math.random());
    m.group.position.set(this.bounds.maxX + 6.5 + Math.random() * 2.5, y, 0);
    m.group.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    m.group.visible = true;
    this.activeMines.push(m);
  }

  _spawnBossMine(x, y, vx, vy) {
    if (this.minePool.length === 0) {
      if (this.activeMines.length > 0) this._recycleMine(0);
      else return;
    }
    const m = this.minePool.pop();
    m.hp = 32;
    m.maxHp = 32;
    m.vx = vx;
    m.vy = vy;
    m.age = 0;
    m.hitFlashTimer = 0;
    m.group.position.set(x, y, 0);
    m.group.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    m.group.visible = true;
    this.activeMines.push(m);
  }

  _recycleMine(activeIdx) {
    const m = this.activeMines[activeIdx];
    m.group.visible = false;
    m.coreMat.emissive.setHex(0xff2e4d);
    this.activeMines.splice(activeIdx, 1);
    this.minePool.push(m);
  }

  _damageMine(activeIdx, dmg, hitX, hitY) {
    const m = this.activeMines[activeIdx];
    if (!m) return;
    m.hp -= dmg;
    if (m.hp <= 0) {
      this._detonateMine(activeIdx);
      return;
    }
    m.hitFlashTimer = 0.08;
    m.coreMat.emissive.setHex(0xffd166);
    m.coreMat.emissiveIntensity = 2.4;
    this._spawnHitSpark(hitX, hitY, 0xffd166);
    if (this.audio) this.audio.playEnemyHit();
  }

  _detonateMine(activeIdx) {
    const m = this.activeMines[activeIdx];
    const x = m.group.position.x;
    const y = m.group.position.y;
    this._recycleMine(activeIdx);

    this._spawnExplosion(x, y, 0, 2.1);
    this._spawnHitSpark(x, y, 0xffd166);
    this.screenShake = Math.max(this.screenShake, 0.32);
    if (this.audio) this.audio.playMineBlast();

    // AoE shockwave: damages nearby hostiles & rocks (friendly-safe for the player)
    for (let ei = this.activeEnemies.length - 1; ei >= 0; ei--) {
      const e = this.activeEnemies[ei];
      const d = Math.hypot(e.root.position.x - x, e.root.position.y - y);
      if (d <= MINE_AOE_RADIUS + e.hitRadius * 0.6) {
        this._damageEnemy(ei, MINE_AOE_DAMAGE, e.root.position.x, e.root.position.y);
      }
    }
    for (let ai = this.activeAsteroids.length - 1; ai >= 0; ai--) {
      const a = this.activeAsteroids[ai];
      const d = Math.hypot(a.mesh.position.x - x, a.mesh.position.y - y);
      if (d <= MINE_AOE_RADIUS + a.hitRadius) {
        this._damageAsteroid(ai, 40, a.mesh.position.x, a.mesh.position.y);
      }
    }
    if (this.boss.root && this.boss.state === 'fighting') {
      const bSpec = this.boss.spec || BOSS_SPEC;
      const bx = this.boss.root.position.x;
      const by = this.boss.root.position.y;
      if (Math.hypot(bx - x, by - y) <= MINE_AOE_RADIUS + bSpec.hitRadiusX) {
        this._damageBoss(90, x, y);
      }
    }

    if (this.callbacks.onScore) this.callbacks.onScore(MINE_SCORE, 1);
    this._tryRockDrop(x, y);
  }

  // Shared buff-orb drop gate for Stage 2 asteroids & Stage 3 mines
  _tryRockDrop(dropX, dropY) {
    const canDrop =
      this.stageElapsed >= ASTEROID_DROP_GRACE_SEC &&
      this.activePowerUps.length < MAX_ACTIVE_POWERUPS &&
      this.stageElapsed - this.lastAsteroidDropTime >= ASTEROID_DROP_COOLDOWN_SEC;
    if (!canDrop || Math.random() >= ASTEROID_DROP_CHANCE) return;
    const hpRatio = this.currentHp / Math.max(1, this.playerStats.maxHp);
    const r = Math.random();
    const type =
      hpRatio > 0.8
        ? r < 0.10 ? 'HEAL' : r < 0.55 ? 'SHIELD' : 'SPREAD'
        : r < 0.38 ? 'HEAL' : r < 0.69 ? 'SHIELD' : 'SPREAD';
    this.lastAsteroidDropTime = this.stageElapsed;
    this._spawnPowerUp(type, dropX, dropY);
  }

  _updateMines(dt, elapsed) {
    const isStage5 = this.currentStage === 5;
    const maxStageMines = isStage5 ? 3 : MINE_MAX_ACTIVE;
    if ((this.currentStage === 3 || isStage5) && this.playerAlive && !this.stage2Complete && this.boss.state === 'inactive') {
      this.mineSpawnTimer -= dt;
      if (this.mineSpawnTimer <= 0 && this.activeMines.length < maxStageMines) {
        this._spawnMine();
        this.mineSpawnTimer = (isStage5 ? 3.2 : 2.4) + Math.random() * 1.6;
      }
    }

    const minX = this.bounds.minX - 8.0;
    const maxX = this.bounds.maxX + 14.0;
    const minY = this.bounds.minY - 8.0;
    const maxY = this.bounds.maxY + 8.0;

    for (let i = this.activeMines.length - 1; i >= 0; i--) {
      const m = this.activeMines[i];
      m.age += dt;
      m.group.position.x += m.vx * dt;
      m.group.position.y += m.vy * dt;
      m.group.rotation.x += dt * 1.1;
      m.group.rotation.y += dt * 1.7;
      m.rings[0].rotation.z += dt * 2.2;
      m.rings[1].rotation.x += dt * 1.8;

      if (m.hitFlashTimer > 0) {
        m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);
        if (m.hitFlashTimer === 0) m.coreMat.emissive.setHex(0xff2e4d);
      }
      if (m.hitFlashTimer === 0) {
        // Warning blink quickens as the mine closes on the player
        const dist = Math.hypot(m.group.position.x - this.shipPos.x, m.group.position.y - this.shipPos.y);
        const near = THREE.MathUtils.clamp(1 - dist / 14, 0, 1);
        const blink = 0.5 + 0.5 * Math.sin(m.age * (6 + near * 14));
        m.coreMat.emissiveIntensity = 0.5 + blink * 1.3;
        m.ringMat.opacity = 0.45 + blink * 0.5;
      }

      if (
        m.group.position.x < minX ||
        m.group.position.x > maxX ||
        m.group.position.y < minY ||
        m.group.position.y > maxY
      ) {
        this._recycleMine(i);
      }
    }
  }

  _buildStage3Fx() {
    const group = new THREE.Group();
    group.name = 'Stage3_NovaCore_FX';
    group.visible = false;
    this.group.add(group);

    const crimsonMat = new THREE.MeshBasicMaterial({
      color: 0xff2e4d, transparent: true, opacity: 0.38,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const goldMat = new THREE.MeshBasicMaterial({
      color: 0xffd166, transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const pylonGeo = new THREE.BoxGeometry(0.22, 52, 0.22);
    const pylons = [];
    for (let i = 0; i < 9; i++) {
      const p = new THREE.Mesh(pylonGeo, i % 3 === 0 ? goldMat : crimsonMat);
      p.position.set(-62 + i * 15.5, 0, -19 - (i % 4) * 4.5);
      group.add(p);
      pylons.push(p);
    }

    const beamGeo = new THREE.PlaneGeometry(130, 0.08);
    const beams = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(beamGeo, i % 2 === 0 ? goldMat : crimsonMat);
      b.position.set(0, -9 + i * 6, -27 - i * 2);
      group.add(b);
      beams.push(b);
    }

    const moteCount = 140;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 110;
      motePos[i * 3 + 1] = (Math.random() - 0.5) * 48;
      motePos[i * 3 + 2] = -14 + Math.random() * 10;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: 0xffd166, size: 0.3, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      })
    );
    group.add(motes);

    this.stage3Fx = { group, pylons, beams, motes, motePos };
  }

  _updateStage3Fx(dt, elapsed) {
    const fx = this.stage3Fx;
    if (!fx || !fx.group.visible) return;
    for (const p of fx.pylons) {
      p.position.x -= 6.5 * dt;
      if (p.position.x < -70) p.position.x += 140;
    }
    fx.beams.forEach((b, i) => {
      b.position.y = -9 + i * 6 + Math.sin(elapsed * 0.6 + i * 1.7) * 1.2;
    });
    const arr = fx.motePos;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] -= 14 * dt;
      if (arr[i] < -55) arr[i] += 110;
    }
    fx.motes.geometry.attributes.position.needsUpdate = true;
  }

  _buildStage4Fx() {
    const group = new THREE.Group();
    group.name = 'Stage4_CryoOrbit_FX';
    group.visible = false;
    this.group.add(group);

    // Tilted translucent glacial orbital ice ring arching behind the horizon planet
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7ce8ff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const iceRing = new THREE.Mesh(new THREE.TorusGeometry(26, 1.35, 8, 56), ringMat);
    iceRing.position.set(10, -24, -42);
    iceRing.rotation.set(Math.PI * 0.42, -0.35, 0.22);
    group.add(iceRing);

    // 14 Low-poly floating glacier crystal shards across deep orbit
    const shardGeo = new THREE.OctahedronGeometry(1.0, 0);
    const shardMatA = new THREE.MeshStandardMaterial({
      color: 0x48c8f5,
      emissive: 0x0b5888,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.18,
      flatShading: true,
      fog: false,
    });
    const shardMatB = new THREE.MeshStandardMaterial({
      color: 0xa6f2ff,
      emissive: 0x1680b8,
      emissiveIntensity: 0.68,
      roughness: 0.22,
      metalness: 0.22,
      flatShading: true,
      fog: false,
    });
    const shards = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(shardGeo, i % 2 === 0 ? shardMatA : shardMatB);
      const s = 0.8 + (i % 4) * 0.48;
      m.scale.set(s * 0.85, s * 1.45, s * 0.72);
      m.position.set(
        -56 + i * 8.8 + (i % 3) * 1.6,
        (i % 2 === 0 ? 1 : -1) * (4.5 + (i % 5) * 2.4),
        -18 - (i % 5) * 3.5
      );
      m.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      group.add(m);
      shards.push({ mesh: m, speed: 3.2 + (i % 4) * 0.95, spin: (i % 2 === 0 ? 1 : -1) * 0.35 });
    }

    // 160 Drifting glacial frost snow motes
    const moteCount = 160;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 116;
      motePos[i * 3 + 1] = (Math.random() - 0.5) * 50;
      motePos[i * 3 + 2] = -14 + Math.random() * 10;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: 0xb8f4ff,
        size: 0.30,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    group.add(motes);

    this.stage4Fx = { group, iceRing, shards, motes, motePos };
  }

  _updateStage4Fx(dt, elapsed) {
    const fx = this.stage4Fx;
    if (!fx || !fx.group.visible) return;
    fx.iceRing.rotation.z = 0.22 + elapsed * 0.04;
    for (const s of fx.shards) {
      s.mesh.position.x -= s.speed * dt;
      s.mesh.rotation.y += s.spin * dt;
      if (s.mesh.position.x < -64) s.mesh.position.x += 128;
    }
    const arr = fx.motePos;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] -= 15.5 * dt;
      arr[i + 1] += Math.sin(elapsed * 1.6 + i) * 0.45 * dt;
      if (arr[i] < -58) arr[i] += 116;
      if (arr[i + 1] > 25) arr[i + 1] = -25;
      if (arr[i + 1] < -25) arr[i + 1] = 25;
    }
    fx.motes.geometry.attributes.position.needsUpdate = true;
  }

  _buildStage5Fx() {
    const group = new THREE.Group();
    group.name = 'Stage5_DysonReactor_FX';
    group.visible = false;
    this.group.add(group);

    // Colossal Bronze-Gold Dyson Megastructure Rings + Emerald-Teal Reactor Conduits
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xb88438,
      metalness: 0.78,
      roughness: 0.34,
      emissive: 0x3a2408,
      emissiveIntensity: 0.35,
      fog: false,
    });
    const tealMat = new THREE.MeshBasicMaterial({
      color: 0x2ee8a5,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const amberMat = new THREE.MeshBasicMaterial({
      color: 0xffb830,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(28, 1.4, 8, 56), bronzeMat);
    ringOuter.position.set(8, 0, -40);
    ringOuter.rotation.set(0.32, -0.45, 0);
    group.add(ringOuter);

    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(21, 1.0, 8, 48), bronzeMat);
    ringInner.position.set(8, 0, -37);
    ringInner.rotation.set(-0.38, 0.52, 0.25);
    group.add(ringInner);

    const conduitOuter = new THREE.Mesh(new THREE.TorusGeometry(27.2, 0.35, 6, 48), tealMat);
    conduitOuter.position.copy(ringOuter.position);
    conduitOuter.rotation.copy(ringOuter.rotation);
    group.add(conduitOuter);

    const beamGeo = new THREE.PlaneGeometry(140, 0.38);
    const beams = [];
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(beamGeo, tealMat);
      b.position.set(0, i === 0 ? 7.5 : -7.5, -28 - i * 4);
      group.add(b);
      beams.push(b);
    }

    const pylonGeo = new THREE.BoxGeometry(1.1, 44, 1.1);
    const pylons = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(pylonGeo, bronzeMat);
      p.position.set(-55 + i * 22, 0, -24 - (i % 3) * 4);
      group.add(p);
      pylons.push(p);
    }

    const moteCount = 180;
    const motePos = new Float32Array(moteCount * 3);
    const moteCols = new Float32Array(moteCount * 3);
    const cGold = new THREE.Color(0xffb830);
    const cTeal = new THREE.Color(0x2ee8a5);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 120;
      motePos[i * 3 + 1] = (Math.random() - 0.5) * 50;
      motePos[i * 3 + 2] = -14 + Math.random() * 10;
      const c = i % 3 === 0 ? cTeal : cGold;
      moteCols[i * 3] = c.r;
      moteCols[i * 3 + 1] = c.g;
      moteCols[i * 3 + 2] = c.b;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(moteCols, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        size: 0.34,
        vertexColors: true,
        transparent: true,
        opacity: 0.84,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    group.add(motes);

    void amberMat;
    this.stage5Fx = { group, ringOuter, ringInner, conduitOuter, beams, pylons, motes, motePos };
  }

  _updateStage5Fx(dt, elapsed) {
    const fx = this.stage5Fx;
    if (!fx || !fx.group.visible) return;
    fx.ringOuter.rotation.z = elapsed * 0.055;
    fx.conduitOuter.rotation.z = fx.ringOuter.rotation.z;
    fx.ringInner.rotation.z = -elapsed * 0.075;
    for (const p of fx.pylons) {
      p.position.x -= 7.2 * dt;
      if (p.position.x < -66) p.position.x += 132;
    }
    fx.beams.forEach((b, i) => {
      b.position.y = (i === 0 ? 7.5 : -7.5) + Math.sin(elapsed * 0.8 + i * 2.0) * 0.9;
    });
    const arr = fx.motePos;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] -= 16.5 * dt;
      if (arr[i] < -60) arr[i] += 120;
    }
    fx.motes.geometry.attributes.position.needsUpdate = true;
  }

  _buildAsteroidPool() {
    const colors = [0x4c4744, 0x5d4f43, 0x3e3c45, 0x6a5848];

    for (let i = 0; i < ASTEROID_POOL_SIZE; i++) {
      const geo =
        i % 2 === 0
          ? new THREE.IcosahedronGeometry(1.0, 1)
          : new THREE.DodecahedronGeometry(1.0, 0);

      // Deterministically perturb vertices along radial direction so seams stay watertight
      const posAttr = geo.attributes.position;
      const seed = (i + 1) * 3.17;
      for (let v = 0; v < posAttr.count; v++) {
        const vx = posAttr.getX(v);
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        const n =
          Math.sin(vx * 3.1 + seed) *
          Math.cos(vy * 2.7 - seed * 0.7) *
          Math.sin(vz * 3.5 + seed * 0.4);
        const factor = 1.0 + n * 0.22;
        posAttr.setXYZ(v, vx * factor, vy * factor, vz * factor);
      }
      geo.computeVertexNormals();

      const baseColorHex = colors[i % colors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: baseColorHex,
        flatShading: true,
        roughness: 0.86,
        metalness: 0.14,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `Asteroid_${i + 1}`;
      mesh.visible = false;
      this.group.add(mesh);

      this.asteroidPool.push({
        mesh,
        mat,
        baseColorHex,
        scale: 1,
        hitRadius: 1.1,
        hp: 55,
        maxHp: 55,
        score: ASTEROID_SCORE,
        contactDamage: ASTEROID_CONTACT_DAMAGE,
        vx: -9,
        vy: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        hitFlashTimer: 0,
        knocked: false,
        isBossMeteor: false,
        isCryoIce: false,
        baseEmissiveHex: 0x000000,
        baseEmissiveIntensity: 0,
      });
    }
  }

  _applyStageTheme(stageNumber) {
    const isStage5 = Number(stageNumber) === 5;
    const isStage4 = Number(stageNumber) === 4;
    const isStage3 = Number(stageNumber) === 3;
    const isStage2 = Number(stageNumber) === 2;
    if (this.stage3Fx) this.stage3Fx.group.visible = isStage3;
    if (this.stage4Fx) this.stage4Fx.group.visible = isStage4;
    if (this.stage5Fx) this.stage5Fx.group.visible = isStage5;

    if (isStage5) {
      // Dyson Reactor / Solar Megastructure: abyssal sea-teal + bronze-gold + solar amber (#FFB830)
      if (this.world.background) this.world.background.setHex(0x041013);
      if (this.world.fog) this.world.fog.color.setHex(0x071d22);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x8de8d8);
        this.hemiLight.groundColor.setHex(0x24180c);
        this.hemiLight.intensity = 0.95;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xfff0d0);
        this.keyLight.intensity = 1.85;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xffa828);
        this.rimLight.intensity = 1.60;
      }
      if (this.horizonPlanet) this.horizonPlanet.visible = false;
      if (this.horizonAtmoMesh) this.horizonAtmoMesh.visible = false;
      for (const neb of this.nebulaLayers) {
        if (neb.mesh.material.map !== neb.texStage5) {
          neb.mesh.material.map = neb.texStage5;
          neb.mesh.material.needsUpdate = true;
        }
      }
      return;
    }

    if (isStage4) {
      // Cryo Orbit / Glacial Dreadnought: arctic midnight blue + luminous glacial cyan (#66F2FF)
      if (this.world.background) this.world.background.setHex(0x030b18);
      if (this.world.fog) this.world.fog.color.setHex(0x061a2c);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xa8e8ff);
        this.hemiLight.groundColor.setHex(0x0c243a);
        this.hemiLight.intensity = 0.98;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xe8f9ff);
        this.keyLight.intensity = 1.85;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0x28d8ff);
        this.rimLight.intensity = 1.55;
      }
      if (this.horizonPlanet) {
        this.horizonPlanet.visible = true;
        this.horizonPlanet.material.color.setHex(0x164a78);
        this.horizonPlanet.material.emissive.setHex(0x0b355a);
      }
      if (this.horizonAtmoMesh) {
        this.horizonAtmoMesh.visible = true;
        this.horizonAtmoMesh.material.uniforms.uColor.value.setHex(0x66f2ff);
      }
      for (const neb of this.nebulaLayers) {
        if (neb.mesh.material.map !== neb.texStage4) {
          neb.mesh.material.map = neb.texStage4;
          neb.mesh.material.needsUpdate = true;
        }
      }
      return;
    }

    if (isStage3) {
      // Nova Core / Singularity Citadel: blue-black void, crimson #FF2E4D + solar gold #FFD166
      if (this.world.background) this.world.background.setHex(0x05030c);
      if (this.world.fog) this.world.fog.color.setHex(0x12050f);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x8a6fb0);
        this.hemiLight.groundColor.setHex(0x1a0810);
        this.hemiLight.intensity = 0.85;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xffe2c0);
        this.keyLight.intensity = 1.7;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xff2e4d);
        this.rimLight.intensity = 1.5;
      }
      if (this.horizonPlanet) this.horizonPlanet.visible = false;
      if (this.horizonAtmoMesh) this.horizonAtmoMesh.visible = false;
      for (const neb of this.nebulaLayers) {
        if (neb.mesh.material.map !== neb.texStage3) {
          neb.mesh.material.map = neb.texStage3;
          neb.mesh.material.needsUpdate = true;
        }
      }
      return;
    }

    if (isStage2) {
      if (this.world.background) this.world.background.setHex(0x060412);
      if (this.world.fog) this.world.fog.color.setHex(0x0a061b);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x8874c8);
        this.hemiLight.groundColor.setHex(0x1f1418);
        this.hemiLight.intensity = 0.88;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xffe6cc);
        this.keyLight.intensity = 1.75;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xff8c1a);
        this.rimLight.intensity = 1.4;
      }
      if (this.horizonPlanet) this.horizonPlanet.visible = false;
      if (this.horizonAtmoMesh) this.horizonAtmoMesh.visible = false;
      for (const neb of this.nebulaLayers) {
        if (neb.mesh.material.map !== neb.texStage2) {
          neb.mesh.material.map = neb.texStage2;
          neb.mesh.material.needsUpdate = true;
        }
      }
    } else {
      if (this.world.background) this.world.background.setHex(0x020714);
      if (this.world.fog) this.world.fog.color.setHex(0x040d1d);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xb2e0ff);
        this.hemiLight.groundColor.setHex(0x101a2a);
        this.hemiLight.intensity = 0.95;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xeef7ff);
        this.keyLight.intensity = 1.85;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0x00d8ff);
        this.rimLight.intensity = 0.95;
      }
      if (this.horizonPlanet) {
        this.horizonPlanet.visible = true;
        this.horizonPlanet.material.color.setHex(0x0c2c58);
        this.horizonPlanet.material.emissive.setHex(0x071d3d);
      }
      if (this.horizonAtmoMesh) {
        this.horizonAtmoMesh.visible = true;
        this.horizonAtmoMesh.material.uniforms.uColor.value.setHex(0x00d8ff);
      }
      for (const neb of this.nebulaLayers) {
        if (neb.mesh.material.map !== neb.texStage1) {
          neb.mesh.material.map = neb.texStage1;
          neb.mesh.material.needsUpdate = true;
        }
      }
    }
  }

  _spawnAsteroid(yOffsetOverride = null) {
    if (this.asteroidPool.length === 0) return;
    const ast = this.asteroidPool.pop();
    const scale = 1.05 + Math.random() * 0.7;
    const hp = Math.round(45 + ((scale - 1.05) / 0.7) * 25);

    ast.scale = scale;
    ast.hitRadius = scale * 1.02;
    ast.hp = hp;
    ast.maxHp = hp;
    ast.score = ASTEROID_SCORE;
    ast.contactDamage = ASTEROID_CONTACT_DAMAGE;
    ast.vx = -(6.8 + Math.random() * 6.2);
    ast.vy = (Math.random() - 0.5) * 1.9;
    ast.rotX = (Math.random() - 0.5) * 3.2;
    ast.rotY = (Math.random() - 0.5) * 3.2;
    ast.rotZ = (Math.random() - 0.5) * 3.2;
    ast.hitFlashTimer = 0;
    ast.knocked = false;
    ast.isBossMeteor = false;
    if (this.currentStage === 5) {
      // Stage 5: Dyson Reactor — Grand Finale gauntlet with Dyson-Elite gunships, turrets & fast scouts
      if (ws.waveIndex === 1) {
        const laneY = midY + (Math.random() - 0.5) * spanY * 0.22;
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: i * 0.2, baseY: laneY, phase: i * 0.48, amp: 3.1, speed: 18.2 });
        }
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.45, baseY: midY + spanY * 0.2, holdX: this.bounds.maxX * 0.52, phase: 0.2, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.2, holdX: this.bounds.maxX * 0.62, phase: 2.4, elite: 'dyson' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 1.25, elite: 'dyson' });
      } else if (ws.waveIndex === 2) {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: 'dyson' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.55, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.45, baseY: midY + spanY * 0.24, holdX: this.bounds.maxX * 0.5, phase: 0.7, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.95, baseY: midY - spanY * 0.24, holdX: this.bounds.maxX * 0.6, phase: 2.9, elite: 'dyson' });
        for (let i = 0; i < 6; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.25 + i * 0.22, baseY: midY, phase: i * 0.6, amp: 3.2, speed: 18.4 });
        }
      } else {
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'bottom', delay: 0.1, elite: 'dyson' });
        spawns.push({ type: 'MOUNTED_TURRET', mountSide: 'top', delay: 0.5, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.4, baseY: midY + spanY * 0.26, holdX: this.bounds.maxX * 0.48, phase: 0.3, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 0.85, baseY: midY, holdX: this.bounds.maxX * 0.6, phase: 1.6, elite: 'dyson' });
        spawns.push({ type: 'STRIKER_GUNSHIP', delay: 1.35, baseY: midY - spanY * 0.26, holdX: this.bounds.maxX * 0.54, phase: 3.0, elite: 'dyson' });
        for (let i = 0; i < 7; i++) {
          spawns.push({ type: 'SCOUT_DRONE', delay: 1.55 + i * 0.2, baseY: i % 2 === 0 ? midY + spanY * 0.14 : midY - spanY * 0.14, phase: i * 0.5, amp: 3.0, speed: 18.8 });
        }
      }
      ws.pendingSpawns = spawns;
      ws.intermissionTimer = 1.1;
      return;
    }

    if (this.currentStage === 4) {
      ast.isCryoIce = true;
      ast.mat.color.setHex(0x7ad8f8);
      ast.baseEmissiveHex = 0x0d5d88;
      ast.baseEmissiveIntensity = 0.58;
      ast.mat.emissive.setHex(0x0d5d88);
      ast.mat.emissiveIntensity = 0.58;
    } else {
      ast.isCryoIce = false;
      ast.mat.color.setHex(ast.baseColorHex);
      ast.baseEmissiveHex = 0x000000;
      ast.baseEmissiveIntensity = 0;
      ast.mat.emissive.setHex(0x000000);
      ast.mat.emissiveIntensity = 0;
    }

    const minY = this.bounds.minY + 1.8;
    const maxY = this.bounds.maxY - 1.8;
    const spawnY =
      yOffsetOverride !== null
        ? THREE.MathUtils.clamp(yOffsetOverride, minY, maxY)
        : THREE.MathUtils.lerp(minY, maxY, Math.random());

    ast.mesh.scale.setScalar(scale);
    ast.mesh.position.set(this.bounds.maxX + 6.5 + Math.random() * 3.0, spawnY, 0);
    ast.mesh.rotation.set(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2
    );
    ast.mesh.visible = true;
    this.activeAsteroids.push(ast);
  }

  _spawnBossMeteor(x, y, vx, vy) {
    if (this.asteroidPool.length === 0) {
      let recycleIdx = this.activeAsteroids.findIndex((a) => !a.isBossMeteor);
      if (recycleIdx < 0) recycleIdx = 0;
      if (this.activeAsteroids.length > 0) this._recycleAsteroid(recycleIdx);
      else return;
    }
    const ast = this.asteroidPool.pop();
    const scale = 0.92;

    ast.scale = scale;
    ast.hitRadius = scale * 1.05;
    ast.hp = 42;
    ast.maxHp = 42;
    ast.score = 60;
    ast.contactDamage = 18;
    ast.vx = vx;
    ast.vy = vy;
    ast.rotX = (Math.random() - 0.5) * 5.2;
    ast.rotY = (Math.random() - 0.5) * 5.2;
    ast.rotZ = (Math.random() - 0.5) * 5.2;
    ast.hitFlashTimer = 0;
    ast.knocked = false;
    ast.isBossMeteor = true;
    ast.isCryoIce = false;
    ast.mat.color.setHex(ast.baseColorHex);
    ast.baseEmissiveHex = 0x7a2408;
    ast.baseEmissiveIntensity = 0.95;
    ast.mat.emissive.setHex(0x7a2408);
    ast.mat.emissiveIntensity = 0.95;

    ast.mesh.scale.setScalar(scale);
    ast.mesh.position.set(x, y, 0);
    ast.mesh.rotation.set(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2
    );
    ast.mesh.visible = true;
    this.activeAsteroids.push(ast);
  }

  _spawnBossIceShard(x, y, vx, vy) {
    if (this.asteroidPool.length === 0) {
      let recycleIdx = this.activeAsteroids.findIndex((a) => !a.isBossMeteor);
      if (recycleIdx < 0) recycleIdx = 0;
      if (this.activeAsteroids.length > 0) this._recycleAsteroid(recycleIdx);
      else return;
    }
    const ast = this.asteroidPool.pop();
    const scale = 0.90;

    ast.scale = scale;
    ast.hitRadius = scale * 1.05;
    ast.hp = 44;
    ast.maxHp = 44;
    ast.score = 70;
    ast.contactDamage = 18;
    ast.vx = vx;
    ast.vy = vy;
    ast.rotX = (Math.random() - 0.5) * 5.4;
    ast.rotY = (Math.random() - 0.5) * 5.4;
    ast.rotZ = (Math.random() - 0.5) * 5.4;
    ast.hitFlashTimer = 0;
    ast.knocked = false;
    ast.isBossMeteor = true;
    ast.isCryoIce = true;
    ast.mat.color.setHex(0x9ef4ff);
    ast.baseEmissiveHex = 0x00a8ff;
    ast.baseEmissiveIntensity = 1.05;
    ast.mat.emissive.setHex(0x00a8ff);
    ast.mat.emissiveIntensity = 1.05;

    ast.mesh.scale.setScalar(scale);
    ast.mesh.position.set(x, y, 0);
    ast.mesh.rotation.set(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2
    );
    ast.mesh.visible = true;
    this.activeAsteroids.push(ast);
  }

  _recycleAsteroid(activeIdx) {
    const ast = this.activeAsteroids[activeIdx];
    ast.mat.color.setHex(ast.baseColorHex);
    ast.mat.emissive.setHex(0x000000);
    ast.mat.emissiveIntensity = 0;
    ast.hitFlashTimer = 0;
    ast.knocked = false;
    ast.isBossMeteor = false;
    ast.isCryoIce = false;
    ast.baseEmissiveHex = 0x000000;
    ast.baseEmissiveIntensity = 0;
    ast.mesh.visible = false;
    this.activeAsteroids.splice(activeIdx, 1);
    this.asteroidPool.push(ast);
  }

  _damageAsteroid(activeIdx, dmg, hitX, hitY) {
    const ast = this.activeAsteroids[activeIdx];
    if (!ast) return;
    ast.hp -= dmg;

    if (ast.hp <= 0) {
      const pos = ast.mesh.position;
      const dropX = pos.x;
      const dropY = pos.y;
      const pts = ast.score;
      const burstScale = ast.scale * 0.78;
      this._spawnExplosion(pos.x, pos.y, pos.z, burstScale);
      if (this.audio) this.audio.playEnemyExplosion(0.88);
      this.screenShake = Math.max(this.screenShake, 0.14);
      this._recycleAsteroid(activeIdx);

      // Rebalanced Stage 2/4 asteroid/ice power-up drop:
      //  - Grace period: no drops during first 10s
      //  - Cap: max 2 active power-up orbs floating on screen
      //  - Cooldown: >= 8.0s between drops
      //  - Drop rate: 8%
      //  - Smart weighting: reduce HEAL odds when player HP > 80%
      const canDrop =
        this.stageElapsed >= ASTEROID_DROP_GRACE_SEC &&
        this.activePowerUps.length < MAX_ACTIVE_POWERUPS &&
        this.stageElapsed - this.lastAsteroidDropTime >= ASTEROID_DROP_COOLDOWN_SEC;

      if (canDrop && Math.random() < ASTEROID_DROP_CHANCE) {
        const hpRatio = this.currentHp / Math.max(1, this.playerStats.maxHp);
        const r = Math.random();
        let type;
        if (hpRatio > 0.8) {
          type = r < 0.10 ? 'HEAL' : r < 0.55 ? 'SHIELD' : 'SPREAD';
        } else {
          type = r < 0.38 ? 'HEAL' : r < 0.69 ? 'SHIELD' : 'SPREAD';
        }
        this.lastAsteroidDropTime = this.stageElapsed;
        this._spawnPowerUp(type, dropX, dropY);
      }
      if (this.callbacks.onScore) {
        this.callbacks.onScore(pts, 1);
      }
    } else {
      ast.hitFlashTimer = 0.08;
      ast.mat.emissive.setHex(ast.isCryoIce ? 0xd0faff : 0xffc978);
      ast.mat.emissiveIntensity = 1.9;
      this._spawnHitSpark(hitX, hitY, ast.isCryoIce ? 0x8ef4ff : 0xffaa44);
      if (this.audio) this.audio.playEnemyHit();
    }
  }

  _updateAsteroids(dt) {
    const bossBusy = this.boss.state !== 'inactive';
    const isCryoStage = this.currentStage === 4;
    const maxBgAsteroids = bossBusy ? (isCryoStage ? 2 : 3) : (isCryoStage ? 6 : ASTEROID_MAX_ACTIVE);
    if (
      (this.currentStage === 2 || isCryoStage) &&
      this.playerAlive &&
      !this.stage2Complete &&
      this.boss.state !== 'dying' &&
      this.boss.state !== 'defeated'
    ) {
      this.asteroidSpawnTimer -= dt;
      const bgCount = bossBusy
        ? this.activeAsteroids.filter((a) => !a.isBossMeteor).length
        : this.activeAsteroids.length;
      if (this.asteroidSpawnTimer <= 0 && bgCount < maxBgAsteroids) {
        this._spawnAsteroid();
        if (!isCryoStage && !bossBusy && Math.random() < 0.25 && this.activeAsteroids.length < ASTEROID_MAX_ACTIVE) {
          const offsetY = (Math.random() < 0.5 ? -1 : 1) * (3.6 + Math.random() * 2.4);
          const last = this.activeAsteroids[this.activeAsteroids.length - 1];
          this._spawnAsteroid((last?.mesh.position.y ?? 0) + offsetY);
        }
        this.asteroidSpawnTimer = bossBusy
          ? 2.8
          : isCryoStage
            ? 1.45 + Math.random() * 0.85
            : 0.95 + Math.random() * 0.65;
      }
    }

    const minX = this.bounds.minX - 10.0;
    const maxX = this.bounds.maxX + 14.0;
    const minY = this.bounds.minY - 8.5;
    const maxY = this.bounds.maxY + 8.5;

    for (let i = this.activeAsteroids.length - 1; i >= 0; i--) {
      const ast = this.activeAsteroids[i];
      if (ast.hitFlashTimer > 0) {
        ast.hitFlashTimer = Math.max(0, ast.hitFlashTimer - dt);
        if (ast.hitFlashTimer === 0) {
          ast.mat.emissive.setHex(ast.baseEmissiveHex ?? 0x000000);
          ast.mat.emissiveIntensity = ast.baseEmissiveIntensity ?? 0;
        }
      }

      ast.mesh.position.x += ast.vx * dt;
      ast.mesh.position.y += ast.vy * dt;
      ast.mesh.rotation.x += ast.rotX * dt;
      ast.mesh.rotation.y += ast.rotY * dt;
      ast.mesh.rotation.z += ast.rotZ * dt;

      if (
        ast.mesh.position.x < minX ||
        ast.mesh.position.x > maxX ||
        ast.mesh.position.y < minY ||
        ast.mesh.position.y > maxY
      ) {
        this._recycleAsteroid(i);
      }
    }
  }

  _updateParallaxSpace(dt, elapsed) {
    for (const layer of this.starLayers) {
      const posAttr = layer.points.geometry.attributes.position;
      const arr = posAttr.array;
      const half = layer.spanX * 0.5;
      const step = layer.speed * dt;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] -= step;
        if (arr[i] < -half) arr[i] += layer.spanX;
      }
      posAttr.needsUpdate = true;
    }

    for (const neb of this.nebulaLayers) {
      neb.mesh.position.x -= neb.speed * dt;
      if (neb.mesh.position.x < -neb.wrapHalf) {
        neb.mesh.position.x += neb.wrapHalf * 2;
      }
    }

    this._updateStage3Fx(dt, elapsed);
    this._updateStage4Fx(dt, elapsed);
    this._updateStage5Fx(dt, elapsed);

    if (this.horizonPlanet) {
      this.horizonPlanet.rotation.y = elapsed * 0.015;
    }
  }

  _buildLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xb2e0ff, 0x101a2a, 0.95);
    this.group.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xeef7ff, 1.85);
    this.keyLight.position.set(12, 22, 18);
    this.group.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x00d8ff, 0.95);
    this.rimLight.position.set(-18, -6, -12);
    this.group.add(this.rimLight);
  }
}
