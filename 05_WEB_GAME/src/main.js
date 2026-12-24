/**
 * main.js
 * Entry point for PROJECT NOVA Web Game.
 * Connects Renderer + PMREM RoomEnvironment + ACESFilmic + UnrealBloomPass,
 * Unified 3D World (TitleScene -> Seamless Fly-Through -> Hangar_Bay at (0,0,0)),
 * Clamped Interior OrbitControls, 3D Raycaster (Hover & Click), GameState, and UIManager.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import './styles/main.css';
import { GameState, SCREENS, SHIP_CLASSES } from './core/GameState.js';
import { AssetLoader } from './core/AssetLoader.js';
import { AudioManager } from './core/AudioManager.js';
import { PWAInstallManager } from './core/PWAInstall.js';
import { TitleScene } from './scenes/TitleScene.js';
import { HangarScene } from './scenes/HangarScene.js';
import { GameplayScene } from './scenes/GameplayScene.js';
import { UIManager } from './ui/UIManager.js';

// Safe interior target box so gentle pan/presets stay well inside Hangar_Bay walls
const HANGAR_TARGET_BOUNDS = Object.freeze({
  minX: -3.5,
  maxX: 9.0,
  minY: 1.0,
  maxY: 3.2,
  minZ: -5.5,
  maxZ: 2.5,
});

// 4 Smooth-Easing Hangar Camera Presets (tuned for 0.74x Hangar display & wide room framing)
const HANGAR_CAMERA_PRESETS = Object.freeze({
  WIDE: Object.freeze({
    pos: new THREE.Vector3(-9.85, 5.20, 7.25),
    target: new THREE.Vector3(0.45, 1.75, -0.65),
    yawMode: 'front',
  }),
  HERO: Object.freeze({
    pos: new THREE.Vector3(-6.45, 3.35, 6.25),
    target: new THREE.Vector3(0.15, 1.55, -0.20),
    yawMode: 'front',
  }),
  REAR: Object.freeze({
    pos: new THREE.Vector3(-5.05, 2.25, 5.65),
    target: new THREE.Vector3(0.0, 1.35, 0.25),
    yawMode: 'rear',
  }),
  TROPHY: Object.freeze({
    pos: new THREE.Vector3(4.45, 3.15, -1.65),
    target: new THREE.Vector3(8.65, 2.25, -4.95),
    yawMode: 'keep',
  }),
});

const TITLE_FOV = 48;

class ProjectNovaApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.uiContainer = document.getElementById('ui-overlay');

    this.gameState = new GameState();
    this.assetLoader = new AssetLoader();
    this.pwaInstall = new PWAInstallManager();
    this.audio = new AudioManager({
      enabled: this.gameState.audioEnabled,
      musicVolume: this.gameState.musicVolume,
      fxVolume: this.gameState.fxVolume,
    });

    // Renderer with ACESFilmic ToneMapping & localClippingEnabled for Nano-Assembly scan
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.localClippingEnabled = true;

    // Unified 3D World Scene
    this.world = new THREE.Scene();
    this.world.background = new THREE.Color(0x020714);
    this.world.fog = new THREE.FogExp2(0x040d1d, 0.0028);

    // PBR Metallic Environment Reflections (makes Dark Steel & Brushed Titanium gleam cleanly)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.world.environment = envTexture;
    this.world.environmentIntensity = 0.52;
    pmremGenerator.dispose();

    // Camera configured for crisp 16:9 framing (48° desktop / 51° mobile landscape in space)
    this.camera = new THREE.PerspectiveCamera(this._getTitleFov(), window.innerWidth / window.innerHeight, 0.1, 450);

    // Build Scenes (HangarScene at World (0,0,0), TitleScene at Z = +56, GameplayScene for Stage 1)
    this.titleScene = new TitleScene(this.world, this.assetLoader);
    this.hangarScene = new HangarScene(this.world, this.assetLoader);
    this.hangarScene.group.visible = false;
    this.gameplayScene = new GameplayScene(this.world, this.assetLoader, this.audio, {
      onScore: (pts, destroyed) => this.gameState.addScore(pts, destroyed),
      onPlayerDamage: (dmg) => this.gameState.damagePlayer(dmg),
      onPlayerHeal: (amount) => this.gameState.healPlayer(amount),
      onBuffsChange: (buffs) => this.gameState.setBuffs(buffs),
      onPhaseShiftChange: (ps) => this.gameState.setPhaseShiftState(ps),
      onPickupToast: (type, text) => this.gameState.emitPickupToast(type, text),
      onWaveChange: (wave) => this.gameState.setWaveNumber(wave),
      onBossWarning: (active) => this.gameState.setBossWarning(active),
      onBossStatus: (status) => this.gameState.setBossStatus(status),
      onStageClear: (bonus) => this.gameState.triggerStageClear(bonus),
    });

    const tz = this.titleScene.zoneOffsetZ;
    this.titleCamPos = new THREE.Vector3(0, 1.85, tz + 18.6);
    this.titleCamLook = new THREE.Vector3(0, 0.45, tz);

    // Wide hero interior camera inside Hangar_Bay (0,0,0) matching HERO preset
    this.hangarCamPos = HANGAR_CAMERA_PRESETS.HERO.pos.clone();
    this.hangarCamLook = HANGAR_CAMERA_PRESETS.HERO.target.clone();
    this.hangarCamLook.y += this._getMobileTargetLiftY();

    this.camera.position.copy(this.titleCamPos);
    this.camera.lookAt(this.titleCamLook);

    // Smart Turntable + Clamped Interior OrbitControls:
    //  - 1-finger / left-drag rotates docked ship 360° horizontally & tilts pitch safely
    //  - Mouse wheel / 2-finger pinch zooms smoothly; right-click / 2-finger pans inside safe target box
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enabled = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enableRotate = false;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.panSpeed = 0.6;
    this.controls.zoomSpeed = 0.78;
    this.controls.minDistance = 6.0;
    this.controls.maxDistance = 14.0;
    this.controls.minPolarAngle = 0.42;
    this.controls.maxPolarAngle = 1.40;
    this.controls.target.copy(this.hangarCamLook);

    // Camera Preset smooth-easing state
    this.activeCameraPreset = 'HERO';
    this.cameraPresetTween = {
      active: false,
      elapsed: 0,
      duration: 0.85,
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      startTarget: new THREE.Vector3(),
      endTarget: new THREE.Vector3(),
    };
    this._pitchSpherical = new THREE.Spherical();
    this._pitchOffset = new THREE.Vector3();

    // Restrained Post-processing Bloom (high threshold preserves Dark Steel & Brushed Titanium PBR details)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.world, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.16,
      0.26,
      0.94
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Raycaster & Drag-to-Rotate Ship state
    this.raycaster = new THREE.Raycaster();
    this.rayNdc = new THREE.Vector2();
    this.pointer = {
      x: 0,
      y: 0,
      clientX: 0,
      clientY: 0,
      downX: 0,
      downY: 0,
      isPointerDown: false,
      overCanvas: false,
    };
    this.activePointers = new Set();
    this.shipDrag = {
      active: false,
      hitId: null,
      lastX: 0,
      lastY: 0,
    };
    this._lastHoveredId = null;

    // Fly-Through animation state (Hexagonal Energy Portal tunnel + warp flash into Hangar)
    this.flyThrough = {
      active: false,
      elapsed: 0,
      duration: 2.85,
      swappedToHangar: false,
      shipCurve: null,
      camCurve: null,
      hangarEntryCamStart: new THREE.Vector3(-4.8, 3.45, 5.4),
      startQuat: new THREE.Quaternion(),
      endQuat: new THREE.Quaternion(),
    };
    this._buildFlyThroughCurves();

    this.launchPulse = 0;
    this._openUpgradesOnHangarEnter = false;

    // Brief Launch Surge Transition (Hangar CONFIRM & LAUNCH -> Stage 1 GameplayScene)
    this.launchTransition = {
      active: false,
      elapsed: 0,
      duration: 0.95,
      swapAt: 0.62,
      swapped: false,
    };

    // UI Manager
    this.ui = new UIManager(this.uiContainer, this.gameState, {
      audio: this.audio,
      pwaInstall: this.pwaInstall,
      onStart: (opts) => this.startFlyThrough(opts),
      onBack: () => this.returnToTitle(),
      onSelectShip: (shipId) => this.selectShipInHangar(shipId),
      onSelectStage: (stageNum) => this.selectStageInHangar(stageNum),
      onSelectCameraPreset: (presetId) => this.applyCameraPreset(presetId),
      onReturnToHangar: () => this.returnToHangarFromGameplay(),
      onRetryStage1: () => this.retryStage1(),
      onPlayAgain: () => this.retryStage1(),
      onNextStage: () => this.startNextStage(),
      onToggleAutoFire: () => this.toggleGameplayAutoFire(),
      onActivatePhaseShift: () => this.gameplayScene.triggerPhaseShift(),
      onUpgradeStat: (statKey) => this.handleShipUpgrade(statKey),
      onToggleFullscreen: () => this.toggleFullscreen(),
    });

    // Connect GameState lifecycle events to AudioManager (Master Mute, Sliders, Ambience & 4-Track BGM)
    this.gameState.on('audioChange', ({ enabled }) => {
      this.audio.setEnabled(enabled);
    });

    this.gameState.on('volumeChange', ({ musicVolume, fxVolume }) => {
      this.audio.setMusicVolume(musicVolume);
      this.audio.setFxVolume(fxVolume);
    });

    this.gameState.on('progressionChange', ({ stage1Cleared, stage2Cleared, stage3Cleared, stage4Cleared, stage5Cleared }) => {
      this.hangarScene.setTrophyProgress({ stage1Cleared, stage2Cleared, stage3Cleared, stage4Cleared, stage5Cleared });
    });

    this.gameState.on('screenChange', ({ prevScreen, screen }) => {
      const inHangar =
        screen === SCREENS.HANGAR || screen === SCREENS.ASSEMBLING || screen === SCREENS.READY;
      this.audio.setHangarAmbience(inHangar);
      this.audio.setAssemblyLoop(screen === SCREENS.ASSEMBLING);

      if (prevScreen === SCREENS.ASSEMBLING && screen === SCREENS.READY) {
        this.audio.playAssemblyComplete();
      }
      if (screen === SCREENS.GAME_OVER || screen === SCREENS.STAGE_CLEAR) {
        this.canvas.style.cursor = 'default';
        this.gameplayScene.keys.clear();
        this.gameplayScene.onPointerUp();
      }

      // Automatic 1.0s Crossfade BGM Switching by Scene (MP3 Override -> Procedural SynthBGM)
      if (screen === SCREENS.TITLE) {
        this.audio.playBGM('bgm_title', { fadeSeconds: 1.0 });
      } else if (screen === SCREENS.FLY_THROUGH) {
        this.audio.stopBGM(0.8);
      } else if (inHangar) {
        this.audio.playBGM('bgm_hangar', { fadeSeconds: 1.0 });
      } else if (screen === SCREENS.GAMEPLAY) {
        this.audio.playBGM('bgm_stage1', { fadeSeconds: 1.0 });
      } else if (screen === SCREENS.GAME_OVER || screen === SCREENS.STAGE_CLEAR) {
        this.audio.stopBGM(1.4);
      }
    });

    // Queue Title BGM immediately (starts smoothly on first user interaction via Autoplay Unlock)
    this.audio.playBGM('bgm_title', { fadeSeconds: 1.0 });

    this.gameState.on('assemblyProgress', ({ progress }) => {
      this.audio.updateAssemblyProgress(progress);
    });

    this.gameState.on('launchConfirmed', () => {
      if (this.launchTransition.active) return;
      this.launchPulse = 1.0;
      this.audio.playLaunchIgnition();
      this.controls.enabled = false;
      this.shipDrag.active = false;
      this.ui.hideHoverTooltip();
      this.launchTransition.active = true;
      this.launchTransition.elapsed = 0;
      this.launchTransition.swapped = false;
    });

    // Timing
    this.clock = new THREE.Clock();
    this.totalTime = 0;

    this._bindWindowEvents();
    this._initAsync();
  }

  async _initAsync() {
    try {
      await this.assetLoader.preloadCoreAssets();
      this.titleScene.initHeroShip();
      this.hangarScene.initAssets();
      this.hangarScene.setTrophyProgress({
        stage1Cleared: this.gameState.stage1Cleared,
        stage2Cleared: this.gameState.stage2Cleared,
        stage3Cleared: this.gameState.stage3Cleared,
        stage4Cleared: this.gameState.stage4Cleared,
        stage5Cleared: this.gameState.stage5Cleared,
      });
      this.hangarScene.setSelectedStage(this.gameState.selectedStage);
      this.hangarScene.hideAll();
      this.gameplayScene.initAssets();
      this.ui.hideLoader();
      this._animate();
    } catch (err) {
      console.error('Failed to initialize PROJECT NOVA assets:', err);
      const sub = document.querySelector('.loading-sub');
      if (sub) sub.textContent = `ERROR LOADING 3D ASSETS: ${err.message}`;
    }
  }

  _buildFlyThroughCurves() {
    const tz = this.titleScene.zoneOffsetZ;
    // Smooth swooping flight path driving Ship_Velocity straight through the Hexagonal Energy Portal
    this.flyThrough.shipCurve = new THREE.CatmullRomCurve3(
      [
        this.titleScene.heroRestPos.clone(),
        new THREE.Vector3(3.0, 1.35, tz - 1.5),
        new THREE.Vector3(0.6, 1.85, tz - 14.5),
        new THREE.Vector3(0.0, 1.90, tz - 26.5), // Center of Hexagonal Portal rings
        new THREE.Vector3(0.0, 1.90, tz - 40.0), // Accelerates into Portal core flash
      ],
      false,
      'catmullrom',
      0.45
    );

    // Companion chase camera plunging right through the glowing hexagonal rings
    this.flyThrough.camCurve = new THREE.CatmullRomCurve3(
      [
        this.titleCamPos.clone(),
        new THREE.Vector3(-1.8, 2.8, tz + 6.5),
        new THREE.Vector3(0.25, 2.25, tz - 10.0),
        new THREE.Vector3(0.0, 2.05, tz - 22.5),
        new THREE.Vector3(0.0, 1.95, tz - 34.5),
      ],
      false,
      'catmullrom',
      0.45
    );
  }

  _isInHangar() {
    const s = this.gameState.screen;
    return s === SCREENS.HANGAR || s === SCREENS.ASSEMBLING || s === SCREENS.READY;
  }

  startFlyThrough(opts = {}) {
    if (this.gameState.screen !== SCREENS.TITLE) return;
    this._openUpgradesOnHangarEnter = Boolean(opts && opts.openUpgrades);

    // On mobile/touch devices, non-blockingly request fullscreen when player taps START
    const isMobileViewport =
      window.matchMedia('(pointer: coarse)').matches || window.innerHeight <= 540;
    if (isMobileViewport && !(document.fullscreenElement || document.webkitFullscreenElement)) {
      this.requestFullscreenSafe();
    }

    this.gameState.setScreen(SCREENS.FLY_THROUGH);
    this.controls.enabled = false;
    // Keep Hangar_Bay hidden until the Energy Portal flash peak so no exterior box floats in space!
    this.hangarScene.group.visible = false;
    this.hangarScene.hideAll();
    this.ui.setPortalFlash(0);

    if (this.titleScene.heroShip) {
      this.flyThrough.shipCurve.points[0].copy(this.titleScene.heroShip.position);
      this.flyThrough.startQuat.copy(this.titleScene.heroShip.quaternion);
    }
    this.flyThrough.camCurve.points[0].copy(this.camera.position);

    const endEuler = new THREE.Euler(0, this.hangarScene.padShipRotY, 0);
    this.flyThrough.endQuat.setFromEuler(endEuler);

    this.flyThrough.active = true;
    this.flyThrough.elapsed = 0;
    this.flyThrough.swappedToHangar = false;

    // Charge up the Hexagonal Energy Portal tunnel & trigger Start/Warp audio
    this.titleScene.setDioramaFlythroughMode(true);
    this.titleScene.setHeroVisible(true);
    this.titleScene.setPortalEnergy(1);
    this.audio.playStartWarp();
  }

  selectShipInHangar(shipId) {
    if (!this._isInHangar()) return;
    this.gameState.selectShip(shipId);
    this.hangarScene.showShipClass(shipId);
  }

  selectStageInHangar(stageNum) {
    if (!this._isInHangar()) return;
    const res = this.gameState.selectStage(stageNum);
    if (res.ok) {
      this.hangarScene.setSelectedStage(res.selectedStage);
      this._syncHangarFog();
      this.audio.playClick();
    } else {
      this.audio.playLockedBeep();
      this.ui.showStageLockedHint(stageNum);
    }
  }

  _getTitleFov() {
    return window.innerHeight <= 540 || window.innerWidth <= 960 ? 51 : TITLE_FOV;
  }

  _getHangarFov() {
    if (window.innerHeight <= 380) return 64;
    if (window.innerHeight <= 540 || window.innerWidth <= 960) return 61;
    return 53;
  }

  _getMobileTargetLiftY() {
    return window.innerHeight <= 540 ? 0.22 : 0.0;
  }

  _syncHangarFog() {
    if (!this.world.fog) return;
    if (this._isInHangar()) {
      this.world.fog.density = 0.0095;
      this.world.fog.color.setHex(
        this.gameState.selectedStage === 5
          ? 0x071d22
          : this.gameState.selectedStage === 4
            ? 0x061a2c
            : this.gameState.selectedStage === 3
              ? 0x180610
              : this.gameState.selectedStage === 2
                ? 0x10091c
                : 0x040d1d
      );
    } else {
      this.world.fog.density = 0.0028;
      this.world.fog.color.setHex(0x040d1d);
    }
  }

  applyCameraPreset(presetId, { duration = 0.85 } = {}) {
    const preset = HANGAR_CAMERA_PRESETS[presetId];
    if (!preset || !this._isInHangar()) return;

    this.activeCameraPreset = presetId;
    this.ui.setActiveCameraPreset(presetId);

    const endTarget = preset.target.clone();
    endTarget.y += this._getMobileTargetLiftY();

    this.cameraPresetTween.active = true;
    this.cameraPresetTween.elapsed = 0;
    this.cameraPresetTween.duration = duration;
    this.cameraPresetTween.startPos.copy(this.camera.position);
    this.cameraPresetTween.endPos.copy(preset.pos);
    this.cameraPresetTween.startTarget.copy(this.controls.target);
    this.cameraPresetTween.endTarget.copy(endTarget);

    if (preset.yawMode === 'rear') {
      this.hangarScene.setTargetYawOffset(this.hangarScene.getRearYawOffset());
    } else if (preset.yawMode === 'front') {
      this.hangarScene.setTargetYawOffset(0);
    }
  }

  _cancelCameraPreset() {
    if (this.cameraPresetTween.active) {
      this.cameraPresetTween.active = false;
    }
    if (this.activeCameraPreset !== null) {
      this.activeCameraPreset = null;
      this.ui.setActiveCameraPreset(null);
    }
  }

  _applyPitchDrag(dy) {
    const target = this.controls.target;
    this._pitchOffset.copy(this.camera.position).sub(target);
    this._pitchSpherical.setFromVector3(this._pitchOffset);
    this._pitchSpherical.phi = THREE.MathUtils.clamp(
      this._pitchSpherical.phi - dy * 0.0065,
      this.controls.minPolarAngle,
      this.controls.maxPolarAngle
    );
    this._pitchSpherical.radius = THREE.MathUtils.clamp(
      this._pitchSpherical.radius,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    this._pitchOffset.setFromSpherical(this._pitchSpherical);
    this.camera.position.copy(target).add(this._pitchOffset);
    this._clampCameraToHangarRoom();
  }

  returnToTitle() {
    this.flyThrough.active = false;
    this.flyThrough.swappedToHangar = false;
    this._openUpgradesOnHangarEnter = false;
    this.launchTransition.active = false;
    this.launchTransition.swapped = false;
    this.shipDrag.active = false;
    this.controls.enabled = false;
    this.ui.hideHoverTooltip();
    this.ui.setPortalFlash(0);
    this.audio.setAssemblyLoop(false);
    this.audio.setHangarAmbience(false);
    this._lastHoveredId = null;
    this.canvas.style.cursor = 'default';

    this.gameplayScene.exit();
    this.hangarScene.hideAll();
    this.hangarScene.group.visible = false;

    this.titleScene.group.visible = true;
    this.titleScene.resetHeroToTitle();
    this.camera.fov = this._getTitleFov();
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.titleCamPos);
    this.camera.lookAt(this.titleCamLook);
    this.cameraPresetTween.active = false;
    this.gameState.resetToTitle();
    this._syncHangarFog();
  }

  enterGameplay({ stage = null, preserveScore = false } = {}) {
    const n = Number(stage);
    const targetStage = n >= 5 ? 5 : n === 4 ? 4 : n === 3 ? 3 : n === 2 ? 2 : 1;
    this.flyThrough.active = false;
    this.shipDrag.active = false;
    this.cameraPresetTween.active = false;
    this.controls.enabled = false;
    this.ui.hideHoverTooltip();
    this._lastHoveredId = null;
    this.canvas.style.cursor = 'crosshair';

    this.titleScene.group.visible = false;
    this.hangarScene.group.visible = false;

    this.camera.fov = this.gameplayScene.cameraFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.gameplayScene.cameraBasePos);
    this.camera.lookAt(this.gameplayScene.cameraBaseLook);

    this.gameplayScene.enter(
      this.camera,
      this.gameState.autoFire,
      this.gameState.getEffectiveStats(),
      targetStage
    );
    this.gameState.startStage(targetStage, { preserveScore });
    this._syncHangarFog();
  }

  returnToHangarFromGameplay() {
    this.launchTransition.active = false;
    this.launchTransition.swapped = false;
    this.gameplayScene.exit();
    this.ui.setPortalFlash(0);
    this.shipDrag.active = false;
    this.cameraPresetTween.active = false;
    this._lastHoveredId = null;
    this.canvas.style.cursor = 'grab';

    this.titleScene.group.visible = false;
    this.hangarScene.group.visible = true;
    this.hangarScene.setSelectedStage(this.gameState.selectedStage);

    this.hangarCamPos.copy(HANGAR_CAMERA_PRESETS.HERO.pos);
    this.hangarCamLook.copy(HANGAR_CAMERA_PRESETS.HERO.target);
    this.hangarCamLook.y += this._getMobileTargetLiftY();

    this.camera.fov = this._getHangarFov();
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.hangarCamPos);
    this.controls.target.copy(this.hangarCamLook);
    this.controls.enabled = true;
    this.controls.update();
    this._clampCameraToHangarRoom();

    this.activeCameraPreset = 'HERO';
    this.ui.setActiveCameraPreset('HERO');

    this.gameState.returnToHangar();
    this._syncHangarFog();
    this.hangarScene.showReadyShip(this.gameState.selectedShip || 'VELOCITY');
  }

  toggleGameplayAutoFire() {
    const next = this.gameState.toggleAutoFire();
    this.gameplayScene.setAutoFire(next);
  }

  handleShipUpgrade(statKey) {
    const res = this.gameState.upgradeStat(statKey);
    if (res.ok) {
      this.audio.playUpgradeSuccess();
      this.hangarScene.triggerUpgradePulse();
    } else {
      this.audio.playLockedBeep();
    }
  }

  requestFullscreenSafe() {
    try {
      const el = document.documentElement;
      const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (typeof fn === 'function') {
        const res = fn.call(el);
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Safely ignore on unsupported platforms (e.g. iOS Safari)
    }
  }

  toggleFullscreen() {
    try {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      if (isFs) {
        const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof exitFn === 'function') {
          const res = exitFn.call(document);
          if (res && typeof res.catch === 'function') res.catch(() => {});
        }
      } else {
        this.requestFullscreenSafe();
      }
    } catch {
      // Ignore safely
    }
  }

  retryStage1() {
    this.launchTransition.active = false;
    this.launchTransition.swapped = false;
    this.ui.setPortalFlash(0);
    const replayStage = Math.max(1, Math.min(5, this.gameState.currentStage || 1));
    this.enterGameplay({ stage: replayStage, preserveScore: false });
  }

  startNextStage() {
    this.launchTransition.active = false;
    this.launchTransition.swapped = false;
    this.ui.setPortalFlash(0);
    const next = Math.min(5, (this.gameState.currentStage || 1) + 1);
    this.enterGameplay({ stage: next, preserveScore: true });
  }

  _updateLaunchTransition(dt) {
    const lt = this.launchTransition;
    lt.elapsed += dt;

    if (!lt.swapped) {
      const flashIn = THREE.MathUtils.smoothstep(lt.elapsed, 0.14, lt.swapAt);
      this.ui.setPortalFlash(flashIn * 0.94);

      if (lt.elapsed >= lt.swapAt) {
        lt.swapped = true;
        this.enterGameplay({ stage: this.gameState.selectedStage || 1, preserveScore: false });
      }
    } else {
      const fadeP = Math.min(1, (lt.elapsed - lt.swapAt) / (lt.duration - lt.swapAt));
      const flashOut = 1 - THREE.MathUtils.smoothstep(fadeP, 0.0, 1.0);
      this.ui.setPortalFlash(flashOut * 0.94);

      if (lt.elapsed >= lt.duration) {
        lt.active = false;
        this.ui.setPortalFlash(0);
      }
    }
  }

  _updateFlyThrough(dt, elapsed) {
    const ft = this.flyThrough;
    ft.elapsed += dt;
    const rawT = Math.min(1, ft.elapsed / ft.duration);

    // Phase 1 (0.00 -> 0.72): Ship rockets straight through the Hexagonal Energy Portal tunnel
    // Flash peaks cleanly at rawT = 0.72, swaps into HangarScene, and fades out (0.72 -> 1.00)
    const swapT = 0.72;

    if (!ft.swappedToHangar) {
      const p = Math.min(1, rawT / swapT);
      // Smooth ease-in acceleration into the warp portal
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

      const shipPos = ft.shipCurve.getPoint(eased);
      const lookAheadT = Math.min(1, eased + 0.04);
      const shipAhead = ft.shipCurve.getPoint(lookAheadT);

      if (this.titleScene.heroShip) {
        this.titleScene.heroShip.position.copy(shipPos);

        const dummy = new THREE.Object3D();
        dummy.position.copy(shipPos);
        const backwardPoint = shipPos.clone().multiplyScalar(2).sub(shipAhead);
        dummy.lookAt(backwardPoint);

        const bankEnvelope = Math.sin(p * Math.PI);
        const bankAngle = Math.sin(p * Math.PI * 1.5) * 0.48 * bankEnvelope;
        dummy.rotateZ(bankAngle);

        const flightQuat = dummy.quaternion;
        const finalQuat = new THREE.Quaternion();
        if (p < 0.22) {
          finalQuat.copy(ft.startQuat).slerp(flightQuat, p / 0.22);
        } else {
          finalQuat.copy(flightQuat);
        }
        this.titleScene.heroShip.quaternion.copy(finalQuat);

        const boostPower = Math.min(1, Math.sin(p * Math.PI * 0.85) + p * 0.45);
        this.titleScene.setHeroBoostIntensity(boostPower, elapsed);
      }

      const camPos = ft.camCurve.getPoint(eased);
      this.camera.position.copy(camPos);
      this.camera.lookAt(shipPos.clone().lerp(new THREE.Vector3(0, 1.9, this.titleScene.zoneOffsetZ - 38), 0.35));

      // Warp speed FOV rush as camera enters the final Hexagonal Portal ring
      const warpFov = THREE.MathUtils.lerp(TITLE_FOV, 64, THREE.MathUtils.smoothstep(p, 0.35, 1.0));
      if (Math.abs(this.camera.fov - warpFov) > 0.01) {
        this.camera.fov = warpFov;
        this.camera.updateProjectionMatrix();
      }

      // Ramp up bright cyan-white portal flash right before entering the portal core
      const flashIn = THREE.MathUtils.smoothstep(rawT, 0.56, swapT);
      this.ui.setPortalFlash(flashIn * 0.96);

      // Peak of flash -> seamlessly cut behind the flash into HangarScene!
      if (rawT >= swapT) {
        ft.swappedToHangar = true;
        this.titleScene.setHeroVisible(false);
        this.titleScene.setHeroBoostIntensity(0);
        this.titleScene.setPortalEnergy(0);
        this.titleScene.group.visible = false;

        this.hangarScene.group.visible = true;
        this.hangarScene.setSelectedStage(this.gameState.selectedStage);
        this.hangarScene.enterStandbyHologram();
        this.hangarCamPos.copy(HANGAR_CAMERA_PRESETS.HERO.pos);
        this.hangarCamLook.copy(HANGAR_CAMERA_PRESETS.HERO.target);
        this.hangarCamLook.y += this._getMobileTargetLiftY();
        this.camera.fov = this._getHangarFov();
        this.camera.updateProjectionMatrix();
        this.camera.position.copy(ft.hangarEntryCamStart);
        this.camera.lookAt(this.hangarCamLook);
      }
    } else {
      // Phase 2 (0.72 -> 1.00): Flash fades out smoothly revealing Hangar_Bay with gentle settling glide
      const revealP = Math.min(1, (rawT - swapT) / (1 - swapT));
      const revealEase = 1 - Math.pow(1 - revealP, 3);

      this.camera.position.lerpVectors(ft.hangarEntryCamStart, this.hangarCamPos, revealEase);
      this.camera.lookAt(this.hangarCamLook);

      const flashOut = 1 - THREE.MathUtils.smoothstep(revealP, 0.0, 0.85);
      this.ui.setPortalFlash(flashOut * 0.96);

      if (rawT >= 1) {
        ft.active = false;
        this.ui.setPortalFlash(0);

        this.camera.fov = this._getHangarFov();
        this.camera.updateProjectionMatrix();
        this.camera.position.copy(this.hangarCamPos);
        this.controls.target.copy(this.hangarCamLook);
        this.controls.enabled = true;
        this.controls.update();
        this._clampCameraToHangarRoom();

        this.activeCameraPreset = 'HERO';
        this.ui.setActiveCameraPreset('HERO');

        this.gameState.setScreen(SCREENS.HANGAR);
        if (this._openUpgradesOnHangarEnter) {
          this._openUpgradesOnHangarEnter = false;
          this.ui.setUpgradesPanelOpen(true);
        }
        this._syncHangarFog();
      }
    }
  }

  /**
   * Handles Raycaster Click on Hangar_Bay.glb objects & Ship_Velocity,
   * connecting directly to GameState & UIManager modals.
   */
  _handleInteractableClick(hit) {
    if (!hit) return;

    this.audio.playHologramOpen(
      hit.id === 'TROPHY_STAND' ? 'amber' : hit.id === 'SHIP_PHANTOM' ? 'violet' : 'cyan'
    );

    switch (hit.id) {
      case 'SHIP_VELOCITY': {
        if (this.gameState.selectedShip !== 'VELOCITY') {
          this.selectShipInHangar('VELOCITY');
        } else {
          const v = SHIP_CLASSES.VELOCITY;
          const st = this.gameState.getEffectiveStats('VELOCITY');
          this.ui.openInfoModal(
            'CLASS 01 // VELOCITY INTERCEPTOR',
            `
              <div class="modal-row"><span>CLASS DESIGNATION</span><strong style="color:#00e5ff;">${v.name} (HYBRID V2)</strong></div>
              <div class="modal-row"><span>HULL ARMOR (LV.${st.hullLevel})</span><strong style="color:#00ff88;">${st.maxHp} HP</strong></div>
              <div class="modal-row"><span>TWIN LASERS (LV.${st.weaponLevel})</span><strong style="color:#00e5ff;">${st.laserDamage} DMG &bull; ${st.fireInterval.toFixed(2)}s</strong></div>
              <div class="modal-row"><span>THRUSTER DRIVE (LV.${st.thrusterLevel})</span><strong style="color:#ffb300;">${st.thrusterMult.toFixed(2)}x FLIGHT SPEED</strong></div>
              <div class="modal-row"><span>LANDING GEAR</span><span>3-POINT RETRACTABLE (LOCKED ON PAD)</span></div>
            `
          );
        }
        break;
      }

      case 'SHIP_TITAN': {
        if (this.gameState.selectedShip !== 'TITAN') {
          this.selectShipInHangar('TITAN');
        } else {
          const t = SHIP_CLASSES.TITAN;
          const st = this.gameState.getEffectiveStats('TITAN');
          this.ui.openInfoModal(
            'CLASS 02 // TITAN HEAVY GUNSHIP',
            `
              <div class="modal-row"><span>CLASS DESIGNATION</span><strong style="color:#ff6b10;">${t.name} (HEAVY GUNSHIP)</strong></div>
              <div class="modal-row"><span>HULL ARMOR (LV.${st.hullLevel})</span><strong style="color:#00ff88;">${st.maxHp} HP</strong></div>
              <div class="modal-row"><span>HEAVY CANNONS (LV.${st.weaponLevel})</span><strong style="color:#ff7a1a;">${st.laserDamage} DMG &bull; ${st.fireInterval.toFixed(2)}s</strong></div>
              <div class="modal-row"><span>SECONDARY WEAPON</span><strong style="color:#ffb300;">TWIN HOMING MISSILES (${st.missileDamage} DMG / ${st.missileInterval.toFixed(1)}s)</strong></div>
              <div class="modal-row"><span>THRUSTER DRIVE (LV.${st.thrusterLevel})</span><strong style="color:#ffb300;">${st.thrusterMult.toFixed(2)}x (3x SIEGE NOZZLES)</strong></div>
            `
          );
        }
        break;
      }

      case 'SHIP_PHANTOM': {
        if (this.gameState.selectedShip !== 'PHANTOM') {
          this.selectShipInHangar('PHANTOM');
        } else {
          const p = SHIP_CLASSES.PHANTOM;
          const st = this.gameState.getEffectiveStats('PHANTOM');
          this.ui.openInfoModal(
            'CLASS 03 // PHANTOM STEALTH SNIPER',
            `
              <div class="modal-row"><span>CLASS DESIGNATION</span><strong style="color:#c84bff;">${p.name} (STEALTH / SNIPER)</strong></div>
              <div class="modal-row"><span>HULL ARMOR (LV.${st.hullLevel})</span><strong style="color:#00ff88;">${st.maxHp} HP</strong></div>
              <div class="modal-row"><span>NEEDLES (LV.${st.weaponLevel})</span><strong style="color:#e080ff;">${st.laserDamage} DMG &bull; ${st.fireInterval.toFixed(2)}s</strong></div>
              <div class="modal-row"><span>PIERCING RAILGUN</span><strong style="color:#c84bff;">${st.railgunDamage} DMG / ${st.railgunInterval.toFixed(1)}s (MULTI-HIT)</strong></div>
              <div class="modal-row"><span>PHASE SHIFT [SHIFT/E]</span><strong style="color:#e080ff;">${st.phaseDuration.toFixed(1)}s CLOAK &bull; ${st.phaseCooldown.toFixed(1)}s CD</strong></div>
              <div class="modal-row"><span>THRUSTER DRIVE (LV.${st.thrusterLevel})</span><strong style="color:#ffb300;">${st.thrusterMult.toFixed(2)}x (2x VECTOR THRUST)</strong></div>
            `
          );
        }
        break;
      }

      case 'LANDING_PAD': {
        this.ui.openInfoModal(
          'LANDING_PAD // BAY 01 TURNTABLE',
          `
            <div class="modal-row"><span>PLATFORM STATUS</span><strong style="color:#00e5ff;">MAG-LOCK ACTIVE (Y = 0.000m)</strong></div>
            <div class="modal-row"><span>PAD DIAMETER</span><strong>9.30m REINFORCED TITANIUM</strong></div>
            <div class="modal-row"><span>DOCKED VESSEL</span><strong style="color:#ffb300;">${this.gameState.selectedShip || 'VELOCITY STANDBY'}</strong></div>
            <div class="modal-row"><span>SUPPORT UNITS</span><span>WELDING_ARM_RIG + MAINT_DRONE ONLINE</span></div>
          `
        );
        break;
      }

      case 'BAY_WINDOW': {
        const targetText =
          this.gameState.selectedStage === 5
            ? 'STAGE 5 — DYSON CORE'
            : this.gameState.selectedStage === 4
              ? 'STAGE 4 — CRYO LEVIATHAN'
              : this.gameState.selectedStage === 3
                ? 'STAGE 3 — NOVA SOVEREIGN'
                : this.gameState.selectedStage === 2
                  ? 'STAGE 2 — ASTEROID CORE'
                  : 'STAGE 1 — VOID HARBINGER';
        this.ui.openInfoModal(
          'BAY_WINDOW // ORBITAL VIEWPORT',
          `
            <div class="modal-row"><span>STATION SECTOR</span><strong style="color:#00e5ff;">ORBITAL SECTOR 01 // HIGH ALTITUDE</strong></div>
            <div class="modal-row"><span>EXTERNAL ENVIRONMENT</span><strong>DEEP SPACE VACUUM &bull; CLEAR VISIBILITY</strong></div>
            <div class="modal-row"><span>VIEWPORT GLAZING</span><span>REINFORCED TRANSPARENT ARMOR GLASS</span></div>
            <div class="modal-row"><span>NEXT SORTIE TARGET</span><strong style="color:#ffb300;">${targetText}</strong></div>
          `
        );
        break;
      }

      case 'TROPHY_STAND': {
        const s1 = this.gameState.stage1Cleared;
        const s2 = this.gameState.stage2Cleared;
        const s3 = this.gameState.stage3Cleared;
        const s4 = this.gameState.stage4Cleared;
        const s5 = this.gameState.stage5Cleared;
        const bestStr = String(this.gameState.highScore || 0).padStart(6, '0');
        const title =
          s1 && s2 && s3 && s4 && s5
            ? 'TROPHY_STAND // GRAND FINALE SOVEREIGN'
            : s5
              ? 'TROPHY_STAND // DYSON CORE ANNIHILATOR'
              : s1 && s2 && s3 && s4
                ? 'TROPHY_STAND // GALACTIC APEX CHAMPION'
                : s4
                  ? 'TROPHY_STAND // CRYO ORBIT CONQUEROR'
                  : s1 && s2 && s3
                    ? 'TROPHY_STAND // TRILOGY SOVEREIGN CHAMPION'
                    : s3
                      ? 'TROPHY_STAND // STAGE 3 SOVEREIGN VICTORY'
                      : s1 && s2
                        ? 'TROPHY_STAND // DUAL SECTOR CHAMPION'
                        : s2
                          ? 'TROPHY_STAND // STAGE 2 VICTORY'
                          : s1
                            ? 'TROPHY_STAND // STAGE 1 VICTORY'
                            : 'TROPHY_STAND // PILOT HONORS';
        const unlockedParts = [];
        if (s1) unlockedParts.push('VOID CREST');
        if (s2) unlockedParts.push('ASTEROID CRYSTAL');
        if (s3) unlockedParts.push('SOVEREIGN CROWN');
        if (s4) unlockedParts.push('CRYO PRISM');
        if (s5) unlockedParts.push('DYSON STAR');
        const trophyDesc =
          unlockedParts.length > 0
            ? `${unlockedParts.join(' + ')} (TIER ${unlockedParts.length} 3D UNLOCKED)`
            : 'CLEAR STAGES 1–5 TO UNLOCK 3D TROPHY TIERS';
        this.ui.openInfoModal(
          title,
          `
            <div class="modal-row"><span>STAGE 1 // ORBIT</span><strong style="color:${s1 ? '#00ff88' : '#ff8a7a'};">${s1 ? 'CLEARED // VOID HARBINGER VANQUISHED' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 2 // ASTEROID BELT</span><strong style="color:${s2 ? '#d47cff' : '#ff8a7a'};">${s2 ? 'CLEARED // ASTEROID CORE VANQUISHED' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 3 // NOVA CORE</span><strong style="color:${s3 ? '#ffd166' : '#ff8a7a'};">${s3 ? 'CLEARED // NOVA SOVEREIGN VANQUISHED' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 4 // CRYO ORBIT</span><strong style="color:${s4 ? '#66f2ff' : '#ff8a7a'};">${s4 ? 'CLEARED // CRYO LEVIATHAN SHATTERED' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 5 // DYSON REACTOR</span><strong style="color:${s5 ? '#ffb830' : '#ff8a7a'};">${s5 ? 'CLEARED // DYSON CORE ANNIHILATED' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>DISPLAY TROPHY</span><strong style="color:#ffb300;">${trophyDesc}</strong></div>
            <div class="modal-row"><span>HIGH SCORE</span><strong style="color:#00e5ff;">${bestStr}</strong></div>
            <div class="modal-row"><span>PILOT CREDITS</span><strong style="color:#ffe28a;">${this.gameState.credits.toLocaleString()} CR</strong></div>
          `
        );
        break;
      }

      case 'BANNER_SLOT_01': {
        this.ui.openInfoModal(
          'BANNER_SLOT_01 // SQUADRON RANK',
          `
            <div class="modal-row"><span>DIVISION</span><strong style="color:#00e5ff;">NOVA VANGUARD // WING 01</strong></div>
            <div class="modal-row"><span>CURRENT RANK</span><strong style="color:#ffb300;">ACE INTERCEPTOR (LV. 1)</strong></div>
            <div class="modal-row"><span>HOLOGRAM SLOT</span><span>LEFT BAY BULKHEAD — ACTIVE</span></div>
            <div class="modal-row"><span>CUSTOMIZATION</span><span>UNLOCK MORE INSIGNIAS IN STAGE 1</span></div>
          `
        );
        break;
      }

      case 'BANNER_SLOT_02': {
        const bestStr = String(this.gameState.highScore || 0).padStart(6, '0');
        const st = this.gameState.getEffectiveStats();
        const s1 = this.gameState.stage1Cleared;
        const s2 = this.gameState.stage2Cleared;
        const s3 = this.gameState.stage3Cleared;
        const s4 = this.gameState.stage4Cleared;
        const s5 = this.gameState.stage5Cleared;
        this.ui.openInfoModal(
          'BANNER_SLOT_02 // COMBAT RECORD',
          `
            <div class="modal-row"><span>STAGE 1 // ORBIT</span><strong style="color:${s1 ? '#00ff88' : '#ffb300'};">${s1 ? 'CLEARED // BOSS VANQUISHED' : 'ACTIVE SORTIE'}</strong></div>
            <div class="modal-row"><span>STAGE 2 // ASTEROID BELT</span><strong style="color:${s2 ? '#d47cff' : this.gameState.stage2Unlocked ? '#ffb300' : '#ff8a7a'};">${s2 ? 'CLEARED // DREADNOUGHT VANQUISHED' : this.gameState.stage2Unlocked ? 'UNLOCKED // READY' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 3 // NOVA CORE</span><strong style="color:${s3 ? '#ffd166' : this.gameState.stage3Unlocked ? '#ff6b81' : '#ff8a7a'};">${s3 ? 'CLEARED // SOVEREIGN VANQUISHED' : this.gameState.stage3Unlocked ? 'UNLOCKED // CITADEL' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 4 // CRYO ORBIT</span><strong style="color:${s4 ? '#66f2ff' : this.gameState.stage4Unlocked ? '#66f2ff' : '#ff8a7a'};">${s4 ? 'CLEARED // LEVIATHAN SHATTERED' : this.gameState.stage4Unlocked ? 'UNLOCKED // GLACIAL ORBIT' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>STAGE 5 // DYSON REACTOR</span><strong style="color:${s5 ? '#ffb830' : this.gameState.stage5Unlocked ? '#2ee8a5' : '#ff8a7a'};">${s5 ? 'CLEARED // GRAND FINALE COMPLETE' : this.gameState.stage5Unlocked ? 'UNLOCKED // FINAL CORE' : 'LOCKED'}</strong></div>
            <div class="modal-row"><span>HIGH SCORE</span><strong style="color:#00e5ff;">${bestStr}</strong></div>
            <div class="modal-row"><span>PILOT CREDITS</span><strong style="color:#ffe28a;">${this.gameState.credits.toLocaleString()} CR</strong></div>
            <div class="modal-row"><span>${st.shipId} UPGRADES</span><span>HULL LV.${st.hullLevel} &bull; WEAPON LV.${st.weaponLevel} &bull; THRUST LV.${st.thrusterLevel}</span></div>
          `
        );
        break;
      }
    }
  }

  _updateRaycasterHover() {
    if (!this._isInHangar() || !this.pointer.overCanvas || this.pointer.isPointerDown) {
      this._lastHoveredId = null;
      this.hangarScene.setHoveredTarget(null);
      this.ui.hideHoverTooltip();
      if (!this.pointer.isPointerDown) this.canvas.style.cursor = 'default';
      return;
    }

    this.rayNdc.set(this.pointer.x, -this.pointer.y);
    this.raycaster.setFromCamera(this.rayNdc, this.camera);
    const hit = this.hangarScene.pickInteractable(this.raycaster);

    if (hit) {
      if (this._lastHoveredId !== hit.id) {
        this._lastHoveredId = hit.id;
        this.audio.playHover();
      }
      this.hangarScene.setHoveredTarget(hit.id);
      this.canvas.style.cursor = 'pointer';
      this.ui.showHoverTooltip(
        hit.label,
        hit.sublabel,
        hit.accentHex,
        this.pointer.clientX,
        this.pointer.clientY
      );
    } else {
      this._lastHoveredId = null;
      this.hangarScene.setHoveredTarget(null);
      this.canvas.style.cursor = 'grab';
      this.ui.hideHoverTooltip();
    }
  }

  _clampCameraToHangarRoom() {
    const bounds = this.hangarScene.getSafeCameraBounds();
    const p = this.camera.position;
    p.x = THREE.MathUtils.clamp(p.x, bounds.minX, bounds.maxX);
    p.y = THREE.MathUtils.clamp(p.y, bounds.minY, bounds.maxY);
    p.z = THREE.MathUtils.clamp(p.z, bounds.minZ, bounds.maxZ);

    const t = this.controls.target;
    t.x = THREE.MathUtils.clamp(t.x, HANGAR_TARGET_BOUNDS.minX, HANGAR_TARGET_BOUNDS.maxX);
    t.y = THREE.MathUtils.clamp(t.y, HANGAR_TARGET_BOUNDS.minY, HANGAR_TARGET_BOUNDS.maxY);
    t.z = THREE.MathUtils.clamp(t.z, HANGAR_TARGET_BOUNDS.minZ, HANGAR_TARGET_BOUNDS.maxZ);
  }

  _bindWindowEvents() {
    const handleViewportResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      if (this._isInHangar()) {
        this.camera.fov = this._getHangarFov();
      } else if (this.gameState.screen === SCREENS.TITLE) {
        this.camera.fov = this._getTitleFov();
      }
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
      this.gameplayScene.updateViewportBounds(this.camera);
    };

    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));
    document.addEventListener('fullscreenchange', () => setTimeout(handleViewportResize, 80));
    document.addEventListener('webkitfullscreenchange', () => setTimeout(handleViewportResize, 80));

    // Cancel camera preset easing immediately when zooming with mouse wheel
    this.canvas.addEventListener(
      'wheel',
      () => {
        if (this._isInHangar()) this._cancelCameraPreset();
      },
      { passive: true }
    );

    // Keyboard controls for Hangar (Escape closes Upgrades drawer/modal) & Gameplay (WASD/Arrows/Space/F/Shift/E)
    window.addEventListener('keydown', (e) => {
      if (this._isInHangar()) {
        if (e.code === 'Escape' && !e.repeat) {
          this.ui.handleEscapeKey();
        }
        return;
      }
      if (this.gameState.screen !== SCREENS.GAMEPLAY) return;
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (e.code === 'KeyF' && !e.repeat) {
        this.audio.playClick();
        this.toggleGameplayAutoFire();
        return;
      }
      if (
        (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') &&
        !e.repeat
      ) {
        this.gameplayScene.triggerPhaseShift();
        return;
      }
      this.gameplayScene.onKeyDown(e.code);
    });

    window.addEventListener('keyup', (e) => {
      if (this.gameState.screen !== SCREENS.GAMEPLAY) return;
      this.gameplayScene.onKeyUp(e.code);
    });

    const updateNormalizedPointer = (clientX, clientY) => {
      const nx = (clientX / window.innerWidth) * 2 - 1;
      const ny = (clientY / window.innerHeight) * 2 - 1;
      this.pointer.x = nx;
      this.pointer.y = ny;
      this.pointer.clientX = clientX;
      this.pointer.clientY = clientY;
      this.titleScene.setPointer(nx, ny);
    };

    window.addEventListener('pointermove', (e) => {
      updateNormalizedPointer(e.clientX, e.clientY);
      this.pointer.overCanvas = e.target === this.canvas;

      if (this.gameState.screen === SCREENS.GAMEPLAY) {
        this.gameplayScene.onPointerMove(
          e.clientX,
          e.clientY,
          this.camera,
          this.pointer.isPointerDown,
          e.pointerType === 'touch'
        );
        return;
      }

      // Smart Turntable: 1-pointer horizontal drag spins docked ship 360° with inertia,
      // vertical drag safely tilts camera elevation/pitch without ever clipping into back wall!
      if (this.shipDrag.active && this._isInHangar() && this.activePointers.size === 1) {
        const dx = e.clientX - this.shipDrag.lastX;
        const dy = e.clientY - this.shipDrag.lastY;
        this.shipDrag.lastX = e.clientX;
        this.shipDrag.lastY = e.clientY;
        if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
          this._cancelCameraPreset();
        }
        this.hangarScene.addYawOffset(dx * 0.011);
        this._applyPitchDrag(dy);
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      if (this._isInHangar()) {
        this._updateRaycasterHover();
      }
    });

    // Capture phase routes 1-pointer drag to Smart Turntable & leaves 2-finger pinch/right-pan to OrbitControls!
    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        this.activePointers.add(e.pointerId);
        this.pointer.isPointerDown = true;
        this.pointer.downX = e.clientX;
        this.pointer.downY = e.clientY;
        this.pointer.overCanvas = true;
        updateNormalizedPointer(e.clientX, e.clientY);

        if (this.gameState.screen === SCREENS.GAMEPLAY) {
          this.gameplayScene.onPointerDown(
            e.clientX,
            e.clientY,
            this.camera,
            e.pointerType === 'touch'
          );
          return;
        }

        if (this._isInHangar()) {
          this._cancelCameraPreset();

          // On mobile landscape, tapping outside the Upgrades drawer dismisses it cleanly
          if (window.innerHeight <= 540 || window.innerWidth <= 960) {
            this.ui.closeUpgradesPanel();
          }

          // Pinch-zoom (2+ fingers) or right/middle mouse pan goes cleanly to OrbitControls
          if (this.activePointers.size >= 2 || e.button === 2 || e.button === 1) {
            this.shipDrag.active = false;
            this.controls.enabled = true;
            this.ui.hideHoverTooltip();
            return;
          }

          // 1-pointer primary drag anywhere on canvas operates Smart Turntable + Safe Pitch
          this.rayNdc.set(this.pointer.x, -this.pointer.y);
          this.raycaster.setFromCamera(this.rayNdc, this.camera);
          const hit = this.hangarScene.pickInteractable(this.raycaster);

          this.shipDrag.active = true;
          this.shipDrag.hitId = hit ? hit.id : null;
          this.shipDrag.lastX = e.clientX;
          this.shipDrag.lastY = e.clientY;
          this.controls.enabled = false;

          this.canvas.style.cursor = 'grabbing';
          this.ui.hideHoverTooltip();
        }
      },
      { capture: true }
    );

    const releasePointer = (e, allowClick) => {
      if (e && typeof e.pointerId === 'number') {
        this.activePointers.delete(e.pointerId);
      } else {
        this.activePointers.clear();
      }
      const wasDown = this.pointer.isPointerDown;
      const wasShipDrag = this.shipDrag.active;
      const dragHitId = this.shipDrag.hitId;
      if (this.activePointers.size === 0) {
        this.pointer.isPointerDown = false;
        this.shipDrag.active = false;
        this.shipDrag.hitId = null;
      }

      if (this.gameState.screen === SCREENS.GAMEPLAY) {
        if (this.activePointers.size === 0) {
          this.gameplayScene.onPointerUp();
        }
        return;
      }

      // Always restore OrbitControls cleanly when releasing inside Hangar
      if (this._isInHangar() && this.activePointers.size === 0) {
        this.controls.enabled = true;
      }

      if (allowClick && wasDown && this._isInHangar() && e && e.target === this.canvas) {
        const dragDist = Math.hypot(e.clientX - this.pointer.downX, e.clientY - this.pointer.downY);
        if (dragDist < 6) {
          // Short tap/click (< 6px drag) fires standard Raycaster Click on Ship or Hangar object!
          if (wasShipDrag && dragHitId) {
            this._handleInteractableClick({ id: dragHitId });
          } else {
            updateNormalizedPointer(e.clientX, e.clientY);
            this.rayNdc.set(this.pointer.x, -this.pointer.y);
            this.raycaster.setFromCamera(this.rayNdc, this.camera);
            const hit = this.hangarScene.pickInteractable(this.raycaster);
            if (hit) {
              this._handleInteractableClick(hit);
            }
          }
        }
      }

      if (this._isInHangar() && this.activePointers.size === 0) {
        this._updateRaycasterHover();
      }
    };

    window.addEventListener('pointerup', (e) => releasePointer(e, true));
    window.addEventListener('pointercancel', (e) => releasePointer(e, false));
    window.addEventListener('blur', () => {
      this.gameplayScene.keys.clear();
      releasePointer(null, false);
    });

    window.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length > 0) {
          updateNormalizedPointer(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.totalTime += dt;

    const screen = this.gameState.screen;

    // 0. Update brief Launch Surge transition (Hangar -> Stage 1 Gameplay)
    if (this.launchTransition.active) {
      this._updateLaunchTransition(dt);
    }

    // 1. Update Title Space World & Airlock Gate when visible
    if (this.titleScene.group.visible) {
      this.titleScene.update(dt, this.totalTime, screen === SCREENS.TITLE);
    }

    // 2. Update Camera depending on current state
    if (screen === SCREENS.GAMEPLAY || screen === SCREENS.GAME_OVER || screen === SCREENS.STAGE_CLEAR) {
      this.gameplayScene.update(dt, this.totalTime, this.camera);
    } else if (screen === SCREENS.TITLE) {
      const reduced = this.titleScene.isReducedMotion();
      const targetCamX = this.titleCamPos.x + (reduced ? 0 : this.titleScene.smoothPointer.x * 0.55);
      const targetCamY = this.titleCamPos.y - (reduced ? 0 : this.titleScene.smoothPointer.y * 0.28);
      const damp = 1 - Math.exp(-dt * 4);
      this.camera.position.x += (targetCamX - this.camera.position.x) * damp;
      this.camera.position.y += (targetCamY - this.camera.position.y) * damp;
      this.camera.position.z += (this.titleCamPos.z - this.camera.position.z) * damp;
      this.camera.lookAt(this.titleCamLook);
    } else if (screen === SCREENS.FLY_THROUGH && this.flyThrough.active) {
      this._updateFlyThrough(dt, this.totalTime);
    } else {
      // Interior Hangar Smart Turntable Camera + Preset Smooth Easing + Hard Safe Box Clamp
      if (this.cameraPresetTween.active) {
        const tw = this.cameraPresetTween;
        tw.elapsed += dt;
        const raw = Math.min(1, tw.elapsed / Math.max(0.01, tw.duration));
        const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
        this.camera.position.lerpVectors(tw.startPos, tw.endPos, eased);
        this.controls.target.lerpVectors(tw.startTarget, tw.endTarget, eased);
        if (raw >= 1) tw.active = false;
      }
      if (this.launchPulse > 0) {
        this.launchPulse = Math.max(0, this.launchPulse - dt * 0.55);
        this.camera.position.x += Math.sin(this.totalTime * 55) * this.launchPulse * 0.04;
      }
      this.controls.update();
      this._clampCameraToHangarRoom();
    }

    // 3. Update Hangar Bay, Ship_Velocity v2, Rigged Welding Arm, Rigged Drone & Nano-Assembly
    if (this.hangarScene.group.visible) {
      this.hangarScene.update(dt, this.totalTime, (progress) => {
        this.gameState.setAssemblyProgress(progress);
      });
    }

    // 3b. Project live 3D ship callout points onto HUD SVG overlay in Hangar
    if (this._isInHangar()) {
      const projected = this.hangarScene.getProjectedCallouts(
        this.camera,
        window.innerWidth,
        window.innerHeight
      );
      this.ui.updateCalloutPositions(projected);
    }

    // 4. Render with ACESFilmic ToneMapping + Controlled Sci-Fi Bloom
    this.composer.render();
  }
}

new ProjectNovaApp();
