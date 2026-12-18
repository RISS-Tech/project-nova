# PROJECT NOVA — Project Handoff & Milestone Summary

**Milestone Checkpoint:** Interactive 3D Hangar Hub, Hybrid `Ship_Velocity` v2, Procedural `AudioManager`, and Atmospheric Polish  
**Target Next Phase:** Stage 1 Horizontal 2.5D Space Shooter Gameplay  
**Workspace Root:** `D:\workflow\PROJECT_NOVA`

---

## 1. Ready-to-Use 3D Assets (Blender 5.3 → glTF 2.0 `.glb`, Scale 1:1 Meters)

### A. Hangar Hub & Player Ship (PBR Palette: Dark Steel `#1E242E`, Brushed Titanium `#8C9BA8`, Nova Cyan `#00E5FF`, Safety Amber `#FFB300`)
| Asset | GLB Path (`02_ASSETS/3D/` & `05_WEB_GAME/public/`) | Triangles | Dimensions (glTF W × H × D) | Key Nodes / Rigs / Attachments |
| :--- | :--- | :---: | :---: | :--- |
| **`Hangar_Bay.glb`** | `Environment/Hangar_Bay.glb` (`453.45 KB`) | `8,992` | `24.00m × 9.50m × 18.00m` | 6 Raycaster Meshes: `MAIN_HALL`, `LANDING_PAD` (Top `Y = 0`), `BAY_WINDOW` (`BLEND` transparent glass), `TROPHY_STAND`, `BANNER_SLOT_01`, `BANNER_SLOT_02` |
| **`Hangar_Props.glb`** | `Environment/Hangar_Props.glb` (`587.69 KB`) | `8,508` | `5.80m × 3.80m × 1.58m` | 2 Independent Skinned Rigs:<br>• `WELDING_ARM_RIG`: `Bone_Base → Bone_Joint_02 → Bone_Joint_01 → Torch_Tip`<br>• `MAINT_DRONE`: `Bone_Drone_Root → (Claw_Arm_L, Claw_Arm_R)` |
| **`Ship_Velocity.glb` (Hybrid v2)** | `Ships/Ship_Velocity.glb` (`148.85 KB`) | `2,988` (`PASS < 3,500`) | `9.71m × 3.21m × 11.60m` | Meshes: `Body_Hull`, `Canopy_Glass`, `Engine_L`, `Engine_R`, `Landing_Gear` (flush `Y = 0`, hideable in flight)<br>Empties: `FX_Core`, `Muzzle_Primary_L`, `Muzzle_Primary_R`, `FX_Thruster_L`, `FX_Thruster_R` |

- **v1 Backups Preserved:**
  - `01_BLENDER/Source/Ships/Ship_Velocity_v1_Backup.blend`
  - `02_ASSETS/3D/Ships/Ship_Velocity_v1_Backup.glb`
- **Procedural Build Scripts:**
  - `01_BLENDER/Source/Environment/scripts/build_hangar_bay.py`
  - `01_BLENDER/Source/Environment/scripts/build_hangar_props.py`
  - `01_BLENDER/Source/Ships/scripts/build_ship_velocity.py`

### B. Stage 1 Enemies & Boss (Facing `-X` Left, Ready for Stage 1 Gameplay)
| Asset | GLB Path (`02_ASSETS/3D/` & `05_WEB_GAME/public/`) | Triangles | Dimensions (glTF W × H × D) | Budget Status |
| :--- | :--- | :---: | :---: | :---: |
| **`ScoutDrone.glb`** | `Enemies/ScoutDrone.glb` (`29.83 KB`) | `448` | `2.83m × 1.04m × 3.20m` | `PASS (448 / 800)` |
| **`StrikerGunship.glb`** | `Enemies/StrikerGunship.glb` (`40.86 KB`) | `638` | `5.90m × 1.76m × 5.76m` | `PASS (638 / 800)` |
| **`MountedTurret.glb`** | `Enemies/MountedTurret.glb` (`32.41 KB`) | `512` | `3.28m × 2.09m × 2.29m` | `PASS (512 / 800)` |
| **`Boss_VoidHarbinger.glb`** | `Bosses/Boss_VoidHarbinger.glb` (`132.43 KB`) | `2,280` | `22.31m × 7.07m × 26.25m` | `PASS (2,280 / 5,000)` |

---

## 2. Completed Web Game Systems (`05_WEB_GAME/` — Three.js + Vite)

- **`TitleScene.js` & Hexagonal Energy Portal Transition:**
  - Deep-space starfield, curved Fresnel planet horizon, drifting asteroids, and `Ship_Velocity` hologram (`Landing_Gear` hidden in flight) framed cleanly between `"PROJECT NOVA"` and `"START"`.
  - Pure 8-ring **Hexagonal Energy Portal** tunnel with radial core surge (`#00E5FF` / `#FFB300`) and smooth cyan-white warp flash transitioning seamlessly into `HangarScene` (zero rectangular airlock wall artifacts).
- **`HangarScene.js` & `main.js` (Interactive 3D Hub at World `(0, 0, 0)`):**
  - `Hangar_Bay.glb` at `(0, 0, 0)`, `Ship_Velocity.glb` v2 parked flush on `LANDING_PAD` (`Y = 0.000`), `WELDING_ARM_RIG` mounted flush on floor (`Y = -0.200m`) with 4-bone articulation & `Torch_Tip` sparks, and `MAINT_DRONE` patrolling with independent `Bone_Drone_Root` / `Claw_Arm_L` / `Claw_Arm_R` animations.
  - **Camera & Controls:** `OrbitControls` (`FOV 58°`, `minDistance 6.0`, `maxDistance 12.6`) with strict hard interior room clamping (`X: ±10.45`, `Y: 0.60..6.95`, `Z: -7.45..7.65`).
  - **Drag-to-Rotate Ship:** Capture-phase Raycaster intercepts pointer-down on `Ship_Velocity`, pauses `OrbitControls`, and rotates the ship smoothly 360° around Y (`< 6px` click still triggers assemble/inspect).
  - **6-Target Raycaster (Hover Highlight + Tooltip + Click Modal):** `SHIP_VELOCITY`, `LANDING_PAD`, `BAY_WINDOW`, `TROPHY_STAND`, `BANNER_SLOT_01`, `BANNER_SLOT_02`.
  - **Atmospheric Polish:** Calibrated `ACESFilmicToneMapping` (`1.02`) + restrained `UnrealBloomPass` (`0.16 / 0.26 / 0.94`) + `RoomEnvironment` PMREM reflections, custom GLSL **Volumetric Spotlight Cone** over `TROPHY_STAND`, 3-layer **Cosmic Nebula** outside transparent `BAY_WINDOW`, balanced `#FFB300` Safety Amber vs `#00E5FF` Cyan lighting, and dark-glass HUD panels for `.hangar-brand` and 3D callouts.
- **`AudioManager.js` + `GameState.js` + `UIManager.js`:**
  - Procedural Web Audio API synthesizer with Autoplay Policy unlock, smooth anti-pop Mute/Unmute fades persisted in `localStorage` (`project_nova_audio_enabled`), wired across `[ AUDIO: ON / OFF ]` and Settings modal.
  - Active SFX: UI/Raycaster Hover, UI Click, Hologram Open (Cyan/Amber), Locked Beep, Start Warp Fly-Through, continuous Hangar Reactor Ambience, Nano-Assembly Scanner/Weld loop + Completion Chime, and Confirm & Launch Afterburner Roar.
  - Pre-built `loadBGM()` / `playBGM()` / `stopBGM()` pipeline ready for external `.mp3`/`.ogg` tracks.

---

## 3. Run & Build Commands

```powershell
cd D:\workflow\PROJECT_NOVA\05_WEB_GAME

# Start local development server (http://localhost:5173)
npm run dev

# Production build verification (outputs to dist/)
npm run build
```

---

## 4. Next Phase Plan — Stage 1 Horizontal 2.5D Gameplay

1. **Confirm & Launch Transition:** Wire `CONFIRM & LAUNCH` (`launchConfirmed` state) to transition cleanly from `HangarScene` into a new `Stage1Scene.js` (horizontal side-scrolling 2.5D camera aligned to the `64 × 44` arena standard).
2. **Player Flight Rig & Controls:**
   - Instantiate `Ship_Velocity.glb` with **`Landing_Gear.visible = false`**, oriented for horizontal flight (`+X` forward, wing banking on vertical movement).
   - Add responsive keyboard (`WASD` / Arrow Keys) & pointer/touch movement clamped within arena boundaries, plus Dash Drive / Afterburner boost.
3. **Weapon & Combat Core:**
   - Spawn pooled cyan laser projectiles directly from **`Muzzle_Primary_L`** and **`Muzzle_Primary_R`** empties with fire SFX in `AudioManager`.
   - Load and spawn Stage 1 enemy waves (`ScoutDrone.glb`, `StrikerGunship.glb`, `MountedTurret.glb`) leading up to the **`Boss_VoidHarbinger.glb`** multi-part boss encounter.
4. **Gameplay HUD & Audio:** Add Stage 1 HP/Shield/Score/Boss HP HUD layer, hit/explosion procedural SFX, and loop back cleanly to `HangarScene` on Victory / Retry.
