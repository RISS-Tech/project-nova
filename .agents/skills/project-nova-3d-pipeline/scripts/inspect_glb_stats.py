"""
PROJECT NOVA — Automated .glb Asset Inspector & Stats Exporter

Pure Python 3 (stdlib only) binary glTF 2.0 (.glb) auditor.
Checks:
  - Per-mesh and total triangle counts, vertex counts, and material counts
  - World-space Bounds X/Y/Z and Dimensions (W x H x D in glTF/Roblox meters/studs)
  - Full list of MESH nodes and EMPTY attachment nodes with world positions
  - File size in KB (and bytes), plus optional .blend size
  - PROJECT NOVA Mobile Budget & Attachment Compliance (45-52 FPS standard)
  - Writes formatted <AssetName>_Stats.txt report

Usage:
    python inspect_glb_stats.py path/to/Asset.glb --category enemy
    python inspect_glb_stats.py path/to/Asset.glb --category player --out D:\\...\\Asset_Stats.txt
    python inspect_glb_stats.py path/to/Asset.glb --dry-run
"""

import argparse
import json
import math
import os
import struct
import sys


BUDGETS = {
    "player": 3500,
    "enemy": 800,
    "chunk": 1500,
    "boss": 5000,
}

# glTF primitive topology modes
MODE_TRIANGLES = 4
MODE_TRIANGLE_STRIP = 5
MODE_TRIANGLE_FAN = 6


def _mat4_identity():
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def _mat4_mul(a, b):
    """Multiply two column-major 4x4 glTF matrices (a @ b)."""
    out = [0.0] * 16
    for col in range(4):
        for row in range(4):
            out[col * 4 + row] = (
                a[0 * 4 + row] * b[col * 4 + 0]
                + a[1 * 4 + row] * b[col * 4 + 1]
                + a[2 * 4 + row] * b[col * 4 + 2]
                + a[3 * 4 + row] * b[col * 4 + 3]
            )
    return out


def _mat4_from_trs(t, r, s):
    """Build column-major 4x4 matrix from translation [x,y,z], quaternion [x,y,z,w], scale [x,y,z]."""
    tx, ty, tz = t
    qx, qy, qz, qw = r
    sx, sy, sz = s

    xx, yy, zz = qx * qx, qy * qy, qz * qz
    xy, xz, yz = qx * qy, qx * qz, qy * qz
    wx, wy, wz = qw * qx, qw * qy, qw * qz

    return [
        (1.0 - 2.0 * (yy + zz)) * sx, (2.0 * (xy + wz)) * sx,       (2.0 * (xz - wy)) * sx,       0.0,
        (2.0 * (xy - wz)) * sy,       (1.0 - 2.0 * (xx + zz)) * sy, (2.0 * (yz + wx)) * sy,       0.0,
        (2.0 * (xz + wy)) * sz,       (2.0 * (yz - wx)) * sz,       (1.0 - 2.0 * (xx + yy)) * sz, 0.0,
        tx,                           ty,                           tz,                           1.0,
    ]


def _transform_point(m, p):
    x, y, z = p
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def _node_local_matrix(node):
    if "matrix" in node:
        return list(node["matrix"])
    t = node.get("translation", [0.0, 0.0, 0.0])
    r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    return _mat4_from_trs(t, r, s)


def _compute_world_matrices(gltf):
    nodes = gltf.get("nodes", [])
    world_mats = [None] * len(nodes)

    parent_of = {}
    for idx, node in enumerate(nodes):
        for child in node.get("children", []):
            parent_of[child] = idx

    def walk(idx, parent_mat):
        local_m = _node_local_matrix(nodes[idx])
        world_m = _mat4_mul(parent_mat, local_m)
        world_mats[idx] = world_m
        for child in nodes[idx].get("children", []):
            walk(child, world_m)

    roots = [i for i in range(len(nodes)) if i not in parent_of]
    for root_idx in roots:
        walk(root_idx, _mat4_identity())

    # Fallback for any orphan nodes
    for i in range(len(nodes)):
        if world_mats[i] is None:
            world_mats[i] = _node_local_matrix(nodes[i])

    return world_mats


def _read_glb(filepath):
    with open(filepath, "rb") as f:
        header = f.read(12)
        if len(header) < 12:
            raise ValueError("File is too small to be a valid .glb")
        magic, version, total_len = struct.unpack("<4sII", header)
        if magic != b"glTF":
            raise ValueError(f"Invalid GLB magic header: {magic!r}")
        if version != 2:
            raise ValueError(f"Unsupported glTF version: {version}")

        gltf_json = None
        bin_chunk = b""

        while f.tell() < total_len:
            chunk_hdr = f.read(8)
            if len(chunk_hdr) < 8:
                break
            chunk_len, chunk_type = struct.unpack("<I4s", chunk_hdr)
            chunk_data = f.read(chunk_len)
            if chunk_type == b"JSON":
                gltf_json = json.loads(chunk_data.decode("utf-8"))
            elif chunk_type == b"BIN\x00":
                bin_chunk = chunk_data

        if gltf_json is None:
            raise ValueError("GLB file missing JSON chunk")
        return gltf_json, bin_chunk


def _primitive_tri_count(prim, accessors):
    mode = prim.get("mode", MODE_TRIANGLES)
    if "indices" in prim:
        count = accessors[prim["indices"]]["count"]
    else:
        pos_idx = prim.get("attributes", {}).get("POSITION")
        if pos_idx is None:
            return 0
        count = accessors[pos_idx]["count"]

    if mode == MODE_TRIANGLES:
        return count // 3
    if mode in (MODE_TRIANGLE_STRIP, MODE_TRIANGLE_FAN):
        return max(0, count - 2)
    return 0


def _read_vec3_positions(accessor, buffer_views, bin_chunk):
    """Read float32 VEC3 positions from BIN chunk if min/max absent or for exact transformed bounds."""
    bv_idx = accessor.get("bufferView")
    if bv_idx is None or accessor.get("componentType") != 5126 or accessor.get("type") != "VEC3":
        return []
    bv = buffer_views[bv_idx]
    offset = bv.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = bv.get("byteStride", 12)
    count = accessor["count"]
    pts = []
    for i in range(count):
        base = offset + i * stride
        pts.append(struct.unpack_from("<3f", bin_chunk, base))
    return pts


def inspect_glb(glb_path, category=None, blend_path=None):
    glb_path = os.path.abspath(glb_path)
    if not os.path.isfile(glb_path):
        raise FileNotFoundError(f"GLB file not found: {glb_path}")

    gltf, bin_chunk = _read_glb(glb_path)
    accessors = gltf.get("accessors", [])
    buffer_views = gltf.get("bufferViews", [])
    meshes = gltf.get("meshes", [])
    nodes = gltf.get("nodes", [])
    materials = gltf.get("materials", [])
    world_mats = _compute_world_matrices(gltf)

    mesh_entries = []
    empty_entries = []
    total_tris = 0
    total_verts = 0

    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")

    for idx, node in enumerate(nodes):
        name = node.get("name", f"Node_{idx}")
        wm = world_mats[idx]

        if "mesh" in node:
            mesh = meshes[node["mesh"]]
            tris = 0
            verts = 0
            mat_indices = set()

            for prim in mesh.get("primitives", []):
                tris += _primitive_tri_count(prim, accessors)
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is not None:
                    pos_acc = accessors[pos_idx]
                    verts += pos_acc.get("count", 0)
                    pts = _read_vec3_positions(pos_acc, buffer_views, bin_chunk)
                    if pts:
                        for pt in pts:
                            wx, wy, wz = _transform_point(wm, pt)
                            min_x = min(min_x, wx)
                            min_y = min(min_y, wy)
                            min_z = min(min_z, wz)
                            max_x = max(max_x, wx)
                            max_y = max(max_y, wy)
                            max_z = max(max_z, wz)
                    elif "min" in pos_acc and "max" in pos_acc:
                        mn, mx = pos_acc["min"], pos_acc["max"]
                        for cx in (mn[0], mx[0]):
                            for cy in (mn[1], mx[1]):
                                for cz in (mn[2], mx[2]):
                                    wx, wy, wz = _transform_point(wm, (cx, cy, cz))
                                    min_x = min(min_x, wx)
                                    min_y = min(min_y, wy)
                                    min_z = min(min_z, wz)
                                    max_x = max(max_x, wx)
                                    max_y = max(max_y, wy)
                                    max_z = max(max_z, wz)

                if "material" in prim:
                    mat_indices.add(prim["material"])

            total_tris += tris
            total_verts += verts
            mesh_entries.append({
                "name": name,
                "tris": tris,
                "verts": verts,
                "mats": len(mat_indices),
            })
        elif "camera" not in node and "extensions" not in node:
            # Attachment Empty (or structural transform node)
            loc = _transform_point(wm, (0.0, 0.0, 0.0))
            empty_entries.append({
                "name": name,
                "loc": loc,
            })

    if math.isinf(min_x):
        min_x = min_y = min_z = max_x = max_y = max_z = 0.0

    dim_x = max_x - min_x
    dim_y = max_y - min_y
    dim_z = max_z - min_z
    center = ((min_x + max_x) * 0.5, (min_y + max_y) * 0.5, (min_z + max_z) * 0.5)

    glb_bytes = os.path.getsize(glb_path)
    glb_kb = glb_bytes / 1024.0
    blend_bytes = os.path.getsize(blend_path) if blend_path and os.path.isfile(blend_path) else None

    # Compliance checks
    warnings = []
    budget_status = "UNCHECKED"
    if category:
        limit = BUDGETS[category]
        if total_tris <= limit:
            budget_status = f"PASS ({total_tris} / {limit} tris)"
        else:
            budget_status = f"FAIL ({total_tris} > {limit} tris)"
            warnings.append(f"Polygon budget exceeded for '{category}': {total_tris} > {limit} tris")

    empty_names = [e["name"] for e in empty_entries]
    if category in ("player", "enemy", "boss"):
        if "FX_Core" not in empty_names:
            warnings.append("Missing required Empty: FX_Core")
        if not any(n.startswith("Muzzle_") for n in empty_names):
            warnings.append("No Muzzle_* Empty found (required if this unit fires projectiles)")
        if category in ("player", "enemy") and not any(n.startswith("FX_Thruster_") for n in empty_names):
            warnings.append("No FX_Thruster_* Empty found (required if this unit has thrusters)")

    if any(abs(c) > max(dim_x, dim_y, dim_z, 1.0) * 0.35 for c in center) and category != "chunk":
        warnings.append(
            f"Bounds center ({center[0]:.3f}, {center[1]:.3f}, {center[2]:.3f}) is offset from origin (0,0,0)"
        )

    if gltf.get("cameras"):
        warnings.append(f"GLB contains {len(gltf['cameras'])} camera(s) — export meshes & empties only!")
    if "KHR_lights_punctual" in gltf.get("extensions", {}):
        warnings.append("GLB contains punctual lights — PROJECT NOVA forbids PointLight/SpotLight!")

    lines = []
    for m in mesh_entries:
        lines.append(f"MESH | {m['name']} | tris={m['tris']} | verts={m['verts']} | mats={m['mats']}")
    for e in empty_entries:
        lx, ly, lz = e["loc"]
        lines.append(f"EMPTY | {e['name']} | loc=({lx:.3f}, {ly:.3f}, {lz:.3f})")

    lines.append(f"TOTAL_TRIS: {total_tris}")
    lines.append(f"TOTAL_VERTS: {total_verts}")
    lines.append(f"TOTAL_MATERIALS: {len(materials)}")
    lines.append(f"DIMS_X_Y_Z: {dim_x:.3f}m x {dim_y:.3f}m x {dim_z:.3f}m")
    lines.append(f"BOUNDS_X: [{min_x:.3f}, {max_x:.3f}]")
    lines.append(f"BOUNDS_Y: [{min_y:.3f}, {max_y:.3f}]")
    lines.append(f"BOUNDS_Z: [{min_z:.3f}, {max_z:.3f}]")
    lines.append(f"GLB_SIZE_KB: {glb_kb:.2f} KB")
    lines.append(f"GLB_SIZE_BYTES: {glb_bytes}")
    if blend_bytes is not None:
        lines.append(f"BLEND_SIZE_KB: {blend_bytes / 1024.0:.2f} KB")
        lines.append(f"BLEND_SIZE_BYTES: {blend_bytes}")
    if category:
        lines.append(f"BUDGET_CHECK ({category.upper()}): {budget_status}")
    if warnings:
        for w in warnings:
            lines.append(f"WARN: {w}")
    else:
        lines.append("AUDIT_STATUS: OK")

    return "\n".join(lines) + "\n", len(warnings) == 0 and not budget_status.startswith("FAIL")


def main():
    parser = argparse.ArgumentParser(description="Inspect a PROJECT NOVA .glb file and emit *_Stats.txt")
    parser.add_argument("glb", help="Path to the .glb file to inspect")
    parser.add_argument(
        "--category",
        choices=list(BUDGETS.keys()),
        default=None,
        help="Asset category for budget & attachment validation",
    )
    parser.add_argument("--blend", default=None, help="Optional path to matching .blend file to include size")
    parser.add_argument("--out", default=None, help="Output path for *_Stats.txt (default: Renders/<AssetName>_Stats.txt)")
    parser.add_argument("--dry-run", action="store_true", help="Print report to stdout without writing a file")
    args = parser.parse_args()

    report, passed = inspect_glb(args.glb, category=args.category, blend_path=args.blend)
    print(report, end="")

    if not args.dry_run:
        if args.out:
            out_path = args.out
        else:
            stem = os.path.splitext(os.path.basename(args.glb))[0]
            default_dir = r"D:\workflow\PROJECT_NOVA\01_BLENDER\Renders"
            out_dir = default_dir if os.path.isdir(default_dir) else os.path.dirname(os.path.abspath(args.glb))
            out_path = os.path.join(out_dir, f"{stem}_Stats.txt")

        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(report)
        print(f"[NOVA STATS] Wrote report to: {out_path}")

    sys.exit(0 if passed else 2)


if __name__ == "__main__":
    main()
