"""
PROJECT NOVA — Stage 1 Enemy 03: MountedTurret (Chunk-Mounted Surface Defense)
Orientation: Faces -X (Left), +Z Up (Blender) -> +Y Up (glTF/Roblox)
Dimensions target: ~3.2m (X) x 2.5m (Y) x 2.1m (Z)
Budget: < 800 tris
"""

import math
import os
import sys
import bmesh

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.append(SCRIPT_DIR)

import nova_enemy_utils as u


def build_mounted_turret():
    u.reset_scene()
    mats = u.create_enemy_materials()
    mat_list = [
        mats["chassis"],      # 0
        mats["crimson"],      # 1
        mats["steel"],        # 2
        mats["glow_red"],     # 3
        mats["glow_pink"],    # 4
        mats["glow_orange"],  # 5
        mats["core_hot"],     # 6
    ]
    M_CHASSIS, M_CRIMSON, M_STEEL, M_RED, M_PINK, M_ORANGE, M_HOT = range(7)

    # ------------------------------------------------------------------
    # 1. Turret_Base (Heavy flared octagonal pedestal + 4 anchor clamps
    #    + rotating neck ring + orange hazard collar)
    # ------------------------------------------------------------------
    bm_base = bmesh.new()

    # Main flared octagonal pedestal
    u.add_cylinder_z(bm_base, -0.85, -0.32, 0.0, 0.0, 1.24, 0.92, segments=8, mat_idx=M_CHASSIS)
    # Glowing orange hazard collar band
    u.add_cylinder_z(bm_base, -0.32, -0.22, 0.0, 0.0, 0.94, 0.90, segments=8, mat_idx=M_ORANGE)
    # Upper steel turntable ring
    u.add_cylinder_z(bm_base, -0.22, -0.02, 0.0, 0.0, 0.80, 0.74, segments=8, mat_idx=M_STEEL)

    # 4 heavy diagonal anchor clamps bolted onto the pedestal
    for ang_deg in (45.0, 135.0, 225.0, 315.0):
        ang = math.radians(ang_deg)
        cx = math.cos(ang) * 0.96
        cy = math.sin(ang) * 0.96
        u.add_box(bm_base, (cx, cy, -0.62), (0.48, 0.34, 0.44), mat_idx=M_STEEL, rot_euler=(0.0, 0.0, ang))

    u.finalize_mesh("Turret_Base", bm_base, mat_list)

    # ------------------------------------------------------------------
    # 2. Turret_Head (Rotating armored bunker head, crimson top hood,
    #    side cheek shields, rear capacitor pack, twin heavy barrels)
    # ------------------------------------------------------------------
    bm_head = bmesh.new()

    def hex_sec(x, wt, wm, wb, zt, zm, zb):
        return [
            (x, -wt, zt),
            (x,  wt, zt),
            (x,  wm, zm),
            (x,  wb, zb),
            (x, -wb, zb),
            (x, -wm, zm),
        ]

    # Sloped armored bunker head
    head_profiles = [
        hex_sec(-0.82, 0.40, 0.62, 0.48,  0.66,  0.34, -0.02),  # front armored face
        hex_sec(-0.20, 0.56, 0.88, 0.66,  0.90,  0.42, -0.04),  # mid wide turret body
        hex_sec( 0.65, 0.52, 0.82, 0.60,  0.84,  0.40, -0.04),  # rear bunker
        hex_sec( 1.02, 0.36, 0.58, 0.42,  0.64,  0.34,  0.04),  # rear taper
    ]
    u.add_loft(bm_head, head_profiles, mat_idx=M_CHASSIS)

    # Crimson sloped top armor hood
    hood = [
        [(-0.74, -0.36, 0.70), (-0.74, 0.36, 0.70), (-0.74, 0.44, 0.58), (-0.74, -0.44, 0.58)],
        [(-0.10, -0.50, 0.98), (-0.10, 0.50, 0.98), (-0.10, 0.60, 0.82), (-0.10, -0.60, 0.82)],
        [( 0.72, -0.44, 0.90), ( 0.72, 0.44, 0.90), ( 0.72, 0.54, 0.76), ( 0.72, -0.54, 0.76)],
    ]
    u.add_loft(bm_head, hood, mat_idx=M_CRIMSON)

    # Armored side cheek shields (mirrored +Y / -Y)
    cheek = [
        [(-0.72, 0.74, 0.52), ( 0.52, 0.78, 0.56), ( 0.52, 0.78, 0.04), (-0.72, 0.74, 0.06)],
        [(-0.56, 0.98, 0.46), ( 0.44, 1.02, 0.50), ( 0.44, 1.02, 0.08), (-0.56, 0.98, 0.10)],
    ]
    u.add_mirrored_loft(bm_head, cheek, mat_idx=M_CRIMSON)

    # Rear energy capacitor pack + dorsal targeting fin
    u.add_box(bm_head, (1.06, 0.0, 0.38), (0.42, 0.74, 0.48), mat_idx=M_STEEL)
    dorsal_fin = [
        [( 0.05, -0.06, 0.92), ( 0.76, -0.06, 0.86), ( 0.76, 0.06, 0.86), ( 0.05, 0.06, 0.92)],
        [( 0.38, -0.04, 1.24), ( 0.86, -0.04, 1.18), ( 0.86, 0.04, 1.18), ( 0.38, 0.04, 1.24)],
    ]
    u.add_loft(bm_head, dorsal_fin, mat_idx=M_STEEL)

    # Twin heavy reinforced plasma gun barrels pointing -X
    for y_sign in (1.0, -1.0):
        by = y_sign * 0.42
        bz = 0.28
        # Barrel recoil sleeve
        u.add_cylinder_x(bm_head, -1.18, -0.60, by, bz, 0.17, 0.20, segments=8, mat_idx=M_STEEL)
        # Main long barrel tube
        u.add_cylinder_x(bm_head, -1.78, -1.14, by, bz, 0.12, 0.14, segments=8, mat_idx=M_STEEL)
        # Heavy muzzle brake collar at tip
        u.add_cylinder_x(bm_head, -1.94, -1.74, by, bz, 0.16, 0.15, segments=8, mat_idx=M_CHASSIS)

    u.finalize_mesh("Turret_Head", bm_head, mat_list)

    # ------------------------------------------------------------------
    # 3. Core_Glow (Cyclops targeting optic, barrel muzzle cores,
    #    and rear capacitor neon strip)
    # ------------------------------------------------------------------
    bm_core = bmesh.new()

    # Front cyclops targeting sensor eye
    u.add_cylinder_x(bm_core, -0.90, -0.76, 0.0, 0.48, 0.16, 0.20, segments=8, mat_idx=M_RED)
    u.add_cylinder_x(bm_core, -0.93, -0.87, 0.0, 0.48, 0.07, 0.09, segments=6, mat_idx=M_HOT)

    # Glowing barrel tip plasma cores
    for y_sign in (1.0, -1.0):
        by = y_sign * 0.42
        u.add_cylinder_x(bm_core, -1.97, -1.88, by, 0.28, 0.09, 0.11, segments=6, mat_idx=M_RED)

    # Rear capacitor glowing pink energy strip
    u.add_box(bm_core, (1.28, 0.0, 0.42), (0.06, 0.56, 0.18), mat_idx=M_PINK)

    u.finalize_mesh("Core_Glow", bm_core, mat_list)

    # ------------------------------------------------------------------
    # 4. Standard Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (0.0, 0.0, 0.0))
    u.add_empty("Muzzle_Turret_01", (-2.00, 0.42, 0.28))
    u.add_empty("Muzzle_Turret_02", (-2.00, -0.42, 0.28))

    print("=== MountedTurret Build Summary ===")
    total_tris = u.apply_all_transforms_and_tri_report()
    assert total_tris < 800, f"MountedTurret exceeded 800 tris budget: {total_tris}"

    u.save_and_export(
        blend_path=r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Enemies\MountedTurret.blend",
        glb_path=r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Enemies\MountedTurret.glb",
    )


if __name__ == "__main__":
    build_mounted_turret()
