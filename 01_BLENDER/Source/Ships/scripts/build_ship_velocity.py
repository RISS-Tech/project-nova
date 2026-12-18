"""
PROJECT NOVA — Hero Starfighter: Ship_Velocity (Hybrid Upgrade v2)
Class: SPEED / HIGH AGILITY (Split-Bow Twin-Prong Interceptor)

Design & Compatibility Contract:
  - Preserves iconic v1 Split-Bow twin-prong silhouette, cockpit canopy, dual dorsal fins & swept wings
  - Preserves legacy v1 Forward Axis: +Y Forward in Blender -> -Z Forward in glTF/Three.js (+Z Up -> +Y Up)
  - Scale 1:1 Blender Meters: ~11.6m Length x ~9.6m Wingspan x ~3.18m Height (fits Hangar_Bay LANDING_PAD!)
  - Origin (0, 0, 0): Wheel Base Ground Line (Z = 0.000 in Blender / Y = 0.000 in glTF) so tires sit flush on LANDING_PAD
  - Independent Meshes:
      * Body_Hull    — Split-bow prongs, central fuselage, swept wings, wingtip pods, twin laser cannons
      * Canopy_Glass — Sculpted tinted fighter cockpit canopy + structural frame bows
      * Engine_L     — Left nacelle, dorsal intake, canted dorsal fin, glowing #00E5FF thruster
      * Engine_R     — Right nacelle, dorsal intake, canted dorsal fin, glowing #00E5FF thruster
      * Landing_Gear — Independent 3-point retractable tricycle landing gear (hideable in flight scenes!)
  - Required Attachment Empties:
      * FX_Core, Muzzle_Primary_L, Muzzle_Primary_R, FX_Thruster_L, FX_Thruster_R
  - Mobile Budget: Strictly < 3,500 tris (Player Ship standard)
  - PBR Palette matching Hangar_Bay:
      * Dark Steel (#1E242E), Brushed Titanium (#8C9BA8), Nova Cyan (#00E5FF), Safety Amber (#FFB300)

Usage (Blender 5.3 CLI):
  blender -b --python build_ship_velocity.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector


BLEND_OUT = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Ships\Ship_Velocity.blend"
GLB_OUT = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Ships\Ship_Velocity.glb"

# Vertical datum: Wheel Base Ground Line = Z 0.000
# Hull belly sits cleanly at Z ~ 0.90m, centerline at Z = 1.45m, Dorsal Fin tips at Z ~ 3.18m
Z_HULL = 1.45


# =============================================================================
# Color & Material Helpers (Hangar_Bay Matched PBR Palette)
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


def create_ship_materials():
    """Hangar_Bay harmonized PBR + Emissive palette for Ship_Velocity Hybrid v2."""
    return [
        # 0: Dark Steel (#1E242E) — Underframe, mechanical intakes, struts, wing recesses
        make_material("Mat_Dark_Steel", "#1E242E", metallic=0.64, roughness=0.42),
        # 1: Brushed Titanium (#8C9BA8) — Primary reflective hull & wing armor plating
        make_material("Mat_Brushed_Titanium", "#8C9BA8", metallic=0.76, roughness=0.26, coat=0.20),
        # 2: Tactical Slate Alloy (#435062) — Secondary fuselage paneling & dorsal fins
        make_material("Mat_Hull_Slate", "#435062", metallic=0.62, roughness=0.34, coat=0.14),
        # 3: Nova Cyan Emissive (#00E5FF) — Bow/wing leading edges, vents, thruster cores
        make_material(
            "Mat_Nova_Cyan", "#00E5FF",
            metallic=0.05, roughness=0.14,
            emission_hex="#00E5FF", emission_strength=4.6,
        ),
        # 4: Safety Amber (#FFB300) — Fin tips, tactical navigation markers, gear accents
        make_material(
            "Mat_Safety_Amber", "#FFB300",
            metallic=0.18, roughness=0.24,
            emission_hex="#FFB300", emission_strength=2.6,
        ),
        # 5: Fighter Canopy Glass — Deep glossy cyan-tinted aerospace glass
        make_material(
            "Mat_Canopy_Cyan", "#1B5B82",
            metallic=0.24, roughness=0.06, coat=0.95,
            emission_hex="#00E5FF", emission_strength=0.42,
        ),
        # 6: Chrome Oleo Piston / Cannon Barrel Highlight
        make_material("Mat_Chrome_Mech", "#C4D0DC", metallic=0.92, roughness=0.14, coat=0.20),
        # 7: Heavy Aircraft Tire Rubber
        make_material("Mat_Tire_Rubber", "#151920", metallic=0.04, roughness=0.82),
    ]


M_DARK = 0
M_TITAN = 1
M_SLATE = 2
M_CYAN = 3
M_AMBER = 4
M_CANOPY = 5
M_CHROME = 6
M_TIRE = 7


# =============================================================================
# BMesh Geometry Helpers (Mirror-X Symmetry for +Y Forward Starfighter!)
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
        faces.append(f0)
    if cap1 and r1 > 1e-4:
        f1 = bm.faces.new(ring1)
        f1.material_index = mat_idx
        faces.append(f1)
    return faces


def finalize_mesh(name, bm, mat_list):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for m in mat_list:
        mesh.materials.append(m)
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_empty(name, loc, size=0.45):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = size
    e.location = Vector(loc)
    bpy.context.scene.collection.objects.link(e)
    return e


# =============================================================================
# 1. Body_Hull — Iconic Split-Bow Prongs, Fuselage, Swept Wings & Laser Cannons
# =============================================================================

def build_body_hull(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL  # 1.45m hull centerline

    # --- A. Central Fuselage Core Spine (Y: -4.90 tail -> +3.85 center nose prow) ---
    def core_sec(y, wt, wm, wb, zt, zm, zb):
        return [
            (-wt, y, z0 + zt),
            ( wt, y, z0 + zt),
            ( wm, y, z0 + zm),
            ( wb, y, z0 + zb),
            (-wb, y, z0 + zb),
            (-wm, y, z0 + zm),
        ]

    fuselage_profiles = [
        core_sec( 3.85, 0.14, 0.26, 0.16,  0.04, -0.04, -0.14),  # sharp central nose cone tip
        core_sec( 2.45, 0.52, 0.78, 0.56,  0.34,  0.02, -0.44),  # nose gear bay & forward canopy sill
        core_sec( 0.55, 0.72, 1.16, 0.88,  0.54,  0.06, -0.56),  # widest cockpit & wing root shoulder
        core_sec(-2.25, 0.68, 1.12, 0.84,  0.58,  0.06, -0.54),  # rear spine & main gear bay
        core_sec(-4.95, 0.42, 0.66, 0.46,  0.36,  0.04, -0.36),  # tail core between twin engines
    ]
    add_loft(bm, fuselage_profiles, mat_idx=M_SLATE)

    # Reflective Brushed Titanium dorsal spine armor cap behind canopy (Y: -0.60 -> -4.65)
    spine_cap = [
        [(-0.56, -0.55, z0 + 0.66), (0.56, -0.55, z0 + 0.66), (0.68, -0.55, z0 + 0.50), (-0.68, -0.55, z0 + 0.50)],
        [(-0.52, -2.55, z0 + 0.68), (0.52, -2.55, z0 + 0.68), (0.64, -2.55, z0 + 0.52), (-0.64, -2.55, z0 + 0.52)],
        [(-0.34, -4.65, z0 + 0.46), (0.34, -4.65, z0 + 0.46), (0.44, -4.65, z0 + 0.34), (-0.44, -4.65, z0 + 0.34)],
    ]
    add_loft(bm, spine_cap, mat_idx=M_TITAN)

    # Dark Steel central belly keel & forward nose sensor plate
    add_box(bm, (0.0, 3.05, z0 + 0.25), (0.58, 0.78, 0.12), M_DARK, rot_euler=(math.radians(-12.0), 0.0, 0.0))
    add_box(bm, (0.0, -2.05, z0 + 0.70), (0.48, 1.65, 0.08), M_DARK)
    # Central rear vector thruster core (matches Shape Blueprint Rear View!)
    add_cylinder_axis(bm, (0.0, -4.85, z0 + 0.02), (0.0, -5.22, z0 + 0.02), 0.32, 0.26, segments=12, mat_idx=M_DARK)
    add_cylinder_axis(bm, (0.0, -5.18, z0 + 0.02), (0.0, -5.26, z0 + 0.02), 0.20, 0.16, segments=12, mat_idx=M_CYAN)

    # --- B. Iconic Split-Bow Forward Prongs (Reaching Y = +5.80m -> 11.6m Total Length!) ---
    # Built on +X and mirrored cleanly to -X
    prong_hull = [
        [(0.72,  5.80, z0 - 0.02), (1.02,  5.80, z0 - 0.05), (0.98,  5.80, z0 - 0.16), (0.70,  5.80, z0 - 0.14)],
        [(0.82,  3.20, z0 + 0.24), (1.48,  3.20, z0 + 0.14), (1.42,  3.20, z0 - 0.26), (0.76,  3.20, z0 - 0.28)],
        [(0.96,  0.40, z0 + 0.44), (2.15,  0.40, z0 + 0.20), (2.05,  0.40, z0 - 0.34), (0.88,  0.40, z0 - 0.42)],
        [(0.92, -1.80, z0 + 0.42), (2.30, -1.80, z0 + 0.16), (2.18, -1.80, z0 - 0.34), (0.86, -1.80, z0 - 0.40)],
    ]
    add_mirrored_loft(bm, prong_hull, mat_idx=M_TITAN)

    # Dark Steel inner trench ribs & upper raised titanium strakes along Split-Bow prongs
    prong_rib = [
        [(0.78, 5.20, z0 + 0.08), (0.96, 5.20, z0 + 0.06), (0.96, 5.20, z0 - 0.04), (0.78, 5.20, z0 - 0.04)],
        [(0.96, 0.80, z0 + 0.50), (1.28, 0.80, z0 + 0.46), (1.28, 0.80, z0 + 0.26), (0.96, 0.80, z0 + 0.28)],
    ]
    add_mirrored_loft(bm, prong_rib, mat_idx=M_DARK)

    # Glowing Nova Cyan (#00E5FF) Leading Edge Strips along outer edges of Split-Bow prongs!
    prong_cyan = [
        [(0.98, 5.80, z0 - 0.04), (1.06, 5.80, z0 - 0.06), (1.04, 5.80, z0 - 0.14), (0.96, 5.80, z0 - 0.12)],
        [(1.44, 3.20, z0 + 0.14), (1.56, 3.20, z0 + 0.10), (1.52, 3.20, z0 - 0.04), (1.40, 3.20, z0 - 0.02)],
        [(2.08, 0.65, z0 + 0.20), (2.22, 0.65, z0 + 0.14), (2.18, 0.65, z0 + 0.00), (2.04, 0.65, z0 + 0.04)],
    ]
    add_mirrored_loft(bm, prong_cyan, mat_idx=M_CYAN)

    # Cockpit flanking glowing Nova Cyan side gill vents + subtle Safety Amber nav markers!
    for sx in (-1.0, 1.0):
        # 3-bar cyan side radiator gill beside canopy (matches MaterialSpec Concept!)
        for k in range(3):
            add_box(bm, (sx * 0.96, 0.85 - k * 0.24, z0 + 0.46), (0.08, 0.12, 0.18), M_CYAN, rot_euler=(0.0, math.radians(16.0 * sx), 0.0))
        # Subtle Safety Amber (#FFB300) tactical nav marker on forward fuselage cheek
        add_box(bm, (sx * 1.12, 2.55, z0 + 0.10), (0.08, 0.34, 0.08), M_AMBER, rot_euler=(0.0, 0.0, math.radians(-10.0 * sx)))

    # --- C. Swept Main Wings (Wingspan ~9.60m, X: -4.80 -> +4.80) ---
    wing_main = [
        [(1.85,  0.30, z0 + 0.16), (1.85, -3.50, z0 + 0.18), (1.85, -3.50, z0 - 0.24), (1.85,  0.30, z0 - 0.22)],
        [(3.45, -1.35, z0 - 0.02), (3.45, -3.65, z0 - 0.02), (3.45, -3.65, z0 - 0.28), (3.45, -1.35, z0 - 0.24)],
        [(4.68, -2.55, z0 - 0.18), (4.68, -3.85, z0 - 0.18), (4.68, -3.85, z0 - 0.34), (4.68, -2.55, z0 - 0.32)],
    ]
    add_mirrored_loft(bm, wing_main, mat_idx=M_TITAN)

    # Layered Dark Steel / Slate wing armor panels on upper wing surface
    wing_panel = [
        [(2.05, -0.55, z0 + 0.20), (2.05, -3.10, z0 + 0.21), (2.05, -3.10, z0 + 0.12), (2.05, -0.55, z0 + 0.12)],
        [(4.20, -2.40, z0 - 0.10), (4.20, -3.55, z0 - 0.10), (4.20, -3.55, z0 - 0.18), (4.20, -2.40, z0 - 0.18)],
    ]
    add_mirrored_loft(bm, wing_panel, mat_idx=M_SLATE)

    # Glowing Nova Cyan (#00E5FF) Swept-Wing Leading-Edge Glow Strips!
    wing_cyan = [
        [(2.10,  0.15, z0 + 0.16), (2.10, -0.18, z0 + 0.16), (2.10, -0.18, z0 + 0.02), (2.10,  0.15, z0 + 0.02)],
        [(4.52, -2.35, z0 - 0.14), (4.52, -2.62, z0 - 0.14), (4.52, -2.62, z0 - 0.26), (4.52, -2.35, z0 - 0.26)],
    ]
    add_mirrored_loft(bm, wing_cyan, mat_idx=M_CYAN)

    # Wingtip Stabilizer Pods + Forward Sensor Needles + Cyan Tip Glow (X = +/-4.76m -> 9.6m span)
    for sx in (-1.0, 1.0):
        wx = sx * 4.72
        add_box(bm, (wx, -3.15, z0 - 0.24), (0.22, 1.75, 0.24), M_DARK)
        add_box(bm, (wx + sx * 0.11, -3.15, z0 - 0.24), (0.05, 0.95, 0.09), M_CYAN)
        # Forward needle cannon/pitot spear on wingtip (matches Shape & MaterialSpec!)
        add_cylinder_axis(bm, (wx, -2.28, z0 - 0.24), (wx, -0.95, z0 - 0.24), 0.055, 0.022, segments=8, mat_idx=M_CHROME)

    # --- D. Twin Under-Wing Primary Laser Cannons (Muzzle_Primary_L / Muzzle_Primary_R) ---
    for sx in (-1.0, 1.0):
        gx = sx * 2.36
        gz = z0 - 0.36  # Z = 1.09m
        # Armored gun pod housing under wing root
        add_box(bm, (gx, 0.55, gz + 0.04), (0.42, 1.65, 0.34), M_DARK)
        add_box(bm, (gx, 0.55, gz + 0.14), (0.30, 1.35, 0.12), M_TITAN)
        # Heavy forward laser barrel extending to Y = +2.38m
        add_cylinder_axis(bm, (gx, 1.35, gz), (gx, 2.28, gz), 0.115, 0.095, segments=10, mat_idx=M_CHROME)
        # Glowing Nova Cyan muzzle accelerator ring + dark muzzle crown
        add_cylinder_axis(bm, (gx, 2.12, gz), (gx, 2.24, gz), 0.125, 0.125, segments=10, mat_idx=M_CYAN)
        add_cylinder_axis(bm, (gx, 2.26, gz), (gx, 2.40, gz), 0.105, 0.088, segments=10, mat_idx=M_DARK)

    return finalize_mesh("Body_Hull", bm, mat_list)


# =============================================================================
# 2. Canopy_Glass — Sculpted Fighter Canopy + Structural Frame Bows
# =============================================================================

def build_canopy_glass(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL

    # Smooth-shaded aerodynamic canopy dome (Y: -0.75 rear -> +2.45 front)
    def canopy_ring(y, w, h_top, h_bot):
        return [
            (-w,      y, z0 + h_bot),
            (-w * 0.72, y, z0 + h_bot + (h_top - h_bot) * 0.78),
            ( 0.0,    y, z0 + h_top),
            ( w * 0.72, y, z0 + h_bot + (h_top - h_bot) * 0.78),
            ( w,      y, z0 + h_bot),
            ( 0.0,    y, z0 + h_bot - 0.04),
        ]

    canopy_profiles = [
        canopy_ring( 2.45, 0.24, 0.36, 0.30),
        canopy_ring( 1.65, 0.50, 0.74, 0.38),
        canopy_ring( 0.60, 0.58, 0.96, 0.44),
        canopy_ring(-0.20, 0.56, 0.92, 0.48),
        canopy_ring(-0.78, 0.46, 0.66, 0.50),
    ]
    add_loft(bm, canopy_profiles, mat_idx=M_CANOPY, smooth=True)

    # Conforming curved Dark Steel canopy frame bow arches (hug glass curve with zero overhang!)
    def add_canopy_arch(y_c, half_t, w, h_top, h_bot):
        w_out = w + 0.018
        ht_out = h_top + 0.018
        hb_out = h_bot
        r0 = [
            (-w_out,        y_c - half_t, z0 + hb_out),
            (-w_out * 0.72, y_c - half_t, z0 + hb_out + (ht_out - hb_out) * 0.78),
            ( 0.0,          y_c - half_t, z0 + ht_out),
            ( w_out * 0.72, y_c - half_t, z0 + hb_out + (ht_out - hb_out) * 0.78),
            ( w_out,        y_c - half_t, z0 + hb_out),
            ( w_out * 0.85, y_c - half_t, z0 + hb_out + 0.02),
            ( 0.0,          y_c - half_t, z0 + h_top - 0.02),
            (-w_out * 0.85, y_c - half_t, z0 + hb_out + 0.02),
        ]
        r1 = [(x, y_c + half_t, z) for (x, _, z) in r0]
        add_loft(bm, [r0, r1], mat_idx=M_DARK, cap_start=True, cap_end=True, smooth=False)

    add_canopy_arch(1.30, 0.045, 0.525, 0.81, 0.40)
    add_canopy_arch(0.15, 0.050, 0.575, 0.94, 0.46)

    # Rear armored canopy fairing frame collar
    add_box(bm, (0.0, -0.68, z0 + 0.64), (0.86, 0.24, 0.24), M_DARK)

    return finalize_mesh("Canopy_Glass", bm, mat_list)


# =============================================================================
# 3 & 4. Engine_L & Engine_R — Nacelles, Intakes, Canted Dorsal Fins & Thrusters
# =============================================================================

def build_engine_side(name, side_sign, mat_list):
    """Build one complete Engine module (Engine_L at -X, Engine_R at +X)."""
    bm = bmesh.new()
    z0 = Z_HULL
    s = side_sign
    ex = s * 1.38  # Engine centerline X = +/-1.38m

    def pt(x, y, z):
        return (s * x, y, z0 + z)

    def maybe_flip(prof):
        return list(reversed(prof)) if s < 0 else prof

    # Armored Engine Nacelle Body (Y: -0.25 front intake -> -4.85 rear shroud)
    nacelle_profiles = [
        maybe_flip([pt(0.86, -0.35, 0.52), pt(1.94, -0.35, 0.46), pt(1.98, -0.35, -0.28), pt(0.86, -0.35, -0.32)]),
        maybe_flip([pt(0.84, -2.40, 0.58), pt(2.02, -2.40, 0.50), pt(2.02, -2.40, -0.32), pt(0.84, -2.40, -0.34)]),
        maybe_flip([pt(0.88, -4.85, 0.50), pt(1.88, -4.85, 0.44), pt(1.88, -4.85, -0.30), pt(0.88, -4.85, -0.30)]),
    ]
    add_loft(bm, nacelle_profiles, mat_idx=M_SLATE)

    # Reflective Brushed Titanium Upper Engine Cowling Armor Plate
    cowl_profiles = [
        maybe_flip([pt(0.95, -0.50, 0.62), pt(1.82, -0.50, 0.56), pt(1.86, -0.50, 0.44), pt(0.92, -0.50, 0.48)]),
        maybe_flip([pt(0.95, -4.55, 0.58), pt(1.78, -4.55, 0.52), pt(1.82, -4.55, 0.40), pt(0.92, -4.55, 0.44)]),
    ]
    add_loft(bm, cowl_profiles, mat_idx=M_TITAN)

    # Forward Dorsal Air Intake Scoop Housing (Dark Steel frame + recessed dark intake mouth)
    add_box(bm, (ex, -0.55, z0 + 0.62), (0.92, 0.78, 0.34), M_DARK)
    add_box(bm, (ex, -0.55, z0 + 0.78), (0.86, 0.70, 0.06), M_TITAN)
    # Recessed intake louvers + subtle cyan side vent accent on outer nacelle
    add_box(bm, (s * 2.02, -3.15, z0 + 0.14), (0.06, 0.62, 0.16), M_CYAN)
    for k in range(3):
        add_box(bm, (s * 2.00, -3.85 - k * 0.24, z0 + 0.16), (0.07, 0.11, 0.24), M_DARK)

    # Canted Swept Dorsal Tail Fin (Z rises up to ~3.18m, matching 3.2m height spec!)
    fin_profiles = [
        maybe_flip([pt(1.32, -1.75, 0.52), pt(1.54, -1.75, 0.52), pt(1.54, -4.55, 0.46), pt(1.32, -4.55, 0.46)]),
        maybe_flip([pt(1.76, -3.45, 1.72), pt(1.86, -3.45, 1.72), pt(1.86, -5.05, 1.66), pt(1.76, -5.05, 1.66)]),
    ]
    add_loft(bm, fin_profiles, mat_idx=M_SLATE)

    # Brushed Titanium leading-edge bevel + subtle Safety Amber (#FFB300) dorsal fin tip cap!
    fin_edge = [
        maybe_flip([pt(1.32, -1.68, 0.54), pt(1.50, -1.68, 0.54), pt(1.50, -1.96, 0.54), pt(1.32, -1.96, 0.54)]),
        maybe_flip([pt(1.76, -3.38, 1.72), pt(1.86, -3.38, 1.72), pt(1.86, -3.65, 1.72), pt(1.76, -3.65, 1.72)]),
    ]
    add_loft(bm, fin_edge, mat_idx=M_TITAN)
    # Safety Amber top tip strip on dorsal fin (matching MaterialSpec Concept!)
    add_box(bm, (s * 1.81, -4.30, z0 + 1.71), (0.11, 1.35, 0.08), M_AMBER, rot_euler=(0.0, math.radians(-14.0 * s), 0.0))

    # Rear Main Thruster Nozzle Assembly (extending to Y = -5.80m -> 11.60m total length!)
    add_cylinder_axis(bm, (ex, -4.75, z0 + 0.08), (ex, -5.42, z0 + 0.08), 0.52, 0.46, segments=14, mat_idx=M_DARK, smooth=True)
    # Subtle Safety Amber thermal collar ring on thruster shroud
    add_cylinder_axis(bm, (ex, -5.24, z0 + 0.08), (ex, -5.36, z0 + 0.08), 0.49, 0.48, segments=14, mat_idx=M_AMBER)
    # Outer tapered titanium vector nozzle petals
    add_cylinder_axis(bm, (ex, -5.36, z0 + 0.08), (ex, -5.80, z0 + 0.08), 0.46, 0.38, segments=14, mat_idx=M_TITAN, cap1=False)
    # Blazing Nova Cyan (#00E5FF) Thruster Afterburner Core inside nozzle
    add_cylinder_axis(bm, (ex, -5.45, z0 + 0.08), (ex, -5.76, z0 + 0.08), 0.34, 0.28, segments=14, mat_idx=M_CYAN)

    return finalize_mesh(name, bm, mat_list)


# =============================================================================
# 5. Landing_Gear — Independent 3-Point Retractable Tricycle Landing Gear
#    ALL TIRES TOUCH EXACT GROUND LINE Z = 0.000 (glTF Y = 0.000)!
# =============================================================================

def build_landing_gear(mat_list):
    bm = bmesh.new()

    def add_wheel(cx, cy, radius, width):
        """Create a rugged sci-fi landing gear wheel whose BOTTOM touches EXACT Z = 0.000!"""
        cz = radius  # With segments=16 (divisible by 4) & axis along +X, vertex at 270 deg hits EXACT Z = 0.000!
        # Tire rubber tread cylinder along X
        add_cylinder_axis(
            bm, (cx - width * 0.5, cy, cz), (cx + width * 0.5, cy, cz),
            radius, radius, segments=16, mat_idx=M_TIRE, smooth=True,
        )
        # Brushed Titanium metallic wheel hub rim
        add_cylinder_axis(
            bm, (cx - width * 0.54, cy, cz), (cx + width * 0.54, cy, cz),
            radius * 0.52, radius * 0.52, segments=12, mat_idx=M_TITAN,
        )
        # Dark Steel central hub cap
        add_cylinder_axis(
            bm, (cx - width * 0.58, cy, cz), (cx + width * 0.58, cy, cz),
            radius * 0.24, radius * 0.24, segments=10, mat_idx=M_DARK,
        )

    # -------------------------------------------------------------------------
    # A. Front Nose Landing Gear (1 Twin-Wheel Steerable Strut at X = 0.0, Y = +2.45)
    # -------------------------------------------------------------------------
    ny = 2.45
    nr = 0.20  # Nose wheel radius => axle at Z = 0.20m, tire bottom at EXACT Z = 0.000!
    add_wheel(-0.14, ny, nr, 0.13)
    add_wheel( 0.14, ny, nr, 0.13)
    # Axle shaft
    add_cylinder_axis(bm, (-0.22, ny, nr), (0.22, ny, nr), 0.045, 0.045, segments=8, mat_idx=M_DARK)

    # Lower chrome oleo shock piston & upper dark steel strut housing angling into nose bay
    p_n_axle = Vector((0.0, ny, nr))
    p_n_mid = Vector((0.0, ny + 0.08, 0.56))
    p_n_top = Vector((0.0, ny + 0.18, 1.06))
    add_cylinder_axis(bm, p_n_axle, p_n_mid, 0.055, 0.055, segments=10, mat_idx=M_CHROME)
    add_cylinder_axis(bm, p_n_mid, p_n_top, 0.085, 0.095, segments=10, mat_idx=M_DARK)
    # Subtle Safety Amber caution collar on nose strut
    add_cylinder_axis(bm, (0.0, ny + 0.10, 0.62), (0.0, ny + 0.12, 0.70), 0.096, 0.096, segments=10, mat_idx=M_AMBER)
    # Forward diagonal drag brace strut
    add_beam(bm, (0.0, ny + 0.09, 0.58), (0.0, ny + 0.68, 1.05), 0.065, 0.065, M_TITAN)
    # Open hinged nose wheel-well doors flanking the strut
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 0.32, ny + 0.20, 0.86), (0.05, 0.85, 0.34), M_SLATE, rot_euler=(0.0, math.radians(10.0 * sx), 0.0))

    # -------------------------------------------------------------------------
    # B. Rear Main Landing Gear (Left & Right Twin-Wheel Assemblies at X = +/-2.05, Y = -2.15)
    # -------------------------------------------------------------------------
    my = -2.15
    mr = 0.25  # Main wheel radius => axle at Z = 0.25m, tire bottom at EXACT Z = 0.000!
    for sx in (-1.0, 1.0):
        mx = sx * 2.05
        # Twin heavy aircraft tires per main gear leg
        add_wheel(mx - 0.16, my, mr, 0.16)
        add_wheel(mx + 0.16, my, mr, 0.16)
        add_cylinder_axis(bm, (mx - 0.26, my, mr), (mx + 0.26, my, mr), 0.055, 0.055, segments=8, mat_idx=M_DARK)

        # Main oleo shock strut angling slightly inward into wing-root gear bay
        p_m_axle = Vector((mx, my, mr))
        p_m_mid = Vector((mx - sx * 0.10, my + 0.04, 0.66))
        p_m_top = Vector((mx - sx * 0.26, my + 0.12, 1.24))
        add_cylinder_axis(bm, p_m_axle, p_m_mid, 0.068, 0.068, segments=10, mat_idx=M_CHROME)
        add_cylinder_axis(bm, p_m_mid, p_m_top, 0.105, 0.115, segments=10, mat_idx=M_DARK)
        # Safety Amber caution band on main shock housing
        add_cylinder_axis(
            bm,
            p_m_mid + Vector((0, 0, 0.06)),
            p_m_mid + Vector((-sx * 0.03, 0.01, 0.15)),
            0.116, 0.116, segments=10, mat_idx=M_AMBER,
        )
        # Inboard lateral support brace angling cleanly into fuselage belly
        add_beam(bm, p_m_mid, (sx * 1.05, my + 0.05, 1.02), 0.075, 0.075, M_TITAN)
        # Hinged outer wheel-well bay door
        add_box(bm, (mx + sx * 0.30, my + 0.05, 0.94), (0.06, 1.05, 0.44), M_SLATE, rot_euler=(0.0, math.radians(-14.0 * sx), 0.0))

    return finalize_mesh("Landing_Gear", bm, mat_list)


# =============================================================================
# Build, Apply All Transforms, Verify Budget & Wheel Base Z = 0, Save & Export
# =============================================================================

def apply_all_transforms_and_verify():
    bpy.ops.object.select_all(action="DESELECT")
    total_tris = 0
    min_z = float("inf")
    max_z = float("-inf")

    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            obj.select_set(False)

            bm = bmesh.new()
            bm.from_mesh(obj.data)
            for v in bm.verts:
                min_z = min(min_z, v.co.z)
                max_z = max(max_z, v.co.z)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris = len(bm.faces)
            bm.free()
            total_tris += tris
            print(f"  [MESH] {obj.name}: {tris} tris")

    print(f"  [TOTAL TRIS] {total_tris} (Player Ship Budget < 3,500)")
    print(f"  [Z BOUNDS] min_z={min_z:.4f}m, max_z={max_z:.4f}m")
    assert abs(min_z) < 1e-3, f"Landing gear wheels not flush with Z=0.000! min_z={min_z}"
    assert total_tris < 3500, f"Exceeded 3,500 tris Player Ship mobile budget: {total_tris}"
    return total_tris


def build_ship_velocity():
    reset_scene()
    mat_list = create_ship_materials()

    build_body_hull(mat_list)
    build_canopy_glass(mat_list)
    build_engine_side("Engine_L", -1.0, mat_list)
    build_engine_side("Engine_R",  1.0, mat_list)
    build_landing_gear(mat_list)

    # Required Standard Attachment Empties (exact legacy & pipeline names)
    add_empty("FX_Core",          ( 0.00,  0.00, Z_HULL),        size=0.60)
    add_empty("Muzzle_Primary_L", (-2.36,  2.42, Z_HULL - 0.36), size=0.40)
    add_empty("Muzzle_Primary_R", ( 2.36,  2.42, Z_HULL - 0.36), size=0.40)
    add_empty("FX_Thruster_L",    (-1.38, -5.82, Z_HULL + 0.08), size=0.45)
    add_empty("FX_Thruster_R",    ( 1.38, -5.82, Z_HULL + 0.08), size=0.45)

    print("=== Ship_Velocity (Hybrid v2) Build Summary ===")
    apply_all_transforms_and_verify()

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


if __name__ == "__main__":
    build_ship_velocity()
