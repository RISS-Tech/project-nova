"""
PROJECT NOVA — Hero Stealth Sniper: Ship_Phantom (CLASS 03: Stealth / Sniper)
Reference Contract (calibrated from Ship_Velocity_Stats.txt, Ship_Titan_Stats.txt & AssetLoader.js):
  - Forward Axis: +Y Forward in Blender -> -Z Forward in glTF/Three.js (+Z Up -> +Y Up)
  - Scale Target: Sleek, flat, angular faceted stealth silhouette, elongated by twin-prong railgun
      * Width  (X):               9.8m – 10.6m  (target ~10.20m)
      * Height (Blender Z/glTF Y): 2.5m – 2.9m  (target ~2.70m)
      * Length (Blender Y/glTF Z): 12.2m – 13.0m (target ~12.60m)
  - Origin (0, 0, 0): Wheel Base Ground Line (Z = 0.000 in Blender / Y = 0.000 in glTF)
      * Every wheel center satisfies r = hypot(x, y) <= 3.22m (< 3.58m Hangar LANDING_PAD radius)
  - Modular Meshes:
      * Body_Hull    — Faceted stealth fuselage, recessed dorsal energy core bay,
                       split twin-prong railgun lance with glowing center channel,
                       multi-pronged forward-swept stealth canard blades + outer delta wings,
                       twin cantilevered V-tails
      * Canopy_Glass — Flush armored diamond-faceted stealth cockpit visor + blast mullions
      * Engine_L     — Left angular stealth nacelle & flat rectangular 2D vector-thrust nozzle
      * Engine_R     — Right angular stealth nacelle & flat rectangular 2D vector-thrust nozzle
      * Landing_Gear — Independent 3-point stealth tricycle gear in its own Collection (hideable!)
  - Attachment Empties (exact AssetLoader.js naming):
      * FX_Core
      * Muzzle_Primary_L, Muzzle_Primary_R
      * Muzzle_Rail_Center
      * FX_Thruster_L, FX_Thruster_R
  - Budget: Game-ready Low-to-Mid Poly (2,000 – 3,400 tris, strictly <= 3,500 mobile cap)
  - Palette: Matte Stealth Obsidian (#181B26) / Deep Carbon-Slate (#2A2F42)
             + Electric Violet (#8E44EC) / Amethyst Purple (#B566FF)
             + AgX-tuned Neon Violet / Magenta Emissive (#A838FF / #C84BFF)

Usage (Blender 5.3.1 CLI):
  blender -b --python build_ship_phantom.py
"""

import math
import os
import shutil
import bpy
import bmesh
from mathutils import Matrix, Vector


BLEND_OUT = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Ships\Ship_Phantom.blend"
GLB_OUT = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Ships\Ship_Phantom.glb"
WEB_GLB_OUT = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\models\ships\Ship_Phantom.glb"

# Vertical datum: Wheel Base Ground Line = Z 0.000
# Sleek low-profile stealth fuselage centerline sits at Z = 1.32m (vs Velocity 1.45m, Titan 1.65m)
# V-tails peak at Z ~ 2.68m (total height ~2.68m, cleanly flatter than Velocity 3.21m & Titan 3.87m)
Z_HULL = 1.32


# =============================================================================
# Color & Material Helpers (PHANTOM Stealth Obsidian + Violet/Magenta PBR)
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
    metallic=0.45,
    roughness=0.48,
    coat=0.0,
    emission_hex=None,
    emission_strength=0.0,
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

    return mat


def create_phantom_materials():
    """Matte radar-absorbent stealth PBR + AgX-tuned Electric Violet / Magenta Emissive."""
    return [
        # 0: Matte Stealth Obsidian — radar-absorbent primary armor
        make_material("Mat_Phantom_Obsidian", "#151822", metallic=0.38, roughness=0.58, coat=0.06),
        # 1: Deep Carbon-Slate — faceted secondary armor slabs
        make_material("Mat_Phantom_CarbonSlate", "#262B3D", metallic=0.48, roughness=0.46, coat=0.12),
        # 2: Dark Frame — underframe, railgun breech, exhaust baffles, gear struts
        make_material("Mat_Phantom_DarkFrame", "#0F111A", metallic=0.55, roughness=0.52),
        # 3: Electric Violet — signature PHANTOM armor stripes & wing trims (rich under AgX)
        make_material("Mat_Phantom_Violet", "#7B2FE0", metallic=0.34, roughness=0.32, coat=0.25),
        # 4: Amethyst Purple — crisp angular highlight chevrons
        make_material("Mat_Phantom_Amethyst", "#A64DFF", metallic=0.30, roughness=0.28, coat=0.28),
        # 5: Neon Violet Emissive — AgX-tuned (deep vivid violet, no pale lilac washout)
        make_material(
            "Mat_Glow_Violet", "#9222FF",
            metallic=0.05, roughness=0.14,
            emission_hex="#9222FF", emission_strength=2.5,
        ),
        # 6: Neon Magenta Emissive — railgun rails, sniper core & inner exhaust slot
        make_material(
            "Mat_Glow_Magenta", "#C42BFF",
            metallic=0.05, roughness=0.12,
            emission_hex="#C42BFF", emission_strength=3.0,
        ),
        # 7: Smoked Armored Stealth Canopy Glass
        make_material(
            "Mat_Canopy_Phantom", "#140C24",
            metallic=0.48, roughness=0.07, coat=0.95,
            emission_hex="#8A2EFF", emission_strength=0.28,
        ),
        # 8: Stealth Chrome Alloy — railgun guide rods & oleo pistons
        make_material("Mat_Chrome_Stealth", "#8A94AB", metallic=0.90, roughness=0.18, coat=0.15),
        # 9: Stealth Tire Rubber
        make_material("Mat_Tire_Rubber", "#11131A", metallic=0.04, roughness=0.86),
    ]


M_OBSIDIAN = 0
M_SLATE = 1
M_DARK = 2
M_VIOLET = 3
M_AMETHYST = 4
M_GLOW_V = 5
M_GLOW_M = 6
M_CANOPY = 7
M_CHROME = 8
M_TIRE = 9


# =============================================================================
# BMesh Geometry Helpers (Sharp Faceted Mirror-X Symmetry for +Y Forward)
# =============================================================================

def add_loft(bm, profiles, mat_idx=0, cap_start=True, cap_end=True, smooth=False):
    rings = [[bm.verts.new(Vector(p)) for p in prof] for prof in profiles]
    n = len(rings[0])
    faces = []
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(n):
            j = (i + 1) % n
            try:
                f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
                f.material_index = mat_idx
                f.smooth = smooth
                faces.append(f)
            except ValueError:
                pass
    if cap_start and n >= 3:
        try:
            f = bm.faces.new(list(reversed(rings[0])))
            f.material_index = mat_idx
            f.smooth = smooth
            faces.append(f)
        except ValueError:
            pass
    if cap_end and n >= 3:
        try:
            f = bm.faces.new(rings[-1])
            f.material_index = mat_idx
            f.smooth = smooth
            faces.append(f)
        except ValueError:
            pass
    return faces


def mirror_profile_x(prof):
    return [(-x, y, z) for (x, y, z) in reversed(prof)]


def add_mirrored_loft(bm, profiles, mat_idx=0, cap_start=True, cap_end=True, smooth=False):
    f1 = add_loft(bm, profiles, mat_idx=mat_idx, cap_start=cap_start, cap_end=cap_end, smooth=smooth)
    mir = [mirror_profile_x(p) for p in profiles]
    f2 = add_loft(bm, mir, mat_idx=mat_idx, cap_start=cap_start, cap_end=cap_end, smooth=smooth)
    return f1 + f2


def add_prism(bm, xy_pts, z_bot, z_top, mat_idx=0):
    """Create a sharp faceted prism by extruding a 2D (x, y) polygon from z_bot to z_top."""
    bot_v = [bm.verts.new(Vector((x, y, z_bot))) for (x, y) in xy_pts]
    top_v = [bm.verts.new(Vector((x, y, z_top))) for (x, y) in xy_pts]
    n = len(xy_pts)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        try:
            f = bm.faces.new((bot_v[i], bot_v[j], top_v[j], top_v[i]))
            f.material_index = mat_idx
            f.smooth = False
            faces.append(f)
        except ValueError:
            pass
    try:
        fb = bm.faces.new(list(reversed(bot_v)))
        fb.material_index = mat_idx
        fb.smooth = False
        faces.append(fb)
    except ValueError:
        pass
    try:
        ft = bm.faces.new(top_v)
        ft.material_index = mat_idx
        ft.smooth = False
        faces.append(ft)
    except ValueError:
        pass
    return faces


def add_mirrored_prism(bm, xy_pts, z_bot, z_top, mat_idx=0):
    f1 = add_prism(bm, xy_pts, z_bot, z_top, mat_idx=mat_idx)
    mir = [(-x, y) for (x, y) in reversed(xy_pts)]
    f2 = add_prism(bm, mir, z_bot, z_top, mat_idx=mat_idx)
    return f1 + f2


def add_slab_between(bm, top_pts, bot_pts, mat_idx=0):
    """Create a faceted quad/polygon slab from explicit 3D top and bottom vertex loops."""
    n = len(top_pts)
    top_v = [bm.verts.new(Vector(p)) for p in top_pts]
    bot_v = [bm.verts.new(Vector(p)) for p in bot_pts]
    faces = []
    for i in range(n):
        j = (i + 1) % n
        try:
            f = bm.faces.new((bot_v[i], bot_v[j], top_v[j], top_v[i]))
            f.material_index = mat_idx
            f.smooth = False
            faces.append(f)
        except ValueError:
            pass
    try:
        fb = bm.faces.new(list(reversed(bot_v)))
        fb.material_index = mat_idx
        fb.smooth = False
        faces.append(fb)
    except ValueError:
        pass
    try:
        ft = bm.faces.new(top_v)
        ft.material_index = mat_idx
        ft.smooth = False
        faces.append(ft)
    except ValueError:
        pass
    return faces


def add_mirrored_slab(bm, top_pts, bot_pts, mat_idx=0):
    f1 = add_slab_between(bm, top_pts, bot_pts, mat_idx=mat_idx)
    mir_top = [(-x, y, z) for (x, y, z) in reversed(top_pts)]
    mir_bot = [(-x, y, z) for (x, y, z) in reversed(bot_pts)]
    f2 = add_slab_between(bm, mir_top, mir_bot, mat_idx=mat_idx)
    return f1 + f2


def add_box(bm, center, size, mat_idx=0, rot_euler=(0.0, 0.0, 0.0)):
    mat = Matrix.Translation(Vector(center))
    if any(rot_euler):
        mat = (
            mat
            @ Matrix.Rotation(rot_euler[2], 4, "Z")
            @ Matrix.Rotation(rot_euler[1], 4, "Y")
            @ Matrix.Rotation(rot_euler[0], 4, "X")
        )
    xf = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=xf)
    vset = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for f in faces:
        f.material_index = mat_idx
        f.smooth = False
    return faces


def add_beam(bm, p0, p1, width, height, mat_idx=0, up_hint=Vector((0.0, 1.0, 0.0))):
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-5:
        return []
    z_dir = axis.normalized()
    if abs(z_dir.dot(up_hint)) > 0.98:
        up_hint = Vector((1.0, 0.0, 0.0))
    x_dir = up_hint.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()
    rot_m = Matrix((
        (x_dir.x, y_dir.x, z_dir.x, 0.0),
        (x_dir.y, y_dir.y, z_dir.y, 0.0),
        (x_dir.z, y_dir.z, z_dir.z, 0.0),
        (0.0,     0.0,     0.0,     1.0),
    ))
    mid = (v0 + v1) * 0.5
    xf = Matrix.Translation(mid) @ rot_m @ Matrix.Diagonal((width, height, length, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=xf)
    vset = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for f in faces:
        f.material_index = mat_idx
        f.smooth = False
    return faces


def add_cylinder_axis(bm, p0, p1, r0, r1, segments=12, mat_idx=0, cap0=True, cap1=True, smooth=False):
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    if axis.length < 1e-5:
        return []
    z_dir = axis.normalized()
    up = Vector((0.0, 0.0, 1.0)) if abs(z_dir.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    u_dir = up.cross(z_dir).normalized()
    v_dir = z_dir.cross(u_dir).normalized()

    ring0, ring1 = [], []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments
        radial = u_dir * math.cos(ang) + v_dir * math.sin(ang)
        ring0.append(bm.verts.new(v0 + radial * r0))
        ring1.append(bm.verts.new(v1 + radial * r1))

    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        f = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f.material_index = mat_idx
        f.smooth = smooth
        faces.append(f)
    if cap0 and r0 > 1e-4:
        f0 = bm.faces.new(list(reversed(ring0)))
        f0.material_index = mat_idx
        f0.smooth = smooth
        faces.append(f0)
    if cap1 and r1 > 1e-4:
        f1 = bm.faces.new(ring1)
        f1.material_index = mat_idx
        f1.smooth = smooth
        faces.append(f1)
    return faces


def finalize_mesh(name, bm, mat_list, collection=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for m in mat_list:
        mesh.materials.append(m)
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    target_col = collection if collection else bpy.context.scene.collection
    target_col.objects.link(obj)
    return obj


def add_empty(name, loc, size=0.45):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = size
    e.location = Vector(loc)
    bpy.context.scene.collection.objects.link(e)
    return e


# =============================================================================
# 1. Body_Hull — Faceted Stealth Fuselage, Twin-Prong Railgun Lance,
#                Multi-Pronged Forward-Swept Wings & Twin Cantilevered V-Tails
# =============================================================================

def build_body_hull(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL  # 1.32m

    # --- A. Sleek Faceted Diamond-Chine Stealth Fuselage (Y: -4.90 -> +4.70) ---
    # Sharp horizontal chines cut radar cross-section and keep profile dramatically flat
    def chine_hex(y, wt, wm, wb, zt, zc, zb):
        return [
            (-wt, y, z0 + zt),
            ( wt, y, z0 + zt),
            ( wm, y, z0 + zc),
            ( wb, y, z0 + zb),
            (-wb, y, z0 + zb),
            (-wm, y, z0 + zc),
        ]

    fuselage_profiles = [
        chine_hex( 4.70, 0.34, 0.72, 0.42,  0.14, -0.02, -0.18),  # Nose railgun yoke
        chine_hex( 3.25, 0.64, 1.24, 0.86,  0.34,  0.00, -0.32),  # Forward stealth glacis
        chine_hex( 1.20, 0.92, 1.78, 1.26,  0.48,  0.02, -0.40),  # Cockpit flanking shoulder
        chine_hex(-1.35, 1.12, 1.98, 1.40,  0.50,  0.02, -0.40),  # Widest mid-body chine
        chine_hex(-3.65, 1.04, 1.76, 1.28,  0.44,  0.02, -0.36),  # Aft engine bay blend
        chine_hex(-4.90, 0.86, 1.38, 1.02,  0.34,  0.02, -0.28),  # Rear tail bulkhead
    ]
    add_loft(bm, fuselage_profiles, mat_idx=M_OBSIDIAN)

    # Faceted Upper Carapace Armor Deck Plates (Carbon-Slate layering)
    carapace_fwd = [
        [(-0.34, 4.45, z0 + 0.18), (0.34, 4.45, z0 + 0.18), (0.56, 4.45, z0 + 0.08), (-0.56, 4.45, z0 + 0.08)],
        [(-0.62, 3.15, z0 + 0.40), (0.62, 3.15, z0 + 0.40), (0.94, 3.15, z0 + 0.24), (-0.94, 3.15, z0 + 0.24)],
    ]
    add_loft(bm, carapace_fwd, mat_idx=M_SLATE)

    # Flat Stealth Dorsal Spine Deck behind Canopy (Y: +0.35 -> -4.55)
    spine_deck = [
        [(-0.66,  0.35, z0 + 0.56), (0.66,  0.35, z0 + 0.56), (1.06,  0.35, z0 + 0.44), (-1.06,  0.35, z0 + 0.44)],
        [(-0.84, -1.65, z0 + 0.58), (0.84, -1.65, z0 + 0.58), (1.18, -1.65, z0 + 0.46), (-1.18, -1.65, z0 + 0.46)],
        [(-0.74, -3.75, z0 + 0.52), (0.74, -3.75, z0 + 0.52), (1.04, -3.75, z0 + 0.40), (-1.04, -3.75, z0 + 0.40)],
        [(-0.56, -4.60, z0 + 0.42), (0.56, -4.60, z0 + 0.42), (0.84, -4.60, z0 + 0.30), (-0.84, -4.60, z0 + 0.30)],
    ]
    add_loft(bm, spine_deck, mat_idx=M_SLATE)

    # Recessed Dorsal Energy Core Bay (directly above FX_Core) with dark baffle ribs over neon glow
    add_box(bm, (0.0, -0.55, z0 + 0.59), (0.98, 1.85, 0.08), M_DARK)
    add_box(bm, (0.0, -0.55, z0 + 0.62), (0.68, 1.50, 0.05), M_GLOW_V)
    add_box(bm, (0.0, -0.55, z0 + 0.64), (0.24, 1.32, 0.05), M_GLOW_M)
    for k in range(5):
        by = 0.08 - k * 0.31
        add_box(bm, (0.0, by, z0 + 0.67), (0.82, 0.09, 0.05), M_OBSIDIAN)
    # Diamond core reticle cap
    core_cap_pts = [(0.0, -0.18), (0.24, -0.55), (0.0, -0.92), (-0.24, -0.55)]
    add_prism(bm, core_cap_pts, z0 + 0.66, z0 + 0.72, M_VIOLET)
    add_prism(bm, [(0.0, -0.34), (0.12, -0.55), (0.0, -0.76), (-0.12, -0.55)], z0 + 0.70, z0 + 0.75, M_GLOW_M)

    # Aft Dorsal Sniper Capacitor Spine Ridge (Y: -1.75 -> -4.45)
    add_box(bm, (0.0, -3.10, z0 + 0.59), (0.38, 2.55, 0.08), M_DARK)
    add_box(bm, (0.0, -3.10, z0 + 0.63), (0.12, 2.25, 0.04), M_GLOW_V)
    # Sharp aft center tail sting / ECM sensor blade
    sting_pts = [(-0.28, -4.55), (0.28, -4.55), (0.10, -5.25), (0.0, -5.42), (-0.10, -5.25)]
    add_prism(bm, sting_pts, z0 + 0.08, z0 + 0.24, M_DARK)
    add_box(bm, (0.0, -5.00, z0 + 0.22), (0.08, 0.52, 0.06), M_AMETHYST)

    # Diagonal Electric Violet dorsal shoulder stripes + forward nose chevron
    for sx in (-1.0, 1.0):
        sh_top = [
            (sx * 0.72,  0.20, z0 + 0.58),
            (sx * 1.02,  0.20, z0 + 0.49),
            (sx * 1.14, -2.55, z0 + 0.49),
            (sx * 0.88, -2.55, z0 + 0.59),
        ]
        sh_bot = [(p[0], p[1], p[2] - 0.06) for p in sh_top]
        add_slab_between(bm, sh_top if sx > 0 else list(reversed(sh_top)), sh_bot if sx > 0 else list(reversed(sh_bot)), M_VIOLET)

        # Glowing side stealth chine slot running along mid-hull flank
        add_box(bm, (sx * 1.72, -0.25, z0 + 0.14), (0.08, 2.65, 0.06), M_GLOW_V, rot_euler=(0.0, 0.0, math.radians(-3.5 * sx)))
        add_box(bm, (sx * 1.66,  1.65, z0 + 0.10), (0.08, 1.25, 0.06), M_AMETHYST, rot_euler=(0.0, 0.0, math.radians(-12.0 * sx)))

    # --- B. Flat Stealth Belly Plate & Ventral Cooling Strakes ---
    belly_pts = [
        (-0.38,  4.50), ( 0.38,  4.50),
        ( 1.28,  1.25), ( 1.40, -1.35),
        ( 1.05, -4.60), (-1.05, -4.60),
        (-1.40, -1.35), (-1.28,  1.25),
    ]
    add_prism(bm, belly_pts, z0 - 0.44, z0 - 0.34, M_DARK)
    add_box(bm, (0.0, -0.35, z0 - 0.45), (0.58, 3.60, 0.05), M_OBSIDIAN)
    add_box(bm, (0.0, -0.35, z0 - 0.46), (0.16, 2.40, 0.04), M_GLOW_V)

    # --- C. Split Twin-Prong Railgun Lance (Y: +1.60 -> +7.00m!) ---
    # Open central channel ~0.56m wide with glowing magnetic accelerator rails
    # Recessed Sniper Plasma Emitter Core at Y = +4.68m
    add_box(bm, (0.0, 4.62, z0 - 0.04), (0.64, 0.48, 0.24), M_DARK)
    add_box(bm, (0.0, 4.86, z0 - 0.04), (0.42, 0.12, 0.14), M_GLOW_M)
    add_cylinder_axis(bm, (0.0, 4.78, z0 - 0.04), (0.0, 5.05, z0 - 0.04), 0.10, 0.06, segments=8, mat_idx=M_GLOW_M)

    # Main Twin Angular Railgun Prongs (Mirror-X)
    def prong_prof(y, x_in, x_out, z_top, z_bot, z_mid):
        return [
            (x_in,  y, z0 + z_top),
            (x_out, y, z0 + z_mid + 0.05),
            (x_out, y, z0 + z_mid - 0.07),
            (x_in,  y, z0 + z_bot),
            (x_in - 0.03, y, z0 + z_mid - 0.02),
        ]

    rail_profiles = [
        prong_prof(1.60, 0.46, 0.92,  0.22, -0.26, -0.02),  # Heavy breech anchor inside nose
        prong_prof(3.55, 0.36, 0.88,  0.18, -0.24, -0.03),  # Forward shoulder exit
        prong_prof(4.75, 0.30, 0.78,  0.14, -0.20, -0.04),  # Mid accelerator section
        prong_prof(6.15, 0.28, 0.66,  0.09, -0.15, -0.04),  # Tapered forward lance
        prong_prof(7.00, 0.30, 0.46,  0.02, -0.09, -0.04),  # Razor sniper prong tip
    ]
    add_mirrored_loft(bm, rail_profiles, mat_idx=M_SLATE)

    for sx in (-1.0, 1.0):
        # Outer obsidian stealth shroud panels along breech-to-mid lance
        add_box(bm, (sx * 0.80, 3.65, z0 - 0.02), (0.16, 2.30, 0.24), M_OBSIDIAN, rot_euler=(0.0, 0.0, math.radians(-2.5 * sx)))
        # Inner continuous glowing Neon Magenta magnetic accelerator rail lining the open gap
        add_box(bm, (sx * 0.30, 5.45, z0 - 0.04), (0.06, 2.85, 0.11), M_GLOW_M)
        # Secondary thin Violet dorsal lance energy strip
        add_box(bm, (sx * 0.50, 5.35, z0 + 0.12), (0.07, 2.55, 0.04), M_VIOLET, rot_euler=(0.0, 0.0, math.radians(-2.5 * sx)))
        add_box(bm, (sx * 0.44, 6.25, z0 + 0.08), (0.05, 1.15, 0.04), M_AMETHYST, rot_euler=(0.0, 0.0, math.radians(-3.2 * sx)))
        # Outer precision chrome guide rod tucked beside each rail prong
        add_cylinder_axis(bm, (sx * 0.56, 3.35, z0 - 0.16), (sx * 0.42, 6.72, z0 - 0.08), 0.045, 0.032, segments=6, mat_idx=M_CHROME)
        # Muzzle tip glow capacitor node right behind Muzzle_Primary_L / R
        add_box(bm, (sx * 0.38, 6.96, z0 - 0.04), (0.10, 0.10, 0.08), M_GLOW_M)

        # 3 Pairs of Angular Electromagnetic Accelerator Coil Collars / Fins
        for cy, cw, ch in ((4.25, 0.24, 0.30), (5.20, 0.20, 0.25), (6.05, 0.16, 0.19)):
            px = sx * (0.52 if cy < 5.0 else (0.48 if cy < 5.8 else 0.44))
            add_box(bm, (px, cy, z0 - 0.03), (cw, 0.26, ch), M_DARK)
            add_box(bm, (px, cy + 0.03, z0 - 0.03), (cw + 0.04, 0.07, ch - 0.06), M_GLOW_V)

    # Lower structural bridge bar beneath the railgun breech (keeps gap open above!)
    add_box(bm, (0.0, 3.45, z0 - 0.26), (0.98, 0.46, 0.10), M_DARK)
    add_box(bm, (0.0, 4.35, z0 - 0.22), (0.72, 0.28, 0.08), M_DARK)

    # --- D. Multi-Pronged Forward-Swept Stealth Canard Blades (Matching PHANTOM Icon!) ---
    # Sweeping sharply forward & outward to X = ±3.25m, Y = +3.32m with clean concave root
    canard_root_top = [
        (1.05,  2.15, z0 + 0.14),
        (2.42,  1.25, z0 + 0.08),
        (3.26,  3.32, z0 + 0.02),  # Razor forward-swept blade tip!
        (2.60,  2.72, z0 + 0.06),
        (1.52,  0.30, z0 + 0.16),
        (1.00,  0.75, z0 + 0.18),
    ]
    canard_root_bot = [(x, y, z - 0.16) for (x, y, z) in canard_root_top]
    add_mirrored_slab(bm, canard_root_top, canard_root_bot, M_OBSIDIAN)

    # Carbon-Slate armored dorsal plate + Electric Violet razor leading edge on canards
    canard_slate_top = [
        (1.42,  1.78, z0 + 0.16),
        (2.34,  1.46, z0 + 0.11),
        (3.04,  2.96, z0 + 0.05),
        (2.54,  2.42, z0 + 0.09),
        (1.66,  0.78, z0 + 0.17),
    ]
    canard_slate_bot = [(x, y, z - 0.05) for (x, y, z) in canard_slate_top]
    add_mirrored_slab(bm, canard_slate_top, canard_slate_bot, M_SLATE)

    # Crisp edge-aligned Violet & Amethyst trim strips on forward-swept blades
    for sx in (-1.0, 1.0):
        add_beam(bm, (sx * 1.46, 2.04, z0 + 0.05), (sx * 3.16, 3.22, z0 - 0.02), 0.10, 0.06, M_VIOLET)
        add_beam(bm, (sx * 2.46, 1.42, z0 + 0.02), (sx * 3.18, 3.22, z0 - 0.03), 0.07, 0.05, M_AMETHYST)
        add_beam(bm, (sx * 2.12, 1.38, z0 + 0.11), (sx * 2.92, 2.74, z0 + 0.05), 0.05, 0.04, M_GLOW_V)

    # --- E. Outer Swept Delta Stealth Main Wings (Total Wingspan = 10.20m, X: -5.10 -> +5.10) ---
    # Angular stealth W-notched / sawtooth trailing edge inspired by PHANTOM Hangar SVG
    main_wing_top = [
        (1.62,  0.85, z0 + 0.16),
        (3.08, -0.55, z0 + 0.10),
        (5.10, -2.55, z0 + 0.02),  # Outer razor wingtip (X = ±5.10m => Width = 10.20m!)
        (4.82, -3.10, z0 + 0.00),
        (3.45, -2.42, z0 + 0.06),  # Stealth sawtooth W-notch inward!
        (2.85, -3.55, z0 + 0.10),  # Mid trailing prong
        (1.58, -2.85, z0 + 0.18),  # Root notch blending to nacelle
    ]
    main_wing_bot = [
        (1.62,  0.85, z0 - 0.12),
        (3.08, -0.55, z0 - 0.08),
        (5.10, -2.55, z0 - 0.05),
        (4.82, -3.10, z0 - 0.06),
        (3.45, -2.42, z0 - 0.08),
        (2.85, -3.55, z0 - 0.10),
        (1.58, -2.85, z0 - 0.16),
    ]
    add_mirrored_slab(bm, main_wing_top, main_wing_bot, M_OBSIDIAN)

    # Secondary Faceted Carbon-Slate Upper Wing Armor Plate
    wing_plate_top = [
        (1.88,  0.22, z0 + 0.19),
        (3.15, -0.95, z0 + 0.13),
        (4.42, -2.35, z0 + 0.06),
        (3.42, -2.08, z0 + 0.10),
        (2.66, -2.95, z0 + 0.14),
        (1.86, -2.42, z0 + 0.20),
    ]
    wing_plate_bot = [(x, y, z - 0.06) for (x, y, z) in wing_plate_top]
    add_mirrored_slab(bm, wing_plate_top, wing_plate_bot, M_SLATE)

    # Signature Electric Violet Geometric Wing Band + Thin Neon Energy Conduit
    wing_violet_top = [
        (2.05,  0.42, z0 + 0.20),
        (2.58, -0.08, z0 + 0.17),
        (4.92, -2.48, z0 + 0.05),
        (4.64, -2.88, z0 + 0.04),
    ]
    wing_violet_bot = [(x, y, z - 0.05) for (x, y, z) in wing_violet_top]
    add_mirrored_slab(bm, wing_violet_top, wing_violet_bot, M_VIOLET)

    for sx in (-1.0, 1.0):
        # Sharp Amethyst mid-wing chevron
        add_beam(bm, (sx * 2.15, -1.65, z0 + 0.17), (sx * 3.55, -2.18, z0 + 0.10), 0.14, 0.05, M_AMETHYST)
        # Thin glowing Neon Violet conduit tracing leading edge sweep
        add_beam(bm, (sx * 1.90,  0.55, z0 + 0.12), (sx * 4.88, -2.42, z0 + 0.01), 0.06, 0.05, M_GLOW_V)
        # Sleek swept stealth wingtip stabilizer fin seated squarely on outer wing edge
        tip_fin_top = [
            (sx * 4.82, -2.38, z0 + 0.36),
            (sx * 4.98, -2.85, z0 + 0.32),
            (sx * 4.94, -3.28, z0 + 0.25),
            (sx * 4.74, -2.88, z0 + 0.28),
        ]
        tip_fin_bot = [
            (sx * 4.58, -2.20, z0 - 0.04),
            (sx * 4.80, -2.78, z0 - 0.04),
            (sx * 4.72, -3.14, z0 - 0.04),
            (sx * 4.46, -2.68, z0 - 0.04),
        ]
        add_slab_between(
            bm,
            tip_fin_top if sx > 0 else list(reversed(tip_fin_top)),
            tip_fin_bot if sx > 0 else list(reversed(tip_fin_bot)),
            M_DARK,
        )
        add_beam(bm, (sx * 4.82, -2.42, z0 + 0.26), (sx * 4.95, -3.16, z0 + 0.22), 0.05, 0.05, M_GLOW_M)

    # --- F. Twin Cantilevered V-Tails (~44 deg Outward Cant, Peak Z ~ 2.68m!) ---
    # Ensures total height stays right inside 2.5m – 2.9m stealth target!
    for sx in (-1.0, 1.0):
        # Root seated deeply on rear engine nacelles (X = ±1.28, Z = z0 + 0.26 = 1.58m)
        # Canting outward to X = ±2.44, Z = z0 + 1.36 = 2.68m
        def vt_ring(x_in, x_out, y_fwd, y_aft, z_val):
            return [
                (sx * x_in,  y_fwd, z_val),
                (sx * x_out, y_fwd, z_val),
                (sx * x_out, y_aft, z_val),
                (sx * x_in,  y_aft, z_val),
            ]

        r0 = vt_ring(1.22, 1.44, -2.05, -4.75, z0 + 0.26)
        r1 = vt_ring(2.36, 2.48, -3.55, -5.25, z0 + 1.36)
        if sx < 0:
            r0 = list(reversed(r0))
            r1 = list(reversed(r1))
        add_loft(bm, [r0, r1], mat_idx=M_OBSIDIAN)

        # Electric Violet leading-edge bevel blade on each V-Tail
        vl0 = vt_ring(1.22, 1.42, -1.94, -2.28, z0 + 0.28)
        vl1 = vt_ring(2.36, 2.46, -3.44, -3.76, z0 + 1.34)
        if sx < 0:
            vl0 = list(reversed(vl0))
            vl1 = list(reversed(vl1))
        add_loft(bm, [vl0, vl1], mat_idx=M_VIOLET)

        # Clean flush Amethyst crest trim + inset glowing trailing edge line (no bulky box!)
        add_beam(bm, (sx * 2.41, -3.54, z0 + 1.35), (sx * 2.41, -5.22, z0 + 1.35), 0.11, 0.04, M_AMETHYST)
        add_beam(bm, (sx * 2.42, -5.18, z0 + 1.32), (sx * 1.42, -4.76, z0 + 0.34), 0.045, 0.045, M_GLOW_M)

    return finalize_mesh("Body_Hull", bm, mat_list)


# =============================================================================
# 2. Canopy_Glass — Flush Armored Diamond-Faceted Stealth Cockpit Visor
# =============================================================================

def build_canopy_glass(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL  # 1.32m

    # Very low-slung flush diamond visor (crest Z = z0 + 0.64 = 1.96m!)
    def visor_ring(y, w_top, w_bot, h_top, h_bot):
        return [
            (-w_bot, y, z0 + h_bot),
            (-w_top, y, z0 + h_top),
            ( 0.0,   y, z0 + h_top + 0.07),
            ( w_top, y, z0 + h_top),
            ( w_bot, y, z0 + h_bot),
        ]

    visor_profiles = [
        visor_ring(3.68, 0.16, 0.36, 0.34, 0.24),  # Knife-edge stealth nose wind-screen
        visor_ring(2.55, 0.36, 0.68, 0.56, 0.38),  # Flush angled front facet
        visor_ring(1.30, 0.42, 0.74, 0.57, 0.42),  # Widest armored cockpit frame
        visor_ring(0.32, 0.32, 0.60, 0.52, 0.44),  # Smooth flush rear spine taper
    ]
    add_loft(bm, visor_profiles, mat_idx=M_CANOPY, smooth=False)

    # Dark Obsidian Stealth Canopy Blast-Frame Mullions (sawtooth frame integration)
    add_beam(bm, (0.0, 3.68, z0 + 0.39), (0.0, 2.55, z0 + 0.64), 0.07, 0.05, M_DARK)
    add_beam(bm, (0.0, 2.55, z0 + 0.64), (0.0, 1.30, z0 + 0.65), 0.08, 0.05, M_DARK)
    add_beam(bm, (0.0, 1.30, z0 + 0.65), (0.0, 0.32, z0 + 0.60), 0.09, 0.05, M_DARK)
    for sx in (-1.0, 1.0):
        add_beam(bm, (sx * 0.36, 3.66, z0 + 0.26), (sx * 0.37, 2.55, z0 + 0.57), 0.08, 0.06, M_DARK)
        add_beam(bm, (sx * 0.68, 2.55, z0 + 0.39), (sx * 0.37, 2.55, z0 + 0.57), 0.07, 0.06, M_DARK)
        add_beam(bm, (sx * 0.74, 1.30, z0 + 0.43), (sx * 0.42, 1.30, z0 + 0.58), 0.08, 0.07, M_DARK)
        add_beam(bm, (sx * 0.68, 2.55, z0 + 0.39), (sx * 0.74, 1.30, z0 + 0.43), 0.08, 0.06, M_OBSIDIAN)
        add_beam(bm, (sx * 0.74, 1.30, z0 + 0.43), (sx * 0.60, 0.32, z0 + 0.45), 0.08, 0.06, M_OBSIDIAN)
    # Subtle rear armored canopy collar
    add_box(bm, (0.0, 0.30, z0 + 0.49), (1.16, 0.22, 0.16), M_DARK)

    return finalize_mesh("Canopy_Glass", bm, mat_list)


# =============================================================================
# 3 & 4. Engine_L & Engine_R — Angular Stealth Nacelles & Flat Rectangular
#                              2D Vector-Thrust Nozzles (Y ends at -5.60m!)
# =============================================================================

def build_engine_side(name, side_sign, mat_list):
    bm = bmesh.new()
    z0 = Z_HULL  # 1.32m
    s = side_sign
    ex = s * 1.18
    ez = z0 + 0.02  # Z = 1.34m

    def pt(x, y, z):
        return (s * x, y, z0 + z)

    def maybe_flip(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Angular faceted stealth engine nacelle (X spans ~0.58 -> 1.82, Y: -1.60 -> -5.05)
    nacelle_prof = [
        maybe_flip([pt(0.62, -1.60, 0.42), pt(1.78, -1.60, 0.34), pt(1.86, -1.60, -0.18), pt(1.66, -1.60, -0.34), pt(0.62, -1.60, -0.32)]),
        maybe_flip([pt(0.56, -3.55, 0.44), pt(1.82, -3.55, 0.34), pt(1.88, -3.55, -0.18), pt(1.68, -3.55, -0.32), pt(0.56, -3.55, -0.30)]),
        maybe_flip([pt(0.54, -5.05, 0.32), pt(1.78, -5.05, 0.28), pt(1.82, -5.05, -0.14), pt(1.64, -5.05, -0.24), pt(0.54, -5.05, -0.24)]),
    ]
    add_loft(bm, nacelle_prof, mat_idx=M_OBSIDIAN)

    # Dorsal Carbon-Slate stealth engine fairing
    cowl_prof = [
        maybe_flip([pt(0.72, -1.75, 0.48), pt(1.62, -1.75, 0.40), pt(1.70, -1.75, 0.32), pt(0.68, -1.75, 0.38)]),
        maybe_flip([pt(0.68, -4.95, 0.38), pt(1.60, -4.95, 0.32), pt(1.68, -4.95, 0.24), pt(0.64, -4.95, 0.30)]),
    ]
    add_loft(bm, cowl_prof, mat_idx=M_SLATE)

    # Sawtooth Stealth Forward Dorsal Intake Cowl
    add_box(bm, (ex, -1.80, z0 + 0.42), (0.96, 0.68, 0.22), M_DARK, rot_euler=(math.radians(8.0), 0.0, 0.0))
    add_box(bm, (ex, -1.48, z0 + 0.39), (0.76, 0.08, 0.14), M_GLOW_V)

    # Outboard Electric Violet trim strip + Amethyst chevron
    add_box(bm, (s * 1.84, -3.35, z0 + 0.10), (0.06, 2.25, 0.14), M_VIOLET)
    add_box(bm, (s * 1.85, -4.25, z0 + 0.10), (0.06, 0.55, 0.10), M_AMETHYST)

    # Flat Rectangular 2D Vector-Thrust Stealth Nozzle (Y: -5.00 -> -5.60m!)
    # Outer width ~1.22m, height ~0.44m — sleek paddle exhaust unlike round cones!
    noz_prof = [
        maybe_flip([pt(0.54, -5.00, 0.28), pt(1.82, -5.00, 0.28), pt(1.82, -5.00, -0.22), pt(0.54, -5.00, -0.22)]),
        maybe_flip([pt(0.57, -5.56, 0.24), pt(1.79, -5.56, 0.24), pt(1.79, -5.56, -0.20), pt(0.57, -5.56, -0.20)]),
    ]
    add_loft(bm, noz_prof, mat_idx=M_DARK)

    # Upper & Lower Stealth Vector-Thrust Deflector Paddles (extend to Y = -5.60m)
    add_box(bm, (ex, -5.42, ez + 0.22), (1.16, 0.36, 0.06), M_SLATE, rot_euler=(math.radians(-6.0), 0.0, 0.0))
    add_box(bm, (ex, -5.42, ez - 0.22), (1.16, 0.36, 0.06), M_SLATE, rot_euler=(math.radians(6.0), 0.0, 0.0))
    # Side nozzle cheek blades
    add_box(bm, (s * 0.56, -5.36, ez), (0.08, 0.48, 0.42), M_OBSIDIAN)
    add_box(bm, (s * 1.80, -5.36, ez), (0.08, 0.48, 0.42), M_OBSIDIAN)
    # Violet exhaust collar ring
    add_box(bm, (ex, -5.22, ez + 0.25), (1.24, 0.08, 0.05), M_VIOLET)
    add_box(bm, (ex, -5.22, ez - 0.25), (1.24, 0.08, 0.05), M_VIOLET)
    # Recessed Glowing Exhaust Slot: outer Neon Violet + inner Neon Magenta plasma bar
    add_box(bm, (ex, -5.55, ez), (1.06, 0.08, 0.28), M_GLOW_V)
    add_box(bm, (ex, -5.57, ez), (0.82, 0.07, 0.14), M_GLOW_M)

    return finalize_mesh(name, bm, mat_list)


# =============================================================================
# 5. Landing_Gear — Independent 3-Point Stealth Tricycle Gear
#    Own Object & Collection ('Landing_Gear') so hideLandingGear: true works!
#    ALL 6 TIRES TOUCH EXACT GROUND LINE Z = 0.000 (glTF Y = 0.000)!
#    Max wheel center radius: hypot(2.10, -2.25) = 3.078m <= 3.22m < 3.58m!
# =============================================================================

def build_landing_gear(mat_list):
    bm = bmesh.new()

    def add_wheel(cx, cy, radius, width):
        cz = radius  # segments=12 (divisible by 4) along +X => bottom hits EXACT Z = 0.000!
        add_cylinder_axis(bm, (cx - width * 0.5, cy, cz), (cx + width * 0.5, cy, cz), radius, radius, segments=12, mat_idx=M_TIRE, smooth=True)
        add_cylinder_axis(bm, (cx - width * 0.54, cy, cz), (cx + width * 0.54, cy, cz), radius * 0.52, radius * 0.52, segments=6, mat_idx=M_SLATE)

    # A. Front Twin-Wheel Stealth Nose Gear (X = 0.00, Y = +2.80, r_pad = 2.800m <= 3.22m)
    ny = 2.80
    nr = 0.19
    add_wheel(-0.15, ny, nr, 0.13)
    add_wheel( 0.15, ny, nr, 0.13)
    add_cylinder_axis(bm, (-0.23, ny, nr), (0.23, ny, nr), 0.045, 0.045, segments=6, mat_idx=M_DARK)

    p_n_axle = Vector((0.0, ny, nr))
    p_n_mid = Vector((0.0, ny + 0.06, 0.54))
    p_n_top = Vector((0.0, ny + 0.14, 0.96))
    add_cylinder_axis(bm, p_n_axle, p_n_mid, 0.055, 0.055, segments=6, mat_idx=M_CHROME, cap0=False, cap1=False)
    add_cylinder_axis(bm, p_n_mid, p_n_top, 0.088, 0.098, segments=6, mat_idx=M_DARK, cap1=False)
    add_cylinder_axis(bm, (0.0, ny + 0.08, 0.58), (0.0, ny + 0.10, 0.66), 0.102, 0.102, segments=6, mat_idx=M_VIOLET, cap0=False, cap1=False)
    add_beam(bm, (0.0, ny + 0.07, 0.56), (0.0, ny + 0.58, 0.94), 0.065, 0.065, M_SLATE)
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 0.28, ny + 0.18, 0.86), (0.05, 0.78, 0.28), M_OBSIDIAN, rot_euler=(0.0, math.radians(14.0 * sx), 0.0))

    # B. Rear Main Stealth Bogie Gear (X = ±2.10, Y = -2.25, r_pad = 3.078m <= 3.22m)
    my = -2.25
    mr = 0.23
    for sx in (-1.0, 1.0):
        mx = sx * 2.10
        add_wheel(mx - 0.16, my, mr, 0.15)
        add_wheel(mx + 0.16, my, mr, 0.15)
        add_cylinder_axis(bm, (mx - 0.26, my, mr), (mx + 0.26, my, mr), 0.055, 0.055, segments=6, mat_idx=M_DARK)

        p_m_axle = Vector((mx, my, mr))
        p_m_mid = Vector((mx - sx * 0.14, my + 0.04, 0.68))
        p_m_top = Vector((mx - sx * 0.36, my + 0.12, 1.24))
        add_cylinder_axis(bm, p_m_axle, p_m_mid, 0.068, 0.068, segments=6, mat_idx=M_CHROME, cap0=False, cap1=False)
        add_cylinder_axis(bm, p_m_mid, p_m_top, 0.105, 0.115, segments=6, mat_idx=M_DARK, cap1=False)
        add_cylinder_axis(
            bm,
            p_m_mid + Vector((0, 0, 0.06)),
            p_m_mid + Vector((-sx * 0.03, 0.01, 0.15)),
            0.120, 0.120, segments=6, mat_idx=M_VIOLET, cap0=False, cap1=False,
        )
        add_beam(bm, p_m_mid, (sx * 1.15, my + 0.04, 1.06), 0.075, 0.075, M_SLATE)
        # Angled stealth diamond gear bay door seated flush into lower wing root (no floating gap!)
        add_box(bm, (mx + sx * 0.16, my + 0.05, 1.05), (0.05, 0.96, 0.38), M_OBSIDIAN, rot_euler=(0.0, math.radians(-22.0 * sx), 0.0))

    gear_col = bpy.data.collections.new("Landing_Gear")
    bpy.context.scene.collection.children.link(gear_col)
    return finalize_mesh("Landing_Gear", bm, mat_list, collection=gear_col)


# =============================================================================
# Build, Apply All Transforms, Verify Budget/Scale/Ground/Pad, Save & Export
# =============================================================================

def apply_all_transforms_and_verify():
    bpy.ops.object.select_all(action="DESELECT")
    total_tris = 0
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))

    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            obj.select_set(False)

            bm = bmesh.new()
            bm.from_mesh(obj.data)
            for v in bm.verts:
                min_v.x = min(min_v.x, v.co.x)
                min_v.y = min(min_v.y, v.co.y)
                min_v.z = min(min_v.z, v.co.z)
                max_v.x = max(max_v.x, v.co.x)
                max_v.y = max(max_v.y, v.co.y)
                max_v.z = max(max_v.z, v.co.z)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris = len(bm.faces)
            bm.free()
            total_tris += tris
            print(f"  [MESH] {obj.name}: {tris} tris")

    dims = max_v - min_v
    print(f"  [TOTAL TRIS] {total_tris} (Target 2,000–3,400 | Player Mobile Budget <= 3,500)")
    print(f"  [BLENDER DIMS X/Y/Z] {dims.x:.3f}m x {dims.y:.3f}m x {dims.z:.3f}m")
    print(f"  [GLTF DIMS    X/Y/Z] {dims.x:.3f}m x {dims.z:.3f}m x {dims.y:.3f}m")
    print(f"  [Z BOUNDS (Blender)] min_z={min_v.z:.4f}m, max_z={max_v.z:.4f}m")
    print(f"  [Y BOUNDS (Blender)] min_y={min_v.y:.4f}m, max_y={max_v.y:.4f}m")

    # Wheelbase radius check against Hangar_Bay LANDING_PAD (r < 3.58m, locked <= 3.22m)
    wheel_centers = [(0.0, 2.80), (-2.10, -2.25), (2.10, -2.25)]
    max_wheel_r = max(math.hypot(x, y) for x, y in wheel_centers)
    print(f"  [WHEELBASE MAX R] {max_wheel_r:.3f}m (limit <= 3.220m < 3.580m LANDING_PAD)")

    # Hard Assertions
    assert abs(min_v.z) < 1e-3, f"Landing gear wheels not flush with Z=0.000! min_z={min_v.z}"
    assert 2000 <= total_tris <= 3400, f"Total tris {total_tris} outside target range [2000, 3400]!"
    assert 9.8 <= dims.x <= 10.6, f"Width (X) {dims.x:.3f}m outside [9.8, 10.6]m!"
    assert 2.5 <= dims.z <= 2.9, f"Height (Blender Z / glTF Y) {dims.z:.3f}m outside [2.5, 2.9]m!"
    assert 12.2 <= dims.y <= 13.0, f"Length (Blender Y / glTF Z) {dims.y:.3f}m outside [12.2, 13.0]m!"
    assert max_wheel_r <= 3.22, f"Wheelbase radius {max_wheel_r:.3f}m exceeds 3.22m!"
    assert "Landing_Gear" in bpy.data.collections, "Missing dedicated Landing_Gear collection!"
    assert "Landing_Gear" in bpy.data.collections["Landing_Gear"].objects, "Landing_Gear object not in collection!"

    return total_tris


def build_ship_phantom():
    reset_scene()
    mat_list = create_phantom_materials()

    build_body_hull(mat_list)
    build_canopy_glass(mat_list)
    build_engine_side("Engine_L", -1.0, mat_list)
    build_engine_side("Engine_R",  1.0, mat_list)
    build_landing_gear(mat_list)

    # Required Standard Attachment Empties (exact AssetLoader.js naming!)
    add_empty("FX_Core",            ( 0.00,  0.00, Z_HULL),        size=0.65)
    add_empty("Muzzle_Primary_L",   (-0.38,  7.05, Z_HULL - 0.04), size=0.40)
    add_empty("Muzzle_Primary_R",   ( 0.38,  7.05, Z_HULL - 0.04), size=0.40)
    add_empty("Muzzle_Rail_Center", ( 0.00,  6.85, Z_HULL - 0.04), size=0.45)
    add_empty("FX_Thruster_L",      (-1.18, -5.62, Z_HULL + 0.02), size=0.50)
    add_empty("FX_Thruster_R",      ( 1.18, -5.62, Z_HULL + 0.02), size=0.50)

    print("=== Ship_Phantom (Stealth / Sniper) Build Summary ===")
    apply_all_transforms_and_verify()

    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(WEB_GLB_OUT), exist_ok=True)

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

    shutil.copy2(GLB_OUT, WEB_GLB_OUT)
    print(f"[COPIED WEB GLB] {WEB_GLB_OUT}")


if __name__ == "__main__":
    build_ship_phantom()
