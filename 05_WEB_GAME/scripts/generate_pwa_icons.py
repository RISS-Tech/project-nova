"""
Generate crisp high-resolution PWA & Apple Touch icons for PROJECT NOVA
using 4x supersampling (2048x2048 -> LANCZOS downsample).

Outputs to D:\\workflow\\PROJECT_NOVA\\05_WEB_GAME\\public\\icons\\:
  - icon-192.png (192x192, any)
  - icon-512.png (512x512, any)
  - icon-maskable-192.png (192x192, opaque #050a14 full-bleed with ~19% safe zone)
  - icon-maskable-512.png (512x512, opaque #050a14 full-bleed with ~19% safe zone)
  - apple-touch-icon.png (180x180)
  - favicon-32.png (32x32)
"""

import math
import os
from PIL import Image, ImageDraw, ImageFilter


OUT_DIR = r"D:\workflow\PROJECT_NOVA\05_WEB_GAME\public\icons"
BG_NAVY = (5, 10, 20, 255)        # #050a14
CYAN = (0, 229, 255, 255)         # #00E5FF
CYAN_SOFT = (118, 244, 255, 255)
AMBER = (255, 122, 26, 255)       # #FF7A1A
GOLD = (255, 205, 86, 255)
SHIP_DARK = (16, 26, 44, 255)
SHIP_LIGHT = (196, 228, 250, 255)
SHIP_MID = (56, 98, 148, 255)


def rot_pt(px, py, cx, cy, angle_rad):
    c = math.cos(angle_rad)
    s = math.sin(angle_rad)
    dx = px - cx
    dy = py - cy
    return (cx + dx * c - dy * s, cy + dx * s + dy * c)


def make_master_icon(size=2048, content_scale=1.0, rounded_mask=False):
    img = Image.new("RGBA", (size, size), BG_NAVY)
    cx, cy = size / 2.0, size / 2.0

    # 1. Subtle radial deep-space navy -> midnight blue glow
    bg_glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    dg = ImageDraw.Draw(bg_glow)
    max_r = int(size * 0.62)
    steps = 36
    for i in range(steps, 0, -1):
        t = i / steps
        r = int(max_r * t)
        alpha = int(58 * (1.0 - t) ** 1.7)
        col = (14, 34, 76, alpha)
        dg.ellipse((cx - r, cy - r, cx + r, cy + r), fill=col)
    img = Image.alpha_composite(img, bg_glow)

    # 2. Crisp minimal starfield specks
    stars = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ds = ImageDraw.Draw(stars)
    seed = 202612
    def rand():
        nonlocal seed
        seed = (seed * 16807) % 2147483647
        return (seed - 1) / 2147483646.0

    for _ in range(72):
        sx = rand() * size
        sy = rand() * size
        sr = max(2, int((2 + rand() * 5.5) * (size / 2048)))
        sa = int(75 + rand() * 140)
        sc = (195, 240, 255, sa) if rand() > 0.25 else (255, 210, 145, sa)
        ds.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=sc)
    img = Image.alpha_composite(img, stars)

    # Scaling helper for emblem geometry (content_scale < 1.0 creates maskable safe zone)
    S = size * content_scale

    # 3. Energy Rings (Cyan outer ring + Amber tactical arc + inner dashed ring)
    ring_glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    drg = ImageDraw.Draw(ring_glow)
    r_outer = S * 0.365
    w_outer = max(4, int(S * 0.022))
    drg.ellipse((cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer), outline=(0, 229, 255, 195), width=w_outer)
    drg.arc((cx - r_outer * 1.055, cy - r_outer * 1.055, cx + r_outer * 1.055, cy + r_outer * 1.055),
            start=205, end=315, fill=(255, 122, 26, 220), width=max(4, int(S * 0.020)))
    drg.arc((cx - r_outer * 1.055, cy - r_outer * 1.055, cx + r_outer * 1.055, cy + r_outer * 1.055),
            start=25, end=135, fill=(0, 229, 255, 175), width=max(3, int(S * 0.012)))
    ring_blur = ring_glow.filter(ImageFilter.GaussianBlur(radius=size * 0.018))
    img = Image.alpha_composite(img, ring_blur)

    ring_crisp = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    drc = ImageDraw.Draw(ring_crisp)
    drc.ellipse((cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer), outline=CYAN, width=max(3, int(S * 0.014)))
    drc.arc((cx - r_outer * 1.055, cy - r_outer * 1.055, cx + r_outer * 1.055, cy + r_outer * 1.055),
            start=205, end=315, fill=AMBER, width=max(3, int(S * 0.015)))
    drc.arc((cx - r_outer * 1.055, cy - r_outer * 1.055, cx + r_outer * 1.055, cy + r_outer * 1.055),
            start=25, end=135, fill=CYAN_SOFT, width=max(2, int(S * 0.008)))

    # Subtle inner crosshair ticks
    r_in = S * 0.315
    for deg in (0, 90, 180, 270):
        ang = math.radians(deg)
        x0 = cx + math.cos(ang) * (r_in * 0.94)
        y0 = cy + math.sin(ang) * (r_in * 0.94)
        x1 = cx + math.cos(ang) * (r_outer * 0.99)
        y1 = cy + math.sin(ang) * (r_outer * 0.99)
        drc.line((x0, y0, x1, y1), fill=(110, 228, 255, 165), width=max(2, int(S * 0.007)))

    img = Image.alpha_composite(img, ring_crisp)

    # 4. Delta Fighter Ship Silhouette pointing diagonally upper-right (-42 deg from +Y -> actually -45 deg from up = +45 deg clockwise)
    # Local ship points UP (-Y). Rotate +42 deg so nose aims upper-right!
    ang = math.radians(42)
    def T(dx, dy):
        return rot_pt(cx + dx * S, cy + dy * S, cx, cy, ang)

    # Thruster plume glow behind engines
    plume_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    dpl = ImageDraw.Draw(plume_layer)
    for ex in (-0.068, 0.068):
        p_left = T(ex - 0.028, 0.215)
        p_right = T(ex + 0.028, 0.215)
        p_tip = T(ex, 0.385)
        dpl.polygon([p_left, p_right, p_tip], fill=(255, 122, 26, 235))
        p_inner_l = T(ex - 0.015, 0.215)
        p_inner_r = T(ex + 0.015, 0.215)
        p_inner_t = T(ex, 0.315)
        dpl.polygon([p_inner_l, p_inner_r, p_inner_t], fill=GOLD)
    plume_blur = plume_layer.filter(ImageFilter.GaussianBlur(radius=size * 0.015))
    img = Image.alpha_composite(img, plume_blur)
    img = Image.alpha_composite(img, plume_layer)

    # Ship body layers
    ship = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    dsh = ImageDraw.Draw(ship)

    # Main outer delta wings
    wing_outer = [
        T(0.0, -0.325),   # Nose tip
        T(0.055, -0.10),
        T(0.275, 0.14),   # Right wingtip
        T(0.245, 0.21),
        T(0.105, 0.165),
        T(0.088, 0.235),  # Right nozzle rim
        T(0.032, 0.220),
        T(0.0, 0.175),    # Center notch
        T(-0.032, 0.220),
        T(-0.088, 0.235), # Left nozzle rim
        T(-0.105, 0.165),
        T(-0.245, 0.21),
        T(-0.275, 0.14),  # Left wingtip
        T(-0.055, -0.10),
    ]
    dsh.polygon(wing_outer, fill=SHIP_MID, outline=CYAN_SOFT)

    # Bright sunlit right half bevel for sharp 3D iconic contrast
    right_facet = [
        T(0.0, -0.325),
        T(0.055, -0.10),
        T(0.275, 0.14),
        T(0.245, 0.21),
        T(0.105, 0.165),
        T(0.0, 0.175),
    ]
    dsh.polygon(right_facet, fill=SHIP_LIGHT)

    # Inner dark armor spine
    spine_l = [
        T(0.0, -0.295),
        T(-0.048, -0.02),
        T(-0.072, 0.195),
        T(0.0, 0.155),
    ]
    spine_r = [
        T(0.0, -0.295),
        T(0.048, -0.02),
        T(0.072, 0.195),
        T(0.0, 0.155),
    ]
    dsh.polygon(spine_l, fill=SHIP_DARK)
    dsh.polygon(spine_r, fill=(36, 62, 98, 255))

    # Electric Cyan wing leading-edge stripes
    dsh.line([T(-0.055, -0.09), T(-0.258, 0.145)], fill=CYAN, width=max(3, int(S * 0.011)))
    dsh.line([T(0.055, -0.09), T(0.258, 0.145)], fill=CYAN, width=max(3, int(S * 0.011)))

    # Glowing Cyan Cockpit Canopy Diamond
    canopy = [
        T(0.0, -0.155),
        T(0.032, -0.035),
        T(0.0, 0.055),
        T(-0.032, -0.035),
    ]
    dsh.polygon(canopy, fill=CYAN)
    canopy_hi = [
        T(0.0, -0.135),
        T(0.017, -0.035),
        T(0.0, 0.015),
        T(-0.017, -0.035),
    ]
    dsh.polygon(canopy_hi, fill=(225, 252, 255, 255))

    # Crisp Amber nose accent pip
    dsh.polygon([T(0.0, -0.325), T(0.022, -0.245), T(0.0, -0.215), T(-0.022, -0.245)], fill=AMBER)

    img = Image.alpha_composite(img, ship)

    # Outer subtle cyan rim border for non-maskable icons
    if not rounded_mask and content_scale >= 0.99:
        bd = ImageDraw.Draw(img)
        pad = int(size * 0.028)
        bw = max(2, int(size * 0.008))
        bd.rounded_rectangle(
            (pad, pad, size - pad, size - pad),
            radius=int(size * 0.18),
            outline=(0, 229, 255, 110),
            width=bw,
        )

    return img


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    # Standard icons (any) — bold emblem filling frame cleanly
    master_any = make_master_icon(2048, content_scale=1.0)
    master_any.resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "icon-512.png"))
    master_any.resize((192, 192), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "icon-192.png"))
    master_any.resize((180, 180), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "apple-touch-icon.png"))
    master_any.resize((32, 32), Image.Resampling.LANCZOS).save(os.path.join(OUT_DIR, "favicon-32.png"))

    # Maskable icons — full opaque #050a14 background with ~19% safe zone around emblem
    master_mask = make_master_icon(2048, content_scale=0.66)
    mask_512 = master_mask.resize((512, 512), Image.Resampling.LANCZOS).convert("RGB")
    mask_512.save(os.path.join(OUT_DIR, "icon-maskable-512.png"))
    mask_192 = master_mask.resize((192, 192), Image.Resampling.LANCZOS).convert("RGB")
    mask_192.save(os.path.join(OUT_DIR, "icon-maskable-192.png"))

    print("Generated PWA icons successfully in:", OUT_DIR)
    for fn in (
        "icon-192.png",
        "icon-512.png",
        "icon-maskable-192.png",
        "icon-maskable-512.png",
        "apple-touch-icon.png",
        "favicon-32.png",
    ):
        p = os.path.join(OUT_DIR, fn)
        print(f"  {fn}: {os.path.getsize(p)} bytes")


if __name__ == "__main__":
    main()
