/**
 * AssetLoader.js
 * Preloads & instantiates all PROJECT NOVA 3D .glb assets:
 *  - ./assets/models/environment/Hangar_Bay.glb
 *  - ./assets/models/environment/Hangar_Props.glb (independent SkinnedMesh rigs via SkeletonUtils)
 *  - ./assets/models/ships/Ship_Velocity.glb (Hybrid v2 with Landing_Gear & Wheel Base Y=0)
 *  - ./assets/models/ships/Ship_Titan.glb (Heavy Gunship with Landing_Gear, 3 Thrusters & Missile Pods)
 * Plus glowing holographic wireframe models for VELOCITY, TITAN, and PHANTOM.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Exact dimensions & attachment coordinates calibrated from Ship_Velocity_Stats.txt (Hybrid v2):
 * - Width (X): 9.710m [-4.855, +4.855]
 * - Height (Y in glTF / Z in Blender): 3.212m [0.000, +3.212] (Wheel Base Ground Line Y = 0)
 * - Length (Z in glTF / -Y in Blender): 11.600m [-5.800, +5.800]
 * - Nose points along -Z; Thrusters exhaust along +Z
 */
export const SHIP_VELOCITY_STATS = Object.freeze({
  width: 9.710,
  height: 3.212,
  length: 11.600,
  boundsX: [-4.855, 4.855],
  boundsY: [0.000, 3.212],
  boundsZ: [-5.800, 5.800],
  coreY: 1.450,
  noseZ: -5.800,
  tailZ: 5.800,
  thrusterLeft: new THREE.Vector3(-1.380, 1.530, 5.820),
  thrusterRight: new THREE.Vector3(1.380, 1.530, 5.820),
  muzzleLeft: new THREE.Vector3(-2.360, 1.090, -2.420),
  muzzleRight: new THREE.Vector3(2.360, 1.090, -2.420),
});

/**
 * Exact dimensions & attachment coordinates calibrated from Ship_Titan_Stats.txt (Heavy Gunship):
 * - Width (X): 11.179m [-5.589, +5.589]
 * - Height (Y in glTF / Z in Blender): 3.873m [0.000, +3.873] (Wheel Base Ground Line Y = 0)
 * - Length (Z in glTF / -Y in Blender): 12.875m [-6.225, +6.650]
 * - Nose points along -Z; 3 Thrusters exhaust along +Z
 */
export const SHIP_TITAN_STATS = Object.freeze({
  width: 11.179,
  height: 3.873,
  length: 12.875,
  boundsX: [-5.589, 5.589],
  boundsY: [0.000, 3.873],
  boundsZ: [-6.225, 6.650],
  coreY: 1.650,
  noseZ: -6.225,
  tailZ: 6.650,
  thrusterLeft: new THREE.Vector3(-2.150, 1.720, 6.500),
  thrusterRight: new THREE.Vector3(2.150, 1.720, 6.500),
  thrusterMain: new THREE.Vector3(0.000, 1.780, 6.680),
  muzzleLeft: new THREE.Vector3(-2.950, 1.260, -4.580),
  muzzleRight: new THREE.Vector3(2.950, 1.260, -4.580),
  muzzleMissileLeft: new THREE.Vector3(-4.550, 1.760, -1.480),
  muzzleMissileRight: new THREE.Vector3(4.550, 1.760, -1.480),
});

/**
 * Exact dimensions & attachment coordinates calibrated from Ship_Phantom_Stats.txt (Stealth / Sniper):
 * - Width (X): 10.200m [-5.100, +5.100]
 * - Height (Y in glTF / Z in Blender): 2.725m [0.000, +2.725] (Wheel Base Ground Line Y = 0)
 * - Length (Z in glTF / -Y in Blender): 12.615m [-7.010, +5.605]
 * - Nose points along -Z; 2 Flat Vector-Thrust nozzles exhaust along +Z
 */
export const SHIP_PHANTOM_STATS = Object.freeze({
  width: 10.200,
  height: 2.725,
  length: 12.615,
  boundsX: [-5.100, 5.100],
  boundsY: [0.000, 2.725],
  boundsZ: [-7.010, 5.605],
  coreY: 1.320,
  noseZ: -7.010,
  tailZ: 5.605,
  thrusterLeft: new THREE.Vector3(-1.180, 1.340, 5.620),
  thrusterRight: new THREE.Vector3(1.180, 1.340, 5.620),
  muzzleLeft: new THREE.Vector3(-0.380, 1.280, -7.050),
  muzzleRight: new THREE.Vector3(0.380, 1.280, -7.050),
  muzzleRailCenter: new THREE.Vector3(0.000, 1.280, -6.850),
});

export const SHIP_MODEL_STATS = Object.freeze({
  VELOCITY: SHIP_VELOCITY_STATS,
  TITAN: SHIP_TITAN_STATS,
  PHANTOM: SHIP_PHANTOM_STATS,
});

export const ASSET_URLS = Object.freeze({
  SHIP_VELOCITY: '/assets/models/ships/Ship_Velocity.glb',
  SHIP_TITAN: '/assets/models/ships/Ship_Titan.glb',
  SHIP_PHANTOM: '/assets/models/ships/Ship_Phantom.glb',
  HANGAR_BAY: '/assets/models/environment/Hangar_Bay.glb',
  HANGAR_PROPS: '/assets/models/environment/Hangar_Props.glb',
  ENEMY_SCOUT_DRONE: '/assets/models/enemies/ScoutDrone.glb',
  ENEMY_STRIKER_GUNSHIP: '/assets/models/enemies/StrikerGunship.glb',
  ENEMY_MOUNTED_TURRET: '/assets/models/enemies/MountedTurret.glb',
  BOSS_VOID_HARBINGER: '/assets/models/enemies/Boss_VoidHarbinger.glb',
  BOSS_ASTEROID_CORE: '/assets/models/enemies/Boss_AsteroidCore.glb',
  BOSS_NOVA_SOVEREIGN: '/assets/models/enemies/Boss_NovaSovereign.glb',
  BOSS_CRYO_LEVIATHAN: '/assets/models/enemies/Boss_CryoLeviathan.glb',
  BOSS_DYSON_CORE: '/assets/models/enemies/Boss_DysonCore.glb',
});

export const BOSS_SPECS = Object.freeze({
  void_harbinger: Object.freeze({
    id: 'void_harbinger',
    name: 'VOID HARBINGER',
    url: ASSET_URLS.BOSS_VOID_HARBINGER,
    scale: 0.44,
    maxHp: 2800,
    score: 2500,
    clearCreditsBonus: 200,
    hitRadiusX: 4.6,
    hitRadiusY: 2.9,
    contactDamage: 28,
  }),
  asteroid_core: Object.freeze({
    id: 'asteroid_core',
    name: 'ASTEROID CORE // DREADNOUGHT',
    url: ASSET_URLS.BOSS_ASTEROID_CORE,
    scale: 0.43,
    maxHp: 4200,
    score: 4000,
    clearCreditsBonus: 400,
    hitRadiusX: 5.2,
    hitRadiusY: 3.4,
    contactDamage: 32,
  }),
  nova_sovereign: Object.freeze({
    id: 'nova_sovereign',
    name: 'NOVA SOVEREIGN // SINGULARITY CITADEL',
    url: ASSET_URLS.BOSS_NOVA_SOVEREIGN,
    scale: 0.39,
    maxHp: 5400,
    score: 6000,
    clearCreditsBonus: 600,
    hitRadiusX: 5.5,
    hitRadiusY: 3.7,
    contactDamage: 34,
  }),
  cryo_leviathan: Object.freeze({
    id: 'cryo_leviathan',
    name: 'CRYO LEVIATHAN // GLACIAL DREADNOUGHT',
    url: ASSET_URLS.BOSS_CRYO_LEVIATHAN,
    scale: 0.37,
    maxHp: 6400,
    score: 8000,
    clearCreditsBonus: 800,
    hitRadiusX: 5.7,
    hitRadiusY: 3.8,
    contactDamage: 36,
  }),
  dyson_core: Object.freeze({
    id: 'dyson_core',
    name: 'DYSON CORE // SOLAR MEGASTRUCTURE',
    url: ASSET_URLS.BOSS_DYSON_CORE,
    scale: 0.34,
    maxHp: 7600,
    score: 12000,
    clearCreditsBonus: 1200,
    hitRadiusX: 5.9,
    hitRadiusY: 4.1,
    contactDamage: 38,
  }),
});

export const BOSS_SPEC = BOSS_SPECS.void_harbinger;

export const ENEMY_SPECS = Object.freeze({
  SCOUT_DRONE: {
    url: ASSET_URLS.ENEMY_SCOUT_DRONE,
    scale: 0.86,
    hitRadius: 1.45,
    maxHp: 30,
    score: 100,
    contactDamage: 16,
  },
  STRIKER_GUNSHIP: {
    url: ASSET_URLS.ENEMY_STRIKER_GUNSHIP,
    scale: 0.72,
    hitRadius: 2.15,
    maxHp: 90,
    score: 250,
    contactDamage: 24,
  },
  MOUNTED_TURRET: {
    url: ASSET_URLS.ENEMY_MOUNTED_TURRET,
    scale: 0.85,
    hitRadius: 1.95,
    maxHp: 130,
    score: 350,
    contactDamage: 22,
  },
});

export class AssetLoader {
  constructor() {
    this.gltfLoader = new GLTFLoader();
    this.cache = new Map();
  }

  loadGLB(url) {
    if (this.cache.has(url)) {
      return Promise.resolve(this.cache.get(url));
    }
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          this.cache.set(url, gltf);
          resolve(gltf);
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  async preloadCoreAssets() {
    await Promise.all([
      this.loadGLB(ASSET_URLS.SHIP_VELOCITY),
      this.loadGLB(ASSET_URLS.SHIP_TITAN),
      this.loadGLB(ASSET_URLS.SHIP_PHANTOM),
      this.loadGLB(ASSET_URLS.HANGAR_BAY),
      this.loadGLB(ASSET_URLS.HANGAR_PROPS),
      this.loadGLB(ASSET_URLS.ENEMY_SCOUT_DRONE),
      this.loadGLB(ASSET_URLS.ENEMY_STRIKER_GUNSHIP),
      this.loadGLB(ASSET_URLS.ENEMY_MOUNTED_TURRET),
      this.loadGLB(ASSET_URLS.BOSS_VOID_HARBINGER),
      this.loadGLB(ASSET_URLS.BOSS_ASTEROID_CORE),
      this.loadGLB(ASSET_URLS.BOSS_NOVA_SOVEREIGN),
      this.loadGLB(ASSET_URLS.BOSS_CRYO_LEVIATHAN),
      this.loadGLB(ASSET_URLS.BOSS_DYSON_CORE),
    ]);
  }

  /**
   * Instantiates Hangar_Bay.glb at (0, 0, 0) with calibrated PBR materials,
   * transparent BAY_WINDOW glass (depthWrite=false) so outer space renders cleanly,
   * and returns direct references to the 6 named Raycaster mesh objects.
   */
  createHangarBayModel() {
    const gltf = this.cache.get(ASSET_URLS.HANGAR_BAY);
    if (!gltf) {
      throw new Error('Hangar_Bay.glb must be preloaded before instantiation.');
    }

    const bayRoot = gltf.scene.clone(true);
    bayRoot.name = 'Hangar_Bay_Root';
    bayRoot.position.set(0, 0, 0);

    const targets = {};
    const targetNames = [
      'MAIN_HALL',
      'LANDING_PAD',
      'BAY_WINDOW',
      'TROPHY_STAND',
      'BANNER_SLOT_01',
      'BANNER_SLOT_02',
    ];

    bayRoot.traverse((child) => {
      if (targetNames.includes(child.name)) {
        targets[child.name] = child;
      }
      if (!child.isMesh) return;

      child.castShadow = false;
      child.receiveShadow = true;

      const tuneMaterial = (mat) => {
        const m = mat.clone();
        if (m.name === 'Mat_Bay_Glass') {
          m.transparent = true;
          m.opacity = 0.09;
          m.depthWrite = false;
          m.side = THREE.DoubleSide;
          m.roughness = 0.08;
          m.metalness = 0.12;
          m.emissiveIntensity = 0.05;
          child.renderOrder = 2;
        } else if (m.name === 'Mat_Holo_Screen') {
          m.transparent = true;
          m.opacity = 0.22;
          m.depthWrite = false;
          m.side = THREE.DoubleSide;
          m.emissiveIntensity = 0.62;
          child.renderOrder = 2;
        } else if (m.name === 'Mat_Nova_Cyan') {
          m.emissive = new THREE.Color(0x00e5ff);
          // Restrained emissive on LANDING_PAD & strips so cyan stays rich without white bloom blowout
          m.emissiveIntensity = child.name === 'LANDING_PAD' ? 0.88 : 1.02;
        } else if (m.name === 'Mat_Safety_Amber') {
          m.emissive = new THREE.Color(0xffb300);
          m.emissiveIntensity = 1.55;
        } else {
          m.envMapIntensity = 0.92;
        }
        m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 0;
        m.userData.baseEmissiveHex = m.emissive ? m.emissive.getHex() : 0x000000;
        return m;
      };

      if (Array.isArray(child.material)) {
        child.material = child.material.map(tuneMaterial);
      } else if (child.material) {
        child.material = tuneMaterial(child.material);
      }
    });

    return { root: bayRoot, targets };
  }

  /**
   * Instantiates the 2 independent rigged units from Hangar_Props.glb using SkeletonUtils.clone:
   *  - weldingArm: pivot Group whose local (0,0,0) sits at Swivel Turntable Base bottom center
   *    Bones: Bone_Base -> Bone_Joint_02 -> Bone_Joint_01 -> Torch_Tip
   *  - maintDrone: pivot Group whose local (0,0,0) sits at Drone core center (+Z forward)
   *    Bones: Bone_Drone_Root -> (Claw_Arm_L, Claw_Arm_R)
   */
  createHangarPropsUnits() {
    const gltf = this.cache.get(ASSET_URLS.HANGAR_PROPS);
    if (!gltf) {
      throw new Error('Hangar_Props.glb must be preloaded before instantiation.');
    }

    const tunePropsMaterials = (root) => {
      root.traverse((child) => {
        if (!child.isMesh) return;
        // Prevent animated SkinnedMesh from disappearing when moved away from bind-pose bounds
        child.frustumCulled = false;
        child.castShadow = true;
        child.receiveShadow = true;

        const tune = (mat) => {
          const m = mat.clone();
          if (m.name === 'Mat_Nova_Cyan') {
            m.emissive = new THREE.Color(0x00e5ff);
            m.emissiveIntensity = 1.2;
          } else if (m.name === 'Mat_Plasma_Core') {
            m.emissive = new THREE.Color(0x7af4ff);
            m.emissiveIntensity = 1.9;
          } else if (m.name === 'Mat_Safety_Amber') {
            m.emissive = new THREE.Color(0xffb300);
            m.emissiveIntensity = 1.15;
          } else {
            m.envMapIntensity = 1.02;
          }
          return m;
        };

        if (Array.isArray(child.material)) {
          child.material = child.material.map(tune);
        } else if (child.material) {
          child.material = tune(child.material);
        }
      });
    };

    // --- Unit 1: WELDING_ARM_RIG (independent clone so its skeleton is 100% isolated) ---
    const armSceneClone = SkeletonUtils.clone(gltf.scene);
    const droneInArmClone = armSceneClone.getObjectByName('MAINT_DRONE');
    if (droneInArmClone && droneInArmClone.parent) {
      droneInArmClone.parent.remove(droneInArmClone);
    }
    const armRigNode = armSceneClone.getObjectByName('WELDING_ARM_RIG') || armSceneClone;
    tunePropsMaterials(armRigNode);

    // Offset +2.0 on X so pivot (0,0,0) sits right on Swivel Turntable Base center (Z=0/Y=0)
    const weldingArmPivot = new THREE.Group();
    weldingArmPivot.name = 'WeldingArm_Unit';
    armRigNode.position.set(2.0, 0.0, 0.0);
    weldingArmPivot.add(armRigNode);

    const armBones = {
      base: armRigNode.getObjectByName('Bone_Base'),
      joint02: armRigNode.getObjectByName('Bone_Joint_02'),
      joint01: armRigNode.getObjectByName('Bone_Joint_01'),
      torchTip: armRigNode.getObjectByName('Torch_Tip'),
    };
    const armRestQuats = {};
    for (const [k, b] of Object.entries(armBones)) {
      if (b) armRestQuats[k] = b.quaternion.clone();
    }

    // Exact world-tracking anchor mounted on the Torch_Tip bone (0.56m along bone +Y to plasma emitter)
    const torchTipAnchor = new THREE.Object3D();
    torchTipAnchor.name = 'Welding_Torch_Tip_Anchor';
    if (armBones.torchTip) {
      torchTipAnchor.position.set(0, 0.58, 0);
      armBones.torchTip.add(torchTipAnchor);
    } else {
      torchTipAnchor.position.set(1.84, 1.44, 0);
      weldingArmPivot.add(torchTipAnchor);
    }

    // --- Unit 2: MAINT_DRONE (independent clone so its skeleton is 100% isolated) ---
    const droneSceneClone = SkeletonUtils.clone(gltf.scene);
    const armInDroneClone = droneSceneClone.getObjectByName('WELDING_ARM_RIG');
    if (armInDroneClone && armInDroneClone.parent) {
      armInDroneClone.parent.remove(armInDroneClone);
    }
    const droneRigNode = droneSceneClone.getObjectByName('MAINT_DRONE') || droneSceneClone;
    tunePropsMaterials(droneRigNode);

    // Offset (-2.0, -1.5, 0.0) so pivot (0,0,0) sits right at Bone_Drone_Root core center!
    const maintDronePivot = new THREE.Group();
    maintDronePivot.name = 'MaintDrone_Unit';
    droneRigNode.position.set(-2.0, -1.5, 0.0);
    maintDronePivot.add(droneRigNode);

    const droneBones = {
      root: droneRigNode.getObjectByName('Bone_Drone_Root'),
      clawL: droneRigNode.getObjectByName('Claw_Arm_L'),
      clawR: droneRigNode.getObjectByName('Claw_Arm_R'),
    };
    const droneRestQuats = {};
    for (const [k, b] of Object.entries(droneBones)) {
      if (b) droneRestQuats[k] = b.quaternion.clone();
    }

    return {
      weldingArm: {
        pivot: weldingArmPivot,
        rig: armRigNode,
        bones: armBones,
        restQuats: armRestQuats,
        tipAnchor: torchTipAnchor,
      },
      maintDrone: {
        pivot: maintDronePivot,
        rig: droneRigNode,
        bones: droneBones,
        restQuats: droneRestQuats,
      },
    };
  }

  /**
   * Unified player ship factory supporting 'VELOCITY', 'TITAN', and 'PHANTOM'.
   * Supports hideLandingGear, centerOnCore, clippingPlanes (Nano-Assembly), full attachment
   * Empty extraction (Muzzle_Primary_L/R, Muzzle_Missile_L/R, Muzzle_Rail_Center,
   * FX_Thruster_L/R/Main, FX_Core), and ship-specific volumetric thruster FX.
   */
  createShipModel(
    shipId = 'VELOCITY',
    {
      scale = 1.0,
      clippingPlanes = [],
      hideLandingGear = false,
      centerOnCore = false,
    } = {}
  ) {
    const rawKey = String(shipId || 'VELOCITY').toUpperCase();
    const key = rawKey === 'TITAN' ? 'TITAN' : rawKey === 'PHANTOM' ? 'PHANTOM' : 'VELOCITY';
    const url =
      key === 'TITAN'
        ? ASSET_URLS.SHIP_TITAN
        : key === 'PHANTOM'
          ? ASSET_URLS.SHIP_PHANTOM
          : ASSET_URLS.SHIP_VELOCITY;
    const stats = SHIP_MODEL_STATS[key] || SHIP_VELOCITY_STATS;

    const gltf = this.cache.get(url);
    if (!gltf) {
      throw new Error(`${url} must be preloaded before instantiation.`);
    }

    const root = new THREE.Group();
    root.name =
      key === 'TITAN'
        ? 'Ship_Titan_Real'
        : key === 'PHANTOM'
          ? 'Ship_Phantom_Real'
          : 'Ship_Velocity_Real';

    const inner = new THREE.Group();
    inner.name =
      key === 'TITAN'
        ? 'Ship_Titan_Pivot'
        : key === 'PHANTOM'
          ? 'Ship_Phantom_Pivot'
          : 'Ship_Velocity_Pivot';
    if (centerOnCore) {
      inner.position.set(0, -stats.coreY, 0);
    }

    const modelClone = gltf.scene.clone(true);
    modelClone.name =
      key === 'TITAN' ? 'Ship_Titan' : key === 'PHANTOM' ? 'Ship_Phantom' : 'Ship_Velocity';
    const clonedMaterials = [];
    let landingGearMesh = null;

    const attachments = {
      fxCore: null,
      muzzleLeft: null,
      muzzleRight: null,
      muzzleMissileLeft: null,
      muzzleMissileRight: null,
      muzzleRailCenter: null,
      thrusterLeft: null,
      thrusterRight: null,
      thrusterMain: null,
    };

    modelClone.traverse((child) => {
      if (child.name === 'Landing_Gear') {
        landingGearMesh = child;
        if (hideLandingGear) {
          child.visible = false;
        }
      } else if (child.name === 'FX_Core') {
        attachments.fxCore = child;
      } else if (child.name === 'Muzzle_Primary_L') {
        attachments.muzzleLeft = child;
      } else if (child.name === 'Muzzle_Primary_R') {
        attachments.muzzleRight = child;
      } else if (child.name === 'Muzzle_Missile_L') {
        attachments.muzzleMissileLeft = child;
      } else if (child.name === 'Muzzle_Missile_R') {
        attachments.muzzleMissileRight = child;
      } else if (child.name === 'Muzzle_Rail_Center') {
        attachments.muzzleRailCenter = child;
      } else if (child.name === 'FX_Thruster_L') {
        attachments.thrusterLeft = child;
      } else if (child.name === 'FX_Thruster_R') {
        attachments.thrusterRight = child;
      } else if (child.name === 'FX_Thruster_Main') {
        attachments.thrusterMain = child;
      }
      if (!child.isMesh) return;

      child.castShadow = true;
      child.receiveShadow = true;

      const upgradeMat = (mat) => {
        const m = mat.clone();
        m.clippingPlanes = clippingPlanes;
        m.clipShadows = true;
        m.side = THREE.DoubleSide;

        if (m.name === 'Mat_Nova_Cyan' || m.name === 'Mat_Glow_Cyan') {
          m.color = new THREE.Color(0x00e5ff);
          m.emissive = new THREE.Color(0x00e5ff);
          m.emissiveIntensity = 0.95;
          m.roughness = 0.16;
          m.metalness = 0.08;
        } else if (m.name === 'Mat_Safety_Amber') {
          m.color = new THREE.Color(0xffb300);
          m.emissive = new THREE.Color(0xffb300);
          m.emissiveIntensity = 1.35;
          m.roughness = 0.24;
          m.metalness = 0.2;
        } else if (m.name === 'Mat_Canopy_Cyan') {
          m.color = new THREE.Color(0x164c72);
          m.emissive = new THREE.Color(0x0096c8);
          m.emissiveIntensity = 0.35;
          m.metalness = 0.62;
          m.roughness = 0.10;
          m.envMapIntensity = 1.35;
        } else if (m.name === 'Mat_Brushed_Titanium') {
          m.color = new THREE.Color(0x8c9ba8);
          m.metalness = 0.78;
          m.roughness = 0.26;
          m.envMapIntensity = 1.2;
        } else if (m.name === 'Mat_Dark_Steel') {
          m.color = new THREE.Color(0x1e242e);
          m.metalness = 0.65;
          m.roughness = 0.42;
          m.envMapIntensity = 1.0;
        } else if (m.name === 'Mat_Titan_Gunmetal') {
          m.color = new THREE.Color(0x2e3642);
          m.metalness = 0.74;
          m.roughness = 0.34;
          m.envMapIntensity = 1.15;
        } else if (m.name === 'Mat_Titan_Slate') {
          m.color = new THREE.Color(0x546070);
          m.metalness = 0.72;
          m.roughness = 0.30;
          m.envMapIntensity = 1.22;
        } else if (m.name === 'Mat_Titan_DarkFrame') {
          m.color = new THREE.Color(0x1a2029);
          m.metalness = 0.64;
          m.roughness = 0.44;
          m.envMapIntensity = 0.95;
        } else if (m.name === 'Mat_Titan_Crimson') {
          m.color = new THREE.Color(0xd92d34);
          m.metalness = 0.36;
          m.roughness = 0.30;
          m.envMapIntensity = 1.08;
        } else if (m.name === 'Mat_Titan_Orange') {
          m.color = new THREE.Color(0xff7a1a);
          m.metalness = 0.32;
          m.roughness = 0.28;
          m.envMapIntensity = 1.08;
        } else if (m.name === 'Mat_Glow_Ember') {
          m.color = new THREE.Color(0xff6b10);
          m.emissive = new THREE.Color(0xff5500);
          m.emissiveIntensity = 1.28;
          m.roughness = 0.15;
          m.metalness = 0.06;
        } else if (m.name === 'Mat_Glow_Amber') {
          m.color = new THREE.Color(0xffb300);
          m.emissive = new THREE.Color(0xffb300);
          m.emissiveIntensity = 1.48;
          m.roughness = 0.12;
          m.metalness = 0.06;
        } else if (m.name === 'Mat_Canopy_Titan') {
          m.color = new THREE.Color(0x4a2915);
          m.emissive = new THREE.Color(0xff6b10);
          m.emissiveIntensity = 0.32;
          m.metalness = 0.56;
          m.roughness = 0.10;
          m.envMapIntensity = 1.35;
        } else if (m.name === 'Mat_Chrome_Mech') {
          m.color = new THREE.Color(0xbfcad6);
          m.metalness = 0.90;
          m.roughness = 0.16;
          m.envMapIntensity = 1.28;
        } else if (m.name === 'Mat_Phantom_Obsidian') {
          m.color = new THREE.Color(0x181b26);
          m.metalness = 0.42;
          m.roughness = 0.56;
          m.envMapIntensity = 1.0;
        } else if (m.name === 'Mat_Phantom_CarbonSlate') {
          m.color = new THREE.Color(0x2a2f42);
          m.metalness = 0.52;
          m.roughness = 0.44;
          m.envMapIntensity = 1.12;
        } else if (m.name === 'Mat_Phantom_DarkFrame') {
          m.color = new THREE.Color(0x11131c);
          m.metalness = 0.58;
          m.roughness = 0.50;
          m.envMapIntensity = 0.95;
        } else if (m.name === 'Mat_Phantom_Violet') {
          m.color = new THREE.Color(0x8e44ec);
          m.metalness = 0.36;
          m.roughness = 0.30;
          m.envMapIntensity = 1.15;
        } else if (m.name === 'Mat_Phantom_Amethyst') {
          m.color = new THREE.Color(0xb566ff);
          m.metalness = 0.32;
          m.roughness = 0.28;
          m.envMapIntensity = 1.15;
        } else if (m.name === 'Mat_Glow_Violet') {
          m.color = new THREE.Color(0xa838ff);
          m.emissive = new THREE.Color(0xa838ff);
          m.emissiveIntensity = 1.22;
          m.roughness = 0.14;
          m.metalness = 0.06;
        } else if (m.name === 'Mat_Glow_Magenta') {
          m.color = new THREE.Color(0xc84bff);
          m.emissive = new THREE.Color(0xc84bff);
          m.emissiveIntensity = 1.42;
          m.roughness = 0.12;
          m.metalness = 0.06;
        } else if (m.name === 'Mat_Canopy_Phantom') {
          m.color = new THREE.Color(0x1e1330);
          m.emissive = new THREE.Color(0x9b3bff);
          m.emissiveIntensity = 0.34;
          m.metalness = 0.58;
          m.roughness = 0.09;
          m.envMapIntensity = 1.38;
        } else if (m.name === 'Mat_Chrome_Stealth') {
          m.color = new THREE.Color(0x8f99b0);
          m.metalness = 0.88;
          m.roughness = 0.18;
          m.envMapIntensity = 1.22;
        } else {
          m.envMapIntensity = 1.05;
        }

        m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 0;
        m.userData.baseEmissiveHex = m.emissive ? m.emissive.getHex() : 0x000000;
        m.userData.baseOpacity = m.opacity ?? 1.0;
        m.userData.baseTransparent = Boolean(m.transparent);
        m.userData.baseDepthWrite = m.depthWrite !== undefined ? m.depthWrite : true;
        clonedMaterials.push(m);
        return m;
      };

      if (Array.isArray(child.material)) {
        child.material = child.material.map(upgradeMat);
      } else if (child.material) {
        child.material = upgradeMat(child.material);
      }
    });

    inner.add(modelClone);

    // Attach volumetric thruster plumes matched to ship class & real Empty positions
    const thrusterFX = this._createThrusterAssembly(key, attachments);
    inner.add(thrusterFX.group);

    root.add(inner);

    root.scale.setScalar(scale);
    root.userData.shipId = key;
    root.userData.stats = stats;
    root.userData.materials = clonedMaterials;
    root.userData.thrusterFX = thrusterFX;
    root.userData.landingGear = landingGearMesh;
    root.userData.modelRoot = modelClone;
    root.userData.attachments = attachments;

    return root;
  }

  /**
   * Backward-compatible helper for Ship_Velocity.glb (Hybrid v2).
   */
  createVelocityRealModel(options = {}) {
    return this.createShipModel('VELOCITY', options);
  }

  /**
   * Instantiates an enemy 3D model ('SCOUT_DRONE' | 'STRIKER_GUNSHIP' | 'MOUNTED_TURRET')
   * oriented facing Left (-X) toward the player, with independently cloned PBR materials
   * for per-instance Hit Flash, extracted muzzle nodes, and optional turret aim pivot / debris mount.
   */
  createEnemyModel(type, { mountSide = 'bottom' } = {}) {
    const spec = ENEMY_SPECS[type];
    if (!spec) {
      throw new Error(`Unknown enemy type: ${type}`);
    }
    const gltf = this.cache.get(spec.url);
    if (!gltf) {
      throw new Error(`Enemy GLB (${type}) must be preloaded before instantiation.`);
    }

    const root = new THREE.Group();
    root.name = `Enemy_${type}`;

    const modelClone = gltf.scene.clone(true);
    const clonedMaterials = [];
    const muzzles = [];
    const thrusters = [];

    modelClone.traverse((child) => {
      if (child.name && child.name.startsWith('Muzzle_')) {
        muzzles.push(child);
      } else if (child.name && child.name.startsWith('FX_Thruster_')) {
        thrusters.push(child);
      }
      if (!child.isMesh) return;

      child.castShadow = false;
      child.receiveShadow = true;

      const tuneEnemyMat = (mat) => {
        const m = mat.clone();
        m.side = THREE.DoubleSide;
        if (m.emissive && m.emissive.getHex() !== 0x000000) {
          m.emissiveIntensity = Math.min(Math.max(m.emissiveIntensity ?? 1.0, 0.9), 1.6);
        }
        m.envMapIntensity = 1.05;
        m.userData.baseEmissiveHex = m.emissive ? m.emissive.getHex() : 0x000000;
        m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 0;
        m.userData.baseColorHex = m.color ? m.color.getHex() : 0xffffff;
        clonedMaterials.push(m);
        return m;
      };

      if (Array.isArray(child.material)) {
        child.material = child.material.map(tuneEnemyMat);
      } else if (child.material) {
        child.material = tuneEnemyMat(child.material);
      }
    });

    // Attach subtle warm-orange enemy thruster glow cones facing +X (opposite -X flight)
    if (thrusters.length > 0) {
      const jetGeo = new THREE.ConeGeometry(0.24, 1.35, 10, 1, true);
      jetGeo.rotateZ(-Math.PI / 2); // Tip points +X
      jetGeo.translate(0.68, 0, 0);
      const jetMat = new THREE.MeshBasicMaterial({
        color: 0xff6b2b,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      for (const th of thrusters) {
        th.add(new THREE.Mesh(jetGeo, jetMat));
      }
    }

    let turretAimPivot = null;
    if (type === 'MOUNTED_TURRET') {
      // Build a sleek floating station bulkhead slab beneath Turret_Base (Y = -0.85)
      const slabGroup = this._createTurretStationSlab();
      modelClone.add(slabGroup);

      // Group Turret_Head + Core_Glow + Muzzles around pivot (0, 0.28, 0) so barrels aim smoothly in XY!
      turretAimPivot = new THREE.Group();
      turretAimPivot.name = 'Turret_Aim_Pivot';
      turretAimPivot.position.set(0, 0.28, 0);
      modelClone.add(turretAimPivot);

      const moveToAimPivot = [];
      for (const child of [...modelClone.children]) {
        if (
          child.name === 'Turret_Head' ||
          child.name === 'Core_Glow' ||
          child.name.startsWith('Muzzle_')
        ) {
          moveToAimPivot.push(child);
        }
      }
      for (const obj of moveToAimPivot) {
        obj.position.y -= 0.28;
        turretAimPivot.add(obj);
      }

      // If mounted on top edge of screen, flip upside-down around X (barrels still face -X!)
      if (mountSide === 'top') {
        modelClone.rotation.x = Math.PI;
      }
    }

    modelClone.scale.setScalar(spec.scale);
    root.add(modelClone);

    root.userData.enemyType = type;
    root.userData.materials = clonedMaterials;
    root.userData.muzzles = muzzles;
    root.userData.turretAimPivot = turretAimPivot;
    root.userData.mountSide = mountSide;
    root.userData.modelClone = modelClone;

    return root;
  }

  _createTurretStationSlab() {
    const slab = new THREE.Group();
    slab.name = 'Station_Debris_Platform';

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1e242e,
      metalness: 0.72,
      roughness: 0.42,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x6f7f8e,
      metalness: 0.78,
      roughness: 0.30,
    });
    const amberMat = new THREE.MeshStandardMaterial({
      color: 0xffb300,
      emissive: 0xffb300,
      emissiveIntensity: 1.1,
      roughness: 0.3,
    });

    const baseHull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 2.85), steelMat);
    baseHull.position.set(0.15, -1.42, 0);
    slab.add(baseHull);

    const trimPlate = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 3.05), titaniumMat);
    trimPlate.position.set(0.15, -0.92, 0);
    slab.add(trimPlate);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.12, 2.95), amberMat);
    stripe.position.set(0.15, -1.45, 0);
    slab.add(stripe);

    return slab;
  }

  /**
   * Instantiates a boss 3D model ('void_harbinger' | 'asteroid_core' | 'nova_sovereign' | 'cryo_leviathan' | 'dyson_core')
   * facing Left (-X), with independently cloned PBR materials (supporting Hit Flash on Core_Glow / Hull_Main
   * & Phase overdrive glow), triple rear thruster cones, and all 9 standard Empties.
   */
  createBossModel(bossId = 'void_harbinger') {
    const rawKey = String(bossId || 'void_harbinger').toLowerCase();
    const key =
      rawKey === 'dyson_core'
        ? 'dyson_core'
        : rawKey === 'cryo_leviathan'
          ? 'cryo_leviathan'
          : rawKey === 'nova_sovereign'
            ? 'nova_sovereign'
            : rawKey === 'asteroid_core'
              ? 'asteroid_core'
              : 'void_harbinger';
    const isDysonCore = key === 'dyson_core';
    const isCryoLeviathan = key === 'cryo_leviathan';
    const isNovaSovereign = key === 'nova_sovereign';
    const isAsteroidCore = key === 'asteroid_core';
    const spec = BOSS_SPECS[key];
    const gltf = this.cache.get(spec.url);
    if (!gltf) {
      throw new Error(`${spec.url} must be preloaded before instantiation.`);
    }

    const root = new THREE.Group();
    root.name = isDysonCore
      ? 'Boss_DysonCore_Root'
      : isCryoLeviathan
        ? 'Boss_CryoLeviathan_Root'
        : isNovaSovereign
          ? 'Boss_NovaSovereign_Root'
          : isAsteroidCore
            ? 'Boss_AsteroidCore_Root'
            : 'Boss_VoidHarbinger_Root';

    const modelClone = gltf.scene.clone(true);
    const clonedMaterials = [];
    const coreMaterials = [];
    const thrusters = [];
    const attachments = {
      fxCore: null,
      muzzleMain: null,
      muzzleRailgunL: null,
      muzzleRailgunR: null,
      muzzleSideL: null,
      muzzleSideR: null,
      thrusterMain: null,
      thrusterLeft: null,
      thrusterRight: null,
    };
    const muzzles = {
      main: null,
      railgunL: null,
      railgunR: null,
      sideL: null,
      sideR: null,
      core: null,
    };

    modelClone.traverse((child) => {
      if (child.name === 'Muzzle_Main') {
        muzzles.main = child;
        attachments.muzzleMain = child;
      } else if (child.name === 'Muzzle_Railgun_L') {
        muzzles.railgunL = child;
        attachments.muzzleRailgunL = child;
      } else if (child.name === 'Muzzle_Railgun_R') {
        muzzles.railgunR = child;
        attachments.muzzleRailgunR = child;
      } else if (child.name === 'Muzzle_Side_L') {
        muzzles.sideL = child;
        attachments.muzzleSideL = child;
      } else if (child.name === 'Muzzle_Side_R') {
        muzzles.sideR = child;
        attachments.muzzleSideR = child;
      } else if (child.name === 'FX_Core') {
        muzzles.core = child;
        attachments.fxCore = child;
      } else if (child.name && child.name.startsWith('FX_Thruster_')) {
        thrusters.push(child);
        if (child.name === 'FX_Thruster_Main') attachments.thrusterMain = child;
        else if (child.name === 'FX_Thruster_L') attachments.thrusterLeft = child;
        else if (child.name === 'FX_Thruster_R') attachments.thrusterRight = child;
      }

      if (!child.isMesh) return;
      child.castShadow = false;
      child.receiveShadow = true;

      const isCoreMesh = child.name === 'Core_Glow';
      const isHullMesh = child.name === 'Hull_Main';

      const tuneBossMat = (mat) => {
        const m = mat.clone();
        m.side = THREE.DoubleSide;
        if (m.emissive && m.emissive.getHex() !== 0x000000) {
          m.emissiveIntensity = isDysonCore
            ? Math.min(Math.max(m.emissiveIntensity ?? 1.12, 1.12), 1.90)
            : isCryoLeviathan
              ? Math.min(Math.max(m.emissiveIntensity ?? 1.05, 1.05), 1.80)
              : isNovaSovereign
                ? Math.min(Math.max(m.emissiveIntensity ?? 1.1, 1.1), 1.85)
                : isAsteroidCore
                  ? Math.min(Math.max(m.emissiveIntensity ?? 1.0, 1.0), 1.75)
                  : Math.min(Math.max(m.emissiveIntensity ?? 1.0, 1.0), 1.65);
        }
        m.envMapIntensity = 1.15;
        m.userData.baseEmissiveHex = m.emissive ? m.emissive.getHex() : 0x000000;
        m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 0;
        m.userData.isCoreMesh = isCoreMesh;
        m.userData.isHullMesh = isHullMesh;
        m.userData.isCoreOrEmissive = isCoreMesh || (m.emissive && m.emissive.getHex() !== 0x000000);
        clonedMaterials.push(m);
        if (m.userData.isCoreOrEmissive) coreMaterials.push(m);
        return m;
      };

      if (Array.isArray(child.material)) {
        child.material = child.material.map(tuneBossMat);
      } else if (child.material) {
        child.material = tuneBossMat(child.material);
      }
    });

    // Attach imposing dreadnought thruster exhaust cones pointing +X
    const thrusterMeshes = [];
    if (thrusters.length > 0) {
      const mainRadius = isDysonCore ? 1.68 : isCryoLeviathan ? 1.58 : isNovaSovereign ? 1.52 : isAsteroidCore ? 1.35 : 1.15;
      const mainLen = isDysonCore ? 7.0 : isCryoLeviathan ? 6.6 : isNovaSovereign ? 6.4 : isAsteroidCore ? 5.8 : 5.4;
      const sideRadius = isDysonCore ? 1.20 : isCryoLeviathan ? 1.12 : isNovaSovereign ? 1.08 : isAsteroidCore ? 0.95 : 0.75;
      const sideLen = isDysonCore ? 5.2 : isCryoLeviathan ? 4.9 : isNovaSovereign ? 4.7 : isAsteroidCore ? 4.2 : 3.8;

      const mainJetGeo = new THREE.ConeGeometry(mainRadius, mainLen, 14, 1, true);
      mainJetGeo.rotateZ(-Math.PI / 2);
      mainJetGeo.translate(mainLen * 0.5, 0, 0);

      const sideJetGeo = new THREE.ConeGeometry(sideRadius, sideLen, 12, 1, true);
      sideJetGeo.rotateZ(-Math.PI / 2);
      sideJetGeo.translate(sideLen * 0.5, 0, 0);

      for (const th of thrusters) {
        const isMain = th.name === 'FX_Thruster_Main';
        const jetColor = isDysonCore
          ? isMain ? 0xff8818 : 0xffd166
          : isCryoLeviathan
            ? isMain ? 0x00c8ff : 0x5ceeff
            : isNovaSovereign
              ? isMain ? 0xff3a1a : 0xff9420
              : isAsteroidCore
                ? isMain ? 0xff4d00 : 0xff8a1a
                : isMain ? 0xff5a1f : 0xff8c24;
        const jetMat = new THREE.MeshBasicMaterial({
          color: jetColor,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(isMain ? mainJetGeo : sideJetGeo, jetMat);
        th.add(mesh);
        thrusterMeshes.push({ mesh, mat: jetMat });
      }
    }

    // Optional FX_Core Halo aura sphere & rings (Nova Sovereign / Cryo Leviathan / Dyson Core)
    let coreAuraMesh = null;
    let coreAuraMat = null;
    let coreFrostRing = null;
    let coreSolarRingA = null;
    let coreSolarRingB = null;
    if (isNovaSovereign && attachments.fxCore) {
      coreAuraMat = new THREE.MeshBasicMaterial({
        color: 0xff2e4d,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      coreAuraMesh = new THREE.Mesh(new THREE.SphereGeometry(1.75, 12, 10), coreAuraMat);
      attachments.fxCore.add(coreAuraMesh);
    } else if (isCryoLeviathan && attachments.fxCore) {
      coreAuraMat = new THREE.MeshBasicMaterial({
        color: 0x00d8ff,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      coreAuraMesh = new THREE.Mesh(new THREE.SphereGeometry(1.85, 12, 10), coreAuraMat);
      attachments.fxCore.add(coreAuraMesh);

      const frostRingMat = new THREE.MeshBasicMaterial({
        color: 0x90f2ff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      coreFrostRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.08, 8, 24), frostRingMat);
      coreFrostRing.rotation.set(Math.PI * 0.35, Math.PI * 0.18, 0);
      attachments.fxCore.add(coreFrostRing);
    } else if (isDysonCore && attachments.fxCore) {
      coreAuraMat = new THREE.MeshBasicMaterial({
        color: 0xff9a18,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      coreAuraMesh = new THREE.Mesh(new THREE.SphereGeometry(4.15, 14, 12), coreAuraMat);
      attachments.fxCore.add(coreAuraMesh);

      coreSolarRingA = new THREE.Mesh(
        new THREE.TorusGeometry(4.85, 0.14, 8, 28),
        new THREE.MeshBasicMaterial({
          color: 0xffd166,
          transparent: true,
          opacity: 0.50,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      coreSolarRingA.rotation.set(Math.PI * 0.34, Math.PI * 0.14, 0);
      attachments.fxCore.add(coreSolarRingA);

      coreSolarRingB = new THREE.Mesh(
        new THREE.TorusGeometry(5.55, 0.10, 8, 28),
        new THREE.MeshBasicMaterial({
          color: 0xff6600,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      coreSolarRingB.rotation.set(-Math.PI * 0.36, -Math.PI * 0.22, 0.4);
      attachments.fxCore.add(coreSolarRingB);
    }

    modelClone.scale.setScalar(spec.scale);
    root.add(modelClone);

    root.userData.bossId = key;
    root.userData.spec = spec;
    root.userData.materials = clonedMaterials;
    root.userData.coreMaterials = coreMaterials;
    root.userData.muzzles = muzzles;
    root.userData.attachments = attachments;
    root.userData.thrusterMeshes = thrusterMeshes;
    root.userData.coreAuraMesh = coreAuraMesh;
    root.userData.coreAuraMat = coreAuraMat;
    root.userData.coreFrostRing = coreFrostRing;
    root.userData.coreSolarRingA = coreSolarRingA;
    root.userData.coreSolarRingB = coreSolarRingB;
    root.userData.modelClone = modelClone;

    return root;
  }

  /**
   * Builds a crisp glowing Sci-Fi Hologram Wireframe directly from a player ship GLB
   * ('VELOCITY', 'TITAN', or 'PHANTOM'). Supports hideLandingGear, centerOnCore & clippingPlanes.
   */
  createShipHologram(
    shipId = 'VELOCITY',
    {
      scale = 1.0,
      color = null,
      edgeColor = null,
      clippingPlanes = [],
      hideLandingGear = false,
      centerOnCore = false,
    } = {}
  ) {
    const rawKey = String(shipId || 'VELOCITY').toUpperCase();
    const key = rawKey === 'TITAN' ? 'TITAN' : rawKey === 'PHANTOM' ? 'PHANTOM' : 'VELOCITY';
    const url =
      key === 'TITAN'
        ? ASSET_URLS.SHIP_TITAN
        : key === 'PHANTOM'
          ? ASSET_URLS.SHIP_PHANTOM
          : ASSET_URLS.SHIP_VELOCITY;
    const stats = SHIP_MODEL_STATS[key] || SHIP_VELOCITY_STATS;

    const gltf = this.cache.get(url);
    if (!gltf) {
      throw new Error(`${url} must be preloaded before creating hologram.`);
    }

    const baseCol =
      color ?? (key === 'TITAN' ? 0xff5a1f : key === 'PHANTOM' ? 0xa838ff : 0x00e5ff);
    const edgeCol =
      edgeColor ?? (key === 'TITAN' ? 0xffb347 : key === 'PHANTOM' ? 0xe879f9 : 0x62f4ff);

    const root = new THREE.Group();
    root.name =
      key === 'TITAN'
        ? 'Ship_Titan_Hologram'
        : key === 'PHANTOM'
          ? 'Ship_Phantom_Hologram'
          : 'Ship_Velocity_Hologram';

    const inner = new THREE.Group();
    if (centerOnCore) {
      inner.position.set(0, -stats.coreY, 0);
    }

    const materials = this._createHologramMaterials(baseCol, edgeCol, clippingPlanes);

    gltf.scene.traverse((child) => {
      if (!child.isMesh) return;
      if (hideLandingGear && child.name === 'Landing_Gear') return;

      const holder = new THREE.Group();
      holder.name = `${child.name}_Holo`;
      holder.position.copy(child.position);
      holder.quaternion.copy(child.quaternion);
      holder.scale.copy(child.scale);

      holder.add(new THREE.Mesh(child.geometry, materials.fill));
      holder.add(new THREE.Mesh(child.geometry, materials.wire));
      holder.add(new THREE.LineSegments(new THREE.EdgesGeometry(child.geometry, 20), materials.edge));

      inner.add(holder);
    });

    root.add(inner);
    root.scale.setScalar(scale);
    root.userData.holoMaterials = materials;

    return root;
  }

  /**
   * Backward-compatible helper for Ship_Velocity hologram wireframe.
   */
  createVelocityHologram(options = {}) {
    return this.createShipHologram('VELOCITY', options);
  }

  /**
   * Hologram wireframe built directly from real Ship_Titan.glb (for Hangar Nano-Assembly).
   */
  createTitanHologram(options = {}) {
    return this.createShipHologram('TITAN', options);
  }

  /**
   * Hologram wireframe built directly from real Ship_Phantom.glb (for Hangar Nano-Assembly).
   */
  createPhantomHologram(options = {}) {
    return this.createShipHologram('PHANTOM', options);
  }

  _createHologramMaterials(color, edgeColor, clippingPlanes) {
    const fill = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      clippingPlanes,
    });

    const wire = new THREE.MeshBasicMaterial({
      color,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      clippingPlanes,
    });

    const edge = new THREE.LineBasicMaterial({
      color: edgeColor,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      clippingPlanes,
    });

    return { fill, wire, edge };
  }

  _createThrusterAssembly(shipId = 'VELOCITY', attachments = null) {
    const rawKey = String(shipId || 'VELOCITY').toUpperCase();
    const isTitan = rawKey === 'TITAN';
    const isPhantom = rawKey === 'PHANTOM';
    const group = new THREE.Group();
    group.name = 'Thruster_FX_Group';

    const cones = [];
    const lights = [];

    const outerColor = isTitan ? 0xff6b10 : isPhantom ? 0xc84bff : 0x00e5ff;
    const innerColor = isTitan ? 0xffd266 : isPhantom ? 0xe080ff : 0xdffbff;
    const ringColor = isTitan ? 0xffb300 : isPhantom ? 0xb566ff : 0x00e5ff;
    const plumeScaleX = isPhantom ? 1.48 : 1.0;
    const plumeScaleY = isPhantom ? 0.50 : 1.0;

    const nozzleSpecs = [];
    if (isTitan) {
      const posL = attachments?.thrusterLeft?.position || SHIP_TITAN_STATS.thrusterLeft;
      const posR = attachments?.thrusterRight?.position || SHIP_TITAN_STATS.thrusterRight;
      const posM = attachments?.thrusterMain?.position || SHIP_TITAN_STATS.thrusterMain;
      nozzleSpecs.push(
        { pos: posL, radius: 0.48, len: 2.85, innerR: 0.24, innerLen: 1.75 },
        { pos: posR, radius: 0.48, len: 2.85, innerR: 0.24, innerLen: 1.75 },
        { pos: posM, radius: 0.60, len: 3.45, innerR: 0.32, innerLen: 2.15 }
      );
    } else if (isPhantom) {
      const posL = attachments?.thrusterLeft?.position || SHIP_PHANTOM_STATS.thrusterLeft;
      const posR = attachments?.thrusterRight?.position || SHIP_PHANTOM_STATS.thrusterRight;
      nozzleSpecs.push(
        { pos: posL, radius: 0.36, len: 2.85, innerR: 0.19, innerLen: 1.75 },
        { pos: posR, radius: 0.36, len: 2.85, innerR: 0.19, innerLen: 1.75 }
      );
    } else {
      const posL = attachments?.thrusterLeft?.position || SHIP_VELOCITY_STATS.thrusterLeft;
      const posR = attachments?.thrusterRight?.position || SHIP_VELOCITY_STATS.thrusterRight;
      nozzleSpecs.push(
        { pos: posL, radius: 0.38, len: 2.6, innerR: 0.18, innerLen: 1.5 },
        { pos: posR, radius: 0.38, len: 2.6, innerR: 0.18, innerLen: 1.5 }
      );
    }

    for (const spec of nozzleSpecs) {
      const nozzleGroup = new THREE.Group();
      nozzleGroup.position.copy(spec.pos);

      const outerGeo = new THREE.ConeGeometry(spec.radius, spec.len, 16, 1, true);
      outerGeo.rotateX(Math.PI / 2);
      outerGeo.translate(0, 0, spec.len * 0.5);
      const outerMat = new THREE.MeshBasicMaterial({
        color: outerColor,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      nozzleGroup.add(outerMesh);

      const innerGeo = new THREE.ConeGeometry(spec.innerR, spec.innerLen, 12, 1, true);
      innerGeo.rotateX(Math.PI / 2);
      innerGeo.translate(0, 0, spec.innerLen * 0.5);
      const innerMat = new THREE.MeshBasicMaterial({
        color: innerColor,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      nozzleGroup.add(innerMesh);

      const ringGeo = new THREE.RingGeometry(spec.radius * 0.52, spec.radius * 0.94, 20);
      const ringMat = new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.z = 0.06;
      ringMesh.scale.set(plumeScaleX, plumeScaleY, 1);
      nozzleGroup.add(ringMesh);

      cones.push({ outerMesh, outerMat, innerMesh, innerMat, ringMesh, ringMat });
      group.add(nozzleGroup);
    }

    const thrustLight = new THREE.PointLight(
      outerColor,
      0,
      isTitan ? 11.0 : isPhantom ? 9.5 : 9.0,
      2
    );
    thrustLight.position.set(
      0,
      isTitan ? 1.75 : isPhantom ? 1.34 : 1.53,
      isTitan ? 7.35 : isPhantom ? 6.25 : 6.4
    );
    group.add(thrustLight);
    lights.push(thrustLight);

    const setIntensity = (power, time = 0) => {
      const clamped = Math.max(0, Math.min(1, power));
      const flicker = 0.9 + Math.sin(time * 42) * 0.07 + Math.cos(time * 67) * 0.03;

      for (const c of cones) {
        c.outerMat.opacity = clamped * (isTitan ? 0.68 : isPhantom ? 0.66 : 0.62) * flicker;
        c.innerMat.opacity = clamped * 0.88 * flicker;
        c.ringMat.opacity = clamped * 0.76;
        const stretch = 0.35 + clamped * 0.82 * flicker;
        const widthFactor = 0.85 + clamped * 0.18;
        const innerWidthFactor = 0.8 + clamped * 0.18;
        c.outerMesh.scale.set(widthFactor * plumeScaleX, widthFactor * plumeScaleY, stretch);
        c.innerMesh.scale.set(
          innerWidthFactor * plumeScaleX,
          innerWidthFactor * plumeScaleY,
          stretch * 0.95
        );
      }
      for (const l of lights) {
        l.intensity = clamped * (isTitan ? 3.5 : isPhantom ? 3.2 : 3.0) * flicker;
      }
    };

    return { group, setIntensity };
  }
}
