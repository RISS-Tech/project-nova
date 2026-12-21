"""
PROJECT NOVA — Stage 3 Final Boss: Boss_NovaSovereign (Singularity Citadel)
Royal / Imperial Singularity Dreadnought — Forward Crown Prongs + Dual Crossed Singularity Halo
Orientation: Faces -X (Left in 2.5D), +Z Up (Blender) -> +Y Up (glTF / Three.js / Roblox)
Target dims:
  - Length (X): 27.0m - 29.0m (~28.0m)
  - Wingspan (Y): 32.0m - 34.5m (~33.4m)
  - Height (Z): 9.5m - 10.6m (~10.0m)
Target tris: 3,600 - 4,600 tris (strictly < 5,000 tris)
"""

import math
import os
import shutil
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

ENEMY_UTILS_DIR = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Enemies\scripts"
if ENEMY_UTILS_DIR not in sys.path:
    sys.path.append(ENEMY_UTILS_DIR)

import nova_enemy_utils as u


# ------------------------------------------------------------------
# Material Palette (10 PBR materials, AgX-safe crimson & solar gold)
# ------------------------------------------------------------------
def create_sovereign_materials():
    return [
        # 0: Primary Obsidian Armor
        u._make_bsdf_material(
            "Mat_Sov_Obsidian", "#141620", metallic=0.68, roughness=0.38, coat=0.15
        ),
        # 1: Dark Sovereign Steel (secondary plates & mechanical housings)
        u._make_bsdf_material(
            "Mat_Sov_Steel", "#222534", metallic=0.74, roughness=0.34, coat=0.18
        ),
        # 2: Deep Recessed Frame / Barrels / Vents
        u._make_bsdf_material(
            "Mat_Sov_DarkFrame", "#0D0F17", metallic=0.60, roughness=0.48
        ),
        # 3: Imperial Burgundy-Crimson Armor Inlay
        u._make_bsdf_material(
            "Mat_Sov_ImperialCrimson", "#7C1B2B", metallic=0.38, roughness=0.32, coat=0.22
        ),
        # 4: Solar Gold / Imperial Brass Trim
        u._make_bsdf_material(
            "Mat_Sov_Gold", "#D99B26", metallic=0.74, roughness=0.28, coat=0.22
        ),
        # 5: Bright Solar Gold Edge Highlights
        u._make_bsdf_material(
            "Mat_Sov_BrightGold", "#FFD166", metallic=0.78, roughness=0.22, coat=0.25
        ),
        # 6: Deep Vivid Crimson Plasma Emissive (AgX-tuned so it stays saturated crimson, never pastel pink)
        u._make_bsdf_material(
            "Mat_Sov_PlasmaCrimson", "#99081C", metallic=0.04, roughness=0.14,
            emission_hex="#DC0E28", emission_strength=1.55
        ),
        # 7: Molten Solar Gold Core Highlight (rich warm amber-gold under AgX)
        u._make_bsdf_material(
            "Mat_Sov_CoreGold", "#FFA800", metallic=0.04, roughness=0.12,
            emission_hex="#FFB820", emission_strength=1.70
        ),
        # 8: Thruster Solar Orange-Crimson Exhaust
        u._make_bsdf_material(
            "Mat_Sov_ThrusterFlame", "#E0280A", metallic=0.05, roughness=0.14,
            emission_hex="#EE3010", emission_strength=1.75
        ),
        # 9: Inner Solar Orange Thruster Core
        u._make_bsdf_material(
            "Mat_Sov_ThrusterCore", "#FF8C00", metallic=0.02, roughness=0.10,
            emission_hex="#FFA018", emission_strength=1.80
        ),
    ]


M_OBS, M_STEEL, M_DARK, M_IMP_RED, M_GOLD, M_BGOLD, M_PLASMA, M_CGOLD, M_FLAME, M_FCORE = range(10)


# ------------------------------------------------------------------
# Geometry Helpers
# ------------------------------------------------------------------
def _euler_matrix(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


def add_mirrored_box(bm, center, size, mat_idx, rot_euler=(0.0, 0.0, 0.0)):
    cx, cy, cz = center
    rx, ry, rz = rot_euler
    u.add_box(bm, (cx, cy, cz), size, mat_idx=mat_idx, rot_euler=(rx, ry, rz))
    u.add_box(bm, (cx, -cy, cz), size, mat_idx=mat_idx, rot_euler=(-rx, ry, -rz))


def add_prism_wedge(bm, p0, p1, half_w0, half_w1, h0, h1, mat_idx):
    """Add a 6-sided tapered prism bar between p0 and p1 in 3D space (oriented along span)."""
    d = Vector(p1) - Vector(p0)
    if d.length < 1e-5:
        return
    # Local basis: X along d, Z roughly world Z, Y = Z x X
    ex = d.normalized()
    up_hint = Vector((0.0, 0.0, 1.0)) if abs(ex.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    ey = up_hint.cross(ex).normalized()
    ez = ex.cross(ey).normalized()

    def make_ring(origin, hw, hh):
        o = Vector(origin)
        return [
            o - ey * hw + ez * hh,
            o + ey * hw + ez * hh,
            o + ey * hw - ez * hh,
            o - ey * hw - ez * hh,
        ]

    u.add_loft(bm, [make_ring(p0, half_w0, h0), make_ring(p1, half_w1, h1)], mat_idx=mat_idx)


def add_mirrored_beam(bm, p0, p1, half_w0, half_w1, h0, h1, mat_idx):
    add_prism_wedge(bm, p0, p1, half_w0, half_w1, h0, h1, mat_idx)
    add_prism_wedge(
        bm,
        (p0[0], -p0[1], p0[2]),
        (p1[0], -p1[1], p1[2]),
        half_w0, half_w1, h0, h1, mat_idx,
    )


def add_chamfered_rect_thruster(bm, x0, x1, y, z, hw0, hh0, hw1, hh1, mat_body, mat_trim, mat_flame, mat_core):
    """Build an imperial rectangular chamfered thruster shroud + gold louver trim + layered exhaust glow."""
    def oct_rect(x, hw, hh):
        cx = hw * 0.72
        cz = hh * 0.68
        return [
            (x, y - cx, z + hh),
            (x, y + cx, z + hh),
            (x, y + hw, z + cz),
            (x, y + hw, z - cz),
            (x, y + cx, z - hh),
            (x, y - cx, z - hh),
            (x, y - hw, z - cz),
            (x, y - hw, z + cz),
        ]

    # Outer dark/steel housing
    u.add_loft(bm, [oct_rect(x0, hw0, hh0), oct_rect(x1 - 0.35, hw1, hh1)], mat_idx=mat_body)
    # Solar gold beveled nozzle collar
    u.add_loft(bm, [oct_rect(x1 - 0.40, hw1 * 1.05, hh1 * 1.06), oct_rect(x1, hw1 * 0.96, hh1 * 0.96)], mat_idx=mat_trim)
    # Recessed dark baffle ring + glowing flame plug
    u.add_box(bm, (x1 - 0.14, y, z), (0.36, hw1 * 1.48, hh1 * 1.38), mat_idx=mat_flame)
    u.add_box(bm, (x1 + 0.04, y, z), (0.16, hw1 * 0.96, hh1 * 0.88), mat_idx=mat_core)


def add_ring_z(bm, center, r_outer, r_inner, half_h, segments=16, mat_outer=M_STEEL, mat_inner=M_GOLD):
    """Horizontal circular/octagonal containment collar around center."""
    cx, cy, cz = center
    top_o, bot_o, top_i, bot_i = [], [], [], []
    for k in range(segments):
        ang = (2.0 * math.pi * k) / segments
        ca, sa = math.cos(ang), math.sin(ang)
        top_o.append(bm.verts.new((cx + r_outer * ca, cy + r_outer * sa, cz + half_h)))
        bot_o.append(bm.verts.new((cx + r_outer * ca, cy + r_outer * sa, cz - half_h)))
        top_i.append(bm.verts.new((cx + r_inner * ca, cy + r_inner * sa, cz + half_h)))
        bot_i.append(bm.verts.new((cx + r_inner * ca, cy + r_inner * sa, cz - half_h)))

    for k in range(segments):
        m = (k + 1) % segments
        for quad, mi in (
            ((top_o[k], top_o[m], top_i[m], top_i[k]), mat_outer),
            ((bot_i[k], bot_i[m], bot_o[m], bot_o[k]), mat_outer),
            ((bot_o[k], bot_o[m], top_o[m], top_o[k]), mat_outer),
            ((top_i[k], top_i[m], bot_i[m], bot_i[k]), mat_inner),
        ):
            f = bm.faces.new(quad)
            f.material_index = mi


def add_tilted_halo_ring(bm, center, radius, radial_w, thick_h, rot_euler, segments=16, mat_outer=M_PLASMA, mat_inner=M_CGOLD):
    """3D rectangular-section Singularity Halo ring centered at `center` and rotated by `rot_euler`."""
    mat = Matrix.Translation(Vector(center)) @ _euler_matrix(rot_euler)
    r_o = radius + radial_w * 0.5
    r_i = radius - radial_w * 0.5
    hz = thick_h * 0.5

    top_o, bot_o, top_i, bot_i = [], [], [], []
    for k in range(segments):
        ang = (2.0 * math.pi * k) / segments
        ca, sa = math.cos(ang), math.sin(ang)
        top_o.append(bm.verts.new(mat @ Vector((r_o * ca, r_o * sa,  hz))))
        bot_o.append(bm.verts.new(mat @ Vector((r_o * ca, r_o * sa, -hz))))
        top_i.append(bm.verts.new(mat @ Vector((r_i * ca, r_i * sa,  hz))))
        bot_i.append(bm.verts.new(mat @ Vector((r_i * ca, r_i * sa, -hz))))

    for k in range(segments):
        m = (k + 1) % segments
        for quad, mi in (
            ((top_o[k], top_o[m], top_i[m], top_i[k]), mat_outer),
            ((bot_i[k], bot_i[m], bot_o[m], bot_o[k]), mat_outer),
            ((bot_o[k], bot_o[m], top_o[m], top_o[k]), mat_outer),
            ((top_i[k], top_i[m], bot_i[m], bot_i[k]), mat_inner),
        ):
            f = bm.faces.new(quad)
            f.material_index = mi


def add_crystal_spike(bm, base_pos, direction, length, radius, mat_idx, sides=4):
    d = Vector(direction).normalized()
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d)
    xform = Matrix.Translation(Vector(base_pos)) @ quat.to_matrix().to_4x4()

    ring = []
    for i in range(sides):
        ang = (2.0 * math.pi * i) / sides
        ring.append(bm.verts.new(xform @ Vector((radius * math.cos(ang), radius * math.sin(ang), 0.0))))
    tip = bm.verts.new(xform @ Vector((0.0, 0.0, length)))

    for i in range(sides):
        j = (i + 1) % sides
        f = bm.faces.new((ring[i], ring[j], tip))
        f.material_index = mat_idx
    fcap = bm.faces.new(list(reversed(ring)))
    fcap.material_index = mat_idx


# ------------------------------------------------------------------
# Modular Wing Builder (+Y or -Y) — Swept Double-Layered Sword-Blade Wings
# ------------------------------------------------------------------
def build_wing_side(bm, side_sign):
    s = side_sign

    def pt(x, y, z):
        return (x, s * y, z)

    def mf(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Primary Upper Swept Sword-Blade Wing (Y: 5.5 -> 16.45, downward anhedral cant matching Blueprint)
    upper_wing = [
        mf([pt(-4.6,  5.50,  1.25), pt( 7.6,  5.50,  1.35), pt( 7.6,  5.50,  0.10), pt(-4.6,  5.50,  0.00)]),
        mf([pt(-2.8, 10.60,  0.80), pt( 6.8, 10.60,  0.90), pt( 6.8, 10.60, -0.25), pt(-2.8, 10.60, -0.35)]),
        mf([pt( 0.4, 15.80,  0.05), pt( 5.8, 15.80,  0.18), pt( 5.8, 15.80, -0.78), pt( 0.4, 15.80, -0.82)]),
        mf([pt(-5.6, 16.45, -0.18), pt( 4.2, 16.45,  0.02), pt( 4.2, 16.45, -0.86), pt(-5.6, 16.45, -0.92)]),
    ]
    u.add_loft(bm, upper_wing, mat_idx=M_OBS)

    # Secondary Stepped Lower Wing Tier (adds multi-layered dreadnought bulk)
    lower_wing = [
        mf([pt(-3.6,  5.40,  0.05), pt( 8.8,  5.40,  0.15), pt( 8.8,  5.40, -1.25), pt(-3.6,  5.40, -1.10)]),
        mf([pt(-1.8, 11.20, -0.25), pt( 7.4, 11.20, -0.15), pt( 7.4, 11.20, -1.35), pt(-1.8, 11.20, -1.25)]),
        mf([pt( 1.2, 14.80, -0.60), pt( 6.2, 14.80, -0.45), pt( 6.2, 14.80, -1.30), pt( 1.2, 14.80, -1.25)]),
    ]
    u.add_loft(bm, lower_wing, mat_idx=M_STEEL)

    # Imperial Crimson Armor Deck Inlays on Upper Wing
    crimson_inlay = [
        mf([pt(-2.0,  6.20, 1.32), pt( 5.8,  6.20, 1.40), pt( 5.8,  6.20, 0.92), pt(-2.0,  6.20, 0.88)]),
        mf([pt(-0.6, 10.40, 0.92), pt( 5.2, 10.40, 1.00), pt( 5.2, 10.40, 0.52), pt(-0.6, 10.40, 0.48)]),
        mf([pt( 1.2, 14.60, 0.30), pt( 4.6, 14.60, 0.40), pt( 4.6, 14.60, -0.05), pt( 1.2, 14.60, -0.10)]),
    ]
    u.add_loft(bm, crimson_inlay, mat_idx=M_IMP_RED)

    # Crisp Solar Gold Leading Edge & Trailing Trim Strips
    add_prism_wedge(bm, pt(-4.55, 5.55, 0.68), pt(0.35, 15.80, -0.35), 0.32, 0.24, 0.24, 0.18, M_GOLD)
    add_prism_wedge(bm, pt(0.35, 15.80, -0.35), pt(-5.65, 16.45, -0.52), 0.24, 0.16, 0.18, 0.14, M_BGOLD)
    add_prism_wedge(bm, pt(7.55, 5.55, 0.78), pt(5.75, 15.80, -0.25), 0.28, 0.22, 0.20, 0.16, M_GOLD)

    # Crimson Plasma Energy Conduit Running Spanwise Across Upper Wing
    add_prism_wedge(bm, pt(0.8, 6.00, 1.38), pt(2.9, 15.30, 0.34), 0.22, 0.16, 0.10, 0.08, M_PLASMA)
    add_prism_wedge(bm, pt(0.8, 6.00, 1.44), pt(2.9, 15.30, 0.38), 0.09, 0.07, 0.05, 0.04, M_CGOLD)

    # Swept Angular Wingtip Lance Fin (extends span out to Y = ±16.70m and nose to X = -6.8m)
    tip_fin = [
        mf([pt(-6.80, 16.55, -0.35), pt( 4.60, 16.55, -0.15), pt( 4.60, 16.55, -0.78), pt(-6.80, 16.55, -0.72)]),
        mf([pt(-5.60, 16.70, -0.45), pt( 4.20, 16.70, -0.25), pt( 4.20, 16.70, -0.68), pt(-5.60, 16.70, -0.64)]),
    ]
    u.add_loft(bm, tip_fin, mat_idx=M_GOLD)
    u.add_box(bm, (-6.55, s * 16.48, -0.52), (0.75, 0.28, 0.30), mat_idx=M_PLASMA)

    # Underwing Armored Plasma Mine / Missile Launcher Bay (at Y = ±12.60, Z = -0.65, tubes at X = -7.05)
    u.add_box(bm, (-2.6, s * 12.60, -0.75), (7.0, 2.50, 1.35), mat_idx=M_DARK)
    u.add_box(bm, (-3.2, s * 12.60, -0.12), (5.2, 2.20, 0.34), mat_idx=M_STEEL)
    u.add_box(bm, (-5.7, s * 12.60, -0.05), (0.8, 2.30, 0.28), mat_idx=M_GOLD)
    for dy, dz in ((-0.70, 0.24), (0.0, 0.24), (-0.70, -0.32), (0.0, -0.32)):
        u.add_cylinder_x(
            bm, -7.05, -5.85, s * 12.60 + dy + 0.35, -0.65 + dz,
            0.22, 0.26, segments=6, mat_idx=M_STEEL, cap_x0=True, cap_x0_mat=M_PLASMA
        )

    # Swept Mid-Rear Wing Stabilizer Fin (angled upward-aft matching Blueprint)
    stab_fin = [
        mf([pt( 5.4,  7.6, 1.15), pt( 9.2,  7.6, 1.25), pt( 9.2,  7.6, 0.65), pt( 5.4,  7.6, 0.65)]),
        mf([pt( 8.2, 10.6, 3.25), pt(10.8, 10.6, 3.35), pt(10.8, 10.6, 2.85), pt( 8.2, 10.6, 2.85)]),
    ]
    u.add_loft(bm, stab_fin, mat_idx=M_OBS)
    add_prism_wedge(bm, pt(5.4, 7.6, 1.15), pt(8.2, 10.6, 3.28), 0.14, 0.12, 0.12, 0.10, M_GOLD)

    # Spanwise Wing Armor Ribs, Radiator Vents & Shoulder Mounting Brackets
    for k, (rx, ry, rz) in enumerate(((1.2, 7.4, 1.32), (2.2, 10.2, 0.96), (3.0, 13.0, 0.54))):
        u.add_box(bm, pt(rx, ry, rz), (4.6 - k * 0.7, 0.42, 0.28), mat_idx=M_STEEL)
        u.add_box(bm, pt(rx + 2.2 - k * 0.35, ry, rz - 0.12), (0.55, 1.45, 0.45), mat_idx=M_GOLD)
        u.add_box(bm, pt(rx + 2.5 - k * 0.35, ry, rz - 0.12), (0.20, 1.10, 0.26), mat_idx=M_PLASMA)
    # Leading-edge forward wing tooth chevrons
    for ry, rz, rx in ((8.6, 0.85, -3.5), (11.4, 0.48, -2.1), (14.2, 0.05, -0.7)):
        u.add_box(bm, pt(rx, ry, rz), (1.15, 0.55, 0.36), mat_idx=M_DARK, rot_euler=(0.0, 0.0, math.radians(-18.0 * s)))
    # Wing-mounted Twin Auxiliary Point-Defense Micro Turret Fins near Y=±11.4
    u.add_box(bm, pt(1.5, 11.4, 1.02), (2.4, 1.35, 0.44), mat_idx=M_OBS)
    u.add_box(bm, pt(1.3, 11.4, 1.28), (1.4, 0.85, 0.22), mat_idx=M_GOLD)


# ------------------------------------------------------------------
# Modular Turret Pod Builder (+Y or -Y) — Gold-Obsidian Twin Beam Pods
# ------------------------------------------------------------------
def build_turret_pod_side(bm, side_sign):
    s = side_sign
    cy = s * 8.20
    cz = 0.95

    # Faceted Armored Turret Casemate seated on wing shoulder
    casemate = [
        [(-5.6, cy - 1.10, cz - 0.50), (-5.6, cy + 1.10, cz - 0.50), (-5.6, cy + 1.35, cz + 0.30), (-5.6, cy - 1.35, cz + 0.30)],
        [(-4.6, cy - 1.35, cz - 0.70), (-4.6, cy + 1.35, cz - 0.70), (-4.6, cy + 1.05, cz + 0.85), (-4.6, cy - 1.05, cz + 0.85)],
        [(-0.8, cy - 1.40, cz - 0.75), (-0.8, cy + 1.40, cz - 0.75), (-0.8, cy + 1.10, cz + 0.95), (-0.8, cy - 1.10, cz + 0.95)],
        [( 0.4, cy - 1.15, cz - 0.55), ( 0.4, cy + 1.15, cz - 0.55), ( 0.4, cy + 0.85, cz + 0.65), ( 0.4, cy - 0.85, cz + 0.65)],
    ]
    u.add_loft(bm, casemate, mat_idx=M_OBS)

    # Gold Dorsal Turret Crown & Imperial Crimson Cheek Plates
    u.add_box(bm, (-2.8, cy, cz + 0.94), (3.4, 1.55, 0.24), mat_idx=M_GOLD)
    u.add_box(bm, (-2.9, cy + s * 1.25, cz + 0.15), (3.2, 0.28, 0.62), mat_idx=M_IMP_RED)
    u.add_box(bm, (-3.2, cy, cz + 1.16), (2.4, 0.36, 0.20), mat_idx=M_PLASMA)

    # Twin Long Heavy Beam/Railgun Barrels extending to X = -11.48
    for dy in (-0.62, 0.62):
        by = cy + dy
        # Steel armored barrel shroud
        u.add_cylinder_x(bm, -8.0, -5.3, by, cz, 0.34, 0.42, segments=8, mat_idx=M_STEEL)
        # Long dark octagonal railgun barrel
        u.add_cylinder_x(bm, -11.42, -7.9, by, cz, 0.24, 0.28, segments=8, mat_idx=M_DARK)
        # Solar gold mid & muzzle collars
        u.add_cylinder_x(bm, -9.2, -8.7, by, cz, 0.31, 0.31, segments=8, mat_idx=M_GOLD)
        u.add_cylinder_x(bm, -11.48, -10.85, by, cz, 0.32, 0.32, segments=8, mat_idx=M_GOLD, cap_x0=True, cap_x0_mat=M_PLASMA)
        # Glowing bright emitter tip
        u.add_cylinder_x(bm, -11.52, -11.35, by, cz, 0.15, 0.15, segments=8, mat_idx=M_CGOLD)
        # Barrel cooling rib collar
        u.add_box(bm, (-6.8, by, cz + 0.38), (1.8, 0.26, 0.18), mat_idx=M_GOLD)
    u.add_box(bm, (-4.2, cy, cz + 0.85), (1.4, 2.2, 0.26), mat_idx=M_STEEL)


# ------------------------------------------------------------------
# Main Boss Builder
# ------------------------------------------------------------------
def build_boss_nova_sovereign():
    u.reset_scene()
    mat_list = create_sovereign_materials()

    # ------------------------------------------------------------------
    # 1. Hull_Main — Sovereign Faceted Fuselage + Twin Crown Prongs +
    #    Central Main Beam Prow + Rear Elevated Citadel & V-Fins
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

    # Faceted Sovereign Main Fuselage (X: -6.2 -> +11.2)
    hull_profiles = [
        oct_sec(-6.2, 2.8, 4.4, 3.0,  1.65,  0.00, -1.65),
        oct_sec(-2.8, 4.4, 6.2, 4.4,  2.10,  0.05, -2.35),
        oct_sec( 1.6, 4.8, 6.6, 4.8,  2.20,  0.08, -2.55),
        oct_sec( 6.8, 4.4, 6.0, 4.2,  2.15,  0.10, -2.35),
        oct_sec(11.2, 3.4, 4.6, 3.2,  1.75,  0.10, -1.75),
    ]
    u.add_loft(bm, hull_profiles, mat_idx=M_OBS)

    # Stepped Lateral Steel & Crimson Deck Shoulder Plates (flanking Singularity Well)
    add_mirrored_box(bm, (0.2, 4.85, 2.15), (9.8, 1.95, 0.42), mat_idx=M_STEEL)
    add_mirrored_box(bm, (0.4, 4.75, 2.40), (7.6, 1.35, 0.18), mat_idx=M_IMP_RED)
    add_mirrored_box(bm, (0.2, 5.65, 2.26), (8.8, 0.34, 0.34), mat_idx=M_GOLD)

    # Deep Armored Ventral Keel + Twin Canted Ventral Stabilizer Fins (down to Z = -3.50)
    keel = [
        [(-5.6, -1.8, -1.55), (-5.6, 1.8, -1.55), (-5.6, 1.0, -2.70), (-5.6, -1.0, -2.70)],
        [( 1.2, -3.2, -2.25), ( 1.2, 3.2, -2.25), ( 1.2, 1.8, -3.45), ( 1.2, -1.8, -3.45)],
        [( 8.6, -2.6, -2.05), ( 8.6, 2.6, -2.05), ( 8.6, 1.4, -3.15), ( 8.6, -1.4, -3.15)],
    ]
    u.add_loft(bm, keel, mat_idx=M_DARK)
    u.add_box(bm, (1.8, 0.0, -3.42), (7.8, 1.50, 0.22), mat_idx=M_GOLD)

    # Twin Canted Ventral V-Fins (matching Blueprint Front & Side views)
    vfin_l = [
        [(3.2, 2.4, -1.95), (9.2, 2.4, -1.85), (9.2, 2.4, -2.35), (3.2, 2.4, -2.35)],
        [(5.8, 4.5, -3.15), (10.2, 4.5, -3.05), (10.2, 4.5, -3.48), (5.8, 4.5, -3.48)],
    ]
    u.add_mirrored_loft(bm, vfin_l, mat_idx=M_OBS)
    add_mirrored_beam(bm, (5.8, 4.5, -3.32), (10.2, 4.5, -3.26), 0.14, 0.12, 0.14, 0.12, M_GOLD)

    # ------------------------------------------------------------------
    # Twin Forward Pointed Crown Prongs (X: -14.65 -> -3.8, framing Singularity bow)
    # ------------------------------------------------------------------
    prong_profiles = [
        [(-14.65, 3.85,  0.18), (-14.65, 4.25,  0.12), (-14.65, 4.15, -0.18), (-14.65, 3.75, -0.12)],
        [(-10.80, 3.15,  0.82), (-10.80, 5.20,  0.65), (-10.80, 4.85, -0.68), (-10.80, 3.05, -0.62)],
        [( -6.40, 2.45,  1.28), ( -6.40, 5.85,  0.98), ( -6.40, 5.45, -1.05), ( -6.40, 2.45, -1.02)],
        [( -3.60, 2.65,  1.58), ( -3.60, 5.95,  1.22), ( -3.60, 5.65, -1.25), ( -3.60, 2.65, -1.18)],
    ]
    u.add_mirrored_loft(bm, prong_profiles, mat_idx=M_OBS)

    # Crimson Armor Inlays & Crisp Solar Gold Crown Edges on Forward Prongs
    add_mirrored_box(bm, (-7.4, 3.85, 1.04), (5.2, 1.65, 0.24), mat_idx=M_IMP_RED, rot_euler=(0.0, math.radians(-5.5), math.radians(-9.0)))
    # Outer beveled gold edge along each crown prong
    add_mirrored_beam(bm, (-14.65, 4.05, 0.14), (-10.80, 5.18, 0.68), 0.16, 0.26, 0.14, 0.22, M_BGOLD)
    add_mirrored_beam(bm, (-10.80, 5.18, 0.68), (-5.20, 5.90, 1.12), 0.26, 0.30, 0.22, 0.24, M_GOLD)
    # Inner gold crown edge
    add_mirrored_beam(bm, (-14.60, 3.78, 0.14), (-6.40, 2.45, 1.28), 0.14, 0.22, 0.14, 0.20, M_GOLD)
    # Recessed Crimson Plasma Energy Rail inside crown prongs
    add_mirrored_beam(bm, (-12.40, 3.55, 0.25), (-5.60, 2.38, 0.72), 0.12, 0.14, 0.16, 0.18, M_PLASMA)

    # Stepped Crown Prong Armor Ribs & Crimson Radiator Louvers (adds dreadnought crispness)
    for k, rx in enumerate((-11.2, -9.4, -7.6, -5.8)):
        ry = 3.65 + k * 0.42
        rz = 0.78 + k * 0.14
        add_mirrored_box(bm, (rx, ry, rz), (0.62, 1.35, 0.26), mat_idx=M_STEEL, rot_euler=(0.0, math.radians(-5.5), math.radians(-9.0)))
        add_mirrored_box(bm, (rx, ry - 0.55, rz + 0.04), (0.36, 0.42, 0.22), mat_idx=M_PLASMA)
        add_mirrored_box(bm, (rx - 0.35, ry + 0.35, rz - 0.65), (0.48, 0.75, 0.36), mat_idx=M_GOLD)

    # Dorsal Fuselage Deck Armor Chevrons & Cooling Grilles flanking Singularity Well
    for rx in (-3.2, -1.2, 0.8, 2.8):
        add_mirrored_box(bm, (rx, 5.20, 2.48), (1.10, 0.95, 0.22), mat_idx=M_BGOLD)
        add_mirrored_box(bm, (rx + 0.3, 4.10, 2.34), (0.70, 0.52, 0.24), mat_idx=M_DARK)

    # ------------------------------------------------------------------
    # Central Diamond Imperial Prow & Main Beam Cannon (X: -13.98 -> -4.4)
    # Keeps profile sleek (Z <= +1.25) so Singularity Core at Z=2.65 shines unobstructed!
    # ------------------------------------------------------------------
    prow_profiles = [
        oct_sec(-13.60, 0.55, 0.92, 0.55,  0.42, -0.05, -0.52),
        oct_sec(-10.40, 1.15, 1.75, 1.15,  0.92, -0.05, -0.95),
        oct_sec( -7.20, 1.55, 2.20, 1.55,  1.22,  0.00, -1.25),
        oct_sec( -4.40, 1.95, 2.65, 1.95,  1.35,  0.00, -1.45),
    ]
    u.add_loft(bm, prow_profiles, mat_idx=M_STEEL)

    # Gold Dorsal Spine & Nose Crown Crest along Prow
    add_prism_wedge(bm, (-13.65, 0.0, 0.48), (-7.20, 0.0, 1.30), 0.22, 0.42, 0.16, 0.24, M_GOLD)
    u.add_box(bm, (-5.8, 0.0, 1.38), (2.8, 1.30, 0.26), mat_idx=M_IMP_RED)

    # Main Central Beam Cannon Emitter recessed into prow nose at X = -14.00
    u.add_cylinder_x(bm, -13.95, -12.60, 0.0, -0.05, 0.56, 0.68, segments=8, mat_idx=M_DARK, cap_x0=True, cap_x0_mat=M_PLASMA)
    u.add_cylinder_x(bm, -14.02, -13.55, 0.0, -0.05, 0.64, 0.64, segments=8, mat_idx=M_GOLD, cap_x0=False)
    u.add_cylinder_x(bm, -14.00, -13.82, 0.0, -0.05, 0.36, 0.36, segments=8, mat_idx=M_CGOLD)

    # ------------------------------------------------------------------
    # Elevated Rear Sovereign Command Bridge Citadel (up to Z = +6.45, Height ~9.95m)
    # ------------------------------------------------------------------
    # Base Bastion Tier
    citadel_1 = [
        [( 3.4, -3.4, 2.05), ( 3.4, 3.4, 2.05), ( 3.4, 3.9, 1.60), ( 3.4, -3.9, 1.60)],
        [( 4.8, -3.0, 3.85), ( 4.8, 3.0, 3.85), ( 4.8, 3.5, 2.15), ( 4.8, -3.5, 2.15)],
        [( 9.8, -2.8, 3.70), ( 9.8, 2.8, 3.70), ( 9.8, 3.3, 1.95), ( 9.8, -3.3, 1.95)],
        [(11.0, -2.1, 2.55), (11.0, 2.1, 2.55), (11.0, 2.6, 1.65), (11.0, -2.6, 1.65)],
    ]
    u.add_loft(bm, citadel_1, mat_idx=M_OBS)

    # Upper Imperial Bridge Crown Tier (Z: 3.7 -> 5.45)
    u.add_box(bm, (6.8, 0.0, 4.35), (4.2, 3.4, 1.15), mat_idx=M_STEEL)
    u.add_box(bm, (6.6, 0.0, 5.05), (3.1, 2.5, 0.55), mat_idx=M_IMP_RED)
    u.add_box(bm, (6.5, 0.0, 5.38), (2.4, 2.0, 0.22), mat_idx=M_GOLD)

    # Glowing Crimson-Gold Command Bridge Visor facing -X
    u.add_box(bm, (4.68, 0.0, 4.36), (0.24, 2.45, 0.34), mat_idx=M_PLASMA)
    u.add_box(bm, (4.64, 0.0, 4.36), (0.14, 1.85, 0.14), mat_idx=M_CGOLD)

    # Tall Sovereign Dorsal Command Crest Fin (reaches Z = +6.45m!)
    crest_fin = [
        [(5.6, -0.35, 5.35), (8.4, -0.35, 5.35), (8.4, 0.35, 5.35), (5.6, 0.35, 5.35)],
        [(7.2, -0.16, 6.45), (9.2, -0.16, 6.45), (9.2, 0.16, 6.45), (7.2, 0.16, 6.45)],
    ]
    u.add_loft(bm, crest_fin, mat_idx=M_GOLD)

    # Twin Swept-Back Dorsal Cantilevered Sovereign V-Fins (Y: ±2.6 -> ±5.5, Z: +2.3 -> +6.05)
    dfin_l = [
        [( 6.4, 2.55, 2.55), (10.6, 2.55, 2.35), (10.6, 2.55, 1.85), ( 6.4, 2.55, 1.85)],
        [( 8.8, 5.35, 6.02), (12.0, 5.35, 5.95), (12.0, 5.35, 5.35), ( 8.8, 5.35, 5.35)],
    ]
    u.add_mirrored_loft(bm, dfin_l, mat_idx=M_OBS)
    add_mirrored_beam(bm, (6.4, 2.55, 2.55), (8.8, 5.35, 6.02), 0.18, 0.14, 0.16, 0.12, M_BGOLD)
    add_mirrored_beam(bm, (7.6, 3.30, 3.60), (9.8, 5.15, 5.45), 0.12, 0.10, 0.12, 0.10, M_IMP_RED)

    # Rear Citadel Side Buttresses, Bridge Shoulder Wings & Command Antenna Spires
    add_mirrored_box(bm, (7.2, 2.35, 4.10), (3.6, 0.85, 0.72), mat_idx=M_DARK)
    add_mirrored_box(bm, (6.8, 2.15, 4.55), (2.2, 0.42, 0.32), mat_idx=M_GOLD)
    add_mirrored_box(bm, (7.8, 1.15, 5.55), (0.18, 0.18, 1.15), mat_idx=M_STEEL)
    add_mirrored_box(bm, (7.8, 1.15, 6.18), (0.12, 0.12, 0.22), mat_idx=M_PLASMA)
    add_mirrored_box(bm, (5.2, 2.65, 3.15), (2.4, 0.65, 0.85), mat_idx=M_STEEL)

    u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow — Exposed Singularity Core + Dual Intersecting Halo Rings
    #    Centered at (-1.20, 0.0, 2.80), proud above prow & clear ahead of bridge!
    # ------------------------------------------------------------------
    bm_core = bmesh.new()
    core_c = Vector((-1.20, 0.00, 2.80))

    # Outer Crimson Plasma faceted Singularity sphere (subdivisions=2 -> 80 tris? 80*4=320 tris)
    ret_outer = bmesh.ops.create_icosphere(
        bm_core, subdivisions=2, radius=1.42,
        matrix=Matrix.Translation(core_c)
    )
    outer_verts = set(ret_outer["verts"])
    for f in bm_core.faces:
        if all(v in outer_verts for v in f.verts):
            f.material_index = M_PLASMA

    # Inner Molten Solar Gold Singularity crystal heart (shifted subtly to protrude facets cleanly)
    ret_inner = bmesh.ops.create_icosphere(
        bm_core, subdivisions=1, radius=1.18,
        matrix=Matrix.Translation(core_c) @ Matrix.Diagonal((1.06, 1.06, 1.06, 1.0))
    )
    inner_verts = set(ret_inner["verts"])
    for f in bm_core.faces:
        if all(v in inner_verts for v in f.verts):
            f.material_index = M_CGOLD

    # 6 Radial Solar-Crimson Singularity Crystal Spikes
    spikes = [
        ((-1.0,  0.0, 0.25), 2.10, 0.34, M_CGOLD),
        (( 1.0,  0.0, 0.30), 1.95, 0.32, M_CGOLD),
        (( 0.0,  1.0, 0.25), 2.05, 0.32, M_PLASMA),
        (( 0.0, -1.0, 0.25), 2.05, 0.32, M_PLASMA),
        (( 0.0,  0.0, 1.00), 1.95, 0.36, M_CGOLD),
        ((-0.5,  0.6, 0.70), 1.85, 0.28, M_PLASMA),
        ((-0.5, -0.6, 0.70), 1.85, 0.28, M_PLASMA),
    ]
    for dvec, ln, rd, mi in spikes:
        add_crystal_spike(bm_core, core_c, dvec, ln, rd, mat_idx=mi, sides=4)

    # Dual Intersecting Tilted Singularity Halo Rings (clear of bridge at X>=3.4 and prow at X<=-4.4)
    # Radius 2.68m + radial_w 0.32m -> max X = -1.20 + 2.84 = +1.64 (leaves ~1.8m clearance to bridge!)
    add_tilted_halo_ring(
        bm_core, core_c, radius=2.68, radial_w=0.30, thick_h=0.28,
        rot_euler=(math.radians(36.0), math.radians(24.0), math.radians(22.0)),
        segments=24, mat_outer=M_PLASMA, mat_inner=M_CGOLD
    )
    add_tilted_halo_ring(
        bm_core, core_c, radius=2.52, radial_w=0.28, thick_h=0.26,
        rot_euler=(math.radians(-38.0), math.radians(22.0), math.radians(-24.0)),
        segments=24, mat_outer=M_BGOLD, mat_inner=M_PLASMA
    )

    # Circular Singularity Well Containment Collar seated flush on dorsal deck (Z = 2.15)
    add_ring_z(bm_core, (-1.20, 0.0, 2.18), r_outer=3.55, r_inner=3.05, half_h=0.28, segments=24, mat_outer=M_STEEL, mat_inner=M_PLASMA)
    add_ring_z(bm_core, (-1.20, 0.0, 2.42), r_outer=3.38, r_inner=3.14, half_h=0.10, segments=24, mat_outer=M_GOLD, mat_inner=M_BGOLD)

    # 8 Solar Gold Locking Pylons & Plasma Nodes around the Singularity Well
    for k_ang in range(8):
        ar = math.radians(22.5 + k_ang * 45.0)
        px = -1.20 + 3.48 * math.cos(ar)
        py = 0.0 + 3.48 * math.sin(ar)
        u.add_box(bm_core, (px, py, 2.44), (0.68, 0.56, 0.62), mat_idx=M_GOLD if k_ang % 2 == 0 else M_STEEL, rot_euler=(0.0, 0.0, ar))
        u.add_box(bm_core, (px, py, 2.78), (0.28, 0.28, 0.22), mat_idx=M_PLASMA, rot_euler=(0.0, 0.0, ar))

    # Forward Crimson Energy Conduit Spine connecting Singularity Bay down the crown valley
    u.add_box(bm_core, (-5.80, 0.0, 1.46), (4.6, 0.44, 0.16), mat_idx=M_PLASMA)
    u.add_box(bm_core, (-5.80, 0.0, 1.54), (4.2, 0.18, 0.10), mat_idx=M_CGOLD)

    u.finalize_mesh("Core_Glow", bm_core, mat_list)

    # ------------------------------------------------------------------
    # 3. Wing_L (+Y) & Wing_R (-Y)
    # ------------------------------------------------------------------
    bm_wl = bmesh.new()
    build_wing_side(bm_wl, 1.0)
    u.finalize_mesh("Wing_L", bm_wl, mat_list)

    bm_wr = bmesh.new()
    build_wing_side(bm_wr, -1.0)
    u.finalize_mesh("Wing_R", bm_wr, mat_list)

    # ------------------------------------------------------------------
    # 4. Turret_Pod_L (+Y) & Turret_Pod_R (-Y)
    # ------------------------------------------------------------------
    bm_pl = bmesh.new()
    build_turret_pod_side(bm_pl, 1.0)
    u.finalize_mesh("Turret_Pod_L", bm_pl, mat_list)

    bm_pr = bmesh.new()
    build_turret_pod_side(bm_pr, -1.0)
    u.finalize_mesh("Turret_Pod_R", bm_pr, mat_list)

    # ------------------------------------------------------------------
    # 5. Engine_Main — 3 Rectangular Imperial Main Thrusters + 2 Aux Wing-Root Thrusters
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    # Center Main Thruster (reaches X = +13.75, Total Length = 13.75 - (-14.20) = 27.95m!)
    add_chamfered_rect_thruster(
        bm_eng, x0=9.8, x1=13.75, y=0.0, z=0.35,
        hw0=2.15, hh0=1.42, hw1=1.82, hh1=1.18,
        mat_body=M_STEEL, mat_trim=M_GOLD, mat_flame=M_FLAME, mat_core=M_FCORE
    )
    # Vector thruster baffle vanes & dorsal radiator fins on center nacelle
    u.add_box(bm_eng, (11.5, 0.0, 1.80), (2.8, 0.55, 0.42), mat_idx=M_IMP_RED)
    u.add_box(bm_eng, (13.68, 0.0, 0.35), (0.36, 3.30, 0.16), mat_idx=M_DARK)
    # Flanking Left & Right Rectangular Main Thrusters (Y = ±4.95)
    for ey in (4.95, -4.95):
        add_chamfered_rect_thruster(
            bm_eng, x0=9.0, x1=13.10, y=ey, z=0.25,
            hw0=1.68, hh0=1.15, hw1=1.42, hh1=0.96,
            mat_body=M_OBS, mat_trim=M_GOLD, mat_flame=M_FLAME, mat_core=M_FCORE
        )
        u.add_box(bm_eng, (10.8, ey, 1.42), (2.4, 0.42, 0.34), mat_idx=M_GOLD)
        u.add_box(bm_eng, (13.02, ey, 0.25), (0.32, 2.55, 0.14), mat_idx=M_DARK)
    # 2 Outboard Auxiliary Wing-Root Thrusters (Y = ±9.40)
    for ey in (9.40, -9.40):
        add_chamfered_rect_thruster(
            bm_eng, x0=6.2, x1=10.10, y=ey, z=-0.15,
            hw0=1.08, hh0=0.76, hw1=0.88, hh1=0.62,
            mat_body=M_DARK, mat_trim=M_GOLD, mat_flame=M_FLAME, mat_core=M_FCORE
        )

    u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 6. Exact 9 Standard Boss Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (-1.20, 0.00, 2.80), size=1.0)
    u.add_empty("Muzzle_Main", (-14.05, 0.00, -0.05), size=0.7)
    u.add_empty("Muzzle_Railgun_L", (-11.55, 8.20, 0.95), size=0.6)
    u.add_empty("Muzzle_Railgun_R", (-11.55, -8.20, 0.95), size=0.6)
    u.add_empty("Muzzle_Side_L", (-7.10, 12.60, -0.65), size=0.6)
    u.add_empty("Muzzle_Side_R", (-7.10, -12.60, -0.65), size=0.6)
    u.add_empty("FX_Thruster_Main", (13.85, 0.00, 0.35), size=0.7)
    u.add_empty("FX_Thruster_L", (13.20, 4.95, 0.25), size=0.7)
    u.add_empty("FX_Thruster_R", (13.20, -4.95, 0.25), size=0.7)

    # ------------------------------------------------------------------
    # 7. Apply All Transforms, Assert Budget & Dimensions, Save & Export
    # ------------------------------------------------------------------
    print("=== Boss_NovaSovereign Build Summary ===")
    total_tris = u.apply_all_transforms_and_tri_report()

    min_v = [float("inf")] * 3
    max_v = [float("-inf")] * 3
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            for corner in obj.bound_box:
                wc = obj.matrix_world @ Vector(corner)
                for axis in range(3):
                    min_v[axis] = min(min_v[axis], wc[axis])
                    max_v[axis] = max(max_v[axis], wc[axis])

    dim_x = max_v[0] - min_v[0]
    dim_y = max_v[1] - min_v[1]
    dim_z = max_v[2] - min_v[2]
    print(f"  [BLENDER DIMS] X={dim_x:.3f}m (Length), Y={dim_y:.3f}m (Wingspan), Z={dim_z:.3f}m (Height)")
    print(f"  [BLENDER BOUNDS] X=[{min_v[0]:.3f}, {max_v[0]:.3f}], Y=[{min_v[1]:.3f}, {max_v[1]:.3f}], Z=[{min_v[2]:.3f}, {max_v[2]:.3f}]")

    assert 3600 <= total_tris <= 4600, f"Boss_NovaSovereign tris {total_tris} outside target [3600, 4600]"
    assert total_tris < 5000, f"Boss_NovaSovereign exceeded 5,000 tris budget: {total_tris}"
    assert 27.0 <= dim_x <= 29.0, f"Length X {dim_x:.3f} outside [27.0, 29.0]"
    assert 32.0 <= dim_y <= 34.5, f"Wingspan Y {dim_y:.3f} outside [32.0, 34.5]"
    assert 9.5 <= dim_z <= 10.6, f"Height Z {dim_z:.3f} outside [9.5, 10.6]"

    blend_path = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Bosses\Boss_NovaSovereign.blend"
    glb_path = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Bosses\Boss_NovaSovereign.glb"
    web_glb_path = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\models\enemies\Boss_NovaSovereign.glb"

    u.save_and_export(blend_path=blend_path, glb_path=glb_path)

    os.makedirs(os.path.dirname(web_glb_path), exist_ok=True)
    shutil.copy2(glb_path, web_glb_path)
    print(f"[COPIED WEB GLB] {web_glb_path}")


if __name__ == "__main__":
    build_boss_nova_sovereign()
