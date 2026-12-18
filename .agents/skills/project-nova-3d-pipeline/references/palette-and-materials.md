# PROJECT NOVA — Color Palette & Material Standards (PBR + Neon)

All colors below are **sRGB Hex Codes** for Blender `Principled BSDF` and Roblox Studio `MeshPart.Color`.
Because glTF 2.0 stores untextured `baseColorFactor` in **linear RGB**, always verify/restore sRGB `Color3.fromHex(...)` on imported Roblox `MeshPart`s if colors appear washed out or dark.

---

## 1. Player Faction Palette (Cool / Heroic — High Readability vs. Enemy Fire)

### Class 01: `VELOCITY` (Verified Production Preset from `Ship_Velocity.glb`)
| Material Name | Role | sRGB Hex | Metallic | Roughness | Extra / Emission |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `Mat_Hull_Blue` | Primary fuselage armor | `#345B8E` | `0.32` | `0.36` | Clearcoat `0.18` |
| `Mat_Hull_Dark` | Secondary hull / wing root | `#21395C` | `0.38` | `0.40` | — |
| `Mat_Trim_Grey` | Wing bevels / intake trim | `#7B8A9E` | `0.62` | `0.32` | — |
| `Mat_Dark_Mech` | Engine housing / mechanical recesses | `#262E3D` | `0.55` | `0.44` | — |
| `Mat_Glow_Cyan` | Thruster cores / wing neon strips | `#00D2FF` | `0.05` | `0.15` | Emission `#00D2FF`, Strength `4.5` |
| `Mat_Canopy_Cyan` | Cockpit glass canopy | `#00D2FF` | `0.18` | `0.08` | Clearcoat `0.90`, Emission Strength `1.05` |

### Class 02: `TITAN` (Defense / Vanguard)
| Material Name | Role | sRGB Hex | Metallic | Roughness | Extra / Emission |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `Mat_Titan_Armor` | Heavy hull plating | `#3D4654` | `0.45` | `0.38` | — |
| `Mat_Titan_Dark` | Underframe / shield emitters | `#1E242E` | `0.55` | `0.42` | — |
| `Mat_Titan_Gold` | Trim / heavy reinforcement | `#C98A2C` | `0.72` | `0.28` | — |
| `Mat_Glow_Amber` | Thrusters / shield energy strips | `#FFAA00` | `0.05` | `0.15` | Emission `#FFAA00`, Strength `4.0` |

### Class 03: `PHANTOM` (Tech / Tactical Control)
| Material Name | Role | sRGB Hex | Metallic | Roughness | Extra / Emission |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `Mat_Phantom_Hull` | Stealth hull | `#2A2344` | `0.38` | `0.34` | Clearcoat `0.20` |
| `Mat_Phantom_Trim` | Tech conduits / wing edges | `#6C638F` | `0.60` | `0.30` | — |
| `Mat_Glow_Violet` | Core / Option drone neon | `#B44CFF` | `0.05` | `0.15` | Emission `#B44CFF`, Strength `4.5` |

---

## 2. Enemy Faction Palette (Warm Danger — Cuts Sharply Through Dark Space)

Designed to contrast against both the dark space starfield (`#060914`–`#0D1326`) and the cool blue/cyan player faction.

| Material Name | Role | sRGB Hex | Metallic | Roughness | Extra / Emission |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `Mat_Enemy_Chassis` | Base dark armor / hull | `#231E2D` | `0.45` | `0.42` | — |
| `Mat_Enemy_Crimson` | Primary aggressive armor plates | `#9E1F3F` | `0.35` | `0.36` | Clearcoat `0.15` |
| `Mat_Enemy_Steel` | Turret barrels / mechanical joints | `#4B4458` | `0.65` | `0.35` | — |
| `Mat_Enemy_Glow_Red` | Weapon muzzles / danger eyes / cores | `#FF2A4B` | `0.05` | `0.15` | Emission `#FF2A4B`, Strength `5.0` |
| `Mat_Enemy_Glow_Pink` | Energy rings / Boss weakpoint accents | `#FF2E93` | `0.05` | `0.15` | Emission `#FF2E93`, Strength `4.5` |
| `Mat_Enemy_Glow_Orange` | Thruster exhaust / hazard stripes | `#FF6B1A` | `0.05` | `0.15` | Emission `#FF6B1A`, Strength `4.5` |
| `Mat_Enemy_Core_Hot` | High-priority Boss Core center | `#FFF0F5` | `0.00` | `0.10` | Emission `#FF2A4B` / `#FFFFFF`, Strength `6.0` |

---

## 3. Environment & Stage Chunks Palette (Low-Saturation Background Layer)

Keep environment roughness higher (`0.55–0.80`) and emission subtle (`<= 1.0`) so chunks never create "visual soup" with enemy bullets.

| Material Name | Role | sRGB Hex | Metallic | Roughness | Extra / Emission |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `Mat_Env_Rock_Dark` | Floating asteroid / island base | `#2A303E` | `0.08` | `0.78` | — |
| `Mat_Env_Rock_Mid` | Rock ridge highlights | `#454E63` | `0.10` | `0.72` | — |
| `Mat_Env_Outpost` | Space station metal decking | `#343D4F` | `0.50` | `0.48` | — |
| `Mat_Env_Hazard_Stripe` | Soft-bounce warning edge trim | `#D97706` | `0.20` | `0.45` | Optional Emission Strength `0.8` |

---

## 4. Roblox Studio Material & Lighting Locks

1. **`CastShadow = false`** — Mandatory on **every** `MeshPart` and `BasePart`.
2. **Zero Dynamic Lights** — **NEVER** attach `PointLight`, `SpotLight`, or `SurfaceLight` to ships, enemies, turrets, chunks, or projectiles.
3. **Neon Glow Mapping** — For `Mat_Glow_*` / `Mat_Enemy_Glow_*` sub-meshes, assign `Enum.Material.Neon` in Roblox Studio paired with the exact sRGB `Color3.fromHex(...)`.
4. **4-Player Co-op Dimming** — Teammate VFX/projectiles render at `35%–45%` opacity (`Transparency = 0.55–0.65`) on each client; keep emissive hull details clean and compact so 4 ships stay readable.
