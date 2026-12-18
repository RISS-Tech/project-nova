"""
PROJECT NOVA — Shared Blender 5.3 Material & Geometry Utilities for Stage 1 Enemies
Follows project-nova-3d-pipeline standards:
  - Facing -X (Left), +Z Up (Blender) -> +Y Up (glTF/Roblox)
  - 1.0 Blender Meter = 1.0 Roblox Stud
  - Origin at (0, 0, 0)
  - Strictly < 800 tris per enemy
  - Zero PointLights / SpotLights / Cameras in exported .blend/.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(hex_str):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def reset_scene():
    """Start from a completely empty Blender scene (no default cube, camera, or light)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def _make_bsdf_material(name, hex_color, metallic=0.0, roughness=0.5, coat=0.0, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    rgba = hex_to_rgba(hex_color)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat

    if emission_hex and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_to_rgba(emission_hex)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def create_enemy_materials():
    """Create the official PROJECT NOVA Enemy Faction palette from palette-and-materials.md."""
    return {
        "chassis": _make_bsdf_material("Mat_Enemy_Chassis", "#231E2D", metallic=0.45, roughness=0.42),
        "crimson": _make_bsdf_material("Mat_Enemy_Crimson", "#9E1F3F", metallic=0.35, roughness=0.36, coat=0.15),
        "steel": _make_bsdf_material("Mat_Enemy_Steel", "#4B4458", metallic=0.65, roughness=0.35),
        "glow_red": _make_bsdf_material("Mat_Enemy_Glow_Red", "#FF2A4B", metallic=0.05, roughness=0.15, emission_hex="#FF2A4B", emission_strength=5.0),
        "glow_pink": _make_bsdf_material("Mat_Enemy_Glow_Pink", "#FF2E93", metallic=0.05, roughness=0.15, emission_hex="#FF2E93", emission_strength=4.5),
        "glow_orange": _make_bsdf_material("Mat_Enemy_Glow_Orange", "#FF6B1A", metallic=0.05, roughness=0.15, emission_hex="#FF6B1A", emission_strength=4.5),
        "core_hot": _make_bsdf_material("Mat_Enemy_Core_Hot", "#FFF0F5", metallic=0.00, roughness=0.10, emission_hex="#FF2A4B", emission_strength=6.0),
    }


def add_loft(bm, profiles, mat_idx=0, cap_start=True, cap_end=True):
    """
    Create a closed lofted mesh from a list of 3D point loops (all same length N >= 3).
    Automatically ensures outward-facing normals.
    """
    rings = []
    for prof in profiles:
        ring = [bm.verts.new(Vector(p)) for p in prof]
        rings.append(ring)

    n = len(rings[0])
    created_faces = []
    for r_i in range(len(rings) - 1):
        r0 = rings[r_i]
        r1 = rings[r_i + 1]
        for i in range(n):
            j = (i + 1) % n
            try:
                f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
                f.material_index = mat_idx
                created_faces.append(f)
            except ValueError:
                pass

    if cap_start and n >= 3:
        try:
            f = bm.faces.new(list(reversed(rings[0])))
            f.material_index = mat_idx
            created_faces.append(f)
        except ValueError:
            pass
    if cap_end and n >= 3:
        try:
            f = bm.faces.new(rings[-1])
            f.material_index = mat_idx
            created_faces.append(f)
        except ValueError:
            pass

    return created_faces


def mirror_profile_y(prof):
    """Mirror a profile across the Y=0 plane and reverse winding so normals stay outward."""
    return [(x, -y, z) for (x, y, z) in reversed(prof)]


def add_mirrored_loft(bm, profiles, mat_idx=0, cap_start=True, cap_end=True):
    """Add both +Y and mirrored -Y lofts."""
    f1 = add_loft(bm, profiles, mat_idx=mat_idx, cap_start=cap_start, cap_end=cap_end)
    mirrored = [mirror_profile_y(p) for p in profiles]
    f2 = add_loft(bm, mirrored, mat_idx=mat_idx, cap_start=cap_start, cap_end=cap_end)
    return f1 + f2


def add_box(bm, center, size, mat_idx=0, rot_euler=(0.0, 0.0, 0.0)):
    """Add an oriented box of dimensions size=(sx, sy, sz) at center."""
    mat = Matrix.Translation(Vector(center))
    if any(rot_euler):
        mat = mat @ Matrix.Rotation(rot_euler[2], 4, "Z") @ Matrix.Rotation(rot_euler[1], 4, "Y") @ Matrix.Rotation(rot_euler[0], 4, "X")
    scale_m = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat @ scale_m)
    verts = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in verts for v in f.verts)]
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_cylinder_x(bm, x0, x1, y, z, r0, r1, segments=8, mat_idx=0, cap_x0=True, cap_x1=True, cap_x0_mat=None, cap_x1_mat=None):
    """Create a tapered cylinder / nozzle aligned along the X axis from x0 to x1."""
    ring0 = []
    ring1 = []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments + (math.pi / segments)
        cy = math.cos(ang)
        cz = math.sin(ang)
        ring0.append(bm.verts.new((x0, y + r0 * cy, z + r0 * cz)))
        ring1.append(bm.verts.new((x1, y + r1 * cy, z + r1 * cz)))

    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        f = bm.faces.new((ring0[i], ring1[i], ring1[j], ring0[j]))
        f.material_index = mat_idx
        faces.append(f)

    if cap_x0:
        f0 = bm.faces.new(list(reversed(ring0)))
        f0.material_index = cap_x0_mat if cap_x0_mat is not None else mat_idx
        faces.append(f0)
    if cap_x1:
        f1 = bm.faces.new(ring1)
        f1.material_index = cap_x1_mat if cap_x1_mat is not None else mat_idx
        faces.append(f1)
    return faces


def add_cylinder_z(bm, z0, z1, x, y, r0, r1, segments=8, mat_idx=0, cap_z0=True, cap_z1=True):
    """Create a tapered cylinder aligned along the Z axis from z0 to z1."""
    ring0 = []
    ring1 = []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments + (math.pi / segments)
        cx = math.cos(ang)
        cy = math.sin(ang)
        ring0.append(bm.verts.new((x + r0 * cx, y + r0 * cy, z0)))
        ring1.append(bm.verts.new((x + r1 * cx, y + r1 * cy, z1)))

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


def finalize_mesh(name, bm, mat_list, flat_shading=True):
    """Recalculate normals, remove doubles, create Mesh object, assign materials."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for m in mat_list:
        mesh.materials.append(m)

    if flat_shading:
        for p in mesh.polygons:
            p.use_smooth = False

    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_empty(name, loc, size=0.3):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = size
    empty.location = Vector(loc)
    bpy.context.scene.collection.objects.link(empty)
    return empty


def apply_all_transforms_and_tri_report():
    """Apply transforms on all meshes and return total triangle count."""
    bpy.ops.object.select_all(action="DESELECT")
    total_tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            obj.select_set(False)

            # Count triangles
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris = len(bm.faces)
            bm.free()
            total_tris += tris
            print(f"  [MESH] {obj.name}: {tris} tris")
    print(f"  [TOTAL TRIS] {total_tris}")
    return total_tris


def save_and_export(blend_path, glb_path):
    """Save master .blend and export clean .glb (meshes + empties only)."""
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)

    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[SAVED BLEND] {blend_path}")

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_lights=False,
        export_cameras=False,
        export_extras=True,
    )
    print(f"[EXPORTED GLB] {glb_path}")
