---
name: project-nova-3d-pipeline
description: >-
  PROJECT NOVA 3D asset production pipeline and QA standard for Blender 5.3 (BLENDER_EEVEE)
  to Roblox Studio (.glb) from Step 6.4 onward. Use whenever modeling, texturing, orienting,
  exporting, preview-rendering, or inspecting 3D assets (Player Ships, Enemies, Mounted Turrets,
  Stage Chunks, Bosses, or Hazards) for PROJECT NOVA's 2.5D horizontal space shooter.
---

# PROJECT NOVA — 3D Asset Pipeline (`Step 6.4+`)

Standardized Blender 5.3 → `.glb` → Roblox Studio workflow locked from Lessons Learned in Steps 6.2–6.3b.
Source-of-truth project docs:
- `D:\workflow\PROJECT_NOVA\00_PROJECT_DOCS\ASSET_GUIDELINES.md`
- `D:\workflow\PROJECT_NOVA\00_PROJECT_DOCS\GAME_DESIGN.md`
- `D:\workflow\PROJECT_NOVA\00_PROJECT_DOCS\HORIZONTAL_PIVOT_SPEC.md`
- Benchmark reference: `D:\workflow\PROJECT_NOVA\01_BLENDER\Renders\Ship_Velocity_Stats.txt` (`2,028 tris`, `5.015 × 5.800 × 1.340 m`, `106.51 KB .glb`)

---

## 1. Non-Negotiable Budgets & Technical Locks

### A. Mobile Polygon Budget (`45–52 FPS` Target)
| Asset Category | Max Triangles | Typical Examples |
| :--- | :---: | :--- |
| **Player Ship** | **`< 3,500 tris`** | `Ship_Velocity` (2,028 tris), `Ship_Titan`, `Ship_Phantom` |
| **Enemy / Turret / Hazard** | **`< 800 tris`** | `ScoutDrone`, `StrikerGunship`, `MountedTurret`, `Asteroid` |
| **Stage Environment Chunk** | **`< 1,500 tris`** | `32-Stud` wide modular `ChunkStreamer` blocks (max 3 active) |
| **Stage / Event Boss** | **`< 5,000 tris`** | `VOID HARBINGER` (split into modular Core + Destructible Parts) |

### B. Origin, Scale & 2.5D Horizontal Orientation
- **Origin:** World Origin `(0, 0, 0)` at the **geometric gameplay core** (center of mass on the horizontal gameplay plane).
- **Scale:** `1.0 Blender Meter = 1.0 Roblox Stud`.
- **Transforms:** **ALWAYS Apply All Transforms** (`Location`, `Rotation`, `Scale`) on every mesh before exporting `.glb`.
- **2.5D Horizontal Orientation (Step 6.4+ Native Standard):**
  - **Player Ships:** Nose/Forward points **`+X` (Right)**, Thrusters at **`-X` (Left)**, Dorsal Top at **`+Z` in Blender** → **`+Y` Up in glTF/Roblox**.
  - **Enemies / Turrets / Bosses:** Nose/Muzzle points **`-X` (Left)**, Engines/Rear at **`+X` (Right)**, Top at **`+Z` in Blender** → **`+Y` Up in glTF/Roblox**.
  - *(Legacy note: `Ship_Velocity.glb` from Step 6.2 was modeled facing `+Y`/`-Z` and rotated 90° on import. All Step 6.4+ models MUST natively face `+X` or `-X` so zero rotation hacks are needed.)*

### C. Materials, Palette & Roblox Performance Rules
See [palette-and-materials.md](./references/palette-and-materials.md) for full Hex codes and Principled BSDF presets.
- **Player Faction (Cool Heroic):** Blue-Grey Metallic + Neon Cyan (`#00D2FF` for `VELOCITY`; Orange-Gold for `TITAN`; Violet-Magenta for `PHANTOM`).
- **Enemy Faction (High-Contrast Danger):** Dark Obsidian/Crimson chassis + Hot Red (`#FF2A4B`), Neon Magenta (`#FF2E93`), Warning Orange (`#FF6B1A`) with bright white-hot cores so hazards cut sharply through dark space.
- **Roblox Studio Import Locks (Mandatory on every imported `MeshPart` / `BasePart`):**
  1. **`CastShadow = false`** (never enable shadows on ships, enemies, bullets, or chunks).
  2. **NO `PointLight` / `SpotLight` / `SurfaceLight`** (use `Neon` material + emissive color only; dynamic lights tank mobile FPS).
  3. **`Anchored = true`, `CanCollide = false`, `CanQuery = false`, `CanTouch = false`, `Massless = true`** on all visual meshes (gameplay collision is strictly math-driven via `CollisionMath.luau`).
  4. Verify/restore **sRGB color** on untextured `MeshPart.Color` after Studio import (glTF exports linear RGB).

### D. Required Attachment Empties
See [attachments-and-rigging.md](./references/attachments-and-rigging.md) for naming and coordinates.
- **`FX_Core`** — Required on all ships, enemies, and bosses at `(0, 0, 0)` (hitbox center, shield/hit-flash anchor).
- **`Muzzle_*`** — Required on every model that fires (`Muzzle_Primary_L`, `Muzzle_Primary_R`, `Muzzle_Center`, `Muzzle_Turret_01`).
- **`FX_Thruster_*`** — Required on every model with engines/exhaust (`FX_Thruster_L`, `FX_Thruster_R`, `FX_Thruster_Main`).
- **Clean Export Filter:** Export **meshes and attachment empties ONLY** (exclude Blender `Camera`, `Light`, and construction helpers).

---

## 2. Directory & Non-Destructive Rules

| Folder | Contents | Rule |
| :--- | :--- | :--- |
| `D:\workflow\PROJECT_NOVA\01_BLENDER\Source\<Category>\` | Master `.blend` files (`Ships/`, `Enemies/`, `Boss/`, `Environment/`) | Never overwrite an approved `.blend` without saving a versioned backup (`_v01`, `_v02`). |
| `D:\workflow\PROJECT_NOVA\01_BLENDER\Renders\` | 4-angle preview PNGs + `*_Stats.txt` | Generated before any Roblox import or Open Cloud upload. |
| `D:\workflow\PROJECT_NOVA\02_ASSETS\3D\<Category>\` | Game-ready `.glb` exports | Clean export with `apply_modifiers = true`, meshes + empties only. |

---

## 3. End-to-End Execution Workflow (Step 6.4+)

Follow these 5 steps in order for every new 3D asset:

### Step 1 — Model & Material Setup (Blender 5.3)
1. Model with `1m = 1 Stud`, origin at `(0, 0, 0)`, facing **`+X`** (Player) or **`-X`** (Enemy/Turret/Boss).
2. Assign faction PBR + Neon materials from [palette-and-materials.md](./references/palette-and-materials.md).
3. Place required `Empty` (`PLAIN_AXES`) objects: `FX_Core`, `Muzzle_*`, `FX_Thruster_*` per [attachments-and-rigging.md](./references/attachments-and-rigging.md).
4. Save versioned master file to `01_BLENDER\Source\<Category>\<AssetName>.blend`.

### Step 2 — Pre-Export Cleanup & `.glb` Export
1. Apply all transforms (`Location / Rotation / Scale`) on meshes.
2. Verify triangle count is strictly under budget (`< 3,500` Player, `< 800` Enemy/Turret, `< 1,500` Chunk, `< 5,000` Boss).
3. Export `.glb` (`export_format='GLB'`, `export_apply=True`, `export_yup=True`, `export_lights=False`, `export_cameras=False`, `export_extras=True`) to `02_ASSETS\3D\<Category>\<AssetName>.glb`.

### Step 3 — Automated 4-Angle Preview Render (Blender 5.3 `BLENDER_EEVEE`)
Run [render_4views_eevee.py](./scripts/render_4views_eevee.py) to generate Top, Side, Front, and 3/4 Perspective renders on a bright studio backdrop:

```powershell
blender -b "D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Enemies\ScoutDrone.blend" `
  --python "D:\workflow\PROJECT_NOVA\.agents\skills\project-nova-3d-pipeline\scripts\render_4views_eevee.py" `
  -- --name ScoutDrone --out "D:\workflow\PROJECT_NOVA\01_BLENDER\Renders" --facing=-X
```

> **CLI Tip (`argparse`):** Always pass negative axes using `=` (`--facing=-X` or `--facing=-Y`) instead of `--facing -X`, because Python's `argparse` otherwise interprets `-X` as a separate option flag and exits with an error.

Or invoke directly inside `blender-mcp` (`run` tool) by importing `render_4views`:
```python
import sys
sys.path.append(r"D:\workflow\PROJECT_NOVA\.agents\skills\project-nova-3d-pipeline\scripts")
import render_4views_eevee
render_4views_eevee.render_4views(asset_name="ScoutDrone", out_dir=r"D:\workflow\PROJECT_NOVA\01_BLENDER\Renders")
```

### Step 4 — Automated `.glb` Stats & Budget Audit
Run [inspect_glb_stats.py](./scripts/inspect_glb_stats.py) to verify triangle count, bounds `X/Y/Z`, mesh/empty list, file size in KB, and write `<AssetName>_Stats.txt`:

```powershell
python "D:\workflow\PROJECT_NOVA\.agents\skills\project-nova-3d-pipeline\scripts\inspect_glb_stats.py" `
  "D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Enemies\ScoutDrone.glb" `
  --category enemy `
  --out "D:\workflow\PROJECT_NOVA\01_BLENDER\Renders\ScoutDrone_Stats.txt"
```

Supported `--category` values: `player` (`3,500`), `enemy` (`800`), `chunk` (`1,500`), `boss` (`5,000`).

### Step 5 — Human Review Gate & Roblox Studio Import
1. Present the 4 rendered PNGs (`_Top`, `_Side`, `_Front`, `_Perspective`) and `*_Stats.txt` to the Game Designer before uploading to Roblox Open Cloud.
2. Upon approval, import into Roblox Studio and enforce:
   - `CastShadow = false` on all parts
   - Zero `PointLight` / dynamic lights
   - `Anchored = true`, `CanCollide = false`, `CanQuery = false`, `CanTouch = false`, `Massless = true`
   - Verify sRGB colors and attachment positions match `ShipVisualController` / `EnemyVisual` contract.
