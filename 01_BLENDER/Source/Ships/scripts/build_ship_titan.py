"""
PROJECT NOVA — Hero Gunship: Ship_Titan (CLASS 02: Heavy Gunship / Vanguard)
Reference Contract (calibrated from Ship_Velocity_Stats.txt & AssetLoader.js):
  - Forward Axis: +Y Forward in Blender -> -Z Forward in glTF/Three.js (+Z Up -> +Y Up)
  - Scale: ~1.12x-1.20x bulkier than Ship_Velocity Hybrid v2 (9.71m x 3.21m x 11.60m)
           -> ~11.15m Wingspan x ~3.85m Height x ~12.85m Length
  - Origin (0, 0, 0): Wheel Base Ground Line (Z = 0.000 in Blender / Y = 0.000 in glTF)
           so all 6 heavy tires sit flush on Hangar_Bay LANDING_PAD (r < 3.58m)
  - Modular Meshes:
      * Body_Hull    — Broad armored fuselage, blunt siege prow, dorsal reactor bay,
                       stubby thick wings, wingtip shields, twin heavy cannons, side 6-tube missile pods
      * Canopy_Glass — Reinforced armored gunship cockpit visor + heavy blast-frame roll-cage
      * Engine_L     — Left heavy outboard nacelle, intake cowl, canted dorsal fin, ember-amber thruster
      * Engine_R     — Right heavy outboard nacelle, intake cowl, canted dorsal fin, ember-amber thruster
      * Engine_Main  — 3rd heavy central spine main siege booster
      * Landing_Gear — Independent 3-point heavy tricycle landing gear in its own Collection (hideable!)
  - Attachment Empties (exact AssetLoader.js naming):
      * FX_Core
      * Muzzle_Primary_L, Muzzle_Primary_R
      * Muzzle_Missile_L, Muzzle_Missile_R
      * FX_Thruster_L, FX_Thruster_R, FX_Thruster_Main
  - Budget: Game-ready Low-to-Mid Poly (< 3,500 tris mobile cap, target ~2,800-3,400 tris)
  - Palette: Dark Gunmetal / Tactical Slate Grey + Crimson Red (#FF4D4D/#D93232) /
             Tactical Orange (#FF7A1A) + Ember/Amber Emissive (#FF6A00 / #FFB300)

Usage (Blender 5.3 CLI):
  blender -b --python build_ship_titan.py
"""

import math
import os
import shutil
import bpy
import bmesh
from mathutils import Matrix, Vector


BLEND_OUT = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Ships\Ship_Titan.blend"
GLB_OUT = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Ships\Ship_Titan.glb"
WEB_GLB_OUT = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\assets\models\ships\Ship_Titan.glb"

# Vertical datum: Wheel Base Ground Line = Z 0.000
# Hull centerline sits at Z = 1.65m (vs Ship_Velocity 1.45m), dorsal fins peak at Z ~ 3.85m
Z_HULL = 1.65


# =============================================================================
# Color & Material Helpers (TITAN Crimson-Orange Tactical Gunship PBR Palette)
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
    metallic=0.6,
    roughness=0.38,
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


def create_titan_materials():
    """Heavy Gunship PBR + Ember-Amber Emissive palette matching TITAN Crimson-Orange identity."""
    return [
        # 0: Dark Gunmetal — Primary heavy armor plating
        make_material("Mat_Titan_Gunmetal", "#2E3642", metallic=0.72, roughness=0.34, coat=0.16),
        # 1: Tactical Slate Grey — Upper dorsal carapace, wing slabs, cowlings
        make_material("Mat_Titan_Slate", "#546070", metallic=0.70, roughness=0.30, coat=0.20),
        # 2: Deep Armored Charcoal — Underframe, gun breeches, vents, gear struts
        make_material("Mat_Titan_DarkFrame", "#1A2029", metallic=0.64, roughness=0.44),
        # 3: Crimson Red — Signature TITAN faction armor stripes & tactical markings (rich deep crimson under AgX)
        make_material("Mat_Titan_Crimson", "#B81D24", metallic=0.32, roughness=0.30, coat=0.28),
        # 4: Tactical Orange — Secondary hazard/chevron trim & warhead tips (#FF6B10)
        make_material("Mat_Titan_Orange", "#FF6B10", metallic=0.28, roughness=0.28, coat=0.22),
        # 5: Ember-Orange Emissive — Reactor core vents & thruster primary glow (#FF5500)
        make_material(
            "Mat_Glow_Ember", "#FF5500",
            metallic=0.05, roughness=0.14,
            emission_hex="#FF4800", emission_strength=3.6,
        ),
        # 6: Hot Amber-Gold Emissive — Inner thruster cores & cannon accelerator rings (#FFAA00)
        make_material(
            "Mat_Glow_Amber", "#FFAA00",
            metallic=0.05, roughness=0.12,
            emission_hex="#FF9E00", emission_strength=4.4,
        ),
        # 7: Reinforced Armored Cockpit Visor Glass — Smoked tactical amber-gold ballistic glass
        make_material(
            "Mat_Canopy_Titan", "#3B2214",
            metallic=0.32, roughness=0.07, coat=0.95,
            emission_hex="#FF7A1A", emission_strength=0.45,
        ),
        # 8: Chrome Alloy — Heavy gun barrels & hydraulic oleo pistons
        make_material("Mat_Chrome_Mech", "#BFCAD6", metallic=0.92, roughness=0.15, coat=0.18),
        # 9: Heavy Armored Tire Rubber
        make_material("Mat_Tire_Rubber", "#14181F", metallic=0.04, roughness=0.84),
    ]


M_GUNMETAL = 0
M_SLATE = 1
M_DARK = 2
M_CRIMSON = 3
M_ORANGE = 4
M_EMBER = 5
M_AMBER = 6
M_CANOPY = 7
M_CHROME = 8
M_TIRE = 9


# =============================================================================
# BMesh Geometry Helpers (Mirror-X Symmetry for +Y Forward Gunship)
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
# 1. Body_Hull — Armored Fuselage, Blunt Siege Prow, Stubby Wings,
#                Twin Heavy Cannons & Side 6-Tube Missile Pods
# =============================================================================

def build_body_hull(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL  # 1.65m

    # --- A. Broad Octagonal Armored Fuselage Core (Y: -5.30 -> +5.80, Width ~4.30m!) ---
    def hull_oct(y, wt, wm, wb, zt, zmu, zml, zb):
        return [
            (-wt, y, z0 + zt),
            ( wt, y, z0 + zt),
            ( wm, y, z0 + zmu),
            ( wm, y, z0 + zml),
            ( wb, y, z0 + zb),
            (-wb, y, z0 + zb),
            (-wm, y, z0 + zml),
            (-wm, y, z0 + zmu),
        ]

    fuselage_profiles = [
        hull_oct( 5.80, 0.72, 1.05, 0.80,  0.18,  0.04, -0.22, -0.34),  # Blunt heavy siege prow
        hull_oct( 4.10, 1.12, 1.62, 1.24,  0.54,  0.24, -0.44, -0.62),  # Forward nose armor glacis
        hull_oct( 1.60, 1.38, 2.08, 1.56,  0.84,  0.42, -0.52, -0.74),  # Broad cockpit & shoulder bulkhead
        hull_oct(-2.40, 1.44, 2.15, 1.60,  0.90,  0.44, -0.52, -0.72),  # Heavy armored mid-hull reactor bay
        hull_oct(-5.30, 1.08, 1.52, 1.12,  0.72,  0.34, -0.40, -0.56),  # Reinforced rear engine bulkhead
    ]
    add_loft(bm, fuselage_profiles, mat_idx=M_GUNMETAL)

    # --- B. Blunt Frontal Siege Ram Bumper & Recessed Ember Barrier Emitter ---
    prow_bumper = [
        [(-0.78, 6.15, z0 + 0.14), (0.78, 6.15, z0 + 0.14), (0.94, 6.15, z0 - 0.22), (-0.94, 6.15, z0 - 0.22)],
        [(-1.05, 5.45, z0 + 0.34), (1.05, 5.45, z0 + 0.34), (1.28, 5.45, z0 - 0.34), (-1.28, 5.45, z0 - 0.34)],
    ]
    add_loft(bm, prow_bumper, mat_idx=M_SLATE)
    add_box(bm, (0.0, 6.16, z0 - 0.04), (1.26, 0.08, 0.20), M_DARK)
    add_box(bm, (0.0, 6.20, z0 - 0.04), (1.02, 0.05, 0.09), M_EMBER)
    # Armored chin bumper guards flanking front emitter + belly skid plate
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 0.88, 5.95, z0 - 0.04), (0.28, 0.42, 0.44), M_DARK)
        add_box(bm, (sx * 0.90, 6.10, z0 - 0.04), (0.14, 0.14, 0.30), M_CRIMSON)
    add_box(bm, (0.0, 4.75, z0 - 0.56), (1.42, 1.95, 0.16), M_DARK, rot_euler=(math.radians(10.0), 0.0, 0.0))

    # --- C. Layered Dorsal Carapace Armor Plates & Reactor Core Housing (FX_Core) ---
    glacis_top = [
        [(-0.82, 5.35, z0 + 0.36), (0.82, 5.35, z0 + 0.36), (0.98, 5.35, z0 + 0.26), (-0.98, 5.35, z0 + 0.26)],
        [(-1.08, 3.85, z0 + 0.68), (1.08, 3.85, z0 + 0.68), (1.26, 3.85, z0 + 0.54), (-1.26, 3.85, z0 + 0.54)],
    ]
    add_loft(bm, glacis_top, mat_idx=M_SLATE)
    add_box(bm, (0.0, 4.68, z0 + 0.52), (1.36, 0.42, 0.06), M_CRIMSON, rot_euler=(math.radians(-12.5), 0.0, 0.0))
    add_box(bm, (0.0, 5.02, z0 + 0.45), (1.16, 0.16, 0.06), M_ORANGE, rot_euler=(math.radians(-12.5), 0.0, 0.0))

    # Raised Heavy Dorsal Spine Carapace behind cockpit (Y: +0.55 -> -4.45)
    dorsal_spine = [
        [(-1.06,  0.55, z0 + 1.18), (1.06,  0.55, z0 + 1.18), (1.36,  0.55, z0 + 0.86), (-1.36,  0.55, z0 + 0.86)],
        [(-1.12, -1.35, z0 + 1.24), (1.12, -1.35, z0 + 1.24), (1.42, -1.35, z0 + 0.90), (-1.42, -1.35, z0 + 0.90)],
        [(-0.96, -4.45, z0 + 1.06), (0.96, -4.45, z0 + 1.06), (1.22, -4.45, z0 + 0.76), (-1.22, -4.45, z0 + 0.76)],
    ]
    add_loft(bm, dorsal_spine, mat_idx=M_SLATE)

    # Central Dorsal Reactor Core Bay (above FX_Core) with armored heat-sink ribs & glowing core
    add_box(bm, (0.0, -0.45, z0 + 1.25), (1.38, 2.05, 0.16), M_DARK)
    add_box(bm, (0.0, -0.45, z0 + 1.32), (1.04, 1.56, 0.06), M_EMBER)
    for k in range(4):
        add_box(bm, (0.0, 0.12 - k * 0.38, z0 + 1.36), (1.16, 0.14, 0.08), M_GUNMETAL)
    add_box(bm, (0.0, -0.45, z0 + 1.40), (0.34, 0.72, 0.06), M_AMBER)

    # Bold Crimson Shoulder Carapace Plates flanking Dorsal Spine
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 1.38, -0.65, z0 + 0.96), (0.48, 3.65, 0.20), M_CRIMSON, rot_euler=(0.0, math.radians(22.0 * sx), 0.0))
        add_box(bm, (sx * 1.42,  1.25, z0 + 0.92), (0.44, 0.42, 0.22), M_ORANGE, rot_euler=(0.0, math.radians(22.0 * sx), 0.0))

    # --- D. Heavy Side Cheek Reactive Armor Sponsons (Forward Fuselage Flanks) ---
    sponson_prof = [
        [(1.25,  5.00, z0 + 0.20), (1.76,  5.00, z0 + 0.04), (1.72,  5.00, z0 - 0.36), (1.22,  5.00, z0 - 0.38)],
        [(1.82,  3.15, z0 + 0.46), (2.52,  3.15, z0 + 0.22), (2.46,  3.15, z0 - 0.44), (1.72,  3.15, z0 - 0.50)],
        [(1.98,  0.55, z0 + 0.56), (2.68,  0.55, z0 + 0.28), (2.58,  0.55, z0 - 0.46), (1.92,  0.55, z0 - 0.54)],
        [(1.98, -2.10, z0 + 0.52), (2.60, -2.10, z0 + 0.24), (2.52, -2.10, z0 - 0.44), (1.92, -2.10, z0 - 0.50)],
    ]
    add_mirrored_loft(bm, sponson_prof, mat_idx=M_GUNMETAL)

    for sx in (-1.0, 1.0):
        # Armored cheek intake scoop seated flush with sponson taper + glowing ember core grille
        add_box(bm, (sx * 2.02, 3.28, z0 + 0.00), (0.62, 0.72, 0.50), M_DARK, rot_euler=(0.0, 0.0, math.radians(-12.0 * sx)))
        add_box(bm, (sx * 2.04, 3.60, z0 + 0.00), (0.44, 0.08, 0.32), M_EMBER, rot_euler=(0.0, 0.0, math.radians(-12.0 * sx)))
        # Crimson flank reactive armor slabs
        add_box(bm, (sx * 2.58, 1.75, z0 + 0.14), (0.14, 1.85, 0.38), M_CRIMSON)
        # 3-bar glowing ember radiator gill vents behind cheek
        for k in range(3):
            add_box(bm, (sx * 2.66, 0.30 - k * 0.34, z0 + 0.12), (0.08, 0.16, 0.28), M_EMBER)

    # --- E. Stubby Thick Armored Cantilever Wings (Wingspan ~11.15m, X: -5.58 -> +5.58) ---
    wing_main = [
        [(2.15,  1.25, z0 + 0.30), (2.15, -3.25, z0 + 0.32), (2.15, -3.25, z0 - 0.34), (2.15,  1.25, z0 - 0.32)],
        [(3.95,  0.55, z0 + 0.10), (3.95, -3.05, z0 + 0.12), (3.95, -3.05, z0 - 0.38), (3.95,  0.55, z0 - 0.34)],
        [(5.32, -0.35, z0 - 0.12), (5.32, -2.85, z0 - 0.12), (5.32, -2.85, z0 - 0.46), (5.32, -0.35, z0 - 0.44)],
    ]
    add_mirrored_loft(bm, wing_main, mat_idx=M_GUNMETAL)

    # Upper Slate Reactive Armor Plates
    wing_slate = [
        [(2.35,  0.65, z0 + 0.36), (2.35, -2.75, z0 + 0.38), (2.35, -2.75, z0 + 0.24), (2.35,  0.65, z0 + 0.24)],
        [(4.95, -0.55, z0 - 0.04), (4.95, -2.55, z0 - 0.04), (4.95, -2.55, z0 - 0.14), (4.95, -0.55, z0 - 0.14)],
    ]
    add_mirrored_loft(bm, wing_slate, mat_idx=M_SLATE)

    # Bold Crimson Wing Armor Band + Glowing Ember Leading-Edge Strip
    wing_crimson = [
        [(2.55,  0.95, z0 + 0.34), (2.55,  0.10, z0 + 0.36), (2.55,  0.10, z0 + 0.26), (2.55,  0.95, z0 + 0.24)],
        [(5.05, -0.35, z0 - 0.05), (5.05, -0.95, z0 - 0.05), (5.05, -0.95, z0 - 0.14), (5.05, -0.35, z0 - 0.14)],
    ]
    add_mirrored_loft(bm, wing_crimson, mat_idx=M_CRIMSON)

    wing_ember_edge = [
        [(2.55,  1.22, z0 + 0.14), (2.55,  0.92, z0 + 0.14), (2.55,  0.92, z0 - 0.06), (2.55,  1.22, z0 - 0.06)],
        [(5.22, -0.25, z0 - 0.16), (5.22, -0.50, z0 - 0.16), (5.22, -0.50, z0 - 0.30), (5.22, -0.25, z0 - 0.30)],
    ]
    add_mirrored_loft(bm, wing_ember_edge, mat_idx=M_EMBER)

    # Heavy Angled Wingtip Armor Endplates / Shield Winglets (seated solidly into outer wingtip!)
    for sx in (-1.0, 1.0):
        wx = sx * 5.32
        add_box(bm, (wx, -1.60, z0 - 0.26), (0.30, 2.75, 1.18), M_DARK, rot_euler=(0.0, math.radians(-12.0 * sx), 0.0))
        add_box(bm, (wx + sx * 0.12, -1.60, z0 - 0.22), (0.10, 2.15, 0.72), M_CRIMSON, rot_euler=(0.0, math.radians(-12.0 * sx), 0.0))
        add_box(bm, (wx + sx * 0.16, -1.40, z0 - 0.22), (0.06, 1.15, 0.14), M_AMBER, rot_euler=(0.0, math.radians(-12.0 * sx), 0.0))

    # --- F. Twin Massive Heavy Cannons (Muzzle_Primary_L / R at X = +/-2.95, Y = +4.58, Z = 1.26) ---
    for sx in (-1.0, 1.0):
        gx = sx * 2.95
        gz = z0 - 0.47  # Housing center Z = 1.18m; primary barrel center = gz + 0.08 = 1.26m
        add_box(bm, (gx, 0.65, gz + 0.10), (0.74, 3.35, 0.56), M_DARK)
        add_box(bm, (gx, 0.70, gz + 0.32), (0.62, 2.85, 0.16), M_SLATE)
        add_box(bm, (gx + sx * 0.38, 0.75, gz + 0.10), (0.08, 2.20, 0.28), M_CRIMSON)
        # Forward boxy ventilated barrel shroud
        add_box(bm, (gx, 2.78, gz + 0.04), (0.46, 1.45, 0.40), M_GUNMETAL)
        # Heavy primary chrome barrel extending to Y = +4.35m
        add_cylinder_axis(bm, (gx, 2.25, gz + 0.08), (gx, 4.35, gz + 0.08), 0.145, 0.125, segments=10, mat_idx=M_CHROME)
        # Secondary lower hydraulic recoil cylinder
        add_cylinder_axis(bm, (gx, 2.25, gz - 0.12), (gx, 3.95, gz - 0.12), 0.095, 0.085, segments=8, mat_idx=M_DARK)
        # Glowing Amber accelerator coil + Heavy Boxy Muzzle Brake + Ember muzzle core
        add_cylinder_axis(bm, (gx, 4.02, gz + 0.08), (gx, 4.22, gz + 0.08), 0.165, 0.165, segments=10, mat_idx=M_AMBER, cap0=False, cap1=False)
        add_box(bm, (gx, 4.42, gz + 0.08), (0.34, 0.28, 0.30), M_DARK)
        add_cylinder_axis(bm, (gx, 4.45, gz + 0.08), (gx, 4.56, gz + 0.08), 0.115, 0.105, segments=10, mat_idx=M_EMBER, cap0=False)

    # --- G. Side Multi-Tube Armored Missile Pods (Muzzle_Missile_L / R at X = +/-4.55, Y = +1.48, Z = 1.76) ---
    for sx in (-1.0, 1.0):
        mx = sx * 4.55
        mz = z0 - 0.03  # Pylon datum; pod body center Z = mz + 0.14 = 1.76m
        add_box(bm, (mx, -0.35, mz - 0.22), (0.58, 2.15, 0.34), M_DARK)
        add_box(bm, (mx, -0.20, mz + 0.14), (0.96, 3.05, 0.72), M_GUNMETAL)
        add_box(bm, (mx, -0.20, mz + 0.52), (0.84, 2.75, 0.09), M_SLATE)
        add_box(bm, (mx + sx * 0.50, -0.05, mz + 0.16), (0.07, 2.35, 0.28), M_CRIMSON)
        add_box(bm, (mx + sx * 0.50,  0.95, mz + 0.16), (0.08, 0.34, 0.30), M_ORANGE)
        add_box(bm, (mx, -1.74, mz + 0.14), (0.78, 0.08, 0.54), M_DARK)
        add_box(bm, (mx,  1.32, mz + 0.14), (0.84, 0.08, 0.58), M_DARK)
        # 6 Visible Orange Warhead Cones (2 rows x 3 cols)
        for row_z in (-0.13, 0.13):
            for col_x in (-0.24, 0.0, 0.24):
                add_cylinder_axis(
                    bm,
                    (mx + col_x, 1.33, mz + 0.14 + row_z),
                    (mx + col_x, 1.46, mz + 0.14 + row_z),
                    0.095, 0.052, segments=6, mat_idx=M_ORANGE, cap0=False,
                )

    return finalize_mesh("Body_Hull", bm, mat_list)


# =============================================================================
# 2. Canopy_Glass — Reinforced Armored Gunship Bridge Visor + Blast Roll-Cage
# =============================================================================

def build_canopy_glass(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL

    def visor_ring(y, w_top, w_bot, h_top, h_bot):
        return [
            (-w_bot, y, z0 + h_bot),
            (-w_top, y, z0 + h_top),
            ( w_top, y, z0 + h_top),
            ( w_bot, y, z0 + h_bot),
            ( 0.0,   y, z0 + h_bot - 0.04),
        ]

    visor_profiles = [
        visor_ring(3.92, 0.44, 0.68, 0.72, 0.56),
        visor_ring(2.95, 0.68, 1.02, 1.18, 0.68),
        visor_ring(1.55, 0.76, 1.10, 1.34, 0.76),
        visor_ring(0.55, 0.68, 0.98, 1.24, 0.80),
    ]
    add_loft(bm, visor_profiles, mat_idx=M_CANOPY, smooth=False)

    # Heavy Armored Overhead Roof Hood Plate
    hood_profiles = [
        [(-0.70, 2.90, z0 + 1.24), (0.70, 2.90, z0 + 1.24), (0.82, 2.90, z0 + 1.14), (-0.82, 2.90, z0 + 1.14)],
        [(-0.78, 1.50, z0 + 1.42), (0.78, 1.50, z0 + 1.42), (0.90, 1.50, z0 + 1.30), (-0.90, 1.50, z0 + 1.30)],
        [(-0.72, 0.48, z0 + 1.30), (0.72, 0.48, z0 + 1.30), (0.86, 0.48, z0 + 1.18), (-0.86, 0.48, z0 + 1.18)],
    ]
    add_loft(bm, hood_profiles, mat_idx=M_GUNMETAL)

    # Thick Armored Roll-Cage Mullions & Blast Frame Struts
    add_beam(bm, (0.0, 3.94, z0 + 0.68), (0.0, 2.92, z0 + 1.22), 0.14, 0.12, M_DARK)
    for sx in (-1.0, 1.0):
        add_beam(bm, (sx * 0.68, 3.92, z0 + 0.56), (sx * 0.72, 2.92, z0 + 1.20), 0.14, 0.14, M_DARK)
        add_beam(bm, (sx * 1.04, 2.45, z0 + 0.70), (sx * 0.76, 2.45, z0 + 1.28), 0.12, 0.14, M_DARK)
        add_beam(bm, (sx * 1.08, 1.40, z0 + 0.76), (sx * 0.80, 1.40, z0 + 1.36), 0.14, 0.16, M_DARK)
    add_box(bm, (0.0, 0.52, z0 + 1.04), (1.98, 0.34, 0.54), M_DARK)

    return finalize_mesh("Canopy_Glass", bm, mat_list)


# =============================================================================
# 3 & 4. Engine_L & Engine_R — Massive Outboard Nacelles, Fins & Heavy Nozzles
# =============================================================================

def build_engine_side(name, side_sign, mat_list):
    bm = bmesh.new()
    z0 = Z_HULL
    s = side_sign
    ex = s * 2.15
    ez = z0 + 0.07  # Z = 1.72m

    def pt(x, y, z):
        return (s * x, y, z0 + z)

    def maybe_flip(prof):
        return list(reversed(prof)) if s < 0 else prof

    nacelle_prof = [
        maybe_flip([pt(1.38, -0.95, 0.76), pt(2.88, -0.95, 0.64), pt(2.94, -0.95, -0.46), pt(1.38, -0.95, -0.50)]),
        maybe_flip([pt(1.36, -3.20, 0.82), pt(2.96, -3.20, 0.68), pt(2.96, -3.20, -0.50), pt(1.36, -3.20, -0.52)]),
        maybe_flip([pt(1.42, -5.45, 0.72), pt(2.84, -5.45, 0.60), pt(2.84, -5.45, -0.44), pt(1.42, -5.45, -0.46)]),
    ]
    add_loft(bm, nacelle_prof, mat_idx=M_GUNMETAL)

    cowl_prof = [
        maybe_flip([pt(1.50, -1.10, 0.88), pt(2.74, -1.10, 0.76), pt(2.80, -1.10, 0.62), pt(1.46, -1.10, 0.70)]),
        maybe_flip([pt(1.50, -5.20, 0.82), pt(2.68, -5.20, 0.70), pt(2.74, -5.20, 0.56), pt(1.46, -5.20, 0.64)]),
    ]
    add_loft(bm, cowl_prof, mat_idx=M_SLATE)

    # Forward Armored Air Intake Scoop
    add_box(bm, (ex, -1.05, z0 + 0.86), (1.18, 0.96, 0.42), M_DARK)
    add_box(bm, (ex, -1.05, z0 + 1.08), (1.08, 0.86, 0.08), M_SLATE)
    # Outboard Crimson armor badge + Ember heat vent
    add_box(bm, (s * 2.98, -3.25, z0 + 0.14), (0.08, 1.45, 0.34), M_CRIMSON)
    add_box(bm, (s * 3.00, -4.35, z0 + 0.14), (0.08, 0.72, 0.18), M_EMBER)

    # Aggressive Stocky Armored Canted Tail Fin (Z up to ~3.85m!)
    fin_prof = [
        maybe_flip([pt(2.02, -2.15, 0.76), pt(2.38, -2.15, 0.76), pt(2.38, -5.25, 0.68), pt(2.02, -5.25, 0.68)]),
        maybe_flip([pt(2.62, -3.55, 2.18), pt(2.80, -3.55, 2.18), pt(2.80, -5.65, 2.08), pt(2.62, -5.65, 2.08)]),
    ]
    add_loft(bm, fin_prof, mat_idx=M_GUNMETAL)

    fin_lead = [
        maybe_flip([pt(2.02, -2.02, 0.78), pt(2.36, -2.02, 0.78), pt(2.36, -2.42, 0.78), pt(2.02, -2.42, 0.78)]),
        maybe_flip([pt(2.62, -3.45, 2.18), pt(2.80, -3.45, 2.18), pt(2.80, -3.85, 2.18), pt(2.62, -3.85, 2.18)]),
    ]
    add_loft(bm, fin_lead, mat_idx=M_CRIMSON)
    add_box(bm, (s * 2.71, -4.60, z0 + 2.15), (0.18, 1.85, 0.10), M_ORANGE, rot_euler=(0.0, math.radians(-16.0 * s), 0.0))

    # Massive Rear Thruster Nozzle Assembly (Y: -5.35 -> -6.48m)
    add_cylinder_axis(bm, (ex, -5.35, ez), (ex, -6.02, ez), 0.72, 0.66, segments=12, mat_idx=M_DARK, smooth=True)
    add_cylinder_axis(bm, (ex, -5.84, ez), (ex, -5.98, ez), 0.69, 0.68, segments=12, mat_idx=M_ORANGE)
    add_cylinder_axis(bm, (ex, -5.98, ez), (ex, -6.48, ez), 0.66, 0.56, segments=12, mat_idx=M_SLATE, cap1=False)
    add_cylinder_axis(bm, (ex, -6.06, ez), (ex, -6.44, ez), 0.50, 0.44, segments=12, mat_idx=M_EMBER)
    add_cylinder_axis(bm, (ex, -6.28, ez), (ex, -6.46, ez), 0.30, 0.24, segments=10, mat_idx=M_AMBER)

    return finalize_mesh(name, bm, mat_list)


# =============================================================================
# 5. Engine_Main — 3rd Heavy Center Main Siege Booster (Y: -3.85 -> -6.65m)
# =============================================================================

def build_engine_main(mat_list):
    bm = bmesh.new()
    z0 = Z_HULL
    ez = z0 + 0.13  # Z = 1.78m

    booster_cowl = [
        [(-0.98, -3.85, z0 + 0.96), (0.98, -3.85, z0 + 0.96), (1.14, -3.85, z0 - 0.38), (-1.14, -3.85, z0 - 0.38)],
        [(-0.88, -5.55, z0 + 0.90), (0.88, -5.55, z0 + 0.90), (1.02, -5.55, z0 - 0.34), (-1.02, -5.55, z0 - 0.34)],
    ]
    add_loft(bm, booster_cowl, mat_idx=M_DARK)
    add_box(bm, (0.0, -4.70, z0 + 0.96), (1.32, 1.55, 0.14), M_CRIMSON)

    add_cylinder_axis(bm, (0.0, -5.45, ez), (0.0, -6.12, ez), 0.84, 0.76, segments=14, mat_idx=M_DARK, smooth=True)
    add_cylinder_axis(bm, (0.0, -5.94, ez), (0.0, -6.08, ez), 0.79, 0.78, segments=14, mat_idx=M_CRIMSON)
    add_cylinder_axis(bm, (0.0, -6.08, ez), (0.0, -6.65, ez), 0.76, 0.64, segments=14, mat_idx=M_SLATE, cap1=False)
    add_cylinder_axis(bm, (0.0, -6.18, ez), (0.0, -6.60, ez), 0.58, 0.50, segments=14, mat_idx=M_EMBER)
    add_cylinder_axis(bm, (0.0, -6.40, ez), (0.0, -6.63, ez), 0.36, 0.30, segments=12, mat_idx=M_AMBER)

    return finalize_mesh("Engine_Main", bm, mat_list)


# =============================================================================
# 6. Landing_Gear — Heavy-Duty 3-Point Tricycle Gear (Own Object & Collection!)
#    ALL 6 TIRES TOUCH EXACT GROUND LINE Z = 0.000 (glTF Y = 0.000)!
# =============================================================================

def build_landing_gear(mat_list):
    bm = bmesh.new()

    def add_wheel(cx, cy, radius, width):
        cz = radius  # segments=12 (divisible by 4) along +X => bottom hits EXACT Z = 0.000!
        add_cylinder_axis(bm, (cx - width * 0.5, cy, cz), (cx + width * 0.5, cy, cz), radius, radius, segments=12, mat_idx=M_TIRE, smooth=True)
        add_cylinder_axis(bm, (cx - width * 0.54, cy, cz), (cx + width * 0.54, cy, cz), radius * 0.50, radius * 0.50, segments=6, mat_idx=M_SLATE)

    # A. Heavy Front Twin-Wheel Nose Gear (X = 0.0, Y = +2.75, r_pad = 2.75m < 3.58m)
    ny = 2.75
    nr = 0.24
    add_wheel(-0.18, ny, nr, 0.16)
    add_wheel( 0.18, ny, nr, 0.16)
    add_cylinder_axis(bm, (-0.28, ny, nr), (0.28, ny, nr), 0.055, 0.055, segments=6, mat_idx=M_DARK)

    p_n_axle = Vector((0.0, ny, nr))
    p_n_mid = Vector((0.0, ny + 0.08, 0.68))
    p_n_top = Vector((0.0, ny + 0.18, 1.20))
    add_cylinder_axis(bm, p_n_axle, p_n_mid, 0.072, 0.072, segments=6, mat_idx=M_CHROME, cap0=False, cap1=False)
    add_cylinder_axis(bm, p_n_mid, p_n_top, 0.115, 0.125, segments=6, mat_idx=M_DARK, cap1=False)
    add_cylinder_axis(bm, (0.0, ny + 0.10, 0.74), (0.0, ny + 0.12, 0.84), 0.128, 0.128, segments=6, mat_idx=M_ORANGE, cap0=False, cap1=False)
    add_beam(bm, (0.0, ny + 0.10, 0.72), (0.0, ny + 0.78, 1.18), 0.085, 0.085, M_SLATE)
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 0.42, ny + 0.22, 0.96), (0.06, 0.96, 0.38), M_GUNMETAL, rot_euler=(0.0, math.radians(10.0 * sx), 0.0))

    # B. Heavy Rear Main Bogie Gear (X = +/-2.25, Y = -2.30, r_pad = 3.22m < 3.58m)
    my = -2.30
    mr = 0.30
    for sx in (-1.0, 1.0):
        mx = sx * 2.25
        add_wheel(mx - 0.20, my, mr, 0.20)
        add_wheel(mx + 0.20, my, mr, 0.20)
        add_cylinder_axis(bm, (mx - 0.32, my, mr), (mx + 0.32, my, mr), 0.068, 0.068, segments=6, mat_idx=M_DARK)

        p_m_axle = Vector((mx, my, mr))
        p_m_mid = Vector((mx - sx * 0.12, my + 0.04, 0.80))
        p_m_top = Vector((mx - sx * 0.28, my + 0.12, 1.38))
        add_cylinder_axis(bm, p_m_axle, p_m_mid, 0.085, 0.085, segments=6, mat_idx=M_CHROME, cap0=False, cap1=False)
        add_cylinder_axis(bm, p_m_mid, p_m_top, 0.135, 0.145, segments=6, mat_idx=M_DARK, cap1=False)
        add_cylinder_axis(
            bm,
            p_m_mid + Vector((0, 0, 0.08)),
            p_m_mid + Vector((-sx * 0.03, 0.01, 0.18)),
            0.148, 0.148, segments=6, mat_idx=M_ORANGE, cap0=False, cap1=False,
        )
        add_beam(bm, p_m_mid, (sx * 1.15, my + 0.05, 1.16), 0.095, 0.095, M_SLATE)
        add_box(bm, (mx + sx * 0.38, my + 0.05, 1.06), (0.07, 1.22, 0.52), M_GUNMETAL, rot_euler=(0.0, math.radians(-14.0 * sx), 0.0))

    gear_col = bpy.data.collections.new("Landing_Gear")
    bpy.context.scene.collection.children.link(gear_col)
    return finalize_mesh("Landing_Gear", bm, mat_list, collection=gear_col)


# =============================================================================
# Build, Apply All Transforms, Verify Budget & Wheel Base Z = 0, Save & Export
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
    print(f"  [TOTAL TRIS] {total_tris} (Target 2,000-4,500 | Player Mobile Budget < 3,500)")
    print(f"  [BLENDER DIMS X/Y/Z] {dims.x:.3f}m x {dims.y:.3f}m x {dims.z:.3f}m")
    print(f"  [Z BOUNDS] min_z={min_v.z:.4f}m, max_z={max_v.z:.4f}m")
    assert abs(min_v.z) < 1e-3, f"Landing gear wheels not flush with Z=0.000! min_z={min_v.z}"
    assert total_tris <= 3500, f"Exceeded 3,500 tris Player Ship mobile budget: {total_tris}"
    return total_tris


def build_ship_titan():
    reset_scene()
    mat_list = create_titan_materials()

    build_body_hull(mat_list)
    build_canopy_glass(mat_list)
    build_engine_side("Engine_L", -1.0, mat_list)
    build_engine_side("Engine_R",  1.0, mat_list)
    build_engine_main(mat_list)
    build_landing_gear(mat_list)

    # Required Standard Attachment Empties (exact AssetLoader.js naming!)
    add_empty("FX_Core",          ( 0.00,  0.00, Z_HULL),        size=0.65)
    add_empty("Muzzle_Primary_L", (-2.95,  4.58, Z_HULL - 0.39), size=0.45)
    add_empty("Muzzle_Primary_R", ( 2.95,  4.58, Z_HULL - 0.39), size=0.45)
    add_empty("Muzzle_Missile_L", (-4.55,  1.48, Z_HULL + 0.11), size=0.45)
    add_empty("Muzzle_Missile_R", ( 4.55,  1.48, Z_HULL + 0.11), size=0.45)
    add_empty("FX_Thruster_L",    (-2.15, -6.50, Z_HULL + 0.07), size=0.50)
    add_empty("FX_Thruster_R",    ( 2.15, -6.50, Z_HULL + 0.07), size=0.50)
    add_empty("FX_Thruster_Main", ( 0.00, -6.68, Z_HULL + 0.13), size=0.55)

    print("=== Ship_Titan (Heavy Gunship) Build Summary ===")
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
    build_ship_titan()
