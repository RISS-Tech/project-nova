"""
PROJECT NOVA — 4-Angle Studio Preview Renderer (Blender 5.3 / BLENDER_EEVEE)

Renders 4 clean inspection views (Top, Side, Front, 3/4 Perspective) on a bright
neutral studio backdrop so dark sci-fi hulls, silhouettes, and neon accents are
clearly visible before Roblox Studio import.

Usage (CLI):
    blender -b path/to/Asset.blend --python render_4views_eevee.py -- \
        --name ScoutDrone \
        --out "D:\\workflow\\PROJECT_NOVA\\01_BLENDER\\Renders" \
        --facing -X \
        --res 1024

Usage (inside Blender / blender-mcp):
    import sys
    sys.path.append(r"D:\\workflow\\PROJECT_NOVA\\.agents\\skills\\project-nova-3d-pipeline\\scripts")
    import render_4views_eevee
    render_4views_eevee.render_4views(
        asset_name="ScoutDrone",
        out_dir=r"D:\\workflow\\PROJECT_NOVA\\01_BLENDER\\Renders",
        facing="-X",
    )
"""

import argparse
import math
import os
import sys

import bpy
from mathutils import Vector


DEFAULT_OUT_DIR = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Renders"


def _select_eevee_engine(scene):
    """Use BLENDER_EEVEE (Blender 5.3 standard), with fallback for 4.2-4.5."""
    enum_items = scene.render.bl_rna.properties["engine"].enum_items
    available = {item.identifier for item in enum_items}
    if "BLENDER_EEVEE" in available:
        scene.render.engine = "BLENDER_EEVEE"
    elif "BLENDER_EEVEE_NEXT" in available:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    else:
        raise RuntimeError(f"No EEVEE render engine found. Available: {sorted(available)}")


def _compute_scene_mesh_bounds():
    """Return (center, size, min_v, max_v) in world space for all visible mesh objects."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_co = Vector((float("inf"), float("inf"), float("inf")))
    max_co = Vector((float("-inf"), float("-inf"), float("-inf")))
    mesh_count = 0

    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        mesh_count += 1
        eval_obj = obj.evaluated_get(depsgraph)
        for corner in eval_obj.bound_box:
            world_pt = eval_obj.matrix_world @ Vector(corner)
            min_co.x = min(min_co.x, world_pt.x)
            min_co.y = min(min_co.y, world_pt.y)
            min_co.z = min(min_co.z, world_pt.z)
            max_co.x = max(max_co.x, world_pt.x)
            max_co.y = max(max_co.y, world_pt.y)
            max_co.z = max(max_co.z, world_pt.z)

    if mesh_count == 0:
        raise RuntimeError("No renderable MESH objects found in the current Blender scene.")

    center = (min_co + max_co) * 0.5
    size = max_co - min_co
    return center, size, min_co, max_co


def _point_at(obj, target):
    """Aim a camera or light object cleanly at a world-space target."""
    direction = target - obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def _create_studio_world(scene):
    """Create a bright, neutral studio world so dark sci-fi hulls read clearly."""
    world = bpy.data.worlds.new("_NOVA_Studio_World")
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    bg = nt.nodes.new("ShaderNodeBackground")
    # Bright neutral cool-grey backdrop (#DCE4EE approx in linear space)
    bg.inputs["Color"].default_value = (0.72, 0.78, 0.86, 1.0)
    bg.inputs["Strength"].default_value = 1.15

    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    prev_world = scene.world
    scene.world = world
    return world, prev_world


def _add_area_light(collection, name, location, target, energy, size, color=(1.0, 1.0, 1.0)):
    light_data = bpy.data.lights.new(name=name, type="AREA")
    light_data.energy = energy
    light_data.size = size
    light_data.color = color
    light_obj = bpy.data.objects.new(name=name, object_data=light_data)
    light_obj.location = location
    _point_at(light_obj, target)
    collection.objects.link(light_obj)
    return light_obj


def _facing_vectors(facing):
    """Return (front_dir, side_dir, up_dir) unit vectors for the requested asset facing."""
    up = Vector((0.0, 0.0, 1.0))
    f = facing.upper().strip()
    if f == "+X":
        return Vector((1.0, 0.0, 0.0)), Vector((0.0, -1.0, 0.0)), up
    if f == "-X":
        return Vector((-1.0, 0.0, 0.0)), Vector((0.0, -1.0, 0.0)), up
    if f == "+Y":
        return Vector((0.0, 1.0, 0.0)), Vector((1.0, 0.0, 0.0)), up
    if f == "-Y":
        return Vector((0.0, -1.0, 0.0)), Vector((1.0, 0.0, 0.0)), up
    raise ValueError(f"Unsupported facing '{facing}'. Use '+X', '-X', '+Y', or '-Y'.")


def render_4views(
    asset_name=None,
    out_dir=DEFAULT_OUT_DIR,
    facing="+X",
    resolution=1024,
    samples=32,
    padding=1.28,
):
    """
    Render Top, Side, Front, and 3/4 Perspective previews using BLENDER_EEVEE.
    Non-destructive: restores scene camera, world, and deletes temporary rig objects.

    Returns a dict mapping view name -> saved PNG filepath.
    """
    scene = bpy.context.scene
    if not asset_name:
        blend_name = os.path.splitext(os.path.basename(bpy.data.filepath))[0]
        asset_name = blend_name if blend_name else "NovaAsset"

    os.makedirs(out_dir, exist_ok=True)

    center, size, _, _ = _compute_scene_mesh_bounds()
    max_dim = max(size.x, size.y, size.z, 0.5)
    radius = max(size.length * 0.5, 0.5)
    front_dir, side_dir, up_dir = _facing_vectors(facing)

    # Save previous scene state so we never corrupt the master .blend
    prev_state = {
        "engine": scene.render.engine,
        "camera": scene.camera,
        "res_x": scene.render.resolution_x,
        "res_y": scene.render.resolution_y,
        "res_pct": scene.render.resolution_percentage,
        "file_format": scene.render.image_settings.file_format,
        "color_mode": scene.render.image_settings.color_mode,
        "film_transparent": scene.render.film_transparent,
        "filepath": scene.render.filepath,
        "view_transform": scene.view_settings.view_transform,
    }

    rig_col = bpy.data.collections.new("_NOVA_RENDER_RIG")
    scene.collection.children.link(rig_col)
    studio_world = None
    prev_world = None
    created_data = []
    outputs = {}

    try:
        _select_eevee_engine(scene)
        if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = samples

        scene.render.resolution_x = resolution
        scene.render.resolution_y = resolution
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.film_transparent = False

        try:
            scene.view_settings.view_transform = "AgX"
        except TypeError:
            scene.view_settings.view_transform = "Standard"

        studio_world, prev_world = _create_studio_world(scene)

        # 3-Point Studio Lighting scaled to asset bounds
        dist = max_dim * 2.4
        key_pos = center + (front_dir * 0.7 + side_dir * 0.8 + up_dir * 1.1).normalized() * dist
        fill_pos = center + (front_dir * 0.4 - side_dir * 1.0 + up_dir * 0.5).normalized() * dist
        rim_pos = center + (-front_dir * 1.0 - side_dir * 0.3 + up_dir * 0.9).normalized() * dist

        power_scale = (dist / 5.0) ** 2
        key_l = _add_area_light(rig_col, "_NOVA_Key", key_pos, center, 420.0 * power_scale, max_dim * 1.2, (1.0, 0.98, 0.96))
        fill_l = _add_area_light(rig_col, "_NOVA_Fill", fill_pos, center, 220.0 * power_scale, max_dim * 1.6, (0.90, 0.95, 1.0))
        rim_l = _add_area_light(rig_col, "_NOVA_Rim", rim_pos, center, 300.0 * power_scale, max_dim * 1.1, (0.95, 0.97, 1.0))
        created_data.extend([key_l.data, fill_l.data, rim_l.data])

        # Temporary Camera
        cam_data = bpy.data.cameras.new("_NOVA_Preview_Cam")
        cam_data.clip_start = 0.01
        cam_data.clip_end = max(1000.0, dist * 20.0)
        cam_obj = bpy.data.objects.new("_NOVA_Preview_Cam", cam_data)
        rig_col.objects.link(cam_obj)
        scene.camera = cam_obj
        created_data.append(cam_data)

        ortho_dist = max_dim * 3.0
        persp_dir = (front_dir * 0.85 + side_dir * 0.85 + up_dir * 0.62).normalized()
        persp_lens = 50.0
        # Compute perspective distance from bounding sphere radius
        fov_rad = 2.0 * math.atan(36.0 / (2.0 * persp_lens))
        persp_dist = (radius * padding) / math.sin(fov_rad * 0.5)

        views = [
            ("Top", "ORTHO", center + up_dir * ortho_dist, max(size.x, size.y) * padding),
            ("Side", "ORTHO", center + side_dir * ortho_dist, max(size.x, size.y, size.z) * padding),
            ("Front", "ORTHO", center + front_dir * ortho_dist, max(size.x, size.y, size.z) * padding),
            ("Perspective", "PERSP", center + persp_dir * persp_dist, None),
        ]

        for view_label, cam_type, cam_loc, ortho_scale in views:
            cam_data.type = cam_type
            cam_obj.location = cam_loc

            if view_label == "Top":
                # Keep +X pointing right in Top orthographic view
                cam_obj.rotation_euler = (0.0, 0.0, 0.0)
            else:
                _point_at(cam_obj, center)

            if cam_type == "ORTHO":
                cam_data.ortho_scale = max(ortho_scale, 0.5)
            else:
                cam_data.lens = persp_lens

            out_path = os.path.join(out_dir, f"{asset_name}_{view_label}.png")
            scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            outputs[view_label] = out_path
            print(f"[NOVA RENDER] Saved {view_label}: {out_path}")

    finally:
        # Restore original scene settings cleanly
        scene.render.engine = prev_state["engine"]
        scene.camera = prev_state["camera"]
        scene.render.resolution_x = prev_state["res_x"]
        scene.render.resolution_y = prev_state["res_y"]
        scene.render.resolution_percentage = prev_state["res_pct"]
        scene.render.image_settings.file_format = prev_state["file_format"]
        scene.render.image_settings.color_mode = prev_state["color_mode"]
        scene.render.film_transparent = prev_state["film_transparent"]
        scene.render.filepath = prev_state["filepath"]
        try:
            scene.view_settings.view_transform = prev_state["view_transform"]
        except TypeError:
            pass

        if prev_world is not None or studio_world is not None:
            scene.world = prev_world
        if studio_world is not None:
            bpy.data.worlds.remove(studio_world, do_unlink=True)

        for obj in list(rig_col.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(rig_col)
        for datablock in created_data:
            if datablock.users == 0:
                if isinstance(datablock, bpy.types.Light):
                    bpy.data.lights.remove(datablock)
                elif isinstance(datablock, bpy.types.Camera):
                    bpy.data.cameras.remove(datablock)

    return outputs


def _parse_cli_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="PROJECT NOVA 4-View EEVEE Studio Renderer")
    parser.add_argument("--name", default=None, help="Asset output prefix (defaults to .blend filename)")
    parser.add_argument("--out", default=DEFAULT_OUT_DIR, help="Output directory for PNG renders")
    parser.add_argument("--facing", default="+X", choices=["+X", "-X", "+Y", "-Y"], help="Asset forward axis (+X player, -X enemy)")
    parser.add_argument("--res", type=int, default=1024, help="Square render resolution in pixels")
    parser.add_argument("--samples", type=int, default=32, help="EEVEE TAA render samples")
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = _parse_cli_args()
    render_4views(
        asset_name=args.name,
        out_dir=args.out,
        facing=args.facing,
        resolution=args.res,
        samples=args.samples,
    )
