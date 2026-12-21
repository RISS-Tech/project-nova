/**
 * HangarScene.js
 * Interactive 3D Hangar Bay Hub powered by PROJECT NOVA's Blender 5.3 .glb assets:
 *  - Hangar_Bay.glb positioned natively at World (0, 0, 0) (24m x 18m x 9.5m, LANDING_PAD top Y=0)
 *  - Panoramic deep-space starfield & curved planet vista visible through transparent BAY_WINDOW
 *  - Ship_Velocity.glb (Hybrid v2) parked flush on LANDING_PAD at (0, 0, 0) with Landing_Gear on Y=0
 *  - Hangar_Props.glb separated into 2 independently animated SkinnedMesh rigs:
 *      * WELDING_ARM_RIG (base flush on floor Y=-0.200m, 4-bone articulated chain + Torch_Tip sparks)
 *      * MAINT_DRONE (hovering patrol + independent Bone_Drone_Root, Claw_Arm_L, Claw_Arm_R bones)
 *  - Full Raycaster Hover & Click support for:
 *      LANDING_PAD, BAY_WINDOW, TROPHY_STAND, BANNER_SLOT_01, BANNER_SLOT_02, SHIP_VELOCITY
 */

import * as THREE from 'three';
import { SHIP_CLASSES } from '../core/GameState.js';
import { SHIP_VELOCITY_STATS, SHIP_TITAN_STATS, SHIP_PHANTOM_STATS } from '../core/AssetLoader.js';

// Display scale applied to all 3 player ships inside Hangar_Bay ONLY (never affects GameplayScene)
const HANGAR_SHIP_SCALE = 0.74;

export const HANGAR_INTERACTABLES = Object.freeze({
  SHIP_VELOCITY: {
    id: 'SHIP_VELOCITY',
    label: 'CLASS 01 // VELOCITY',
    sublabel: 'DRAG TO ROTATE 360° • CLICK TO ASSEMBLE / SPECS',
    accentHex: '#00e5ff',
    highlightHex: 0x00e5ff,
  },
  SHIP_TITAN: {
    id: 'SHIP_TITAN',
    label: 'CLASS 02 // TITAN',
    sublabel: 'HEAVY GUNSHIP • DRAG TO ROTATE 360° • CLICK FOR SPECS',
    accentHex: '#ff6b10',
    highlightHex: 0xff6b10,
  },
  SHIP_PHANTOM: {
    id: 'SHIP_PHANTOM',
    label: 'CLASS 03 // PHANTOM',
    sublabel: 'STEALTH SNIPER • DRAG TO ROTATE 360° • CLICK FOR SPECS',
    accentHex: '#c84bff',
    highlightHex: 0xc84bff,
  },
  LANDING_PAD: {
    id: 'LANDING_PAD',
    label: 'LANDING_PAD // BAY 01',
    sublabel: 'MAG-LOCK TURNTABLE • CLICK FOR DIAGNOSTICS',
    accentHex: '#00e5ff',
    highlightHex: 0x00e5ff,
  },
  BAY_WINDOW: {
    id: 'BAY_WINDOW',
    label: 'BAY_WINDOW // ORBITAL VIEWPORT',
    sublabel: 'SECTOR 01 DEEP SPACE TELEMETRY • CLICK TO VIEW',
    accentHex: '#48e5ff',
    highlightHex: 0x00e5ff,
  },
  TROPHY_STAND: {
    id: 'TROPHY_STAND',
    label: 'TROPHY_STAND // PILOT HONORS',
    sublabel: 'ACHIEVEMENTS & SORTIE MEDALS • CLICK TO OPEN',
    accentHex: '#ffb300',
    highlightHex: 0xffb300,
  },
  BANNER_SLOT_01: {
    id: 'BANNER_SLOT_01',
    label: 'BANNER_SLOT_01 // SQUADRON RANK',
    sublabel: 'VANGUARD DIVISION EMBLEM • CLICK TO INSPECT',
    accentHex: '#00e5ff',
    highlightHex: 0x00e5ff,
  },
  BANNER_SLOT_02: {
    id: 'BANNER_SLOT_02',
    label: 'BANNER_SLOT_02 // COMBAT RECORD',
    sublabel: 'CAMPAIGN SERVICE BANNER • CLICK TO INSPECT',
    accentHex: '#00e5ff',
    highlightHex: 0x00e5ff,
  },
});

export class HangarScene {
  constructor(worldScene, assetLoader) {
    this.world = worldScene;
    this.assetLoader = assetLoader;

    // Hangar_Bay sits natively at World (0, 0, 0) — LANDING_PAD top surface at exact Y = 0.000
    this.center = new THREE.Vector3(0, 0, 0);
    this.padShipPos = new THREE.Vector3(0, 0, 0);
    this.padShipRotY = Math.PI * 0.72; // Hero 3/4 view showing Split-Bow nose, canopy & wings

    this.group = new THREE.Group();
    this.group.name = 'SciFiHangarZone';
    this.group.position.copy(this.center);
    this.world.add(this.group);

    // Loaded 3D GLB references
    this.hangarBay = null;
    this.bayTargets = {};
    this.weldingArm = null;
    this.maintDrone = null;
    this.droneScanCone = null;

    // Dynamic accent lights, volumetric Trophy cone & panoramic space vista
    this.padAccentLight = null;
    this.windowLight = null;
    this.bayRimLight = null;
    this.trophySpotLight = null;
    this.trophyLightConeMat = null;
    this.padHoloRingGroup = null;
    this.padHoloOuterMat = null;
    this.padHoloInnerMat = null;
    this.padHoloTicksMat = null;
    this.padEmissiveMats = [];
    this.dustMotes = null;
    this.dustVelocities = [];
    this.stage1Trophy = null;
    this.stage2TrophyAccent = null;
    this.stage3TrophyCrown = null;
    this.stage4TrophyCryo = null;
    this.stage5TrophyDyson = null;
    this.stage1TrophyUnlocked = false;
    this.stage2TrophyUnlocked = false;
    this.stage3TrophyUnlocked = false;
    this.stage4TrophyUnlocked = false;
    this.stage5TrophyUnlocked = false;
    this.upgradePulseTimer = 0;
    this.upgradeRingMesh = null;
    this.upgradeRingMat = null;
    this.targetAccentColor = new THREE.Color(0x00e5ff);
    this.currentAccentColor = new THREE.Color(0x00e5ff);
    this.vistaPlanet = null;
    this.vistaAtmoMat = null;
    this.vistaStars = null;
    this.vistaNebulas = [];
    this.vistaStage2NebulaMat = null;
    this.vistaStage3NebulaMat = null;
    this.vistaStage3HaloGroup = null;
    this.vistaStage4NebulaMat = null;
    this.vistaStage4CryoGroup = null;
    this.vistaCryoShards = [];
    this.vistaStage5NebulaMat = null;
    this.vistaStage5DysonGroup = null;
    this.vistaAsteroidGroup = null;
    this.vistaAsteroids = [];
    this.selectedStage = 1;
    this.stageBlend = 0; // 0 = STG 1 ORBIT | 1 = STG 2 ASTEROID
    this.stage3Blend = 0; // 1 = STG 3 NOVA CORE
    this.stage4Blend = 0; // 1 = STG 4 CRYO ORBIT
    this.stage5Blend = 0; // 1 = STG 5 DYSON REACTOR

    // Safe Interior Camera Bounds derived from Hangar_Bay_Stats.txt (24m x 9.5m x 18m)
    // Inner walls ~X=±11.45, Z=±8.45, floor Y=-0.20, overhead girders Y=7.50 -> ~0.95m-1.0m+ margin
    this.safeCameraBounds = {
      minX: -10.45,
      maxX: 10.45,
      minY: 1.05,
      maxY: 6.35,
      minZ: -7.40,
      maxZ: 7.45,
    };

    // Ship stage group seated directly at LANDING_PAD origin (0, 0, 0)
    this.shipStageGroup = new THREE.Group();
    this.shipStageGroup.name = 'Ship_Stage_Group';
    this.shipStageGroup.position.copy(this.padShipPos);
    this.shipStageGroup.rotation.y = this.padShipRotY;
    this.group.add(this.shipStageGroup);

    // 3D Callout anchor markers inside shipStageGroup (scaled for 0.74x Hangar ship display)
    this.calloutAnchors = {
      assembly: new THREE.Object3D(), // Forward cockpit / upper hull seam
      craft: new THREE.Object3D(),    // Dorsal fin / engine spine
      system: new THREE.Object3D(),   // Split-bow / primary laser cannon
    };
    this.calloutAnchors.assembly.position.set(0.45, 1.70, -0.82);
    this.calloutAnchors.craft.position.set(-1.00, 2.25, 2.52);
    this.calloutAnchors.system.position.set(1.55, 0.88, -2.38);
    this.shipStageGroup.add(
      this.calloutAnchors.assembly,
      this.calloutAnchors.craft,
      this.calloutAnchors.system
    );

    // World-space clipping planes for Nano-Assembly scan
    this.realClipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.holoClipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    this.velocityReal = null;
    this.velocityHolo = null;
    this.titanReal = null;
    this.titanHolo = null;
    this.phantomReal = null;
    this.phantomHolo = null;
    this.activeRealShip = null;
    this.activeHoloShip = null;
    this.activeShipStats = SHIP_VELOCITY_STATS;

    // Scan ring & welding plasma effects
    this.scanRingGroup = null;
    this.scanRingPrimaryMat = null;
    this.scanDiscMat = null;
    this.scanSparks = null;
    this.weldBeam = null;
    this.weldBeamMat = null;
    this.weldSparks = null;
    this.weldSparkData = [];
    this.weldLight = null;
    this.torchGlowLight = null;

    // Raycaster interactive target tracking
    this.interactableMeshes = [];
    this.targetGroups = new Map();
    this.hoveredTargetId = null;

    // State controls
    this.activeShipId = null;
    this.isAssembling = false;
    this.assemblyProgress = 0;
    this.assemblyDuration = 3.8;
    this.isReady = false;
    this.thrusterPower = 0;
    this.userYawOffset = 0;
    this.targetYawOffset = 0;
    this.yawVelocity = 0;

    // Reusable math helpers
    this._tmpPoint = new THREE.Vector3();
    this._tmpNormal = new THREE.Vector3();
    this._tmpTipWorld = new THREE.Vector3();
    this._tmpScanWorld = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._tmpDroneTarget = new THREE.Vector3();
    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();

    this._buildPanoramicSpaceVista();
    this._buildPadHoloRing();
    this._buildHangarStoryProps();
    this._buildAmbientDustMotes();
    this._buildTrophyVolumetricCone();
    this._buildStage1Trophy();
    this._buildStage2TrophyAccent();
    this._buildStage3TrophyCrown();
    this._buildStage4TrophyCryo();
    this._buildStage5TrophyDyson();
    this._buildUpgradePulseRing();
    this._buildLighting();
  }

  /**
   * Called after AssetLoader.preloadCoreAssets() finishes loading all 3 GLBs.
   * Instantiates Hangar_Bay.glb, Hangar_Props.glb, and Ship_Velocity.glb (v2).
   */
  initAssets() {
    this._initHangarBayGLB();
    this._initHangarPropsGLB();
    this._initShips();
    this._registerRaycasterTargets();
  }

  // Backward-compatible alias if any caller still invokes initShips()
  initShips() {
    this.initAssets();
  }

  _initHangarBayGLB() {
    const { root, targets } = this.assetLoader.createHangarBayModel();
    this.hangarBay = root;
    this.bayTargets = targets;
    this.group.add(this.hangarBay);

    // Derive verified Safe Interior Camera Box from actual Hangar_Bay.glb Box3 (~0.95m-1.0m+ margin)
    const bayBox = new THREE.Box3().setFromObject(this.hangarBay);
    if (!bayBox.isEmpty()) {
      this.safeCameraBounds = {
        minX: Number((bayBox.min.x + 1.55).toFixed(2)),
        maxX: Number((bayBox.max.x - 1.55).toFixed(2)),
        minY: Number((bayBox.min.y + 1.45).toFixed(2)),
        maxY: Number((bayBox.max.y - 2.75).toFixed(2)),
        minZ: Number((bayBox.min.z + 1.60).toFixed(2)),
        maxZ: Number((bayBox.max.z - 1.55).toFixed(2)),
      };
    }

    // Collect LANDING_PAD emissive strip materials for subtle Ship-Reactive color shifting
    this.padEmissiveMats = [];
    if (this.bayTargets.LANDING_PAD) {
      this.bayTargets.LANDING_PAD.traverse((child) => {
        if (!child.isMesh) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && m.name === 'Mat_Nova_Cyan' && m.emissive) {
            this.padEmissiveMats.push(m);
          }
        }
      });
    }
  }

  getSafeCameraBounds() {
    return this.safeCameraBounds;
  }

  setSelectedStage(stageNum) {
    const n = Number(stageNum);
    this.selectedStage = n >= 5 ? 5 : n === 4 ? 4 : n === 3 ? 3 : n === 2 ? 2 : 1;
  }

  _initHangarPropsGLB() {
    const { weldingArm, maintDrone } = this.assetLoader.createHangarPropsUnits();
    this.weldingArm = weldingArm;
    this.maintDrone = maintDrone;

    // 1. Place WELDING_ARM_RIG base flush on Hangar_Bay floor (Y = -0.200m) beside LANDING_PAD
    //    Left-rear flank (-5.75, -0.200, -1.65), angled inward toward Ship_Velocity at (0, 1.5, 0)
    this.weldingArm.pivot.position.set(-5.75, -0.200, -1.65);
    this.weldingArm.pivot.rotation.y = -0.28;
    this.group.add(this.weldingArm.pivot);

    // Subtle plasma arc point light attached to Torch_Tip anchor
    this.torchGlowLight = new THREE.PointLight(0x00e5ff, 1.4, 7.5, 2.0);
    this.weldingArm.tipAnchor.add(this.torchGlowLight);

    // 2. Place MAINT_DRONE hovering clear inside the hangar bay
    this.maintDrone.pivot.position.set(5.4, 3.1, 1.6);
    this.group.add(this.maintDrone.pivot);

    // Volumetric cyan holographic scan cone projecting from the drone's Optic Sensor (+Z forward)
    const coneGeo = new THREE.ConeGeometry(1.05, 4.2, 20, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 2.55);
    this.droneScanCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.droneScanCone.visible = false;
    this.maintDrone.pivot.add(this.droneScanCone);
  }

  _initShips() {
    // 1. Ship_Velocity (Hybrid v2) parked flush on LANDING_PAD at (0, 0, 0) with Landing_Gear visible (0.74x Hangar display)
    this.velocityReal = this.assetLoader.createShipModel('VELOCITY', {
      scale: HANGAR_SHIP_SCALE,
      clippingPlanes: [this.realClipPlane],
      hideLandingGear: false,
    });
    this.velocityReal.visible = false;
    this.shipStageGroup.add(this.velocityReal);

    this.velocityHolo = this.assetLoader.createShipHologram('VELOCITY', {
      scale: HANGAR_SHIP_SCALE,
      color: 0x00e5ff,
      edgeColor: 0x62f4ff,
      clippingPlanes: [this.holoClipPlane],
      hideLandingGear: false,
      centerOnCore: false,
    });
    this.velocityHolo.visible = false;
    this.shipStageGroup.add(this.velocityHolo);

    // 2. Ship_Titan (Heavy Gunship) parked flush on LANDING_PAD at (0, 0, 0) with Landing_Gear visible (0.74x Hangar display)
    this.titanReal = this.assetLoader.createShipModel('TITAN', {
      scale: HANGAR_SHIP_SCALE,
      clippingPlanes: [this.realClipPlane],
      hideLandingGear: false,
    });
    this.titanReal.visible = false;
    this.shipStageGroup.add(this.titanReal);

    this.titanHolo = this.assetLoader.createShipHologram('TITAN', {
      scale: HANGAR_SHIP_SCALE,
      color: 0xff5a1f,
      edgeColor: 0xffb347,
      clippingPlanes: [this.holoClipPlane],
      hideLandingGear: false,
      centerOnCore: false,
    });
    this.titanHolo.visible = false;
    this.shipStageGroup.add(this.titanHolo);

    // 3. Ship_Phantom (Stealth / Sniper) parked flush on LANDING_PAD at (0, 0, 0) with Landing_Gear visible (0.74x Hangar display)
    this.phantomReal = this.assetLoader.createShipModel('PHANTOM', {
      scale: HANGAR_SHIP_SCALE,
      clippingPlanes: [this.realClipPlane],
      hideLandingGear: false,
    });
    this.phantomReal.visible = false;
    this.shipStageGroup.add(this.phantomReal);

    this.phantomHolo = this.assetLoader.createShipHologram('PHANTOM', {
      scale: HANGAR_SHIP_SCALE,
      color: 0xa838ff,
      edgeColor: 0xe879f9,
      clippingPlanes: [this.holoClipPlane],
      hideLandingGear: false,
      centerOnCore: false,
    });
    this.phantomHolo.visible = false;
    this.shipStageGroup.add(this.phantomHolo);

    this.activeRealShip = this.velocityReal;
    this.activeHoloShip = this.velocityHolo;
    this.activeShipStats = SHIP_VELOCITY_STATS;

    this._buildNanoScanEffect();
    this._buildWeldSparks();
  }

  _registerRaycasterTargets() {
    this.interactableMeshes = [];
    this.targetGroups.clear();

    const registerObject = (targetId, rootObj) => {
      if (!rootObj) return;
      const meshes = [];
      rootObj.traverse((child) => {
        if (!child.isMesh) return;
        child.userData.interactableId = targetId;
        this.interactableMeshes.push(child);
        meshes.push(child);
      });
      if (!this.targetGroups.has(targetId)) {
        this.targetGroups.set(targetId, []);
      }
      this.targetGroups.get(targetId).push(...meshes);
    };

    // 5 Interactive Hangar_Bay.glb objects + unlocked 3D Stage 1 Trophy
    registerObject('LANDING_PAD', this.bayTargets.LANDING_PAD);
    registerObject('BAY_WINDOW', this.bayTargets.BAY_WINDOW);
    registerObject('TROPHY_STAND', this.bayTargets.TROPHY_STAND);
    if (this.stage1Trophy) {
      registerObject('TROPHY_STAND', this.stage1Trophy.group);
    }
    if (this.stage2TrophyAccent) {
      registerObject('TROPHY_STAND', this.stage2TrophyAccent.group);
    }
    if (this.stage3TrophyCrown) {
      registerObject('TROPHY_STAND', this.stage3TrophyCrown.group);
    }
    if (this.stage4TrophyCryo) {
      registerObject('TROPHY_STAND', this.stage4TrophyCryo.group);
    }
    if (this.stage5TrophyDyson) {
      registerObject('TROPHY_STAND', this.stage5TrophyDyson.group);
    }
    registerObject('BANNER_SLOT_01', this.bayTargets.BANNER_SLOT_01);
    registerObject('BANNER_SLOT_02', this.bayTargets.BANNER_SLOT_02);

    // Ship_Velocity, Ship_Titan & Ship_Phantom real + hologram meshes
    registerObject('SHIP_VELOCITY', this.velocityReal);
    registerObject('SHIP_VELOCITY', this.velocityHolo);
    registerObject('SHIP_TITAN', this.titanReal);
    registerObject('SHIP_TITAN', this.titanHolo);
    registerObject('SHIP_PHANTOM', this.phantomReal);
    registerObject('SHIP_PHANTOM', this.phantomHolo);
  }

  /**
   * Raycast test against all visible Hangar interactables (LANDING_PAD, BAY_WINDOW,
   * TROPHY_STAND, BANNER_SLOT_01, BANNER_SLOT_02, SHIP_VELOCITY).
   * Returns interactable metadata object or null.
   */
  pickInteractable(raycaster) {
    if (this.interactableMeshes.length === 0) return null;
    const hits = raycaster.intersectObjects(this.interactableMeshes, false);
    for (const hit of hits) {
      // Ignore hidden ship meshes (e.g. when velocityReal is invisible)
      let obj = hit.object;
      let isVisible = true;
      while (obj) {
        if (!obj.visible) {
          isVisible = false;
          break;
        }
        obj = obj.parent;
      }
      if (!isVisible) continue;

      const id = hit.object.userData.interactableId;
      if (id && HANGAR_INTERACTABLES[id]) {
        return {
          ...HANGAR_INTERACTABLES[id],
          distance: hit.distance,
          point: hit.point,
          objectName: hit.object.name,
        };
      }
    }
    return null;
  }

  /**
   * Applies subtle emissive hover feedback on the hovered Hangar object.
   */
  setHoveredTarget(targetId) {
    if (this.hoveredTargetId === targetId) return;

    // Restore previous hovered target materials
    if (this.hoveredTargetId) {
      this._applyHoverVisual(this.hoveredTargetId, false);
    }

    this.hoveredTargetId = targetId;

    if (this.hoveredTargetId) {
      this._applyHoverVisual(this.hoveredTargetId, true);
    }
  }

  _applyHoverVisual(targetId, isHovered) {
    const meshes = this.targetGroups.get(targetId);
    const meta = HANGAR_INTERACTABLES[targetId];
    if (!meshes || !meta) return;

    for (const mesh of meshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || !m.emissive) continue;
        const baseIntensity = m.userData.baseEmissiveIntensity ?? 0;
        const baseHex = m.userData.baseEmissiveHex ?? 0x000000;

        if (isHovered) {
          if (baseIntensity > 0.2) {
            m.emissiveIntensity = baseIntensity * 1.48;
          } else {
            m.emissive.setHex(meta.highlightHex);
            m.emissiveIntensity = 0.22;
          }
        } else {
          m.emissive.setHex(baseHex);
          m.emissiveIntensity = baseIntensity;
        }
      }
    }
  }

  /**
   * Projects 3D ship callout anchor points into viewport pixel coordinates.
   */
  getProjectedCallouts(camera, width, height) {
    const result = {};
    this.shipStageGroup.updateMatrixWorld(true);
    for (const [key, obj] of Object.entries(this.calloutAnchors)) {
      const worldPos = new THREE.Vector3();
      obj.getWorldPosition(worldPos);
      worldPos.project(camera);
      result[key] = {
        x: (worldPos.x * 0.5 + 0.5) * width,
        y: (-worldPos.y * 0.5 + 0.5) * height,
      };
    }
    return result;
  }

  enterStandbyHologram() {
    this.activeShipId = null;
    this.activeRealShip = this.velocityReal;
    this.activeHoloShip = this.velocityHolo;
    this.activeShipStats = SHIP_VELOCITY_STATS;
    this.isAssembling = false;
    this.isReady = false;
    this.assemblyProgress = 0;
    this.thrusterPower = 0;
    this.userYawOffset = 0;
    this.targetYawOffset = 0;

    this.targetAccentColor.setHex(0x00e5ff);
    this._applyScanTheme(0x00e5ff, 0x5ef4ff);
    this._hideAllShipMeshes();
    if (this.velocityHolo) {
      this.velocityHolo.visible = true;
      this._setClipBoundsForProgress(0);
    }
    if (this.velocityReal) {
      this.velocityReal.visible = false;
      this.velocityReal.userData.thrusterFX.setIntensity(0);
    }
    if (this.titanReal) {
      this.titanReal.visible = false;
      this.titanReal.userData.thrusterFX.setIntensity(0);
    }
    if (this.phantomReal) {
      this.phantomReal.visible = false;
      this.phantomReal.userData.thrusterFX.setIntensity(0);
    }
    this._setScanVisualsActive(false);
  }

  _applyScanTheme(primaryHex, beamHex) {
    if (this.scanRingPrimaryMat) this.scanRingPrimaryMat.color.setHex(primaryHex);
    if (this.scanDiscMat) this.scanDiscMat.color.setHex(primaryHex);
    if (this.scanSparks?.material) this.scanSparks.material.color.setHex(beamHex);
    if (this.weldBeamMat) this.weldBeamMat.color.setHex(beamHex);
    if (this.upgradeRingMat) this.upgradeRingMat.color.setHex(beamHex);
  }

  showShipClass(shipId) {
    const meta = SHIP_CLASSES[shipId];
    if (!meta) return;

    this.activeShipId = shipId;
    this.targetAccentColor.setHex(meta.accentInt);
    this._hideAllShipMeshes();

    if (shipId === 'VELOCITY' || shipId === 'TITAN' || shipId === 'PHANTOM') {
      const isTitan = shipId === 'TITAN';
      const isPhantom = shipId === 'PHANTOM';
      this.activeRealShip = isTitan
        ? this.titanReal
        : isPhantom
          ? this.phantomReal
          : this.velocityReal;
      this.activeHoloShip = isTitan
        ? this.titanHolo
        : isPhantom
          ? this.phantomHolo
          : this.velocityHolo;
      this.activeShipStats = isTitan
        ? SHIP_TITAN_STATS
        : isPhantom
          ? SHIP_PHANTOM_STATS
          : SHIP_VELOCITY_STATS;

      this._applyScanTheme(
        isTitan ? 0xff6b10 : isPhantom ? 0xc84bff : 0x00e5ff,
        isTitan ? 0xffb347 : isPhantom ? 0xe080ff : 0x5ef4ff
      );

      this.isAssembling = true;
      this.isReady = false;
      this.assemblyProgress = 0;
      this.thrusterPower = 0;

      if (this.activeHoloShip) this.activeHoloShip.visible = true;
      if (this.activeRealShip) {
        this.activeRealShip.visible = true;
        this.activeRealShip.userData.thrusterFX.setIntensity(0);
      }
      this._setClipBoundsForProgress(0);
      this._setScanVisualsActive(true);
    }
  }

  /**
   * Immediately displays an unlocked ship fully assembled on LANDING_PAD
   * (used when returning to Hangar from Stage 1 Gameplay).
   */
  showReadyShip(shipId = 'VELOCITY') {
    const key = SHIP_CLASSES[shipId]?.unlocked ? shipId : 'VELOCITY';
    const meta = SHIP_CLASSES[key];
    const isTitan = key === 'TITAN';
    const isPhantom = key === 'PHANTOM';

    this.activeShipId = key;
    this.activeRealShip = isTitan
      ? this.titanReal
      : isPhantom
        ? this.phantomReal
        : this.velocityReal;
    this.activeHoloShip = isTitan
      ? this.titanHolo
      : isPhantom
        ? this.phantomHolo
        : this.velocityHolo;
    this.activeShipStats = isTitan
      ? SHIP_TITAN_STATS
      : isPhantom
        ? SHIP_PHANTOM_STATS
        : SHIP_VELOCITY_STATS;
    this.targetAccentColor.setHex(meta.accentInt);
    this._applyScanTheme(
      isTitan ? 0xff6b10 : isPhantom ? 0xc84bff : 0x00e5ff,
      isTitan ? 0xffb347 : isPhantom ? 0xe080ff : 0x5ef4ff
    );

    this._hideAllShipMeshes();
    this.isAssembling = false;
    this.isReady = true;
    this.assemblyProgress = 100;
    this.thrusterPower = 1;
    this._setScanVisualsActive(false);
    this._setClipBoundsForProgress(100);

    if (this.activeRealShip) {
      this.activeRealShip.visible = true;
      this.activeRealShip.userData.thrusterFX.setIntensity(1, 0);
    }
  }

  hideAll() {
    this._hideAllShipMeshes();
    this._setScanVisualsActive(false);
    this.setHoveredTarget(null);
    this.isAssembling = false;
    this.isReady = false;
    this.activeShipId = null;
  }

  addYawOffset(delta) {
    this.targetYawOffset += delta;
    this.yawVelocity = THREE.MathUtils.clamp(this.yawVelocity + delta * 18.0, -6.5, 6.5);
  }

  setTargetYawOffset(targetYaw, { immediate = false } = {}) {
    // Choose shortest angular path from current userYawOffset
    let diff = (targetYaw - this.userYawOffset) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    const resolved = this.userYawOffset + diff;
    this.targetYawOffset = resolved;
    this.yawVelocity = 0;
    if (immediate) {
      this.userYawOffset = resolved;
      this.shipStageGroup.rotation.set(0, this.padShipRotY + this.userYawOffset, 0);
    }
    return resolved;
  }

  getRearYawOffset() {
    // Rotate ship local +Z (exhaust nozzles) toward REAR camera (-0.58 rad facing front-left camera)
    const desiredTotalRotY = -0.58;
    const rawOffset = desiredTotalRotY - this.padShipRotY;
    let diff = (rawOffset - this.userYawOffset) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return this.userYawOffset + diff;
  }

  /**
   * Updates the 3D Victory Trophy display on TROPHY_STAND for Stage 1–5 clears.
   */
  setTrophyProgress({
    stage1Cleared = false,
    stage2Cleared = false,
    stage3Cleared = false,
    stage4Cleared = false,
    stage5Cleared = false,
  } = {}) {
    this.stage1TrophyUnlocked = Boolean(stage1Cleared);
    this.stage2TrophyUnlocked = Boolean(stage2Cleared);
    this.stage3TrophyUnlocked = Boolean(stage3Cleared);
    this.stage4TrophyUnlocked = Boolean(stage4Cleared);
    this.stage5TrophyUnlocked = Boolean(stage5Cleared);
    const anyUnlocked =
      this.stage1TrophyUnlocked ||
      this.stage2TrophyUnlocked ||
      this.stage3TrophyUnlocked ||
      this.stage4TrophyUnlocked ||
      this.stage5TrophyUnlocked;

    if (this.stage1Trophy) {
      this.stage1Trophy.group.visible = anyUnlocked;
      if (this.stage1Trophy.stage1Crest) {
        this.stage1Trophy.stage1Crest.visible = this.stage1TrophyUnlocked;
      }
    }
    if (this.stage2TrophyAccent) {
      this.stage2TrophyAccent.group.visible = this.stage2TrophyUnlocked;
      this.stage2TrophyAccent.crystalGroup.position.y = this.stage1TrophyUnlocked ? 1.38 : 0.82;
    }
    if (this.stage3TrophyCrown) {
      this.stage3TrophyCrown.group.visible = this.stage3TrophyUnlocked;
      const tierCountBefore =
        (this.stage1TrophyUnlocked ? 1 : 0) + (this.stage2TrophyUnlocked ? 1 : 0);
      this.stage3TrophyCrown.baseY =
        tierCountBefore === 2 ? 2.00 : tierCountBefore === 1 ? 1.46 : 0.86;
      this.stage3TrophyCrown.crownGroup.position.y = this.stage3TrophyCrown.baseY;
    }
    if (this.stage4TrophyCryo) {
      this.stage4TrophyCryo.group.visible = this.stage4TrophyUnlocked;
      const tierCountBefore4 =
        (this.stage1TrophyUnlocked ? 1 : 0) +
        (this.stage2TrophyUnlocked ? 1 : 0) +
        (this.stage3TrophyUnlocked ? 1 : 0);
      this.stage4TrophyCryo.baseY =
        tierCountBefore4 === 3
          ? 2.52
          : tierCountBefore4 === 2
            ? 2.00
            : tierCountBefore4 === 1
              ? 1.46
              : 0.86;
      this.stage4TrophyCryo.cryoGroup.position.y = this.stage4TrophyCryo.baseY;
    }
    if (this.stage5TrophyDyson) {
      this.stage5TrophyDyson.group.visible = this.stage5TrophyUnlocked;
      const tierCountBefore5 =
        (this.stage1TrophyUnlocked ? 1 : 0) +
        (this.stage2TrophyUnlocked ? 1 : 0) +
        (this.stage3TrophyUnlocked ? 1 : 0) +
        (this.stage4TrophyUnlocked ? 1 : 0);
      this.stage5TrophyDyson.baseY =
        tierCountBefore5 === 4
          ? 3.00
          : tierCountBefore5 === 3
            ? 2.52
            : tierCountBefore5 === 2
              ? 2.00
              : tierCountBefore5 === 1
                ? 1.46
                : 0.86;
      this.stage5TrophyDyson.dysonGroup.position.y = this.stage5TrophyDyson.baseY;
    }
    if (this.trophyLightConeMat) {
      if (this.stage5TrophyUnlocked) {
        this.trophyLightConeMat.uniforms.uOpacity.value = 0.48;
        this.trophyLightConeMat.uniforms.uColorTop.value.setHex(0xfff4c2);
        this.trophyLightConeMat.uniforms.uColorBot.value.setHex(0xffa818);
      } else if (this.stage4TrophyUnlocked) {
        this.trophyLightConeMat.uniforms.uOpacity.value = 0.44;
        this.trophyLightConeMat.uniforms.uColorTop.value.setHex(0xe4fcff);
        this.trophyLightConeMat.uniforms.uColorBot.value.setHex(0x00d8ff);
      } else if (this.stage3TrophyUnlocked) {
        this.trophyLightConeMat.uniforms.uOpacity.value = 0.40;
        this.trophyLightConeMat.uniforms.uColorTop.value.setHex(0xffe49e);
        this.trophyLightConeMat.uniforms.uColorBot.value.setHex(0xff2e4d);
      } else if (this.stage2TrophyUnlocked) {
        this.trophyLightConeMat.uniforms.uOpacity.value = 0.36;
        this.trophyLightConeMat.uniforms.uColorTop.value.setHex(0xcff7ff);
        this.trophyLightConeMat.uniforms.uColorBot.value.setHex(0xb455ff);
      } else if (this.stage1TrophyUnlocked) {
        this.trophyLightConeMat.uniforms.uOpacity.value = 0.30;
        this.trophyLightConeMat.uniforms.uColorTop.value.setHex(0xcff7ff);
        this.trophyLightConeMat.uniforms.uColorBot.value.setHex(0x00e5ff);
      } else {
        this.trophyLightConeMat.uniforms.uOpacity.value = 0.20;
        this.trophyLightConeMat.uniforms.uColorTop.value.setHex(0xcff7ff);
        this.trophyLightConeMat.uniforms.uColorBot.value.setHex(0x00e5ff);
      }
    }
  }

  /**
   * Unlocks or hides the glowing 3D Stage 1 Victory Trophy on TROPHY_STAND.
   */
  setStage1TrophyUnlocked(unlocked) {
    this.setTrophyProgress({
      stage1Cleared: unlocked,
      stage2Cleared: this.stage2TrophyUnlocked,
    });
  }

  /**
   * Triggers a brief cyan-gold energy flash & expanding ring on Ship_Velocity upon upgrade.
   */
  triggerUpgradePulse() {
    this.upgradePulseTimer = 0.72;
    if (this.upgradeRingMesh) {
      this.upgradeRingMesh.visible = true;
      this.upgradeRingMesh.scale.setScalar(0.35);
      this.upgradeRingMesh.position.y = 0.15;
    }
  }

  update(dt, elapsed, onProgress) {
    // 1. Ship-Reactive Accent color shift on under-pad light, rim light & holographic LANDING_PAD ring
    const colorLerp = 1 - Math.exp(-dt * 4.5);
    this.currentAccentColor.lerp(this.targetAccentColor, colorLerp);
    if (this.padAccentLight) this.padAccentLight.color.copy(this.currentAccentColor);
    if (this.bayRimLight) {
      this._tmpColorA.setHex(0x88d4ff).lerp(this.currentAccentColor, 0.55);
      this.bayRimLight.color.copy(this._tmpColorA);
    }
    if (this.padHoloOuterMat) {
      this.padHoloOuterMat.color.copy(this.currentAccentColor);
      this.padHoloOuterMat.opacity = 0.42 + Math.sin(elapsed * 2.2) * 0.08;
    }
    if (this.padHoloInnerMat) {
      this.padHoloInnerMat.color.copy(this.currentAccentColor);
      this.padHoloInnerMat.opacity = 0.52 + Math.cos(elapsed * 2.6) * 0.09;
    }
    if (this.padHoloTicksMat) {
      this.padHoloTicksMat.color.copy(this.currentAccentColor);
      this.padHoloTicksMat.opacity = 0.62 + Math.sin(elapsed * 3.1) * 0.12;
    }
    if (this.padHoloRingGroup) {
      this.padHoloRingGroup.rotation.y = elapsed * 0.14;
    }
    if (this.hoveredTargetId !== 'LANDING_PAD' && this.padEmissiveMats.length > 0) {
      for (const m of this.padEmissiveMats) {
        m.emissive.copy(this.currentAccentColor);
        m.emissiveIntensity = 0.85 + Math.sin(elapsed * 2.0) * 0.08;
      }
    }

    // 1b. Smooth Stage-Synced BAY_WINDOW atmosphere transition (STG 1..5)
    const targetStageBlend = this.selectedStage === 2 ? 1.0 : 0.0;
    const targetStage3Blend = this.selectedStage === 3 ? 1.0 : 0.0;
    const targetStage4Blend = this.selectedStage === 4 ? 1.0 : 0.0;
    const targetStage5Blend = this.selectedStage === 5 ? 1.0 : 0.0;
    const stageRate = 1 - Math.exp(-dt * 2.4);
    this.stageBlend += (targetStageBlend - this.stageBlend) * stageRate;
    this.stage3Blend += (targetStage3Blend - this.stage3Blend) * stageRate;
    this.stage4Blend += (targetStage4Blend - this.stage4Blend) * stageRate;
    this.stage5Blend += (targetStage5Blend - this.stage5Blend) * stageRate;

    if (this.vistaAtmoMat) {
      this._tmpColorA.setHex(0x52dcff);
      this._tmpColorB.setHex(0xff7a2f);
      this.vistaAtmoMat.uniforms.uColor.value.copy(this._tmpColorA).lerp(this._tmpColorB, this.stageBlend);
      this._tmpColorB.setHex(0xff2e4d);
      this.vistaAtmoMat.uniforms.uColor.value.lerp(this._tmpColorB, this.stage3Blend);
      this._tmpColorB.setHex(0x66f2ff);
      this.vistaAtmoMat.uniforms.uColor.value.lerp(this._tmpColorB, this.stage4Blend);
      this._tmpColorB.setHex(0xffb830);
      this.vistaAtmoMat.uniforms.uColor.value.lerp(this._tmpColorB, this.stage5Blend);
    }
    if (this.windowLight) {
      this._tmpColorA.setHex(0x6ecbff);
      this._tmpColorB.setHex(0xc97bff);
      this.windowLight.color.copy(this._tmpColorA).lerp(this._tmpColorB, this.stageBlend);
      this._tmpColorB.setHex(0xff5566);
      this.windowLight.color.lerp(this._tmpColorB, this.stage3Blend);
      this._tmpColorB.setHex(0x7ae8ff);
      this.windowLight.color.lerp(this._tmpColorB, this.stage4Blend);
      this._tmpColorB.setHex(0x4be8b8);
      this.windowLight.color.lerp(this._tmpColorB, this.stage5Blend);
    }
    if (this.vistaStage2NebulaMat) {
      this.vistaStage2NebulaMat.opacity =
        this.stageBlend * (0.72 + Math.sin(elapsed * 0.55) * 0.06);
    }
    if (this.vistaStage3NebulaMat) {
      this.vistaStage3NebulaMat.opacity =
        this.stage3Blend * (0.78 + Math.sin(elapsed * 0.65) * 0.06);
    }
    if (this.vistaStage3HaloGroup) {
      const showHalo = this.stage3Blend > 0.02;
      this.vistaStage3HaloGroup.visible = showHalo;
      if (showHalo) {
        this.vistaStage3HaloGroup.rotation.y = elapsed * 0.28;
        this.vistaStage3HaloGroup.scale.setScalar(0.85 + this.stage3Blend * 0.15);
        for (const m of this.vistaStage3HaloGroup.userData.mats || []) {
          m.opacity = this.stage3Blend * m.userData.baseOpacity;
        }
      }
    }
    if (this.vistaStage4NebulaMat) {
      this.vistaStage4NebulaMat.opacity =
        this.stage4Blend * (0.76 + Math.sin(elapsed * 0.6) * 0.06);
    }
    if (this.vistaStage4CryoGroup) {
      const showCryo = this.stage4Blend > 0.02;
      this.vistaStage4CryoGroup.visible = showCryo;
      if (showCryo) {
        if (this.vistaStage4CryoGroup.userData.ring) {
          this.vistaStage4CryoGroup.userData.ring.rotation.z = elapsed * 0.14;
          this.vistaStage4CryoGroup.userData.ringMat.opacity = this.stage4Blend * 0.34;
        }
        for (const shard of this.vistaCryoShards) {
          shard.mesh.position.x += shard.vx * dt;
          if (shard.mesh.position.x > 40) shard.mesh.position.x = -40;
          if (shard.mesh.position.x < -40) shard.mesh.position.x = 40;
          shard.mesh.rotation.y += shard.ry * dt;
          shard.mesh.material.opacity = this.stage4Blend * shard.baseOpacity;
        }
      }
    }
    if (this.vistaStage5NebulaMat) {
      this.vistaStage5NebulaMat.opacity =
        this.stage5Blend * (0.78 + Math.sin(elapsed * 0.62) * 0.06);
    }
    if (this.vistaStage5DysonGroup) {
      const showDyson = this.stage5Blend > 0.02;
      this.vistaStage5DysonGroup.visible = showDyson;
      if (showDyson) {
        const ud = this.vistaStage5DysonGroup.userData;
        if (ud.ringA) ud.ringA.rotation.z = elapsed * 0.22;
        if (ud.ringB) ud.ringB.rotation.z = -elapsed * 0.30;
        if (ud.star) ud.star.rotation.y = elapsed * 0.55;
        for (const m of ud.mats || []) {
          m.opacity = this.stage5Blend * m.userData.baseOpacity;
        }
      }
    }
    if (this.vistaAsteroidGroup) {
      const showAst = this.stageBlend > 0.02;
      this.vistaAsteroidGroup.visible = showAst;
      if (showAst) {
        for (const a of this.vistaAsteroids) {
          a.mesh.position.x += a.vx * dt;
          if (a.mesh.position.x > 40) a.mesh.position.x = -40;
          if (a.mesh.position.x < -40) a.mesh.position.x = 40;
          a.mesh.rotation.x += a.rx * dt;
          a.mesh.rotation.y += a.ry * dt;
          a.mesh.material.opacity = this.stageBlend * a.baseOpacity;
        }
      }
    }

    // Slowly rotate deep space starfield, curved planet & nebula layers outside BAY_WINDOW
    if (this.vistaPlanet) this.vistaPlanet.rotation.y = elapsed * 0.018;
    if (this.vistaStars) this.vistaStars.rotation.z = elapsed * 0.003;
    for (let i = 0; i < this.vistaNebulas.length; i++) {
      const nb = this.vistaNebulas[i];
      nb.mesh.rotation.z = nb.baseRot + Math.sin(elapsed * nb.driftSpeed + i) * 0.035;
      nb.mesh.material.opacity =
        nb.baseOpacity *
        (1.0 - this.stageBlend * 0.38) *
        (0.9 + Math.sin(elapsed * 0.45 + i * 1.7) * 0.1);
    }

    // Update ambient floating dust motes inside the Hangar Bay
    this._updateAmbientDustMotes(dt, elapsed);

    // Subtle atmospheric dust shimmer in the Trophy Stand overhead volumetric spotlight cone
    if (this.trophyLightConeMat) {
      this.trophyLightConeMat.uniforms.uTime.value = elapsed;
    }

    // Animate unlocked 3D Stage 1 Victory Trophy on TROPHY_STAND
    if (this.stage1Trophy && this.stage1Trophy.group.visible) {
      const t = this.stage1Trophy;
      if (t.stage1Crest && t.stage1Crest.visible) {
        t.coreGroup.position.y = 0.72 + Math.sin(elapsed * 2.2) * 0.07;
        t.coreGroup.rotation.y = elapsed * 0.95;
        t.ringOuter.rotation.x = Math.PI * 0.35 + Math.sin(elapsed * 1.1) * 0.22;
        t.ringOuter.rotation.z = elapsed * 0.75;
        t.ringInner.rotation.y = -elapsed * 1.35;
        t.light.intensity = 4.2 + Math.sin(elapsed * 3.4) * 0.8;
      } else {
        t.light.intensity = 0;
      }
    }

    // Animate Stage 2 Violet-Orange Asteroid Core Crystal Trophy Accent
    if (this.stage2TrophyAccent && this.stage2TrophyAccent.group.visible) {
      const t2 = this.stage2TrophyAccent;
      const baseY = this.stage1TrophyUnlocked ? 1.38 : 0.82;
      t2.crystalGroup.position.y = baseY + Math.sin(elapsed * 2.6 + 1.0) * 0.05;
      t2.crystalGroup.rotation.y = -elapsed * 1.15;
      t2.haloRing.rotation.x = Math.PI * 0.38 - Math.sin(elapsed * 0.9) * 0.18;
      t2.haloRing.rotation.z = -elapsed * 0.65;
      t2.orangeArc.rotation.y = elapsed * 1.45;
      t2.orangeArc.rotation.x = Math.PI * 0.5 + Math.cos(elapsed * 1.2) * 0.22;
      t2.shardOrbit.rotation.y = elapsed * 0.85;
      t2.light.intensity = 3.5 + Math.sin(elapsed * 4.0) * 0.75;
    }

    // Animate Tier 3 Sovereign Crown Trophy (Crimson Singularity Core + Dual Gold Halo Rings)
    if (this.stage3TrophyCrown && this.stage3TrophyCrown.group.visible) {
      const t3 = this.stage3TrophyCrown;
      const baseY = t3.baseY ?? 2.00;
      t3.crownGroup.position.y = baseY + Math.sin(elapsed * 2.9 + 2.0) * 0.055;
      t3.coreMesh.rotation.y = elapsed * 1.25;
      t3.ringA.rotation.z = elapsed * 0.95;
      t3.ringA.rotation.x = Math.PI * 0.32 + Math.sin(elapsed * 1.2) * 0.16;
      t3.ringB.rotation.z = -elapsed * 1.15;
      t3.ringB.rotation.y = Math.PI * 0.28 + Math.cos(elapsed * 1.0) * 0.18;
      t3.prongsGroup.rotation.y = -elapsed * 0.72;
      t3.light.intensity = 3.8 + Math.sin(elapsed * 4.4) * 0.85;
    }

    // Animate Tier 4 Glacial Cryo Prism Trophy
    if (this.stage4TrophyCryo && this.stage4TrophyCryo.group.visible) {
      const t4 = this.stage4TrophyCryo;
      const baseY = t4.baseY ?? 2.52;
      t4.cryoGroup.position.y = baseY + Math.sin(elapsed * 3.1 + 3.0) * 0.05;
      t4.prismMesh.rotation.y = elapsed * 1.1;
      t4.frostRing.rotation.z = -elapsed * 1.2;
      t4.frostRing.rotation.x = Math.PI * 0.36 + Math.sin(elapsed * 1.3) * 0.16;
      t4.spiresGroup.rotation.y = elapsed * 0.82;
      t4.light.intensity = 4.0 + Math.sin(elapsed * 4.8) * 0.9;
    }

    // Animate Tier 5 Dyson Core Miniature Solar Star & Counter-Rotating Bronze-Gold Gyro Rings
    if (this.stage5TrophyDyson && this.stage5TrophyDyson.group.visible) {
      const t5 = this.stage5TrophyDyson;
      const baseY = t5.baseY ?? 3.00;
      t5.dysonGroup.position.y = baseY + Math.sin(elapsed * 3.3 + 4.0) * 0.05;
      t5.starMesh.rotation.y = elapsed * 1.4;
      t5.ringA.rotation.z = elapsed * 1.15;
      t5.ringA.rotation.x = Math.PI * 0.32 + Math.sin(elapsed * 1.1) * 0.18;
      t5.ringB.rotation.z = -elapsed * 1.35;
      t5.ringB.rotation.y = -Math.PI * 0.25 + Math.cos(elapsed * 0.95) * 0.18;
      t5.light.intensity = 4.5 + Math.sin(elapsed * 5.2) * 0.95;
    }

    // Animate Ship_Velocity Upgrade Pulse flash & rising energy ring
    if (this.upgradePulseTimer > 0) {
      this.upgradePulseTimer = Math.max(0, this.upgradePulseTimer - dt);
      const p = 1 - this.upgradePulseTimer / 0.72;
      const flash = Math.sin(p * Math.PI);

      if (this.upgradeRingMesh && this.upgradeRingMat) {
        this.upgradeRingMesh.visible = this.upgradePulseTimer > 0;
        this.upgradeRingMesh.scale.setScalar(0.35 + p * 1.45);
        this.upgradeRingMesh.position.y = 0.15 + p * 2.65;
        this.upgradeRingMat.opacity = (1 - p) * 0.92;
      }

      if (this.padAccentLight) {
        this.padAccentLight.intensity = 3.4 + flash * 10.5;
      }

      const pulseHex =
        this.activeShipId === 'TITAN'
          ? 0xff6b10
          : this.activeShipId === 'PHANTOM'
            ? 0xc84bff
            : 0x00e5ff;
      if (this.activeRealShip && this.activeRealShip.userData.materials) {
        for (const m of this.activeRealShip.userData.materials) {
          if (!m.emissive) continue;
          const baseInt = m.userData.baseEmissiveIntensity ?? 0;
          const baseHex = m.userData.baseEmissiveHex ?? 0x000000;
          if (this.upgradePulseTimer > 0) {
            if (baseInt > 0.2) {
              m.emissiveIntensity = baseInt + flash * 1.65;
            } else {
              m.emissive.setHex(pulseHex);
              m.emissiveIntensity = flash * 0.45;
            }
          } else {
            m.emissive.setHex(baseHex);
            m.emissiveIntensity = baseInt;
          }
        }
      }
    } else if (this.padAccentLight && this.padAccentLight.intensity > 3.45) {
      this.padAccentLight.intensity = 3.4;
    }

    // 2. Keep active ship firmly parked on LANDING_PAD at Y = 0.000 (smooth 360° turntable inertia)
    if (Math.abs(this.yawVelocity) > 0.001) {
      this.targetYawOffset += this.yawVelocity * dt * 0.18;
      this.yawVelocity *= Math.exp(-dt * 5.2);
    } else {
      this.yawVelocity = 0;
    }
    const yawLerp = 1 - Math.exp(-dt * 14.0);
    this.userYawOffset += (this.targetYawOffset - this.userYawOffset) * yawLerp;
    this.shipStageGroup.position.set(0, 0, 0);
    this.shipStageGroup.rotation.set(0, this.padShipRotY + this.userYawOffset, 0);

    // 3. Nano-Assembly progression (Nose -Z -> Tail +Z across active ship hull)
    if (this.isAssembling) {
      this.assemblyProgress = Math.min(100, this.assemblyProgress + (dt / this.assemblyDuration) * 100);
      if (onProgress) onProgress(this.assemblyProgress);

      this._setClipBoundsForProgress(this.assemblyProgress);

      if (this.assemblyProgress >= 78) {
        this.thrusterPower = (this.assemblyProgress - 78) / 22;
      }

      if (this.assemblyProgress >= 100) {
        this.isAssembling = false;
        this.isReady = true;
        this.thrusterPower = 1;
        if (this.activeHoloShip) this.activeHoloShip.visible = false;
        this._setScanVisualsActive(false);
        this._setClipBoundsForProgress(100);
      }
    } else if (this.isReady) {
      this._setClipBoundsForProgress(100);
      this.thrusterPower = 1;
    } else if (this.activeShipId === null && this.velocityHolo && this.velocityHolo.visible) {
      this._setClipBoundsForProgress(0);
    }

    if (this.activeRealShip && this.activeRealShip.visible) {
      this.activeRealShip.userData.thrusterFX.setIntensity(this.thrusterPower, elapsed);
    }

    // 4. Animate Nano-Scan Ring, Rigged Welding Arm, Sparks & Rigged Maintenance Drone
    if (this.scanRingGroup && this.scanRingGroup.visible) {
      this.scanRingGroup.rotation.z = elapsed * 2.3;
      if (this.scanSparks) this.scanSparks.rotation.z = -elapsed * 3.8;
    }

    this._updateWeldingArmRig(dt, elapsed);
    this._updateWeldSparks(dt, elapsed);
    this._updateMaintDroneRig(dt, elapsed);

    // 5. Locked Hologram shimmer
    if (this.phantomHolo && this.phantomHolo.visible && this.phantomHolo.userData.holoMaterials) {
      const m = this.phantomHolo.userData.holoMaterials;
      m.edge.opacity = 0.84 + Math.sin(elapsed * 9) * 0.07;
      m.fill.opacity = 0.12 + Math.sin(elapsed * 3.0) * 0.025;
    }
  }

  /**
   * Smoothly animates WELDING_ARM_RIG's 4-bone articulated hierarchy:
   * Bone_Base -> Bone_Joint_02 -> Bone_Joint_01 -> Torch_Tip
   */
  _updateWeldingArmRig(dt, elapsed) {
    if (!this.weldingArm) return;
    const { bones, restQuats, tipAnchor } = this.weldingArm;
    const active = this.isAssembling ? 1.0 : 0.0;

    // Smooth kinematic motion: gentle maintenance sweep in idle, energetic precision welding during assembly
    const sweepRate = this.isAssembling ? 2.4 : 0.65;
    const baseYaw = this.isAssembling
      ? (this.assemblyProgress / 100 - 0.5) * 0.52 + Math.sin(elapsed * 2.2) * 0.06
      : Math.sin(elapsed * sweepRate) * 0.22;

    const joint02Pitch =
      Math.sin(elapsed * (sweepRate * 1.15) + 0.6) * (0.09 + active * 0.09) + active * 0.10;
    const joint01Pitch =
      Math.cos(elapsed * (sweepRate * 1.45) + 1.1) * (0.12 + active * 0.12) - active * 0.08;
    const torchSweep = Math.sin(elapsed * (this.isAssembling ? 7.5 : 1.8)) * (0.08 + active * 0.08);

    const applyBoneDelta = (key, rx, ry, rz) => {
      const bone = bones[key];
      const rest = restQuats[key];
      if (!bone || !rest) return;
      this._tmpEuler.set(rx, ry, rz, 'XYZ');
      this._tmpQuat.setFromEuler(this._tmpEuler);
      bone.quaternion.copy(rest).multiply(this._tmpQuat);
    };

    // Bone_Base swivels turntable around local Y (bone axis up)
    applyBoneDelta('base', 0, baseYaw, 0);
    // Bone_Joint_02 & Bone_Joint_01 articulate in arm plane
    applyBoneDelta('joint02', joint02Pitch, 0, joint02Pitch * 0.35);
    applyBoneDelta('joint01', joint01Pitch * 0.6, 0, joint01Pitch);
    // Torch_Tip fine plasma welding aim
    applyBoneDelta('torchTip', torchSweep * 0.7, 0, torchSweep);

    // Update Torch_Tip glow intensity & plasma laser beam during Nano-Assembly
    if (this.torchGlowLight) {
      const flicker = 0.75 + Math.abs(Math.sin(elapsed * 34)) * 0.5;
      this.torchGlowLight.intensity = this.isAssembling ? 3.8 * flicker : 1.15 * flicker;
    }

    if (this.weldBeam && this.weldBeam.visible && this.scanRingGroup && tipAnchor) {
      tipAnchor.getWorldPosition(this._tmpTipWorld);
      const weldTarget = new THREE.Vector3(
        -1.2 + Math.sin(elapsed * 9.5) * 0.34,
        1.1 + Math.cos(elapsed * 12.0) * 0.26,
        0
      );
      this.scanRingGroup.localToWorld(weldTarget);

      const posAttr = this.weldBeam.geometry.attributes.position;
      posAttr.setXYZ(0, this._tmpTipWorld.x, this._tmpTipWorld.y, this._tmpTipWorld.z);
      posAttr.setXYZ(1, weldTarget.x, weldTarget.y, weldTarget.z);
      posAttr.needsUpdate = true;
    }
  }

  /**
   * Smoothly orbits MAINT_DRONE inside Hangar_Bay while animating its 3 bones independently:
   * Bone_Drone_Root -> (Claw_Arm_L, Claw_Arm_R)
   */
  _updateMaintDroneRig(dt, elapsed) {
    if (!this.maintDrone) return;
    const { pivot, bones, restQuats } = this.maintDrone;
    const lerp = 1 - Math.exp(-dt * 3.6);

    if (this.isAssembling) {
      // Hover closely beside right wing scanning the Nano-Assembly seam
      this._tmpDroneTarget.set(
        5.2 + Math.sin(elapsed * 1.4) * 0.45,
        2.85 + Math.sin(elapsed * 2.8) * 0.22,
        1.2 + Math.cos(elapsed * 1.2) * 0.85
      );
      pivot.position.lerp(this._tmpDroneTarget, lerp);
      if (this.droneScanCone) this.droneScanCone.visible = true;
    } else {
      // Smooth elliptical patrol orbit around Ship_Velocity well inside walls & below girders
      const angle = elapsed * 0.34 + 0.55;
      this._tmpDroneTarget.set(
        Math.cos(angle) * 6.3,
        3.15 + Math.sin(elapsed * 2.1) * 0.34,
        Math.sin(angle) * 4.5
      );
      pivot.position.lerp(this._tmpDroneTarget, lerp);
      if (this.droneScanCone) {
        this.droneScanCone.visible = Math.sin(elapsed * 0.55) > 0.72;
      }
    }

    // MAINT_DRONE native forward is +Z -> lookAt aims Optic Sensor directly at active ship core (0.74x scale)!
    const coreY = (this.activeShipStats?.coreY ?? SHIP_VELOCITY_STATS.coreY) * HANGAR_SHIP_SCALE;
    pivot.lookAt(0, coreY + 0.12, 0);

    // 1. Bone_Drone_Root subtle hover pitch/roll stabilization
    if (bones.root && restQuats.root) {
      this._tmpEuler.set(
        Math.sin(elapsed * 2.1) * 0.07,
        0,
        Math.cos(elapsed * 1.6) * 0.08,
        'XYZ'
      );
      this._tmpQuat.setFromEuler(this._tmpEuler);
      bones.root.quaternion.copy(restQuats.root).multiply(this._tmpQuat);
    }

    // 2. Claw_Arm_L independent articulation
    if (bones.clawL && restQuats.clawL) {
      const waveL = Math.sin(elapsed * (this.isAssembling ? 4.2 : 2.1)) * 0.24;
      const spreadL = Math.cos(elapsed * 1.7) * 0.10;
      this._tmpEuler.set(waveL, spreadL, waveL * 0.35, 'XYZ');
      this._tmpQuat.setFromEuler(this._tmpEuler);
      bones.clawL.quaternion.copy(restQuats.clawL).multiply(this._tmpQuat);
    }

    // 3. Claw_Arm_R independent articulation (out-of-phase from Claw_Arm_L!)
    if (bones.clawR && restQuats.clawR) {
      const waveR = Math.sin(elapsed * (this.isAssembling ? 4.2 : 2.1) + 1.45) * 0.24;
      const spreadR = Math.cos(elapsed * 1.7 + 1.1) * 0.10;
      this._tmpEuler.set(waveR, -spreadR, -waveR * 0.35, 'XYZ');
      this._tmpQuat.setFromEuler(this._tmpEuler);
      bones.clawR.quaternion.copy(restQuats.clawR).multiply(this._tmpQuat);
    }
  }

  _setClipBoundsForProgress(progress) {
    const stats = this.activeShipStats || SHIP_VELOCITY_STATS;
    const startZ = (stats.noseZ - 0.35) * HANGAR_SHIP_SCALE;
    const endZ = (stats.tailZ + 0.35) * HANGAR_SHIP_SCALE;
    const t = Math.max(0, Math.min(1, progress / 100));
    const localScanZ = THREE.MathUtils.lerp(startZ, endZ, t);

    this.shipStageGroup.updateMatrixWorld(true);

    this._tmpPoint.set(0, 0, localScanZ).applyMatrix4(this.shipStageGroup.matrixWorld);
    this._tmpNormal.set(0, 0, 1).transformDirection(this.shipStageGroup.matrixWorld).normalize();

    this.realClipPlane.setFromNormalAndCoplanarPoint(
      this._tmpNormal.clone().negate(),
      this._tmpPoint
    );
    this.holoClipPlane.setFromNormalAndCoplanarPoint(this._tmpNormal, this._tmpPoint);

    if (this.scanRingGroup) {
      this.scanRingGroup.position.set(0, stats.coreY * HANGAR_SHIP_SCALE, localScanZ);
      const scaleMult =
        (this.activeShipId === 'TITAN' ? 1.12 : this.activeShipId === 'PHANTOM' ? 1.04 : 1.0) *
        HANGAR_SHIP_SCALE;
      const profile = (0.58 + Math.sin(t * Math.PI) * 0.45) * scaleMult;
      this.scanRingGroup.scale.set(profile, profile * 0.45, 1);
    }
  }

  _setScanVisualsActive(active) {
    if (this.scanRingGroup) this.scanRingGroup.visible = active;
    if (this.weldBeam) this.weldBeam.visible = active;
    if (this.weldLight && !active) this.weldLight.intensity = 0;
  }

  _hideAllShipMeshes() {
    if (this.velocityReal) this.velocityReal.visible = false;
    if (this.velocityHolo) this.velocityHolo.visible = false;
    if (this.titanReal) this.titanReal.visible = false;
    if (this.titanHolo) this.titanHolo.visible = false;
    if (this.phantomReal) this.phantomReal.visible = false;
    if (this.phantomHolo) this.phantomHolo.visible = false;
  }

  _buildNanoScanEffect() {
    this.scanRingGroup = new THREE.Group();
    this.scanRingGroup.visible = false;

    const ringGeo = new THREE.TorusGeometry(4.8, 0.055, 10, 48);
    this.scanRingPrimaryMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scanRingGroup.add(new THREE.Mesh(ringGeo, this.scanRingPrimaryMat));

    const goldRingGeo = new THREE.TorusGeometry(5.05, 0.03, 8, 48);
    const goldRingMat = new THREE.MeshBasicMaterial({
      color: 0xffb300,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scanRingGroup.add(new THREE.Mesh(goldRingGeo, goldRingMat));

    const discGeo = new THREE.CircleGeometry(4.7, 40);
    this.scanDiscMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scanRingGroup.add(new THREE.Mesh(discGeo, this.scanDiscMat));

    const sparkCount = 72;
    const sparkPos = new Float32Array(sparkCount * 3);
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.6 + Math.random() * 3.1;
      sparkPos[i * 3] = Math.cos(a) * r;
      sparkPos[i * 3 + 1] = Math.sin(a) * r;
      sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0x70f5ff,
      size: 0.16,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scanSparks = new THREE.Points(sparkGeo, sparkMat);
    this.scanRingGroup.add(this.scanSparks);

    this.shipStageGroup.add(this.scanRingGroup);

    // Bright Plasma Welding Beam from WELDING_ARM_RIG Torch_Tip to active scan seam
    const beamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1, 0),
    ]);
    this.weldBeamMat = new THREE.LineBasicMaterial({
      color: 0x5ef4ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    this.weldBeam = new THREE.Line(beamGeo, this.weldBeamMat);
    this.weldBeam.visible = false;
    this.group.add(this.weldBeam);
  }

  /**
   * Warm orange-gold welding spark shower emitted from WELDING_ARM_RIG Torch_Tip
   * (and boosted dramatically onto the active Nano-Assembly seam!).
   */
  _buildWeldSparks() {
    const count = 84;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const warm1 = new THREE.Color(0xffb300);
    const warm2 = new THREE.Color(0xffe69b);
    const warm3 = new THREE.Color(0xff6b1a);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = -4.0;
      positions[i * 3 + 1] = 1.5;
      positions[i * 3 + 2] = -1.6;

      const c = i % 3 === 0 ? warm2 : i % 3 === 1 ? warm1 : warm3;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      this.weldSparkData.push({
        vel: new THREE.Vector3(),
        life: Math.random(),
        maxLife: 0.35 + Math.random() * 0.55,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.18,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.weldSparks = new THREE.Points(geo, mat);
    this.weldSparks.visible = true;
    this.group.add(this.weldSparks);

    // Dynamic flickering warm welding point light
    this.weldLight = new THREE.PointLight(0xff9824, 0, 12, 1.8);
    this.group.add(this.weldLight);
  }

  _updateWeldSparks(dt, elapsed) {
    if (!this.weldSparks || !this.weldingArm) return;

    // Emit from Torch_Tip in standby/ready (subtle sparks), or scan seam during assembly!
    this.weldingArm.tipAnchor.getWorldPosition(this._tmpTipWorld);
    const emitterOrigin = this._tmpTipWorld;

    if (this.isAssembling && this.scanRingGroup) {
      this.scanRingGroup.getWorldPosition(this._tmpScanWorld);
      if (this.weldLight) {
        this.weldLight.position.copy(this._tmpScanWorld).add(new THREE.Vector3(0, 0.5, 0));
        const flicker = 0.65 + Math.abs(Math.sin(elapsed * 47)) * 0.7 + Math.abs(Math.cos(elapsed * 83)) * 0.4;
        this.weldLight.intensity = 4.2 * flicker;
      }
      this.weldSparks.material.opacity = 0.95;
    } else {
      // Periodic subtle torch calibration sparks right at Torch_Tip
      const pulse = Math.sin(elapsed * 1.4) > 0.35 ? 1.0 : 0.0;
      if (this.weldLight) {
        this.weldLight.position.copy(emitterOrigin);
        this.weldLight.intensity = pulse * (1.2 + Math.abs(Math.sin(elapsed * 41)) * 0.8);
      }
      this.weldSparks.material.opacity = pulse > 0 ? 0.72 : 0.18;
    }

    const posAttr = this.weldSparks.geometry.attributes.position;
    const floorY = -0.18; // Hangar_Bay floor level

    for (let i = 0; i < this.weldSparkData.length; i++) {
      const s = this.weldSparkData[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.life = 0;
        s.maxLife = 0.26 + Math.random() * 0.48;

        const useScan = this.isAssembling && i % 2 === 0 && this.scanRingGroup;
        const src = useScan ? this._tmpScanWorld : emitterOrigin;
        const spread = useScan ? 1.4 : 0.12;

        posAttr.setXYZ(
          i,
          src.x + (Math.random() - 0.5) * spread,
          src.y + (Math.random() - 0.5) * (spread * 0.5),
          src.z + (Math.random() - 0.5) * spread
        );
        const speedScale = this.isAssembling ? 1.0 : 0.52;
        s.vel.set(
          ((Math.random() - 0.35) * 3.2) * speedScale,
          (0.8 + Math.random() * 2.2) * speedScale,
          ((Math.random() - 0.5) * 2.6) * speedScale
        );
      } else {
        s.vel.y -= 8.4 * dt;
        let nx = posAttr.getX(i) + s.vel.x * dt;
        let ny = posAttr.getY(i) + s.vel.y * dt;
        let nz = posAttr.getZ(i) + s.vel.z * dt;
        if (ny < floorY) {
          ny = floorY;
          s.vel.y *= -0.32;
          s.vel.x *= 0.68;
          s.vel.z *= 0.68;
        }
        posAttr.setXYZ(i, nx, ny, nz);
      }
    }
    posAttr.needsUpdate = true;
  }

  /**
   * Soft Volumetric Light Cone shining down from the ceiling lamp onto TROPHY_STAND
   * (AdditiveBlending + depthWrite: false + smooth vertical & Fresnel edge fade).
   */
  _buildTrophyVolumetricCone() {
    // Ceiling lamp lens sits at (+8.85, 8.22, -5.05), Trophy pedestal base at Y = -0.20..3.45
    const coneHeight = 7.15;
    const coneGeo = new THREE.CylinderGeometry(0.76, 1.92, coneHeight, 40, 1, true);

    this.trophyLightConeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorTop: { value: new THREE.Color(0xcff7ff) },
        uColorBot: { value: new THREE.Color(0x00e5ff) },
        uOpacity: { value: 0.24 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColorTop;
        uniform vec3 uColorBot;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          // Soft vertical falloff (bright near ceiling emitter, feathering smoothly toward floor)
          float topFade = smoothstep(1.0, 0.88, vUv.y);
          float verticalFade = pow(smoothstep(0.02, 0.92, vUv.y), 1.35) * topFade;

          // Soft volumetric Fresnel edge feathering so cone edges never look sharp
          float facing = abs(dot(normalize(vNormal), normalize(vViewDir)));
          float edgeFade = pow(facing, 1.75);

          // Subtle atmospheric light-shaft shimmer
          float rays = 0.88 + 0.12 * sin(vUv.x * 25.1327 + uTime * 0.65);

          vec3 col = mix(uColorBot, uColorTop, smoothstep(0.3, 1.0, vUv.y));
          float alpha = verticalFade * edgeFade * rays * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const coneMesh = new THREE.Mesh(coneGeo, this.trophyLightConeMat);
    coneMesh.name = 'Trophy_Volumetric_Light_Cone';
    coneMesh.position.set(8.85, 8.20 - coneHeight * 0.5, -5.05);
    coneMesh.renderOrder = 3;
    // Exclude cone from Raycaster so clicks still pass straight onto TROPHY_STAND!
    coneMesh.raycast = () => {};
    this.group.add(coneMesh);
  }

  /**
   * 3D Sci-Fi Metallic & Holographic Stage 1 Victory Trophy displayed on TROPHY_STAND
   * once the player defeats Boss_VoidHarbinger (stage1Cleared === true).
   */
  _buildStage1Trophy() {
    const group = new THREE.Group();
    group.name = 'Stage1_Victory_Trophy';
    // Centered directly inside the TROPHY_STAND spotlight at (+8.85, 2.25, -5.05)
    group.position.set(8.85, 2.25, -5.05);
    group.visible = this.stage1TrophyUnlocked;

    // 1. Machined Titanium & Gold Trophy Plinth Base
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x263140,
      metalness: 0.85,
      roughness: 0.26,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc845,
      emissive: 0xffb300,
      emissiveIntensity: 0.65,
      metalness: 0.92,
      roughness: 0.18,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.22, 8), plinthMat);
    base.position.y = 0.11;
    group.add(base);

    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 10, 24), goldMat);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.22;
    group.add(trimRing);

    // 2. Floating Rotating Golden-Cyan Victory Core (Void Harbinger Vanquisher Crest)
    const stage1Crest = new THREE.Group();
    stage1Crest.name = 'Stage1_Crest_Group';
    stage1Crest.visible = this.stage1TrophyUnlocked;

    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.78;

    const goldCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), goldMat);
    goldCore.scale.set(0.88, 1.32, 0.88);
    coreGroup.add(goldCore);

    const holoMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const holoShell = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), holoMat);
    holoShell.scale.set(0.92, 1.38, 0.92);
    coreGroup.add(holoShell);

    const ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.025, 10, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd266,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreGroup.add(ringOuter);

    const ringInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.02, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringInner.rotation.x = Math.PI * 0.5;
    coreGroup.add(ringInner);

    stage1Crest.add(coreGroup);

    const light = new THREE.PointLight(0xffcb55, 4.5, 6.5, 1.8);
    light.position.set(0, 0.9, 0);
    stage1Crest.add(light);

    group.add(stage1Crest);

    this.group.add(group);
    this.stage1Trophy = { group, stage1Crest, coreGroup, ringOuter, ringInner, light };
  }

  /**
   * 3D Stage 2 Trophy Upgrade on TROPHY_STAND — Violet-Orange Asteroid Core Crystal
   * & Dual Halo Rings unlocked when Boss_AsteroidCore is defeated (stage2Cleared === true).
   */
  _buildStage2TrophyAccent() {
    if (!this.stage1Trophy) return;

    const group = new THREE.Group();
    group.name = 'Stage2_AsteroidCore_Trophy_Accent';
    group.visible = this.stage2TrophyUnlocked;

    // Elevated Neon Violet Core Crystal + Industrial Orange Wireframe Cage
    const crystalGroup = new THREE.Group();
    crystalGroup.position.y = this.stage1TrophyUnlocked ? 1.46 : 0.84;

    const violetMat = new THREE.MeshStandardMaterial({
      color: 0xc84bff,
      emissive: 0xa626ff,
      emissiveIntensity: 0.95,
      metalness: 0.65,
      roughness: 0.16,
    });
    const orangeWireMat = new THREE.MeshBasicMaterial({
      color: 0xff7a1a,
      wireframe: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), violetMat);
    coreCrystal.scale.set(0.95, 1.38, 0.95);
    crystalGroup.add(coreCrystal);

    const cage = new THREE.Mesh(new THREE.OctahedronGeometry(0.37, 0), orangeWireMat);
    cage.scale.set(0.98, 1.42, 0.98);
    crystalGroup.add(cage);

    group.add(crystalGroup);

    // Outer tilted Violet-Orange Halo Ring around the display pedestal
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.028, 10, 36),
      new THREE.MeshBasicMaterial({
        color: 0xc84bff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    haloRing.position.y = 0.86;
    group.add(haloRing);

    const orangeArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.022, 8, 28, Math.PI * 1.45),
      new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    orangeArc.position.y = 0.86;
    group.add(orangeArc);

    // Flanking mini basalt ore shards orbiting slowly
    const shardOrbit = new THREE.Group();
    shardOrbit.position.y = 0.86;
    const basaltMat = new THREE.MeshStandardMaterial({
      color: 0x4b423c,
      roughness: 0.88,
      metalness: 0.14,
      flatShading: true,
    });
    for (const side of [-1, 1]) {
      const shard = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), basaltMat);
      shard.position.set(side * 0.72, side * 0.14, 0);
      shard.scale.set(1.2, 0.85, 0.9);
      shardOrbit.add(shard);
    }
    group.add(shardOrbit);

    const light = new THREE.PointLight(0xc84bff, 3.6, 6.2, 1.8);
    light.position.set(0, 1.45, 0);
    group.add(light);

    this.stage1Trophy.group.add(group);
    this.stage2TrophyAccent = { group, crystalGroup, haloRing, orangeArc, shardOrbit, light };
  }

  /**
   * 3D Tier 3 Sovereign Crown Trophy on TROPHY_STAND — Crimson Singularity Core +
   * Dual Crossed Solar Gold Halo Rings unlocked when Boss_NovaSovereign is defeated.
   */
  _buildStage3TrophyCrown() {
    if (!this.stage1Trophy) return;

    const group = new THREE.Group();
    group.name = 'Stage3_NovaSovereign_Trophy_Crown';
    group.visible = this.stage3TrophyUnlocked;

    const crownGroup = new THREE.Group();
    crownGroup.position.y = 2.00;

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff2e4d,
      emissive: 0xe61938,
      emissiveIntensity: 1.05,
      metalness: 0.45,
      roughness: 0.18,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), coreMat);
    crownGroup.add(coreMesh);

    const ringAMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.024, 8, 32), ringAMat);
    crownGroup.add(ringA);

    const ringBMat = new THREE.MeshBasicMaterial({
      color: 0xff2e4d,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.02, 8, 28), ringBMat);
    crownGroup.add(ringB);

    const prongsGroup = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xd99b26,
      emissiveIntensity: 0.55,
      metalness: 0.88,
      roughness: 0.22,
    });
    const prongGeo = new THREE.ConeGeometry(0.055, 0.34, 4);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const prong = new THREE.Mesh(prongGeo, goldMat);
      prong.position.set(Math.cos(ang) * 0.38, 0.16, Math.sin(ang) * 0.38);
      prong.rotation.z = -Math.cos(ang) * 0.42;
      prong.rotation.x = Math.sin(ang) * 0.42;
      prongsGroup.add(prong);
    }
    crownGroup.add(prongsGroup);
    group.add(crownGroup);

    const light = new THREE.PointLight(0xff3855, 3.8, 6.5, 1.8);
    light.position.set(0, 2.0, 0);
    group.add(light);

    this.stage1Trophy.group.add(group);
    this.stage3TrophyCrown = {
      group,
      crownGroup,
      coreMesh,
      ringA,
      ringB,
      prongsGroup,
      light,
      baseY: 2.0,
    };
  }

  /**
   * 3D Tier 4 Cryo Trophy on TROPHY_STAND — Glacial Diamond Prism, Counter-Rotating
   * Frost Ring & Arctic Ice Spires unlocked when Boss_CryoLeviathan is defeated.
   */
  _buildStage4TrophyCryo() {
    if (!this.stage1Trophy) return;

    const group = new THREE.Group();
    group.name = 'Stage4_CryoLeviathan_Trophy_Prism';
    group.visible = this.stage4TrophyUnlocked;

    const cryoGroup = new THREE.Group();
    cryoGroup.position.y = 2.52;

    const prismMat = new THREE.MeshStandardMaterial({
      color: 0x8ef4ff,
      emissive: 0x00c8ff,
      emissiveIntensity: 1.05,
      metalness: 0.42,
      roughness: 0.12,
      flatShading: true,
    });
    const prismMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), prismMat);
    prismMesh.scale.set(0.85, 1.48, 0.85);
    cryoGroup.add(prismMesh);

    const frostRingMat = new THREE.MeshBasicMaterial({
      color: 0x70efff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const frostRing = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.022, 8, 28), frostRingMat);
    cryoGroup.add(frostRing);

    const spiresGroup = new THREE.Group();
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xbaf6ff,
      emissive: 0x20a8ff,
      emissiveIntensity: 0.72,
      metalness: 0.55,
      roughness: 0.18,
      flatShading: true,
    });
    const spireGeo = new THREE.ConeGeometry(0.05, 0.36, 4);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const sp = new THREE.Mesh(spireGeo, spireMat);
      sp.position.set(Math.cos(ang) * 0.36, 0.14, Math.sin(ang) * 0.36);
      sp.rotation.z = -Math.cos(ang) * 0.36;
      sp.rotation.x = Math.sin(ang) * 0.36;
      spiresGroup.add(sp);
    }
    cryoGroup.add(spiresGroup);
    group.add(cryoGroup);

    const light = new THREE.PointLight(0x48e8ff, 4.0, 6.5, 1.8);
    light.position.set(0, 2.52, 0);
    group.add(light);

    this.stage1Trophy.group.add(group);
    this.stage4TrophyCryo = {
      group,
      cryoGroup,
      prismMesh,
      frostRing,
      spiresGroup,
      light,
      baseY: 2.52,
    };
  }

  /**
   * 3D Tier 5 Dyson Trophy on TROPHY_STAND — Miniature Molten Solar Star Core +
   * Dual Counter-Rotating Bronze-Gold Gyro Rings unlocked when Boss_DysonCore is defeated.
   */
  _buildStage5TrophyDyson() {
    if (!this.stage1Trophy) return;

    const group = new THREE.Group();
    group.name = 'Stage5_DysonCore_Trophy_Star';
    group.visible = this.stage5TrophyUnlocked;

    const dysonGroup = new THREE.Group();
    dysonGroup.position.y = 3.00;

    const starMat = new THREE.MeshStandardMaterial({
      color: 0xff9a18,
      emissive: 0xff7800,
      emissiveIntensity: 1.25,
      metalness: 0.25,
      roughness: 0.14,
      flatShading: true,
    });
    const starMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), starMat);
    dysonGroup.add(starMesh);

    const ringAMat = new THREE.MeshStandardMaterial({
      color: 0xd9a044,
      emissive: 0xffb830,
      emissiveIntensity: 0.55,
      metalness: 0.88,
      roughness: 0.22,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.032, 8, 28), ringAMat);
    dysonGroup.add(ringA);

    const ringBMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 28), ringBMat);
    dysonGroup.add(ringB);

    group.add(dysonGroup);

    const light = new THREE.PointLight(0xffa818, 4.5, 7.0, 1.8);
    light.position.set(0, 3.00, 0);
    group.add(light);

    this.stage1Trophy.group.add(group);
    this.stage5TrophyDyson = {
      group,
      dysonGroup,
      starMesh,
      ringA,
      ringB,
      light,
      baseY: 3.00,
    };
  }

  _buildUpgradePulseRing() {
    const geo = new THREE.TorusGeometry(3.45, 0.08, 12, 48);
    geo.rotateX(Math.PI / 2);
    this.upgradeRingMat = new THREE.MeshBasicMaterial({
      color: 0x48f4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.upgradeRingMesh = new THREE.Mesh(geo, this.upgradeRingMat);
    this.upgradeRingMesh.visible = false;
    this.upgradeRingMesh.raycast = () => {};
    this.shipStageGroup.add(this.upgradeRingMesh);
  }

  /**
   * Procedural soft multi-puff Nebula CanvasTexture for deep space behind BAY_WINDOW.
   */
  _createNebulaCloudTexture(stops, seedOffset = 0) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    // Deterministic pseudo-random helper so nebula composition always looks balanced
    let s = 1337 + seedOffset * 97;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    // Soft overlapping organic cosmic cloud puffs concentrated along a gentle diagonal ribbon
    for (let i = 0; i < 34; i++) {
      const t = rand();
      const cx = 75 + t * 360 + (rand() - 0.5) * 90;
      const cy = 370 - t * 230 + (rand() - 0.5) * 115;
      const r = 65 + rand() * 135;

      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      const stop = stops[i % stops.length];
      grad.addColorStop(0.0, stop.inner);
      grad.addColorStop(0.45, stop.mid);
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine luminous star-dust cluster sparkles embedded inside the nebula band
    for (let i = 0; i < 95; i++) {
      const t = rand();
      const sx = 85 + t * 340 + (rand() - 0.5) * 120;
      const sy = 360 - t * 220 + (rand() - 0.5) * 120;
      const sr = 0.7 + rand() * 1.6;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(180, 245, 255, 0.75)' : 'rgba(220, 200, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Deep Space Starfield + Multi-Layer Cosmic Nebula + Curved Planet Horizon directly outside BAY_WINDOW (Z < -9m).
   * Renders cleanly through Hangar_Bay's transparent Mat_Bay_Glass pane!
   */
  _buildPanoramicSpaceVista() {
    const vistaGroup = new THREE.Group();
    vistaGroup.name = 'Hangar_Space_Vista';
    vistaGroup.position.set(0, 0, -28);

    // 1. Rich Multi-Layer Cosmic Nebula Clouds (Deep Blue / Cosmic Violet / Luminous Cyan wisps)
    const nebulaLayers = [
      {
        pos: [-3.5, 5.5, -24],
        scale: [46, 26],
        rot: 0.08,
        opacity: 0.85,
        driftSpeed: 0.08,
        seed: 1,
        stops: [
          { inner: 'rgba(22, 68, 165, 0.36)', mid: 'rgba(12, 34, 96, 0.16)' },
          { inner: 'rgba(58, 34, 132, 0.30)', mid: 'rgba(28, 16, 74, 0.12)' },
        ],
      },
      {
        pos: [2.5, 4.2, -21],
        scale: [38, 22],
        rot: -0.06,
        opacity: 0.78,
        driftSpeed: -0.06,
        seed: 2,
        stops: [
          { inner: 'rgba(116, 56, 178, 0.32)', mid: 'rgba(54, 24, 108, 0.12)' },
          { inner: 'rgba(18, 128, 198, 0.28)', mid: 'rgba(10, 58, 122, 0.11)' },
        ],
      },
      {
        pos: [-0.5, 4.8, -18],
        scale: [32, 16],
        rot: 0.04,
        opacity: 0.68,
        driftSpeed: 0.11,
        seed: 3,
        stops: [
          { inner: 'rgba(0, 210, 255, 0.26)', mid: 'rgba(16, 110, 190, 0.10)' },
          { inner: 'rgba(165, 228, 255, 0.22)', mid: 'rgba(65, 118, 210, 0.08)' },
        ],
      },
    ];

    this.vistaNebulas = [];
    for (const cfg of nebulaLayers) {
      const tex = this._createNebulaCloudTexture(cfg.stops, cfg.seed);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cfg.scale[0], cfg.scale[1]), mat);
      mesh.position.set(...cfg.pos);
      mesh.rotation.z = cfg.rot;
      vistaGroup.add(mesh);
      this.vistaNebulas.push({
        mesh,
        baseRot: cfg.rot,
        baseOpacity: cfg.opacity,
        driftSpeed: cfg.driftSpeed,
      });
    }

    // 2. Crisp Starfield Layer
    const starCount = 780;
    const pos = new Float32Array(starCount * 3);
    const col = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 86;
      pos[i * 3 + 1] = -8 + Math.random() * 48;
      pos[i * 3 + 2] = -17 - Math.random() * 38;

      const tint = Math.random();
      col[i * 3] = tint > 0.78 ? 1.0 : tint > 0.55 ? 0.86 : 0.72;
      col[i * 3 + 1] = tint > 0.78 ? 0.92 : tint > 0.55 ? 0.84 : 0.92;
      col[i * 3 + 2] = 1.0;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    this.vistaStars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 0.44,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        fog: false,
      })
    );
    vistaGroup.add(this.vistaStars);

    // 3. Curved Illuminated Planet Horizon visible on lower-right outside BAY_WINDOW
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 512;
    pCanvas.height = 256;
    const pctx = pCanvas.getContext('2d');
    const grad = pctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#103566');
    grad.addColorStop(0.45, '#1b5a99');
    grad.addColorStop(0.8, '#0b274b');
    grad.addColorStop(1, '#041225');
    pctx.fillStyle = grad;
    pctx.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 45; i++) {
      pctx.fillStyle = `rgba(185, 232, 255, ${0.08 + Math.random() * 0.16})`;
      pctx.beginPath();
      pctx.ellipse(
        Math.random() * 512,
        Math.random() * 256,
        50 + Math.random() * 140,
        5 + Math.random() * 14,
        0.08,
        0,
        Math.PI * 2
      );
      pctx.fill();
    }

    const planetGroup = new THREE.Group();
    planetGroup.position.set(13, -22.5, -24);

    const pGeo = new THREE.SphereGeometry(26.5, 48, 36);
    const pMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(pCanvas),
      fog: false,
    });
    this.vistaPlanet = new THREE.Mesh(pGeo, pMat);
    planetGroup.add(this.vistaPlanet);

    // Crisp luminous atmospheric limb arc (shifts Cyan-Teal STG 1 <-> Molten Orange-Violet STG 2)
    const atmoGeo = new THREE.SphereGeometry(27.7, 48, 36);
    this.vistaAtmoMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x52dcff) } },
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
          float rim = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 3.4);
          gl_FragColor = vec4(uColor, rim * 0.92);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    planetGroup.add(new THREE.Mesh(atmoGeo, this.vistaAtmoMat));

    vistaGroup.add(planetGroup);

    // 4. Stage 2 Violet-Amber Nebula Overlay (fades in smoothly when STG 2: ASTEROID selected)
    const stg2Tex = this._createNebulaCloudTexture(
      [
        { inner: 'rgba(182, 58, 255, 0.36)', mid: 'rgba(92, 24, 138, 0.16)' },
        { inner: 'rgba(255, 118, 34, 0.30)', mid: 'rgba(130, 44, 18, 0.12)' },
      ],
      9
    );
    this.vistaStage2NebulaMat = new THREE.MeshBasicMaterial({
      map: stg2Tex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const stg2NebMesh = new THREE.Mesh(new THREE.PlaneGeometry(52, 28), this.vistaStage2NebulaMat);
    stg2NebMesh.position.set(0.5, 4.8, -19.5);
    stg2NebMesh.rotation.z = -0.05;
    vistaGroup.add(stg2NebMesh);

    // 5. Stage 2 Low-Poly Drifting Asteroid Silhouettes outside BAY_WINDOW (14 rocks, zero shadows)
    this.vistaAsteroidGroup = new THREE.Group();
    this.vistaAsteroidGroup.name = 'Vista_Stage2_Asteroids';
    this.vistaAsteroidGroup.visible = false;
    this.vistaAsteroids = [];

    const astGeo = new THREE.DodecahedronGeometry(1.0, 0);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x5c4138 : i % 3 === 1 ? 0x3f324d : 0x4b423c,
        emissive: i % 4 === 0 ? 0x3c1608 : 0x160a24,
        emissiveIntensity: 0.45,
        roughness: 0.88,
        metalness: 0.12,
        flatShading: true,
        transparent: true,
        opacity: 0.0,
        fog: false,
      });
      const mesh = new THREE.Mesh(astGeo, mat);
      const scale = 0.75 + Math.random() * 1.95;
      mesh.scale.set(
        scale * (0.85 + Math.random() * 0.45),
        scale * (0.7 + Math.random() * 0.4),
        scale * (0.8 + Math.random() * 0.4)
      );
      mesh.position.set(
        (Math.random() - 0.5) * 76,
        -1.5 + Math.random() * 14.5,
        -10 - Math.random() * 14
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      mesh.raycast = () => {};
      this.vistaAsteroidGroup.add(mesh);
      this.vistaAsteroids.push({
        mesh,
        vx: (i % 2 === 0 ? 1 : -1) * (0.55 + Math.random() * 1.15),
        rx: (Math.random() - 0.5) * 0.35,
        ry: (Math.random() - 0.5) * 0.42,
        baseOpacity: 0.88,
      });
    }
    vistaGroup.add(this.vistaAsteroidGroup);

    // 6. Stage 3 Crimson-Gold Nova Core Nebula + Distant Singularity Halo Citadel Silhouette
    const stg3Tex = this._createNebulaCloudTexture(
      [
        { inner: 'rgba(255, 46, 77, 0.38)', mid: 'rgba(130, 18, 42, 0.16)' },
        { inner: 'rgba(255, 209, 102, 0.28)', mid: 'rgba(155, 86, 22, 0.12)' },
      ],
      17
    );
    this.vistaStage3NebulaMat = new THREE.MeshBasicMaterial({
      map: stg3Tex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const stg3NebMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, 30), this.vistaStage3NebulaMat);
    stg3NebMesh.position.set(-0.8, 5.0, -19.2);
    stg3NebMesh.rotation.z = 0.05;
    vistaGroup.add(stg3NebMesh);

    const haloGroup = new THREE.Group();
    haloGroup.name = 'Vista_Stage3_Singularity_Halo';
    haloGroup.position.set(0, 5.5, -18);
    haloGroup.visible = false;
    const haloCoreMat = new THREE.MeshBasicMaterial({
      color: 0xff2e4d,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    haloCoreMat.userData.baseOpacity = 0.78;
    const haloCoreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 0), haloCoreMat);
    haloCoreMesh.raycast = () => {};
    haloGroup.add(haloCoreMesh);

    const haloRing1Mat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    haloRing1Mat.userData.baseOpacity = 0.72;
    const haloRing1 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.11, 8, 36), haloRing1Mat);
    haloRing1.rotation.set(Math.PI * 0.34, Math.PI * 0.18, 0);
    haloRing1.raycast = () => {};
    haloGroup.add(haloRing1);

    const haloRing2Mat = new THREE.MeshBasicMaterial({
      color: 0xff2e4d,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    haloRing2Mat.userData.baseOpacity = 0.68;
    const haloRing2 = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.09, 8, 32), haloRing2Mat);
    haloRing2.rotation.set(-Math.PI * 0.36, -Math.PI * 0.22, 0.4);
    haloRing2.raycast = () => {};
    haloGroup.add(haloRing2);

    haloGroup.userData.mats = [haloCoreMat, haloRing1Mat, haloRing2Mat];
    this.vistaStage3HaloGroup = haloGroup;
    vistaGroup.add(haloGroup);

    // 7. Stage 4 Glacial Cyan Cryo Orbit Vista (ice nebula + tilted glacial ring + 12 faceted crystal shards)
    const stg4Tex = this._createNebulaCloudTexture(
      [
        { inner: 'rgba(56, 212, 255, 0.38)', mid: 'rgba(18, 92, 168, 0.16)' },
        { inner: 'rgba(184, 244, 255, 0.28)', mid: 'rgba(42, 142, 212, 0.12)' },
      ],
      29
    );
    this.vistaStage4NebulaMat = new THREE.MeshBasicMaterial({
      map: stg4Tex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const stg4NebMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, 30), this.vistaStage4NebulaMat);
    stg4NebMesh.position.set(0.4, 4.9, -19.0);
    stg4NebMesh.rotation.z = -0.04;
    vistaGroup.add(stg4NebMesh);

    const cryoGroup = new THREE.Group();
    cryoGroup.name = 'Vista_Stage4_Cryo_Orbit';
    cryoGroup.visible = false;
    const cryoRingMat = new THREE.MeshBasicMaterial({
      color: 0x7ce8ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const cryoRing = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.42, 8, 48), cryoRingMat);
    cryoRing.position.set(-1.5, 5.4, -18.0);
    cryoRing.rotation.set(Math.PI * 0.40, -0.25, 0.2);
    cryoRing.raycast = () => {};
    cryoGroup.add(cryoRing);
    cryoGroup.userData = { ring: cryoRing, ringMat: cryoRingMat };

    this.vistaCryoShards = [];
    const cryoShardGeo = new THREE.OctahedronGeometry(0.95, 0);
    for (let i = 0; i < 12; i++) {
      const sMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x62dcff : 0xbaf6ff,
        emissive: 0x0e6ea8,
        emissiveIntensity: 0.65,
        roughness: 0.22,
        metalness: 0.22,
        flatShading: true,
        transparent: true,
        opacity: 0.0,
        fog: false,
      });
      const sm = new THREE.Mesh(cryoShardGeo, sMat);
      const sc = 0.65 + (i % 4) * 0.42;
      sm.scale.set(sc * 0.8, sc * 1.45, sc * 0.72);
      sm.position.set(
        (Math.random() - 0.5) * 74,
        -0.5 + Math.random() * 14,
        -10 - Math.random() * 14
      );
      sm.rotation.set(i * 0.6, i * 1.2, i * 0.5);
      sm.raycast = () => {};
      cryoGroup.add(sm);
      this.vistaCryoShards.push({
        mesh: sm,
        vx: (i % 2 === 0 ? 1 : -1) * (0.55 + Math.random() * 1.05),
        ry: (Math.random() - 0.5) * 0.5,
        baseOpacity: 0.9,
      });
    }
    this.vistaStage4CryoGroup = cryoGroup;
    vistaGroup.add(cryoGroup);

    // 8. Stage 5 Dyson Reactor Vista (emerald sea-teal + warm solar amber nebula + rotating Dyson rings & miniature star)
    const stg5Tex = this._createNebulaCloudTexture(
      [
        { inner: 'rgba(28, 178, 146, 0.36)', mid: 'rgba(12, 74, 62, 0.16)' },
        { inner: 'rgba(255, 172, 46, 0.30)', mid: 'rgba(145, 78, 18, 0.12)' },
      ],
      41
    );
    this.vistaStage5NebulaMat = new THREE.MeshBasicMaterial({
      map: stg5Tex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const stg5NebMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, 30), this.vistaStage5NebulaMat);
    stg5NebMesh.position.set(-0.4, 5.0, -18.8);
    stg5NebMesh.rotation.z = 0.03;
    vistaGroup.add(stg5NebMesh);

    const dysonVistaGroup = new THREE.Group();
    dysonVistaGroup.name = 'Vista_Stage5_Dyson_Reactor';
    dysonVistaGroup.position.set(0.5, 5.6, -18.5);
    dysonVistaGroup.visible = false;

    const dStarMat = new THREE.MeshBasicMaterial({
      color: 0xffa818,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    dStarMat.userData.baseOpacity = 0.85;
    const dStar = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), dStarMat);
    dStar.raycast = () => {};
    dysonVistaGroup.add(dStar);

    const dRingAMat = new THREE.MeshBasicMaterial({
      color: 0xd9a044,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    dRingAMat.userData.baseOpacity = 0.72;
    const dRingA = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.18, 8, 40), dRingAMat);
    dRingA.rotation.set(Math.PI * 0.34, Math.PI * 0.18, 0);
    dRingA.raycast = () => {};
    dysonVistaGroup.add(dRingA);

    const dRingBMat = new THREE.MeshBasicMaterial({
      color: 0x2ee8a5,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    dRingBMat.userData.baseOpacity = 0.62;
    const dRingB = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.11, 8, 36), dRingBMat);
    dRingB.rotation.set(-Math.PI * 0.38, -Math.PI * 0.22, 0.4);
    dRingB.raycast = () => {};
    dysonVistaGroup.add(dRingB);

    dysonVistaGroup.userData = {
      star: dStar,
      ringA: dRingA,
      ringB: dRingB,
      mats: [dStarMat, dRingAMat, dRingBMat],
    };
    this.vistaStage5DysonGroup = dysonVistaGroup;
    vistaGroup.add(dysonVistaGroup);

    this.group.add(vistaGroup);
  }

  /**
   * Ship-Reactive holographic guide rings & cardinal ticks seated flush on LANDING_PAD (Y = 0.025m).
   * All meshes disable raycast so clicks pass directly through to LANDING_PAD.
   */
  _buildPadHoloRing() {
    const group = new THREE.Group();
    group.name = 'Pad_Holo_Ring_FX';
    group.position.set(0, 0.025, 0);

    this.padHoloOuterMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.95, 0.032, 8, 64),
      this.padHoloOuterMat
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.raycast = () => {};
    group.add(outerRing);

    this.padHoloInnerMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.25, 0.022, 8, 64),
      this.padHoloInnerMat
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.raycast = () => {};
    group.add(innerRing);

    // 4 cardinal runway guide ticks (N/S/E/W)
    this.padHoloTicksMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tickGeo = new THREE.PlaneGeometry(0.16, 0.62);
    tickGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const ang = (Math.PI * 0.5) * i;
      const tick = new THREE.Mesh(tickGeo, this.padHoloTicksMat);
      tick.position.set(Math.sin(ang) * 3.60, 0.005, Math.cos(ang) * 3.60);
      tick.rotation.y = ang;
      tick.raycast = () => {};
      group.add(tick);
    }

    this.padHoloRingGroup = group;
    this.group.add(group);
  }

  /**
   * Low-Poly PBR Storytelling Props tucked cleanly along Hangar perimeter walls
   * (Tool Cabinets/Consoles, Parts Racks, Energy Crates, Pad Safety Bollards).
   * Floor Y = -0.200m; all meshes disable raycast & castShadow for mobile performance.
   */
  _buildHangarStoryProps() {
    const propsGroup = new THREE.Group();
    propsGroup.name = 'Hangar_Story_Props';
    const floorY = -0.20;

    const slateMat = new THREE.MeshStandardMaterial({
      color: 0x2a3342,
      metalness: 0.58,
      roughness: 0.44,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x1b222e,
      metalness: 0.68,
      roughness: 0.48,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x131820,
      metalness: 0.55,
      roughness: 0.58,
    });
    const cyanLedMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const amberLedMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
    const amberPaintMat = new THREE.MeshStandardMaterial({
      color: 0xd96818,
      metalness: 0.35,
      roughness: 0.42,
    });

    const disableRaycast = (obj) => {
      obj.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = false;
          c.receiveShadow = false;
          c.raycast = () => {};
        }
      });
    };

    const makeBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      return m;
    };

    // 1. Tool Cabinets & Diagnostic Consoles
    const buildConsole = (x, z, rotY, ledMat) => {
      const g = new THREE.Group();
      g.position.set(x, floorY, z);
      g.rotation.y = rotY;
      // Base cabinet body
      g.add(makeBox(1.55, 1.05, 0.72, gunmetalMat, 0, 0.525, 0));
      // Drawer faces
      for (let d = 0; d < 3; d++) {
        g.add(makeBox(0.66, 0.22, 0.04, slateMat, -0.36, 0.24 + d * 0.28, 0.36));
        g.add(makeBox(0.66, 0.22, 0.04, slateMat, 0.36, 0.24 + d * 0.28, 0.36));
      }
      // Angled diagnostic console head + glowing monitor screen
      g.add(makeBox(1.38, 0.52, 0.42, slateMat, 0, 1.24, -0.06, -0.22));
      g.add(makeBox(1.12, 0.34, 0.04, darkMetalMat, 0, 1.26, 0.14, -0.22));
      g.add(makeBox(0.98, 0.24, 0.03, ledMat, 0, 1.26, 0.16, -0.22));
      // Tiny status LED pips
      for (let i = 0; i < 4; i++) {
        g.add(makeBox(0.06, 0.06, 0.03, i === 3 ? amberLedMat : cyanLedMat, -0.45 + i * 0.12, 0.96, 0.37));
      }
      disableRaycast(g);
      propsGroup.add(g);
    };

    buildConsole(-10.55, 1.4, Math.PI / 2, cyanLedMat);
    buildConsole(-10.55, 3.6, Math.PI / 2, amberLedMat);
    buildConsole(10.45, 1.2, -Math.PI / 2, cyanLedMat);

    // 2. Upgrade Parts Racks / Shelving Units (spare thrusters, armor plates, missile crates)
    const buildPartsRack = (x, z, rotY) => {
      const g = new THREE.Group();
      g.position.set(x, floorY, z);
      g.rotation.y = rotY;
      const rw = 2.6;
      const rd = 0.85;
      const rh = 2.55;
      // 4 corner uprights
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          g.add(makeBox(0.09, rh, 0.09, darkMetalMat, sx * (rw * 0.5 - 0.05), rh * 0.5, sz * (rd * 0.5 - 0.05)));
        }
      }
      // 3 shelf decks
      const shelfYs = [0.22, 1.05, 1.88];
      for (const sy of shelfYs) {
        g.add(makeBox(rw, 0.08, rd, slateMat, 0, sy, 0));
      }
      // Lower shelf: ammo & missile crates with amber hazard stripe
      g.add(makeBox(0.86, 0.52, 0.62, gunmetalMat, -0.68, 0.52, 0));
      g.add(makeBox(0.72, 0.10, 0.64, amberPaintMat, -0.68, 0.62, 0));
      g.add(makeBox(0.92, 0.44, 0.58, gunmetalMat, 0.56, 0.48, 0));
      g.add(makeBox(0.78, 0.08, 0.60, cyanLedMat, 0.56, 0.58, 0));
      // Middle shelf: spare thruster nozzle cylinders
      const nozGeo = new THREE.CylinderGeometry(0.18, 0.25, 0.52, 10);
      for (let i = 0; i < 3; i++) {
        const noz = new THREE.Mesh(nozGeo, gunmetalMat);
        noz.position.set(-0.78 + i * 0.56, 1.35, 0);
        g.add(noz);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 8), i === 1 ? amberLedMat : cyanLedMat);
        core.position.set(-0.78 + i * 0.56, 1.60, 0);
        g.add(core);
      }
      // Stacked armor plate slabs on right half of middle shelf
      g.add(makeBox(0.58, 0.12, 0.60, slateMat, 0.85, 1.16, 0));
      g.add(makeBox(0.54, 0.12, 0.56, gunmetalMat, 0.85, 1.30, 0));
      // Upper shelf: diagnostic energy cells
      g.add(makeBox(0.68, 0.36, 0.52, darkMetalMat, -0.62, 2.10, 0));
      g.add(makeBox(0.56, 0.07, 0.54, cyanLedMat, -0.62, 2.18, 0));
      g.add(makeBox(0.68, 0.36, 0.52, darkMetalMat, 0.48, 2.10, 0));
      g.add(makeBox(0.56, 0.07, 0.54, amberLedMat, 0.48, 2.18, 0));
      disableRaycast(g);
      propsGroup.add(g);
    };

    buildPartsRack(-10.35, -4.2, Math.PI / 2);
    buildPartsRack(10.35, 3.9, -Math.PI / 2);

    // 3. Clustered Energy Crates along perimeter bays
    const buildCrateCluster = (x, z, rotY) => {
      const g = new THREE.Group();
      g.position.set(x, floorY, z);
      g.rotation.y = rotY;
      // Large base crate
      g.add(makeBox(1.12, 0.68, 0.86, gunmetalMat, -0.25, 0.34, 0));
      g.add(makeBox(0.92, 0.09, 0.88, cyanLedMat, -0.25, 0.52, 0));
      // Secondary angled crate
      g.add(makeBox(0.76, 0.52, 0.66, slateMat, 0.72, 0.26, 0.18, 0, -0.28, 0));
      g.add(makeBox(0.60, 0.08, 0.68, amberLedMat, 0.72, 0.38, 0.18, 0, -0.28, 0));
      // Top mini battery pack
      g.add(makeBox(0.54, 0.34, 0.48, darkMetalMat, -0.28, 0.85, -0.04, 0, 0.15, 0));
      g.add(makeBox(0.42, 0.06, 0.50, amberPaintMat, -0.28, 0.89, -0.04, 0, 0.15, 0));
      disableRaycast(g);
      propsGroup.add(g);
    };

    buildCrateCluster(-8.8, -6.8, 0.45);
    buildCrateCluster(9.2, 6.4, -2.35);
    buildCrateCluster(-4.2, 7.1, 3.02);

    // 4. Pad Safety Bollards (InstancedMesh — 8 bollards at r=5.35m, keeping front-left camera & welding arm clear)
    const bollardAngles = [
      Math.PI * 0.12,
      Math.PI * 0.32,
      Math.PI * 0.55,
      Math.PI * 0.82,
      Math.PI * 1.15,
      Math.PI * 1.42,
      Math.PI * 1.65,
      Math.PI * 1.88,
    ];
    const bRadius = 5.35;
    const bollardBodyGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.68, 8);
    const bollardBandGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.11, 8);
    const bollardBodies = new THREE.InstancedMesh(bollardBodyGeo, gunmetalMat, bollardAngles.length);
    const bollardBands = new THREE.InstancedMesh(bollardBandGeo, amberLedMat, bollardAngles.length);
    bollardBodies.raycast = () => {};
    bollardBands.raycast = () => {};

    const dummy = new THREE.Object3D();
    bollardAngles.forEach((ang, idx) => {
      const bx = Math.sin(ang) * bRadius;
      const bz = Math.cos(ang) * bRadius;
      dummy.position.set(bx, floorY + 0.34, bz);
      dummy.rotation.set(0, ang, 0);
      dummy.updateMatrix();
      bollardBodies.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(bx, floorY + 0.56, bz);
      dummy.updateMatrix();
      bollardBands.setMatrixAt(idx, dummy.matrix);
    });
    bollardBodies.instanceMatrix.needsUpdate = true;
    bollardBands.instanceMatrix.needsUpdate = true;
    propsGroup.add(bollardBodies, bollardBands);

    this.group.add(propsGroup);
  }

  /**
   * Lightweight Ambient Dust Motes drifting lazily inside the Hangar Bay (single draw call).
   */
  _buildAmbientDustMotes() {
    const count = 140;
    const pos = new Float32Array(count * 3);
    this.dustVelocities = [];

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 20.4;
      pos[i * 3 + 1] = 0.35 + Math.random() * 6.85;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 14.4;
      this.dustVelocities.push({
        vx: (Math.random() - 0.5) * 0.14,
        vy: 0.04 + Math.random() * 0.12,
        vz: (Math.random() - 0.5) * 0.12,
        phase: Math.random() * Math.PI * 2,
      });
    }

    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0.0, 'rgba(220, 244, 255, 1.0)');
    grad.addColorStop(0.4, 'rgba(175, 224, 255, 0.55)');
    grad.addColorStop(1.0, 'rgba(175, 224, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.13,
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.dustMotes = new THREE.Points(geo, mat);
    this.dustMotes.name = 'Hangar_Ambient_Dust_Motes';
    this.dustMotes.raycast = () => {};
    this.group.add(this.dustMotes);
  }

  _updateAmbientDustMotes(dt, elapsed) {
    if (!this.dustMotes) return;
    const posAttr = this.dustMotes.geometry.attributes.position;
    for (let i = 0; i < this.dustVelocities.length; i++) {
      const d = this.dustVelocities[i];
      let x = posAttr.getX(i) + (d.vx + Math.sin(elapsed * 0.35 + d.phase) * 0.05) * dt;
      let y = posAttr.getY(i) + d.vy * dt;
      let z = posAttr.getZ(i) + (d.vz + Math.cos(elapsed * 0.28 + d.phase) * 0.04) * dt;
      if (y > 7.2) y = 0.35;
      if (x > 10.2) x = -10.2;
      else if (x < -10.2) x = 10.2;
      if (z > 7.2) z = -7.2;
      else if (z < -7.2) z = 7.2;
      posAttr.setXYZ(i, x, y, z);
    }
    posAttr.needsUpdate = true;
  }

  /**
   * Calibrated Cool-vs-Warm interior PBR studio lighting tailored for Hangar_Bay (24m x 18m x 9.5m).
   * Balances crisp #00E5FF cyan architectural light against rich #FFB300 Safety Amber pools.
   */
  _buildLighting() {
    // Soft cool hemisphere fill inside the dark steel bay
    const hemi = new THREE.HemisphereLight(0x98ceff, 0x141b26, 0.72);
    this.group.add(hemi);

    // Main overhead hangar bay directional key light
    const keyLight = new THREE.DirectionalLight(0xe6f2ff, 1.45);
    keyLight.position.set(6, 8.2, 5.5);
    this.group.add(keyLight);

    // Cool stellar backlight streaming through BAY_WINDOW (-Z) — Stage-Reactive!
    this.windowLight = new THREE.DirectionalLight(0x6ecbff, 1.05);
    this.windowLight.position.set(-2, 5.5, -12);
    this.group.add(this.windowLight);

    // Restrained dual overhead bay point lights below girders for crisp titanium metallic bevels
    const bayLightL = new THREE.PointLight(0x88d4ff, 10.5, 22, 1.65);
    bayLightL.position.set(-4.5, 6.8, 1.5);
    this.group.add(bayLightL);

    const bayLightR = new THREE.PointLight(0x94d8ff, 10.5, 22, 1.65);
    bayLightR.position.set(4.5, 6.8, -1.0);
    this.group.add(bayLightR);

    // Ship-Reactive rear-right rim light highlighting ship silhouette & bevel edges
    this.bayRimLight = new THREE.PointLight(0x00e5ff, 9.5, 16, 1.65);
    this.bayRimLight.position.set(3.8, 3.6, -4.4);
    this.group.add(this.bayRimLight);

    // Dedicated Trophy Stand overhead spotlight shining down at (+8.85, 8.2, -5.05)
    this.trophySpotLight = new THREE.SpotLight(0xdaf6ff, 34, 14, Math.PI * 0.21, 0.55, 1.4);
    this.trophySpotLight.position.set(8.85, 8.2, -5.05);
    this.trophySpotLight.target.position.set(8.85, 1.4, -5.05);
    this.group.add(this.trophySpotLight);
    this.group.add(this.trophySpotLight.target);

    // Rich Safety Amber (#FFB300) warm contrast lights at Trophy pedestal & pad hazard perimeters!
    const trophyAmber = new THREE.PointLight(0xffb300, 8.2, 8.0, 1.65);
    trophyAmber.position.set(8.15, 1.15, -4.35);
    this.group.add(trophyAmber);

    const padHazardAmberL = new THREE.PointLight(0xffb300, 3.8, 8.5, 1.75);
    padHazardAmberL.position.set(-5.1, 0.55, 3.9);
    this.group.add(padHazardAmberL);

    const padHazardAmberR = new THREE.PointLight(0xffb300, 3.8, 8.5, 1.75);
    padHazardAmberR.position.set(5.1, 0.55, 3.9);
    this.group.add(padHazardAmberR);

    // Restrained under-pad cyan glow above LANDING_PAD (keeps ship belly PBR details sharp)
    this.padAccentLight = new THREE.PointLight(0x00e5ff, 3.4, 11, 1.75);
    this.padAccentLight.position.set(0, 0.85, 0);
    this.group.add(this.padAccentLight);
  }
}
