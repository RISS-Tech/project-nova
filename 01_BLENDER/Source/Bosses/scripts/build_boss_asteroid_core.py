"""
PROJECT NOVA — Stage 2 Boss: Boss_AsteroidCore (Asteroid Dreadnought)
Industrial Armored Fortress + Basalt Ore Plating + Violet Reactor Core
Orientation: Faces -X (Left), +Z Up (Blender) -> +Y Up (glTF / Three.js / Roblox)
Target dims (~1.1x-1.2x Boss_VoidHarbinger): ~24.8m (X) x 29.6m (Y) x 8.4m (Z)
Target tris: 2,500 - 4,500 tris (budget < 5,000 tris)
"""

import math
import os
import random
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
# Material Palette (10 PBR materials tuned for Stage 2 Asteroid Belt)
# ------------------------------------------------------------------
def create_asteroid_boss_materials():
    mats = {
        "titanium": u._make_bsdf_material(
            "Mat_Dread_Titanium", "#222630", metallic=0.74, roughness=0.36, coat=0.15
        ),
        "steel": u._make_bsdf_material(
            "Mat_Dread_Steel", "#414959", metallic=0.72, roughness=0.32, coat=0.18
        ),
        "dark_frame": u._make_bsdf_material(
            "Mat_Dread_DarkFrame", "#14171F", metallic=0.62, roughness=0.46
        ),
        "ind_orange": u._make_bsdf_material(
            "Mat_Industrial_Orange", "#E86800", metallic=0.26, roughness=0.30, coat=0.20
        ),
        "ind_gold": u._make_bsdf_material(
            "Mat_Industrial_Gold", "#F5A000", metallic=0.34, roughness=0.28, coat=0.22
        ),
        "basalt": u._make_bsdf_material(
            "Mat_Basalt_Rock", "#3D3632", metallic=0.05, roughness=0.92
        ),
        "basalt_ore": u._make_bsdf_material(
            "Mat_Basalt_Ore", "#292422", metallic=0.08, roughness=0.88
        ),
        # AgX-safe emission strengths so colors stay richly saturated in EEVEE & WebGL
        "core_violet": u._make_bsdf_material(
            "Mat_Core_Violet", "#8E1FFF", metallic=0.05, roughness=0.14,
            emission_hex="#B42EFF", emission_strength=1.9
        ),
        "core_pink": u._make_bsdf_material(
            "Mat_Core_HotPink", "#FF2ED8", metallic=0.02, roughness=0.10,
            emission_hex="#E032FF", emission_strength=2.3
        ),
        "thruster_orange": u._make_bsdf_material(
            "Mat_Thruster_Orange", "#FF3B00", metallic=0.05, roughness=0.14,
            emission_hex="#FF4800", emission_strength=2.4
        ),
    }
    return mats


# ------------------------------------------------------------------
# Custom Geometry Helpers
# ------------------------------------------------------------------
def _euler_matrix(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


def add_rock_slab(bm, center, scale_xyz, mat_idx, seed=0, rot_euler=(0.0, 0.0, 0.0), jitter=0.22):
    """Low-poly faceted basalt rock boulder/plate (80 tris, flat-shaded)."""
    rng = random.Random(seed)
    ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    verts = ret["verts"]
    for v in verts:
        # Deterministic angular crag displacement
        nx = v.co.x * (1.0 + rng.uniform(-jitter, jitter))
        ny = v.co.y * (1.0 + rng.uniform(-jitter, jitter))
        nz = v.co.z * (1.0 + rng.uniform(-jitter, jitter))
        # Slight planar flattening on top/bottom so rock reads like armor plating
        if abs(nz) > 0.72:
            nz *= 0.80
        v.co = Vector((nx * scale_xyz[0], ny * scale_xyz[1], nz * scale_xyz[2]))

    mat = Matrix.Translation(Vector(center))
    if any(rot_euler):
        mat = mat @ _euler_matrix(rot_euler)
    bmesh.ops.transform(bm, matrix=mat, verts=verts)

    vert_set = set(verts)
    for f in bm.faces:
        if all(v in vert_set for v in f.verts):
            f.material_index = mat_idx


def add_rock_wedge(bm, center, scale_xyz, mat_idx, seed=0, rot_euler=(0.0, 0.0, 0.0), jitter=0.18):
    """Ultra-light faceted rock chunk (12 tris, based on jittered cube/bevel-free block)."""
    rng = random.Random(seed)
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    for v in verts:
        v.co = Vector((
            v.co.x * scale_xyz[0] * (1.0 + rng.uniform(-jitter, jitter)),
            v.co.y * scale_xyz[1] * (1.0 + rng.uniform(-jitter, jitter)),
            v.co.z * scale_xyz[2] * (1.0 + rng.uniform(-jitter, jitter)),
        ))
    mat = Matrix.Translation(Vector(center))
    if any(rot_euler):
        mat = mat @ _euler_matrix(rot_euler)
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    vert_set = set(verts)
    for f in bm.faces:
        if all(v in vert_set for v in f.verts):
            f.material_index = mat_idx


def add_crystal_shard(bm, base_pos, direction, length, radius, mat_idx, sides=6, roll=0.0):
    """Pointed faceted reactor crystal shard oriented along direction."""
    d = Vector(direction).normalized()
    up_ref = Vector((0.0, 0.0, 1.0)) if abs(d.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(d)
    xform = Matrix.Translation(Vector(base_pos)) @ quat.to_matrix().to_4x4() @ Matrix.Rotation(roll, 4, "Z")

    base_ring = []
    mid_ring = []
    for i in range(sides):
        ang = (2.0 * math.pi * i) / sides
        cx, cy = math.cos(ang), math.sin(ang)
        r_var = radius * (1.08 if i % 2 == 0 else 0.88)
        base_ring.append(bm.verts.new(xform @ Vector((r_var * 0.72 * cx, r_var * 0.72 * cy, -length * 0.12))))
        mid_ring.append(bm.verts.new(xform @ Vector((r_var * cx, r_var * cy, length * 0.52))))

    tip = bm.verts.new(xform @ Vector((0.0, 0.0, length)))

    for i in range(sides):
        j = (i + 1) % sides
        f1 = bm.faces.new((base_ring[i], base_ring[j], mid_ring[j], mid_ring[i]))
        f1.material_index = mat_idx
        f2 = bm.faces.new((mid_ring[i], mid_ring[j], tip))
        f2.material_index = mat_idx

    fcap = bm.faces.new(list(reversed(base_ring)))
    fcap.material_index = mat_idx


def add_cylinder_x_ring(bm, x0, x1, y, z, r_outer, r_inner, segments=8, mat_idx=0):
    """Hollow industrial collar/nozzle ring aligned along X axis."""
    o0, o1, i0, i1 = [], [], [], []
    for k in range(segments):
        ang = (2.0 * math.pi * k) / segments + (math.pi / segments)
        cy, cz = math.cos(ang), math.sin(ang)
        o0.append(bm.verts.new((x0, y + r_outer * cy, z + r_outer * cz)))
        o1.append(bm.verts.new((x1, y + r_outer * cy, z + r_outer * cz)))
        i0.append(bm.verts.new((x0, y + r_inner * cy, z + r_inner * cz)))
        i1.append(bm.verts.new((x1, y + r_inner * cy, z + r_inner * cz)))

    for k in range(segments):
        m = (k + 1) % segments
        for quad in (
            (o0[k], o1[k], o1[m], o0[m]),
            (i0[m], i1[m], i1[k], i0[k]),
            (o0[k], o0[m], i0[m], i0[k]),
            (o1[m], o1[k], i1[k], i1[m]),
        ):
            f = bm.faces.new(quad)
            f.material_index = mat_idx


def add_mirrored_box(bm, center, size, mat_idx, rot_euler=(0.0, 0.0, 0.0)):
    cx, cy, cz = center
    rx, ry, rz = rot_euler
    u.add_box(bm, (cx, cy, cz), size, mat_idx=mat_idx, rot_euler=(rx, ry, rz))
    u.add_box(bm, (cx, -cy, cz), size, mat_idx=mat_idx, rot_euler=(-rx, ry, -rz))


# ------------------------------------------------------------------
# Modular Wing Builder (+Y or -Y)
# ------------------------------------------------------------------
def build_wing_side(bm, side_sign, idx):
    (
        M_TITAN, M_STEEL, M_DARK, M_ORANGE, M_GOLD,
        M_ROCK, M_ORE, M_VIOLET, M_PINK, M_THRUST
    ) = idx
    s = side_sign

    def pt(x, y, z):
        return (x, s * y, z)

    def mf(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Thick boxy industrial fortress wing bastion (Y: 4.8 -> 14.3)
    wing_core = [
        mf([pt(-4.2,  4.8,  1.45), pt( 6.6,  4.8,  1.50), pt( 6.6,  4.8, -1.35), pt(-4.2,  4.8, -1.30)]),
        mf([pt(-3.6,  9.6,  1.20), pt( 6.2,  9.6,  1.28), pt( 6.2,  9.6, -1.18), pt(-3.6,  9.6, -1.10)]),
        mf([pt(-2.2, 13.8,  0.88), pt( 5.4, 13.8,  0.96), pt( 5.4, 13.8, -0.95), pt(-2.2, 13.8, -0.88)]),
    ]
    u.add_loft(bm, wing_core, mat_idx=M_TITAN)

    # Raised armored steel deck bulkhead plate on wing
    u.add_box(bm, (1.4, s * 8.4, 1.48), (7.6, 5.2, 0.56), mat_idx=M_STEEL)
    u.add_box(bm, (1.6, s * 8.4, -1.28), (7.0, 5.0, 0.44), mat_idx=M_DARK)

    # Industrial Yellow-Orange hazard trim bars (leading + mid ribs + outer clamp)
    u.add_box(bm, (-3.45, s * 9.3, 1.24), (0.95, 6.2, 0.48), mat_idx=M_ORANGE)
    u.add_box(bm, ( 3.90, s * 9.3, 1.42), (0.72, 6.8, 0.44), mat_idx=M_GOLD)
    u.add_box(bm, ( 0.80, s * 12.6, 1.05), (5.4, 0.65, 0.42), mat_idx=M_ORANGE)

    # Recessed Violet energy conduit bar feeding outboard missile/ore bay
    u.add_box(bm, (-0.30, s * 8.9, 1.72), (0.55, 6.8, 0.22), mat_idx=M_VIOLET)
    u.add_box(bm, (-0.30, s * 8.9, 1.80), (0.24, 6.2, 0.14), mat_idx=M_PINK)

    # Craggy Basalt rock cladding slabs fused onto the wing bastion (clear of violet conduit at X=-0.30)
    add_rock_slab(
        bm, (2.45, s * 10.6, 1.38), (2.35, 2.05, 0.86),
        mat_idx=M_ROCK, seed=101 if s > 0 else 201, rot_euler=(0.12 * s, -0.08, 0.25 * s), jitter=0.22
    )
    add_rock_wedge(
        bm, (3.4, s * 11.4, -1.02), (3.8, 2.9, 1.25),
        mat_idx=M_ORE, seed=102 if s > 0 else 202, rot_euler=(-0.10 * s, 0.12, -0.18 * s)
    )
    add_rock_wedge(
        bm, (-1.8, s * 12.6, -0.58), (2.6, 2.0, 1.15),
        mat_idx=M_ROCK, seed=103 if s > 0 else 203, rot_euler=(0.08 * s, 0.14, 0.30 * s)
    )

    # Outboard Side Missile / Asteroid Shrapnel Launcher Bay (Y = ±11.6, muzzle near X=-6.90)
    u.add_box(bm, (-2.8, s * 11.60, -0.25), (6.6, 2.55, 1.95), mat_idx=M_DARK)
    u.add_box(bm, (-3.4, s * 11.60,  0.65), (5.0, 2.20, 0.42), mat_idx=M_STEEL)
    u.add_box(bm, (-5.75, s * 11.60, 0.78), (0.85, 2.35, 0.36), mat_idx=M_GOLD)
    # 3 recessed launcher tubes facing -X
    for dy, dz in ((-0.68, 0.15), (0.0, -0.28), (0.68, 0.15)):
        u.add_cylinder_x(bm, -6.78, -5.65, s * 11.60 + dy, -0.25 + dz, 0.30, 0.34, segments=6, mat_idx=M_STEEL, cap_x0=True, cap_x0_mat=M_VIOLET)

    # Vertical canted Wingtip Blast Shield (reaches Y = ±14.8m!)
    u.add_box(bm, (1.6, s * 14.35, 0.08), (7.6, 0.88, 2.85), mat_idx=M_TITAN, rot_euler=(math.radians(8.0 * s), 0.0, 0.0))
    u.add_box(bm, (1.2, s * 14.58, 0.28), (6.4, 0.46, 0.72), mat_idx=M_ORANGE, rot_euler=(math.radians(8.0 * s), 0.0, 0.0))
    u.add_box(bm, (1.6, s * 14.42, 1.48), (5.8, 0.62, 0.42), mat_idx=M_STEEL, rot_euler=(math.radians(8.0 * s), 0.0, 0.0))
    # Forward sensor ram prong on wingtip
    u.add_box(bm, (-3.6, s * 14.15, -0.05), (3.4, 0.62, 0.92), mat_idx=M_STEEL)
    u.add_box(bm, (-5.4, s * 14.15, -0.05), (0.38, 0.44, 0.56), mat_idx=M_VIOLET)

    # Trailing-edge industrial radiator vent glow pods
    for k in range(2):
        fy = 8.4 + k * 2.55
        u.add_box(bm, (6.45, s * fy, 0.05), (1.35, 1.45, 1.32), mat_idx=M_DARK)
        u.add_box(bm, (7.05, s * fy, 0.05), (0.28, 1.12, 0.94), mat_idx=M_THRUST)


# ------------------------------------------------------------------
# Modular Heavy Flak Turret Pod Builder (+Y or -Y)
# ------------------------------------------------------------------
def build_turret_pod_side(bm, side_sign, idx):
    (
        M_TITAN, M_STEEL, M_DARK, M_ORANGE, M_GOLD,
        M_ROCK, M_ORE, M_VIOLET, M_PINK, M_THRUST
    ) = idx
    s = side_sign
    cy = s * 6.40
    cz = 0.45

    # Armored Turret Casemate & Shoulder Mount
    u.add_box(bm, (-3.5, cy, cz + 0.05), (6.4, 3.05, 2.35), mat_idx=M_TITAN)
    u.add_box(bm, (-3.2, cy, cz + 1.18), (5.2, 2.45, 0.58), mat_idx=M_STEEL)
    u.add_box(bm, (-5.4, cy, cz + 1.05), (1.25, 2.75, 0.48), mat_idx=M_ORANGE)
    # Side recoil damper cylinders
    for dy in (-1.52, 1.52):
        u.add_cylinder_x(bm, -6.2, -1.6, cy + dy, cz + 0.0, 0.36, 0.36, segments=6, mat_idx=M_DARK)
        u.add_cylinder_x(bm, -6.4, -6.0, cy + dy, cz + 0.0, 0.42, 0.42, segments=6, mat_idx=M_GOLD)

    # Twin Massive Heavy Flak Barrels extending to X = -12.35
    for dy in (-0.72, 0.72):
        by = cy + dy
        # Base jacket
        u.add_cylinder_x(bm, -8.8, -6.2, by, cz, 0.56, 0.64, segments=8, mat_idx=M_STEEL)
        # Main heavy barrel
        u.add_cylinder_x(bm, -12.20, -8.7, by, cz, 0.38, 0.44, segments=8, mat_idx=M_DARK)
        # Perforated muzzle brake collar
        u.add_cylinder_x(bm, -12.35, -11.45, by, cz, 0.48, 0.48, segments=8, mat_idx=M_STEEL, cap_x0=True, cap_x0_mat=M_VIOLET)
        # Industrial orange barrel stripe ring
        u.add_cylinder_x(bm, -10.35, -9.85, by, cz, 0.46, 0.46, segments=8, mat_idx=M_ORANGE)
        # Glowing violet inner plasma core tip
        u.add_cylinder_x(bm, -12.38, -12.18, by, cz, 0.24, 0.24, segments=6, mat_idx=M_PINK)

    # Top glowing capacitor fin
    u.add_box(bm, (-3.9, cy, cz + 1.54), (3.1, 0.65, 0.28), mat_idx=M_VIOLET)


# ------------------------------------------------------------------
# Main Boss Builder
# ------------------------------------------------------------------
def build_boss_asteroid_core():
    u.reset_scene()
    mats = create_asteroid_boss_materials()
    mat_list = [
        mats["titanium"],         # 0
        mats["steel"],            # 1
        mats["dark_frame"],       # 2
        mats["ind_orange"],       # 3
        mats["ind_gold"],         # 4
        mats["basalt"],           # 5
        mats["basalt_ore"],       # 6
        mats["core_violet"],      # 7
        mats["core_pink"],        # 8
        mats["thruster_orange"],  # 9
    ]
    idx = tuple(range(10))
    (
        M_TITAN, M_STEEL, M_DARK, M_ORANGE, M_GOLD,
        M_ROCK, M_ORE, M_VIOLET, M_PINK, M_THRUST
    ) = idx

    # ------------------------------------------------------------------
    # 1. Hull_Main — Octagonal Armored Fortress + Siege Bumper Jaws +
    #    Rear Bridge Citadel + Basalt Ore Plates + Central Laser Collar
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

    # Broad heavy octagonal fortress main body (X: -4.8 -> +9.6)
    hull_profiles = [
        oct_sec(-4.8, 3.2, 4.8, 3.6,  2.25,  0.15, -2.10),
        oct_sec(-1.8, 4.6, 6.0, 4.8,  2.85,  0.20, -2.65),
        oct_sec( 2.4, 4.8, 6.2, 5.0,  2.95,  0.20, -2.75),
        oct_sec( 6.8, 4.4, 5.8, 4.6,  2.75,  0.20, -2.55),
        oct_sec( 9.6, 3.4, 4.8, 3.6,  2.15,  0.15, -2.05),
    ]
    u.add_loft(bm, hull_profiles, mat_idx=M_TITAN)

    # Heavy Ventral Armored Keel Slab (adds mass down to Z ≈ -3.15)
    u.add_box(bm, (2.1, 0.0, -2.72), (10.8, 6.2, 0.90), mat_idx=M_DARK)
    u.add_box(bm, (1.8, 0.0, -3.02), (7.6, 3.8, 0.36), mat_idx=M_ORANGE)

    # Stepped Dorsal Carapace framing the secondary dorsal reactor collar
    add_mirrored_box(bm, (1.6, 3.45, 2.98), (9.8, 2.15, 0.72), mat_idx=M_STEEL)
    add_mirrored_box(bm, (-1.8, 3.45, 3.12), (2.4, 2.35, 0.52), mat_idx=M_ORANGE)
    add_mirrored_box(bm, (5.2, 3.45, 3.12), (2.2, 2.35, 0.52), mat_idx=M_GOLD)

    # Dorsal octagonal reactor collar around (0.5, 0.0, 2.95)
    u.add_cylinder_z(bm, 2.75, 3.42, 0.50, 0.0, 2.45, 2.15, segments=8, mat_idx=M_STEEL, cap_z1=False)
    u.add_cylinder_z(bm, 3.35, 3.55, 0.50, 0.0, 2.22, 2.05, segments=8, mat_idx=M_ORANGE, cap_z0=False, cap_z1=False)

    # Rear Armored Bridge Citadel rising to Z = +5.15m
    u.add_box(bm, (6.0, 0.0, 3.62), (5.2, 4.6, 1.95), mat_idx=M_TITAN)
    u.add_box(bm, (5.8, 0.0, 4.58), (3.8, 3.2, 1.05), mat_idx=M_STEEL)
    u.add_box(bm, (5.9, 0.0, 5.10), (2.6, 2.4, 0.24), mat_idx=M_GOLD)
    # Glowing violet armored command bridge visor facing -X
    u.add_box(bm, (3.86, 0.0, 4.56), (0.22, 2.35, 0.42), mat_idx=M_VIOLET)
    u.add_box(bm, (3.82, 0.0, 4.56), (0.14, 1.95, 0.20), mat_idx=M_PINK)
    # Heavy rear armor buttresses
    add_mirrored_box(bm, (6.6, 2.65, 3.72), (3.4, 1.15, 1.45), mat_idx=M_DARK)
    add_mirrored_box(bm, (7.6, 1.80, 4.45), (1.35, 0.65, 1.42), mat_idx=M_ORANGE, rot_euler=(0.0, math.radians(-14), 0.0))

    # Twin Frontal Siege Bumper Jaws (framing the exposed violet reactor core at (-6.2, 0, 0.2))
    jaw_profiles = [
        [(-11.2, 2.15,  1.25), (-11.2, 4.25,  1.15), (-11.2, 4.45, -1.25), (-11.2, 2.10, -1.25)],
        [( -8.2, 2.25,  1.75), ( -8.2, 4.95,  1.55), ( -8.2, 5.15, -1.65), ( -8.2, 2.15, -1.75)],
        [( -4.4, 2.35,  2.15), ( -4.4, 5.25,  1.90), ( -4.4, 5.45, -2.00), ( -4.4, 2.25, -2.10)],
    ]
    u.add_mirrored_loft(bm, jaw_profiles, mat_idx=M_TITAN)

    # Industrial hazard bumper caps on siege jaws
    add_mirrored_box(bm, (-10.85, 3.25, 0.0), (1.15, 2.35, 2.15), mat_idx=M_STEEL)
    add_mirrored_box(bm, (-11.42, 3.25, 0.72), (0.36, 2.10, 0.56), mat_idx=M_ORANGE)
    add_mirrored_box(bm, (-11.42, 3.25, -0.72), (0.36, 2.10, 0.56), mat_idx=M_GOLD)
    # Inner glowing violet conduit strips inside the jaws (seated back from front crystal tip)
    add_mirrored_box(bm, (-7.9, 2.24, 0.20), (4.0, 0.22, 0.56), mat_idx=M_VIOLET)
    # Recessed back armor bulkhead behind the exposed frontal reactor core (leaves core unobstructed!)
    u.add_box(bm, (-3.95, 0.0,  2.15), (2.2, 4.6, 0.82), mat_idx=M_STEEL)
    u.add_box(bm, (-5.40, 0.0, -1.92), (3.6, 4.6, 0.88), mat_idx=M_DARK)
    # Flanking armored eyebrow ribs over the jaws (open gap over center core)
    add_mirrored_box(bm, (-6.2, 3.15, 2.18), (3.6, 1.45, 0.58), mat_idx=M_STEEL)

    # Central Main Heavy Laser Cannon extending forward below the core to X = -12.40
    u.add_box(bm, (-8.5, 0.0, -1.55), (5.8, 2.25, 1.32), mat_idx=M_DARK)
    u.add_cylinder_x(bm, -12.35, -8.2, 0.0, -0.05, 0.68, 0.86, segments=8, mat_idx=M_STEEL)
    # Jaw bridge bracket supporting main barrel at base
    u.add_box(bm, (-8.4, 0.0, -0.88), (2.6, 4.95, 0.92), mat_idx=M_TITAN)
    add_cylinder_x_ring(bm, -12.45, -11.45, 0.0, -0.05, 0.88, 0.56, segments=8, mat_idx=M_ORANGE)
    u.add_cylinder_x(bm, -12.30, -11.95, 0.0, -0.05, 0.52, 0.52, segments=8, mat_idx=M_VIOLET)

    # Basalt Ore Armor Slabs bolted onto Hull shoulders, siege jaws, and flanks
    hull_rocks = [
        # (center, scale_xyz, mat, seed, rot)
        ((-8.0,  4.85,  1.25), (2.25, 1.25, 1.05), M_ROCK, 11, (0.15, -0.1, 0.25)),
        ((-8.0, -4.85,  1.25), (2.25, 1.25, 1.05), M_ROCK, 12, (-0.15, -0.1, -0.25)),
        ((-6.2,  5.15, -1.10), (2.40, 1.35, 1.10), M_ORE,  13, (0.10, 0.12, 0.20)),
        ((-6.2, -5.15, -1.10), (2.40, 1.35, 1.10), M_ORE,  14, (-0.10, 0.12, -0.20)),
        (( 2.4,  5.65,  1.85), (2.85, 1.45, 1.15), M_ROCK, 15, (0.18, 0.06, 0.15)),
        (( 2.4, -5.65,  1.85), (2.85, 1.45, 1.15), M_ROCK, 16, (-0.18, 0.06, -0.15)),
    ]
    for c, sc, m_i, sd, rot in hull_rocks:
        add_rock_slab(bm, c, sc, mat_idx=m_i, seed=sd, rot_euler=rot, jitter=0.22)

    # Smaller ore wedges along rear carapace & belly for silhouette richness (only 12 tris each)
    ore_wedges = [
        (( 7.2,  4.85,  2.10), (2.8, 1.6, 1.3), M_ORE,  21, (0.12, 0.18, 0.22)),
        (( 7.2, -4.85,  2.10), (2.8, 1.6, 1.3), M_ORE,  22, (-0.12, 0.18, -0.22)),
        ((-2.6,  1.65,  2.55), (2.2, 1.35, 0.95), M_ROCK, 23, (0.06, 0.12, 0.14)),
        ((-2.6, -1.65,  2.55), (2.2, 1.35, 0.95), M_ROCK, 28, (-0.06, 0.12, -0.14)),
        (( 3.2,  4.20, -2.25), (3.6, 2.0, 1.2), M_ROCK, 24, (0.10, -0.08, 0.12)),
        (( 3.2, -4.20, -2.25), (3.6, 2.0, 1.2), M_ROCK, 25, (-0.10, -0.08, -0.12)),
        ((-9.6,  3.50,  1.62), (1.9, 1.3, 0.85), M_ORE, 26, (0.08, 0.15, 0.10)),
        ((-9.6, -3.50,  1.62), (1.9, 1.3, 0.85), M_ORE, 27, (-0.08, 0.15, -0.10)),
    ]
    for c, sc, m_i, sd, rot in ore_wedges:
        add_rock_wedge(bm, c, sc, mat_idx=m_i, seed=sd, rot_euler=rot)

    u.finalize_mesh("Hull_Main", bm, mat_list)

    # ------------------------------------------------------------------
    # 2. Core_Glow — Exposed Frontal Violet-Pink Crystal Reactor +
    #    Dorsal Secondary Reactor Dome
    # ------------------------------------------------------------------
    bm_core = bmesh.new()

    # Main glowing faceted reactor core sphere centered at FX_Core (-6.2, 0.0, 0.20)
    ret_c = bmesh.ops.create_icosphere(
        bm_core, subdivisions=2, radius=1.58,
        matrix=Matrix.Translation(Vector((-6.20, 0.0, 0.20)))
    )
    cverts = set(ret_c["verts"])
    for f in bm_core.faces:
        if all(v in cverts for v in f.verts):
            f.material_index = M_VIOLET

    # Front hot-pink inner energy facet core facing -X
    ret_h = bmesh.ops.create_icosphere(
        bm_core, subdivisions=1, radius=0.92,
        matrix=Matrix.Translation(Vector((-6.95, 0.0, 0.20)))
    )
    hverts = set(ret_h["verts"])
    for f in bm_core.faces:
        if all(v in hverts for v in f.verts):
            f.material_index = M_PINK

    # Faceted crystal shards erupting from the frontal reactor core
    shard_specs = [
        ((-6.65,  0.0,  0.20), (-1.0,  0.0,  0.05), 2.15, 0.42, M_PINK,   0.2),
        ((-6.35,  0.7,  0.75), (-0.8,  0.48, 0.55), 1.85, 0.36, M_VIOLET, 0.7),
        ((-6.35, -0.7,  0.75), (-0.8, -0.48, 0.55), 1.85, 0.36, M_VIOLET, 1.1),
        ((-6.35,  0.9, -0.45), (-0.75, 0.62, -0.4), 1.65, 0.34, M_VIOLET, 0.4),
        ((-6.35, -0.9, -0.45), (-0.75,-0.62, -0.4), 1.65, 0.34, M_VIOLET, 0.9),
        ((-6.10,  0.0,  1.25), (-0.45, 0.0,  0.90), 1.45, 0.32, M_PINK,   0.5),
    ]
    for bp, d, ln, rd, mi, rl in shard_specs:
        add_crystal_shard(bm_core, bp, d, ln, rd, mat_idx=mi, sides=6, roll=rl)

    # Secondary dorsal reactor core dome + small crystal crown at (0.50, 0.0, 3.25)
    ret_d = bmesh.ops.create_icosphere(
        bm_core, subdivisions=2, radius=1.55,
        matrix=Matrix.Translation(Vector((0.50, 0.0, 3.15))) @ Matrix.Diagonal((1.0, 1.0, 0.72, 1.0))
    )
    dverts = set(ret_d["verts"])
    for f in bm_core.faces:
        if all(v in dverts for v in f.verts):
            f.material_index = M_VIOLET

    add_crystal_shard(bm_core, (0.50, 0.0, 3.45), (-0.15, 0.0, 1.0), 1.35, 0.46, mat_idx=M_PINK, sides=6, roll=0.3)

    # Octagonal amber-gold containment collar around frontal reactor bay
    add_cylinder_x_ring(bm_core, -6.55, -5.85, 0.0, 0.20, 2.08, 1.78, segments=8, mat_idx=M_GOLD)

    u.finalize_mesh("Core_Glow", bm_core, mat_list)

    # ------------------------------------------------------------------
    # 3. Wing_L (+Y) & Wing_R (-Y)
    # ------------------------------------------------------------------
    bm_wl = bmesh.new()
    build_wing_side(bm_wl, 1.0, idx)
    u.finalize_mesh("Wing_L", bm_wl, mat_list)

    bm_wr = bmesh.new()
    build_wing_side(bm_wr, -1.0, idx)
    u.finalize_mesh("Wing_R", bm_wr, mat_list)

    # ------------------------------------------------------------------
    # 4. Turret_Pod_L (+Y) & Turret_Pod_R (-Y)
    # ------------------------------------------------------------------
    bm_pl = bmesh.new()
    build_turret_pod_side(bm_pl, 1.0, idx)
    u.finalize_mesh("Turret_Pod_L", bm_pl, mat_list)

    bm_pr = bmesh.new()
    build_turret_pod_side(bm_pr, -1.0, idx)
    u.finalize_mesh("Turret_Pod_R", bm_pr, mat_list)

    # ------------------------------------------------------------------
    # 5. Engine_Main — 3 Heavy Industrial Thrusters + 2 Aux Thrusters
    # ------------------------------------------------------------------
    bm_eng = bmesh.new()
    engines = [
        # (x0, x1, y, z, r0, r1)
        (8.4, 12.20,  0.00, 0.20, 1.88, 1.50),  # Center Main Heavy Thruster
        (7.8, 11.75,  4.55, 0.15, 1.48, 1.18),  # Left Heavy Thruster
        (7.8, 11.75, -4.55, 0.15, 1.48, 1.18),  # Right Heavy Thruster
    ]
    for x0, x1, ey, ez, r0, r1 in engines:
        # Heavy ribbed dark steel thruster housing
        u.add_cylinder_x(bm_eng, x0, x1, ey, ez, r0, r1, segments=10, mat_idx=M_STEEL, cap_x0=True, cap_x1=False)
        # Orange-gold industrial nozzle clamp ring
        add_cylinder_x_ring(bm_eng, x1 - 0.72, x1 - 0.22, ey, ez, r1 * 1.14, r1 * 0.96, segments=10, mat_idx=M_ORANGE)
        # Blazing fiery orange exhaust core
        u.add_cylinder_x(bm_eng, x1 - 0.42, x1 + 0.14, ey, ez, r1 * 0.84, r1 * 0.64, segments=10, mat_idx=M_THRUST)
        # Inner bright amber glow disk
        u.add_cylinder_x(bm_eng, x1 + 0.04, x1 + 0.20, ey, ez, r1 * 0.44, r1 * 0.30, segments=8, mat_idx=M_GOLD)

    # 2 Compact outboard maneuvering thrusters seated into wing root trailing edge
    for ey in (7.80, -7.80):
        u.add_cylinder_x(bm_eng, 5.8, 8.85, ey, -0.35, 0.78, 0.60, segments=8, mat_idx=M_DARK, cap_x0=True, cap_x1=False)
        u.add_cylinder_x(bm_eng, 8.55, 9.00, ey, -0.35, 0.50, 0.38, segments=8, mat_idx=M_THRUST)

    u.finalize_mesh("Engine_Main", bm_eng, mat_list)

    # ------------------------------------------------------------------
    # 6. Standard Boss Attachment Empties (PLAIN_AXES)
    # ------------------------------------------------------------------
    u.add_empty("FX_Core", (-6.20, 0.00, 0.20), size=0.9)
    u.add_empty("Muzzle_Main", (-12.45, 0.00, 0.00), size=0.7)
    u.add_empty("Muzzle_Railgun_L", (-12.45, 6.40, 0.45), size=0.6)
    u.add_empty("Muzzle_Railgun_R", (-12.45, -6.40, 0.45), size=0.6)
    u.add_empty("Muzzle_Side_L", (-6.90, 11.60, -0.25), size=0.6)
    u.add_empty("Muzzle_Side_R", (-6.90, -11.60, -0.25), size=0.6)
    u.add_empty("FX_Thruster_Main", (12.35, 0.00, 0.20), size=0.7)
    u.add_empty("FX_Thruster_L", (11.85, 4.55, 0.15), size=0.7)
    u.add_empty("FX_Thruster_R", (11.85, -4.55, 0.15), size=0.7)

    # ------------------------------------------------------------------
    # 7. Apply Transforms, Verify Budget, Save & Export
    # ------------------------------------------------------------------
    print("=== Boss_AsteroidCore Build Summary ===")
    total_tris = u.apply_all_transforms_and_tri_report()
    assert total_tris < 5000, f"Boss_AsteroidCore exceeded 5,000 tris budget: {total_tris}"

    blend_path = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Bosses\Boss_AsteroidCore.blend"
    glb_path = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Bosses\Boss_AsteroidCore.glb"
    web_glb_path = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\models\enemies\Boss_AsteroidCore.glb"

    u.save_and_export(blend_path=blend_path, glb_path=glb_path)

    os.makedirs(os.path.dirname(web_glb_path), exist_ok=True)
    shutil.copy2(glb_path, web_glb_path)
    print(f"[COPIED WEB GLB] {web_glb_path}")


if __name__ == "__main__":
    build_boss_asteroid_core()
