# PROJECT NOVA — Attachment Empties, Orientation & Rigging Contract

Every 3D model exported from Blender to Roblox Studio must adhere to this exact node hierarchy and coordinate contract so `ShipVisualController.luau`, `EnemyArchetypePool`, and `ModularBossRig` work without per-asset code hacks.

---

## 1. Coordinate System (2.5D Horizontal Standard — Step 6.4+)

| Axis | Blender (`Z-Up`) | glTF / Roblox (`Y-Up`) | Gameplay Meaning (`64 × 44` Horizontal Arena) |
| :--- | :---: | :---: | :--- |
| **Right / Player Forward** | **`+X`** | **`+X`** | Direction player ships face & fire |
| **Left / Enemy Forward** | **`-X`** | **`-X`** | Direction enemies, turrets & bosses face & fire |
| **Up / Dorsal** | **`+Z`** | **`+Y`** | Top of ship/chunk (visible to 15° Side-Top camera) |
| **Depth / Lane** | **`+Y` / `-Y`** | **`-Z` / `+Z`** | Lateral wing span / lane depth (wings bank on dodge) |

### Mandatory Transform Rules
- **World Origin `(0, 0, 0)`** = Gameplay hitbox center (`FX_Core`).
- **Scale** = `1.0 Blender Meter = 1.0 Roblox Stud`.
- **Apply All Transforms** (`Ctrl+A → All Transforms`) on every mesh object before export so rotation is `(0, 0, 0)` and scale is `(1, 1, 1)`.

---

## 2. Standard Attachment Empties (`PLAIN_AXES`)

Create Blender `Empty` objects (`type='PLAIN_AXES'`, display size `0.3`) at exact attachment positions. Never merge empties into meshes.

### Required by Asset Type
| Empty Name | Required On | Expected Position | Purpose in Roblox |
| :--- | :--- | :--- | :--- |
| `FX_Core` | **All Ships, Enemies, Bosses** | `(0.0, 0.0, 0.0)` | Hitbox center, shield bubble, graze sparks, hit flash |
| `FX_Thruster_L` / `FX_Thruster_R` (or `FX_Thruster_Main`) | **All Ships & Flying Enemies** | Exhaust nozzle (`-X` for Player, `+X` for Enemy) | Particle trail / thruster beam anchor |
| `Muzzle_Primary_L` / `Muzzle_Primary_R` (or `Muzzle_Primary` / `Muzzle_Center`) | **All Shooting Units** | Weapon barrel tip (`+X` for Player, `-X` for Enemy) | Client projectile spawn origin |
| `Muzzle_Turret_01` ... `Muzzle_Turret_N` | **MountedTurret / Bosses** | Each turret barrel tip (`-X` default) | Multi-barrel / phased pattern origins |
| `Mount_Turret_01` ... `Mount_Turret_N` | **Stage Chunks (Optional)** | Surface mount point on top/bottom island | Anchor for `MountedTurret` spawning on Chunk |

### Reference Benchmark (`Ship_Velocity_Stats.txt`)
```text
MESH  | Body_Hull        | tris=1196 | verts=678 | mats=5
MESH  | Canopy_Glass     | tris=104  | verts=60  | mats=2
MESH  | Engine_L         | tris=364  | verts=245 | mats=5
MESH  | Engine_R         | tris=364  | verts=245 | mats=5
EMPTY | FX_Core          | loc=(0.000, 0.000, 0.000)
EMPTY | FX_Thruster_L    | loc=(-0.720, -2.920, 0.020)
EMPTY | FX_Thruster_R    | loc=(0.720, -2.920, 0.020)
EMPTY | Muzzle_Primary_L | loc=(-1.180, 1.080, -0.140)
EMPTY | Muzzle_Primary_R | loc=(1.180, 1.080, -0.140)
TOTAL_TRIS: 2028
```
*(Note: In Step 6.4+ native horizontal models, `Muzzle_*` sits at positive `X` for players and negative `X` for enemies, while `FX_Thruster_*` sits at the opposite `X` tail.)*

---

## 3. Modular Sub-Mesh Naming Convention

Split meshes only where needed for animation, neon material assignment, or boss destructible parts (keep draw calls low for mobile 45–52 FPS):

- **Player Ships:** `Body_Hull`, `Canopy_Glass`, `Engine_L`, `Engine_R` (optional `Wing_Glow` if separating neon)
- **Enemies:** `Hull_Main`, `Core_Glow` (optional `Engine_Main` / `Turret_Head` for rotating `MountedTurret`)
- **Stage Chunks (`32 Studs` wide):** `Chunk_Terrain`, `Chunk_Detail`, `Chunk_Hazard` (total `< 1,500 tris`)
- **Bosses:** `Boss_Core` (x2 damage weakpoint), `Boss_Hull`, `Boss_Wing_Top`, `Boss_Wing_Bot`, `Boss_Turret_01..N` (total `< 5,000 tris`)

---

## 4. Roblox Gameplay Separation Contract

Visual meshes **NEVER** handle physics or hit detection:
- **Gameplay Layer (`ShipRoot` / `EnemyRoot`):** Invisible anchored math node on `Y = 0`; collisions computed in `CollisionMath.luau`.
- **Visual Layer (`ShipVisual` / `EnemyVisual`):** Attached to root with `Anchored = true`, `CanCollide = false`, `CanQuery = false`, `CanTouch = false`, `Massless = true`, `CastShadow = false`, and zero dynamic lights.
