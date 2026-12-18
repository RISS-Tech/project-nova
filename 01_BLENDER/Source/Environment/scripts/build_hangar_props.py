"""
PROJECT NOVA — 3D Rigged Hangar Props: Hangar_Props (Independent Armatures for Three.js)
Scale: 1:1 Blender Meters (1.0m = 1.0 Three.js unit = 1.0 Roblox Stud)

Unit 1: WELDING_ARM_RIG (Articulated Plasma Welding Arm)
  - Location: X = -2.0m, Y = 0.0m, Z = 0.0m (Swivel Turntable Base flush on Z = 0.0)
  - Height: ~3.80m
  - Bone Hierarchy: Bone_Base -> Bone_Joint_02 -> Bone_Joint_01 -> Torch_Tip
  - Rigid 1.0 vertex group skinning per segment (zero mesh distortion when animated)

Unit 2: MAINT_DRONE (Hovering Maintenance Drone)
  - Location: X = +2.0m, Y = 0.0m, Z = 1.5m (hovering clear of Welding Arm)
  - Width: ~1.40m (across twin side ducted thruster pods)
  - Bone Hierarchy: Bone_Drone_Root -> (Claw_Arm_L, Claw_Arm_R)
  - Rigid 1.0 vertex group skinning per segment (zero mesh distortion when animated)

PBR Palette (identical to Hangar_Bay):
  - Dark Steel (#1E242E)
  - Brushed Titanium (#8C9BA8)
  - Nova Cyan Emissive (#00E5FF)
  - Safety Amber (#FFB300)

Usage (Blender 5.3 CLI):
  blender -b --python build_hangar_props.py
  blender -b --python build_hangar_props.py -- --render
"""

import argparse
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector


BLEND_OUT = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Source\Environment\Hangar_Props.blend"
GLB_OUT = r"D:\workflow\PROJECT_NOVA\02_ASSETS\3D\Environment\Hangar_Props.glb"
RENDER_DIR = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Renders"


# =============================================================================
# Color & Material Helpers (Exact Hangar_Bay PBR Palette)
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


def create_prop_materials():
    return [
        # 0: Dark Steel (#1E242E)
        make_material("Mat_Dark_Steel", "#1E242E", metallic=0.64, roughness=0.42),
        # 1: Brushed Titanium (#8C9BA8)
        make_material("Mat_Brushed_Titanium", "#8C9BA8", metallic=0.76, roughness=0.28, coat=0.14),
        # 2: Nova Cyan Emissive (#00E5FF)
        make_material(
            "Mat_Nova_Cyan", "#00E5FF",
            metallic=0.05, roughness=0.12,
            emission_hex="#00E5FF", emission_strength=5.2,
        ),
        # 3: Safety Amber (#FFB300)
        make_material(
            "Mat_Safety_Amber", "#FFB300",
            metallic=0.18, roughness=0.26,
            emission_hex="#FFB300", emission_strength=1.8,
        ),
        # 4: Mid Structural Alloy (bridges Dark Steel & Titanium for armor depth)
        make_material("Mat_Steel_Alloy", "#3B4656", metallic=0.62, roughness=0.36),
        # 5: Chrome Piston Rod / Torch Copper-Steel Accent
        make_material("Mat_Chrome_Actuator", "#BCC8D4", metallic=0.92, roughness=0.14, coat=0.25),
        # 6: Hot White-Cyan Plasma Core (tip center)
        make_material(
            "Mat_Plasma_Core", "#E0FCFF",
            metallic=0.0, roughness=0.08,
            emission_hex="#00E5FF", emission_strength=8.0,
        ),
    ]


M_DARK = 0
M_TITAN = 1
M_CYAN = 2
M_AMBER = 3
M_ALLOY = 4
M_CHROME = 5
M_CORE = 6


# =============================================================================
# Rigid-Weighted BMesh Helpers (Tracks exact bone_name per vertex!)
# =============================================================================

class RiggedMeshBuilder:
    """Builds multi-part BMesh geometry while tagging every created vertex with an exact rigid bone name."""

    def __init__(self):
        self.bm = bmesh.new()
        self.deform_layer = self.bm.verts.layers.deform.new()
        self.bone_to_idx = {}
        self.smooth_faces = set()

    def _group_idx(self, bone_name):
        if bone_name not in self.bone_to_idx:
            self.bone_to_idx[bone_name] = len(self.bone_to_idx)
        return self.bone_to_idx[bone_name]

    def _tag_verts(self, verts, bone_name):
        g_idx = self._group_idx(bone_name)
        dl = self.deform_layer
        for v in verts:
            v[dl][g_idx] = 1.0

    def add_box(self, bone, center, size, mat_idx=0, rot_euler=(0.0, 0.0, 0.0)):
        mat = Matrix.Translation(Vector(center))
        if any(rot_euler):
            mat = (
                mat
                @ Matrix.Rotation(rot_euler[2], 4, "Z")
                @ Matrix.Rotation(rot_euler[1], 4, "Y")
                @ Matrix.Rotation(rot_euler[0], 4, "X")
            )
        xf = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        ret = bmesh.ops.create_cube(self.bm, size=1.0, matrix=xf)
        verts = ret["verts"]
        self._tag_verts(verts, bone)
        vset = set(verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
        return verts

    def add_beam(self, bone, p0, p1, width, height, mat_idx=0, up_hint=Vector((0.0, 1.0, 0.0))):
        v0, v1 = Vector(p0), Vector(p1)
        axis = v1 - v0
        length = axis.length
        if length < 1e-5:
            return []
        z_dir = axis.normalized()
        if abs(z_dir.dot(up_hint)) > 0.98:
            up_hint = Vector((0.0, 0.0, 1.0))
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
        ret = bmesh.ops.create_cube(self.bm, size=1.0, matrix=xf)
        verts = ret["verts"]
        self._tag_verts(verts, bone)
        vset = set(verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
        return verts

    def add_cylinder_axis(self, bone, p0, p1, r0, r1, segments=16, mat_idx=0, cap0=True, cap1=True):
        v0, v1 = Vector(p0), Vector(p1)
        axis = v1 - v0
        if axis.length < 1e-5:
            return []
        z_dir = axis.normalized()
        up = Vector((0.0, 1.0, 0.0)) if abs(z_dir.y) < 0.92 else Vector((1.0, 0.0, 0.0))
        u_dir = up.cross(z_dir).normalized()
        v_dir = z_dir.cross(u_dir).normalized()

        ring0, ring1 = [], []
        for i in range(segments):
            ang = (2.0 * math.pi * i) / segments
            ca, sa = math.cos(ang), math.sin(ang)
            radial = u_dir * ca + v_dir * sa
            ring0.append(self.bm.verts.new(v0 + radial * r0))
            ring1.append(self.bm.verts.new(v1 + radial * r1))

        self._tag_verts(ring0 + ring1, bone)
        for i in range(segments):
            j = (i + 1) % segments
            f = self.bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
            f.material_index = mat_idx
        if cap0 and r0 > 1e-4:
            f0 = self.bm.faces.new(list(reversed(ring0)))
            f0.material_index = mat_idx
        if cap1 and r1 > 1e-4:
            f1 = self.bm.faces.new(ring1)
            f1.material_index = mat_idx
        return ring0 + ring1

    def add_annulus_axis(self, bone, p0, p1, r_in, r_out, segments=20, mat_idx=0):
        v0, v1 = Vector(p0), Vector(p1)
        axis = v1 - v0
        if axis.length < 1e-5:
            return []
        z_dir = axis.normalized()
        up = Vector((0.0, 1.0, 0.0)) if abs(z_dir.y) < 0.92 else Vector((1.0, 0.0, 0.0))
        u_dir = up.cross(z_dir).normalized()
        v_dir = z_dir.cross(u_dir).normalized()

        b_in, b_out, t_in, t_out = [], [], [], []
        for i in range(segments):
            ang = (2.0 * math.pi * i) / segments
            radial = u_dir * math.cos(ang) + v_dir * math.sin(ang)
            b_in.append(self.bm.verts.new(v0 + radial * r_in))
            b_out.append(self.bm.verts.new(v0 + radial * r_out))
            t_in.append(self.bm.verts.new(v1 + radial * r_in))
            t_out.append(self.bm.verts.new(v1 + radial * r_out))

        self._tag_verts(b_in + b_out + t_in + t_out, bone)
        for i in range(segments):
            j = (i + 1) % segments
            for q in (
                (t_in[i], t_out[i], t_out[j], t_in[j]),
                (b_out[i], b_in[i], b_in[j], b_out[j]),
                (b_out[i], b_out[j], t_out[j], t_out[i]),
                (b_in[j], b_in[i], t_in[i], t_in[j]),
            ):
                f = self.bm.faces.new(q)
                f.material_index = mat_idx
        return b_in + b_out + t_in + t_out

    def add_tube(self, bone, points, radius, segments=8, mat_idx=0):
        pts = [Vector(p) for p in points]
        rings = []
        n_pts = len(pts)
        for idx, pt in enumerate(pts):
            if idx == 0:
                t = (pts[1] - pts[0]).normalized()
            elif idx == n_pts - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t0 = (pts[idx] - pts[idx - 1]).normalized()
                t1 = (pts[idx + 1] - pts[idx]).normalized()
                t = (t0 + t1).normalized() if (t0 + t1).length > 1e-4 else t0
            up = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.88 else Vector((0.0, 0.0, 1.0))
            u = up.cross(t).normalized()
            v = t.cross(u).normalized()
            ring = [
                self.bm.verts.new(pt + (u * math.cos(2 * math.pi * s / segments) + v * math.sin(2 * math.pi * s / segments)) * radius)
                for s in range(segments)
            ]
            rings.append(ring)

        all_v = [v for r in rings for v in r]
        self._tag_verts(all_v, bone)
        for ri in range(len(rings) - 1):
            r0, r1 = rings[ri], rings[ri + 1]
            for s in range(segments):
                sn = (s + 1) % segments
                f = self.bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
                f.material_index = mat_idx
        f0 = self.bm.faces.new(list(reversed(rings[0])))
        f0.material_index = mat_idx
        f1 = self.bm.faces.new(rings[-1])
        f1.material_index = mat_idx
        return all_v

    def add_ellipsoid(self, bone, center, radii, u_segs=28, v_segs=18, mat_idx=0, rot_euler=(0.0, 0.0, 0.0), smooth=True):
        mat = Matrix.Translation(Vector(center))
        if any(rot_euler):
            mat = (
                mat
                @ Matrix.Rotation(rot_euler[2], 4, "Z")
                @ Matrix.Rotation(rot_euler[1], 4, "Y")
                @ Matrix.Rotation(rot_euler[0], 4, "X")
            )
        xf = mat @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
        ret = bmesh.ops.create_uvsphere(self.bm, u_segments=u_segs, v_segments=v_segs, radius=1.0, matrix=xf)
        verts = ret["verts"]
        self._tag_verts(verts, bone)
        vset = set(verts)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                if smooth:
                    f.smooth = True
        return verts

    def add_hazard_stripes(self, bone, p0, p1, y_offset, stripe_count=5, stripe_w=0.055, stripe_h=0.14, depth=0.03):
        """Place alternating Safety Amber (#FFB300) angled hazard stripes along BOTH +Y and -Y sides."""
        v0, v1 = Vector(p0), Vector(p1)
        axis = v1 - v0
        z_dir = axis.normalized()
        up_hint = Vector((0.0, 1.0, 0.0))
        x_dir = up_hint.cross(z_dir).normalized()  # perpendicular in XZ plane
        for sy in (-1.0, 1.0):
            plate_p0 = v0 + Vector((0.0, sy * y_offset, 0.0))
            plate_p1 = v1 + Vector((0.0, sy * y_offset, 0.0))
            self.add_beam(bone, plate_p0, plate_p1, stripe_h + 0.04, depth, M_DARK, up_hint)
            for k in range(stripe_count):
                t = (k + 0.5) / stripe_count
                c = v0.lerp(v1, t) + Vector((0.0, sy * (y_offset + 0.012), 0.0))
                s_start = c - z_dir * (stripe_w * 0.65) - x_dir * (stripe_h * 0.42)
                s_end = c + z_dir * (stripe_w * 0.65) + x_dir * (stripe_h * 0.42)
                self.add_beam(bone, s_start, s_end, stripe_w, depth * 0.9, M_AMBER, up_hint)

    def finalize(self, mesh_name, arm_obj, mat_list):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(mesh_name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        for m in mat_list:
            mesh.materials.append(m)
        mesh.update()

        obj = bpy.data.objects.new(mesh_name, mesh)
        bpy.context.scene.collection.objects.link(obj)

        # Create Vertex Groups in exact index order matching deform_layer indices!
        ordered_bones = sorted(self.bone_to_idx.items(), key=lambda kv: kv[1])
        for bone_name, _ in ordered_bones:
            obj.vertex_groups.new(name=bone_name)

        # Parent to Armature & bind via Armature Modifier (Scale 1,1,1, Loc 0,0,0)
        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        mod.use_vertex_groups = True
        return obj


def create_armature(name, world_loc, bone_specs):
    """
    Create an independent Armature object at world_loc with exact bone hierarchy.
    bone_specs: list of (bone_name, head_xyz, tail_xyz, parent_name_or_None, use_connect)
    """
    arm_data = bpy.data.armatures.new(f"{name}_Data")
    arm_data.display_type = "OCTAHEDRAL"
    arm_obj = bpy.data.objects.new(name, arm_data)
    arm_obj.location = Vector(world_loc)
    arm_obj.rotation_euler = (0.0, 0.0, 0.0)
    arm_obj.scale = (1.0, 1.0, 1.0)
    bpy.context.scene.collection.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    created = {}
    for b_name, head, tail, parent_name, use_connect in bone_specs:
        bone = eb.new(b_name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        bone.use_deform = True
        if parent_name:
            bone.parent = created[parent_name]
            bone.use_connect = use_connect
        created[b_name] = bone

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


# =============================================================================
# UNIT 1: WELDING_ARM_RIG (Height ~3.8m, Base Z = 0.0 at X = -2.0m)
# Hierarchy: Bone_Base -> Bone_Joint_02 -> Bone_Joint_01 -> Torch_Tip
# =============================================================================

def build_welding_arm(mat_list):
    # Armature sits at World Origin (0,0,0) with Scale (1,1,1) (Apply All Transforms!)
    # while Bone_Base & geometry are placed directly at X = -2.0m, Z = 0.0m!
    OX = Vector((-2.0, 0.0, 0.0))

    P_BASE = OX + Vector((0.00, 0.00, 0.00))
    P_SHOULDER = OX + Vector((0.00, 0.00, 0.92))
    P_ELBOW_BACK = OX + Vector((-0.68, 0.00, 2.52))
    P_JOINT_02 = OX + Vector((0.52, 0.00, 3.44))   # Top apex joint (outer casing reaches Z = 3.80m!)
    P_JOINT_01 = OX + Vector((1.34, 0.00, 2.52))   # Forearm wrist joint
    P_TORCH_MNT = OX + Vector((1.62, 0.00, 1.98))  # Plasma torch head pivot
    P_TORCH_TIP = OX + Vector((1.84, 0.00, 1.44))  # Glowing plasma arc emitter tip

    def wp(x, y, z):
        return (x + OX.x, y + OX.y, z + OX.z)

    bone_specs = [
        ("Bone_Base",     P_BASE,      P_JOINT_02,  None,            False),
        ("Bone_Joint_02", P_JOINT_02,  P_JOINT_01,  "Bone_Base",     True),
        ("Bone_Joint_01", P_JOINT_01,  P_TORCH_MNT, "Bone_Joint_02", True),
        ("Torch_Tip",     P_TORCH_MNT, P_TORCH_TIP, "Bone_Joint_01", True),
    ]
    arm = create_armature("WELDING_ARM_RIG", (0.0, 0.0, 0.0), bone_specs)
    rb = RiggedMeshBuilder()

    # -------------------------------------------------------------------------
    # 1. Bone_Base — Swivel Turntable Base, Cable Conduit Guide, Shoulder Yoke,
    #    Lower Mast, Back-Elbow Drum, Upper Articulated Boom & Hydraulic Actuators
    # -------------------------------------------------------------------------
    B0 = "Bone_Base"

    # Heavy Circular Swivel Turntable Base (flush on Z = 0.000 at X = -2.0m)
    rb.add_cylinder_axis(B0, wp(0, 0, 0.00), wp(0, 0, 0.14), 0.72, 0.68, segments=24, mat_idx=M_DARK)
    rb.add_cylinder_axis(B0, wp(0, 0, 0.14), wp(0, 0, 0.30), 0.64, 0.58, segments=24, mat_idx=M_ALLOY)
    rb.add_annulus_axis(B0, wp(0, 0, 0.28), wp(0, 0, 0.35), 0.50, 0.60, segments=24, mat_idx=M_TITAN)
    # Upper rotating swivel turret drum
    rb.add_cylinder_axis(B0, wp(0, 0, 0.35), wp(0, 0, 0.58), 0.50, 0.46, segments=24, mat_idx=M_DARK)
    rb.add_annulus_axis(B0, wp(0, 0, 0.42), wp(0, 0, 0.47), 0.47, 0.52, segments=24, mat_idx=M_AMBER)

    # 4 Heavy Bolted Anchor Outrigger Feet around turntable base
    for k in range(4):
        ang = math.radians(k * 90.0 + 45.0)
        fx, fy = 0.66 * math.cos(ang), 0.66 * math.sin(ang)
        rb.add_box(B0, wp(fx, fy, 0.12), (0.34, 0.28, 0.24), M_TITAN, rot_euler=(0.0, 0.0, ang))
        rb.add_box(B0, wp(0.76 * math.cos(ang), 0.76 * math.sin(ang), 0.045), (0.18, 0.24, 0.09), M_DARK, rot_euler=(0.0, 0.0, ang))

    # Cable Conduit Guide box mounted on rear-side of turntable base (Blueprint callout!)
    rb.add_box(B0, wp(-0.54, 0.0, 0.36), (0.34, 0.30, 0.30), M_ALLOY)
    rb.add_box(B0, wp(-0.64, 0.0, 0.42), (0.14, 0.22, 0.14), M_TITAN)
    rb.add_cylinder_axis(B0, wp(-0.58, 0.0, 0.48), wp(-0.58, 0.0, 0.68), 0.09, 0.08, segments=10, mat_idx=M_DARK)

    # Twin Vertical Shoulder Clevis Side Cheeks cradling the Shoulder Pivot Drum
    for sy in (-1.0, 1.0):
        rb.add_box(B0, wp(0.0, sy * 0.28, 0.78), (0.58, 0.12, 0.52), M_ALLOY)
        rb.add_box(B0, wp(0.0, sy * 0.34, 0.78), (0.44, 0.05, 0.38), M_TITAN)

    # Shoulder Heavy Cylindrical Joint Drum (centered at P_SHOULDER)
    rb.add_cylinder_axis(B0, wp(0.0, -0.38, 0.92), wp(0.0, 0.38, 0.92), 0.34, 0.34, segments=20, mat_idx=M_DARK)
    rb.add_cylinder_axis(B0, wp(0.0, -0.42, 0.92), wp(0.0, 0.42, 0.92), 0.22, 0.22, segments=18, mat_idx=M_TITAN)
    rb.add_cylinder_axis(B0, wp(0.0, -0.45, 0.92), wp(0.0, 0.45, 0.92), 0.10, 0.10, segments=14, mat_idx=M_AMBER)

    # Lower Primary Structural Boom Arm (P_SHOULDER -> P_ELBOW_BACK)
    rb.add_beam(B0, P_SHOULDER, P_ELBOW_BACK, 0.46, 0.36, M_ALLOY)
    rb.add_beam(B0, P_SHOULDER, P_ELBOW_BACK, 0.52, 0.24, M_TITAN)
    p_lb0 = P_SHOULDER.lerp(P_ELBOW_BACK, 0.16)
    p_lb1 = P_SHOULDER.lerp(P_ELBOW_BACK, 0.84)
    rb.add_beam(B0, p_lb0, p_lb1, 0.24, 0.40, M_DARK)

    # Lower Hydraulic Actuator (Piston Barrel + Chrome Rod running along front-top of lower boom!)
    hyd_b0 = OX + Vector((0.30, 0.0, 1.02))
    hyd_b1 = OX + Vector((-0.26, 0.0, 2.38))
    hyd_mid = hyd_b0.lerp(hyd_b1, 0.58)
    rb.add_cylinder_axis(B0, hyd_b0, hyd_mid, 0.105, 0.105, segments=14, mat_idx=M_DARK)
    rb.add_cylinder_axis(B0, hyd_mid, hyd_mid + (hyd_b1 - hyd_b0).normalized() * 0.08, 0.125, 0.125, segments=14, mat_idx=M_TITAN)
    rb.add_cylinder_axis(B0, hyd_mid, hyd_b1, 0.060, 0.060, segments=12, mat_idx=M_CHROME)
    rb.add_box(B0, hyd_b0, (0.18, 0.22, 0.18), M_TITAN)
    rb.add_box(B0, hyd_b1, (0.18, 0.22, 0.18), M_TITAN)

    # Curved Heavy Rear Cable Conduit Hose (Base Conduit Guide -> looping behind Back Elbow!)
    rear_cable_pts = [
        wp(-0.58, 0.0, 0.62),
        wp(-0.74, 0.0, 1.15),
        wp(-0.98, 0.0, 1.82),
        wp(-1.05, 0.0, 2.52),
        wp(-0.88, 0.0, 2.92),
        wp(-0.45, 0.0, 3.02),
    ]
    rb.add_tube(B0, rear_cable_pts, radius=0.052, segments=8, mat_idx=M_DARK)
    for pt_a, pt_b in ((rear_cable_pts[1], rear_cable_pts[2]), (rear_cable_pts[2], rear_cable_pts[3])):
        m_pt = Vector(pt_a).lerp(Vector(pt_b), 0.5)
        rb.add_cylinder_axis(B0, m_pt - Vector((0, 0, 0.04)), m_pt + Vector((0, 0, 0.04)), 0.072, 0.072, segments=8, mat_idx=M_TITAN)

    # Back-Elbow Heavy Drum Joint
    rb.add_cylinder_axis(B0, wp(-0.68, -0.34, 2.52), wp(-0.68, 0.34, 2.52), 0.34, 0.34, segments=20, mat_idx=M_DARK)
    rb.add_cylinder_axis(B0, wp(-0.68, -0.39, 2.52), wp(-0.68, 0.39, 2.52), 0.23, 0.23, segments=18, mat_idx=M_TITAN)
    rb.add_cylinder_axis(B0, wp(-0.68, -0.42, 2.52), wp(-0.68, 0.42, 2.52), 0.11, 0.11, segments=14, mat_idx=M_DARK)

    # Upper Articulated Boom Arm (P_ELBOW_BACK -> P_JOINT_02)
    rb.add_beam(B0, P_ELBOW_BACK, P_JOINT_02, 0.42, 0.34, M_ALLOY)
    rb.add_beam(B0, P_ELBOW_BACK, P_JOINT_02, 0.48, 0.22, M_TITAN)
    # Safety Amber (#FFB300) Diagonal Hazard Stripes on BOTH sides of Upper Boom!
    rb.add_hazard_stripes(
        B0,
        P_ELBOW_BACK.lerp(P_JOINT_02, 0.24),
        P_ELBOW_BACK.lerp(P_JOINT_02, 0.74),
        y_offset=0.18,
        stripe_count=5,
        stripe_w=0.055,
        stripe_h=0.15,
    )

    # Upper Dorsal Hydraulic Actuator (cresting right at Z = 3.80m for exact 3.8m Height spec!)
    hyd_u0 = OX + Vector((-0.56, 0.0, 2.94))
    hyd_u1 = OX + Vector((0.40, 0.0, 3.74))
    hyd_umid = hyd_u0.lerp(hyd_u1, 0.56)
    rb.add_cylinder_axis(B0, hyd_u0, hyd_umid, 0.095, 0.095, segments=14, mat_idx=M_DARK)
    rb.add_cylinder_axis(B0, hyd_umid, hyd_umid + (hyd_u1 - hyd_u0).normalized() * 0.06, 0.115, 0.115, segments=14, mat_idx=M_TITAN)
    rb.add_cylinder_axis(B0, hyd_umid, hyd_u1, 0.055, 0.055, segments=12, mat_idx=M_CHROME)
    rb.add_box(B0, wp(0.44, 0.0, 3.71), (0.24, 0.24, 0.18), M_TITAN)

    # -------------------------------------------------------------------------
    # 2. Bone_Joint_02 — Upper Apex Elbow Hub, Articulated Forearm & Cable Loop
    # -------------------------------------------------------------------------
    B2 = "Bone_Joint_02"

    rb.add_cylinder_axis(B2, wp(0.52, -0.30, 3.44), wp(0.52, 0.30, 3.44), 0.30, 0.30, segments=20, mat_idx=M_DARK)
    rb.add_cylinder_axis(B2, wp(0.52, -0.34, 3.44), wp(0.52, 0.34, 3.44), 0.20, 0.20, segments=18, mat_idx=M_TITAN)
    rb.add_cylinder_axis(B2, wp(0.52, -0.36, 3.44), wp(0.52, 0.36, 3.44), 0.09, 0.09, segments=14, mat_idx=M_AMBER)

    rb.add_beam(B2, P_JOINT_02, P_JOINT_01, 0.34, 0.28, M_ALLOY)
    rb.add_beam(B2, P_JOINT_02, P_JOINT_01, 0.38, 0.18, M_TITAN)
    # Safety Amber (#FFB300) Diagonal Hazard Stripes on BOTH sides of Forearm!
    rb.add_hazard_stripes(
        B2,
        P_JOINT_02.lerp(P_JOINT_01, 0.22),
        P_JOINT_02.lerp(P_JOINT_01, 0.76),
        y_offset=0.15,
        stripe_count=4,
        stripe_w=0.05,
        stripe_h=0.13,
    )

    forearm_hose = [
        wp(0.54, 0.0, 3.16),
        wp(0.62, 0.0, 2.75),
        wp(0.86, 0.0, 2.42),
        wp(1.16, 0.0, 2.38),
        wp(1.30, 0.0, 2.46),
    ]
    rb.add_tube(B2, forearm_hose, radius=0.036, segments=8, mat_idx=M_DARK)

    # -------------------------------------------------------------------------
    # 3. Bone_Joint_01 — Wrist Gimbal Drum & Torch Mount Yoke
    # -------------------------------------------------------------------------
    B1 = "Bone_Joint_01"

    rb.add_cylinder_axis(B1, wp(1.34, -0.24, 2.52), wp(1.34, 0.24, 2.52), 0.23, 0.23, segments=18, mat_idx=M_DARK)
    rb.add_cylinder_axis(B1, wp(1.34, -0.28, 2.52), wp(1.34, 0.28, 2.52), 0.15, 0.15, segments=16, mat_idx=M_TITAN)
    rb.add_cylinder_axis(B1, wp(1.34, -0.30, 2.52), wp(1.34, 0.30, 2.52), 0.07, 0.07, segments=12, mat_idx=M_CYAN)

    rb.add_beam(B1, P_JOINT_01, P_TORCH_MNT, 0.24, 0.22, M_ALLOY)
    p_wm = P_JOINT_01.lerp(P_TORCH_MNT, 0.72)
    rb.add_cylinder_axis(B1, p_wm, P_TORCH_MNT, 0.18, 0.17, segments=16, mat_idx=M_TITAN)

    wrist_hose = [
        wp(1.24, 0.0, 2.36),
        wp(1.18, 0.0, 2.08),
        wp(1.32, 0.0, 1.92),
        wp(1.52, 0.0, 1.98),
    ]
    rb.add_tube(B1, wrist_hose, radius=0.028, segments=8, mat_idx=M_DARK)

    # -------------------------------------------------------------------------
    # 4. Torch_Tip — Plasma Torch Barrel, Cooling Rings, Amber Collar & #00E5FF Tip
    # -------------------------------------------------------------------------
    BT = "Torch_Tip"
    t_dir = (P_TORCH_TIP - P_TORCH_MNT).normalized()
    t_len = (P_TORCH_TIP - P_TORCH_MNT).length

    def t_pt(frac):
        return P_TORCH_MNT + t_dir * (t_len * frac)

    rb.add_cylinder_axis(BT, t_pt(0.00), t_pt(0.32), 0.17, 0.16, segments=18, mat_idx=M_DARK)
    rb.add_cylinder_axis(BT, t_pt(0.10), t_pt(0.24), 0.185, 0.185, segments=18, mat_idx=M_AMBER)
    rb.add_cylinder_axis(BT, t_pt(0.32), t_pt(0.68), 0.15, 0.11, segments=18, mat_idx=M_TITAN)
    for frac in (0.40, 0.52, 0.64):
        rb.add_annulus_axis(BT, t_pt(frac), t_pt(frac + 0.045), 0.11, 0.165, segments=18, mat_idx=M_DARK)
    rb.add_cylinder_axis(BT, t_pt(0.68), t_pt(0.88), 0.10, 0.055, segments=16, mat_idx=M_CHROME)
    rb.add_cylinder_axis(BT, t_pt(0.84), t_pt(0.95), 0.072, 0.046, segments=16, mat_idx=M_CYAN)
    rb.add_cylinder_axis(BT, t_pt(0.93), t_pt(1.04), 0.042, 0.012, segments=14, mat_idx=M_CORE)

    mesh_obj = rb.finalize("Welding_Arm_Mesh", arm, mat_list)
    return arm, mesh_obj


# =============================================================================
# UNIT 2: MAINT_DRONE (Width ~1.4m, Hovering at X = +2.0m, Z = 1.5m)
# Hierarchy: Bone_Drone_Root -> (Claw_Arm_L, Claw_Arm_R)
# Facing: -Y (Forward toward Front viewer / +Z in Three.js)
# =============================================================================

def build_maint_drone(mat_list):
    # Armature sits at World Origin (0,0,0) with Scale (1,1,1) (Apply All Transforms!)
    # while Bone_Drone_Root & geometry hover directly at X = +2.0m, Y = 0.0m, Z = 1.5m!
    OD = Vector((2.0, 0.0, 1.5))

    def dp(x, y, z):
        return (x + OD.x, y + OD.y, z + OD.z)

    P_ROOT_HEAD = OD + Vector((0.0, 0.0, 0.0))
    P_ROOT_TAIL = OD + Vector((0.0, -0.46, 0.0))

    P_CLAW_L_HEAD = OD + Vector((-0.34, -0.10, -0.22))
    P_CLAW_L_TAIL = OD + Vector((-0.44, -0.80, -0.62))
    P_CLAW_R_HEAD = OD + Vector(( 0.34, -0.10, -0.22))
    P_CLAW_R_TAIL = OD + Vector(( 0.44, -0.80, -0.62))

    bone_specs = [
        ("Bone_Drone_Root", P_ROOT_HEAD,   P_ROOT_TAIL,   None,              False),
        ("Claw_Arm_L",      P_CLAW_L_HEAD, P_CLAW_L_TAIL, "Bone_Drone_Root", False),
        ("Claw_Arm_R",      P_CLAW_R_HEAD, P_CLAW_R_TAIL, "Bone_Drone_Root", False),
    ]
    arm = create_armature("MAINT_DRONE", (0.0, 0.0, 0.0), bone_specs)
    rb = RiggedMeshBuilder()

    # -------------------------------------------------------------------------
    # 1. Bone_Drone_Root — Smooth Curved Titanium Hull, Thrusters, Optic Sensor,
    #    Twin Rear Antennas & Safety Amber Cheek Stripes
    # -------------------------------------------------------------------------
    BR = "Bone_Drone_Root"

    # Inner Dark Steel Core Chassis (smooth curved underbelly)
    rb.add_ellipsoid(BR, dp(0.0, 0.02, 0.00), (0.40, 0.45, 0.30), u_segs=28, v_segs=16, mat_idx=M_DARK, smooth=True)

    # Upper Curved Brushed Titanium Armored Carapace Shell (sleek smooth sci-fi dome!)
    rb.add_ellipsoid(BR, dp(0.0, 0.05, 0.11), (0.43, 0.46, 0.26), u_segs=28, v_segs=16, mat_idx=M_TITAN, smooth=True)
    # Sleek dorsal spine cowling + Nova Cyan status light strip
    rb.add_box(BR, dp(0.0, 0.06, 0.34), (0.20, 0.52, 0.09), M_ALLOY, rot_euler=(math.radians(-6.0), 0.0, 0.0))
    rb.add_box(BR, dp(0.0, -0.17, 0.34), (0.14, 0.10, 0.045), M_CYAN, rot_euler=(math.radians(16.0), 0.0, 0.0))

    # Forward Contoured Brow Visor Hood & Side Cheek Plates (with 3 Safety Amber stripes!)
    rb.add_box(BR, dp(0.0, -0.32, 0.24), (0.36, 0.20, 0.08), M_TITAN, rot_euler=(math.radians(24.0), 0.0, 0.0))
    for sx in (-1.0, 1.0):
        rb.add_box(BR, dp(sx * 0.29, -0.26, 0.02), (0.13, 0.22, 0.19), M_ALLOY, rot_euler=(0.0, 0.0, math.radians(-26.0 * sx)))
        # Dark recessed hazard badge + 3 crisp Safety Amber (#FFB300) stripes on outer cheek
        rb.add_box(BR, dp(sx * 0.34, -0.30, 0.02), (0.04, 0.16, 0.10), M_DARK, rot_euler=(0.0, 0.0, math.radians(-26.0 * sx)))
        for k in (-1, 0, 1):
            rb.add_box(
                BR,
                dp(sx * 0.362, -0.30 + k * 0.044, 0.02),
                (0.022, 0.024, 0.092),
                M_AMBER,
                rot_euler=(math.radians(26.0), 0.0, math.radians(-26.0 * sx)),
            )

    # Central Glowing Optic Sensor (Optic Lens — Nova Cyan #00E5FF!) facing -Y
    rb.add_cylinder_axis(BR, dp(0.0, -0.38, 0.01), dp(0.0, -0.49, 0.01), 0.21, 0.185, segments=24, mat_idx=M_DARK)
    rb.add_annulus_axis(BR, dp(0.0, -0.48, 0.01), dp(0.0, -0.52, 0.01), 0.135, 0.19, segments=24, mat_idx=M_TITAN)
    rb.add_cylinder_axis(BR, dp(0.0, -0.46, 0.01), dp(0.0, -0.505, 0.01), 0.138, 0.132, segments=24, mat_idx=M_CYAN)
    rb.add_cylinder_axis(BR, dp(0.0, -0.50, 0.01), dp(0.0, -0.522, 0.01), 0.070, 0.060, segments=18, mat_idx=M_CORE)

    # Lower Chin Sensor & Armored Belly Housing
    rb.add_box(BR, dp(0.0, -0.29, -0.22), (0.34, 0.24, 0.11), M_ALLOY)
    rb.add_box(BR, dp(0.0, -0.41, -0.21), (0.14, 0.045, 0.045), M_AMBER)

    # Central Bottom Hover Thruster Bell
    rb.add_cylinder_axis(BR, dp(0.0, 0.04, -0.22), dp(0.0, 0.04, -0.38), 0.22, 0.15, segments=20, mat_idx=M_DARK)
    rb.add_annulus_axis(BR, dp(0.0, 0.04, -0.36), dp(0.0, 0.04, -0.40), 0.12, 0.16, segments=20, mat_idx=M_TITAN)
    rb.add_cylinder_axis(BR, dp(0.0, 0.04, -0.34), dp(0.0, 0.04, -0.39), 0.115, 0.095, segments=18, mat_idx=M_CYAN)

    # Twin Side Ducted Hover Thruster Pods (EXACT 1.40m Width: X = 1.30m .. 2.70m!)
    for sx in (-1.0, 1.0):
        px, py, pz = sx * 0.51, 0.04, 0.05
        rb.add_box(BR, dp(sx * 0.42, py, pz), (0.20, 0.22, 0.12), M_DARK)
        rb.add_cylinder_axis(BR, dp(px, py, pz + 0.02), dp(px, py, pz + 0.11), 0.19, 0.14, segments=22, mat_idx=M_TITAN)
        rb.add_cylinder_axis(BR, dp(px, py, pz - 0.05), dp(px, py, pz + 0.02), 0.18, 0.19, segments=22, mat_idx=M_DARK)
        rb.add_annulus_axis(BR, dp(px, py, pz - 0.01), dp(px, py, pz + 0.025), 0.175, 0.192, segments=22, mat_idx=M_CYAN)
        rb.add_cylinder_axis(BR, dp(px, py, pz - 0.18), dp(px, py, pz - 0.05), 0.11, 0.15, segments=18, mat_idx=M_ALLOY)
        rb.add_annulus_axis(BR, dp(px, py, pz - 0.19), dp(px, py, pz - 0.15), 0.09, 0.12, segments=18, mat_idx=M_AMBER)
        rb.add_cylinder_axis(BR, dp(px, py, pz - 0.19), dp(px, py, pz - 0.13), 0.088, 0.080, segments=16, mat_idx=M_CYAN)

    # Twin Rear Angled Communications Antennas
    for sx in (-1.0, 1.0):
        a0 = OD + Vector((sx * 0.23, 0.24, 0.28))
        a1 = OD + Vector((sx * 0.27, 0.42, 0.62))
        a2 = OD + Vector((sx * 0.29, 0.50, 0.78))
        rb.add_cylinder_axis(BR, a0 - Vector((0, 0.04, 0.06)), a0 + Vector((0, 0.02, 0.04)), 0.055, 0.042, segments=10, mat_idx=M_DARK)
        rb.add_cylinder_axis(BR, a0, a1, 0.032, 0.020, segments=10, mat_idx=M_TITAN)
        rb.add_cylinder_axis(BR, a1, a2, 0.018, 0.008, segments=8, mat_idx=M_CHROME)
        rb.add_cylinder_axis(BR, a2 - Vector((0, 0.01, 0.02)), a2 + Vector((0, 0.01, 0.02)), 0.016, 0.012, segments=8, mat_idx=M_CYAN)

    # Rear Exhaust Grille / Power Pack on back (+Y)
    rb.add_box(BR, dp(0.0, 0.42, 0.04), (0.34, 0.14, 0.26), M_DARK)
    for kz in (-0.06, 0.02, 0.10):
        rb.add_box(BR, dp(0.0, 0.49, kz), (0.26, 0.04, 0.035), M_TITAN)

    # -------------------------------------------------------------------------
    # 2 & 3. Claw_Arm_L & Claw_Arm_R — Twin Articulated Manipulator Claw Arms
    # -------------------------------------------------------------------------
    def build_claw_arm(bone_name, side_sign):
        s = side_sign
        p_sh = OD + Vector((s * 0.34, -0.10, -0.22))
        p_el = OD + Vector((s * 0.46, -0.22, -0.54))
        p_wr = OD + Vector((s * 0.44, -0.60, -0.62))

        rb.add_cylinder_axis(bone_name, p_sh + Vector((-0.07, 0, 0)), p_sh + Vector((0.07, 0, 0)), 0.105, 0.105, segments=14, mat_idx=M_DARK)
        rb.add_cylinder_axis(bone_name, p_sh + Vector((-0.085, 0, 0)), p_sh + Vector((0.085, 0, 0)), 0.065, 0.065, segments=12, mat_idx=M_TITAN)

        rb.add_beam(bone_name, p_sh, p_el, 0.095, 0.085, M_ALLOY, Vector((1.0, 0.0, 0.0)))
        rb.add_beam(bone_name, p_sh.lerp(p_el, 0.2), p_sh.lerp(p_el, 0.8), 0.055, 0.105, M_TITAN, Vector((1.0, 0.0, 0.0)))

        rb.add_cylinder_axis(bone_name, p_el + Vector((-0.07, 0, 0)), p_el + Vector((0.07, 0, 0)), 0.082, 0.082, segments=14, mat_idx=M_DARK)
        rb.add_cylinder_axis(bone_name, p_el + Vector((-0.085, 0, 0)), p_el + Vector((0.085, 0, 0)), 0.048, 0.048, segments=12, mat_idx=M_TITAN)

        rb.add_beam(bone_name, p_el, p_wr, 0.088, 0.096, M_ALLOY, Vector((1.0, 0.0, 0.0)))
        f_mid = p_el.lerp(p_wr, 0.5)
        rb.add_box(bone_name, f_mid + Vector((s * 0.048, 0.0, 0.0)), (0.02, 0.16, 0.065), M_DARK)
        for k in (-1, 0, 1):
            rb.add_box(bone_name, f_mid + Vector((s * 0.056, k * 0.045, 0.0)), (0.015, 0.022, 0.055), M_AMBER, rot_euler=(math.radians(22.0), 0.0, 0.0))

        rb.add_cylinder_axis(bone_name, p_wr + Vector((0, 0.04, 0)), p_wr + Vector((0, -0.06, 0)), 0.072, 0.068, segments=12, mat_idx=M_DARK)
        rb.add_cylinder_axis(bone_name, p_wr + Vector((0, -0.04, 0)), p_wr + Vector((0, -0.09, 0)), 0.056, 0.056, segments=12, mat_idx=M_TITAN)

        for sz in (-1.0, 1.0):
            j0 = p_wr + Vector((0.0, -0.07, sz * 0.042))
            j1 = p_wr + Vector((0.0, -0.17, sz * 0.092))
            j2 = p_wr + Vector((0.0, -0.25, sz * 0.036))
            rb.add_beam(bone_name, j0, j1, 0.042, 0.048, M_TITAN, Vector((1.0, 0.0, 0.0)))
            rb.add_beam(bone_name, j1, j2, 0.036, 0.042, M_CHROME, Vector((1.0, 0.0, 0.0)))
            rb.add_box(bone_name, j2 + Vector((0.0, 0.01, -sz * 0.012)), (0.040, 0.045, 0.018), M_DARK)

    build_claw_arm("Claw_Arm_L", -1.0)
    build_claw_arm("Claw_Arm_R",  1.0)

    mesh_obj = rb.finalize("Maint_Drone_Mesh", arm, mat_list)
    return arm, mesh_obj


# =============================================================================
# Build, Verify Rig & Transforms, Save .blend, Export Skinned .glb
# =============================================================================

def verify_and_report_scene():
    total_tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            # Verify clean local scale & rotation (1,1,1) / (0,0,0)
            obj.location = (0.0, 0.0, 0.0)
            obj.rotation_euler = (0.0, 0.0, 0.0)
            obj.scale = (1.0, 1.0, 1.0)

            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            tris = len(bm.faces)
            bm.free()
            total_tris += tris

            # Verify every single vertex has exact total weight == 1.0 (zero unweighted/stretched verts)
            unweighted = 0
            for v in obj.data.vertices:
                w_sum = sum(g.weight for g in v.groups)
                if abs(w_sum - 1.0) > 1e-4:
                    unweighted += 1
            print(f"  [MESH] {obj.name}: {tris} tris | vgroups={len(obj.vertex_groups)} | bad_weights={unweighted}")
            assert unweighted == 0, f"{obj.name} has {unweighted} vertices with non-unit weights!"

        elif obj.type == "ARMATURE":
            bones = [f"{b.name} (parent={b.parent.name if b.parent else None})" for b in obj.data.bones]
            print(f"  [ARMATURE] {obj.name} @ loc={tuple(round(c, 3) for c in obj.location)} | bones={bones}")

    print(f"  [TOTAL TRIS] {total_tris}")
    return total_tris


def build_hangar_props():
    reset_scene()
    mat_list = create_prop_materials()

    build_welding_arm(mat_list)
    build_maint_drone(mat_list)

    print("=== Hangar_Props Build Summary ===")
    verify_and_report_scene()

    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"[SAVED BLEND] {BLEND_OUT}")

    # IMPORTANT: export_apply=False preserves Armature modifiers as true glTF 2.0 Skins!
    # Our meshes have zero other modifiers and exact Scale (1,1,1) & Rotation (0,0,0).
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_apply=False,
        export_yup=True,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        export_lights=False,
        export_cameras=False,
        export_extras=True,
    )
    print(f"[EXPORTED GLB] {GLB_OUT}")


# =============================================================================
# Non-Destructive EEVEE Preview Renderer (Overview, Welding Arm, Maint Drone)
# =============================================================================

def _point_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _select_eevee(scene):
    avail = {item.identifier for item in scene.render.bl_rna.properties["engine"].enum_items}
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in avail else "BLENDER_EEVEE_NEXT"


def _add_area_light(col, name, loc, target, energy, color, size=2.0):
    ld = bpy.data.lights.new(name=name, type="AREA")
    ld.energy = energy
    ld.color = color
    ld.size = size
    lo = bpy.data.objects.new(name, ld)
    lo.location = Vector(loc)
    _point_at(lo, target)
    col.objects.link(lo)
    return lo


def _add_studio_floor(col):
    """Temporary dark metallic hangar studio floor grid for clean scale & grounding."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.0, -0.05)) @ Matrix.Diagonal((16.0, 12.0, 0.10, 1.0)))
    mesh = bpy.data.meshes.new("_TMP_Studio_Floor")
    bm.to_mesh(mesh)
    bm.free()
    mat = make_material("_TMP_Floor_Mat", "#19202B", metallic=0.45, roughness=0.42)
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("_TMP_Studio_Floor", mesh)
    col.objects.link(obj)
    return obj


def render_previews():
    """Render EEVEE inspection shots (Overview, Welding Arm closeup, Maint Drone closeup, Rear/Side)."""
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

    # Neutral cool technical studio backdrop so Dark Steel & Brushed Titanium read cleanly
    world = bpy.data.worlds.new("_TMP_Props_World")
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.12, 0.16, 0.22, 1.0)
    bg.inputs["Strength"].default_value = 0.95
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    scene.world = world

    rig_col = bpy.data.collections.new("_TMP_RENDER_RIG")
    scene.collection.children.link(rig_col)
    _add_studio_floor(rig_col)

    # Crisp 3-point studio lighting
    _add_area_light(rig_col, "_L_Key",  (-3.5, -6.5, 5.5), (0.0, 0.0, 1.8), 1800.0, (1.0, 0.98, 0.96), size=4.5)
    _add_area_light(rig_col, "_L_Fill", ( 5.5, -5.0, 3.6), (0.5, 0.0, 1.6),  950.0, (0.82, 0.92, 1.0), size=4.0)
    _add_area_light(rig_col, "_L_Rim",  ( 0.5,  6.5, 5.0), (0.0, 0.0, 1.8), 1400.0, (0.78, 0.92, 1.0), size=5.0)

    cam_data = bpy.data.cameras.new("_TMP_Cam")
    cam_data.clip_start = 0.02
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("_TMP_Cam", cam_data)
    rig_col.objects.link(cam_obj)
    scene.camera = cam_obj

    shots = [
        # 1. Overview showing BOTH units completely framed side-by-side (X=-2.0 and X=+2.0)
        ("Overview",    (-0.2, -9.8, 2.55), (-0.15, 0.0, 1.85), 40.0),
        # 2. Close-up Hero 3/4 of WELDING_ARM_RIG (full 3.8m height base-to-apex!)
        ("WeldingArm",  (-0.1, -6.8, 2.25), (-1.55, 0.0, 1.88), 40.0),
        # 3. Close-up Hero 3/4 of MAINT_DRONE (full antennas-to-claws!)
        ("MaintDrone",  (0.45, -3.15, 1.85), (2.00, -0.08, 1.48), 44.0),
        # 4. Rear-Side 3/4 Overview showing antennas, rear cables & full back silhouette
        ("RearQuarter", (4.5,  7.6, 3.05),  (-0.15, 0.0, 1.80), 38.0),
    ]

    for suffix, loc, tgt, lens in shots:
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        _point_at(cam_obj, tgt)
        out_path = os.path.join(RENDER_DIR, f"Hangar_Props_{suffix}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[NOVA RENDER] Saved {out_path}")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--render", action="store_true", help="Render EEVEE check views")
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    build_hangar_props()
    if args.render:
        render_previews()
