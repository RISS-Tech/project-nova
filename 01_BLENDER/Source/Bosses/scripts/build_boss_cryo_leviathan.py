"""
PROJECT NOVA — Stage 4 Boss: Boss_CryoLeviathan (Glacial Capital Battlecruiser)
Frozen Titanium Pincer-Jaw Dreadnought + Caged Glacial Core + Fanned Ice Crystal Wings
Orientation: Faces -X (Left in 2.5D), +Z Up (Blender) -> +Y Up (glTF / Three.js / Roblox)
Target dims:
  - Length (X): 30.5m - 33.5m (~32.0m)
  - Wingspan (Y): 27.5m - 31.0m (~29.6m)
  - Height (Z): 10.0m - 11.4m (~10.8m)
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
# Material Palette (10 PBR materials, AgX-tuned Glacial Cyan + Frost Silver)
# ------------------------------------------------------------------
def create_cryo_materials():
    return [
        # 0: Dark Titanium primary armor
        u._make_bsdf_material(
            "Mat_Cryo_DarkTitanium", "#1B2330", metallic=0.74, roughness=0.38, coat=0.15
        ),
        # 1: Hull Slate mid armor
        u._make_bsdf_material(
            "Mat_Cryo_HullSlate", "#3B4C62", metallic=0.70, roughness=0.34, coat=0.18
        ),
        # 2: Frost Silver edge & deck highlights
        u._make_bsdf_material(
            "Mat_Cryo_FrostSilver", "#8AA8C4", metallic=0.62, roughness=0.28, coat=0.26
        ),
        # 3: Dark Frame recessed barrels & ribs
        u._make_bsdf_material(
            "Mat_Cryo_DarkFrame", "#121822", metallic=0.62, roughness=0.48
        ),
        # 4: Deep Glacial Ice base crystal
        u._make_bsdf_material(
            "Mat_Cryo_IceDeep", "#1278C8", metallic=0.22, roughness=0.18, coat=0.45,
            emission_hex="#1898F0", emission_strength=0.65
        ),
        # 5: Luminous Ice Crystal primary fan (richer saturated glacial blue-cyan under AgX)
        u._make_bsdf_material(
            "Mat_Cryo_IceCrystal", "#28B8FF", metallic=0.18, roughness=0.14, coat=0.55,
            emission_hex="#0EA4FF", emission_strength=0.95
        ),
        # 6: Bright Frost Tip crystal edge
        u._make_bsdf_material(
            "Mat_Cryo_IceFrostTip", "#72E2FF", metallic=0.12, roughness=0.12, coat=0.50,
            emission_hex="#24C8FF", emission_strength=1.05
        ),
        # 7: Glacial Cyan Core Glow (AgX-safe saturation so core reads vivid blue-cyan, never pale white)
        u._make_bsdf_material(
            "Mat_Cryo_CoreGlow", "#00B4FF", metallic=0.04, roughness=0.12,
            emission_hex="#00A8FF", emission_strength=1.30
        ),
        # 8: Core Inner Hot Lens
        u._make_bsdf_material(
            "Mat_Cryo_CoreHot", "#5CE4FF", metallic=0.02, roughness=0.10,
            emission_hex="#18C8FF", emission_strength=1.45
        ),
        # 9: Cryo Thruster Plasma Exhaust
        u._make_bsdf_material(
            "Mat_Cryo_ThrusterBlue", "#0884FF", metallic=0.04, roughness=0.14,
            emission_hex="#0C9EFF", emission_strength=1.50
        ),
    ]


(
    M_TITAN,
    M_SLATE,
    M_SILVER,
    M_DARK,
    M_ICEDEEP,
    M_ICE,
    M_ICETIP,
    M_CORE,
    M_COREHOT,
    M_THRUST,
) = range(10)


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
    d = Vector(p1) - Vector(p0)
    if d.length < 1e-5:
        return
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


def add_crystal_blade(bm, base_pos, direction, length, r_w, r_h, mat_body, mat_tip=None, sides=5, roll=0.0):
    """Pointed faceted 5-sided Ice Crystal Blade oriented along `direction`."""
    d = Vector(direction).normalized()
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d)
    xform = Matrix.Translation(Vector(base_pos)) @ quat.to_matrix().to_4x4() @ Matrix.Rotation(roll, 4, "Z")

    ring_base = []
    ring_mid = []
    for i in range(sides):
        ang = (2.0 * math.pi * i) / sides
        ca, sa = math.cos(ang), math.sin(ang)
        ring_base.append(bm.verts.new(xform @ Vector((ca * r_w * 0.72, sa * r_h * 0.72, 0.0))))
        ring_mid.append(bm.verts.new(xform @ Vector((ca * r_w, sa * r_h, length * 0.54))))

    tip = bm.verts.new(xform @ Vector((0.0, 0.0, length)))

    for i in range(sides):
        j = (i + 1) % sides
        f1 = bm.faces.new((ring_base[i], ring_base[j], ring_mid[j], ring_mid[i]))
        f1.material_index = mat_body
        f2 = bm.faces.new((ring_mid[i], ring_mid[j], tip))
        f2.material_index = mat_tip if mat_tip is not None else mat_body

    fcap = bm.faces.new(list(reversed(ring_base)))
    fcap.material_index = mat_body


def add_cage_ring(bm, center, radius, radial_w, thick_h, rot_euler, segments=16, mat_idx=M_TITAN):
    """3D rectangular-section containment cage rib around Cryo Core orb."""
    mat = Matrix.Translation(Vector(center)) @ _euler_matrix(rot_euler)
    r_o = radius + radial_w * 0.5
    r_i = radius - radial_w * 0.5
    hz = thick_h * 0.5

    top_o, bot_o, top_i, bot_i = [], [], [], []
    for k in range(segments):
        ang = (2.0 * math.pi * k) / segments
        ca, sa = math.cos(ang), math.sin(ang)
        top_o.append(bm.verts.new(mat @ Vector((r_o * ca, r_o * sa, hz))))
        bot_o.append(bm.verts.new(mat @ Vector((r_o * ca, r_o * sa, -hz))))
        top_i.append(bm.verts.new(mat @ Vector((r_i * ca, r_i * sa, hz))))
        bot_i.append(bm.verts.new(mat @ Vector((r_i * ca, r_i * sa, -hz))))

    for k in range(segments):
        m = (k + 1) % segments
        for quad in (
            (top_o[k], top_o[m], top_i[m], top_i[k]),
            (bot_i[k], bot_i[m], bot_o[m], bot_o[k]),
            (bot_o[k], bot_o[m], top_o[m], top_o[k]),
            (top_i[k], top_i[m], bot_i[m], bot_i[k]),
        ):
            f = bm.faces.new(quad)
            f.material_index = mat_idx


# ------------------------------------------------------------------
# Modular Wing Builder (+Y or -Y) — Armored Sponson + Fanned Ice Crystal Wing
# ------------------------------------------------------------------
def build_wing_side(bm, side_sign):
    s = side_sign

    def pt(x, y, z):
        return (x, s * y, z)

    def mf(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Armored Mid-Aft Wing Sponson Bastion (Y: 4.5 -> 8.8, X: -1.8 -> +7.8)
    sponson = [
        mf([pt(-1.8, 4.5,  1.25), pt( 7.8, 4.5,  1.35), pt( 7.8, 4.5, -1.20), pt(-1.8, 4.5, -1.15)]),
        mf([pt(-1.0, 6.8,  1.15), pt( 7.2, 6.8,  1.25), pt( 7.2, 6.8, -1.05), pt(-1.0, 6.8, -1.00)]),
        mf([pt( 0.2, 8.8,  0.85), pt( 6.4, 8.8,  0.95), pt( 6.4, 8.8, -0.85), pt( 0.2, 8.8, -0.78)]),
    ]
    u.add_loft(bm, sponson, mat_idx=M_TITAN)

    # Frost Silver armored top deck plates & dark edge guard rails
    u.add_box(bm, (2.8, s * 6.55, 1.24), (7.6, 3.10, 0.34), mat_idx=M_SLATE)
    u.add_box(bm, (2.9, s * 8.45, 0.92), (5.2, 0.65, 0.38), mat_idx=M_SILVER)
    u.add_box(bm, (-0.4, s * 7.85, 0.55), (1.8, 1.20, 0.85), mat_idx=M_DARK)

    # Glowing Cyan Side Cryo-Radiator Grilles (along sponson shoulder & flank)
    for k in range(3):
        rx = 1.2 + k * 1.45
        u.add_box(bm, (rx, s * 8.88, 0.22), (0.85, 0.16, 0.36), mat_idx=M_CORE)
    u.add_box(bm, (0.4, s * 6.65, 1.46), (1.35, 1.50, 0.16), mat_idx=M_CORE)

    # Swept Forward Cryo Sponson Edge Collar
    add_prism_wedge(bm, pt(-1.8, 4.65, 0.25), pt(0.3, 8.85, 0.15), 0.32, 0.24, 0.38, 0.28, M_SILVER)

    # Dramatic Fanning Glacial Ice Crystal Wings (radial cluster reaching Y = ±14.80m!)
    # Upper luminous tier (9 sharp crystal blades fanning forward-to-aft)
    upper_fan = [
        # (bx, by, bz, dx, dy, dz, length, rw, rh)
        (0.2, 8.2, 0.20, -0.52, 0.84 * s,  0.16, 4.4, 0.50, 0.28),
        (0.8, 8.4, 0.26, -0.38, 0.90 * s,  0.14, 5.2, 0.58, 0.32),
        (1.6, 8.6, 0.32, -0.20, 0.96 * s,  0.10, 6.0, 0.66, 0.36),
        (2.5, 8.7, 0.35, -0.04, 0.99 * s,  0.04, 6.4, 0.72, 0.38),
        (3.4, 8.6, 0.30,  0.16, 0.97 * s, -0.04, 6.6, 0.74, 0.38),
        (4.3, 8.4, 0.22,  0.34, 0.92 * s, -0.08, 6.0, 0.68, 0.35),
        (5.2, 8.1, 0.12,  0.52, 0.84 * s, -0.10, 5.3, 0.60, 0.32),
        (5.9, 7.8, 0.06,  0.64, 0.74 * s, -0.08, 4.6, 0.52, 0.28),
        (6.4, 7.4, 0.00,  0.76, 0.62 * s, -0.05, 3.8, 0.44, 0.24),
    ]
    for bx, by, bz, dx, dy, dz, ln, rw, rh in upper_fan:
        add_crystal_blade(
            bm, pt(bx, by, bz), (dx, dy, dz), ln, rw, rh,
            mat_body=M_ICE, mat_tip=M_ICETIP, sides=5, roll=0.25 * s
        )

    # Lower deeper glacial ice crystal tier (adds multi-layered depth seen in Front & Perspective blueprint)
    lower_fan = [
        (1.0, 8.3, -0.42, -0.22, 0.94 * s, -0.22, 5.2, 0.56, 0.30),
        (2.4, 8.4, -0.48,  0.02, 0.95 * s, -0.26, 6.2, 0.64, 0.34),
        (3.8, 8.3, -0.48,  0.25, 0.92 * s, -0.24, 5.8, 0.60, 0.32),
        (5.1, 7.9, -0.44,  0.46, 0.84 * s, -0.20, 4.8, 0.54, 0.28),
        (2.8, 8.5,  0.68,  0.08, 0.92 * s,  0.32, 3.9, 0.46, 0.26),
        (4.0, 8.3,  0.64,  0.28, 0.88 * s,  0.28, 3.6, 0.44, 0.24),
    ]
    for bx, by, bz, dx, dy, dz, ln, rw, rh in lower_fan:
        add_crystal_blade(
            bm, pt(bx, by, bz), (dx, dy, dz), ln, rw, rh,
            mat_body=M_ICEDEEP, mat_tip=M_ICE, sides=5, roll=0.6 * s
        )

    # Ventral icicle spurs under sponson & Cryo Crystal Root Armor Socket Clamp
    for k, ix in enumerate((1.2, 2.8, 4.4)):
        add_crystal_blade(
            bm, pt(ix, 7.2 + k * 0.2, -0.95), (0.05, 0.15 * s, -1.0),
            1.25 - k * 0.15, 0.22, 0.22, mat_body=M_ICE, mat_tip=M_ICETIP, sides=4
        )
    u.add_box(bm, (3.2, s * 8.65, 0.12), (4.8, 1.05, 1.05), mat_idx=M_DARK)


# ------------------------------------------------------------------
# Modular Dual Naval Turret Pod Builder (+Y or -Y)
# ------------------------------------------------------------------
def build_turret_pod_side(bm, side_sign):
    s = side_sign
    cy = s * 7.40
    cz = 1.55

    # Fore (X = +0.60) & Aft (X = +4.40) Twin-Barrel Naval Turrets per wing sponson
    turret_specs = [
        (0.60, 3.85),   # Fore Turret -> barrels reach X = -3.35
        (4.40, 3.15),   # Aft Turret
    ]
    for tx, barrel_len in turret_specs:
        # Turret base ring
        u.add_cylinder_z(bm, cz - 0.30, cz + 0.05, tx, cy, 1.25, 1.15, segments=8, mat_idx=M_DARK)
        # Armored faceted turret casemate
        casemate = [
            [(tx - 1.35, cy - 0.72, cz - 0.05), (tx - 1.35, cy + 0.72, cz - 0.05), (tx - 1.35, cy + 0.58, cz + 0.55), (tx - 1.35, cy - 0.58, cz + 0.55)],
            [(tx + 1.05, cy - 0.95, cz - 0.08), (tx + 1.05, cy + 0.95, cz - 0.08), (tx + 1.05, cy + 0.76, cz + 0.65), (tx + 1.05, cy - 0.76, cz + 0.65)],
        ]
        u.add_loft(bm, casemate, mat_idx=M_SLATE)
        u.add_box(bm, (tx - 0.1, cy, cz + 0.66), (1.6, 0.95, 0.18), mat_idx=M_SILVER)
        u.add_box(bm, (tx + 0.2, cy, cz + 0.78), (0.9, 0.26, 0.14), mat_idx=M_CORE)

        # Twin long naval cryo cannons extending -X
        x_end = tx - barrel_len
        for dy in (-0.34, 0.34):
            by = cy + dy
            b_z = cz + 0.22
            u.add_cylinder_x(bm, tx - 1.85, tx - 1.15, by, b_z, 0.20, 0.24, segments=6, mat_idx=M_TITAN)
            u.add_cylinder_x(bm, x_end, tx - 1.80, by, b_z, 0.13, 0.16, segments=6, mat_idx=M_DARK, cap_x0=True, cap_x0_mat=M_CORE)
            u.add_cylinder_x(bm, x_end - 0.08, x_end + 0.24, by, b_z, 0.18, 0.18, segments=6, mat_idx=M_SILVER, cap_x0=True, cap_x0_mat=M_COREHOT)


# ------------------------------------------------------------------
# Main Boss Builder
# ------------------------------------------------------------------
def build_boss_cryo_leviathan():
    u.reset_scene()
    mat_list = create_cryo_materials()

    # ------------------------------------------------------------------
    # 1. Hull_Main — Serrated Twin Cryo-Pincer Jaws + Ribbed Battlecruiser Spine +
    #    Tall Naval Superstructure & Stern V-Fins (Height up to +7.40, Keel -3.40)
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

    # Broad Armored Glacial Battlecruiser Main Spine (X: -4.2 -> +11.6)
    hull_profiles = [
        oct_sec(-4.2, 2.9, 4.5, 3.0, 1.95, 0.05, -1.65),
        oct_sec(-0.5, 3.6, 5.2, 3.8, 2.25, 0.10, -2.05),
        oct_sec( 4.2, 4.0, 5.6, 4.0, 2.35, 0.10, -2.15),
        oct_sec( 8.6, 3.6, 5.0, 3.6, 2.10, 0.10, -1.85),
        oct_sec(11.6, 2.6, 3.8, 2.8, 1.65, 0.08, -1.45),
    ]
    u.add_loft(bm, hull_profiles, mat_idx=M_TITAN)

    # Transverse Ribbed Frost-Silver Dorsal Armor Ridges + Shoulder Heat-Sink Grilles
    for k, rx in enumerate((-3.2, -1.6, 0.0, 1.6, 3.2)):
        w_span = 5.4 + k * 0.25
        u.add_box(bm, (rx, 0.0, 2.30 + k * 0.05), (0.85, w_span, 0.42), mat_idx=M_SLATE)
        u.add_box(bm, (rx, 0.0, 2.48 + k * 0.05), (0.42, w_span + 0.3, 0.22), mat_idx=M_SILVER)
        add_mirrored_box(bm, (rx, 2.95, 2.15 + k * 0.04), (0.52, 0.72, 0.36), mat_idx=M_DARK)
    u.add_box(bm, (-0.2, 0.0, 2.60), (6.4, 0.42, 0.24), mat_idx=M_CORE)

    # Outer Jaw Cryo Cooling Vents & Lateral Armor Ribs
    for k, rx in enumerate((-15.4, -13.6, -11.8, -9.8)):
        add_mirrored_box(bm, (rx, 4.45 + k * 0.18, 0.32 + k * 0.12), (0.85, 0.24, 0.38), mat_idx=M_CORE)
        add_mirrored_box(bm, (rx, 4.15 + k * 0.16, 0.72 + k * 0.15), (0.72, 0.85, 0.24), mat_idx=M_DARK)
    # Hanging crystal icicles under forward jaw tips (signature Concept Art detail)
    for k, rx in enumerate((-16.2, -14.0, -10.6, -7.2)):
        add_crystal_blade(bm, (rx, 3.85 + k * 0.25, -0.45 - k * 0.22), (0.05, 0.0, -1.0), 1.05, 0.18, 0.18, M_ICE, M_ICETIP, sides=4)
        add_crystal_blade(bm, (rx, -3.85 - k * 0.25, -0.45 - k * 0.22), (0.05, 0.0, -1.0), 1.05, 0.18, 0.18, M_ICE, M_ICETIP, sides=4)

    # Deep Ventral Keel + Swept Ventral Rudder Fin (reaches Z = -3.40)
    keel = [
        [(-3.6, -1.6, -1.55), (-3.6, 1.6, -1.55), (-3.6, 0.9, -2.65), (-3.6, -0.9, -2.65)],
        [( 3.2, -2.4, -1.95), ( 3.2, 2.4, -1.95), ( 3.2, 1.2, -3.10), ( 3.2, -1.2, -3.10)],
        [( 8.8, -1.8, -1.65), ( 8.8, 1.8, -1.65), ( 8.8, 0.8, -2.75), ( 8.8, -0.8, -2.75)],
    ]
    u.add_loft(bm, keel, mat_idx=M_DARK)
    v_rudder = [
        [(3.8, -0.26, -2.35), (8.2, -0.26, -2.35), (8.2, 0.26, -2.35), (3.8, 0.26, -2.35)],
        [(5.6, -0.14, -3.40), (8.8, -0.14, -3.40), (8.8, 0.14, -3.40), (5.6, 0.14, -3.40)],
    ]
    u.add_loft(bm, v_rudder, mat_idx=M_SILVER)

    # ------------------------------------------------------------------
    # Twin Massive Serrated Cryo-Pincer Prow Jaws (X: -18.20 -> -3.8)
    # Frames the exposed Caged Cryo-Core dome at (-5.20, 0.0, 0.35)!
    # ------------------------------------------------------------------
    jaw_profiles = [
        [(-18.20, 3.25,  0.34), (-18.20, 4.05,  0.24), (-18.20, 3.95, -0.34), (-18.20, 3.20, -0.28)],
        [(-14.20, 2.85,  0.76), (-14.20, 4.75,  0.58), (-14.20, 4.55, -0.78), (-14.20, 2.80, -0.68)],
        [( -9.20, 2.45,  1.28), ( -9.20, 5.25,  0.96), ( -9.20, 4.95, -1.24), ( -9.20, 2.40, -1.16)],
        [( -3.80, 2.35,  1.68), ( -3.80, 5.45,  1.25), ( -3.80, 5.15, -1.48), ( -3.80, 2.35, -1.42)],
    ]
    u.add_mirrored_loft(bm, jaw_profiles, mat_idx=M_SLATE)

    # Frost Silver armored top jaw plates & outer bevel trim
    add_mirrored_beam(bm, (-18.18, 3.65, 0.32), (-14.20, 4.10, 0.72), 0.24, 0.55, 0.14, 0.20, M_SILVER)
    add_mirrored_beam(bm, (-14.20, 4.10, 0.72), (-5.20, 4.30, 1.48), 0.55, 0.92, 0.20, 0.28, M_SILVER)
    add_mirrored_beam(bm, (-18.10, 4.05, 0.22), (-6.20, 5.35, 1.08), 0.14, 0.26, 0.16, 0.24, M_TITAN)

    # 4 Signature Serrated Inward Tooth Notches along each inner jaw face (seen in blueprint & concept art)
    for k, tx in enumerate((-13.4, -12.1, -10.8, -9.5)):
        ty = 2.45 + (3 - k) * 0.16
        tz = 0.24 + k * 0.08
        add_mirrored_box(bm, (tx, ty, tz), (0.68, 0.78, 0.72), mat_idx=M_SILVER)
        add_mirrored_box(bm, (tx, ty - 0.32, tz), (0.38, 0.22, 0.44), mat_idx=M_CORE)

    # Recessed Cryo-Accelerator Conduit Rails & Jaw Tip Muzzle Collars (at X = -18.20)
    add_mirrored_beam(bm, (-17.80, 3.35, 0.05), (-6.80, 2.28, 0.35), 0.12, 0.18, 0.16, 0.22, M_CORE)
    add_mirrored_box(bm, (-17.95, 3.65, 0.05), (0.65, 0.72, 0.62), mat_idx=M_DARK)
    add_mirrored_box(bm, (-18.22, 3.65, 0.05), (0.18, 0.46, 0.38), mat_idx=M_COREHOT)

    # Ventral jaw cryo armor ribs & small angular icicle spurs underneath jaw flank
    for k, rx in enumerate((-11.6, -8.4, -5.6)):
        add_mirrored_box(bm, (rx, 4.45 + k * 0.25, -0.78), (0.72, 0.85, 0.65), mat_idx=M_DARK)
        add_mirrored_box(bm, (rx, 4.65 + k * 0.25, -1.28), (0.32, 0.34, 0.56), mat_idx=M_ICE)

    # Jaw Base Backstop Collar framing Core Orb (-5.20, 0.0, 0.35) unobstructed
    u.add_box(bm, (-2.6, 0.0, 0.15), (2.2, 4.8, 2.65), mat_idx=M_TITAN)
    u.add_box(bm, (-4.2, 0.0, -1.55), (4.6, 4.2, 0.75), mat_idx=M_DARK)

    # ------------------------------------------------------------------
    # Tall Naval Command Superstructure + Radar Mast + Twin Stern V-Fins (up to Z = +7.40m)
    # ------------------------------------------------------------------
    # Lower Command Deck Tier (Z: 2.2 -> 3.85)
    deck1 = [
        [(2.6, -2.8, 2.20), (2.6, 2.8, 2.20), (2.6, 3.4, 1.80), (2.6, -3.4, 1.80)],
        [(3.8, -2.5, 3.85), (3.8, 2.5, 3.85), (3.8, 3.0, 2.20), (3.8, -3.0, 2.20)],
        [(9.4, -2.3, 3.70), (9.4, 2.3, 3.70), (9.4, 2.8, 2.05), (9.4, -2.8, 2.05)],
        [(10.8, -1.7, 2.75), (10.8, 1.7, 2.75), (10.8, 2.2, 1.75), (10.8, -2.2, 1.75)],
    ]
    u.add_loft(bm, deck1, mat_idx=M_SLATE)

    # Mid Command Citadel Tier (Z: 3.75 -> 5.15)
    u.add_box(bm, (6.2, 0.0, 4.40), (4.4, 3.2, 1.15), mat_idx=M_TITAN)
    u.add_box(bm, (6.0, 0.0, 5.08), (3.2, 2.4, 0.42), mat_idx=M_SILVER)
    u.add_box(bm, (3.96, 0.0, 4.35), (0.20, 2.25, 0.30), mat_idx=M_CORE)

    # Elevated Naval Conning Tower + Bridge Visor + Comms Radar Crossbar (Z: 5.15 -> 7.40!)
    u.add_box(bm, (5.8, 0.0, 5.75), (2.1, 1.55, 1.10), mat_idx=M_DARK)
    u.add_box(bm, (4.72, 0.0, 5.88), (0.22, 1.28, 0.28), mat_idx=M_COREHOT)
    u.add_box(bm, (5.9, 0.0, 6.38), (2.3, 2.90, 0.22), mat_idx=M_SILVER)  # Wide bridge radar wings
    # Tall Central Dorsal Naval Rudder Fin (swept aft up to Z = +7.40m)
    rudder = [
        [(6.4, -0.26, 6.10), (9.4, -0.26, 5.00), (9.4, 0.26, 5.00), (6.4, 0.26, 6.10)],
        [(7.6, -0.14, 7.40), (9.8, -0.14, 7.20), (9.8, 0.14, 7.20), (7.6, 0.14, 7.40)],
    ]
    u.add_loft(bm, rudder, mat_idx=M_SLATE)
    add_prism_wedge(bm, (6.4, 0.0, 6.12), (7.6, 0.0, 7.40), 0.12, 0.10, 0.12, 0.10, M_SILVER)
    # Bridge mast spires & stern superstructure radiator vents
    u.add_box(bm, (5.6, 0.0, 6.88), (0.14, 0.14, 0.95), mat_idx=M_SILVER)
    u.add_box(bm, (5.6, 0.0, 7.36), (0.16, 0.16, 0.16), mat_idx=M_COREHOT)
    add_mirrored_box(bm, (6.0, 1.15, 6.72), (0.10, 0.10, 0.72), mat_idx=M_SILVER)
    add_mirrored_box(bm, (7.4, 2.25, 3.45), (2.4, 0.36, 0.42), mat_idx=M_CORE)

    # Twin Canted Stern Stabilizer Fins (Y: ±2.4 -> ±4.9, Z: +1.6 -> +4.9)
    stern_fin = [
        [(7.2, 2.45, 2.15), (10.8, 2.45, 1.85), (10.8, 2.45, 1.40), (7.2, 2.45, 1.40)],
        [(9.0, 4.95, 4.95), (11.6, 4.95, 4.80), (11.6, 4.95, 4.35), (9.0, 4.95, 4.35)],
    ]
    u.add_mirrored_loft(bm, stern_fin, mat_idx=M_TITAN)
    add_mirrored_beam(bm, (7.2, 2.45, 2.15), (9.0, 4.95, 4.95), 0.14, 0.12, 0.14, 0.12, M_SILVER)

    u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow — Iconic Caged Spherical Cryo-Core Orb (-5.20, 0.0, 0.35)
    #    Completely open & unobstructed between the twin serrated pincer jaws!
    # ------------------------------------------------------------------
    bm_core = bmesh.new()
    core_c = Vector((-5.20, 0.00, 0.35))

    # Outer Glacial Cyan Core Orb (subdivisions=2)
    ret_orb = bmesh.ops.create_icosphere(
        bm_core, subdivisions=2, radius=2.05,
        matrix=Matrix.Translation(core_c)
    )
    orb_verts = set(ret_orb["verts"])
    for f in bm_core.faces:
        if all(v in orb_verts for v in f.verts):
            f.material_index = M_CORE

    # Forward Hot Glacial Lens Facet protruding slightly along -X
    ret_lens = bmesh.ops.create_icosphere(
        bm_core, subdivisions=1, radius=1.24,
        matrix=Matrix.Translation(core_c + Vector((-1.02, 0.0, 0.0)))
    )
    lens_verts = set(ret_lens["verts"])
    for f in bm_core.faces:
        if all(v in lens_verts for v in f.verts):
            f.material_index = M_COREHOT

    # Metallic Dark-Titanium & Frost-Silver Containment Cage Rings (matches gridded dome in concept art!)
    add_cage_ring(bm_core, core_c, radius=2.16, radial_w=0.18, thick_h=0.16, rot_euler=(0.0, math.radians(90.0), 0.0), segments=24, mat_idx=M_TITAN)
    add_cage_ring(bm_core, core_c, radius=2.18, radial_w=0.16, thick_h=0.14, rot_euler=(math.radians(90.0), 0.0, 0.0), segments=24, mat_idx=M_SILVER)
    add_cage_ring(bm_core, core_c, radius=2.18, radial_w=0.16, thick_h=0.14, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_SILVER)
    add_cage_ring(bm_core, core_c, radius=2.17, radial_w=0.14, thick_h=0.12, rot_euler=(math.radians(45.0), 0.0, 0.0), segments=16, mat_idx=M_TITAN)
    add_cage_ring(bm_core, core_c + Vector((-1.15, 0.0, 0.0)), radius=1.55, radial_w=0.20, thick_h=0.18, rot_euler=(0.0, math.radians(90.0), 0.0), segments=16, mat_idx=M_TITAN)

    # Forward Ice Crystal Nozzle Ring & Cryo Throat Vent Bar around Core Front
    add_cage_ring(bm_core, Vector((-8.25, 0.0, 0.35)), radius=1.35, radial_w=0.35, thick_h=0.32, rot_euler=(0.0, math.radians(90.0), 0.0), segments=8, mat_idx=M_ICE)

    # Core Cryo Feeder Conduits linking Core Orb -> Twin Pincer Jaws
    add_mirrored_box(bm_core, (-4.8, 1.95, 0.35), (2.8, 0.48, 0.62), mat_idx=M_CORE)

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
    # 5. Engine_Main — Twin Heavy Cylindrical Cryo Thrusters + Central Booster
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    engines = [
        # (x0, x1, y, z, r0, r1, segments)
        (8.8, 13.75,  0.00, 0.25, 1.55, 1.24, 10),  # Center Heavy Booster
        (7.8, 13.60,  4.65, 0.10, 1.82, 1.46, 10),  # Left Massive Flanking Cryo Engine
        (7.8, 13.60, -4.65, 0.10, 1.82, 1.46, 10),  # Right Massive Flanking Cryo Engine
    ]
    for x0, x1, ey, ez, r0, r1, seg in engines:
        # Outer Dark Titanium ribbed engine housing
        u.add_cylinder_x(bm_eng, x0, x1 - 0.55, ey, ez, r0, r1 * 1.06, segments=seg, mat_idx=M_TITAN, cap_x0=True, cap_x1=False)
        # Frost Silver nozzle collar band
        u.add_cylinder_x(bm_eng, x1 - 0.65, x1, ey, ez, r1 * 1.08, r1 * 0.96, segments=seg, mat_idx=M_SILVER, cap_x0=False, cap_x1=False)
        # Glowing Cyan Plasma exhaust plug + inner hot core
        u.add_cylinder_x(bm_eng, x1 - 0.45, x1 + 0.08, ey, ez, r1 * 0.80, r1 * 0.62, segments=seg, mat_idx=M_THRUST)
        u.add_cylinder_x(bm_eng, x1 - 0.05, x1 + 0.16, ey, ez, r1 * 0.42, r1 * 0.28, segments=8, mat_idx=M_COREHOT)

    # Glowing side cryo-vent strips on the twin massive flanking thruster cowls
    for ey in (4.65, -4.65):
        s_dir = 1.0 if ey > 0 else -1.0
        for k in range(3):
            u.add_box(bm_eng, (10.4 + k * 0.82, ey + s_dir * 1.62, 0.10), (0.44, 0.22, 0.82), mat_idx=M_CORE)

    u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 6. Exact 9 Standard Boss Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (-5.20, 0.00, 0.35), size=1.0)
    u.add_empty("Muzzle_Main", (-8.40, 0.00, 0.35), size=0.7)
    u.add_empty("Muzzle_Railgun_L", (-18.25, 3.65, 0.05), size=0.6)
    u.add_empty("Muzzle_Railgun_R", (-18.25, -3.65, 0.05), size=0.6)
    u.add_empty("Muzzle_Side_L", (-3.40, 7.40, 1.55), size=0.6)
    u.add_empty("Muzzle_Side_R", (-3.40, -7.40, 1.55), size=0.6)
    u.add_empty("FX_Thruster_Main", (13.90, 0.00, 0.25), size=0.7)
    u.add_empty("FX_Thruster_L", (13.75, 4.65, 0.10), size=0.7)
    u.add_empty("FX_Thruster_R", (13.75, -4.65, 0.10), size=0.7)

    # ------------------------------------------------------------------
    # 7. Apply All Transforms, Assert Budget & Dimensions, Save & Export
    # ------------------------------------------------------------------
    print("=== Boss_CryoLeviathan Build Summary ===")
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

    assert 3600 <= total_tris <= 4600, f"Boss_CryoLeviathan tris {total_tris} outside target [3600, 4600]"
    assert total_tris < 5000, f"Boss_CryoLeviathan exceeded 5,000 tris budget: {total_tris}"
    assert 30.5 <= dim_x <= 33.5, f"Length X {dim_x:.3f} outside [30.5, 33.5]"
    assert 27.5 <= dim_y <= 31.0, f"Wingspan Y {dim_y:.3f} outside [27.5, 31.0]"
    assert 10.0 <= dim_z <= 11.4, f"Height Z {dim_z:.3f} outside [10.0, 11.4]"

    blend_path = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Bosses\Boss_CryoLeviathan.blend"
    glb_path = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Bosses\Boss_CryoLeviathan.glb"
    web_glb_path = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\models\enemies\Boss_CryoLeviathan.glb"

    u.save_and_export(blend_path=blend_path, glb_path=glb_path)

    os.makedirs(os.path.dirname(web_glb_path), exist_ok=True)
    shutil.copy2(glb_path, web_glb_path)
    print(f"[COPIED WEB GLB] {web_glb_path}")


if __name__ == "__main__":
    build_boss_cryo_leviathan()
