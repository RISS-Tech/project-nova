"""
PROJECT NOVA — 3D Interactive Hub Environment: Hangar_Bay
Scale: 1:1 Blender Meters (1.0m = 1.0 Three.js unit = 1.0 Roblox Stud)
Dimensions: Width 24.0m (X: -12..+12) x Depth 18.0m (Y: -9..+9) x Height 9.5m (Z: -0.40..+9.10)
Origin (0, 0, 0): Center of the TOP surface of LANDING_PAD.
Orientation (Blender Z-Up -> glTF / Three.js Y-Up):
  - Rear Sloped Bay Window (+Y in Blender -> -Z in Three.js)
  - Front Airlock Wall (-Y in Blender -> +Z in Three.js)
  - Right Wall / Trophy Stand (+X in Blender -> +X in Three.js)
  - Left Wall / Pipes & Crates (-X in Blender -> -X in Three.js)

Raycaster Objects (6 exact Mesh objects in Outliner):
  1. MAIN_HALL      — Room shell, floor, walls, sloped rear bulkhead, overhead truss girders, pipes, crates
  2. LANDING_PAD    — Central circular landing turntable (top Z = 0.000) + Nova Cyan (#00E5FF) light rings
  3. BAY_WINDOW     — Chamfered octagonal sloped window frame + transparent glass pane for space backdrop
  4. TROPHY_STAND   — Rear-right stepped pedestal + #FFB300 trim + championship trophy + ceiling spotlight
  5. BANNER_SLOT_01 — Left wall vertical holographic banner + #00E5FF border & chevron insignia
  6. BANNER_SLOT_02 — Right wall vertical holographic banner + #00E5FF border & chevron insignia

Usage (Blender 5.3 CLI):
  blender -b --python build_hangar_bay.py
  blender -b --python build_hangar_bay.py -- --render
"""

import argparse
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector


BLEND_OUT = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Environment\Hangar_Bay.blend"
GLB_OUT = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Environment\Hangar_Bay.glb"
RENDER_DIR = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Renders"

# Exact Architectural Dimensions (Meters)
HALF_W = 12.0     # Total Width X = 24.0m
HALF_D = 9.0      # Total Depth Y = 18.0m
Z_BOT = -0.40     # Floor slab underside
Z_FLOOR = -0.20   # Main Hangar floor deck surface (LANDING_PAD top = 0.000)
Z_CEIL = 8.80     # Interior ceiling underside
Z_ROOF = 9.10     # Roof top surface (9.10 - (-0.40) = 9.50m EXACT)

WALL_T = 0.55     # Outer structural wall thickness
X_IN = HALF_W - WALL_T   # 11.45m interior wall face
Y_FRONT_IN = -HALF_D + WALL_T  # -8.45m front interior wall face
Y_REAR_WIN = HALF_D - WALL_T   # +8.45m rear window interior plane

# Bay Window Opening (X in [-6.8, +6.8], Z in [1.45, 6.55])
WIN_HALF_W = 6.80
WIN_Z0 = 1.45
WIN_Z1 = 6.55
WIN_CHAMFER = 1.25


# =============================================================================
# Color & Material Helpers (Blender 5.3 PBR + glTF 2.0)
# =============================================================================

def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(hex_str, alpha=1.0):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def make_material(
    name,
    hex_color,
    metallic=0.5,
    roughness=0.4,
    coat=0.0,
    emission_hex=None,
    emission_strength=0.0,
    alpha=1.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat

    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_to_rgba(emission_hex, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    if alpha < 1.0:
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        mat.use_backface_culling = False

    return mat


def create_hangar_materials():
    """
    Official Hangar Bay PBR Palette:
      - Dark Steel (#1E242E)
      - Brushed Titanium (#8C9BA8)
      - Nova Cyan Emissive (#00E5FF)
      - Safety Amber (#FFB300)
    Plus tonal steel mid-layer & transparent viewport glass for crisp readability.
    """
    mats = [
        # 0: Primary Dark Steel (#1E242E)
        make_material("Mat_Dark_Steel", "#1E242E", metallic=0.62, roughness=0.44),
        # 1: Brushed Titanium (#8C9BA8)
        make_material("Mat_Brushed_Titanium", "#8C9BA8", metallic=0.74, roughness=0.28, coat=0.12),
        # 2: Nova Cyan Emissive (#00E5FF)
        make_material(
            "Mat_Nova_Cyan", "#00E5FF",
            metallic=0.05, roughness=0.14,
            emission_hex="#00E5FF", emission_strength=4.2,
        ),
        # 3: Safety Amber (#FFB300)
        make_material(
            "Mat_Safety_Amber", "#FFB300",
            metallic=0.15, roughness=0.24,
            emission_hex="#FFB300", emission_strength=3.2,
        ),
        # 4: Structural Alloy Mid-Tone (bridges Dark Steel & Titanium on wall/floor panels)
        make_material("Mat_Steel_Panel", "#323C4B", metallic=0.58, roughness=0.38),
        # 5: Floor Deck Dark Metallic (slight tonal separation from dark steel ribs)
        make_material("Mat_Deck_Plate", "#262E3B", metallic=0.52, roughness=0.40),
        # 6: Bay Window Transparent Glass (glTF alphaMode=BLEND for Three.js space backdrop)
        make_material(
            "Mat_Bay_Glass", "#55C8FF",
            metallic=0.05, roughness=0.05, coat=0.40,
            emission_hex="#00E5FF", emission_strength=0.02,
            alpha=0.10,
        ),
        # 7: Holographic Banner Translucent Field
        make_material(
            "Mat_Holo_Screen", "#006C94",
            metallic=0.0, roughness=0.18,
            emission_hex="#00E5FF", emission_strength=0.65,
            alpha=0.22,
        ),
        # 8: Trophy Polished Titanium-Silver
        make_material("Mat_Trophy_Metal", "#B8C6D4", metallic=0.88, roughness=0.18, coat=0.30),
    ]
    return mats


M_DARK = 0
M_TITAN = 1
M_CYAN = 2
M_AMBER = 3
M_PANEL = 4
M_DECK = 5
M_GLASS = 6
M_HOLO = 7
M_TROPHY = 8


# =============================================================================
# BMesh Geometry Primitives
# =============================================================================

def add_box(bm, center, size, mat_idx=0, rot_euler=(0.0, 0.0, 0.0)):
    mat = Matrix.Translation(Vector(center))
    if any(rot_euler):
        mat = (
            mat
            @ Matrix.Rotation(rot_euler[2], 4, "Z")
            @ Matrix.Rotation(rot_euler[1], 4, "Y")
            @ Matrix.Rotation(rot_euler[0], 4, "X")
        )
    scale_m = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat @ scale_m)
    verts = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in verts for v in f.verts)]
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_beam(bm, p0, p1, width, height, mat_idx=0, up_hint=Vector((0.0, 0.0, 1.0))):
    """Create a rectangular structural strut spanning cleanly from p0 to p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-5:
        return []
    z_dir = axis.normalized()
    if abs(z_dir.dot(up_hint)) > 0.98:
        up_hint = Vector((1.0, 0.0, 0.0))
    x_dir = up_hint.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    rot_mat = Matrix((
        (x_dir.x, y_dir.x, z_dir.x, 0.0),
        (x_dir.y, y_dir.y, z_dir.y, 0.0),
        (x_dir.z, y_dir.z, z_dir.z, 0.0),
        (0.0,     0.0,     0.0,     1.0),
    ))
    mid = (v0 + v1) * 0.5
    xf = Matrix.Translation(mid) @ rot_mat @ Matrix.Diagonal((width, height, length, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=xf)
    verts = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in verts for v in f.verts)]
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_extrude_x(bm, yz_loop, x0, x1, mat_idx=0):
    """Extrude a 2D (y, z) polygon along X from x0 to x1 as a clean solid prism."""
    r0 = [bm.verts.new((x0, y, z)) for (y, z) in yz_loop]
    r1 = [bm.verts.new((x1, y, z)) for (y, z) in yz_loop]
    n = len(yz_loop)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        f.material_index = mat_idx
        faces.append(f)
    f0 = bm.faces.new(list(reversed(r0)))
    f0.material_index = mat_idx
    f1 = bm.faces.new(r1)
    f1.material_index = mat_idx
    faces.extend([f0, f1])
    return faces


def add_extrude_y(bm, xz_loop, y0, y1, mat_idx=0):
    """Extrude a 2D (x, z) polygon along Y from y0 to y1 as a clean solid prism."""
    r0 = [bm.verts.new((x, y0, z)) for (x, z) in xz_loop]
    r1 = [bm.verts.new((x, y1, z)) for (x, z) in xz_loop]
    n = len(xz_loop)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        f.material_index = mat_idx
        faces.append(f)
    f0 = bm.faces.new(list(reversed(r0)))
    f0.material_index = mat_idx
    f1 = bm.faces.new(r1)
    f1.material_index = mat_idx
    faces.extend([f0, f1])
    return faces


def add_cylinder_z(
    bm, z0, z1, cx, cy, r0, r1, segments=24, mat_idx=0,
    cap_z0=True, cap_z1=True, rot_offset=0.0,
):
    ring0 = []
    ring1 = []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments + rot_offset
        ca, sa = math.cos(ang), math.sin(ang)
        ring0.append(bm.verts.new((cx + r0 * ca, cy + r0 * sa, z0)))
        ring1.append(bm.verts.new((cx + r1 * ca, cy + r1 * sa, z1)))
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        f = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f.material_index = mat_idx
        faces.append(f)
    if cap_z0:
        f0 = bm.faces.new(list(reversed(ring0)))
        f0.material_index = mat_idx
        faces.append(f0)
    if cap_z1:
        f1 = bm.faces.new(ring1)
        f1.material_index = mat_idx
        faces.append(f1)
    return faces


def add_annulus_z(bm, z0, z1, cx, cy, r_in, r_out, segments=32, mat_idx=0):
    """Create a solid ring (hollow cylinder) between r_in and r_out from z0 to z1."""
    b_in, b_out, t_in, t_out = [], [], [], []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments
        ca, sa = math.cos(ang), math.sin(ang)
        b_in.append(bm.verts.new((cx + r_in * ca, cy + r_in * sa, z0)))
        b_out.append(bm.verts.new((cx + r_out * ca, cy + r_out * sa, z0)))
        t_in.append(bm.verts.new((cx + r_in * ca, cy + r_in * sa, z1)))
        t_out.append(bm.verts.new((cx + r_out * ca, cy + r_out * sa, z1)))
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        for quad in (
            (t_in[i], t_out[i], t_out[j], t_in[j]),   # top
            (b_out[i], b_in[i], b_in[j], b_out[j]),   # bottom
            (b_out[i], b_out[j], t_out[j], t_out[i]), # outer wall
            (b_in[j], b_in[i], t_in[i], t_in[j]),     # inner wall
        ):
            f = bm.faces.new(quad)
            f.material_index = mat_idx
            faces.append(f)
    return faces


def add_pipe_tube(bm, points, radius, segments=10, mat_idx=0):
    """Sweep a circular pipe along a 3D polyline with mitered rings."""
    rings = []
    n_pts = len(points)
    pts = [Vector(p) for p in points]
    for idx, pt in enumerate(pts):
        if idx == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif idx == n_pts - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            t0 = (pts[idx] - pts[idx - 1]).normalized()
            t1 = (pts[idx + 1] - pts[idx]).normalized()
            tangent = (t0 + t1)
            tangent = tangent.normalized() if tangent.length > 1e-4 else t0

        up = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.85 else Vector((0.0, 0.0, 1.0))
        u_vec = up.cross(tangent).normalized()
        v_vec = tangent.cross(u_vec).normalized()

        ring = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            offset = (u_vec * math.cos(ang) + v_vec * math.sin(ang)) * radius
            ring.append(bm.verts.new(pt + offset))
        rings.append(ring)

    faces = []
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx
            faces.append(f)
    f_start = bm.faces.new(list(reversed(rings[0])))
    f_start.material_index = mat_idx
    f_end = bm.faces.new(rings[-1])
    f_end.material_index = mat_idx
    faces.extend([f_start, f_end])
    return faces


def add_lathe_z(bm, profile_rz, cx, cy, segments=20, mat_idx=0, cap_bot=True, cap_top=True):
    """Revolve a list of (radius, z) pairs around vertical axis at (cx, cy)."""
    rings = []
    for r, z in profile_rz:
        ring = []
        for i in range(segments):
            ang = (2.0 * math.pi * i) / segments
            ring.append(bm.verts.new((cx + r * math.cos(ang), cy + r * math.sin(ang), z)))
        rings.append(ring)
    faces = []
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(segments):
            j = (i + 1) % segments
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx
            faces.append(f)
    if cap_bot and profile_rz[0][0] > 1e-4:
        fb = bm.faces.new(list(reversed(rings[0])))
        fb.material_index = mat_idx
        faces.append(fb)
    if cap_top and profile_rz[-1][0] > 1e-4:
        ft = bm.faces.new(rings[-1])
        ft.material_index = mat_idx
        faces.append(ft)
    return faces


def finalize_mesh(name, bm, mat_list, smooth_angle_deg=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for m in mat_list:
        mesh.materials.append(m)

    if smooth_angle_deg is None:
        for p in mesh.polygons:
            p.use_smooth = False
    else:
        for p in mesh.polygons:
            p.use_smooth = True

    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# =============================================================================
# 1. MAIN_HALL — Shell, Sloped Rear Wall, Girders, Ribs, Pipes, Crates
# =============================================================================

def build_main_hall(mat_list):
    bm = bmesh.new()

    # -------------------------------------------------------------------------
    # A. Floor Deck (24.0m x 18.0m, Z: -0.40 -> -0.20)
    # -------------------------------------------------------------------------
    add_box(bm, (0.0, 0.0, (Z_BOT + Z_FLOOR) * 0.5), (HALF_W * 2.0, HALF_D * 2.0, Z_FLOOR - Z_BOT), M_DARK)

    # Raised tiled deck plates creating tactical hangar floor grid lines
    tile_z = Z_FLOOR + 0.015
    # 4 corner deck bays flanking the central pad & cross-walkways
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            add_box(bm, (sx * 6.8, sy * 5.2, tile_z), (7.6, 5.2, 0.03), M_DECK)
            # Subtle brushed titanium corner trim plates
            add_box(bm, (sx * 6.8, sy * 2.52, tile_z + 0.008), (7.4, 0.14, 0.02), M_TITAN)
            add_box(bm, (sx * 2.95, sy * 5.2, tile_z + 0.008), (0.14, 5.0, 0.02), M_TITAN)

    # Central approach walkways (front-to-pad, left-to-pad, right-to-pad, rear-to-pad)
    add_box(bm, (0.0, -6.55, tile_z), (5.2, 3.6, 0.03), M_PANEL)
    add_box(bm, (0.0, 6.20, tile_z), (5.2, 2.5, 0.03), M_PANEL)
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 7.8, 0.0, tile_z), (6.0, 4.6, 0.03), M_PANEL)
        # Subtle cyan floor runway guide strips from front entrance toward pad
        add_box(bm, (sx * 2.45, -6.55, tile_z + 0.012), (0.10, 3.3, 0.02), M_CYAN)

    # Safety Amber hazard border strips along Left & Right floor edges (matching Concept Art!)
    for sx in (-1.0, 1.0):
        # Continuous dark steel baseboard curb
        add_box(bm, (sx * (X_IN - 0.30), -0.4, Z_FLOOR + 0.16), (0.60, 15.2, 0.32), M_DARK)
        # Sloped titanium cap on curb
        add_box(bm, (sx * (X_IN - 0.30), -0.4, Z_FLOOR + 0.34), (0.62, 15.2, 0.05), M_TITAN)
        # Safety Amber segmented hazard stripes along the floor edge
        for k in range(13):
            hy = -7.2 + k * 1.15
            add_box(bm, (sx * (X_IN - 0.72), hy, Z_FLOOR + 0.022), (0.28, 0.52, 0.025), M_AMBER)

    # Safety Amber floor warning ring accents around outer pad perimeter (4 corner arcs)
    for ang_deg in (35, 55, 125, 145, 215, 235, 305, 325):
        ang = math.radians(ang_deg)
        r_mark = 4.88
        mx = r_mark * math.cos(ang)
        my = r_mark * math.sin(ang)
        add_box(bm, (mx, my, Z_FLOOR + 0.022), (0.24, 0.92, 0.025), M_AMBER, rot_euler=(0.0, 0.0, ang))

    # -------------------------------------------------------------------------
    # B. Sloped Rear Bulkhead Wall (+Y Wall with Physical Opening for BAY_WINDOW)
    # -------------------------------------------------------------------------
    # Sloped side profile (y, z) from exterior Y=+9.00 and sloped roof corner (6.85, 9.10)
    rear_full_yz = [
        (7.55, Z_BOT),       # lower inner toe at floor underside
        (HALF_D, Z_BOT),     # outer rear bottom
        (HALF_D, 6.95),      # outer rear upper vertical edge
        (6.85, Z_ROOF),      # outer 45-deg roof bevel top
        (6.25, Z_ROOF),      # roof tie-in
        (6.25, Z_CEIL),      # inner ceiling tie-in
        (Y_REAR_WIN, WIN_Z1),  # top of window opening (8.45, 6.55)
        (Y_REAR_WIN, WIN_Z0),  # bottom of window opening (8.45, 1.45)
        (7.55, Z_FLOOR),     # inner sloped lower sill meets floor
    ]
    # Left & Right rear bulkhead wings flanking the window opening
    add_extrude_x(bm, rear_full_yz, -HALF_W, -WIN_HALF_W, M_DARK)
    add_extrude_x(bm, rear_full_yz, WIN_HALF_W, HALF_W, M_DARK)

    # Lower sloped window sill (spans X: -6.80 -> +6.80, below WIN_Z0 = 1.45)
    rear_sill_yz = [
        (7.55, Z_BOT),
        (HALF_D, Z_BOT),
        (HALF_D, WIN_Z0),
        (Y_REAR_WIN, WIN_Z0),
        (7.55, Z_FLOOR),
    ]
    add_extrude_x(bm, rear_sill_yz, -WIN_HALF_W, WIN_HALF_W, M_DARK)
    # Brushed titanium beveled sill armor cap & subtle floor step
    add_box(bm, (0.0, 7.98, 0.62), (WIN_HALF_W * 2.0 + 0.4, 0.14, 1.82), M_PANEL, rot_euler=(math.radians(-28.5), 0.0, 0.0))
    add_box(bm, (0.0, 8.38, WIN_Z0 - 0.06), (WIN_HALF_W * 2.0, 0.24, 0.12), M_TITAN)

    # Upper sloped window header (spans X: -6.80 -> +6.80, above WIN_Z1 = 6.55)
    rear_header_yz = [
        (Y_REAR_WIN, WIN_Z1),
        (HALF_D, WIN_Z1),
        (HALF_D, 6.95),
        (6.85, Z_ROOF),
        (6.25, Z_ROOF),
        (6.25, Z_CEIL),
    ]
    add_extrude_x(bm, rear_header_yz, -WIN_HALF_W, WIN_HALF_W, M_DARK)
    # Sloped interior header fascia panels & glowing cyan overhead window light bars
    for sx in (-1.0, 1.0):
        add_box(
            bm, (sx * 3.4, 7.28, 7.62), (5.6, 0.14, 0.34), M_CYAN,
            rot_euler=(math.radians(45.0), 0.0, 0.0),
        )
        add_box(
            bm, (sx * 3.4, 7.36, 7.66), (5.8, 0.10, 0.56), M_TITAN,
            rot_euler=(math.radians(45.0), 0.0, 0.0),
        )

    # Sloped rear corner armor ribs framing the window wings
    for sx in (-1.0, 1.0):
        rx = sx * (WIN_HALF_W + 0.38)
        add_box(bm, (rx, 8.20, 4.00), (0.62, 0.58, 5.40), M_PANEL)
        add_box(bm, (rx, 7.88, 4.00), (0.28, 0.10, 4.90), M_TITAN)
        add_box(bm, (rx, 7.82, 4.00), (0.12, 0.06, 3.60), M_CYAN)

    # -------------------------------------------------------------------------
    # C. Left (-X) & Right (+X) Outer Walls + 45-Deg Upper Chamfered Coves
    # -------------------------------------------------------------------------
    # Side wall cross-section (with chamfered upper cove matching Concept Art!)
    # Runs from Y = -9.00 to Y = +6.85 (outer roof bevel starts at +6.85)
    for sx in (-1.0, 1.0):
        # Vertical lower/mid outer shell (Y: -9.00 -> +9.00, Z: -0.40 -> 6.95)
        add_box(
            bm,
            (sx * (HALF_W - WALL_T * 0.5), 0.0, (Z_BOT + 6.95) * 0.5),
            (WALL_T, HALF_D * 2.0, 6.95 - Z_BOT),
            M_DARK,
        )
        # Upper outer triangular/chamfered eave (Y: -9.00 -> +6.85, Z: 6.95 -> 9.10)
        cove_xz = [
            (sx * X_IN, 6.85),
            (sx * HALF_W, 6.85),
            (sx * HALF_W, 7.10),
            (sx * (HALF_W - 2.00), Z_ROOF),
            (sx * (X_IN - 1.95), Z_ROOF),
            (sx * (X_IN - 1.95), Z_CEIL),
        ]
        if sx < 0:
            cove_xz = list(reversed(cove_xz))
        add_extrude_y(bm, cove_xz, -HALF_D, 6.85, M_DARK)

        # Recessed armored steel wall panels along interior bays
        for by in (-5.7, -1.9, 1.9, 5.4):
            bw = 2.85 if by < 4.0 else 2.35
            add_box(bm, (sx * (X_IN - 0.06), by, 3.65), (0.12, bw, 5.40), M_PANEL)
            # Horizontal brushed titanium tech rail across mid-wall
            add_box(bm, (sx * (X_IN - 0.14), by, 1.45), (0.14, bw + 0.1, 0.22), M_TITAN)
            add_box(bm, (sx * (X_IN - 0.14), by, 6.20), (0.14, bw + 0.1, 0.22), M_TITAN)

        # Upper chamfered cove light bars (Nova Cyan + subtle Safety Amber accents!)
        cove_ang = math.radians(-45.0 * sx)
        for by in (-5.7, -1.9, 1.9, 5.1):
            is_amber = (by > 4.0 and sx > 0) or (by < -4.5 and sx < 0)
            bar_mat = M_AMBER if is_amber else M_CYAN
            add_box(
                bm,
                (sx * (X_IN - 1.02), by, 7.72),
                (0.14, 2.55, 0.24),
                bar_mat,
                rot_euler=(0.0, cove_ang, 0.0),
            )
            add_box(
                bm,
                (sx * (X_IN - 0.94), by, 7.80),
                (0.12, 2.80, 0.44),
                M_TITAN,
                rot_euler=(0.0, cove_ang, 0.0),
            )

    # -------------------------------------------------------------------------
    # D. Roof Deck (Z: 8.80 -> 9.10, recessed coffer vents)
    # -------------------------------------------------------------------------
    # Main flat roof slab spanning between left/right chamfers and rear sloped roof
    add_box(
        bm,
        (0.0, (-HALF_D + 6.85) * 0.5, (Z_CEIL + Z_ROOF) * 0.5),
        ((HALF_W - 1.95) * 2.0, 6.85 + HALF_D, Z_ROOF - Z_CEIL),
        M_DARK,
    )
    # Longitudinal ceiling accent light strips flanking the central roof spine
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 4.45, -1.0, Z_CEIL - 0.05), (0.48, 13.8, 0.10), M_TITAN)
        add_box(bm, (sx * 4.45, -1.0, Z_CEIL - 0.10), (0.22, 13.4, 0.06), M_CYAN)
        # Ceiling armored coffer slats
        for cy in (-5.7, -1.9, 1.9):
            add_box(bm, (0.0, cy, Z_CEIL - 0.08), (7.6, 2.6, 0.16), M_PANEL)

    # -------------------------------------------------------------------------
    # E. Front Wall (-Y Airlock Entrance Bulkhead)
    # -------------------------------------------------------------------------
    # Outer solid wall at Y = -9.00..-8.45 (follows chamfered ceiling profile)
    front_wall_xz = [
        (-HALF_W, Z_BOT),
        (HALF_W, Z_BOT),
        (HALF_W, 7.10),
        (HALF_W - 2.00, Z_ROOF),
        (-HALF_W + 2.00, Z_ROOF),
        (-HALF_W, 7.10),
    ]
    add_extrude_y(bm, front_wall_xz, -HALF_D, Y_FRONT_IN, M_DARK)

    # Sculpted Airlock / Blast Door portal on interior face of front wall (Y = -8.45)
    add_box(bm, (0.0, Y_FRONT_IN + 0.18, 3.15), (9.6, 0.36, 6.30), M_PANEL)
    add_box(bm, (0.0, Y_FRONT_IN + 0.38, 6.38), (10.4, 0.44, 0.55), M_TITAN)
    # Split blast door center vertical seam & framing ribs
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 5.05, Y_FRONT_IN + 0.32, 3.15), (0.65, 0.42, 6.30), M_TITAN)
        add_box(bm, (sx * 2.20, Y_FRONT_IN + 0.38, 3.15), (3.80, 0.10, 5.60), M_DARK)
        add_box(bm, (sx * 4.72, Y_FRONT_IN + 0.52, 3.15), (0.12, 0.08, 4.80), M_CYAN)
    # Center lock strip
    add_box(bm, (0.0, Y_FRONT_IN + 0.44, 3.15), (0.18, 0.12, 5.80), M_AMBER)

    # -------------------------------------------------------------------------
    # F. Structural Rib Columns (5 Frames at Y = -7.6, -3.8, 0.0, +3.8, +7.0)
    # -------------------------------------------------------------------------
    rib_ys = (-7.6, -3.8, 0.0, 3.8, 6.9)
    for ry in rib_ys:
        for sx in (-1.0, 1.0):
            # Main vertical heavy column
            add_box(bm, (sx * (X_IN - 0.38), ry, 3.38), (0.76, 0.78, 7.16), M_DARK)
            # Brushed Titanium beveled face armor
            add_box(bm, (sx * (X_IN - 0.78), ry, 3.38), (0.14, 0.56, 6.80), M_TITAN)
            # Angled knee brace at base of column
            add_box(
                bm,
                (sx * (X_IN - 0.88), ry, 0.35),
                (0.45, 0.64, 1.15),
                M_PANEL,
                rot_euler=(0.0, math.radians(22.0 * sx), 0.0),
            )
            # Embedded vertical Nova Cyan column light strips (matching Concept Art right view!)
            add_box(bm, (sx * (X_IN - 0.87), ry, 2.20), (0.08, 0.22, 2.35), M_CYAN)
            add_box(bm, (sx * (X_IN - 0.87), ry, 5.20), (0.08, 0.22, 1.80), M_CYAN)

            # Diagonal upper cove arch rib (connecting wall column to ceiling)
            if ry <= 6.2:
                add_beam(
                    bm,
                    (sx * (X_IN - 0.36), ry, 6.75),
                    (sx * (X_IN - 2.15), ry, Z_CEIL - 0.05),
                    width=0.68,
                    height=0.64,
                    mat_idx=M_DARK,
                    up_hint=Vector((0.0, 1.0, 0.0)),
                )
                add_beam(
                    bm,
                    (sx * (X_IN - 0.68), ry, 6.70),
                    (sx * (X_IN - 2.25), ry, Z_CEIL - 0.30),
                    width=0.12,
                    height=0.44,
                    mat_idx=M_TITAN,
                    up_hint=Vector((0.0, 1.0, 0.0)),
                )

    # -------------------------------------------------------------------------
    # G. Overhead Truss Girders & Gantry Crane Rails (Blueprint + Concept Art!)
    # -------------------------------------------------------------------------
    girder_ys = (-3.8, 0.0, 3.8)
    z_top = Z_CEIL - 0.14     # 8.66m
    z_bot = Z_CEIL - 1.02     # 7.78m
    x_span = 9.45             # Connects cleanly into chamfered ceiling ribs

    for gy in girder_ys:
        # Top & bottom heavy horizontal I-beam chords
        add_box(bm, (0.0, gy, z_top), (x_span * 2.0, 0.44, 0.22), M_DARK)
        add_box(bm, (0.0, gy, z_bot), (x_span * 2.0, 0.40, 0.20), M_DARK)
        add_box(bm, (0.0, gy, z_bot - 0.11), (x_span * 2.0, 0.46, 0.05), M_TITAN)

        # Open-web triangular truss diagonals (8 bays across X, matching Blueprint Side View!)
        n_bays = 10
        dx = (x_span * 2.0) / n_bays
        for i in range(n_bays):
            x0 = -x_span + i * dx
            x1 = x0 + dx
            # Vertical post
            if i > 0:
                add_box(bm, (x0, gy, (z_top + z_bot) * 0.5), (0.14, 0.28, z_top - z_bot), M_PANEL)
            # Alternating diagonal Warren-truss struts
            if i % 2 == 0:
                add_beam(bm, (x0, gy, z_bot), (x1, gy, z_top), 0.16, 0.14, M_TITAN, Vector((0.0, 1.0, 0.0)))
            else:
                add_beam(bm, (x0, gy, z_top), (x1, gy, z_bot), 0.16, 0.14, M_TITAN, Vector((0.0, 1.0, 0.0)))

    # Twin Longitudinal Overhead Gantry Rails (along Y under the cross trusses)
    for sx in (-1.0, 1.0):
        gx = sx * 4.55
        add_box(bm, (gx, -0.6, z_bot - 0.24), (0.34, 14.2, 0.28), M_DARK)
        add_box(bm, (gx, -0.6, z_bot - 0.39), (0.42, 14.2, 0.06), M_TITAN)
        # Compact sliding gantry hoist carriage detail (echoing Concept Art left cutaway!)
        add_box(bm, (gx, 1.8, z_bot - 0.56), (0.64, 1.35, 0.32), M_PANEL)
        add_box(bm, (gx, 1.8, z_bot - 0.56), (0.68, 0.24, 0.12), M_AMBER)

    # -------------------------------------------------------------------------
    # H. Industrial Wall Pipes / Conduits (Left Wall Rear Bay, Y = +4.4..+6.4)
    # -------------------------------------------------------------------------
    pipe_specs = [
        # (y_pos, x_standoff, elbow_z, radius)
        (4.55, -10.92, 4.35, 0.17),
        (5.18, -10.88, 5.15, 0.20),
        (5.85, -10.94, 3.60, 0.15),
    ]
    for py, px, ez, pr in pipe_specs:
        # Curved 90-degree industrial elbow rising from floor & routing into rear bulkhead
        pts = [
            (px, py, Z_FLOOR),
            (px, py, ez - 0.45),
            (px, py + 0.14, ez - 0.14),
            (px, py + 0.45, ez),
            (px, 7.65, ez),
        ]
        add_pipe_tube(bm, pts, radius=pr, segments=10, mat_idx=M_PANEL)
        # Floor flange & mid-wall brushed titanium clamping collars
        add_cylinder_z(bm, Z_FLOOR, Z_FLOOR + 0.16, px, py, pr * 1.45, pr * 1.35, segments=10, mat_idx=M_TITAN)
        add_cylinder_z(bm, 1.80, 1.98, px, py, pr * 1.32, pr * 1.32, segments=10, mat_idx=M_TITAN)
        add_box(bm, (px - 0.28, py, 1.89), (0.55, pr * 2.2, 0.22), M_DARK)

    # Horizontal upper header pipe manifold on left wall front bay (visual richness)
    add_pipe_tube(
        bm,
        [(-11.05, -7.2, 5.75), (-11.05, -4.1, 5.75), (-11.05, -4.1, 4.85), (-11.35, -4.1, 4.85)],
        radius=0.14, segments=8, mat_idx=M_PANEL,
    )

    # -------------------------------------------------------------------------
    # I. Equipment Cargo Crates (Front-Left Floor Bay — Blueprint & Concept Art!)
    # -------------------------------------------------------------------------
    def add_sci_fi_crate(cx, cy, z_base, sx, sy, sz, yaw_deg=0.0):
        yaw = math.radians(yaw_deg)
        cz = z_base + sz * 0.5
        # Main armored crate body
        add_box(bm, (cx, cy, cz), (sx, sy, sz), M_PANEL, rot_euler=(0.0, 0.0, yaw))
        # Dark steel top & bottom reinforced bumper frames
        add_box(bm, (cx, cy, z_base + 0.09), (sx + 0.08, sy + 0.08, 0.18), M_DARK, rot_euler=(0.0, 0.0, yaw))
        add_box(bm, (cx, cy, z_base + sz - 0.09), (sx + 0.08, sy + 0.08, 0.18), M_DARK, rot_euler=(0.0, 0.0, yaw))
        # Brushed titanium vertical ribs & lid trim
        add_box(bm, (cx, cy, cz), (sx + 0.06, sy * 0.26, sz - 0.20), M_TITAN, rot_euler=(0.0, 0.0, yaw))
        add_box(bm, (cx, cy, z_base + sz + 0.02), (sx * 0.78, sy * 0.78, 0.05), M_TITAN, rot_euler=(0.0, 0.0, yaw))
        # Safety Amber status/lock latch strip on front face
        rot_m = Matrix.Rotation(yaw, 3, "Z")
        latch_off = rot_m @ Vector((sx * 0.5 + 0.03, 0.0, sz * 0.18))
        add_box(
            bm,
            (cx + latch_off.x, cy + latch_off.y, cz + latch_off.z),
            (0.05, sy * 0.34, 0.12),
            M_AMBER,
            rot_euler=(0.0, 0.0, yaw),
        )

    # Primary front-left crate cluster (matches Top View & Concept Art left cutaway!)
    add_sci_fi_crate(-8.85, -5.85, Z_FLOOR, 1.65, 1.25, 1.15, yaw_deg=6.0)
    add_sci_fi_crate(-6.95, -6.25, Z_FLOOR, 1.30, 1.10, 0.95, yaw_deg=-12.0)
    add_sci_fi_crate(-8.75, -5.80, Z_FLOOR + 1.15, 0.95, 0.82, 0.68, yaw_deg=14.0)

    # Compact diagnostic crate pair near front-right utility bay (balanced grounding)
    add_sci_fi_crate(8.90, -6.10, Z_FLOOR, 1.35, 1.05, 0.92, yaw_deg=-8.0)

    return finalize_mesh("MAIN_HALL", bm, mat_list)


# =============================================================================
# 2. LANDING_PAD — Circular Central Pad (Top Surface Center at EXACT Z = 0.000)
# =============================================================================

def build_landing_pad(mat_list):
    bm = bmesh.new()
    segs = 36

    # Outer sloped Dark Steel foundation apron (r: 4.65 -> 4.30, Z: -0.20 -> -0.02)
    add_cylinder_z(bm, Z_FLOOR, -0.02, 0.0, 0.0, 4.65, 4.30, segments=segs, mat_idx=M_DARK)

    # Outer Brushed Titanium structural rim ring (r: 3.92 -> 4.32, Z: -0.04 -> +0.015)
    add_annulus_z(bm, -0.04, 0.015, 0.0, 0.0, 3.92, 4.32, segments=segs, mat_idx=M_TITAN)

    # Primary Outer Glowing Nova Cyan Ring (#00E5FF) (r: 3.58 -> 3.90, Z: -0.03 -> +0.006)
    add_annulus_z(bm, -0.03, 0.006, 0.0, 0.0, 3.58, 3.90, segments=segs, mat_idx=M_CYAN)

    # Main Circular Turntable Deck Surface (r: 1.62 -> 3.58, TOP AT EXACT Z = 0.000!)
    add_annulus_z(bm, -0.14, 0.000, 0.0, 0.0, 1.62, 3.58, segments=segs, mat_idx=M_PANEL)

    # Subtle radial brushed titanium inlay grooves (4 cardinal + 4 intercardinal spokes)
    for k in range(8):
        ang = math.radians(k * 45.0)
        r_mid = 2.60
        sx = r_mid * math.cos(ang)
        sy = r_mid * math.sin(ang)
        w = 0.16 if (k % 2 == 0) else 0.08
        add_box(bm, (sx, sy, -0.002), (1.82, w, 0.014), M_TITAN, rot_euler=(0.0, 0.0, ang))

    # Inner Glowing Nova Cyan Target Ring (#00E5FF) (r: 1.36 -> 1.62, Z: -0.02 -> +0.006)
    add_annulus_z(bm, -0.02, 0.006, 0.0, 0.0, 1.36, 1.62, segments=segs, mat_idx=M_CYAN)

    # Central Core Disc — TOP SURFACE AT EXACT Z = 0.000 (Origin 0,0,0 sits dead-center!)
    # Non-overlapping concentric bands eliminate any coplanar z-fighting!
    add_cylinder_z(bm, -0.14, 0.000, 0.0, 0.0, 0.78, 0.78, segments=segs, mat_idx=M_DARK)
    add_annulus_z(bm, -0.14, 0.000, 0.0, 0.0, 0.78, 0.94, segments=segs, mat_idx=M_TITAN)
    add_annulus_z(bm, -0.14, 0.000, 0.0, 0.0, 0.94, 1.36, segments=segs, mat_idx=M_DARK)

    # 8 Radial Armored Docking Clamps / Illuminated Cyan Bumper Nodes around outer rim (Concept Art!)
    for k in range(8):
        ang = math.radians(k * 45.0 + 22.5)
        r_clamp = 4.38
        cx = r_clamp * math.cos(ang)
        cy = r_clamp * math.sin(ang)
        # Clamp armored block
        add_box(bm, (cx, cy, -0.04), (0.68, 0.92, 0.24), M_DARK, rot_euler=(0.0, 0.0, ang))
        add_box(bm, (cx, cy, 0.075), (0.52, 0.74, 0.05), M_TITAN, rot_euler=(0.0, 0.0, ang))
        # Glowing Nova Cyan bumper light strip on outer-top bevel of each clamp
        r_led = 4.52
        add_box(
            bm,
            (r_led * math.cos(ang), r_led * math.sin(ang), 0.02),
            (0.24, 0.56, 0.07),
            M_CYAN,
            rot_euler=(0.0, 0.0, ang),
        )

    return finalize_mesh("LANDING_PAD", bm, mat_list)


# =============================================================================
# 3. BAY_WINDOW — Octagonal Chamfered Frame + Transparent Glass Pane
# =============================================================================

def build_bay_window(mat_list):
    bm = bmesh.new()

    w = WIN_HALF_W         # 6.80m
    z0, z1 = WIN_Z0, WIN_Z1  # 1.45m .. 6.55m
    c = WIN_CHAMFER        # 1.25m 45-deg octagonal corner chamfer
    y_in = Y_REAR_WIN - 0.14  # 8.31m (proud interior trim)
    y_out = HALF_D            # 9.00m (flush exterior)
    y_mid = (y_in + y_out) * 0.5

    # Outer octagonal ring vs inner clear viewport opening (frame thickness = 0.42m)
    ft = 0.42
    outer_oct = [
        (-w + c, z0),
        ( w - c, z0),
        ( w,     z0 + c),
        ( w,     z1 - c),
        ( w - c, z1),
        (-w + c, z1),
        (-w,     z1 - c),
        (-w,     z0 + c),
    ]
    inner_oct = [
        (-w + c + ft * 0.42, z0 + ft),
        ( w - c - ft * 0.42, z0 + ft),
        ( w - ft,            z0 + c + ft * 0.42),
        ( w - ft,            z1 - c - ft * 0.42),
        ( w - c - ft * 0.42, z1 - ft),
        (-w + c + ft * 0.42, z1 - ft),
        (-w + ft,            z1 - c - ft * 0.42),
        (-w + ft,            z0 + c + ft * 0.42),
    ]

    # Corner filler gussets bridging rectangular wall opening to octagonal window frame
    corners = [
        [(-w, z0), (-w + c, z0), (-w, z0 + c)],
        [( w, z0), ( w, z0 + c), ( w - c, z0)],
        [( w, z1), ( w - c, z1), ( w, z1 - c)],
        [(-w, z1), (-w, z1 - c), (-w + c, z1)],
    ]
    for tri in corners:
        add_extrude_y(bm, tri, y_in + 0.08, y_out, M_DARK)

    # Heavy Dark Steel octagonal perimeter frame (8 segments)
    n = len(outer_oct)
    for i in range(n):
        j = (i + 1) % n
        quad_xz = [outer_oct[i], outer_oct[j], inner_oct[j], inner_oct[i]]
        add_extrude_y(bm, quad_xz, y_in, y_out, M_DARK)

        # Inner Brushed Titanium chamfered bezel lip facing into the hangar
        p_out0, p_out1 = Vector((outer_oct[i][0], 0.0, outer_oct[i][1])), Vector((outer_oct[j][0], 0.0, outer_oct[j][1]))
        p_in0, p_in1 = Vector((inner_oct[i][0], 0.0, inner_oct[i][1])), Vector((inner_oct[j][0], 0.0, inner_oct[j][1]))
        mid0 = p_out0.lerp(p_in0, 0.58)
        mid1 = p_out1.lerp(p_in1, 0.58)
        bezel_xz = [(mid0.x, mid0.z), (mid1.x, mid1.z), inner_oct[j], inner_oct[i]]
        add_extrude_y(bm, bezel_xz, y_in - 0.06, y_in + 0.14, M_TITAN)

    # Subtle Nova Cyan recessed viewport accent strips along top & bottom inner sills
    add_box(bm, (0.0, y_in - 0.04, z0 + ft - 0.06), (10.6, 0.06, 0.07), M_CYAN)
    add_box(bm, (0.0, y_in - 0.04, z1 - ft + 0.06), (10.6, 0.06, 0.07), M_CYAN)

    # Twin Slim Structural Mullions dividing the panoramic window (matching Blueprint Front View!)
    for sx in (-1.0, 1.0):
        mx = sx * 3.15
        add_box(bm, (mx, y_mid, (z0 + z1) * 0.5), (0.16, 0.34, (z1 - z0) - ft * 1.9), M_DARK)
        add_box(bm, (mx, y_in + 0.08, (z0 + z1) * 0.5), (0.10, 0.08, (z1 - z0) - ft * 1.9), M_TITAN)

    # Transparent Panoramic Glass Pane (Mat_Bay_Glass — alphaMode=BLEND for Three.js space vista!)
    glass_verts = [bm.verts.new((x, y_mid + 0.05, z)) for (x, z) in inner_oct]
    f_glass = bm.faces.new(glass_verts)
    f_glass.material_index = M_GLASS

    return finalize_mesh("BAY_WINDOW", bm, mat_list)


# =============================================================================
# 4. TROPHY_STAND — Rear-Right Pedestal + #FFB300 Trim + Cup + Ceiling Lamp
# =============================================================================

def build_trophy_stand(mat_list):
    bm = bmesh.new()

    # Positioned cleanly in rear-right alcove (flat ceiling overhead, clear sightline!)
    tx, ty = 8.85, 5.05
    # +42 deg aligns local +Y/-Y trophy handles left-to-right facing the center-front viewer!
    yaw = math.radians(42.0)

    def loc_rot(dx, dy, dz):
        v = Matrix.Rotation(yaw, 3, "Z") @ Vector((dx, dy, dz))
        return (tx + v.x, ty + v.y, dz)

    # --- A. Stepped Pedestal Base (Z: -0.20 -> +1.35) ---
    # Floor base plinth (octagonal chamfered square look via 8-sided cylinder rotated 22.5 deg)
    rot8 = yaw + math.pi / 8.0
    add_cylinder_z(bm, Z_FLOOR, Z_FLOOR + 0.24, tx, ty, 1.38, 1.28, segments=8, mat_idx=M_DARK, rot_offset=rot8)
    # Lower Safety Amber (#FFB300) glowing edge band!
    add_cylinder_z(bm, Z_FLOOR + 0.24, Z_FLOOR + 0.34, tx, ty, 1.24, 1.22, segments=8, mat_idx=M_AMBER, rot_offset=rot8)

    # Tapered pedestal column (Dark Steel + Brushed Titanium corner armor plates)
    add_cylinder_z(bm, Z_FLOOR + 0.34, Z_FLOOR + 1.18, tx, ty, 1.08, 0.94, segments=8, mat_idx=M_PANEL, rot_offset=rot8)
    for k in range(4):
        ang = yaw + k * (math.pi * 0.5)
        r_rib = 0.98
        rx = tx + r_rib * math.cos(ang)
        ry = ty + r_rib * math.sin(ang)
        add_box(bm, (rx, ry, Z_FLOOR + 0.76), (0.14, 0.36, 0.80), M_TITAN, rot_euler=(0.0, 0.0, ang))

    # Upper pedestal collar + Upper Safety Amber (#FFB300) glowing rim band!
    add_cylinder_z(bm, Z_FLOOR + 1.18, Z_FLOOR + 1.32, tx, ty, 1.10, 1.14, segments=8, mat_idx=M_DARK, rot_offset=rot8)
    add_cylinder_z(bm, Z_FLOOR + 1.32, Z_FLOOR + 1.42, tx, ty, 1.16, 1.14, segments=8, mat_idx=M_AMBER, rot_offset=rot8)
    # Top display platter
    z_top = Z_FLOOR + 1.54  # +1.34m
    add_cylinder_z(bm, Z_FLOOR + 1.42, z_top, tx, ty, 1.06, 0.96, segments=8, mat_idx=M_TITAN, rot_offset=rot8)

    # --- B. Sculpted Championship Trophy Cup (Z: +1.34 -> +3.45) ---
    # Trophy plinth base
    add_cylinder_z(bm, z_top, z_top + 0.24, tx, ty, 0.56, 0.48, segments=12, mat_idx=M_DARK)
    add_cylinder_z(bm, z_top + 0.24, z_top + 0.30, tx, ty, 0.48, 0.46, segments=12, mat_idx=M_AMBER)

    # Chalice stem & flared bowl via smooth 20-segment lathe
    cup_profile = [
        (0.36, z_top + 0.30),
        (0.28, z_top + 0.42),
        (0.14, z_top + 0.58),
        (0.16, z_top + 0.82),
        (0.24, z_top + 0.94),
        (0.15, z_top + 1.04),
        (0.42, z_top + 1.24),
        (0.62, z_top + 1.58),
        (0.70, z_top + 1.98),
        (0.74, z_top + 2.10),
        (0.66, z_top + 2.10),  # Rim top lip
        (0.58, z_top + 1.72),  # Inner cup hollow
        (0.34, z_top + 1.34),
        (0.05, z_top + 1.16),
    ]
    add_lathe_z(bm, cup_profile, tx, ty, segments=20, mat_idx=M_TROPHY, cap_bot=True, cap_top=True)

    # Safety Amber champion collar accent band around the trophy bowl rim
    add_annulus_z(bm, z_top + 1.96, z_top + 2.04, tx, ty, 0.70, 0.745, segments=20, mat_idx=M_AMBER)

    # Twin Sculpted Trophy Handles (sweeping C-curves on left & right sides of the cup)
    for side in (-1.0, 1.0):
        local_pts = [
            (0.0, side * 0.64, z_top + 1.94),
            (0.0, side * 0.96, z_top + 1.98),
            (0.0, side * 1.06, z_top + 1.74),
            (0.0, side * 0.94, z_top + 1.46),
            (0.0, side * 0.56, z_top + 1.30),
        ]
        world_pts = [loc_rot(px, py, pz) for (px, py, pz) in local_pts]
        add_pipe_tube(bm, world_pts, radius=0.068, segments=8, mat_idx=M_TROPHY)

    # --- C. Overhead Ceiling Spotlight Fixture (directly above trophy at Z = 8.80) ---
    add_cylinder_z(bm, Z_CEIL - 0.18, Z_CEIL + 0.02, tx, ty, 1.22, 1.30, segments=20, mat_idx=M_DARK)
    add_cylinder_z(bm, Z_CEIL - 0.56, Z_CEIL - 0.18, tx, ty, 0.92, 1.12, segments=20, mat_idx=M_TITAN)
    add_annulus_z(bm, Z_CEIL - 0.64, Z_CEIL - 0.52, tx, ty, 0.80, 0.96, segments=20, mat_idx=M_DARK)
    # Glowing overhead emitter lens pointing straight down onto the trophy
    add_cylinder_z(bm, Z_CEIL - 0.60, Z_CEIL - 0.54, tx, ty, 0.78, 0.78, segments=20, mat_idx=M_CYAN)

    return finalize_mesh("TROPHY_STAND", bm, mat_list)


# =============================================================================
# 5 & 6. BANNER_SLOT_01 (Left -X) & BANNER_SLOT_02 (Right +X)
# =============================================================================

def build_banner_slot(name, side_sign, cy, mat_list):
    """
    Build a vertical sci-fi holographic wall banner with pointed bottom shield tip,
    top/bottom projector bars, glowing Nova Cyan (#00E5FF) perimeter border,
    translucent hologram screen, and floating double-chevron rank emblem.
    side_sign = -1.0 -> Left Wall (-X, facing +X)
    side_sign = +1.0 -> Right Wall (+X, facing -X)
    """
    bm = bmesh.new()

    inward = -side_sign  # +1 for Left Wall, -1 for Right Wall
    wx = side_sign * (X_IN - 0.12)       # Mounted cleanly on interior wall face
    px = wx + inward * 0.24              # Projector plane slightly proud of wall

    bw = 1.85       # Banner width along Y
    half_bw = bw * 0.5
    z_top = 5.55
    z_bot_side = 2.50
    z_tip = 1.90    # Pointed shield bottom tip (matching Concept Art!)

    # Top & Bottom armored projector mounting bars
    add_box(bm, (wx + inward * 0.16, cy, z_top + 0.16), (0.42, bw + 0.34, 0.26), M_DARK)
    add_box(bm, (wx + inward * 0.36, cy, z_top + 0.16), (0.08, bw + 0.18, 0.12), M_TITAN)
    add_box(bm, (wx + inward * 0.39, cy, z_top + 0.04), (0.06, bw - 0.08, 0.06), M_CYAN)

    # Bottom anchor projector node under the pointed tip
    add_box(bm, (wx + inward * 0.14, cy, z_tip - 0.22), (0.36, 0.85, 0.22), M_DARK)
    add_box(bm, (wx + inward * 0.32, cy, z_tip - 0.18), (0.08, 0.55, 0.08), M_TITAN)

    # Outer Dark Steel vertical framing rails on wall behind hologram
    for sy in (-1.0, 1.0):
        add_box(bm, (wx + inward * 0.08, cy + sy * (half_bw + 0.10), (z_top + z_bot_side) * 0.5), (0.16, 0.12, z_top - z_bot_side + 0.2), M_DARK)

    # Glowing Nova Cyan (#00E5FF) Perimeter Border (Shield-Pentagon Frame!)
    border_pts = [
        (px, cy - half_bw, z_top),
        (px, cy + half_bw, z_top),
        (px, cy + half_bw, z_bot_side),
        (px, cy,           z_tip),
        (px, cy - half_bw, z_bot_side),
    ]
    n_b = len(border_pts)
    for i in range(n_b):
        p0 = border_pts[i]
        p1 = border_pts[(i + 1) % n_b]
        add_beam(bm, p0, p1, width=0.065, height=0.085, mat_idx=M_CYAN, up_hint=Vector((1.0, 0.0, 0.0)))

    # Translucent Hologram Field (Mat_Holo_Screen) inset cleanly inside cyan border
    inset = 0.055
    holo_pts = [
        (px - inward * 0.01, cy - (half_bw - inset), z_top - inset),
        (px - inward * 0.01, cy + (half_bw - inset), z_top - inset),
        (px - inward * 0.01, cy + (half_bw - inset), z_bot_side + inset * 0.4),
        (px - inward * 0.01, cy,                     z_tip + inset * 1.2),
        (px - inward * 0.01, cy - (half_bw - inset), z_bot_side + inset * 0.4),
    ]
    if inward < 0:
        holo_pts = list(reversed(holo_pts))
    h_verts = [bm.verts.new(p) for p in holo_pts]
    f_holo = bm.faces.new(h_verts)
    f_holo.material_index = M_HOLO

    # Floating Glowing Nova Cyan Double-Chevron Rank Insignia (matching Concept Art!)
    cx = px + inward * 0.03
    for z_chev in (4.15, 3.45):
        add_beam(bm, (cx, cy - 0.52, z_chev + 0.34), (cx, cy, z_chev - 0.08), 0.05, 0.11, M_CYAN, Vector((1.0, 0.0, 0.0)))
        add_beam(bm, (cx, cy + 0.52, z_chev + 0.34), (cx, cy, z_chev - 0.08), 0.05, 0.11, M_CYAN, Vector((1.0, 0.0, 0.0)))

    # Subtle top & bottom horizontal accent bars on hologram
    add_box(bm, (cx, cy, 4.92), (0.04, 1.18, 0.06), M_CYAN)
    add_box(bm, (cx, cy, 2.78), (0.04, 0.82, 0.05), M_CYAN)

    return finalize_mesh(name, bm, mat_list)


# =============================================================================
# Build, Transform Apply, Save .blend, Export .glb
# =============================================================================

def apply_all_transforms_and_report():
    bpy.ops.object.select_all(action="DESELECT")
    total_tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            obj.select_set(False)

            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris = len(bm.faces)
            bm.free()
            total_tris += tris
            print(f"  [MESH] {obj.name}: {tris} tris")
    print(f"  [TOTAL TRIS] {total_tris}")
    return total_tris


def build_hangar_bay():
    reset_scene()
    mat_list = create_hangar_materials()

    build_main_hall(mat_list)
    build_landing_pad(mat_list)
    build_bay_window(mat_list)
    build_trophy_stand(mat_list)
    build_banner_slot("BANNER_SLOT_01", side_sign=-1.0, cy=1.90, mat_list=mat_list)
    build_banner_slot("BANNER_SLOT_02", side_sign=1.0, cy=1.90, mat_list=mat_list)

    print("=== Hangar_Bay Build Summary ===")
    apply_all_transforms_and_report()

    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"[SAVED BLEND] {BLEND_OUT}")

    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_lights=False,
        export_cameras=False,
        export_extras=True,
    )
    print(f"[EXPORTED GLB] {GLB_OUT}")


# =============================================================================
# Non-Destructive EEVEE Preview Renderer (Interior Perspectives + Cutaway)
# =============================================================================

def _point_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _select_eevee(scene):
    avail = {item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items}
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in avail else "BLENDER_EEVEE_NEXT"


def _add_light(col, name, ltype, loc, target, energy, color, size=2.0, spot_deg=45.0):
    ld = bpy.data.lights.new(name=name, type=ltype)
    ld.energy = energy
    ld.color = color
    if ltype == "AREA":
        ld.size = size
    elif ltype == "SPOT":
        ld.spot_size = math.radians(spot_deg)
        ld.spot_blend = 0.45
        ld.shadow_soft_size = 0.45
    lo = bpy.data.objects.new(name, ld)
    lo.location = Vector(loc)
    if target is not None:
        _point_at(lo, target)
    col.objects.link(lo)
    return lo


def _build_space_vista_backdrop(col):
    """Temporary starry space nebula + planet horizon outside BAY_WINDOW to verify glass transparency!"""
    # Deep starry sky backdrop curved plane behind Y = +24m
    bm = bmesh.new()
    # Backdrop dome/billboard — Deep starry night space so BAY_WINDOW transparency is unmistakable
    mat_space = bpy.data.materials.new("_TMP_Space_BG")
    mat_space.use_nodes = True
    nt = mat_space.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.8
    noise.inputs["Detail"].default_value = 5.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.42
    ramp.color_ramp.elements[0].color = (0.003, 0.006, 0.018, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.018, 0.055, 0.135, 1.0)

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 140.0
    star_ramp = nt.nodes.new("ShaderNodeValToRGB")
    star_ramp.color_ramp.elements[0].position = 0.0
    star_ramp.color_ramp.elements[0].color = (1.0, 0.98, 1.0, 1.0)
    star_ramp.color_ramp.elements[1].position = 0.055
    star_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)

    mix_add = nt.nodes.new("ShaderNodeMix")
    mix_add.data_type = "RGBA"
    mix_add.blend_type = "ADD"
    mix_add.inputs["Factor"].default_value = 1.0

    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(tex_coord.outputs["Object"], vor.inputs["Vector"])
    nt.links.new(vor.outputs["Distance"], star_ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_add.inputs["A"])
    nt.links.new(star_ramp.outputs["Color"], mix_add.inputs["B"])
    nt.links.new(mix_add.outputs["Result"], emit.inputs["Color"])
    emit.inputs["Strength"].default_value = 1.6
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    add_box(bm, (0.0, 26.0, 5.0), (46.0, 0.2, 26.0), 0)
    mesh = bpy.data.meshes.new("_TMP_Space_Backdrop")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_space)
    bg_obj = bpy.data.objects.new("_TMP_Space_Backdrop", mesh)
    col.objects.link(bg_obj)

    # Glowing curved planet horizon peeking through lower-right of BAY_WINDOW
    bm_p = bmesh.new()
    bmesh.ops.create_uvsphere(bm_p, u_segments=32, v_segments=20, radius=7.5, matrix=Matrix.Translation((5.5, 22.0, -2.5)))
    m_planet = make_material("_TMP_Planet", "#0F3D6E", metallic=0.05, roughness=0.55, emission_hex="#1B6AA8", emission_strength=0.45)
    mesh_p = bpy.data.meshes.new("_TMP_Planet")
    bm_p.to_mesh(mesh_p)
    bm_p.free()
    mesh_p.materials.append(m_planet)
    for p in mesh_p.polygons:
        p.use_smooth = True
    p_obj = bpy.data.objects.new("_TMP_Planet", mesh_p)
    col.objects.link(p_obj)
    return bg_obj, p_obj


def _create_cutaway_mesh(src_obj, col):
    """Create an in-memory cutaway copy of MAIN_HALL slicing away front -Y wall & roof skin."""
    bm = bmesh.new()
    bm.from_mesh(src_obj.data)

    # 1. Slice away front wall (Y < -6.85) so full interior is visible from front-3/4 cutaway
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        plane_co=(0.0, -6.85, 0.0),
        plane_no=(0.0, 1.0, 0.0),
        clear_inner=True,
        clear_outer=False,
    )
    # 2. Slice away roof slab & flat ceiling slats (Z > 8.62) leaving open truss girders exposed!
    geom2 = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom2,
        plane_co=(0.0, 0.0, 8.62),
        plane_no=(0.0, 0.0, -1.0),
        clear_inner=True,
        clear_outer=False,
    )

    cut_mesh = bpy.data.meshes.new("_TMP_MAIN_HALL_CUTAWAY")
    bm.to_mesh(cut_mesh)
    bm.free()
    for m in src_obj.data.materials:
        cut_mesh.materials.append(m)
    cut_obj = bpy.data.objects.new("_TMP_MAIN_HALL_CUTAWAY", cut_mesh)
    col.objects.link(cut_obj)
    return cut_obj


def render_previews():
    """
    Render Interior Perspectives & Cutaway preview PNGs (in-memory only — never re-saves .blend!).
    """
    os.makedirs(RENDER_DIR, exist_ok=True)
    scene = bpy.context.scene
    _select_eevee(scene)

    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 48

    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    try:
        scene.view_settings.view_transform = "AgX"
    except TypeError:
        scene.view_settings.view_transform = "Standard"

    # Dark Space / Atmospheric Studio World
    world = bpy.data.worlds.new("_TMP_Hangar_World")
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.04, 0.06, 0.10, 1.0)
    bg.inputs["Strength"].default_value = 0.75
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = world

    rig_col = bpy.data.collections.new("_TMP_RENDER_RIG")
    scene.collection.children.link(rig_col)

    space_bg, space_planet = _build_space_vista_backdrop(rig_col)

    # Interior Hangar Studio Lighting (temporary — never saved into .blend or .glb!)
    # 1. Cool overhead main bay area lights (2 bays)
    _add_light(rig_col, "_L_MainBay_F", "AREA", (0.0, -2.5, 7.3), (0.0, 0.5, 0.0), 1800.0, (0.82, 0.93, 1.0), size=6.5)
    _add_light(rig_col, "_L_MainBay_R", "AREA", (0.0,  3.5, 7.3), (0.0, 2.0, 0.0), 1600.0, (0.78, 0.92, 1.0), size=6.0)
    # 2. Cool rim fill from Bay Window side
    _add_light(rig_col, "_L_WindowFill", "AREA", (0.0, 7.6, 4.2), (0.0, -2.0, 1.5), 1100.0, (0.68, 0.88, 1.0), size=5.5)
    # 3. Dramatic Trophy Stand Overhead Spotlight!
    _add_light(rig_col, "_L_TrophySpot", "SPOT", (8.85, 5.05, 8.15), (8.85, 5.05, 1.6), 3400.0, (0.88, 0.96, 1.0), spot_deg=34.0)
    # 4. Warm Amber accent bounce near Trophy pedestal
    _add_light(rig_col, "_L_TrophyAmber", "AREA", (7.4, 3.8, 1.6), (8.85, 5.05, 1.4), 180.0, (1.0, 0.72, 0.25), size=1.4)
    # 5. Side fill lights so dark steel walls, crates & pipes show crisp metallic bevels
    _add_light(rig_col, "_L_LeftFill", "AREA", (-6.2, -1.5, 4.2), (-11.0, 1.5, 3.0), 650.0, (0.76, 0.90, 1.0), size=4.0)
    _add_light(rig_col, "_L_RightFill", "AREA", (6.2, -1.5, 4.2), (11.0, 1.5, 3.0), 650.0, (0.76, 0.90, 1.0), size=4.0)

    cam_data = bpy.data.cameras.new("_TMP_Cam")
    cam_data.clip_start = 0.05
    cam_data.clip_end = 200.0
    cam_obj = bpy.data.objects.new("_TMP_Cam", cam_data)
    rig_col.objects.link(cam_obj)
    scene.camera = cam_obj

    interior_shots = [
        # (filename_suffix, cam_loc, target, lens_mm)
        # Hero View 01: Front-Left looking toward LANDING_PAD, BAY_WINDOW, TROPHY_STAND, BANNER_SLOT_02 & Girders
        ("Interior_01", (-6.8, -6.9, 2.75), (2.4, 3.6, 2.65), 22.0),
        # Hero View 02: Front-Right looking toward LANDING_PAD, BAY_WINDOW, BANNER_SLOT_01, Wall Pipes & Crates
        ("Interior_02", (7.4, -7.7, 2.90), (-3.0, 1.5, 2.25), 20.0),
        # Symmetrical Center Wide View showing all 6 raycaster targets together
        ("Interior_Center", (0.0, -7.6, 3.15), (0.0, 3.5, 2.85), 18.0),
    ]

    for suffix, loc, tgt, lens in interior_shots:
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        _point_at(cam_obj, tgt)
        out_path = os.path.join(RENDER_DIR, f"Hangar_Bay_{suffix}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[NOVA RENDER] Saved {out_path}")

    # --- Cutaway View (slices away front -Y wall & top roof skin in-memory!) ---
    space_bg.hide_render = True
    space_planet.hide_render = True
    main_hall = bpy.data.objects["MAIN_HALL"]
    main_hall.hide_render = True
    cut_obj = _create_cutaway_mesh(main_hall, rig_col)

    # Clean dark-steel studio background for the architectural cutaway silhouette
    bg.inputs["Color"].default_value = (0.09, 0.13, 0.19, 1.0)
    bg.inputs["Strength"].default_value = 1.05
    _add_light(rig_col, "_L_CutKey", "AREA", (-14.0, -22.0, 18.0), (0.0, 1.0, 2.0), 12000.0, (1.0, 0.98, 0.96), size=14.0)
    _add_light(rig_col, "_L_CutFill", "AREA", (18.0, -18.0, 14.0), (0.0, 1.0, 2.0), 6500.0, (0.82, 0.92, 1.0), size=12.0)

    cam_data.lens = 28.0
    cam_obj.location = Vector((-13.5, -21.5, 13.5))
    _point_at(cam_obj, (0.6, 1.4, 2.4))
    cut_path = os.path.join(RENDER_DIR, "Hangar_Bay_Cutaway.png")
    scene.render.filepath = cut_path
    bpy.ops.render.render(write_still=True)
    print(f"[NOVA RENDER] Saved {cut_path}")

    # Restore visibility just in case
    cut_obj.hide_render = True
    main_hall.hide_render = False


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--render", action="store_true", help="Render interior & cutaway preview PNGs")
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    build_hangar_bay()
    if args.render:
        render_previews()
