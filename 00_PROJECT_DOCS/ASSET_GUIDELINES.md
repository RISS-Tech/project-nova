# PROJECT NOVA — 3D Asset & Technical Art Guidelines

This document defines the strict 3D modeling, naming, export, and integration contract between **Blender (`blender-mcp`)** and **Roblox Studio (`Roblox_Studio` MCP)**.

---

## 1. 3D Pipeline & Export Standard
- **Primary Export Format:** **`.glb` (Binary glTF 2.0)**
  - **Unit Scale:** `1.0 Blender Meter = 1.0 Roblox Stud` (avoids FBX `1 cm = 1 stud` `28x–100x` scale inflation).
  - **Textures & Materials:** Embed PBR textures directly inside the `.glb` container (`Principled BSDF` Base Color, Metallic, Roughness, Normal, Emission). Note that plain untextured `Principled BSDF` base colors are linear RGB and must be verified/restored in sRGB on `MeshPart.Color` after Studio import.
  - **Modifiers:** Always export with `apply_modifiers = true` on export copies (never destructively collapse modifiers on the master `.blend` source without saving a backup).
  - **Clean Scene Filter:** Export **meshes and attachment empties only**—exclude Blender `Camera`, `Light`, and temporary construction helpers.

---

## 2. Coordinate System, Orientation & Origin
- **Roblox Forward Axis:** **`-Z` Forward** (ship nose points toward `-Z`, engines exhaust toward `+Z`).
- **Roblox Up Axis:** **`+Y` Up** (`+X` Right).
  - *Blender Note:* Blender uses `Z-Up`. When modeling in Blender (`-Y` Forward, `+Z` Up), verify that the `.glb` exporter's `+Y Up` conversion places the ship nose cleanly along **`-Z`** and top dorsal fin along **`+Y`** inside Roblox Studio.
- **Origin / Pivot Point:**
  - World Origin `(0, 0, 0)` must sit at the **geometric gameplay core (center of mass)** of the ship on the horizontal plane—matching the center of `ShipRoot`'s circular 2D hitbox.

---

## 3. Polygon & Performance Budgets
To guarantee **60 FPS** on low-end mobile phones and tablets during 4-player Co-op + Boss bullet curtains:

| Asset Category | Triangle Budget (Max) | Notes |
| :--- | :--- | :--- |
| **Player Ship (Base + Attachments)** | **`< 4,000 tris`** | Target `1,500–3,500 tris` for crisp arcade silhouettes (`VELOCITY`, `TITAN`, `PHANTOM`). |
| **Standard Enemy Drone / Hazard** | **`< 1,200 tris`** | Instanced/pooled frequently during Stage 1–2 waves. |
| **Stage / Event Boss** | **`< 12,000 tris`** | Split into modular sub-parts (core, turrets, wings) under Roblox's per-mesh limit (`<= 20,000 tris`). |
| **Projectiles & Energy Orbs** | **`< 150 tris`** | Built directly in Roblox Studio or ultra-low-poly meshes for `ObjectPool` + `BulkMoveTo`. |

---

## 4. Gameplay Separation Contract (`ShipRoot` vs. `ShipVisual`)
**Visual meshes NEVER drive gameplay physics or collision.**

1. **`ShipRoot` (Gameplay & Hitbox Layer — Roblox Native):**
   - Invisible, anchored, non-collidable (`Anchored = true`, `CanCollide = false`, `CanQuery = false`, `CanTouch = false`) root controller locked strictly to the **`Y = 0`** 2D gameplay plane.
   - Collision is evaluated mathematically in `CollisionMath.luau` using `ShipConfig.HitboxRadius` (inner damage circle) and `ShipConfig.GrazeRadius` (outer graze ring).
2. **`ShipVisual` (Presentation Layer — Greybox or Blender Model):**
   - Parented/attached dynamically to `ShipRoot` by `ShipVisualController.luau`.
   - Every `BasePart` / `MeshPart` inside `ShipVisual` must have `Anchored = true`, `CanCollide = false`, `CanQuery = false`, `CanTouch = false`, and `Massless = true`.
   - `ShipVisualController` applies smooth visual roll/banking (`±25°`), recoil, shield shaders, and thruster trails to `ShipVisual` **without ever rotating or distorting `ShipRoot`'s 2D circular hitbox**.
   - Allows swapping Phase 1 Greybox models for Phase 2/T6 Blender `.glb` ships with **zero changes to gameplay or movement scripts**.

---

## 5. Standard Naming Convention

### Ship Models
- `Ship_Velocity` — Class 01 (Speed / Blue & Cyan identity)
- `Ship_Titan` — Class 02 (Defense / Orange & Gold identity)
- `Ship_Phantom` — Class 03 (Tech / Violet & Magenta identity)

### Required Sub-Components & Attachment Points
Every ship model (both Greybox and final Blender `.glb`) must expose consistent child sub-meshes or `Attachment` markers so `ShipVisualController` and weapon/VFX systems work identically across all classes:
- `Hull_Main` — Primary fuselage mesh
- `Engine_L` / `Engine_R` — Left and right engine pods (modular for evolution visual upgrades)
- `FX_Thruster` (or `FX_Thruster_L` / `FX_Thruster_R`) — Exhaust trail / particle emitter anchor at `+Z` tail
- `FX_Core` — Center-of-ship anchor for shields, Evolution Stasis bubble, Graze sparks, and Energy Link beams
- `Muzzle_Primary` (optional `Muzzle_L` / `Muzzle_R`) — Origin points at `-Z` nose/wings for client projectile visuals

---

## 6. File Organization & Backup Rules
1. **Strict Directory Separation on Drive `D:`:**
   - Master editable `.blend` files live **exclusively** in `D:\workflow\PROJECT_NOVA\01_BLENDER\Source\` (`Ships/`, `Boss/`, `Environment/`, `Materials/`).
   - Game-ready `.glb` (and optional `.fbx`) exports live **exclusively** in `D:\workflow\PROJECT_NOVA\02_EXPORTS\` (`Ships/`, `Boss/`, `Environment/`).
   - Never mix source `.blend` files into `02_EXPORTS/`, and never place temporary exports inside `01_BLENDER/Source/`.
2. **Non-Destructive Backup Rule:**
   - **Never overwrite an existing approved `.blend` source file without saving a versioned backup first** (e.g., `Ship_Velocity_v01.blend`, `Ship_Velocity_v02.blend`).
   - Perform destructive export prep (applying modifiers, triangulating, or decimating) on temporary scene duplicates or via non-destructive `.glb` exporter flags.
3. **Open Cloud Upload Gate:**
   - Because Roblox Open Cloud uploads create **permanent assets** on the creator's account, no `.glb` file in `02_EXPORTS/` is uploaded to Roblox Studio until:
     1. Viewport renders (`FRONT`, `TOP`, `SIDE`, `PERSPECTIVE`) and triangle counts (`< 4,000 tris`) are inspected and approved by the human designer.
     2. Core gameplay feel has already been validated using Greybox placeholders in Roblox Studio.
