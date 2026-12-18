# PROJECT NOVA — Project Handoff & Milestone Summary

**Milestone Checkpoint:** Stage 1 Complete — Full Core Loop, 2.5D Horizontal Gameplay, Procedural 4-Track Synthwave Audio, 2-Phase `Boss_VoidHarbinger` Fight, Power-Ups & Stage Clear  
**Build Verification:** `npm run build` PASS (Vite 6, 29 modules, 0 errors)  
**Workspace Root:** `D:\workflow\PROJECT_NOVA`

---

## 1. Completed Core Game Loop (`05_WEB_GAME/` — Three.js + Vite)

**End-to-End Playable Loop:**  
`TITLE (Hexagonal Energy Portal)` → `3D Interactive Hangar Bay 01` → `CONFIRM & LAUNCH` → `STAGE 1: ORBITAL PERIMETER (Waves 1–3)` → `BOSS WARNING + BOSS FIGHT (Void Harbinger)` → `STAGE 1 CLEAR (+2,500 Bonus)` / `GAME OVER` → `PLAY AGAIN / RETRY` or `RETURN TO HANGAR`

### A. Title Screen & 3D Interactive Hangar (`TitleScene.js`, `HangarScene.js`, `main.js`)
- **Title Screen:** Deep-space parallax starfield, Fresnel planet horizon, asteroids, `Ship_Velocity` hologram (`Landing_Gear` hidden), and pure 8-ring **Hexagonal Energy Portal** fly-through transition with smooth warp flash into the Hangar.
- **3D Hangar Bay Hub `(0, 0, 0)`:** `Hangar_Bay.glb` with `Ship_Velocity.glb` v2 parked flush on `LANDING_PAD` (`Y = 0`), rigged `WELDING_ARM_RIG` on floor (`Y = -0.200m`) with `Torch_Tip` sparks, and patrolling rigged `MAINT_DRONE` (`Bone_Drone_Root → Claw_Arm_L / Claw_Arm_R`).
- **Controls & Raycaster:** Clamped interior `OrbitControls`, capture-phase **Drag-to-Rotate Ship** (360° Y-axis), and 6-target Raycaster (`SHIP_VELOCITY`, `LANDING_PAD`, `BAY_WINDOW`, `TROPHY_STAND`, `BANNER_SLOT_01`, `BANNER_SLOT_02`).
- **Atmospheric Lighting:** `ACESFilmicToneMapping`, calibrated `UnrealBloomPass`, `RoomEnvironment` PMREM, GLSL **Volumetric Spotlight Cone** over `TROPHY_STAND`, 3-layer cosmic nebula outside transparent `BAY_WINDOW`, and dark-glass HUD panels.

### B. Stage 1 Horizontal 2.5D Flight & Primary Weapon (`GameplayScene.js`)
- **2.5D Side-Top Perspective (`+X` Forward):** `Ship_Velocity.glb` v2 with `Landing_Gear` hidden (`hideLandingGear: true`, `centerOnCore: true`), dynamic dual cyan thruster plumes (`FX_Thruster_L/R`), smooth wing banking/pitch, and 3-layer parallax starfield + drifting nebula + orbital planet horizon.
- **Responsive Dual Controls:** Keyboard (`WASD` / Arrow Keys) + Mouse/Touch drag-follow (`touch-action: none` mobile-ready) clamped strictly inside screen bounds.
- **Primary Laser & Auto-Fire:** Object-pooled Nova Cyan (`#00E5FF`) twin lasers spawned directly from real GLB Empties (`Muzzle_Primary_L`, `Muzzle_Primary_R`), controlled via `Spacebar`, Click/Touch Hold, or **Auto-Fire** toggle (`[F]` key / HUD button).

### C. Enemy Waves, Combat Collisions & VFX (`GameplayScene.js`)
- **3 Active Enemy Classes (Pre-allocated Object Pools, Facing `-X` Left):**
  | Enemy | GLB (`public/assets/models/enemies/`) | Scene Scale | HP | Score | Drop Rate | Behavior |
  | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
  | **`ScoutDrone`** | `ScoutDrone.glb` (`448 tris`) | `0.86` | `30` | `100` | `15%` | Fast 3–5 ship Sine Wave formations with dynamic roll banking |
  | **`StrikerGunship`** | `StrikerGunship.glb` (`638 tris`) | `0.72` | `90` | `250` | `35%` | Mid-range hover & strafe; fires aimed 2-round `#FF4D4D` plasma bursts |
  | **`MountedTurret`** | `MountedTurret.glb` (`512 tris`) | `0.85` | `130` | `350` | `45%` | Drifts on top/bottom station debris slabs; aims `Turret_Head` & fires dual `#FFB300` shots |
- **Combat Juice & Survivability:** Per-instance **Hit Flash**, **Particle Burst + Flash Explosions** (object-pooled), Hit Sparks, **Invulnerability Frames (`1.25s` + ship blink)**, **Micro Screen Shake**, and **Game Over (`MISSION FAILED`)** overlay with `RETRY STAGE 1` & `RETURN TO HANGAR`.

### D. Stage 1 Boss Fight & Stage Clear (`Boss_VoidHarbinger.glb`)
- **Trigger & Boss Warning Sequence:** Triggers automatically after clearing **Wave 3** → pauses normal waves → displays flashing translucent **`WARNING // VOID HARBINGER DETECTED`** banner (`2.5s`) synced with `AudioManager.triggerBossMusicSequence()` → `Boss_VoidHarbinger` (`scale 0.44`, `2,280 tris`) glides in from `+X` (invulnerable during entrance) and opens the Boss HP Bar.
- **2-Phase Combat (`2,800 HP` Total):**
  - **Phase 1 (`2,800 → 1,401 HP`):** Smooth vertical patrol alternating **5-Way Spread Volley** (`Muzzle_Main`) and **3-Round Aimed Twin Railgun Burst** (`Muzzle_Railgun_L/R`).
  - **Phase 2 — Enraged (`≤ 1,400 HP`):** Screen shake + core energy burst + crimson-orange enraged `Core_Glow` & thrusters + HUD switches to `PHASE 2 // ENRAGED` + **guaranteed helper drop (`HEAL` or `SPREAD`)**. Faster movement cycling:
    1. **Heavy Void Beam** (fires immediately on Phase 2 entry & repeats every 3rd attack): **`0.82s` Telegraph Sight Line + Charge Sphere** → **`0.95s` Full-Screen Heavy Void Laser Beam**
    2. **Wide 7-Way Fan Barrage** (`#FF3B3B` / `#FFB300`)
    3. **Rapid 4-Round Aimed Railgun Volley**
- **Defeat & Victory:** At `0 HP`, boss stops firing, clears enemy bullets, plays **6 staggered Chain Explosions + Final Supernova Detonation**, plays `playVictoryChime()`, awards **`+2,500` Boss Bonus**, gently fades out boss BGM, and opens **`MISSION ACCOMPLISHED // STAGE 1 CLEARED`** with `[ PLAY AGAIN ]` and `[ RETURN TO HANGAR ]`.

### E. Power-Up Drops System (3 Types, Object-Pooled + Magnet Pull)
- Capsules drift slowly left (`-X`), spin in 3D, and smoothly accelerate toward the player via **Magnet Pull** (`7.4m` radius).
  1. **`HEAL` (`#00FF88` Neon Green Plus Capsule):** Restores **`+30 Hull Integrity`** (up to `100`).
  2. **`SHIELD` (`#00E5FF` Nova Cyan Orbital Orb):** Activates translucent **3D Geodesic Energy Dome** around `Ship_Velocity` for **`10.0s` or `2 Hits`** (shatter burst + `playShieldBreak()` + `0.95s` invulnerability on break).
  3. **`SPREAD LASER` (`#FFB300` Amber Diamond Tri-Prong):** Upgrades primary weapon to **5-Way Spread Shot (`-20°..+20°`)** for **`10.0s`** (resets timer on re-pickup).
- **HUD Feedback:** Live top-left countdown buff pills (`SHIELD: 2 HITS` / `SPREAD LASER`) + color-coded floating pickup callout toast (`+30 HULL`, `SHIELD UP // 2 HITS`, `SPREAD LASER!`).

### F. Hybrid Procedural Audio & Synthwave Soundtrack (`AudioManager.js`, `SynthBGM.js`, `GameState.js`)
- **Procedural 4-Track Synthwave Sequencer (`SynthBGM.js`):** Precision Web Audio API **Lookahead Scheduler** (`25ms` tick / `130ms` lookahead) routed through warm Lowpass + Compressor into `bgmGain` with `~1.0s` crossfade:
  - `bgm_title` (`120 BPM` — Upbeat Sci-Fi Adventure)
  - `bgm_hangar` (`85 BPM` — Chill Space Synth)
  - `bgm_stage1` (`130 BPM` — Mysterious Arcade Synthwave)
  - `bgm_boss` (`150 BPM` — High-Energy Dark Synth)
- **MP3 Override Support:** Placing matching `.mp3` files (`bgm_title.mp3`, `bgm_hangar.mp3`, `bgm_stage1.mp3`, `bgm_boss.mp3`) in `05_WEB_GAME/public/assets/audio/bgm/` overrides the procedural track seamlessly; missing files fall back silently to `SynthBGM.js` with zero errors.
- **Dual Audio Mixer & Persistence:** Independent **MUSIC (`0.7` default)** and **FX (`0.8` default)** Sci-Fi range sliders + Master Mute (`localStorage` persisted), accessible from Title, Hangar, and Gameplay HUD gear icon, plus **`[ TEST BOSS WARNING ]`** preview toggle in Settings.
- **Complete Procedural SFX Suite:** UI Hover/Click/Hologram, Start Portal Warp, Hangar Ambience, Nano-Assembly + Complete Chime, Launch Ignition, Primary Laser, Enemy Hit/Explosion, Player Hit, Power-Up Pickup (`HEAL`/`SHIELD`/`SPREAD`), Shield Break, Boss Warning Siren (`2.5s` Klaxon + Sub-Drop), Boss Beam Charge/Fire, and Victory Chime.

---

## 2. Ready-to-Use 3D Assets Summary (Blender 5.3 → glTF 2.0 `.glb`)

| Category | Asset | Triangles | Status |
| :--- | :--- | :---: | :--- |
| **Environment** | `Hangar_Bay.glb` (`453 KB`), `Hangar_Props.glb` (`588 KB`, 2 Rigs) | `8,992` / `8,508` | Live in Hangar |
| **Player Ship** | `Ship_Velocity.glb` Hybrid v2 (`149 KB`) + v1 Backups preserved | `2,988` (`PASS`) | Live in Title, Hangar & Stage 1 |
| **Enemies** | `ScoutDrone.glb`, `StrikerGunship.glb`, `MountedTurret.glb` | `448` / `638` / `512` | Live in Stage 1 Waves |
| **Boss** | `Boss_VoidHarbinger.glb` (`136 KB`) | `2,280` (`PASS`) | Live in Stage 1 Boss Fight |

---

## 3. Run & Build Commands

```powershell
Set-Location 'D:\workflow\PROJECT_NOVA\05_WEB_GAME'

# Start local dev server (http://localhost:5173)
npm run dev

# Build production bundle (outputs to dist/)
npm run build
```

---

## 4. Recommended Next Phases
1. **Deploy to Cloudflare Pages (Live Web & Mobile Test):** Publish `05_WEB_GAME/dist` to test touch drag-controls, Auto-Fire, and audio unlock on real iOS/Android mobile browsers.
2. **Unlock Second Playable Ship (`CLASS 02: TITAN`):** Model & integrate heavy armored `Ship_Titan.glb` (with `Landing_Gear` & Hangar Nano-Assembly) and distinct heavy plasma cannon / high-hull stats.
3. **Stage 2 Development & Progression:** Add Stage Selector from `BAY_WINDOW` in Hangar, save High Score / Nova Credits rewards from Stage 1 Clear to `localStorage`, and introduce Stage 2 biome + new enemy/boss encounter.
