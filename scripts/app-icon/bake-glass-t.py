"""Bake the logo's 't' into a liquid-glass letter (RGBA), once, at build time.

Usage: python bake_glass_t.py <logo.png> <out.png> [preview.png]
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, shift

src, out = sys.argv[1], sys.argv[2]
preview = sys.argv[3] if len(sys.argv) > 3 else None

SIZE = int(sys.argv[4]) if len(sys.argv) > 4 else 640
K = SIZE / 640  # blur radii were tuned at 640px
img = Image.open(src).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
a = np.asarray(img).astype(np.float32) / 255.0
lum = a.mean(axis=2)
sat = a.max(axis=2) - a.min(axis=2)
# the 't' is the only bright, unsaturated shape; the tile is <= ~0.3 luminance
M = np.clip((lum - 0.45) / 0.45, 0, 1) * (sat < 0.15)
M = np.clip((gaussian_filter(M, 0.6 * K) - 0.5) * 3.0 + 0.5, 0, 1)

# pseudo height field: blurred mask; its gradient approximates the surface normal
H = gaussian_filter(M, 9 * K)
gy, gx = np.gradient(H)
n = np.sqrt(gx**2 + gy**2) + 1e-6
light = np.array([-0.55, -0.83])  # from top-left
facing = -(gx * light[0] + gy * light[1]) / n  # +1 lit edge, -1 shadow edge
edge = np.clip(1.0 - H, 0, 1) * M  # strong near the outline, 0 deep inside
edge = np.clip(edge * 2.2, 0, 1)

yy, xx = np.mgrid[0:SIZE, 0:SIZE] / SIZE

# body: frosted white, nearly opaque at the top, clear towards the bottom
t = np.clip((yy - 0.18) / 0.62, 0, 1)
body_a = 0.97 - 0.5 * t**1.3
rgb = np.ones((SIZE, SIZE, 3), np.float32)
alpha = body_a * M

# thin crisp rim all around (the lens edge)
H2 = gaussian_filter(M, 2.5 * K)
rim = np.clip((1 - H2) * 2.5, 0, 1) * M
alpha = alpha + (1 - alpha) * rim * 0.9

# lit rim: bright white, opaque
lit = np.clip(facing, 0, 1) * edge
alpha = alpha + (1 - alpha) * lit * M

# far rim: warm refraction picked up from the tile's amber corner
far = np.clip(-facing, 0, 1) * edge
warm = np.array([1.0, 0.74, 0.48], np.float32)
rgb = rgb * (1 - far[..., None] * 0.7) + warm * far[..., None] * 0.7
alpha = alpha + (1 - alpha) * far * 0.7 * M

# soft contact shadow under the letter (outside it)
sh = gaussian_filter(shift(M, (10 * K, 4 * K), order=1), 12 * K) * 0.45
out_a = alpha + sh * (1 - alpha)
out_rgb = (rgb * alpha[..., None]) / np.maximum(out_a[..., None], 1e-6)  # shadow is black

rgba = np.dstack([np.clip(out_rgb, 0, 1), np.clip(out_a, 0, 1)])
im = Image.fromarray((rgba * 255).round().astype(np.uint8))
im.save(out, optimize=True)

if preview:
    bg = Image.new("RGBA", (SIZE, SIZE), (30, 30, 32, 255))
    Image.alpha_composite(bg, im).save(preview)
