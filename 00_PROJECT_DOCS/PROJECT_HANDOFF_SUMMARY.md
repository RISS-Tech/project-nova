# PROJECT NOVA — Project Handoff & Milestone Summary

**Milestone Checkpoint:** Full 3-Ship Roster (`VELOCITY` + `TITAN` + `PHANTOM`), Smart Turntable Camera & Living Hangar, Full Stage 1 & Stage 2 (`Asteroid Belt / Deep Space`), 2 Bosses (`Boss_VoidHarbinger` + `Boss_AsteroidCore`), Hangar Stage Selector & Dual 3D Trophies, Mobile Landscape Responsive PWA & Cloudflare Pages Production Deploy  
**Build Verification:** `npm run build` PASS (Vite 6, 29 modules, 0 errors)  
**Deployment Status:** Live Online on **Cloudflare Pages** (auto-deployed from GitHub `main`)  
**Workspace Root:** `D:\workflow\PROJECT_NOVA`

---

## 1. Completed Core Game Loop (`05_WEB_GAME/` — Three.js + Vite)

**End-to-End Playable Loop:**  
`TITLE (Hexagonal Energy Portal)` → `3D Interactive Hangar Bay 01 (VELOCITY / TITAN / PHANTOM + Upgrades + Stage Selector + Camera Presets)` → `CONFIRM & LAUNCH` → `STAGE 1: ORBIT (Waves 1–3 → Void Harbinger)` / `STAGE 2: ASTEROID BELT (Asteroids + Waves 1–3 → Boss_AsteroidCore)` → `STAGE CLEAR (+Credits + 3D Trophy Unlock)` / `GAME OVER` → `NEXT STAGE / PLAY AGAIN / RETRY` or `RETURN TO HANGAR`

### A. Title Screen & 3D Interactive Hangar (`TitleScene.js`, `HangarScene.js`, `main.js`)
- **Title Screen:** Deep-space parallax starfield, Fresnel planet horizon, asteroids, `Ship_Velocity` hologram (`Landing_Gear` hidden), and pure 8-ring **Hexagonal Energy Portal** fly-through transition with smooth warp flash into the Hangar.
- **3D Hangar Bay Hub `(0, 0, 0)`:** `Hangar_Bay.glb` with **all 3 ships (`Ship_Velocity.glb` v2, `Ship_Titan.glb`, and `Ship_Phantom.glb`)** parked flush on `LANDING_PAD` (`Y = 0.000m`) at a **Hangar-only display scale of `0.74x`** (`HANGAR_SHIP_SCALE = 0.74`; `GameplayScene` scale and `.glb`/`.blend` files untouched; callout anchors, Nano-Assembly scan bounds, pad rings, `MAINT_DRONE` aim and `WELDING_ARM_RIG` weld target all rescaled to match), rigged `WELDING_ARM_RIG` on floor (`Y = -0.200m`) with `Torch_Tip` sparks, and patrolling rigged `MAINT_DRONE` (`Bone_Drone_Root → Claw_Arm_L / Claw_Arm_R`).
- **Tri-Ship Nano-Assembly & Theme Switching:** All 3 ship cards (**`[ VELOCITY ]`**, **`[ TITAN ]`**, **`[ PHANTOM ]`**) are **unlocked** by default. Selecting a card swaps the active 3D ship & real hologram wireframe on `LANDING_PAD`, runs the animated Nano-Assembly scan (`#00E5FF` Cyan for `VELOCITY` / `#FF6B10` Crimson-Orange for `TITAN` / `#C84BFF` Neon Violet-Magenta for `PHANTOM`), ignites ship-specific thruster plumes, and dynamically updates HUD callouts, 28-LED segmented bar, and Upgrades panel.
- **Smart Turntable + Clamped Interior Camera:** Horizontal drag anywhere on the canvas rotates the docked ship/turntable **360° with smooth inertia** so the camera never collides with or clips through the back wall. Vertical drag pitches safely, mouse wheel / 2-finger pinch zooms (`minDistance: 6.0`, `maxDistance: 14.0`), and right-pan is strictly clamped inside a **Safe Interior Box** derived dynamically from `Hangar_Bay.glb`'s `Box3` (`X: [-10.45, +10.45]`, `Y: [1.05, 6.35]`, `Z: [-7.40, +7.45]`, ~0.95–1.0m wall clearance).
- **Dynamic FOV & Camera Preset Pills:** Dynamic Hangar FOV adapts per viewport (`53°` Desktop / `61°` Mobile Landscape `<= 960px` or `<= 540px H` / `64°` Ultra-short `<= 380px H`, with `+0.22m` mobile target lift). Compact top-left **`[ WIDE ]` `[ HERO ]` `[ REAR ]` `[ TROPHY ]`** pills (re-tuned for the `0.74x` ships; `WIDE` pulls back to `(-9.85, 5.20, 7.25)`) trigger smooth cubic easing and cancel immediately on manual drag/zoom.
- **8-Target Raycaster:** `SHIP_VELOCITY`, `SHIP_TITAN`, `SHIP_PHANTOM`, `LANDING_PAD`, `BAY_WINDOW`, `TROPHY_STAND`, `BANNER_SLOT_01`, `BANNER_SLOT_02` (all decorative FX disable `raycast`).
- **Living Hangar Atmosphere:** `ACESFilmicToneMapping`, calibrated `UnrealBloomPass`, `RoomEnvironment` PMREM, GLSL **Volumetric Spotlight Cone** over `TROPHY_STAND`, **Ship-Reactive Rim Light & Rotating Holographic `LANDING_PAD` Ring** (`#00E5FF` / `#FF6B10` / `#C84BFF`), **`140` Ambient Dust Motes** (single draw call), periodic idle `MAINT_DRONE` scan & `WELDING_ARM_RIG` sparks, interior `FogExp2` (`0.0095`), and **Stage-Synced `BAY_WINDOW` Vista** (`STG 1 ORBIT` cyan-teal vs `STG 2 ASTEROID` violet-orange with `14` low-poly drifting asteroids).
- **Hangar Story Props (`_buildHangarStoryProps()`, Slate/Gunmetal PBR + cyan/amber LEDs, `raycast`/`castShadow` disabled):** Tool cabinets & diagnostic consoles (`3`), parts racks with spare nozzles/armor/missile crates (`2`), energy crate clusters (`3`), and **`InstancedMesh` pad safety bollards** (`8` at `r = 5.35m`).
- **SHIP UPGRADES Panel Fix:** The old bug was a CSS specificity clash (`.ship-upgrades-panel.visible` beat the mobile hide rule, so the panel stayed open). Now controlled by a single **`.is-open`** class (starts closed on mobile landscape, open on desktop), with a visible **`[ ⚡ UPGRADES ]`** toggle and a **`×` close button (`36×36px`)** using `stopPropagation()` on `pointerdown`/`touchstart`/`click`; also closes with **`Esc`** or by tapping empty canvas on mobile.

### B. Playable Ships & Combat Differentiation (`AssetLoader.js`, `GameState.js`, `GameplayScene.js`)
- Unified `AssetLoader.createShipModel(shipId, options)` & `createShipHologram(shipId, options)` supporting `hideLandingGear: true`, `centerOnCore: true`, and full Attachment Empties (`FX_Core`, `Muzzle_Primary_L/R`, `Muzzle_Missile_L/R`, `Muzzle_Rail_Center`, `FX_Thruster_L/R/Main`).

| Attribute | CLASS 01: `VELOCITY` (Interceptor) | CLASS 02: `TITAN` (Heavy Gunship) | CLASS 03: `PHANTOM` (Stealth / Sniper) |
| :--- | :---: | :---: | :---: |
| **3D Model & Polycount** | `Ship_Velocity.glb` (`2,988 tris`, `148.85 KB`) | `Ship_Titan.glb` (`3,148 tris`, `173.77 KB`) | **`Ship_Phantom.glb` (`2,564 tris`, `143.61 KB`, `2.725m H`)** |
| **Hull Armor (LV.1 / LV.2 / LV.3)** | `100` / `125` / `150 HP` | `160` / `200` / `240 HP` | **`80` / `100` / `120 HP`** (Glass Cannon) |
| **Primary Weapon (LV.1 / LV.2 / LV.3)** | Twin Nova Cyan Lasers (`15` / `19` / `24 DMG`, `0.14s`) | Twin Heavy Plasma Cannons (`24` / `30` / `38 DMG`, `0.24s`) | **Twin High-Velocity Needles** (`14` / `18` / `22 DMG`, `0.19s`, `112 m/s`) |
| **Secondary Weapon** | — | Twin Soft-Homing Micro-Missiles (`35` / `40` / `46 DMG` every `1.8s`, Pool 24) | **Piercing Railgun Lance** (`55` / `63` / `72 DMG` every `1.6s`, Pool 10, pierces enemies/asteroids/boss) |
| **Active Ability** | — | — | **Phase Shift** (`1.1s` invulnerable + `1.35x` speed + translucent violet cloak, `6.0s` CD) |
| **Move Speed (LV.1 / LV.2 / LV.3)** | `1.00x` / `1.15x` / `1.30x` | `0.78x` / `0.90x` / `1.01x` | **`1.18x` / `1.36x` / `1.53x`** |
| **Thrusters & Empties** | 2x Cyan Plumes (`#00E5FF`) | 3x Amber-Orange Siege Plumes (`#FF6B10` / `#FFB300`) | **2x Flat 2D Vector-Thrust Plumes** (`#C84BFF` / `#E080FF`, 6 Empties + `Landing_Gear`) |
| **Shield Dome / Spread Buff** | `1.00x` Dome / 5-Way Amber Spread | `1.24x` Heavy Dome / 5-Way Heavy Molten Spread | **`1.08x` Dome / 5-Way High-Velocity Violet Spread** |

- **Responsive Dual Controls:** Keyboard (`WASD` / Arrow Keys) + Mouse/Touch drag-follow (`touch-action: none` mobile-ready) + Auto-Fire toggle (`[F]` key / HUD button) + **PHANTOM Phase Shift** (`[Shift]` / `[E]` on keyboard or Safe-Area bottom-right **`[ PHASE ]`** thumb button on mobile).

### C. Hangar Progression, Stage Selector & Dual 3D Trophies (`GameState.js`, `HangarScene.js`, `UIManager.js`)
- **Persistent Progression (`localStorage`):** Automatically saves Pilot **Credits (`CR`)**, **High Score**, **`stage1Cleared`**, **`stage2Unlocked`**, **`stage2Cleared`** victory flags, and **LV.1–3 Upgrades** (`HULL ARMOR`, `WEAPON OUTPUT`, `THRUSTER DRIVE` — `300 CR` for LV.2, `700 CR` for LV.3).
- **Hangar Stage Selector:** Compact **`[ STG 1: ORBIT ]`** / **`[ STG 2: ASTEROID ]`** selector mounted directly above `CONFIRM & LAUNCH`. `STG 2` displays a lock state until `stage1Cleared === true` (`stage2Unlocked`), then lets players launch directly into either stage (also updates `BAY_WINDOW` target telemetry).
- **Dynamic Per-Ship Scaling:** Upgrade multipliers apply live on top of the selected ship's Base Stats (`VELOCITY` or `TITAN`) and trigger a 3D glowing pulse ring + `playUpgradeSuccess()` on upgrade.
- **Dual 3D Victory Trophies on `TROPHY_STAND`:**
  - **Stage 1 Trophy:** Clearing Stage 1 (`Boss_VoidHarbinger` defeated) awards `+200 CR` Clear Bonus + Score Credits and permanently unlocks the rotating gold-cyan **3D Stage 1 Victory Crest**.
  - **Stage 2 Trophy Upgrade (`Stage2_AsteroidCore_Trophy_Accent`):** Clearing Stage 2 (`Boss_AsteroidCore` defeated) awards **`+400 CR`** Clear Bonus + Score Credits and permanently unlocks the elevated **Neon Violet Core Crystal + Industrial Orange Wireframe Cage** with dual orbiting violet-orange rings and basalt ore shards on `TROPHY_STAND` (clicking `TROPHY_STAND` or `BANNER_SLOT_02` displays records for both stages).

### D. Mobile Landscape Responsive UI & PWA (`main.css`, `UIManager.js`, `index.html`, `manifest.webmanifest`)
- **Full Mobile Landscape Support (`<= 960px` / `<= 540px` H, tested for `844×390` & `740×320`):**
  - Uses **`100dvh`** dynamic viewport height and **`env(safe-area-inset-*)`** Safe Area padding for notched phones.
  - Compact single-row Hangar bottom dock (3 ship cards + segmented bar + launch button with zero overlap), collapsible mobile **Upgrades Drawer** toggle, and slim edge-anchored Gameplay HUD.
- **PWA Manifest & Fullscreen Toggle:** Configured `manifest.webmanifest` (`display: fullscreen`, `orientation: landscape`) plus dedicated **Fullscreen Toggle (`⛶`)** buttons across Title, Hangar, and Gameplay HUD (with safe non-blocking fullscreen request on touch `START`).

### E. Stages 1 & 2, Destructible Asteroids, Bosses & Power-Ups (`GameplayScene.js`)
- **Stage 1 — Orbital Perimeter (`STAGE 1 // ORBIT`):** Blue orbital horizon + planet vista, Waves 1–3, followed by `Boss_VoidHarbinger`.
- **Stage 2 — Asteroid Belt / Deep Space (`STAGE 2 // ASTEROID BELT`):**
  - Deep violet-navy nebula backdrop with warm amber rim lighting (`#FF8C1A`) and tougher Waves 1–3 formations (extra `StrikerGunship` & `MountedTurret` pressure).
  - **Destructible 3D Asteroids (Object Pool: `16`):** Low-poly Icosahedron/Dodecahedron PBR basalt rocks (`45–70 HP`) drifting & tumbling right-to-left (`-X`), featuring hit-flash, particle bursts, player impact knockback bounce, and player impact knockback bounce. **Rebalanced asteroid power-up drops:** `ASTEROID_DROP_GRACE_SEC = 10.0s` (no drops at stage start), `ASTEROID_DROP_CHANCE = 0.08` (`8%`), `ASTEROID_DROP_COOLDOWN_SEC = 8.0s`, `MAX_ACTIVE_POWERUPS = 2`; smart weighting by hull — `HP > 80%`: `HEAL 10% / SHIELD 45% / SPREAD 45%`, `HP <= 80%`: `HEAL 38% / SHIELD 31% / SPREAD 31%` (timers reset on every stage start / Play Again). Background spawn rate throttles cleanly during the boss battle.
- **3 Active Enemy Classes (Pre-allocated Object Pools, Facing `-X` Left):**
  | Enemy | GLB (`public/assets/models/enemies/`) | Scene Scale | HP | Score | Drop Rate | Behavior |
  | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
  | **`ScoutDrone`** | `ScoutDrone.glb` (`448 tris`) | `0.86` | `30` | `100` | `15%` | Fast 3–6 ship Sine Wave formations with dynamic roll banking |
  | **`StrikerGunship`** | `StrikerGunship.glb` (`638 tris`) | `0.72` | `90` | `250` | `35%` | Mid-range hover & strafe; fires aimed 2-round `#FF4D4D` plasma bursts |
  | **`MountedTurret`** | `MountedTurret.glb` (`512 tris`) | `0.85` | `130` | `350` | `45%` | Drifts on top/bottom station debris slabs; aims `Turret_Head` & fires dual `#FFB300` shots |
- **Stage 1 Boss (`Boss_VoidHarbinger.glb` — `2,800 HP`, 2 Phases):** Triggers after Wave 3 with `2.5s` warning siren → Phase 1 (5-Way Spread + 3-Round Twin Railgun) → Phase 2 Enraged (`≤ 50% HP`: **Heavy Void Beam** with `0.82s` Telegraph Line + 7-Way Fan + 4-Round Railgun + guaranteed helper drop) → 6 Chain Explosions + `+2,500` Bonus + `+200 CR` Clear Bonus.
- **Stage 2 Boss (`Boss_AsteroidCore.glb` — Asteroid Dreadnought, `4,200 HP`, 2 Phases):** Triggers after Stage 2 Wave 3 (`⚠ WARNING // DREADNOUGHT APPROACHING ⚠`, violet-orange HUD theme):
  - **Phase 1 (`100%–50% HP`):** Alternates **Twin Heavy Flak Burst** (2 aimed salvos from `Muzzle_Railgun_L/R` with `±9°` orange-gold splinters + `playBossFlakShot()`) and **Side Meteor Launch** (2 destructible glowing basalt meteors from `Muzzle_Side_L/R`).
  - **Phase 2 // CORE OVERDRIVE (`< 50% HP`, `≤ 2,100 HP`):** Cycles **Core Beam** from `Muzzle_Main` (`0.90s` violet telegraph → `1.05s` neon violet-orange beam), **Rapid Flak Barrage** (3 salvos, `±12°`), and **Enraged Side Meteor-Missile Barrage** (faster meteors + neon-violet escort plasma bolts).
  - **Defeat Rewards:** Chain explosions + **`DREADNOUGHT BONUS +4,000`** + **`+400 CR`** Clear Bonus + `stage2Cleared = true`.
- **Power-Up Drops (Object-Pooled + `7.4m` Magnet Pull):** `HEAL` (`+30 Hull`), `SHIELD` (`10s / 2 Hits` 3D geodesic dome scaled per ship), and `SPREAD LASER` (`10s` 5-Way Spread / Heavy Spread).

### F. Hybrid Procedural Audio & Synthwave Soundtrack (`AudioManager.js`, `SynthBGM.js`)
- **Procedural 4-Track Synthwave Sequencer (`SynthBGM.js`):** Lookahead scheduler (`bgm_title` 120 BPM, `bgm_hangar` 85 BPM, `bgm_stage1` 130 BPM, `bgm_boss` 150 BPM) with `~1.0s` crossfade and optional `.mp3` override in `public/assets/audio/bgm/`.
- **Dual Audio Mixer:** Independent **MUSIC** and **FX** sliders + Master Mute (`localStorage` persisted) + `[ TEST BOSS WARNING ]` diagnostic button.
- **Complete Procedural SFX Suite:** UI Hover/Click/Hologram, Start Portal Warp, Hangar Ambience, Nano-Assembly + Complete Chime, Upgrade Success, Launch Ignition, Velocity Twin Laser (`playLaserShot`), **Titan Heavy Plasma Cannon (`playHeavyCannonShot`)**, **Titan Twin Missile Launch (`playMissileLaunch`)**, **Phantom Needles (`playPhantomNeedleShot`)**, **Phantom Piercing Railgun (`playRailgunShot`)**, **Phantom Phase Shift (`playPhaseShift`)**, Enemy Hit/Explosion, Player Hit, Power-Up Pickups, Shield Break, Boss Warning Siren, **Boss Heavy Flak (`playBossFlakShot`)**, Boss Beam Charge/Fire, and Victory Chime.

---

## 2. Ready-to-Use 3D Assets Summary (Blender 5.3 → glTF 2.0 `.glb`)

| Category | Asset | Triangles | GLB Size | Status |
| :--- | :--- | :---: | :---: | :--- |
| **Environment** | `Hangar_Bay.glb` / `Hangar_Props.glb` (2 Rigs) | `8,992` / `8,508` | `453 KB` / `588 KB` | Live in Hangar |
| **Player Ship 01** | `Ship_Velocity.glb` (Hybrid v2 + `Landing_Gear`) | `2,988` (`PASS`) | `148.85 KB` | Live in Title, Hangar & Stage 1–2 |
| **Player Ship 02** | `Ship_Titan.glb` (Heavy Gunship + 3 Thrusters + `Landing_Gear`) | `3,148` (`PASS`) | `173.77 KB` | Live in Hangar & Stage 1–2 |
| **Player Ship 03** | **`Ship_Phantom.glb`** (Stealth / Sniper, 2x Vector Thrust + `Landing_Gear`, 6 Empties) | **`2,564` (`PASS`)** | **`143.61 KB`** | **Live in Hangar & Stage 1–2** |
| **Enemies** | `ScoutDrone.glb`, `StrikerGunship.glb`, `MountedTurret.glb` | `448` / `638` / `512` | Lightweight | Live in Stage 1–2 Waves |
| **Boss 01** | `Boss_VoidHarbinger.glb` | `2,280` (`PASS`) | `136 KB` | Live in Stage 1 Boss Fight |
| **Boss 02** | `Boss_AsteroidCore.glb` (Asteroid Dreadnought, 9 Empties) | `3,344` (`PASS`) | `200.47 KB` | Live in Stage 2 Boss Fight |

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
**Current Status:** All 3 playable ships (`VELOCITY` / `TITAN` / `PHANTOM`) + 2 stages + 2 bosses + Smart Turntable, WIDE-view Living Hangar with story props, PWA icons (`public/assets/icons/`: `icon-192`, `icon-512`, `icon-maskable-512`, `apple-touch-icon`, `favicon-32`; generated by `05_WEB_GAME/scripts/generate_pwa_icons.py` and wired into `manifest.webmanifest` [`any` + `maskable`, `#070B14`, `fullscreen`, `landscape`] and `index.html`) complete. Verified in live use, `npm run build` PASS (0 errors), live on Cloudflare Pages.

1. **Real-Device Mobile Landscape Playtest & Camera Polish:**
   - Test actual phone feel: verify `minDistance: 6.0` clearance with `TITAN` / `PHANTOM` nose tips, `TROPHY` / `REAR` camera framing, and `[ PHASE ]` thumb button ergonomics on notched screens; verify "Add to Home Screen" icon on iOS/Android.
2. **Future Campaign Expansion & Polish:**
   - Stage 3 biome / Boss 03, Endless Survival mode, dedicated Stage 2 synthwave track (`bgm_stage2`), and live balance/polish pass.
