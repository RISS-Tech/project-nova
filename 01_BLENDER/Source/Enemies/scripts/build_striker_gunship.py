"""
PROJECT NOVA — Stage 1 Enemy 02: StrikerGunship (Medium Combat Unit / 3-Way Fan)
Orientation: Faces -X (Left), +Z Up (Blender) -> +Y Up (glTF/Roblox)
Dimensions target: ~5.9m (X) x 5.8m (Y) x 1.8m (Z)
Budget: < 800 tris
"""

import os
import sys
import bmesh

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.append(SCRIPT_DIR)

import nova_enemy_utils as u


def build_striker_gunship():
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
    # 1. Hull_Main (Heavy fuselage, twin forward prow prongs, flanking
    #    3-way plasma cannon pods, wide swept wings, wingtip blasters,
    #    and twin dorsal tail fins)
    # ------------------------------------------------------------------
    bm = bmesh.new()

    def hex_sec(x, wt, wm, wb, zt, zm, zb):
        return [
            (x, -wt, zt),
            (x,  wt, zt),
            (x,  wm, zm),
            (x,  wb, zb),
            (x, -wb, zb),
            (x, -wm, zm),
        ]

    # Central heavy fuselage
    fuselage = [
        hex_sec(-2.20, 0.24, 0.42, 0.28,  0.20,  0.02, -0.22),  # front nose core
        hex_sec(-1.20, 0.46, 0.78, 0.52,  0.54,  0.08, -0.44),  # cockpit deck
        hex_sec( 0.40, 0.56, 0.96, 0.64,  0.62,  0.10, -0.50),  # mid heavy hull
        hex_sec( 1.90, 0.48, 0.84, 0.54,  0.52,  0.08, -0.42),  # rear engine deck
        hex_sec( 2.65, 0.30, 0.58, 0.36,  0.34,  0.05, -0.28),  # tail taper
    ]
    u.add_loft(bm, fuselage, mat_idx=M_CHASSIS)

    # Heavy dorsal crimson armor spine
    spine = [
        [(-0.30, -0.34, 0.58), (-0.30, 0.34, 0.58), (-0.30, 0.44, 0.44), (-0.30, -0.44, 0.44)],
        [( 0.80, -0.42, 0.72), ( 0.80, 0.42, 0.72), ( 0.80, 0.52, 0.54), ( 0.80, -0.52, 0.54)],
        [( 2.15, -0.30, 0.58), ( 2.15, 0.30, 0.58), ( 2.15, 0.38, 0.44), ( 2.15, -0.38, 0.44)],
    ]
    u.add_loft(bm, spine, mat_idx=M_CRIMSON)

    # Twin forward armored prow prongs (extending to X = -2.95)
    prow = [
        [(-2.95, 0.42,  0.04), (-2.95, 0.58,  0.00), (-2.95, 0.50, -0.10), (-2.95, 0.38, -0.06)],
        [(-1.75, 0.56,  0.26), (-1.75, 0.96,  0.08), (-1.75, 0.86, -0.26), (-1.75, 0.52, -0.20)],
        [(-0.50, 0.62,  0.34), (-0.50, 1.04,  0.10), (-0.50, 0.94, -0.32), (-0.50, 0.58, -0.28)],
    ]
    u.add_mirrored_loft(bm, prow, mat_idx=M_CHASSIS)

    # Crimson/Red inner stripe on forward prow prongs
    prow_glow = [
        [(-2.82, 0.43,  0.08), (-2.82, 0.52,  0.06), (-2.82, 0.50,  0.00), (-2.82, 0.41,  0.02)],
        [(-1.60, 0.58,  0.29), (-1.60, 0.74,  0.24), (-1.60, 0.72,  0.14), (-1.60, 0.56,  0.19)],
    ]
    u.add_mirrored_loft(bm, prow_glow, mat_idx=M_RED)

    # Twin Heavy Wing-Mounted 3-Way Plasma Cannon Pods (at Y = ±1.45)
    pod = [
        [(-2.38, 1.18,  0.24), (-2.38, 1.72,  0.24), (-2.38, 1.78, -0.24), (-2.38, 1.12, -0.24)],
        [(-1.10, 1.12,  0.34), (-1.10, 1.80,  0.34), (-1.10, 1.84, -0.32), (-1.10, 1.08, -0.32)],
        [( 0.90, 1.14,  0.32), ( 0.90, 1.76,  0.32), ( 0.90, 1.78, -0.28), ( 0.90, 1.10, -0.28)],
        [( 1.45, 1.24,  0.18), ( 1.45, 1.66,  0.18), ( 1.45, 1.66, -0.18), ( 1.45, 1.24, -0.18)],
    ]
    u.add_mirrored_loft(bm, pod, mat_idx=M_STEEL)

    # Crimson armor cap on top of each plasma cannon pod
    pod_cap = [
        [(-1.90, 1.26, 0.34), (-1.90, 1.64, 0.34), (-1.90, 1.68, 0.24), (-1.90, 1.22, 0.24)],
        [( 0.75, 1.24, 0.38), ( 0.75, 1.66, 0.38), ( 0.75, 1.70, 0.28), ( 0.75, 1.20, 0.28)],
    ]
    u.add_mirrored_loft(bm, pod_cap, mat_idx=M_CRIMSON)

    # Glowing pink plasma cooling vent on top/side of each cannon pod
    pod_vent = [
        [(-1.60, 1.36, 0.40), (-1.60, 1.54, 0.40), (-1.60, 1.54, 0.33), (-1.60, 1.36, 0.33)],
        [(-0.45, 1.36, 0.42), (-0.45, 1.54, 0.42), (-0.45, 1.54, 0.35), (-0.45, 1.36, 0.35)],
    ]
    u.add_mirrored_loft(bm, pod_vent, mat_idx=M_PINK)

    # Wide swept heavy wings (spanning out to Y = ±2.90)
    wing = [
        [(-0.35, 0.92,  0.16), ( 1.45, 0.88,  0.16), ( 1.45, 0.88, -0.16), (-0.35, 0.92, -0.18)],  # root bridge
        [(-0.10, 1.76,  0.14), ( 1.40, 1.76,  0.14), ( 1.40, 1.76, -0.14), (-0.10, 1.76, -0.14)],  # past pod
        [( 0.35, 2.88, -0.04), ( 1.28, 2.88, -0.04), ( 1.28, 2.88, -0.16), ( 0.35, 2.88, -0.16)],  # outer tip
    ]
    u.add_mirrored_loft(bm, wing, mat_idx=M_CRIMSON)

    # Wing leading-edge red neon accent strip
    wing_glow = [
        [(-0.04, 1.82, 0.16), (0.16, 1.82, 0.16), (0.16, 1.82, 0.08), (-0.04, 1.82, 0.08)],
        [( 0.34, 2.80, 0.00), (0.52, 2.80, 0.00), (0.52, 2.80, -0.08), ( 0.34, 2.80, -0.08)],
    ]
    u.add_mirrored_loft(bm, wing_glow, mat_idx=M_RED)

    # Outer wingtip gun barrels (steel, pointing -X)
    for y_sign in (1.0, -1.0):
        u.add_cylinder_x(bm, -0.25, 0.72, y_sign * 2.48, -0.14, 0.07, 0.09, segments=6, mat_idx=M_STEEL)

    # Twin swept dorsal tail fins (+Z up to 1.25)
    dorsal_fin = [
        [( 0.80, 0.44, 0.52), ( 2.25, 0.46, 0.42), ( 2.25, 0.60, 0.40), ( 0.80, 0.58, 0.50)],
        [( 1.55, 0.78, 1.26), ( 2.45, 0.80, 1.18), ( 2.45, 0.88, 1.16), ( 1.55, 0.86, 1.24)],
    ]
    u.add_mirrored_loft(bm, dorsal_fin, mat_idx=M_STEEL)

    u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow (Armored glowing cockpit visor + cannon plasma muzzles)
    # ------------------------------------------------------------------
    bm_core = bmesh.new()

    # Elongated angular glowing cockpit canopy/visor
    canopy = [
        [(-2.05, -0.14, 0.24), (-2.05, 0.14, 0.24), (-2.05, 0.20, 0.14), (-2.05, -0.20, 0.14)],
        [(-1.10, -0.26, 0.68), (-1.10, 0.26, 0.68), (-1.10, 0.40, 0.46), (-1.10, -0.40, 0.46)],
        [(-0.20, -0.22, 0.66), (-0.20, 0.22, 0.66), (-0.20, 0.34, 0.48), (-0.20, -0.34, 0.48)],
    ]
    u.add_loft(bm_core, canopy, mat_idx=M_PINK)

    # Glowing recessed plasma cannon muzzle cores on both pods
    for y_sign in (1.0, -1.0):
        py = y_sign * 1.45
        u.add_cylinder_x(bm_core, -2.44, -2.30, py, 0.0, 0.18, 0.22, segments=8, mat_idx=M_RED)
        u.add_cylinder_x(bm_core, -2.47, -2.40, py, 0.0, 0.09, 0.11, segments=6, mat_idx=M_HOT)

    u.finalize_mesh("Core_Glow", bm_core, mat_list)

    # ------------------------------------------------------------------
    # 3. Engine_Main (Triple Rear Thrusters at +X: Center + Left + Right)
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    thrusters = [
        (2.35, 2.90,  0.00, 0.05, 0.28, 0.22),  # Center main thruster
        (2.15, 2.72,  0.72, 0.05, 0.22, 0.17),  # Left thruster
        (2.15, 2.72, -0.72, 0.05, 0.22, 0.17),  # Right thruster
    ]
    for x0, x1, ty, tz, r0, r1 in thrusters:
        u.add_cylinder_x(bm_eng, x0, x1, ty, tz, r0, r1, segments=8, mat_idx=M_STEEL, cap_x0=True, cap_x1=False)
        u.add_cylinder_x(bm_eng, x1 - 0.08, x1 + 0.05, ty, tz, r1 * 0.78, r1 * 0.55, segments=8, mat_idx=M_ORANGE)

    u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 4. Standard Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (0.0, 0.0, 0.0))
    u.add_empty("Muzzle_Center", (-2.95, 0.0, 0.02))
    u.add_empty("Muzzle_Primary_L", (-2.48, 1.45, 0.0))
    u.add_empty("Muzzle_Primary_R", (-2.48, -1.45, 0.0))
    u.add_empty("FX_Thruster_Main", (2.96, 0.0, 0.05))
    u.add_empty("FX_Thruster_L", (2.78, 0.72, 0.05))
    u.add_empty("FX_Thruster_R", (2.78, -0.72, 0.05))

    print("=== StrikerGunship Build Summary ===")
    total_tris = u.apply_all_transforms_and_tri_report()
    assert total_tris < 800, f"StrikerGunship exceeded 800 tris budget: {total_tris}"

    u.save_and_export(
        blend_path=r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Enemies\StrikerGunship.blend",
        glb_path=r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Enemies\StrikerGunship.glb",
    )


if __name__ == "__main__":
    build_striker_gunship()
