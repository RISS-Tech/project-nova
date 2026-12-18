# PROJECT NOVA — Project Handoff & Milestone Summary

**Milestone Checkpoint:** Dual Playable Ships (`VELOCITY` + `TITAN`), Hangar Progression & 3D Trophy, Mobile Landscape Responsive PWA, Full Stage 1 Core Loop & Cloudflare Pages Production Deploy  
**Build Verification:** `npm run build` PASS (Vite 6, 29 modules, 0 errors)  
**Deployment Status:** Live Online on **Cloudflare Pages** (auto-deployed from GitHub `main`)  
**Workspace Root:** `D:\workflow\PROJECT_NOVA`

---

## 1. Completed Core Game Loop (`05_WEB_GAME/` — Three.js + Vite)

**End-to-End Playable Loop:**  
`TITLE (Hexagonal Energy Portal)` → `3D Interactive Hangar Bay 01 (VELOCITY / TITAN Selector + Upgrades)` → `CONFIRM & LAUNCH` → `STAGE 1: ORBITAL PERIMETER (Waves 1–3)` → `BOSS WARNING + BOSS FIGHT (Void Harbinger)` → `STAGE 1 CLEAR (+2,500 Bonus + Credits + 3D Trophy Unlock)` / `GAME OVER` → `PLAY AGAIN / RETRY` or `RETURN TO HANGAR`

### A. Title Screen & 3D Interactive Hangar (`TitleScene.js`, `HangarScene.js`, `main.js`)
- **Title Screen:** Deep-space parallax starfield, Fresnel planet horizon, asteroids, `Ship_Velocity` hologram (`Landing_Gear` hidden), and pure 8-ring **Hexagonal Energy Portal** fly-through transition with smooth warp flash into the Hangar.
- **3D Hangar Bay Hub `(0, 0, 0)`:** `Hangar_Bay.glb` with **both `Ship_Velocity.glb` v2 and `Ship_Titan.glb`** parked flush on `LANDING_PAD` (`Y = 0.000m`), rigged `WELDING_ARM_RIG` on floor (`Y = -0.200m`) with `Torch_Tip` sparks, and patrolling rigged `MAINT_DRONE` (`Bone_Drone_Root → Claw_Arm_L / Claw_Arm_R`).
- **Dual-Ship Nano-Assembly & Theme Switching:** Tapping **`[ VELOCITY ]`** or **`[ TITAN ]`** swaps the active 3D ship & hologram wireframe on `LANDING_PAD`, runs the animated Nano-Assembly scan (`#00E5FF` Cyan for `VELOCITY` / `#FF6B10` Crimson-Orange for `TITAN`), ignites ship-specific thruster plumes, and dynamically updates HUD callouts, 28-LED segmented bar, and Upgrades panel. (`[ PHANTOM ]` remains a locked violet holographic prototype.)
- **Controls & Raycaster:** Clamped interior `OrbitControls`, capture-phase **Drag-to-Rotate Ship** (360° Y-axis for both `SHIP_VELOCITY` and `SHIP_TITAN`), and 7-target Raycaster (`SHIP_VELOCITY`, `SHIP_TITAN`, `LANDING_PAD`, `BAY_WINDOW`, `TROPHY_STAND`, `BANNER_SLOT_01`, `BANNER_SLOT_02`).
- **Atmospheric Lighting:** `ACESFilmicToneMapping`, calibrated `UnrealBloomPass`, `RoomEnvironment` PMREM, GLSL **Volumetric Spotlight Cone** over `TROPHY_STAND`, 3-layer cosmic nebula outside transparent `BAY_WINDOW`, and dark-glass HUD panels.

### B. Playable Ships & Combat Differentiation (`AssetLoader.js`, `GameState.js`, `GameplayScene.js`)
- Unified `AssetLoader.createShipModel(shipId, options)` & `createShipHologram(shipId, options)` supporting `hideLandingGear: true`, `centerOnCore: true`, and full Attachment Empties (`FX_Core`, `Muzzle_Primary_L/R`, `Muzzle_Missile_L/R`, `FX_Thruster_L/R/Main`).

| Attribute | CLASS 01: `VELOCITY` (Interceptor) | CLASS 02: `TITAN` (Heavy Gunship) |
| :--- | :---: | :---: |
| **3D Model & Polycount** | `Ship_Velocity.glb` (`2,988 tris`, `148.85 KB`) | **`Ship_Titan.glb` (`3,148 tris`, `173.77 KB`)** |
| **Hull Armor (LV.1 / LV.2 / LV.3)** | `100` / `125` / `150 HP` | **`160` / `200` / `240 HP`** |
| **Primary Weapon (LV.1 / LV.2 / LV.3)** | Twin Nova Cyan Lasers (`15` / `19` / `24 DMG`, `0.14s`) | **Twin Heavy Plasma Cannons** (`24` / `30` / `38 DMG`, `0.24s`, `#FF6B10`/`#FFB300`) |
| **Secondary Weapon** | — | **Twin Soft-Homing Micro-Missiles** (`35` / `40` / `46 DMG` every `1.8s`, Object Pool 24) |
| **Move Speed (LV.1 / LV.2 / LV.3)** | `1.00x` / `1.15x` / `1.30x` | **`0.78x` / `0.90x` / `1.01x`** |
| **Thrusters & VFX** | 2x Cyan Plumes (`#00E5FF`) | **3x Amber-Orange Siege Plumes** (`#FF6B10` / `#FFB300`) |
| **Shield Dome / Spread Buff** | `1.00x` Dome / 5-Way Amber Spread | **`1.24x` Heavy Dome / 5-Way Heavy Molten Spread** |

- **Responsive Dual Controls:** Keyboard (`WASD` / Arrow Keys) + Mouse/Touch drag-follow (`touch-action: none` mobile-ready) + Auto-Fire toggle (`[F]` key / HUD button).

### C. Hangar Progression, Persistent Upgrades & 3D Trophy (`GameState.js`, `HangarScene.js`, `UIManager.js`)
- **Persistent Progression (`localStorage`):** Automatically saves Pilot **Credits (`CR`)**, **High Score**, **`stage1Cleared`** victory flag, and **LV.1–3 Upgrades** (`HULL ARMOR`, `WEAPON OUTPUT`, `THRUSTER DRIVE` — `300 CR` for LV.2, `700 CR` for LV.3).
- **Dynamic Per-Ship Scaling:** Upgrade multipliers apply live on top of the selected ship's Base Stats (`VELOCITY` or `TITAN`) and trigger a 3D glowing pulse ring + `playUpgradeSuccess()` on upgrade.
- **3D Stage 1 Victory Trophy:** Clearing Stage 1 (`Boss_VoidHarbinger` defeated) awards `+200 CR` Clear Bonus + Score Credits and permanently unlocks the rotating holographic/gold **3D Stage 1 Victory Trophy** standing inside the volumetric spotlight on `TROPHY_STAND`.

### D. Mobile Landscape Responsive UI & PWA (`main.css`, `UIManager.js`, `index.html`, `manifest.webmanifest`)
- **Full Mobile Landscape Support (`<= 960px` / `<= 540px` H, tested for `844×390` & `740×320`):**
  - Uses **`100dvh`** dynamic viewport height and **`env(safe-area-inset-*)`** Safe Area padding for notched phones.
  - Compact single-row Hangar bottom dock (3 ship cards + segmented bar + launch button with zero overlap), collapsible mobile **Upgrades Drawer** toggle, and slim edge-anchored Gameplay HUD.
- **PWA Manifest & Fullscreen Toggle:** Configured `manifest.webmanifest` (`display: fullscreen`, `orientation: landscape`) plus dedicated **Fullscreen Toggle (`⛶`)** buttons across Title, Hangar, and Gameplay HUD (with safe non-blocking fullscreen request on touch `START`).

### E. Enemy Waves, Stage 1 Boss Fight & Power-Ups (`GameplayScene.js`)
- **3 Active Enemy Classes (Pre-allocated Object Pools, Facing `-X` Left):**
  | Enemy | GLB (`public/assets/models/enemies/`) | Scene Scale | HP | Score | Drop Rate | Behavior |
  | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
  | **`ScoutDrone`** | `ScoutDrone.glb` (`448 tris`) | `0.86` | `30` | `100` | `15%` | Fast 3–5 ship Sine Wave formations with dynamic roll banking |
  | **`StrikerGunship`** | `StrikerGunship.glb` (`638 tris`) | `0.72` | `90` | `250` | `35%` | Mid-range hover & strafe; fires aimed 2-round `#FF4D4D` plasma bursts |
  | **`MountedTurret`** | `MountedTurret.glb` (`512 tris`) | `0.85` | `130` | `350` | `45%` | Drifts on top/bottom station debris slabs; aims `Turret_Head` & fires dual `#FFB300` shots |
- **Stage 1 Boss (`Boss_VoidHarbinger.glb` — `2,800 HP`, 2 Phases):** Triggers after Wave 3 with `2.5s` warning siren → Phase 1 (5-Way Spread + 3-Round Twin Railgun) → Phase 2 Enraged (`≤ 50% HP`: **Heavy Void Beam** with `0.82s` Telegraph Line + 7-Way Fan + 4-Round Railgun + guaranteed helper drop) → 6 Chain Explosions + `+2,500` Bonus + Stage Clear Rewards.
- **Power-Up Drops (Object-Pooled + `7.4m` Magnet Pull):** `HEAL` (`+30 Hull`), `SHIELD` (`10s / 2 Hits` 3D geodesic dome scaled per ship), and `SPREAD LASER` (`10s` 5-Way Spread / Heavy Spread).

### F. Hybrid Procedural Audio & Synthwave Soundtrack (`AudioManager.js`, `SynthBGM.js`)
- **Procedural 4-Track Synthwave Sequencer (`SynthBGM.js`):** Lookahead scheduler (`bgm_title` 120 BPM, `bgm_hangar` 85 BPM, `bgm_stage1` 130 BPM, `bgm_boss` 150 BPM) with `~1.0s` crossfade and optional `.mp3` override in `public/assets/audio/bgm/`.
- **Dual Audio Mixer:** Independent **MUSIC** and **FX** sliders + Master Mute (`localStorage` persisted) + `[ TEST BOSS WARNING ]` diagnostic button.
- **Complete Procedural SFX Suite:** UI Hover/Click/Hologram, Start Portal Warp, Hangar Ambience, Nano-Assembly + Complete Chime, Upgrade Success, Launch Ignition, Velocity Twin Laser (`playLaserShot`), **Titan Heavy Plasma Cannon (`playHeavyCannonShot`)**, **Titan Twin Missile Launch (`playMissileLaunch`)**, Enemy Hit/Explosion, Player Hit, Power-Up Pickups, Shield Break, Boss Warning Siren, Boss Beam Charge/Fire, and Victory Chime.

---

## 2. Ready-to-Use 3D Assets Summary (Blender 5.3 → glTF 2.0 `.glb`)

| Category | Asset | Triangles | GLB Size | Status |
| :--- | :--- | :---: | :---: | :--- |
| **Environment** | `Hangar_Bay.glb` / `Hangar_Props.glb` (2 Rigs) | `8,992` / `8,508` | `453 KB` / `588 KB` | Live in Hangar |
| **Player Ship 01** | `Ship_Velocity.glb` (Hybrid v2 + `Landing_Gear`) | `2,988` (`PASS`) | `148.85 KB` | Live in Title, Hangar & Stage 1 |
| **Player Ship 02** | **`Ship_Titan.glb`** (Heavy Gunship + 3 Thrusters + `Landing_Gear`) | **`3,148` (`PASS`)** | **`173.77 KB`** | **Live in Hangar & Stage 1** |
| **Enemies** | `ScoutDrone.glb`, `StrikerGunship.glb`, `MountedTurret.glb` | `448` / `638` / `512` | Lightweight | Live in Stage 1 Waves |
| **Boss** | `Boss_VoidHarbinger.glb` | `2,280` (`PASS`) | `136 KB` | Live in Stage 1 Boss Fight |

---

## 3. Run, Build & Cloudflare Pages Deployment

```powershell
Set-Location 'D:\workflow\PROJECT_NOVA\05_WEB_GAME'

# Start local dev server (http://localhost:5173)
npm run dev

# Build production bundle (outputs to dist/)
npm run build
```

- **Cloudflare Pages:** Connected directly to GitHub (`Root directory: 05_WEB_GAME`, `Build command: npm run build`, `Output directory: dist`) with `_headers` caching rules — every `git push` triggers automatic production redeploy.

---

## 4. Next Phase Roadmap
1. **Stage 2 — Asteroid Belt / Deep Space Biome:**
   - Add **Stage Selector** in Hangar (via `BAY_WINDOW` or Launch Bar) allowing players to choose between Stage 1 (Orbital Perimeter) and Stage 2 (Asteroid Belt / Deep Space).
   - Model & integrate environmental Asteroid hazards (`< 800 tris` mobile budget), new Stage 2 enemy variants, and a Stage 2 Dreadnought/Carrier Boss + Stage 2 Trophy.
2. **CLASS 03: `PHANTOM` (Stealth / Tactical Tech):**
   - Model & unlock `Ship_Phantom.glb` with forward-swept stealth wings, phase-dash / decoy drone mechanics, and violet neon VFX.
