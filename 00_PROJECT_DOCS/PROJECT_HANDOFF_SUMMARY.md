# PROJECT NOVA — Project Handoff & Milestone Summary

**Milestone Checkpoint:** Full 3-Ship Roster (`VELOCITY` + `TITAN` + `PHANTOM`), **Complete 5-Stage Campaign (`Stage 1: Orbit` + `Stage 2: Asteroid Belt` + `Stage 3: Nova Core` + `Stage 4: Cryo Orbit` + `Stage 5: Dyson Reactor`)**, **All 5 Bosses (`Boss_VoidHarbinger` + `Boss_AsteroidCore` + `Boss_NovaSovereign` + `Boss_CryoLeviathan` + `Boss_DysonCore`)**, Hangar `STG 1–5` Selector & Tier 5 Trophy Monument, Grand Finale Victory Screen + **`[ SHARE RESULT ]`**, Smart Turntable Camera & Living Hangar, **Phase 1A Fullscreen Landscape PWA (`vite-plugin-pwa` + Workbox `.glb` CacheFirst + `[ INSTALL APP ]`) & RissABside Portfolio Loop (`https://rissabside.pages.dev/`)** (`844×390` / `740×320`)  
**Build Verification:** `npm run build` PASS (Vite 6, 30 modules, 0 errors; `PWA v2.0.0` `dist/manifest.webmanifest` + `dist/sw.js` + `11` precache entries + automated PWA/Share/Manifest checks PASS)  
**Deployment Status:** Campaign Stage 1–5 live on **Cloudflare Pages** (`d976d30`); **Title Screen 4-Layer Parallax Diorama + Phase 1A Fullscreen Landscape PWA, Share Result & RissABside Links** committed locally for `npm run preview` playtest prior to `git push`  
**Workspace Root:** `D:\workflow\PROJECT_NOVA`

---

## 1. Completed Core Game Loop (`05_WEB_GAME/` — Three.js + Vite)

**End-to-End Playable Loop:**  
`TITLE (Parallax Diorama + Hexagonal Energy Portal)` → `3D Interactive Hangar Bay 01 (VELOCITY / TITAN / PHANTOM + Upgrades + STG 1–5 Selector + Camera Presets)` → `CONFIRM & LAUNCH` → `STAGE 1: ORBIT` → `STAGE 2: ASTEROID BELT` → `STAGE 3: NOVA CORE` → `STAGE 4: CRYO ORBIT` → **`STAGE 5: DYSON REACTOR (Bronze Megastructure Rings + Dyson-Elite Waves 1–3 → 3-Phase Boss_DysonCore)`** → `GRAND FINALE VICTORY (+Credits + Tier 5 3D Dyson Star Trophy Unlock)` / `GAME OVER` → `NEXT STAGE / PLAY AGAIN / RETRY` or `RETURN TO HANGAR`

### A. Title Screen Parallax Diorama & 3D Interactive Hangar (`TitleScene.js`, `HangarScene.js`, `main.js`, `UIManager.js`)
- **Title Screen 4-Layer 3D Parallax Diorama (`TitleScene.js`):** Lightweight 4-depth 3D diorama + left-aligned dark-vignette HUD (`PROJECT NOVA // SPACE SHOOTER`, glowing `PLAY ❯` CTA + `STG 1-5` campaign modal / `HANGAR` / `UPGRADE` / `OPTIONS`, plus top-right `AUDIO` / `CREDITS` / `v1.5.0` / `Fullscreen`), interactive pointer parallax (with `prefers-reduced-motion: reduce` support, responsive Title FOV `48°` desktop / `51°` mobile landscape), and seamless Hexagonal Energy Portal fly-through (`Ship_Velocity` hologram revealed on Play/Hangar/Upgrade):
  - **Deep Background (`0.10x`):** 2,400-star cosmic sphere + 4 radial space nebula sprites (cyan, sea-teal, molten solar-gold, crimson).
  - **Far Background (`0.26x`):** Real **`Boss_DysonCore.glb`** mounted inside 2 faint counter-rotating gunmetal/solar-gold Dyson outer mega-rings + soft radial solar corona + 18 distant drifting asteroids.
  - **Midground (`0.56x`):** Real **`Boss_CryoLeviathan.glb`** (icy cyan-steel) floating & banking smoothly on the left-center with frost ring pulse + cyan thrusters.
  - **Foreground (`1.00x`):** Real **`Boss_NovaSovereign.glb`** bottom-right in crimson-gold with pulsing Singularity core + thruster exhaust & 5 dark foreground rock silhouettes.
- **3D Hangar Bay Hub `(0, 0, 0)`:** `Hangar_Bay.glb` with **all 3 ships (`Ship_Velocity.glb` v2, `Ship_Titan.glb`, and `Ship_Phantom.glb`)** parked flush on `LANDING_PAD` (`Y = 0.000m`) at a **Hangar-only display scale of `0.74x`** (`HANGAR_SHIP_SCALE = 0.74`; `GameplayScene` scale and `.glb`/`.blend` files untouched; callout anchors, Nano-Assembly scan bounds, pad rings, `MAINT_DRONE` aim and `WELDING_ARM_RIG` weld target all rescaled to match), rigged `WELDING_ARM_RIG` on floor (`Y = -0.200m`) with `Torch_Tip` sparks, and patrolling rigged `MAINT_DRONE` (`Bone_Drone_Root → Claw_Arm_L / Claw_Arm_R`).
- **Tri-Ship Nano-Assembly & Theme Switching:** All 3 ship cards (**`[ VELOCITY ]`**, **`[ TITAN ]`**, **`[ PHANTOM ]`**) are **unlocked** by default. Selecting a card swaps the active 3D ship & real hologram wireframe on `LANDING_PAD`, runs the animated Nano-Assembly scan (`#00E5FF` Cyan for `VELOCITY` / `#FF6B10` Crimson-Orange for `TITAN` / `#C84BFF` Neon Violet-Magenta for `PHANTOM`), ignites ship-specific thruster plumes, and dynamically updates HUD callouts, 28-LED segmented bar, and Upgrades panel.
- **Smart Turntable + Clamped Interior Camera:** Horizontal drag anywhere on the canvas rotates the docked ship/turntable **360° with smooth inertia** so the camera never collides with or clips through the back wall. Vertical drag pitches safely, mouse wheel / 2-finger pinch zooms (`minDistance: 6.0`, `maxDistance: 14.0`), and right-pan is strictly clamped inside a **Safe Interior Box** derived dynamically from `Hangar_Bay.glb`'s `Box3` (`X: [-10.45, +10.45]`, `Y: [1.05, 6.35]`, `Z: [-7.40, +7.45]`, ~0.95–1.0m wall clearance).
- **Dynamic FOV & Camera Preset Pills:** Dynamic Hangar FOV adapts per viewport (`53°` Desktop / `61°` Mobile Landscape `<= 960px` or `<= 540px H` / `64°` Ultra-short `<= 380px H`, with `+0.22m` mobile target lift). Compact top-left **`[ WIDE ]` `[ HERO ]` `[ REAR ]` `[ TROPHY ]`** pills (re-tuned for the `0.74x` ships; `WIDE` pulls back to `(-9.85, 5.20, 7.25)`) trigger smooth cubic easing and cancel immediately on manual drag/zoom.
- **8-Target Raycaster:** `SHIP_VELOCITY`, `SHIP_TITAN`, `SHIP_PHANTOM`, `LANDING_PAD`, `BAY_WINDOW`, `TROPHY_STAND`, `BANNER_SLOT_01`, `BANNER_SLOT_02` (all decorative FX disable `raycast`).
- **Living Hangar Atmosphere:** `ACESFilmicToneMapping`, calibrated `UnrealBloomPass`, `RoomEnvironment` PMREM, GLSL **Volumetric Spotlight Cone** over `TROPHY_STAND`, **Ship-Reactive Rim Light & Rotating Holographic `LANDING_PAD` Ring** (`#00E5FF` / `#FF6B10` / `#C84BFF`), **`140` Ambient Dust Motes** (single draw call), periodic idle `MAINT_DRONE` scan & `WELDING_ARM_RIG` sparks, interior `FogExp2` (`0.0095`), and **Stage-Synced `BAY_WINDOW` Vista** (`STG 1 ORBIT` cyan-teal / `STG 2 ASTEROID` violet-orange with `14` low-poly drifting asteroids / `STG 3 NOVA CORE` crimson-gold nebula + Singularity Halo / `STG 4 CRYO ORBIT` glacial cyan nebula + orbital ice ring + `12` crystal shards / **`STG 5 DYSON REACTOR` abyssal sea-teal & solar-amber nebula + counter-rotating bronze-gold Dyson Rings around a glowing star core**).
- **Hangar Story Props (`_buildHangarStoryProps()`, Slate/Gunmetal PBR + cyan/amber LEDs, `raycast`/`castShadow` disabled):** Tool cabinets & diagnostic consoles (`3`), parts racks with spare nozzles/armor/missile crates (`2`), energy crate clusters (`3`), and **`InstancedMesh` pad safety bollards** (`8` at `r = 5.35m`).
- **SHIP UPGRADES Panel Fix:** The old bug was a CSS specificity clash (`.ship-upgrades-panel.visible` beat the mobile hide rule, so the panel stayed open). Now controlled by a single **`.is-open`** class (starts closed on mobile landscape, open on desktop), with a visible **`[ ⚡ UPGRADES ]`** toggle and a **`×` close button (`36×36px`)** using `stopPropagation()` on `pointerdown`/`touchstart`/`click`; also closes with **`Esc`** or by tapping empty canvas on mobile.

### B. Playable Ships & Combat Differentiation (`AssetLoader.js`, `GameState.js`, `GameplayScene.js`)
- Unified `AssetLoader.createShipModel(shipId, options)` & `createShipHologram(shipId, options)` supporting `hideLandingGear: true`, `centerOnCore: true`, and full Attachment Empties (`FX_Core`, `Muzzle_Primary_L/R`, `Muzzle_Missile_L/R`, `Muzzle_Rail_Center`, `FX_Thruster_L/R/Main`).

| Attribute | CLASS 01: `VELOCITY` (Interceptor) | CLASS 02: `TITAN` (Heavy Gunship) | CLASS 03: `PHANTOM` (Stealth / Sniper) |
| :--- | :---: | :---: | :---: |
| **3D Model & Polycount** | `Ship_Velocity.glb` (`2,988 tris`, `148.85 KB`) | `Ship_Titan.glb` (`3,148 tris`, `173.77 KB`) | **`Ship_Phantom.glb` (`2,564 tris`, `143.61 KB`, `2.725m H`)** |
| **Hull Armor (LV.1 / LV.2 / LV.3)** | `105` / `131` / `158 HP` | `160` / `200` / `240 HP` | **`85` / `106` / `128 HP`** (Glass Cannon) |
| **Primary Weapon (LV.1 / LV.2 / LV.3)** | Twin Nova Cyan Lasers (`15` / `19` / `24 DMG`, `0.14s`) | Twin Heavy Plasma Cannons (`24` / `30` / `38 DMG`, `0.24s`) | **Twin High-Velocity Needles** (`16` / `20` / `26 DMG`, `0.18s`, `112 m/s`) |
| **Secondary Weapon** | — | Twin Soft-Homing Micro-Missiles (`35` / `40` / `46 DMG` every `1.8s`, Pool 24) | **Piercing Railgun Lance** (`68` / `78` / `88 DMG` every `1.5s`, Pool 10, pierces enemies/asteroids/mines/boss) |
| **Active Ability** | — | — | **Phase Shift** (`1.15s` invulnerable + `1.35x` speed + translucent violet cloak, `5.4s` CD) |
| **Move Speed (LV.1 / LV.2 / LV.3)** | `1.00x` / `1.15x` / `1.30x` | `0.84x` / `0.97x` / `1.09x` | **`1.18x` / `1.36x` / `1.53x`** |
| **Thrusters & Empties** | 2x Cyan Plumes (`#00E5FF`) | 3x Amber-Orange Siege Plumes (`#FF6B10` / `#FFB300`) | **2x Flat 2D Vector-Thrust Plumes** (`#C84BFF` / `#E080FF`, 6 Empties + `Landing_Gear`) |
| **Shield Dome / Hitbox** | `1.00x` Dome / `r = 1.15` | `1.24x` Dome / `r = 1.24` | **`1.08x` Dome / `r = 1.02`** |

- **Responsive Dual Controls:** Keyboard (`WASD` / Arrow Keys) + Mouse/Touch drag-follow (`touch-action: none` mobile-ready) + Auto-Fire toggle (`[F]` key / HUD button) + **PHANTOM Phase Shift** (`[Shift]` / `[E]` on keyboard or Safe-Area bottom-right **`[ PHASE ]`** thumb button on mobile).

### C. Hangar Progression, 5-Stage Selector & Tier 5 Trophy Monument (`GameState.js`, `HangarScene.js`, `UIManager.js`)
- **Persistent Progression (`localStorage`):** Automatically saves Pilot **Credits (`CR`)**, **High Score**, **`stage1Cleared`–`stage5Cleared`**, **`stage2Unlocked`–`stage5Unlocked`** victory flags, and **LV.1–3 Upgrades** (`HULL ARMOR`, `WEAPON OUTPUT`, `THRUSTER DRIVE` — `300 CR` for LV.2, `700 CR` for LV.3).
- **Hangar 5-Stage Selector:** Compact **`[ STG 1: ORBIT ]` | `[ STG 2: ASTEROID ]` | `[ STG 3: NOVA ]` | `[ STG 4: CRYO ]` | `[ STG 5: DYSON ]`** selector mounted directly above `CONFIRM & LAUNCH`. Each clear unlocks the next stage (`BAY_WINDOW` telemetry, Hangar vista & fog sync live).
- **Dynamic Per-Ship Scaling:** Upgrade multipliers apply live on top of the selected ship's Base Stats (`VELOCITY`, `TITAN`, or `PHANTOM`) and trigger a 3D glowing pulse ring + `playUpgradeSuccess()` on upgrade.
- **5-Tier Cascading Victory Trophies on `TROPHY_STAND`:**
  - **Tier 1 (Stage 1):** Rotating gold-cyan **3D Stage 1 Victory Crest** (`+200 CR` Bonus).
  - **Tier 2 (Stage 2):** Elevated **Neon Violet Core Crystal + Industrial Orange Wireframe Cage** (`+400 CR` Bonus).
  - **Tier 3 (Stage 3):** **Crimson Singularity Core + Dual Solar Gold Halo Rings + Imperial Crown Prongs** (`+6,000` Score + `+600 CR` Bonus).
  - **Tier 4 (Stage 4):** **Glacial Diamond Prism + Counter-Rotating Frost Ring + 4 Arctic Ice Spires** (`+8,000` Score + `+800 CR` Bonus).
  - **Tier 5 (Stage 5 — `Stage5_DysonCore_Trophy_Star`):** Clearing Stage 5 (`Boss_DysonCore` annihilated) awards **`DYSON FINALE BONUS +12,000`** + **`+1,200 CR`** Clear Bonus and unlocks the crowning **Miniature Molten Solar Star Core + Dual Counter-Rotating Bronze-Gold Gyro Rings** (`trophyLightConeMat` shifts to Imperial Solar Gold `#FFE066`/`#FFA818`) with the **Grand Finale Victory Screen** (`GRAND FINALE COMPLETE // ALL 5 SECTORS LIBERATED`).

### D. Mobile Landscape Responsive UI, Phase 1A Fullscreen PWA & Share Loop (`vite.config.js`, `PWAInstall.js`, `main.css`, `UIManager.js`, `index.html`)
- **Full Mobile Landscape Support (`<= 960px` / `<= 540px` H, tuned for `844×390` & `740×320`):**
  - Uses **`100dvh`** dynamic viewport height and **`env(safe-area-inset-*)`** Safe Area padding for notched phones.
  - Compact single-row Hangar bottom dock (3 ship cards + segmented bar + launch button with zero overlap), collapsible mobile **Upgrades Drawer** toggle, and slim edge-anchored Gameplay HUD.
- **Phase 1A Fullscreen Landscape PWA (`vite-plugin-pwa` + Workbox):**
  - Generated `dist/manifest.webmanifest` (`name`/`short_name`: `"PROJECT NOVA"`, `display: "fullscreen"`, `orientation: "landscape"`, `theme_color`/`background_color`: `"#050a14"`) and standard + maskable PNG icons (`192×192`, `512×512`, `apple-touch-icon`, `favicon-32`) in `05_WEB_GAME/public/icons/`.
  - Generated `dist/sw.js` with precaching for core app shell (`11` entries, `maximumFileSizeToCacheInBytes: 10 MB`) and **`CacheFirst` runtime caching** (`project-nova-glb-models-v1`) for `/assets/models/*.glb` so 3D models load fast and play offline, plus Cloudflare Pages `_headers` rules for `/sw.js` (`no-cache`) and `/manifest.webmanifest`.
  - **Non-Intrusive `[ INSTALL APP ]` (`PWAInstall.js`):** Hidden by default; appears in Title & Hangar top-right bars and `OPTIONS` modal only when `beforeinstallprompt` fires (Chromium/Android) or on iOS Safari (opens 2-step Add to Home Screen guide + inline tip in `OPTIONS`), and hides automatically in `standalone`/`fullscreen` installed mode.
- **RissABside Traffic Loop & Victory `[ SHARE RESULT ]` (`UIManager.js`):**
  - Added subtle `"MORE BY RISSABSIDE ↗"` links (`target="_blank" rel="noopener noreferrer"` → `https://rissabside.pages.dev/`) in the Title Screen bottom utility bar (never competing with `PLAY ❯`) and inside the `CREDITS` modal.
  - Added **`[ ↗ SHARE RESULT ]`** on the Victory Screen across **all 5 stages (`Stage 1–5`)**: invokes native Web Share API (`navigator.share`) on mobile or falls back to Clipboard copy with global HUD toast **`COPIED TO CLIPBOARD!`** containing game title, cleared stage (`STAGE 1–5 // ...`), ship (`VELOCITY` / `TITAN` / `PHANTOM`), total score, and `https://rissabside.pages.dev/`.

### E. Stages 1–3, Destructible Asteroids & Plasma Mines, Bosses & Power-Ups (`GameplayScene.js`)
- **Stage 1 — Orbital Perimeter (`STAGE 1 // ORBIT`):** Blue orbital horizon + planet vista, Waves 1–3, followed by `Boss_VoidHarbinger`.
- **Stage 2 — Asteroid Belt / Deep Space (`STAGE 2 // ASTEROID BELT`):**
  - Deep violet-navy nebula backdrop with warm amber rim lighting (`#FF8C1A`) and tougher Waves 1–3 formations (extra `StrikerGunship` & `MountedTurret` pressure).
  - **Destructible 3D Asteroids (Object Pool: `16`):** Low-poly Icosahedron/Dodecahedron PBR basalt rocks (`45–70 HP`) drifting & tumbling right-to-left (`-X`), featuring hit-flash, particle bursts, player impact knockback bounce, and rebalanced drops (`10.0s` grace period, `8%` chance, `8.0s` cooldown, max `2` active orbs, HP-weighted odds). Background spawn rate throttles cleanly during the boss battle.
- **Stage 3 — Nova Core / Singularity Citadel (`STAGE 3 // NOVA CORE`):**
  - Imperial Crimson (`#FF2E4D`) & Solar Gold (`#FFD166`) parallax nebula with scrolling energy pylons (`Stage3_NovaCore_FX`), Elite Gunships & Turrets (`1.25x HP`, crimson emissive tint), and **Destructible Plasma Mines (Object Pool: `12`)** that detonate with `4.0m` AoE shockwaves (`60 DMG` vs enemies / `90 DMG` vs boss) and `playMineBlast()`.
- **Stage 3 Boss (`Boss_NovaSovereign.glb` — Singularity Citadel, `5,400 HP`, Scale `0.39`, 3 Phases, All 9 Empties Bound):** Triggers after Stage 3 Wave 3 (`⚠ WARNING // NOVA SOVEREIGN DETECTED ⚠`):
  - **Phase 1 (`100%–66% HP`):** Alternates 5-Way Crimson-Gold Crown Spread (`Muzzle_Main`), 3-Round Twin Imperial Railguns (`Muzzle_Railgun_L/R`), and Twin Side Plasma Mines (`Muzzle_Side_L/R`).
  - **Phase 2 // SINGULARITY HALO (`66%–33% HP`):** Adds **Sovereign Singularity Beam** from `Muzzle_Main` (`0.95s` crimson telegraph → `1.10s` crimson-gold beam), **10-Way Singularity Nova Ring** from `FX_Core` (`playNovaRingPulse()`), Twin Railguns, and Enraged Side Plasma Mines + Helper orb drop.
  - **Phase 3 // NOVA OVERDRIVE (`< 33% HP`):** Accelerates movement (`1.72x`), pulses `FX_Core` & `FX_Thruster_Main/L/R` (`1.42x`), and cycles Singularity Beam, **Dual-Wave Staggered Nova Rings** (`FX_Core`), and Rapid 4-Round Spread Railguns + Side Mines + Shield/Heal Helper orb drop → 7 Chain Explosions + **`SOVEREIGN BONUS +6,000`** + **`+600 CR`** Clear Bonus + `stage3Cleared = true`.
- **Stage 4 — Cryo Orbit / Glacial Dreadnought (`STAGE 4 // CRYO ORBIT`):**
  - Arctic midnight-blue & glacial cyan (`#66F2FF`) atmosphere with tilted orbital ice ring, `14` floating glacier crystal shards, `160` drifting frost motes (`Stage4_CryoOrbit_FX`), floating destructible cryo ice blocks, and Cryo-Elite Waves 1–3 (`1.25x HP`, cyan emissive tint).
- **Stage 4 Boss (`Boss_CryoLeviathan.glb` — Glacial Dreadnought, `6,400 HP`, Scale `0.37`, 3 Phases, All 9 Empties Bound):** Triggers after Stage 4 Wave 3 (`⚠ WARNING // CRYO LEVIATHAN DETECTED ⚠`, glacial cyan HUD theme):
  - **Phase 1 // GLACIAL HULL (`100%–66% HP`):** Alternates 5-Way Glacial Spread (`Muzzle_Main` + `playCryoFrostRing()`), 3-Round Twin Cryo Railguns (`Muzzle_Railgun_L/R` + `playCryoRailgunShot()`), and Twin Side Cryo Ice Shards (`Muzzle_Side_L/R`).
  - **Phase 2 // FROST RING (`66%–33% HP`):** Adds **Absolute Zero Cryo Beam** from `Muzzle_Main` (`0.98s` icy telegraph → `1.10s` glacial beam via `playCryoBeamCharge()`/`playCryoBeamFire()`), **10-Way Glacial Frost Ring** from `FX_Core`, Twin Cryo Railguns, and Enraged Side Cryo Shards + flanking frost bolts + Helper orb drop.
  - **Phase 3 // ABSOLUTE ZERO (`< 33%` HP`):** Accelerates movement (`1.72x`), pulses `FX_Core` frost ring (`2.8 rad/s`) & triple glacial thrusters (`FX_Thruster_Main/L/R` at `1.45x`), and cycles Absolute Zero Beam, **Dual Staggered Frost Rings** (`FX_Core`), and Rapid 4-Round Spread Cryo Railguns + Side Cryo Shards + Shield/Heal Helper orb drop → 7 Chain Explosions + **`LEVIATHAN BONUS +8,000`** + **`+800 CR`** Clear Bonus + `stage4Cleared = true`.
- **Stage 5 — Dyson Reactor / Grand Finale (`STAGE 5 // DYSON REACTOR`):**
  - Abyssal sea-teal & warm solar amber atmosphere inspired by `Stage5_DysonReactor.jpeg`: 2 colossal counter-rotating bronze-gold Megastructure Rings with emerald-teal reactor conduits, scrolling reactor pylons, 180 plasma motes (`Stage5_DysonReactor_FX`), light Plasma Mines (max 3), and Dyson-Elite Waves 1–3 (`1.25x HP`, solar gold emissive tint).
- **Stage 5 Boss (`Boss_DysonCore.glb` — Solar Megastructure, `7,600 HP`, Scale `0.34`, 3 Phases, All 9 Empties Bound):** Triggers after Stage 5 Wave 3 (`⚠ FINAL WARNING // DYSON CORE AWAKENING ⚠`, solar gold + sea-teal HUD theme):
  - **Phase 1 // SOLAR RING (`100%–66% HP`):** Alternates 5-Way Solar Corona Spread (`Muzzle_Main` + `playSolarCoronaBurst()`), 3-Round Twin Solar Railguns (`Muzzle_Railgun_L/R` + `playDysonRailgunShot()`), and Side Solar Emitters releasing Plasma Mines (`Muzzle_Side_L/R`).
  - **Phase 2 // CORONA OVERDRIVE (`66%–33% HP`):** Adds **Solar Fusion Beam** from `Muzzle_Main` (`1.00s` solar telegraph → `1.15s` beam via `playSolarBeamCharge()`/`playSolarBeamFire()`), **10-Way Dyson Ring Pulse** from `FX_Core` (`playDysonRingPulse()`), Twin Solar Railguns, and Enraged Side Emitters + flanking emerald bolts + Helper orb drop.
  - **Phase 3 // SUPERNOVA COLLAPSE (`< 33% HP`):** Accelerates movement (`1.72x`), pulses dual crossed solar halo rings & triple solar thrusters (`FX_Thruster_Main/L/R` at `1.48x`), and cycles Solar Fusion Beam, **Dual Staggered Supernova Rings** (`FX_Core`), and Rapid 4-Round Spread Solar Railguns + Enraged Side Emitters + Helper orb drop → 8 Chain Explosions + **`DYSON FINALE BONUS +12,000`** + **`+1,200 CR`** Clear Bonus + `stage5Cleared = true`.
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
- **Complete Procedural SFX Suite:** UI Hover/Click/Hologram, Start Portal Warp, Hangar Ambience, Nano-Assembly + Complete Chime, Upgrade Success, Launch Ignition, Velocity Twin Laser (`playLaserShot`), **Titan Heavy Plasma Cannon (`playHeavyCannonShot`)**, **Titan Twin Missile Launch (`playMissileLaunch`)**, **Phantom Needles (`playPhantomNeedleShot`)**, **Phantom Piercing Railgun (`playRailgunShot`)**, **Phantom Phase Shift (`playPhaseShift`)**, Enemy Hit/Explosion, Player Hit, Power-Up Pickups, Shield Break, Boss Warning Siren, **Boss Heavy Flak (`playBossFlakShot`)**, **Stage 3 Plasma Mine Blast (`playMineBlast`)**, **Sovereign Singularity Nova Ring (`playNovaRingPulse`)**, **Cryo Leviathan (`playCryoRailgunShot`, `playCryoFrostRing`, `playCryoBeamCharge`, `playCryoBeamFire`)**, **Dyson Core (`playDysonRailgunShot`, `playDysonRingPulse`, `playSolarCoronaBurst`, `playSolarBeamCharge`, `playSolarBeamFire`)**, Boss Beam Charge/Fire, and Victory Chime.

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
| **Boss 03** | **`Boss_NovaSovereign.glb`** (Singularity Citadel, 7 Meshes, 9 Empties) | **`4,580` (`PASS`)** | **`257.90 KB`** | **Live in Stage 3 Boss Fight** |
| **Boss 04** | **`Boss_CryoLeviathan.glb`** (Glacial Dreadnought, 7 Meshes, 9 Empties) | **`4,492` (`PASS`)** | **`254.47 KB`** | **Live in Stage 4 Boss Fight** |
| **Boss 05** | **`Boss_DysonCore.glb`** (Solar Megastructure, 7 Meshes, 9 Empties) | **`4,204` (`PASS`)** | **`223.39 KB`** | **Live in Stage 5 Grand Finale** |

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
**Current Status:** Complete 3 playable ships (`VELOCITY` / `TITAN` / `PHANTOM`) + **Full 5-Stage Campaign (`Stage 1: Orbit` through `Stage 5: Dyson Reactor`)** deployed (`d976d30`), plus **4-Layer 3D Parallax Diorama Title Screen** and **Phase 1A Fullscreen Landscape PWA (`vite-plugin-pwa`, Workbox `.glb` CacheFirst, `[ INSTALL APP ]`), Victory `[ SHARE RESULT ]` (Stage 1–5), and RissABside Portfolio Links (`https://rissabside.pages.dev/`)** committed locally (`npm run build` 0 errors) prior to `git push`.

1. **Live Preview Playtest (`npm run preview`) & Push:**
   - Playtest PWA installability, offline `.glb` caching, `[ INSTALL APP ]` visibility/auto-hide, `"MORE BY RISSABSIDE ↗"` links, `[ SHARE RESULT ]` Web Share / Clipboard toast, and `844×390` / `740×320` mobile landscape layout on `npm run preview` before `git push` to deploy Cloudflare Pages.
2. **Post-Campaign Expansion (Optional Future Milestones):**
   - Endless Survival / Boss Rush mode, stage-specific synthwave BGM variations, and online leaderboards.
