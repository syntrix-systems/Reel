"""
Generates the Reel app icon: a tape-reel mark (two hubs on a spindle,
read as a stylized "play" reel) in the magenta-on-near-black palette
the app already uses. Drawn at high resolution then downsampled per
size for clean edges at small sizes (maskable icons need crisp hub
spokes even at 48px).
"""
from PIL import Image, ImageDraw
import math
import os

BG = (12, 12, 13, 255)        # --bg
ACCENT = (224, 57, 156, 255)  # --accent
ACCENT_BRIGHT = (239, 92, 179, 255)
SURFACE = (29, 29, 31, 255)   # --surface-raised

SUPERSAMPLE = 8  # render big, downsample for anti-aliasing

OUT_DIR = "/home/claude/music-player3/assets/icons"
os.makedirs(OUT_DIR, exist_ok=True)


def draw_mark(size, maskable=False):
    """Draw the reel mark onto a square canvas of `size` px.
    If maskable, the artwork is inset to stay inside the safe zone
    (Android maskable icon spec: keep content within the inner 80%)."""
    S = size * SUPERSAMPLE
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Background
    if maskable:
        draw.rectangle([0, 0, S, S], fill=BG)
    else:
        radius = S * 0.22
        draw.rounded_rectangle([0, 0, S, S], radius=radius, fill=BG)

    cx, cy = S / 2, S / 2
    # Safe-zone scale: maskable icons get padded in further so nothing
    # gets clipped by OS mask shapes (circle, squircle, etc).
    scale = 0.62 if maskable else 0.74
    r_outer = S * scale / 2

    # Outer reel ring
    ring_w = r_outer * 0.16
    draw.ellipse(
        [cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer],
        outline=ACCENT, width=int(ring_w)
    )

    # Three spokes + hubs, like a film/tape reel
    hub_r = r_outer * 0.22
    spoke_dist = r_outer * 0.62
    for angle_deg in (90, 210, 330):
        a = math.radians(angle_deg)
        hx = cx + spoke_dist * math.cos(a)
        hy = cy - spoke_dist * math.sin(a)
        draw.ellipse(
            [hx - hub_r, hy - hub_r, hx + hub_r, hy + hub_r],
            fill=ACCENT
        )
        # thin spoke connecting hub to center
        draw.line([cx, cy, hx, hy], fill=ACCENT, width=int(ring_w * 0.55))

    # Center hub (brighter, slightly larger — the "play" focal point)
    center_r = r_outer * 0.30
    draw.ellipse(
        [cx - center_r, cy - center_r, cx + center_r, cy + center_r],
        fill=BG
    )
    draw.ellipse(
        [cx - center_r, cy - center_r, cx + center_r, cy + center_r],
        outline=ACCENT_BRIGHT, width=int(ring_w * 0.8)
    )
    # Small play triangle inside the center hub
    tri_r = center_r * 0.55
    p1 = (cx - tri_r * 0.5, cy - tri_r * 0.85)
    p2 = (cx - tri_r * 0.5, cy + tri_r * 0.85)
    p3 = (cx + tri_r * 1.0, cy)
    draw.polygon([p1, p2, p3], fill=ACCENT_BRIGHT)

    img = img.resize((size, size), Image.LANCZOS)
    return img


# Standard (any-purpose) icons
for size in (192, 512):
    icon = draw_mark(size, maskable=False)
    icon.save(f"{OUT_DIR}/icon-{size}.png")

# Maskable icons (extra safe-zone padding so Android's mask doesn't clip the mark)
for size in (192, 512):
    icon = draw_mark(size, maskable=True)
    icon.save(f"{OUT_DIR}/icon-maskable-{size}.png")

# Apple touch icon (iOS ignores alpha/rounding, wants opaque square, no maskable padding rules)
apple = draw_mark(180, maskable=False)
apple.save(f"{OUT_DIR}/apple-touch-icon.png")

# Favicon-sized PNGs
for size in (32, 16):
    icon = draw_mark(size, maskable=False)
    icon.save(f"{OUT_DIR}/favicon-{size}.png")

print("done")
