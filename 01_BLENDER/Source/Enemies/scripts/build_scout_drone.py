"""
PROJECT NOVA — Stage 1 Enemy 01: ScoutDrone (Swarm Interceptor)
Orientation: Faces -X (Left), +Z Up (Blender) -> +Y Up (glTF/Roblox)
Dimensions target: ~3.0m (X) x 3.2m (Y) x 1.1m (Z)
Budget: < 800 tris
"""

import os
import sys
import math
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.append(SCRIPT_DIR)

import nova_enemy_utils as u


def build_scout_drone():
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
    # 1. Hull_Main (Central faceted fuselage, twin forward mandibles,
    #    swept delta wings, wingtip maneuvering fins, dorsal tail fins)
    # ------------------------------------------------------------------
    bm = bmesh.new()

    # Central hexagonal fuselage loft along X (from nose -0.95 to tail +1.15)
    def hex_section(x, w_top, w_mid, w_bot, z_top, z_mid, z_bot):
        return [
            (x, -w_top, z_top),
            (x,  w_top, z_top),
            (x,  w_mid, z_mid),
            (x,  w_bot, z_bot),
            (x, -w_bot, z_bot),
            (x, -w_mid, z_mid),
        ]

    fuselage_profiles = [
        hex_section(-0.92, 0.14, 0.24, 0.16,  0.14,  0.02, -0.14),  # nose optic bezel
        hex_section(-0.55, 0.28, 0.44, 0.28,  0.34,  0.05, -0.24),  # forward shoulder
        hex_section( 0.05, 0.34, 0.54, 0.34,  0.40,  0.06, -0.28),  # core body widest
        hex_section( 0.70, 0.28, 0.46, 0.30,  0.34,  0.05, -0.24),  # rear engine deck
        hex_section( 1.12, 0.18, 0.32, 0.20,  0.22,  0.04, -0.16),  # tail taper
    ]
    u.add_loft(bm, fuselage_profiles, mat_idx=M_CHASSIS)

    # Dorsal crimson armor crest plate (runs along top spine for strong silhouette)
    crest_profiles = [
        [(-0.62, -0.14, 0.32), (-0.62, 0.14, 0.32), (-0.62, 0.18, 0.24), (-0.62, -0.18, 0.24)],
        [( 0.05, -0.20, 0.48), ( 0.05, 0.20, 0.48), ( 0.05, 0.28, 0.36), ( 0.05, -0.28, 0.36)],
        [( 0.85, -0.14, 0.40), ( 0.85, 0.14, 0.40), ( 0.85, 0.22, 0.30), ( 0.85, -0.22, 0.30)],
    ]
    u.add_loft(bm, crest_profiles, mat_idx=M_CRIMSON)

    # Twin forward-swept mandible blades (iconic silhouette from concept art)
    # Defined on +Y side, mirrored to -Y
    mandible_profiles = [
        [(-1.55, 0.34,  0.03), (-1.55, 0.42,  0.00), (-1.55, 0.36, -0.05), (-1.55, 0.30, -0.01)],  # sharp tip
        [(-0.95, 0.42,  0.14), (-0.95, 0.68,  0.04), (-0.95, 0.56, -0.12), (-0.95, 0.38, -0.06)],  # mid blade
        [(-0.15, 0.46,  0.22), (-0.15, 0.78,  0.06), (-0.15, 0.66, -0.18), (-0.15, 0.44, -0.14)],  # root into hull
        [( 0.30, 0.42,  0.16), ( 0.30, 0.64,  0.04), ( 0.30, 0.56, -0.14), ( 0.30, 0.40, -0.12)],  # rear blend
    ]
    u.add_mirrored_loft(bm, mandible_profiles, mat_idx=M_CHASSIS)

    # Glowing red inner-edge accent strips on forward mandibles (cuts through dark space!)
    mandible_glow = [
        [(-1.46, 0.34,  0.05), (-1.46, 0.40,  0.04), (-1.46, 0.38,  0.00), (-1.46, 0.32,  0.01)],
        [(-0.90, 0.44,  0.16), (-0.90, 0.56,  0.13), (-0.90, 0.54,  0.07), (-0.90, 0.42,  0.10)],
        [(-0.35, 0.47,  0.21), (-0.35, 0.58,  0.18), (-0.35, 0.56,  0.12), (-0.35, 0.45,  0.15)],
    ]
    u.add_mirrored_loft(bm, mandible_glow, mat_idx=M_RED)

    # Swept side delta wings (+Y and -Y, spanning out to Y = ±1.60)
    wing_profiles = [
        [( 0.05, 0.50,  0.12), ( 0.80, 0.46,  0.12), ( 0.80, 0.46, -0.08), ( 0.05, 0.50, -0.10)],  # wing root
        [( 0.25, 1.12,  0.04), ( 0.78, 1.12,  0.04), ( 0.78, 1.12, -0.08), ( 0.25, 1.12, -0.08)],  # mid wing
        [( 0.55, 1.58, -0.06), ( 0.86, 1.58, -0.06), ( 0.86, 1.58, -0.13), ( 0.55, 1.58, -0.13)],  # wingtip
    ]
    u.add_mirrored_loft(bm, wing_profiles, mat_idx=M_CRIMSON)

    # Wing leading-edge neon glow strip
    wing_glow = [
        [( 0.08, 0.58,  0.13), ( 0.22, 0.58,  0.13), ( 0.22, 0.58,  0.08), ( 0.08, 0.58,  0.08)],
        [( 0.30, 1.18,  0.05), ( 0.44, 1.18,  0.05), ( 0.44, 1.18,  0.00), ( 0.30, 1.18,  0.00)],
        [( 0.54, 1.52, -0.04), ( 0.65, 1.52, -0.04), ( 0.65, 1.52, -0.08), ( 0.54, 1.52, -0.08)],
    ]
    u.add_mirrored_loft(bm, wing_glow, mat_idx=M_RED)

    # Wingtip downward maneuvering fins (steel)
    tip_fin = [
        [( 0.48, 1.54, -0.06), ( 0.88, 1.54, -0.06), ( 0.88, 1.60, -0.06), ( 0.48, 1.60, -0.06)],
        [( 0.64, 1.56, -0.28), ( 0.92, 1.56, -0.28), ( 0.92, 1.60, -0.28), ( 0.64, 1.60, -0.28)],
    ]
    u.add_mirrored_loft(bm, tip_fin, mat_idx=M_STEEL)

    # Twin angled dorsal tail fins (classic aggressive interceptor silhouette)
    dorsal_fin = [
        [( 0.28, 0.26, 0.30), ( 0.98, 0.28, 0.26), ( 0.98, 0.38, 0.24), ( 0.28, 0.36, 0.28)],
        [( 0.62, 0.46, 0.76), ( 1.04, 0.48, 0.72), ( 1.04, 0.53, 0.70), ( 0.62, 0.51, 0.74)],
    ]
    u.add_mirrored_loft(bm, dorsal_fin, mat_idx=M_STEEL)

    hull_obj = u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow (Single Red Optic Sensor + Hot Inner Iris at nose)
    # ------------------------------------------------------------------
    bm_core = bmesh.new()
    # Outer glowing optic housing
    u.add_cylinder_x(bm_core, -1.00, -0.82, 0.0, 0.02, 0.13, 0.19, segments=8, mat_idx=M_RED)
    # Inner white-hot core eye
    u.add_cylinder_x(bm_core, -1.03, -0.96, 0.0, 0.02, 0.06, 0.09, segments=6, mat_idx=M_HOT)
    core_obj = u.finalize_mesh("Core_Glow", bm_core, mat_list)

    # ------------------------------------------------------------------
    # 3. Engine_Main (Dual Rear Thruster Pods at +X)
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    for y_sign in (1.0, -1.0):
        ey = y_sign * 0.34
        # Steel thruster housing
        u.add_cylinder_x(bm_eng, 0.72, 1.24, ey, 0.04, 0.20, 0.16, segments=8, mat_idx=M_STEEL, cap_x0=True, cap_x1=False)
        # Glowing orange thruster exhaust cone cap recessed slightly inside nozzle
        u.add_cylinder_x(bm_eng, 1.18, 1.28, ey, 0.04, 0.13, 0.09, segments=8, mat_idx=M_ORANGE)
    eng_obj = u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 4. Standard Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (0.0, 0.0, 0.0))
    u.add_empty("Muzzle_Center", (-1.05, 0.0, 0.02))
    u.add_empty("FX_Thruster_L", (1.30, 0.34, 0.04))
    u.add_empty("FX_Thruster_R", (1.30, -0.34, 0.04))

    print("=== ScoutDrone Build Summary ===")
    total_tris = u.apply_all_transforms_and_tri_report()
    assert total_tris < 800, f"ScoutDrone exceeded 800 tris budget: {total_tris}"

    u.save_and_export(
        blend_path=r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Enemies\ScoutDrone.blend",
        glb_path=r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Enemies\ScoutDrone.glb",
    )


if __name__ == "__main__":
    build_scout_drone()
