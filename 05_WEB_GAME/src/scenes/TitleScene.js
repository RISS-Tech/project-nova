/**
 * TitleScene.js
 * Layered 3D Parallax Diorama Title Scene:
 *  - Far Background: Starfield, nebulas, distant drifting asteroids & slowly rotating Dyson Core mega-ring
 *  - Midground: Procedural 3D Cryo Leviathan dreadnought (icy cyan-steel) floating smoothly
 *  - Foreground: Real 3D Boss_NovaSovereign.glb (crimson-gold) with pulsing Singularity core + thruster FX
 *  - Interactive mouse/touch parallax with full prefers-reduced-motion support
 *  - Preserves Holographic Ship_Velocity & Hex_Energy_Portal for seamless FLY_THROUGH -> Hangar Bay
 */

import * as THREE from 'three';
import { SHIP_VELOCITY_STATS } from '../core/AssetLoader.js';

export class TitleScene {
  constructor(worldScene, assetLoader) {
    this.world = worldScene;
    this.assetLoader = assetLoader;

    // Offset TitleSpaceZone along +Z so Hangar_Bay sits natively at World (0, 0, 0)
    this.zoneOffsetZ = 56.0;

    this.group = new THREE.Group();
    this.group.name = 'TitleSpaceZone';
    this.group.position.set(0, 0, this.zoneOffsetZ);
    this.world.add(this.group);

    // Reduced-motion accessibility preference
    this.reducedMotion = false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = Boolean(mq.matches);
      const onMotionChange = (e) => {
        this.reducedMotion = Boolean(e.matches);
      };
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMotionChange);
      else if (typeof mq.addListener === 'function') mq.addListener(onMotionChange);
    }

    // World coordinates shared with Fly-through transition into Hangar_Bay (0, 0, 0)
    this.heroRestPos = new THREE.Vector3(0, -0.42, this.zoneOffsetZ + 7.4);
    this.heroRestRotY = Math.PI * 0.80;
    this.gateZ = -27.5;

    // 3 Parallax Depth Layers
    this.farLayer = new THREE.Group();
    this.farLayer.name = 'Title_Parallax_Far';
    this.midLayer = new THREE.Group();
    this.midLayer.name = 'Title_Parallax_Mid';
    this.fgLayer = new THREE.Group();
    this.fgLayer.name = 'Title_Parallax_Foreground';
    this.group.add(this.farLayer, this.midLayer, this.fgLayer);

    // Animated references
    this.starfield = null;
    this.dysonGroup = null;
    this.dysonRings = [];
    this.dysonCoreMat = null;
    this.dysonCoronaSprite = null;
    this.cryoGroup = null;
    this.cryoCoreMat = null;
    this.cryoThrusters = [];
    this.sovereignRoot = null;
    this.sovereignBasePos = new THREE.Vector3(4.8, -1.75, 4.4);
    this.sovereignBaseRot = new THREE.Euler(0.26, 0.58, 0.16);
    this.cryoBasePos = new THREE.Vector3(0.55, 1.50, -8.5);
    this.cryoBaseRot = new THREE.Euler(0.22, 0.52, 0.14);

    this.asteroids = [];
    this.fgAsteroids = [];
    this.portalGroup = null;
    this.gateChevrons = [];
    this.portalCoreSprite = null;
    this.portalEnergy = 0;
    this.targetPortalEnergy = 0;
    this.flythroughMode = false;

    // Hero hologram ship (used exclusively during FLY_THROUGH transition -> Hangar)
    this.heroShip = null;
    this.heroTrail = null;
    this.heroBaseScale = 0.45;

    // Pointer parallax state (normalized -1..1)
    this.pointer = { x: 0, y: 0 };
    this.smoothPointer = { x: 0, y: 0 };

    this._buildLighting();
    this._buildStarfield();
    this._buildDysonCoreDiorama();
    this._buildAsteroids();
    this._buildCryoLeviathanDiorama();
    this._buildForegroundAsteroids();
    this._buildEnergyPortal();
  }

  isReducedMotion() {
    return this.reducedMotion;
  }

  initHeroShip() {
    // 1. Flight-mode hologram (hidden on Title Diorama, revealed during FLY_THROUGH)
    this.heroShip = this.assetLoader.createVelocityHologram({
      scale: this.heroBaseScale,
      color: 0x00e5ff,
      edgeColor: 0x70f8ff,
      hideLandingGear: true,
      centerOnCore: true,
    });
    this.heroShip.position.copy(this.heroRestPos);
    this.heroShip.rotation.set(0.08, this.heroRestRotY, 0);
    this.heroShip.visible = false;

    const ty = SHIP_VELOCITY_STATS.thrusterLeft.y - SHIP_VELOCITY_STATS.coreY;
    const tz = SHIP_VELOCITY_STATS.thrusterLeft.z;
    const tx = Math.abs(SHIP_VELOCITY_STATS.thrusterLeft.x);

    const trailGroup = new THREE.Group();
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trailGeo = new THREE.ConeGeometry(0.45, 5.2, 12, 1, true);
    trailGeo.rotateX(Math.PI / 2);
    trailGeo.translate(0, 0, 2.6);

    const trailL = new THREE.Mesh(trailGeo, trailMat);
    trailL.position.set(-tx, ty, tz);
    const trailR = new THREE.Mesh(trailGeo, trailMat);
    trailR.position.set(tx, ty, tz);
    trailGroup.add(trailL, trailR);

    this.heroShip.add(trailGroup);
    this.heroTrail = { group: trailGroup, material: trailMat, left: trailL, right: trailR };
    this.world.add(this.heroShip);

    // 2. Foreground Hero Dreadnought: Real 3D Boss_NovaSovereign.glb
    this._initDioramaSovereign();
  }

  _initDioramaSovereign() {
    if (this.sovereignRoot) return;
    const sov = this.assetLoader.createBossModel('nova_sovereign');
    sov.position.copy(this.sovereignBasePos);
    sov.rotation.copy(this.sovereignBaseRot);
    // createBossModel already scales inner GLB by 0.39 -> multiply by 0.85 (~9.4m showcase dreadnought)
    sov.scale.setScalar(0.85);
    this.fgLayer.add(sov);
    this.sovereignRoot = sov;
  }

  setDioramaFlythroughMode(active) {
    this.flythroughMode = Boolean(active);
    this.midLayer.visible = !this.flythroughMode;
    this.fgLayer.visible = !this.flythroughMode;
    if (this.dysonGroup) {
      this.dysonGroup.visible = !this.flythroughMode;
    }
    if (this.portalGroup) {
      this.portalGroup.visible = this.flythroughMode || this.portalEnergy > 0.02;
    }
  }

  setPointer(nx, ny) {
    this.pointer.x = Math.max(-1, Math.min(1, nx));
    this.pointer.y = Math.max(-1, Math.min(1, ny));
  }

  setDoorOpen(openFraction) {
    this.targetPortalEnergy = Math.max(0, Math.min(1, openFraction));
  }

  setPortalEnergy(power) {
    this.targetPortalEnergy = Math.max(0, Math.min(1, power));
  }

  setHeroVisible(visible) {
    if (this.heroShip) this.heroShip.visible = visible;
  }

  setHeroBoostIntensity(intensity, time = 0) {
    if (!this.heroTrail) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    const pulse = 0.85 + Math.sin(time * 38) * 0.15;
    this.heroTrail.material.opacity = clamped * 0.72 * pulse;
    const zScale = 0.4 + clamped * 1.4 * pulse;
    this.heroTrail.left.scale.set(1, 1, zScale);
    this.heroTrail.right.scale.set(1, 1, zScale);
  }

  resetHeroToTitle() {
    this.targetPortalEnergy = 0;
    this.portalEnergy = 0;
    this.setDioramaFlythroughMode(false);
    if (this.heroShip) {
      this.heroShip.visible = false;
      this.heroShip.position.copy(this.heroRestPos);
      this.heroShip.rotation.set(0.08, this.heroRestRotY, 0);
      this.heroShip.scale.setScalar(this.heroBaseScale);
      this.setHeroBoostIntensity(0);
    }
  }

  update(dt, elapsed, isTitleActive) {
    const reduced = this.reducedMotion;

    // Smooth pointer interpolation (halted under prefers-reduced-motion)
    if (reduced) {
      this.smoothPointer.x = 0;
      this.smoothPointer.y = 0;
    } else {
      const damp = 1 - Math.exp(-dt * 6.5);
      this.smoothPointer.x += (this.pointer.x - this.smoothPointer.x) * damp;
      this.smoothPointer.y += (this.pointer.y - this.smoothPointer.y) * damp;
    }

    const px = this.smoothPointer.x;
    const py = this.smoothPointer.y;

    // Interactive 3-Layer Depth Parallax (Far 0.18x | Mid 0.50x | Foreground 1.00x)
    if (isTitleActive && !this.flythroughMode) {
      this.farLayer.position.set(px * 0.50, -py * 0.26, 0);
      this.midLayer.position.set(px * 1.25, -py * 0.62, 0);
      this.fgLayer.position.set(px * 2.20, -py * 1.05, 0);
    } else {
      this.farLayer.position.set(0, 0, 0);
      this.midLayer.position.set(0, 0, 0);
      this.fgLayer.position.set(0, 0, 0);
    }

    // Far Layer: gentle starfield drift + slow Dyson Core counter-rotating gyroscopic rings
    if (this.starfield && !reduced) {
      this.starfield.rotation.y = elapsed * 0.005;
      this.starfield.rotation.x = Math.sin(elapsed * 0.03) * 0.012;
    }

    if (this.dysonGroup && this.dysonGroup.visible) {
      if (!reduced) {
        this.dysonRings.forEach((ring, idx) => {
          ring.mesh.rotation.x = ring.baseRot.x + elapsed * ring.speedX;
          ring.mesh.rotation.y = ring.baseRot.y + elapsed * ring.speedY;
          ring.mesh.rotation.z = ring.baseRot.z + elapsed * ring.speedZ;
          void idx;
        });
        if (this.dysonCoronaSprite) {
          const coronaPulse = 0.94 + Math.sin(elapsed * 2.4) * 0.06;
          this.dysonCoronaSprite.scale.set(17.5 * coronaPulse, 17.5 * coronaPulse, 1);
        }
        if (this.dysonCoreMat) {
          this.dysonCoreMat.emissiveIntensity = 1.65 + Math.sin(elapsed * 2.8) * 0.25;
        }
      }
    }

    // Far drifting asteroid debris
    if (!reduced) {
      for (const ast of this.asteroids) {
        ast.mesh.position.x += ast.velocity.x * dt;
        ast.mesh.position.y += ast.velocity.y * dt;
        ast.mesh.rotation.x += ast.spin.x * dt;
        ast.mesh.rotation.y += ast.spin.y * dt;
        ast.mesh.rotation.z += ast.spin.z * dt;

        if (ast.mesh.position.x > 36) ast.mesh.position.x = -12;
        if (ast.mesh.position.x < -12) ast.mesh.position.x = 36;
        if (ast.mesh.position.y > 18) ast.mesh.position.y = -12;
        if (ast.mesh.position.y < -12) ast.mesh.position.y = 18;
      }

      for (const ast of this.fgAsteroids) {
        ast.mesh.rotation.x += ast.spin.x * dt;
        ast.mesh.rotation.y += ast.spin.y * dt;
        ast.mesh.position.y = ast.baseY + Math.sin(elapsed * 0.8 + ast.phase) * 0.16;
      }
    }

    // Midground Layer: Cryo Leviathan gentle icy float + subtle pointer bank
    if (this.cryoGroup && this.midLayer.visible) {
      if (reduced) {
        this.cryoGroup.position.copy(this.cryoBasePos);
        this.cryoGroup.rotation.copy(this.cryoBaseRot);
      } else {
        this.cryoGroup.position.set(
          this.cryoBasePos.x + Math.cos(elapsed * 0.75) * 0.16,
          this.cryoBasePos.y + Math.sin(elapsed * 1.15) * 0.24,
          this.cryoBasePos.z
        );
        this.cryoGroup.rotation.set(
          this.cryoBaseRot.x - py * 0.045 + Math.sin(elapsed * 0.9) * 0.025,
          this.cryoBaseRot.y + px * 0.065,
          this.cryoBaseRot.z + Math.cos(elapsed * 0.85) * 0.02
        );
        if (this.cryoCoreMat) {
          this.cryoCoreMat.emissiveIntensity = 1.65 + Math.sin(elapsed * 3.8) * 0.3;
        }
        const cryoFlicker = 0.85 + Math.sin(elapsed * 34) * 0.15;
        for (const th of this.cryoThrusters) {
          th.scale.set(1, cryoFlicker, 1);
        }
      }
    }

    // Foreground Layer: Real 3D Boss_NovaSovereign.glb with pulsing core energy & thrusters
    if (this.sovereignRoot && this.fgLayer.visible) {
      const ud = this.sovereignRoot.userData || {};
      if (reduced) {
        this.sovereignRoot.position.copy(this.sovereignBasePos);
        this.sovereignRoot.rotation.copy(this.sovereignBaseRot);
      } else {
        this.sovereignRoot.position.set(
          this.sovereignBasePos.x + Math.sin(elapsed * 0.65 + 1.2) * 0.14,
          this.sovereignBasePos.y + Math.sin(elapsed * 1.05) * 0.18,
          this.sovereignBasePos.z
        );
        this.sovereignRoot.rotation.set(
          this.sovereignBaseRot.x - py * 0.065 + Math.sin(elapsed * 0.7) * 0.018,
          this.sovereignBaseRot.y + px * 0.085,
          this.sovereignBaseRot.z + Math.cos(elapsed * 0.8) * 0.015
        );

        const corePulse = 1.35 + Math.sin(elapsed * 4.2) * 0.45;
        for (const m of ud.coreMaterials || []) {
          if (m.emissive) m.emissiveIntensity = corePulse;
        }
        if (ud.coreAuraMesh && ud.coreAuraMat) {
          const s = 1.0 + Math.sin(elapsed * 4.2) * 0.14;
          ud.coreAuraMesh.scale.setScalar(s);
          ud.coreAuraMat.opacity = 0.22 + Math.sin(elapsed * 4.2) * 0.09;
        }
        const thFlicker = 0.86 + Math.sin(elapsed * 38) * 0.14;
        for (const th of ud.thrusterMeshes || []) {
          th.mesh.scale.set(1, 1, thFlicker);
        }
      }
    }

    // Animate Hexagonal Energy Portal Rings & Core Surge (active only during FLY_THROUGH)
    const energyLerp = 1 - Math.exp(-dt * 4.5);
    this.portalEnergy += (this.targetPortalEnergy - this.portalEnergy) * energyLerp;
    if (this.portalGroup) {
      this.portalGroup.visible = this.flythroughMode || this.portalEnergy > 0.02;
    }

    for (let i = 0; i < this.gateChevrons.length; i++) {
      const ring = this.gateChevrons[i];
      const mat = ring.material;
      const waveSpeed = 5.0 + this.portalEnergy * 7.5;
      const wave = Math.sin(elapsed * waveSpeed - i * 0.75) * 0.5 + 0.5;
      mat.opacity = this.portalEnergy * (0.28 + wave * 0.72);
      ring.rotation.z = Math.PI / 6 + Math.sin(elapsed * 0.45 + i * 0.4) * (0.04 + this.portalEnergy * 0.08);
      ring.scale.setScalar(1.0 + this.portalEnergy * 0.06 * wave);
    }

    if (this.portalCoreSprite) {
      const corePulse = 0.85 + Math.sin(elapsed * 8.0) * 0.15;
      this.portalCoreSprite.material.opacity = this.portalEnergy * 0.82 * corePulse;
      const coreScale = 12.5 + this.portalEnergy * 6.5;
      this.portalCoreSprite.scale.set(coreScale, coreScale, 1);
    }
  }

  _buildLighting() {
    const sunLight = new THREE.DirectionalLight(0xcbe8ff, 2.0);
    sunLight.position.set(18, 22, 16);
    this.group.add(sunLight);

    const goldRim = new THREE.DirectionalLight(0xffb84d, 1.35);
    goldRim.position.set(-14, 10, -8);
    this.group.add(goldRim);

    const spaceAmbient = new THREE.HemisphereLight(0x4a8be5, 0x070e1c, 0.92);
    this.group.add(spaceAmbient);

    // Warm crimson-gold accent pool focused on foreground Boss_NovaSovereign
    const sovKey = new THREE.PointLight(0xff6b38, 12.0, 26, 1.5);
    sovKey.position.set(1.5, 2.5, 11.5);
    this.fgLayer.add(sovKey);

    // Icy cyan rim light focused on midground Cryo Leviathan
    const cryoKey = new THREE.PointLight(0x4ee8ff, 14.0, 32, 1.4);
    cryoKey.position.set(-4.5, 4.5, -1.5);
    this.midLayer.add(cryoKey);
  }

  _buildStarfield() {
    const starCount = 2400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);

    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0x9be7ff),
      new THREE.Color(0x52c7ff),
      new THREE.Color(0xffdfa0),
    ];

    for (let i = 0; i < starCount; i++) {
      const radius = 95 + Math.random() * 140;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi) - 35;

      const c = palette[Math.floor(Math.random() * palette.length)];
      const brightness = 0.55 + Math.random() * 0.45;
      colors[i * 3] = c.r * brightness;
      colors[i * 3 + 1] = c.g * brightness;
      colors[i * 3 + 2] = c.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.65,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
    });

    this.starfield = new THREE.Points(geo, mat);
    this.farLayer.add(this.starfield);

    const makeNebulaSprite = (rgba0, rgbaMid, pos, scale) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
      grad.addColorStop(0, rgba0);
      grad.addColorStop(0.45, rgbaMid);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: new THREE.CanvasTexture(c),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      spr.position.set(...pos);
      spr.scale.set(scale[0], scale[1], 1);
      this.farLayer.add(spr);
    };

    makeNebulaSprite('rgba(0, 165, 225, 0.28)', 'rgba(14, 58, 132, 0.12)', [-12, 6, -85], [92, 64]);
    makeNebulaSprite('rgba(245, 165, 58, 0.28)', 'rgba(128, 56, 18, 0.12)', [24, 10, -76], [88, 60]);
    makeNebulaSprite('rgba(220, 42, 68, 0.22)', 'rgba(92, 16, 36, 0.10)', [18, -10, -68], [76, 52]);
  }

  /**
   * Far Background Mega-Structure: Dyson Core gyroscopic rings encircling a glowing solar star.
   */
  _buildDysonCoreDiorama() {
    const dyson = new THREE.Group();
    dyson.name = 'Diorama_Dyson_Core';
    dyson.position.set(14.1, 6.2, -34.0);

    // Central Solar Star + soft radial corona
    this.dysonCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff9a1f,
      emissiveIntensity: 1.7,
      roughness: 0.25,
      metalness: 0.05,
    });
    const sunCore = new THREE.Mesh(new THREE.SphereGeometry(2.75, 24, 18), this.dysonCoreMat);
    dyson.add(sunCore);

    const coronaCanvas = document.createElement('canvas');
    coronaCanvas.width = 256;
    coronaCanvas.height = 256;
    const ctx = coronaCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0.0, 'rgba(255, 246, 200, 0.92)');
    grad.addColorStop(0.28, 'rgba(255, 178, 56, 0.52)');
    grad.addColorStop(0.65, 'rgba(220, 90, 20, 0.16)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    this.dysonCoronaSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(coronaCanvas),
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.dysonCoronaSprite.scale.set(17.5, 17.5, 1);
    dyson.add(this.dysonCoronaSprite);

    // 3 Nested Gunmetal + Solar-Gold Mega-Rings
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x2a3444,
      metalness: 0.72,
      roughness: 0.40,
      transparent: true,
      opacity: 0.84,
    });
    const goldTrimMat = new THREE.MeshBasicMaterial({
      color: 0xffb84d,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const ringSpecs = [
      { r: 7.4, tube: 0.36, seg: 40, rot: [0.45, 0.25, 0.1], spd: [0.02, 0.055, 0.03] },
      { r: 10.6, tube: 0.46, seg: 48, rot: [-0.52, 0.38, 0.65], spd: [-0.015, -0.04, 0.025] },
      { r: 14.0, tube: 0.55, seg: 56, rot: [0.22, -0.28, 0.35], spd: [0.01, 0.022, -0.018] },
    ];

    this.dysonRings = [];
    for (const cfg of ringSpecs) {
      const rGroup = new THREE.Group();
      rGroup.rotation.set(...cfg.rot);

      const frame = new THREE.Mesh(new THREE.TorusGeometry(cfg.r, cfg.tube, 8, cfg.seg), hullMat);
      rGroup.add(frame);

      const trim = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.r - cfg.tube * 0.68, cfg.tube * 0.26, 6, cfg.seg),
        goldTrimMat
      );
      rGroup.add(trim);

      // Architectural anchor pylons spaced around each Dyson Ring
      const pylonCount = 6;
      const pylonGeo = new THREE.BoxGeometry(cfg.tube * 2.2, cfg.tube * 2.8, cfg.tube * 2.4);
      for (let p = 0; p < pylonCount; p++) {
        const ang = (p / pylonCount) * Math.PI * 2;
        const pylon = new THREE.Mesh(pylonGeo, hullMat);
        pylon.position.set(Math.cos(ang) * cfg.r, Math.sin(ang) * cfg.r, 0);
        pylon.rotation.z = ang;
        rGroup.add(pylon);
      }

      dyson.add(rGroup);
      this.dysonRings.push({
        mesh: rGroup,
        baseRot: new THREE.Euler(...cfg.rot),
        speedX: cfg.spd[0],
        speedY: cfg.spd[1],
        speedZ: cfg.spd[2],
      });
    }

    const dysonLight = new THREE.PointLight(0xffb84d, 9.0, 48, 1.4);
    dyson.add(dysonLight);

    this.dysonGroup = dyson;
    this.farLayer.add(dyson);
  }

  /**
   * Midground Dreadnought: Procedural low-poly Cryo Leviathan (icy cyan-steel + crystal wings).
   * Built facing -X (same convention as Nova Bosses) and angled toward lower-left camera view.
   */
  _buildCryoLeviathanDiorama() {
    const cryo = new THREE.Group();
    cryo.name = 'Diorama_Cryo_Leviathan';
    cryo.position.copy(this.cryoBasePos);
    cryo.rotation.copy(this.cryoBaseRot);

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x5c768e,
      metalness: 0.72,
      roughness: 0.32,
      flatShading: true,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x263547,
      metalness: 0.76,
      roughness: 0.38,
      flatShading: true,
    });
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x7ae8ff,
      emissive: 0x1690d8,
      emissiveIntensity: 0.85,
      metalness: 0.25,
      roughness: 0.18,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });
    this.cryoCoreMat = new THREE.MeshStandardMaterial({
      color: 0xb6f8ff,
      emissive: 0x38dcff,
      emissiveIntensity: 1.75,
      roughness: 0.12,
      metalness: 0.1,
    });

    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      cryo.add(m);
    };

    // Main faceted glacial dreadnought hull (-X front -> +X rear, ~10.8m long)
    addBox(6.8, 1.35, 2.35, armorMat, 0.8, 0.0, 0.0);
    addBox(4.4, 0.95, 1.65, darkSteelMat, 1.6, 0.65, 0.0);
    addBox(2.0, 0.85, 1.15, armorMat, 2.6, 1.25, 0.0);
    addBox(0.18, 0.24, 0.88, this.cryoCoreMat, 1.56, 1.32, 0.0); // Bridge visor

    // Twin forked Cryo Pincer Prow Prongs reaching -X
    for (const s of [-1, 1]) {
      addBox(4.8, 0.52, 0.82, armorMat, -2.8, 0.02, s * 1.12, 0, s * 0.08, 0);
      addBox(2.4, 0.34, 0.44, darkSteelMat, -4.6, 0.0, s * 1.02, 0, s * 0.12, 0);
      addBox(3.4, 0.14, 0.18, this.cryoCoreMat, -2.8, 0.28, s * 0.86, 0, s * 0.08, 0);
    }

    // Exposed Glowing Icy Cyan Reactor Orb nestled between twin prongs
    const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.92, 1), this.cryoCoreMat);
    coreOrb.position.set(-1.35, 0.15, 0.0);
    cryo.add(coreOrb);

    // Swept Crystalline Ice Wing Shards (left & right clusters) + Wing Turrets
    const shardGeo = new THREE.ConeGeometry(0.42, 2.45, 5);
    for (const s of [-1, 1]) {
      addBox(2.8, 0.72, 1.75, darkSteelMat, 1.2, 0.15, s * 2.05);
      addBox(1.9, 0.22, 0.22, armorMat, -0.4, 0.38, s * 2.25);
      for (let k = 0; k < 4; k++) {
        const shard = new THREE.Mesh(shardGeo, iceMat);
        shard.position.set(1.4 + k * 0.58, 0.12 + (k % 2) * 0.22, s * (2.9 + k * 0.52));
        shard.rotation.set(s * (1.05 + k * 0.14), 0, -0.48 - k * 0.08);
        shard.scale.setScalar(0.82 + (3 - k) * 0.12);
        cryo.add(shard);
      }
      // Dorsal rear ice crest fin
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.85, 4), iceMat);
      fin.position.set(2.9, 1.55, s * 0.92);
      fin.rotation.set(s * 0.36, 0, -0.35);
      cryo.add(fin);
    }

    // Twin Rear Cryo Engines + Additive Cyan Exhaust Cones pointing +X
    const jetGeo = new THREE.ConeGeometry(0.55, 2.8, 10, 1, true);
    jetGeo.rotateZ(-Math.PI / 2);
    jetGeo.translate(1.4, 0, 0);
    const jetMat = new THREE.MeshBasicMaterial({
      color: 0x38dcff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.cryoThrusters = [];
    for (const s of [-1, 1]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.56, 1.4, 8), darkSteelMat);
      noz.rotation.z = Math.PI / 2;
      noz.position.set(4.3, 0.08, s * 0.95);
      cryo.add(noz);

      const jet = new THREE.Mesh(jetGeo, jetMat);
      jet.position.set(4.95, 0.08, s * 0.95);
      cryo.add(jet);
      this.cryoThrusters.push(jet);
    }

    this.cryoGroup = cryo;
    this.midLayer.add(cryo);
  }

  _buildAsteroids() {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x38465d,
      roughness: 0.88,
      metalness: 0.22,
      flatShading: true,
    });

    const count = 18;
    for (let i = 0; i < count; i++) {
      const radius = 0.24 + Math.random() * 0.72;
      const geo = new THREE.IcosahedronGeometry(radius, 0);

      const posAttr = geo.attributes.position;
      for (let v = 0; v < posAttr.count; v++) {
        const vx = posAttr.getX(v);
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        const noise = 0.72 + Math.abs(Math.sin(vx * 5.3 + vy * 3.7 + vz * 4.1 + i)) * 0.46;
        posAttr.setXYZ(v, vx * noise, vy * noise, vz * noise);
      }
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, rockMat);
      const x = -6 + Math.random() * 38;
      const y = -8 + Math.random() * 22;
      const z = -26 + Math.random() * 18;
      mesh.position.set(x, y, z);

      this.farLayer.add(mesh);

      this.asteroids.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() > 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.85),
          (Math.random() - 0.5) * 0.18,
          0
        ),
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.5) * 0.5
        ),
      });
    }
  }

  /**
   * 4 dark sharp foreground rock silhouettes in bottom-right & corner edges for strong 3D parallax depth.
   */
  _buildForegroundAsteroids() {
    const fgMat = new THREE.MeshStandardMaterial({
      color: 0x1c222e,
      roughness: 0.90,
      metalness: 0.18,
      flatShading: true,
    });
    const specs = [
      { pos: [9.4, -4.7, 5.2], r: 1.05 },
      { pos: [2.2, -5.3, 5.6], r: 0.72 },
      { pos: [10.2, 4.1, 3.8], r: 0.84 },
      { pos: [-7.2, -5.1, 5.4], r: 0.64 },
    ];
    this.fgAsteroids = [];
    specs.forEach((sp, i) => {
      const geo = new THREE.IcosahedronGeometry(sp.r, 0);
      const posAttr = geo.attributes.position;
      for (let v = 0; v < posAttr.count; v++) {
        const vx = posAttr.getX(v);
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        const f = 0.76 + Math.abs(Math.cos(vx * 4.2 + vy * 5.1 + vz * 3.3 + i)) * 0.42;
        posAttr.setXYZ(v, vx * f, vy * f, vz * f);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, fgMat);
      mesh.position.set(...sp.pos);
      this.fgLayer.add(mesh);
      this.fgAsteroids.push({
        mesh,
        baseY: sp.pos[1],
        phase: i * 1.4,
        spin: new THREE.Vector3(0.18 * (i % 2 ? 1 : -1), 0.24, 0.12),
      });
    });
  }

  /**
   * Builds the Hexagonal Energy Portal tunnel used during the FLY_THROUGH transition into Hangar_Bay.
   * Hidden on Title Diorama (portalEnergy === 0) until Play / Hangar is clicked.
   */
  _buildEnergyPortal() {
    const portalGroup = new THREE.Group();
    portalGroup.name = 'Hex_Energy_Portal';
    portalGroup.position.set(0, 1.5, this.gateZ);
    portalGroup.visible = false;

    const ringCount = 8;
    for (let i = 0; i < ringCount; i++) {
      const zOff = 13.5 - i * 3.4;
      const radius = 5.75 - i * 0.18;
      const thickness = i === ringCount - 1 ? 0.28 : 0.18;
      const ringGeo = new THREE.RingGeometry(radius, radius + thickness, 6);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x00e5ff : 0xffb300,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const chevron = new THREE.Mesh(ringGeo, ringMat);
      chevron.position.set(0, 0.4, zOff);
      chevron.rotation.z = Math.PI / 6;
      portalGroup.add(chevron);
      this.gateChevrons.push(chevron);
    }

    const coreCanvas = document.createElement('canvas');
    coreCanvas.width = 256;
    coreCanvas.height = 256;
    const ctx = coreCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
    grad.addColorStop(0.0, 'rgba(225, 252, 255, 0.95)');
    grad.addColorStop(0.28, 'rgba(0, 229, 255, 0.55)');
    grad.addColorStop(0.62, 'rgba(0, 145, 255, 0.16)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    this.portalCoreSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(coreCanvas),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.portalCoreSprite.position.set(0, 0.4, -11.5);
    this.portalCoreSprite.scale.set(12.5, 12.5, 1);
    portalGroup.add(this.portalCoreSprite);

    this.portalGroup = portalGroup;
    this.group.add(portalGroup);
  }
}
