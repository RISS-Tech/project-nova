/**
 * TitleScene.js
 * Builds the 16:9 deep-space Title environment, curved lower planet with
 * Fresnel atmosphere, drifting asteroids, holographic Ship_Velocity hovering
 * above the START button with smooth pointer-tilt banking, and the orbital
 * Hangar Airlock Gate ahead for seamless camera fly-through.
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

    // World coordinates shared with Fly-through transition into Hangar_Bay (0, 0, 0)
    // Positioned cleanly in the open window between the "PROJECT NOVA" logo and "START" button
    this.heroRestPos = new THREE.Vector3(0, -0.42, this.zoneOffsetZ + 7.4);
    this.heroRestRotY = Math.PI * 0.80; // 3/4 hero showcase facing camera front-left
    this.gateZ = -27.5; // Local Z inside TitleSpaceZone (World Z = +28.5, ahead of Hangar front wall)

    // Animated references
    this.starfield = null;
    this.planetGroup = null;
    this.planetMesh = null;
    this.planetRing = null;
    this.asteroids = [];
    this.gateChevrons = [];
    this.portalCoreSprite = null;
    this.portalEnergy = 0;
    this.targetPortalEnergy = 0;

    // Hero hologram ship (reused smoothly during FLY_THROUGH, Landing_Gear hidden in flight!)
    this.heroShip = null;
    this.heroTrail = null;
    this.heroBaseScale = 0.45; // Calibrated for 11.6m Ship_Velocity v2 unobstructed on Title screen

    // Pointer tilt state (normalized -1..1)
    this.pointer = { x: 0, y: 0 };
    this.smoothPointer = { x: 0, y: 0 };

    this._buildLighting();
    this._buildStarfield();
    this._buildPlanet();
    this._buildAsteroids();
    this._buildEnergyPortal();
  }

  initHeroShip() {
    // Flight-mode hologram: explicitly hides Landing_Gear & centers on FX_Core!
    this.heroShip = this.assetLoader.createVelocityHologram({
      scale: this.heroBaseScale,
      color: 0x00e5ff,
      edgeColor: 0x70f8ff,
      hideLandingGear: true,
      centerOnCore: true,
    });
    this.heroShip.position.copy(this.heroRestPos);
    this.heroShip.rotation.set(0.08, this.heroRestRotY, 0);

    const ty = SHIP_VELOCITY_STATS.thrusterLeft.y - SHIP_VELOCITY_STATS.coreY;
    const tz = SHIP_VELOCITY_STATS.thrusterLeft.z;
    const tx = Math.abs(SHIP_VELOCITY_STATS.thrusterLeft.x);

    // Subtle holo thruster trail cones used during FLY_THROUGH boost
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

    // Subtle idle holographic thruster glow streaks visible on Title screen
    const idleTrailMat = new THREE.MeshBasicMaterial({
      color: 0x3ce8ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const idleGeo = new THREE.ConeGeometry(0.36, 3.6, 12, 1, true);
    idleGeo.rotateX(Math.PI / 2);
    idleGeo.translate(0, 0, 1.8);
    const idleL = new THREE.Mesh(idleGeo, idleTrailMat);
    idleL.position.set(-tx, ty, tz);
    const idleR = new THREE.Mesh(idleGeo, idleTrailMat);
    idleR.position.set(tx, ty, tz);
    this.heroShip.add(idleL, idleR);

    this.world.add(this.heroShip);

    // Vertical holographic projection data beams rising from the START button zone into the ship
    const projGroup = new THREE.Group();
    projGroup.position.set(0, -2.55, 7.4);
    for (let i = -3; i <= 3; i++) {
      const h = 2.0 + (3 - Math.abs(i)) * 0.34;
      const beam = new THREE.Mesh(
        new THREE.PlaneGeometry(0.08, h),
        new THREE.MeshBasicMaterial({
          color: 0x2ce4ff,
          transparent: true,
          opacity: 0.22 - Math.abs(i) * 0.025,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.position.set(i * 0.42, h * 0.5 - 1.1, 0);
      projGroup.add(beam);
    }
    this.projectorBeams = projGroup;
    this.group.add(projGroup);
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
    if (!this.heroShip) return;
    this.heroShip.visible = true;
    this.heroShip.position.copy(this.heroRestPos);
    this.heroShip.rotation.set(0.08, this.heroRestRotY, 0);
    this.heroShip.scale.setScalar(this.heroBaseScale);
    this.setHeroBoostIntensity(0);
    this.targetPortalEnergy = 0;
    this.portalEnergy = 0;
  }

  update(dt, elapsed, isTitleActive) {
    // Smooth pointer interpolation
    const damp = 1 - Math.exp(-dt * 6.5);
    this.smoothPointer.x += (this.pointer.x - this.smoothPointer.x) * damp;
    this.smoothPointer.y += (this.pointer.y - this.smoothPointer.y) * damp;

    // Gentle starfield drift
    if (this.starfield) {
      this.starfield.rotation.y = elapsed * 0.008;
      this.starfield.rotation.x = Math.sin(elapsed * 0.04) * 0.015;
    }

    // Rotate planet & ring
    if (this.planetMesh) {
      this.planetMesh.rotation.y = elapsed * 0.025;
    }
    if (this.planetRing) {
      this.planetRing.rotation.z = elapsed * 0.018;
    }

    // Drift and tumble asteroids
    for (const ast of this.asteroids) {
      ast.mesh.position.x += ast.velocity.x * dt;
      ast.mesh.position.y += ast.velocity.y * dt;
      ast.mesh.position.z += ast.velocity.z * dt;
      ast.mesh.rotation.x += ast.spin.x * dt;
      ast.mesh.rotation.y += ast.spin.y * dt;
      ast.mesh.rotation.z += ast.spin.z * dt;

      // Wrap smoothly across horizontal space bounds
      if (ast.mesh.position.x > 34) ast.mesh.position.x = -34;
      if (ast.mesh.position.x < -34) ast.mesh.position.x = 34;
      if (ast.mesh.position.y > 16) ast.mesh.position.y = -6;
      if (ast.mesh.position.y < -6) ast.mesh.position.y = 16;
    }

    // Animate Hexagonal Energy Portal Rings & Core Surge (no solid bulkhead or door panels)
    const energyLerp = 1 - Math.exp(-dt * 4.5);
    this.portalEnergy += (this.targetPortalEnergy - this.portalEnergy) * energyLerp;

    for (let i = 0; i < this.gateChevrons.length; i++) {
      const ring = this.gateChevrons[i];
      const mat = ring.material;
      const waveSpeed = 5.0 + this.portalEnergy * 7.5;
      const wave = Math.sin(elapsed * waveSpeed - i * 0.75) * 0.5 + 0.5;
      mat.opacity = 0.24 + wave * (0.48 + this.portalEnergy * 0.28);
      ring.rotation.z = Math.PI / 6 + Math.sin(elapsed * 0.45 + i * 0.4) * (0.04 + this.portalEnergy * 0.08);
      const pulseScale = 1.0 + this.portalEnergy * 0.06 * wave;
      ring.scale.setScalar(pulseScale);
    }

    if (this.portalCoreSprite) {
      const corePulse = 0.85 + Math.sin(elapsed * 8.0) * 0.15;
      this.portalCoreSprite.material.opacity = (0.14 + this.portalEnergy * 0.72) * corePulse;
      const coreScale = 12.5 + this.portalEnergy * 6.5;
      this.portalCoreSprite.scale.set(coreScale, coreScale, 1);
    }

    // Title Screen hero hologram hover + responsive wing tilt
    if (this.projectorBeams) {
      this.projectorBeams.visible = isTitleActive;
      if (isTitleActive) {
        this.projectorBeams.position.x = this.smoothPointer.x * 0.35;
      }
    }
    if (isTitleActive && this.heroShip) {
      const hoverY = Math.sin(elapsed * 2.1) * 0.22;
      const hoverX = Math.cos(elapsed * 1.15) * 0.14;

      this.heroShip.position.set(
        this.heroRestPos.x + hoverX + this.smoothPointer.x * 0.65,
        this.heroRestPos.y + hoverY - this.smoothPointer.y * 0.32,
        this.heroRestPos.z
      );

      // Wing roll/pitch/yaw tilt following mouse or touch
      const targetPitch = 0.08 + this.smoothPointer.y * 0.26 + Math.sin(elapsed * 1.6) * 0.03;
      const targetYaw = this.heroRestRotY + this.smoothPointer.x * 0.34;
      const targetRoll = -this.smoothPointer.x * 0.42 + Math.sin(elapsed * 1.3) * 0.04;

      this.heroShip.rotation.set(targetPitch, targetYaw, targetRoll);

      // Subtle holographic scan flicker
      const holo = this.heroShip.userData.holoMaterials;
      if (holo) {
        const flicker = 0.88 + Math.sin(elapsed * 14) * 0.05 + Math.cos(elapsed * 29) * 0.03;
        holo.edge.opacity = 0.88 * flicker;
        holo.fill.opacity = 0.12 + Math.sin(elapsed * 3.5) * 0.025;
      }
    }
  }

  _buildLighting() {
    const sunLight = new THREE.DirectionalLight(0xcbe8ff, 2.2);
    sunLight.position.set(18, 22, 16);
    this.group.add(sunLight);

    const goldRim = new THREE.DirectionalLight(0xffb84d, 1.1);
    goldRim.position.set(-20, 8, -10);
    this.group.add(goldRim);

    const spaceAmbient = new THREE.HemisphereLight(0x3a7bd5, 0x071022, 0.9);
    this.group.add(spaceAmbient);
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
      // Distribute in a giant spherical shell around the entire world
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
    this.group.add(this.starfield);

    // Subtle cosmic nebula glow planes in far background
    const nebulaCanvas = document.createElement('canvas');
    nebulaCanvas.width = 256;
    nebulaCanvas.height = 256;
    const ctx = nebulaCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0, 175, 255, 0.34)');
    grad.addColorStop(0.45, 'rgba(18, 66, 155, 0.16)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const nebulaTex = new THREE.CanvasTexture(nebulaCanvas);
    const nebulaSprite1 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: nebulaTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    nebulaSprite1.position.set(-28, 14, -90);
    nebulaSprite1.scale.set(90, 60, 1);
    this.group.add(nebulaSprite1);

    const goldCanvas = document.createElement('canvas');
    goldCanvas.width = 256;
    goldCanvas.height = 256;
    const gctx = goldCanvas.getContext('2d');
    const ggrad = gctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    ggrad.addColorStop(0, 'rgba(245, 185, 66, 0.25)');
    ggrad.addColorStop(0.5, 'rgba(120, 75, 25, 0.1)');
    ggrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    gctx.fillStyle = ggrad;
    gctx.fillRect(0, 0, 256, 256);

    const nebulaSprite2 = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(goldCanvas),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    nebulaSprite2.position.set(32, 10, -105);
    nebulaSprite2.scale.set(85, 55, 1);
    this.group.add(nebulaSprite2);
  }

  _buildPlanet() {
    this.planetGroup = new THREE.Group();
    // Large horizon planet curving below the 16:9 Title viewport
    this.planetGroup.position.set(0, -45.2, -10);

    // Procedural planet surface texture (deep ocean blue, cloud bands, subtle gold city lights)
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
    baseGrad.addColorStop(0.0, '#0a2348');
    baseGrad.addColorStop(0.25, '#0c356a');
    baseGrad.addColorStop(0.5, '#071f42');
    baseGrad.addColorStop(0.75, '#0d3b75');
    baseGrad.addColorStop(1.0, '#05142c');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // Swirling atmospheric cloud bands
    for (let i = 0; i < 65; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 512;
      const w = 120 + Math.random() * 260;
      const h = 8 + Math.random() * 24;
      const alpha = 0.05 + Math.random() * 0.14;
      ctx.fillStyle = `rgba(110, 215, 255, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, (Math.random() - 0.5) * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle glowing gold/cyan orbital colony lights on the dark curvature
    for (let i = 0; i < 110; i++) {
      const x = Math.random() * 1024;
      const y = 70 + Math.random() * 340;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 205, 105, 0.55)' : 'rgba(65, 225, 255, 0.45)';
      ctx.fillRect(x, y, 2 + Math.random() * 3, 2);
    }

    const planetTex = new THREE.CanvasTexture(canvas);
    planetTex.wrapS = THREE.RepeatWrapping;

    const planetGeo = new THREE.SphereGeometry(41.5, 64, 48);
    const planetMat = new THREE.MeshStandardMaterial({
      map: planetTex,
      roughness: 0.78,
      metalness: 0.15,
      emissive: new THREE.Color(0x062044),
      emissiveIntensity: 0.55,
    });
    this.planetMesh = new THREE.Mesh(planetGeo, planetMat);
    this.planetGroup.add(this.planetMesh);

    // Fresnel glowing cyan atmosphere rim shader
    const atmoGeo = new THREE.SphereGeometry(42.9, 64, 48);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x28d6ff) },
        uGold: { value: new THREE.Color(0xf5b942) },
      },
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
        uniform vec3 uGold;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 3.4);
          vec3 col = mix(uColor, uGold, smoothstep(0.65, 1.0, fresnel) * 0.35);
          gl_FragColor = vec4(col, fresnel * 0.92);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    this.planetGroup.add(atmoMesh);

    // Stylized orbital planet ring
    const ringGeo = new THREE.RingGeometry(48.5, 58.0, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3ecbff,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.planetRing = new THREE.Mesh(ringGeo, ringMat);
    this.planetRing.rotation.x = Math.PI * 0.44;
    this.planetRing.rotation.y = 0.14;
    this.planetGroup.add(this.planetRing);

    this.group.add(this.planetGroup);
  }

  _buildAsteroids() {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x38465d,
      roughness: 0.88,
      metalness: 0.22,
      flatShading: true,
    });

    const count = 26;
    for (let i = 0; i < count; i++) {
      const radius = 0.24 + Math.random() * 0.82;
      const geo = new THREE.IcosahedronGeometry(radius, 0);

      // Irregular craggy asteroid deformation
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

      // Keep the central flight corridor clear so asteroids never clip the ship or hangar door
      const side = i % 2 === 0 ? 1 : -1;
      const x = side * (6.5 + Math.random() * 24);
      const y = -3.2 + Math.random() * 14.5;
      const z = -18 + Math.random() * 30;
      mesh.position.set(x, y, z);

      this.group.add(mesh);

      this.asteroids.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 1.15),
          (Math.random() - 0.5) * 0.25,
          0
        ),
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 0.7
        ),
      });
    }
  }

  /**
   * Builds a pure Hexagonal Energy Portal tunnel floating cleanly in deep space
   * (zero solid rectangular bulkhead walls or door slabs).
   */
  _buildEnergyPortal() {
    const portalGroup = new THREE.Group();
    portalGroup.name = 'Hex_Energy_Portal';
    portalGroup.position.set(0, 1.5, this.gateZ);

    // 8 Nested Hexagonal Portal Rings forming a deep glowing flight tunnel
    const ringCount = 8;
    for (let i = 0; i < ringCount; i++) {
      const zOff = 13.5 - i * 3.4;
      const radius = 5.75 - i * 0.18;
      const thickness = i === ringCount - 1 ? 0.28 : 0.18;
      const ringGeo = new THREE.RingGeometry(radius, radius + thickness, 6);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x00e5ff : 0xffb300,
        transparent: true,
        opacity: 0.45,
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

    // Soft circular radial energy glow at the far end of the hexagonal tunnel (zero square edges)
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
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.portalCoreSprite.position.set(0, 0.4, -11.5);
    this.portalCoreSprite.scale.set(12.5, 12.5, 1);
    portalGroup.add(this.portalCoreSprite);

    this.group.add(portalGroup);
  }
}
