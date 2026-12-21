"""
PROJECT NOVA — Stage 5 Final Boss: Boss_DysonCore (Concentric Multi-Ring Dyson Reactor)
Dark Obsidian + Brushed Bronze-Gold Ring Arrays + Crossed Gyroscopic Containment Rings
+ Molten Solar-White Miniature Star Core
Orientation: Faces -X (Left in 2.5D), +Z Up (Blender) -> +Y Up (glTF / Three.js / Roblox)
Target dims:
  - Length (X): 34.0m - 37.5m (~36.1m)
  - Wingspan (Y): 34.0m - 37.5m (~35.6m)
  - Height (Z): 14.0m - 16.8m (~15.6m)
Target tris: 3,800 - 4,800 tris (strictly < 5,000 tris)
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
# Material Palette (10 PBR materials, AgX-tuned Obsidian + Bronze-Gold + Solar Star Core)
# ------------------------------------------------------------------
def create_dyson_materials():
    return [
        # 0: Dark Obsidian primary armored ring hull
        u._make_bsdf_material(
            "Mat_Dyson_Obsidian", "#151820", metallic=0.78, roughness=0.36, coat=0.15
        ),
        # 1: Heavy Gunmetal structural plating
        u._make_bsdf_material(
            "Mat_Dyson_Gunmetal", "#2B303D", metallic=0.72, roughness=0.34, coat=0.18
        ),
        # 2: Dark Frame recessed ribs & weapon barrels
        u._make_bsdf_material(
            "Mat_Dyson_DarkFrame", "#0F1117", metallic=0.62, roughness=0.48
        ),
        # 3: Brushed Bronze-Gold imperial trim & armor collars
        u._make_bsdf_material(
            "Mat_Dyson_BronzeGold", "#C6933E", metallic=0.86, roughness=0.26, coat=0.22
        ),
        # 4: Bright Gold highlight bezels & emitter collars
        u._make_bsdf_material(
            "Mat_Dyson_BrightGold", "#E6B85C", metallic=0.90, roughness=0.20, coat=0.25
        ),
        # 5: Solar Deep corona magma-orange (saturated deep orange under AgX)
        u._make_bsdf_material(
            "Mat_Dyson_SolarDeep", "#D93800", metallic=0.05, roughness=0.18, coat=0.35,
            emission_hex="#FF3D00", emission_strength=1.35
        ),
        # 6: Solar Gold star core & primary ring channels (vivid molten amber-gold under AgX)
        u._make_bsdf_material(
            "Mat_Dyson_SolarGold", "#FF7800", metallic=0.04, roughness=0.12,
            emission_hex="#FF6A00", emission_strength=1.55
        ),
        # 7: Molten Star-White core flares & lens caps (warm bright gold-white center)
        u._make_bsdf_material(
            "Mat_Dyson_StarWhite", "#FFE066", metallic=0.02, roughness=0.10,
            emission_hex="#FFBA1A", emission_strength=1.75
        ),
        # 8: Arc Plasma energy conduits & sights
        u._make_bsdf_material(
            "Mat_Dyson_ArcPlasma", "#FF9E12", metallic=0.02, roughness=0.12,
            emission_hex="#FF8C00", emission_strength=1.60
        ),
        # 9: Solar Thruster plasma exhaust
        u._make_bsdf_material(
            "Mat_Dyson_ThrusterSolar", "#FF5500", metallic=0.04, roughness=0.14,
            emission_hex="#FF6600", emission_strength=1.65
        ),
    ]


(
    M_OBSIDIAN,
    M_GUNMETAL,
    M_DARK,
    M_BRONZE,
    M_GOLD,
    M_SOLARDEEP,
    M_SOLARGOLD,
    M_STARWHITE,
    M_ARCPLASMA,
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


def add_transformed_box(bm, center, size, mat_idx, rot_euler=(0.0, 0.0, 0.0)):
    u.add_box(bm, center, size, mat_idx=mat_idx, rot_euler=rot_euler)


def add_ring(bm, center, radius, radial_w, thick_h, rot_euler, segments=24, mat_idx=M_OBSIDIAN):
    """3D rectangular-section structural or emissive ring centered at `center`."""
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


def add_spike(bm, base_pos, direction, length, rw, rh, mat_body, mat_tip=None):
    """4-sided faceted corona / lance spike pointing along `direction`."""
    d = Vector(direction).normalized()
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d)
    xform = Matrix.Translation(Vector(base_pos)) @ quat.to_matrix().to_4x4()

    base = []
    mid = []
    for i in range(4):
        ang = (2.0 * math.pi * i) / 4.0 + math.pi * 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        base.append(bm.verts.new(xform @ Vector((ca * rw, sa * rh, 0.0))))
        mid.append(bm.verts.new(xform @ Vector((ca * rw * 0.65, sa * rh * 0.65, length * 0.48))))
    tip = bm.verts.new(xform @ Vector((0.0, 0.0, length)))

    for i in range(4):
        j = (i + 1) % 4
        f1 = bm.faces.new((base[i], base[j], mid[j], mid[i]))
        f1.material_index = mat_body
        f2 = bm.faces.new((mid[i], mid[j], tip))
        f2.material_index = mat_tip if mat_tip is not None else mat_body
    fcap = bm.faces.new(list(reversed(base)))
    fcap.material_index = mat_body


def add_radial_oriented_box(bm, radius, angle_rad, z, size, mat_idx):
    cx = radius * math.cos(angle_rad)
    cy = radius * math.sin(angle_rad)
    u.add_box(bm, (cx, cy, z), size, mat_idx=mat_idx, rot_euler=(0.0, 0.0, angle_rad))


# ------------------------------------------------------------------
# Modular Wing Bastion Builder (+Y or -Y) — Lateral Ring Citadel Wing + Side Emitter
# ------------------------------------------------------------------
def build_wing_side(bm, side_sign):
    s = side_sign

    def pt(x, y, z):
        return (x, s * y, z)

    def mf(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Outer Ring Lateral Wing Bastion Housing (Y: 13.8 -> 17.65, X: -4.2 -> +4.2)
    bastion = [
        mf([pt(-4.2, 13.8,  1.25), pt( 4.2, 13.8,  1.25), pt( 4.2, 13.8, -1.25), pt(-4.2, 13.8, -1.25)]),
        mf([pt(-3.2, 16.0,  0.95), pt( 3.2, 16.0,  0.95), pt( 3.2, 16.0, -0.95), pt(-3.2, 16.0, -0.95)]),
        mf([pt(-2.0, 17.6,  0.62), pt( 2.0, 17.6,  0.62), pt( 2.0, 17.6, -0.62), pt(-2.0, 17.6, -0.62)]),
    ]
    u.add_loft(bm, bastion, mat_idx=M_OBSIDIAN)

    # Dorsal & Ventral Brushed Bronze-Gold Wing Armor Plates
    u.add_box(bm, (0.0, s * 15.6, 1.10), (5.2, 2.8, 0.30), mat_idx=M_BRONZE)
    u.add_box(bm, (0.0, s * 15.6, -1.10), (5.2, 2.8, 0.30), mat_idx=M_BRONZE)
    u.add_box(bm, (0.2, s * 16.9, 0.00), (2.8, 1.4, 1.10), mat_idx=M_GUNMETAL)

    # Upper & Lower Twin Swept Solar Radiator Fins
    for sz in (-1.0, 1.0):
        u.add_box(bm, (-0.4, s * 15.8, sz * 1.48), (3.8, 1.6, 0.22), mat_idx=M_DARK, rot_euler=(s * sz * 0.26, 0.0, 0.0))
        u.add_box(bm, (-0.4, s * 16.0, sz * 1.62), (3.2, 0.35, 0.14), mat_idx=M_ARCPLASMA, rot_euler=(s * sz * 0.26, 0.0, 0.0))

    # Lateral Solar Plasma Pod Cannon pointing -X (aligned to Muzzle_Side_L/R at (-2.20, ±17.60, 0.25))
    u.add_box(bm, (-0.4, s * 17.55, 0.25), (3.4, 0.68, 0.56), mat_idx=M_DARK)
    u.add_box(bm, (-1.95, s * 17.55, 0.25), (0.55, 0.78, 0.64), mat_idx=M_GOLD)
    u.add_box(bm, (-2.24, s * 17.55, 0.25), (0.14, 0.44, 0.38), mat_idx=M_STARWHITE)

    # Trailing Lateral Stabilizer Fin tip
    add_prism_wedge(bm, pt(1.4, 16.8, 0.0), pt(4.6, 17.75, 0.0), 0.22, 0.10, 0.46, 0.16, M_BRONZE)


# ------------------------------------------------------------------
# Modular Forward Solar Railgun Turret Pod (+Y or -Y)
# ------------------------------------------------------------------
def build_turret_pod_side(bm, side_sign):
    s = side_sign
    tx = -10.80
    ty = s * 10.20
    tz = 1.25

    # Heavy Turret Base Pedestal mounted on forward diagonal arm (135° / 225°)
    u.add_cylinder_z(bm, tz - 0.55, tz + 0.05, tx, ty, 1.75, 1.55, segments=8, mat_idx=M_DARK)
    u.add_cylinder_z(bm, tz + 0.05, tz + 0.35, tx, ty, 1.52, 1.40, segments=8, mat_idx=M_BRONZE)

    # Armored Multi-Bevel Turret Casemate
    casemate = [
        [(tx - 1.95, ty - 1.05, tz + 0.25), (tx - 1.95, ty + 1.05, tz + 0.25), (tx - 1.95, ty + 0.85, tz + 1.15), (tx - 1.95, ty - 0.85, tz + 1.15)],
        [(tx + 1.65, ty - 1.32, tz + 0.20), (tx + 1.65, ty + 1.32, tz + 0.20), (tx + 1.65, ty + 1.05, tz + 1.32), (tx + 1.65, ty - 1.05, tz + 1.32)],
    ]
    u.add_loft(bm, casemate, mat_idx=M_GUNMETAL)

    # Bronze roof crown & glowing solar targeting visor
    u.add_box(bm, (tx - 0.10, ty, tz + 1.28), (2.40, 1.36, 0.24), mat_idx=M_BRONZE)
    u.add_box(bm, (tx - 0.35, ty, tz + 1.44), (1.45, 0.38, 0.14), mat_idx=M_SOLARGOLD)

    # Twin Long Forward Solar Accelerator Railgun Barrels extending -X to X = -17.38
    x_tip = -17.38
    for dy in (-0.42, 0.42):
        by = ty + dy
        bz = tz + 0.20  # Z = 1.45
        u.add_cylinder_x(bm, tx - 2.95, tx - 1.75, by, bz, 0.28, 0.34, segments=6, mat_idx=M_OBSIDIAN)
        u.add_cylinder_x(bm, x_tip + 0.30, tx - 2.90, by, bz, 0.18, 0.22, segments=6, mat_idx=M_DARK)
        u.add_cylinder_x(bm, x_tip, x_tip + 0.38, by, bz, 0.24, 0.24, segments=6, mat_idx=M_GOLD, cap_x0=True, cap_x0_mat=M_STARWHITE)

    # Center glowing solar conduit strip between twin barrels
    u.add_box(bm, ((tx - 2.0 + x_tip) * 0.5, ty, tz + 0.20), (4.6, 0.24, 0.16), mat_idx=M_ARCPLASMA)


# ------------------------------------------------------------------
# Main Boss Builder
# ------------------------------------------------------------------
def build_boss_dyson_core():
    u.reset_scene()
    mat_list = create_dyson_materials()

    # ------------------------------------------------------------------
    # 1. Hull_Main — Outer Fortress Ring Array + 4 Diagonal Bastion Arms +
    #    Crossed Structural Gyro Ring Frames + Forward Solar Beam Aperture
    # ------------------------------------------------------------------
    bm = bmesh.new()

    # Outer Primary Ring Array (XY plane, R = 14.80m, outer R = 16.20m)
    add_ring(bm, (0.0, 0.0, 0.0), radius=14.80, radial_w=2.80, thick_h=1.90, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_OBSIDIAN)
    # Brushed Bronze-Gold upper & lower armored ring crowns
    add_ring(bm, (0.0, 0.0, 1.04), radius=14.80, radial_w=2.10, thick_h=0.24, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_BRONZE)
    add_ring(bm, (0.0, 0.0, -1.04), radius=14.80, radial_w=2.10, thick_h=0.24, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_BRONZE)
    # Outer Rim recessed glowing Solar-Gold power conduit band
    add_ring(bm, (0.0, 0.0, 0.0), radius=16.26, radial_w=0.24, thick_h=0.42, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_SOLARGOLD)

    # Outer Structural Frames of the 2 Crossed Tilted Gyroscopic Containment Rings
    # Sweeps dramatically above/below outer fortress ring (reaches Z = ±7.80m for Front/Side/3/4 silhouette)
    gyro_a_rot = (math.radians(60.0), 0.0, math.radians(22.0))
    gyro_b_rot = (math.radians(-62.0), 0.0, math.radians(-68.0))
    add_ring(bm, (0.0, 0.0, 0.0), radius=8.55, radial_w=0.92, thick_h=0.72, rot_euler=gyro_a_rot, segments=20, mat_idx=M_OBSIDIAN)
    add_ring(bm, (0.0, 0.0, 0.0), radius=8.98, radial_w=0.26, thick_h=0.42, rot_euler=gyro_a_rot, segments=20, mat_idx=M_BRONZE)

    add_ring(bm, (0.0, 0.0, 0.0), radius=7.65, radial_w=0.86, thick_h=0.68, rot_euler=gyro_b_rot, segments=20, mat_idx=M_GUNMETAL)
    add_ring(bm, (0.0, 0.0, 0.0), radius=8.08, radial_w=0.24, thick_h=0.40, rot_euler=gyro_b_rot, segments=20, mat_idx=M_GOLD)

    # Inner Equatorial Containment Ring Structural Collar (R = 10.20m)
    add_ring(bm, (0.0, 0.0, 0.0), radius=10.20, radial_w=1.25, thick_h=1.05, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_GUNMETAL)

    # 4 Iconic Diagonal Armored Bastion Arms (45°, 135°, 225°, 315°) linking Inner & Outer Rings + sweeping outward
    for deg in (45.0, 135.0, 225.0, 315.0):
        ang = math.radians(deg)
        ca, sa = math.cos(ang), math.sin(ang)

        # Heavy bridging bastion arm (R = 9.4 -> 17.2)
        add_radial_oriented_box(bm, 13.30, ang, 0.0, (7.80, 2.35, 1.55), M_GUNMETAL)
        # Bronze-Gold dorsal & ventral bastion armor spine
        add_radial_oriented_box(bm, 13.80, ang, 0.88, (6.40, 1.55, 0.28), M_BRONZE)
        add_radial_oriented_box(bm, 13.80, ang, -0.88, (6.40, 1.55, 0.28), M_BRONZE)
        # Inner Ring Clamp Socket Collar (anchors plasma conduit arc)
        add_radial_oriented_box(bm, 9.55, ang, 0.0, (1.65, 2.65, 1.95), M_DARK)
        # Outer sharp twin lance prongs extending to R ≈ 18.0m
        p_base = Vector((15.8 * ca, 15.8 * sa, 0.0))
        p_tip = Vector((18.15 * ca, 18.15 * sa, 0.0))
        perp = Vector((-sa, ca, 0.0)) * 0.72
        add_prism_wedge(bm, p_base + perp, p_tip + perp * 0.35, 0.32, 0.10, 0.42, 0.14, M_BRONZE)
        add_prism_wedge(bm, p_base - perp, p_tip - perp * 0.35, 0.32, 0.10, 0.42, 0.14, M_BRONZE)

    # Perimeter Armored Bulkhead Ribs & Radial Point-Defense Barrels (at 22.5°, 67.5°, 112.5°, 157.5°, 202.5°, 247.5°, 292.5°, 337.5°)
    for i in range(8):
        ang = math.radians(22.5 + i * 45.0)
        add_radial_oriented_box(bm, 14.80, ang, 0.0, (3.25, 0.85, 2.20), M_DARK)
        add_radial_oriented_box(bm, 16.55, ang, 0.0, (1.35, 0.36, 0.36), M_BRONZE)

    # Forward -X Solar Singularity Beam Aperture Fortress Prow (X = -13.6 -> -17.85, Y = 0, Z = 0)
    u.add_box(bm, (-15.10, 0.0, 0.0), (3.4, 3.6, 2.45), mat_idx=M_OBSIDIAN)
    # Upper & lower bronze-gold armored jaws framing Muzzle_Main
    u.add_box(bm, (-16.15, 0.0, 1.08), (2.8, 2.35, 0.42), mat_idx=M_BRONZE, rot_euler=(0.0, 0.14, 0.0))
    u.add_box(bm, (-16.15, 0.0, -1.08), (2.8, 2.35, 0.42), mat_idx=M_BRONZE, rot_euler=(0.0, -0.14, 0.0))
    # Forward octagonal Gold Emitter Nozzle Collar + Molten White-Gold Lens
    u.add_cylinder_x(bm, -17.80, -16.65, 0.0, 0.0, 1.02, 1.24, segments=8, mat_idx=M_GOLD, cap_x0=True, cap_x0_mat=M_STARWHITE)
    # Rear +X Spine Hub Anchor (bridges outer ring to central thruster)
    u.add_box(bm, (14.40, 0.0, 0.0), (2.6, 3.8, 2.35), mat_idx=M_DARK)

    u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow — Miniature Star Core (0,0,0) + Solar Corona + Inner Glowing
    #    Containment Channels + 4 Diagonal Solar Plasma Conduit Arcs
    # ------------------------------------------------------------------
    bm_core = bmesh.new()
    star_c = Vector((0.0, 0.0, 0.0))

    # Molten Solar-Gold Miniature Star Core (subdivisions=2 -> 320 tris)
    ret_star = bmesh.ops.create_icosphere(
        bm_core, subdivisions=2, radius=3.55,
        matrix=Matrix.Translation(star_c)
    )
    star_verts = set(ret_star["verts"])
    for f in bm_core.faces:
        if all(v in star_verts for v in f.verts):
            f.material_index = M_SOLARGOLD

    # Intersecting Solar-White Plasma Flare Shell (subdivisions=1 rotated -> 80 tris)
    ret_hot = bmesh.ops.create_icosphere(
        bm_core, subdivisions=1, radius=3.68,
        matrix=Matrix.Translation(star_c) @ _euler_matrix((0.42, 0.55, 0.30))
    )
    hot_verts = set(ret_hot["verts"])
    for f in bm_core.faces:
        if all(v in hot_verts for v in f.verts):
            f.material_index = M_STARWHITE

    # 12 Faceted Solar Corona Eruption Spikes radiating from Star Core
    corona_dirs = [
        ( 1,  0,  0), (-1,  0,  0), ( 0,  1,  0), ( 0, -1,  0),
        ( 0,  0,  1), ( 0,  0, -1), ( 1,  1,  1), (-1,  1,  1),
        ( 1, -1,  1), (-1, -1,  1), ( 1,  1, -1), (-1, -1, -1),
    ]
    for idx, d in enumerate(corona_dirs):
        dv = Vector(d).normalized()
        add_spike(
            bm_core,
            dv * 3.15,
            dv,
            length=1.65 if idx < 6 else 1.35,
            rw=0.52,
            rh=0.52,
            mat_body=M_SOLARDEEP,
            mat_tip=M_STARWHITE,
        )

    # Inner Glowing Energy Channels lining Equatorial & Crossed Gyro Rings
    add_ring(bm_core, (0.0, 0.0, 0.0), radius=9.48, radial_w=0.28, thick_h=0.44, rot_euler=(0.0, 0.0, 0.0), segments=24, mat_idx=M_SOLARGOLD)
    add_ring(bm_core, (0.0, 0.0, 0.0), radius=8.00, radial_w=0.22, thick_h=0.34, rot_euler=gyro_a_rot, segments=20, mat_idx=M_ARCPLASMA)
    add_ring(bm_core, (0.0, 0.0, 0.0), radius=7.14, radial_w=0.20, thick_h=0.32, rot_euler=gyro_b_rot, segments=20, mat_idx=M_STARWHITE)

    # 4 Diagonal Solar Plasma Conduit Arcs connecting Star Core (R=3.5) -> Bastion Clamps (R=9.4)
    for deg in (45.0, 135.0, 225.0, 315.0):
        ang = math.radians(deg)
        add_radial_oriented_box(bm_core, 6.45, ang, 0.0, (5.90, 0.34, 0.34), M_ARCPLASMA)
        add_radial_oriented_box(bm_core, 6.45, ang, 0.0, (5.60, 0.16, 0.52), M_STARWHITE)

    # Forward -X Solar Beam Feeder Conduit linking Inner Ring -> Muzzle_Main Aperture
    u.add_box(bm_core, (-12.2, 0.0, 0.0), (5.2, 0.56, 0.56), mat_idx=M_SOLARGOLD)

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
    # 5. Engine_Main — Central Massive Solar-Ion Thruster + Twin Flanking Thrusters
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    engines = [
        # (x0, x1, y, z, r0, r1, segments)
        (14.50, 18.25,   0.00, 0.00, 2.05, 1.62, 10),  # Central Massive Reactor Thruster
        (11.30, 14.70,  10.80, 0.00, 1.68, 1.32, 10),  # Left Flanking Bastion Thruster
        (11.30, 14.70, -10.80, 0.00, 1.68, 1.32, 10),  # Right Flanking Bastion Thruster
    ]
    for x0, x1, ey, ez, r0, r1, seg in engines:
        u.add_cylinder_x(bm_eng, x0, x1 - 0.55, ey, ez, r0, r1 * 1.06, segments=seg, mat_idx=M_OBSIDIAN, cap_x0=True, cap_x1=False)
        u.add_cylinder_x(bm_eng, x1 - 0.65, x1, ey, ez, r1 * 1.08, r1 * 0.96, segments=seg, mat_idx=M_BRONZE, cap_x0=False, cap_x1=False)
        u.add_cylinder_x(bm_eng, x1 - 0.45, x1 + 0.08, ey, ez, r1 * 0.80, r1 * 0.62, segments=seg, mat_idx=M_THRUST)
        u.add_cylinder_x(bm_eng, x1 - 0.04, x1 + 0.16, ey, ez, r1 * 0.42, r1 * 0.28, segments=8, mat_idx=M_STARWHITE)

    # Glowing side solar exhaust vents on flanking thruster housings
    for ey in (10.80, -10.80):
        s_dir = 1.0 if ey > 0 else -1.0
        for k in range(3):
            u.add_box(bm_eng, (12.2 + k * 0.72, ey + s_dir * 1.48, 0.0), (0.38, 0.20, 0.76), mat_idx=M_SOLARGOLD)

    u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 6. Exact 9 Standard Boss Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (0.00, 0.00, 0.00), size=1.2)
    u.add_empty("Muzzle_Main", (-17.85, 0.00, 0.00), size=0.8)
    u.add_empty("Muzzle_Railgun_L", (-17.40, 10.20, 1.45), size=0.65)
    u.add_empty("Muzzle_Railgun_R", (-17.40, -10.20, 1.45), size=0.65)
    u.add_empty("Muzzle_Side_L", (-2.26, 17.55, 0.25), size=0.65)
    u.add_empty("Muzzle_Side_R", (-2.26, -17.55, 0.25), size=0.65)
    u.add_empty("FX_Thruster_Main", (18.40, 0.00, 0.00), size=0.8)
    u.add_empty("FX_Thruster_L", (14.85, 10.80, 0.00), size=0.7)
    u.add_empty("FX_Thruster_R", (14.85, -10.80, 0.00), size=0.7)

    # ------------------------------------------------------------------
    # 7. Apply All Transforms, Assert Budget & Dimensions, Save & Export
    # ------------------------------------------------------------------
    print("=== Boss_DysonCore Build Summary ===")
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

    assert 3600 <= total_tris <= 4950, f"Boss_DysonCore tris {total_tris} outside target [3600, 4950]"
    assert total_tris < 5000, f"Boss_DysonCore exceeded 5,000 tris budget: {total_tris}"
    assert 33.5 <= dim_x <= 38.0, f"Length X {dim_x:.3f} outside [33.5, 38.0]"
    assert 33.5 <= dim_y <= 38.0, f"Wingspan Y {dim_y:.3f} outside [33.5, 38.0]"
    assert 13.5 <= dim_z <= 17.5, f"Height Z {dim_z:.3f} outside [13.5, 17.5]"

    blend_path = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Bosses\Boss_DysonCore.blend"
    glb_path = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Bosses\Boss_DysonCore.glb"
    web_glb_path = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\models\enemies\Boss_DysonCore.glb"

    u.save_and_export(blend_path=blend_path, glb_path=glb_path)

    os.makedirs(os.path.dirname(web_glb_path), exist_ok=True)
    shutil.copy2(glb_path, web_glb_path)
    print(f"[COPIED WEB GLB] {web_glb_path}")


if __name__ == "__main__":
    build_boss_dyson_core()
