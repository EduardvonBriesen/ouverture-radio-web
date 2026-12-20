#!/usr/bin/env python3
"""Make the radio page's globe assets from Natural Earth's 110m land
(public domain):

  public/land.bin     360x180 land bitmap, one bit per degree, row 0 at
                         90 N, column 0 at 180 W, bit i of byte i>>3
  public/favicon.svg  a 10x10 dot-matrix globe (centred on Munich) in
                         square pixels on a 32x32 pixel grid
  public/apple-touch-icon.png
                         the same globe, 20x20 dots, as a 180x180 PNG, the icon iOS uses
                         for the page on the home screen (it ignores SVG)
  public/og-image.png the link preview's picture (og:image): the lock
                         screen's (src/globe/favicon.ts, artwork), turned to Munich

Usage:
  curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson
  python3 tools/make-globe-assets.py ne_110m_land.geojson
  python3 tools/make-globe-assets.py public/land.bin   # icons only

Needs Pillow (python3-pil).
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw

W, H = 360, 180
OVERSAMPLE = 4              # draw at 4x and reduce: smoother coasts
LAND_THRESHOLD = 96         # of 255: a degree cell is land from ~38%

LED, LED_OFF = "#b4e45a", "#1a240c"          # the page's LCD yellow-greens
RED = "#ff2a1a"                              # the globe's red dot (--sel)
# on whole pixels of a 32x32 icon (16x16 at 2x): a 2-pixel square, a
# 1-pixel gap, as the page's display and globe on the screen's pixels
ICON_SIZE, ICON_DOTS, ICON_PITCH, ICON_SIDE = 32, 10, 3, 2
ICON_CENTRE = (48.14, 11.58)                 # latitude, longitude facing us: Munich
# the home screen icon: square, full bleed (iOS rounds the corners), finer
# than the tab icon: 20x20 dots, 5-pixel squares, 2-pixel gaps
TOUCH_SIZE, TOUCH_DOTS, TOUCH_PITCH, TOUCH_SIDE = 180, 20, 7, 5
# the link preview's picture (og:image): as the lock screen's (src/globe/
# favicon.ts, artwork): 1024x1024, 128x128 dots, the globe 0.88 of it across,
# the sea the page's --lcd-off, a 2x2 red dot in the middle
OG_SIZE, OG_DOTS, OG_GLOBE, OG_OFF = 1024, 128, 0.88, "#121a09"

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")


def land_bitmap(geojson):
    """[[0/1] * W] * H from the land polygons (holes cut out)."""
    big = Image.new("1", (W * OVERSAMPLE, H * OVERSAMPLE), 0)
    draw = ImageDraw.Draw(big)

    def ring(points):
        return [((lon + 180) * OVERSAMPLE, (90 - lat) * OVERSAMPLE)
                for lon, lat in points]

    for feature in geojson["features"]:
        geo = feature["geometry"]
        polygons = ([geo["coordinates"]] if geo["type"] == "Polygon"
                    else geo["coordinates"])
        for polygon in polygons:
            draw.polygon(ring(polygon[0]), fill=1)
            for hole in polygon[1:]:
                draw.polygon(ring(hole), fill=0)
    small = big.convert("L").resize((W, H), Image.BOX)
    px = small.load()
    return [[1 if px[x, y] >= LAND_THRESHOLD else 0 for x in range(W)]
            for y in range(H)]


def pack(bitmap):
    out = bytearray(W * H // 8)
    for y in range(H):
        for x in range(W):
            if bitmap[y][x]:
                i = y * W + x
                out[i >> 3] |= 1 << (i & 7)
    return bytes(out)


def unpack(data):
    return [[(data[(y * W + x) >> 3] >> ((y * W + x) & 7)) & 1 for x in range(W)]
            for y in range(H)]


def icon_dots(bitmap, n):
    """The globe as n x n dots: True for land, False for sea, None outside
    the globe."""
    lat0, lon0 = (math.radians(a) for a in ICON_CENTRE)

    def is_land(lat, lon):
        x = int((lon + 180) % 360)
        y = min(H - 1, max(0, int(90 - lat)))
        return bitmap[y][x]

    grid = []
    for j in range(n):
        row = []
        for i in range(n):
            inside = hits = 0
            for sy in range(4):              # 4x4 samples per dot
                for sx in range(4):
                    px = (i + (sx + .5) / 4) / n * 2 - 1
                    py = 1 - (j + (sy + .5) / 4) / n * 2
                    r2 = px * px + py * py
                    if r2 > 1:
                        continue
                    inside += 1
                    z = math.sqrt(1 - r2)
                    # view -> world: Ry(lon0) * Rx(-lat0), as the page's globe
                    y1 = py * math.cos(-lat0) - z * math.sin(-lat0)
                    z1 = py * math.sin(-lat0) + z * math.cos(-lat0)
                    x2 = px * math.cos(lon0) + z1 * math.sin(lon0)
                    z2 = -px * math.sin(lon0) + z1 * math.cos(lon0)
                    hits += is_land(math.degrees(math.asin(max(-1, min(1, y1)))),
                                    math.degrees(math.atan2(x2, z2)))
            if inside < 8:                   # mostly outside the globe
                row.append(None)
            else:
                row.append(hits / inside >= 0.35)
        grid.append(row)
    return grid


def centre(i, j, n):
    """The red dot: one dot, the top left of the four in the middle of n x n
    (n even: none is the very middle)."""
    return i == j == n // 2 - 1


def favicon(grid):
    """The dots as an SVG on a 32x32 pixel grid."""
    margin = (ICON_SIZE - ICON_DOTS * ICON_PITCH + ICON_PITCH - ICON_SIDE) // 2
    rows = []
    for j, row in enumerate(grid):
        dots = []
        for i, land in enumerate(row):
            if land is None:
                continue
            fill = RED if centre(i, j, len(grid)) else LED if land else LED_OFF
            x, y = margin + i * ICON_PITCH, margin + j * ICON_PITCH
            dots.append(f'<rect x="{x}" y="{y}" width="{ICON_SIDE}" '
                        f'height="{ICON_SIDE}" fill="{fill}"/>')
        if dots:
            rows.append("  " + "".join(dots))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {ICON_SIZE} {ICON_SIZE}" '
            'shape-rendering="crispEdges">\n'
            '  <!-- a dot-matrix globe; made by tools/make-globe-assets.py -->\n'
            f'  <rect width="{ICON_SIZE}" height="{ICON_SIZE}" rx="6" fill="#000" '
            'shape-rendering="auto"/>\n'
            + "\n".join(rows) + "\n</svg>\n")


def dots_image(grid, width, height, pitch, side):
    """The dots in the middle of an opaque black width x height picture:
    the home screen icon (square, full bleed: iOS rounds the corners), the
    link preview's."""
    img = Image.new("RGB", (width, height), "#000")
    draw = ImageDraw.Draw(img)
    left = (width - len(grid) * pitch + pitch - side) // 2
    top = (height - len(grid) * pitch + pitch - side) // 2
    for j, row in enumerate(grid):
        for i, land in enumerate(row):
            if land is None:
                continue
            x, y = left + i * pitch, top + j * pitch
            draw.rectangle((x, y, x + side - 1, y + side - 1),
                           fill=RED if centre(i, j, len(grid)) else LED if land else LED_OFF)
    return img


def og_image(bitmap):
    """The lock screen's picture (favicon.ts artwork, paint and cell) of Munich."""
    img = Image.new("RGB", (OG_SIZE, OG_SIZE), "#000")
    draw = ImageDraw.Draw(img)
    pitch = OG_SIZE // OG_DOTS
    side = round(pitch * 2 / 3)
    margin = (OG_SIZE - OG_DOTS * pitch + pitch - side) >> 1
    lat0, lon0 = (math.radians(a) for a in ICON_CENTRE)
    cy, sy, cx, sx = math.cos(lon0), math.sin(lon0), math.cos(-lat0), math.sin(-lat0)
    m = [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx]  # globe.ts rotationFor
    mid = (OG_DOTS // 2 - 1, OG_DOTS // 2)
    for j in range(OG_DOTS):
        for i in range(OG_DOTS):
            px = (((i + .5) / OG_DOTS) * 2 - 1) / OG_GLOBE
            py = (1 - ((j + .5) / OG_DOTS) * 2) / OG_GLOBE
            rr = px * px + py * py
            if rr > 1:
                continue
            pz = math.sqrt(1 - rr)
            wx = m[0] * px + m[3] * py + m[6] * pz
            wy = m[1] * px + m[4] * py + m[7] * pz
            wz = m[2] * px + m[5] * py + m[8] * pz
            lat, lon = math.asin(max(-1, min(1, wy))), math.atan2(wx, wz)
            x = min(W - 1, math.floor((lon / (2 * math.pi) + .5) * W))
            y = min(H - 1, max(0, math.floor((.5 - lat / math.pi) * H)))
            fill = RED if i in mid and j in mid else LED if bitmap[y][x] else OG_OFF
            x0, y0 = margin + i * pitch, margin + j * pitch
            draw.rectangle((x0, y0, x0 + side - 1, y0 + side - 1), fill=fill)
    return img


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    if sys.argv[1].endswith(".bin"):            # the favicon from land.bin
        with open(sys.argv[1], "rb") as f:
            bitmap = unpack(f.read())
        written = "favicon.svg, apple-touch-icon.png and og-image.png"
    else:
        with open(sys.argv[1]) as f:
            bitmap = land_bitmap(json.load(f))
        with open(os.path.join(OUT, "land.bin"), "wb") as f:
            f.write(pack(bitmap))
        written = "land.bin, favicon.svg, apple-touch-icon.png and og-image.png"
    with open(os.path.join(OUT, "favicon.svg"), "w") as f:
        f.write(favicon(icon_dots(bitmap, ICON_DOTS)))
    dots_image(icon_dots(bitmap, TOUCH_DOTS), TOUCH_SIZE, TOUCH_SIZE, TOUCH_PITCH, TOUCH_SIDE) \
        .save(os.path.join(OUT, "apple-touch-icon.png"), optimize=True)
    og_image(bitmap).save(os.path.join(OUT, "og-image.png"), optimize=True)
    print(f"wrote {written} in {os.path.normpath(OUT)}")


if __name__ == "__main__":
    main()
