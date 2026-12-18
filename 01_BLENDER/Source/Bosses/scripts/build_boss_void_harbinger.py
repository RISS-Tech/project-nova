"""
PROJECT NOVA — Stage 1 Boss: Boss_VoidHarbinger (VOID HARBINGER // Dreadnought Mobile Fortress)
Orientation: Faces -X (Left), +Z Up (Blender) -> +Y Up (glTF/Roblox)
Dimensions target (64x44 Horizontal Arena): ~22.0m (X) x 26.0m (Y) x 7.0m (Z)
Budget: < 5,000 tris (modular sub-meshes for destructible parts & weakpoint core)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

ENEMY_UTILS_DIR = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Enemies\scripts"
if ENEMY_UTILS_DIR not in sys.path:
    sys.path.append(ENEMY_UTILS_DIR)

import nova_enemy_utils as u


def add_icosphere(bm, center, radius, subdivisions=2, mat_idx=0):
    ret = bmesh.ops.create_icosphere(
        bm,
        subdivisions=subdivisions,
        radius=radius,
        matrix=Matrix.Translation(Vector(center)),
    )
    verts = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in verts for v in f.verts)]
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_mini_turret(bm, cx, cy, cz, mat_chassis, mat_steel, mat_red):
    """Compact twin-barrel secondary deck turret pointing -X."""
    u.add_cylinder_z(bm, cz - 0.10, cz + 0.35, cx, cy, 0.85, 0.72, segments=8, mat_idx=mat_chassis)
    u.add_box(bm, (cx + 0.05, cy, cz + 0.58), (1.25, 1.05, 0.52), mat_idx=mat_steel)
    for dy in (-0.28, 0.28):
        u.add_cylinder_x(bm, cx - 1.65, cx - 0.45, cy + dy, cz + 0.60, 0.11, 0.13, segments=6, mat_idx=mat_steel)
        u.add_cylinder_x(bm, cx - 1.72, cx - 1.60, cy + dy, cz + 0.60, 0.08, 0.09, segments=6, mat_idx=mat_red)


def build_wing_side(bm, side_sign, mats_idx):
    """Build one complete destructible Wing (+Y if side_sign==1, -Y if side_sign==-1)."""
    M_CHASSIS, M_CRIMSON, M_STEEL, M_RED, M_PINK, M_ORANGE, M_HOT = mats_idx
    s = side_sign

    def pt(x, y, z):
        return (x, s * y, z)

    def maybe_flip(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Main swept dreadnought wing slab (Y: 4.0 -> 12.8)
    wing_main = [
        maybe_flip([pt(-3.2, 4.0,  0.85), pt( 4.6, 4.0,  0.90), pt( 4.6, 4.0, -0.75), pt(-3.2, 4.0, -0.80)]),
        maybe_flip([pt(-1.8, 8.6,  0.45), pt( 4.4, 8.6,  0.50), pt( 4.4, 8.6, -0.55), pt(-1.8, 8.6, -0.58)]),
        maybe_flip([pt( 0.4, 12.6, 0.05), pt( 3.6, 12.6, 0.08), pt( 3.6, 12.6, -0.45), pt( 0.4, 12.6, -0.45)]),
    ]
    u.add_loft(bm, wing_main, mat_idx=M_CHASSIS)

    # Raised crimson armored top plate on wing
    wing_armor = [
        maybe_flip([pt(-2.2, 4.6, 1.05), pt( 3.4, 4.6, 1.08), pt( 3.4, 4.6, 0.78), pt(-2.2, 4.6, 0.78)]),
        maybe_flip([pt(-0.8, 9.2, 0.65), pt( 3.2, 9.2, 0.68), pt( 3.2, 9.2, 0.38), pt(-0.8, 9.2, 0.38)]),
        maybe_flip([pt( 0.8, 12.0, 0.25), pt( 2.8, 12.0, 0.25), pt( 2.8, 12.0, 0.02), pt( 0.8, 12.0, 0.02)]),
    ]
    u.add_loft(bm, wing_armor, mat_idx=M_CRIMSON)

    # Wing leading-edge red neon glow strip
    wing_glow = [
        maybe_flip([pt(-2.8, 4.5, 0.96), pt(-2.1, 4.5, 0.96), pt(-2.1, 4.5, 0.74), pt(-2.8, 4.5, 0.74)]),
        maybe_flip([pt(-1.3, 8.8, 0.58), pt(-0.6, 8.8, 0.58), pt(-0.6, 8.8, 0.36), pt(-1.3, 8.8, 0.36)]),
        maybe_flip([pt( 0.4, 12.2, 0.22), pt( 1.0, 12.2, 0.22), pt( 1.0, 12.2, 0.02), pt( 0.4, 12.2, 0.02)]),
    ]
    u.add_loft(bm, wing_glow, mat_idx=M_RED)

    # Wingtip armored housing + forward sensor/beam lance (reaching Y = ±13.0)
    u.add_box(bm, (1.8, s * 12.75, -0.15), (3.8, 0.75, 0.72), mat_idx=M_STEEL)
    u.add_cylinder_x(bm, -2.1, 0.2, s * 12.75, -0.15, 0.14, 0.24, segments=6, mat_idx=M_STEEL)
    u.add_cylinder_x(bm, -2.35, -2.0, s * 12.75, -0.15, 0.10, 0.14, segments=6, mat_idx=M_RED)

    # 4 Thermal Dissipation Radiator Fins along wing trailing edge (glowing orange-red)
    for k in range(4):
        fy = 5.4 + k * 1.45
        fx = 4.55 - k * 0.18
        fz = 0.35 - k * 0.10
        u.add_box(bm, (fx + 0.65, s * fy, fz), (1.75, 0.28, 0.65), mat_idx=M_ORANGE, rot_euler=(0.0, math.radians(-12), 0.0))
        u.add_box(bm, (fx + 0.30, s * fy, fz + 0.20), (1.10, 0.36, 0.30), mat_idx=M_STEEL)


def build_turret_pod_side(bm, side_sign, mats_idx):
    """Build one destructible Heavy 3-Way Fan Cannon Pod + Missile Bay."""
    M_CHASSIS, M_CRIMSON, M_STEEL, M_RED, M_PINK, M_ORANGE, M_HOT = mats_idx
    s = side_sign

    # Heavy under-wing armored cannon pod housing (Y = ±8.2)
    u.add_box(bm, (-0.8, s * 8.2, -0.45), (4.6, 2.35, 1.35), mat_idx=M_CHASSIS)
    u.add_box(bm, (-0.5, s * 8.2,  0.26), (3.8, 1.85, 0.36), mat_idx=M_CRIMSON)

    # Triple heavy fan plasma barrels extending forward (-X to -4.8)
    for b_idx, dy in enumerate((-0.65, 0.0, 0.65)):
        by = s * 8.2 + dy
        bz = -0.45
        b_len = -4.75 if b_idx == 1 else -4.35
        u.add_cylinder_x(bm, b_len, -2.6, by, bz, 0.22, 0.28, segments=8, mat_idx=M_STEEL)
        u.add_cylinder_x(bm, b_len - 0.16, b_len + 0.05, by, bz, 0.16, 0.19, segments=6, mat_idx=M_RED)

    # Inner Missile Pod Launcher box (Y = ±5.8)
    u.add_box(bm, (-2.6, s * 5.8, -0.55), (2.4, 1.65, 1.25), mat_idx=M_STEEL)
    u.add_box(bm, (-3.82, s * 5.8, -0.55), (0.14, 1.25, 0.85), mat_idx=M_ORANGE)


def build_boss_void_harbinger():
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
    mats_idx = tuple(range(7))
    M_CHASSIS, M_CRIMSON, M_STEEL, M_RED, M_PINK, M_ORANGE, M_HOT = mats_idx

    # ------------------------------------------------------------------
    # 1. Hull_Main (Central Dreadnought Fortress, Twin Supercharged
    #    Plasma Railgun Prows, Core Collar, Command Citadel, Tail Fins,
    #    Quad Secondary Deck Turrets)
    # ------------------------------------------------------------------
    bm = bmesh.new()

    def oct_sec(x, wt, wm, wb, zt, zm, zb):
        return [
            (x, -wt, zt),
            (x,  wt, zt),
            (x,  wm, zm),
            (x,  wb, zb),
            (x, -wb, zb),
            (x, -wm, zm),
        ]

    # Central massive dreadnought hull loft (X: -4.2 to +8.6)
    hull_profiles = [
        oct_sec(-4.4, 1.6, 2.8, 1.8,  1.25,  0.15, -1.30),  # front prow bridge
        oct_sec(-1.8, 3.2, 4.8, 3.6,  2.15,  0.25, -1.85),  # forward core shoulders
        oct_sec( 1.2, 3.6, 5.2, 4.0,  2.35,  0.30, -2.00),  # widest reactor fortress deck
        oct_sec( 5.4, 3.0, 4.5, 3.4,  2.05,  0.25, -1.75),  # rear engine deck
        oct_sec( 8.6, 2.0, 3.4, 2.4,  1.50,  0.20, -1.30),  # stern taper
    ]
    u.add_loft(bm, hull_profiles, mat_idx=M_CHASSIS)

    # Heavy crimson dorsal deck armor plates flanking the reactor core
    deck_plate = [
        [(-3.6, 1.7, 1.65), (-3.6, 3.4, 1.35), (-3.6, 3.6, 0.95), (-3.6, 1.7, 1.20)],
        [( 0.8, 2.6, 2.55), ( 0.8, 4.6, 1.95), ( 0.8, 4.8, 1.45), ( 0.8, 2.6, 2.00)],
        [( 5.8, 2.2, 2.20), ( 5.8, 3.8, 1.70), ( 5.8, 4.0, 1.25), ( 5.8, 2.2, 1.70)],
    ]
    u.add_mirrored_loft(bm, deck_plate, mat_idx=M_CRIMSON)

    # Raised armored octagonal reactor core collar around (0, 0, +2.0)
    u.add_cylinder_z(bm, 1.85, 2.55, 0.0, 0.0, 2.85, 2.50, segments=8, mat_idx=M_STEEL)
    u.add_cylinder_z(bm, 2.50, 2.75, 0.0, 0.0, 2.48, 2.25, segments=8, mat_idx=M_CHASSIS)

    # Twin Supercharged Plasma Railgun Prows (extending far forward to X = -11.5)
    rail_prow = [
        [(-11.45, 1.45,  0.65), (-11.45, 3.05,  0.65), (-11.45, 3.25, -0.75), (-11.45, 1.35, -0.75)],
        [( -6.80, 1.40,  1.15), ( -6.80, 3.55,  1.05), ( -6.80, 3.75, -1.10), ( -6.80, 1.30, -1.10)],
        [( -2.60, 1.55,  1.50), ( -2.60, 3.95,  1.30), ( -2.60, 4.10, -1.45), ( -2.60, 1.45, -1.45)],
    ]
    u.add_mirrored_loft(bm, rail_prow, mat_idx=M_CHASSIS)

    # Crimson top armor caps on both railgun prows
    rail_cap = [
        [(-10.80, 1.70, 0.86), (-10.80, 2.80, 0.86), (-10.80, 2.95, 0.60), (-10.80, 1.55, 0.60)],
        [( -3.60, 1.80, 1.62), ( -3.60, 3.45, 1.50), ( -3.60, 3.60, 1.20), ( -3.60, 1.65, 1.32)],
    ]
    u.add_mirrored_loft(bm, rail_cap, mat_idx=M_CRIMSON)

    # Glowing supercharged plasma accelerator rails on the INNER walls of the twin prows!
    rail_glow_pink = [
        [(-11.20, 1.28,  0.22), (-11.20, 1.48,  0.22), (-11.20, 1.48, -0.24), (-11.20, 1.28, -0.24)],
        [( -4.20, 1.28,  0.34), ( -4.20, 1.52,  0.34), ( -4.20, 1.52, -0.34), ( -4.20, 1.28, -0.34)],
    ]
    u.add_mirrored_loft(bm, rail_glow_pink, mat_idx=M_PINK)

    # Glowing orange muzzle caps inside the tips of both railguns
    for y_sign in (1.0, -1.0):
        u.add_box(bm, (-11.48, y_sign * 2.25, -0.05), (0.28, 1.15, 0.88), mat_idx=M_ORANGE)
        # Outer auxiliary twin blasters on railgun shoulders
        u.add_cylinder_x(bm, -8.2, -5.2, y_sign * 3.85, -0.15, 0.16, 0.20, segments=6, mat_idx=M_STEEL)
        u.add_cylinder_x(bm, -7.8, -5.2, y_sign * 4.25, -0.35, 0.14, 0.18, segments=6, mat_idx=M_STEEL)

    # Central forward plasma emitter housing tucked between the twin railguns
    u.add_cylinder_x(bm, -5.2, -3.8, 0.0, 0.0, 0.78, 0.95, segments=8, mat_idx=M_STEEL)
    u.add_cylinder_x(bm, -5.35, -5.1, 0.0, 0.0, 0.48, 0.58, segments=8, mat_idx=M_RED)

    # Stepped Armored Command Bridge Citadel (rear dorsal tower, +X, +Z)
    bridge_base = [
        [(2.6, -1.55, 2.25), (2.6, 1.55, 2.25), (2.6, 1.85, 1.75), (2.6, -1.85, 1.75)],
        [(6.4, -1.35, 2.25), (6.4, 1.35, 2.25), (6.4, 1.65, 1.65), (6.4, -1.65, 1.65)],
    ]
    u.add_loft(bm, bridge_base, mat_idx=M_CHASSIS)
    u.add_box(bm, (4.4, 0.0, 2.85), (2.8, 2.1, 1.10), mat_idx=M_STEEL)
    # Glowing crimson command bridge visor facing -X
    u.add_box(bm, (2.96, 0.0, 2.92), (0.18, 1.55, 0.36), mat_idx=M_RED)
    # Dorsal sensor mast / antenna spire
    u.add_box(bm, (5.1, 0.0, 4.15), (0.95, 0.24, 1.65), mat_idx=M_STEEL, rot_euler=(0.0, math.radians(16), 0.0))

    # Twin Swept Dorsal Tail Fins (+X, +Z up to 4.75)
    tail_fin = [
        [(3.2, 2.35, 1.95), (8.2, 2.55, 1.55), (8.2, 2.95, 1.45), (3.2, 2.75, 1.85)],
        [(6.4, 3.85, 4.75), (9.1, 3.95, 4.40), (9.1, 4.18, 4.35), (6.4, 4.08, 4.70)],
    ]
    u.add_mirrored_loft(bm, tail_fin, mat_idx=M_STEEL)

    # Quad Rapid Secondary Deck Turrets (4x symmetrically framing the core!)
    for tx, ty, tz in [
        (-1.4,  3.5, 1.95),
        (-1.4, -3.5, 1.95),
        ( 2.8,  3.6, 1.85),
        ( 2.8, -3.6, 1.85),
    ]:
        add_mini_turret(bm, tx, ty, tz, M_CHASSIS, M_STEEL, M_RED)

    u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow (Primary Reactor Weakpoint Sphere + Containment Ring)
    # ------------------------------------------------------------------
    bm_core = bmesh.new()
    # Main blazing red reactor core orb seated inside the octagonal collar
    add_icosphere(bm_core, (0.0, 0.0, 2.45), 1.95, subdivisions=2, mat_idx=M_RED)
    # Hot white-pink dorsal inner core crown
    add_icosphere(bm_core, (0.0, 0.0, 3.55), 0.92, subdivisions=1, mat_idx=M_HOT)
    # Glowing pink energy containment ring around the reactor collar
    u.add_cylinder_z(bm_core, 2.68, 2.86, 0.0, 0.0, 2.32, 2.24, segments=12, mat_idx=M_PINK, cap_z0=False, cap_z1=False)
    u.finalize_mesh("Core_Glow", bm_core, mat_list)

    # ------------------------------------------------------------------
    # 3. Wing_L (+Y) & Wing_R (-Y) — Destructible Wing Modules
    # ------------------------------------------------------------------
    bm_wl = bmesh.new()
    build_wing_side(bm_wl, 1.0, mats_idx)
    u.finalize_mesh("Wing_L", bm_wl, mat_list)

    bm_wr = bmesh.new()
    build_wing_side(bm_wr, -1.0, mats_idx)
    u.finalize_mesh("Wing_R", bm_wr, mat_list)

    # ------------------------------------------------------------------
    # 4. Turret_Pod_L (+Y) & Turret_Pod_R (-Y) — Destructible Fan Pods
    # ------------------------------------------------------------------
    bm_pl = bmesh.new()
    build_turret_pod_side(bm_pl, 1.0, mats_idx)
    u.finalize_mesh("Turret_Pod_L", bm_pl, mat_list)

    bm_pr = bmesh.new()
    build_turret_pod_side(bm_pr, -1.0, mats_idx)
    u.finalize_mesh("Turret_Pod_R", bm_pr, mat_list)

    # ------------------------------------------------------------------
    # 5. Engine_Main (Triple Heavy Propulsion Thrusters + 2 Aux Thrusters)
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    engines = [
        # (x0, x1, y, z, r0, r1)
        (7.2, 10.45,  0.00, 0.30, 1.45, 1.12),  # Center Main Heavy Thruster
        (6.8, 10.05,  3.15, 0.30, 1.18, 0.92),  # Left Heavy Thruster
        (6.8, 10.05, -3.15, 0.30, 1.18, 0.92),  # Right Heavy Thruster
        (6.2,  8.85,  5.35, 0.05, 0.65, 0.48),  # Left Aux Maneuvering Thruster
        (6.2,  8.85, -5.35, 0.05, 0.65, 0.48),  # Right Aux Maneuvering Thruster
    ]
    for x0, x1, ey, ez, r0, r1 in engines:
        u.add_cylinder_x(bm_eng, x0, x1, ey, ez, r0, r1, segments=10, mat_idx=M_STEEL, cap_x0=True, cap_x1=False)
        # Orange blazing thruster exhaust core
        u.add_cylinder_x(bm_eng, x1 - 0.35, x1 + 0.18, ey, ez, r1 * 0.82, r1 * 0.62, segments=10, mat_idx=M_ORANGE)
        # Inner white-hot core on the 3 main engines
        if r0 > 1.0:
            u.add_cylinder_x(bm_eng, x1 + 0.05, x1 + 0.24, ey, ez, r1 * 0.42, r1 * 0.28, segments=8, mat_idx=M_HOT)

    u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 6. Standard Boss Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (0.0, 0.0, 0.0), size=0.8)
    u.add_empty("Muzzle_Main", (-11.55, 0.0, 0.0), size=0.6)
    u.add_empty("Muzzle_Railgun_L", (-11.55, 2.25, -0.05), size=0.5)
    u.add_empty("Muzzle_Railgun_R", (-11.55, -2.25, -0.05), size=0.5)
    u.add_empty("Muzzle_Side_L", (-4.90, 8.20, -0.45), size=0.6)
    u.add_empty("Muzzle_Side_R", (-4.90, -8.20, -0.45), size=0.6)
    u.add_empty("FX_Thruster_Main", (10.75, 0.0, 0.30), size=0.6)
    u.add_empty("FX_Thruster_L", (10.35, 3.15, 0.30), size=0.6)
    u.add_empty("FX_Thruster_R", (10.35, -3.15, 0.30), size=0.6)

    print("=== Boss_VoidHarbinger Build Summary ===")
    total_tris = u.apply_all_transforms_and_tri_report()
    assert total_tris < 5000, f"Boss_VoidHarbinger exceeded 5,000 tris budget: {total_tris}"

    u.save_and_export(
        blend_path=r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Bosses\Boss_VoidHarbinger.blend",
        glb_path=r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Bosses\Boss_VoidHarbinger.glb",
    )


if __name__ == "__main__":
    build_boss_void_harbinger()
