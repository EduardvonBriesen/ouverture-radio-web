#!/usr/bin/env python3
"""Make the invitation email's display, as the page's (src/display/matrix.ts):

  public/email/display.png  two lines of the display's 5x7 dots
                            (src/display/font.ts), lit on unlit dots, on
                            the email's grid: a dot pitch of 4 px (2 dots of
                            its 16 px text, as on the page), drawn at 2x

An email cannot run the page's canvas, so it is a picture. 120 dots wide: the
email's 480 px.

Usage:
  python3 tools/make-email-display.py

Needs Pillow (pip install pillow).
"""
import os
import re

from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), "..")
FONT_TS = os.path.join(ROOT, "src", "display", "font.ts")
OUT = os.path.join(ROOT, "public", "email", "display.png")

LINES = ["OUVERTURE/N.RADIO", "YOU ARE INVITED"]
COLS, ROWS = 120, 17  # as matrix.ts: a dot row, line 1 (7), a gap, line 2 (7), a dot row
LINE_TOP = [1, 9]
PITCH = 8  # 4 px at 2x
SIDE = round(PITCH * 0.82)  # matrix.ts's PIXEL: a thin gap between
ON, OFF, BG = "#b4e45a", "#121a09", "#000000"  # styles/tokens.css: --lcd, --lcd-off, --bg


def read_glyphs():
    """{character: [5 column bytes, bit 0 at the top]} (as make-font.py)."""
    source = open(FONT_TS, encoding="utf-8").read()
    table = source[source.index("const GLYPHS"):source.index("];")]
    hexes = re.findall(r'"([0-9a-f]{10})"', table)
    assert len(hexes) == 95, len(hexes)
    return {chr(32 + i): [int(h[2 * k:2 * k + 2], 16) for k in range(5)] for i, h in enumerate(hexes)}


def columns(text, glyphs):
    """A line's dot columns: 5 a character and a blank one, as the display."""
    out = []
    for ch in text:
        out += glyphs[ch] + [0]
    assert len(out) <= COLS, f"{text!r}: {len(out)} columns, the display has {COLS}"
    return out + [0] * (COLS - len(out))


def main():
    glyphs = read_glyphs()
    lines = [columns(text, glyphs) for text in LINES]
    image = Image.new("RGB", (COLS * PITCH, ROWS * PITCH), BG)
    draw = ImageDraw.Draw(image)
    for x in range(COLS):
        for y in range(ROWS):
            lit = any(0 <= y - top < 7 and lines[n][x] >> (y - top) & 1 for n, top in enumerate(LINE_TOP))
            draw.rectangle(
                [x * PITCH, y * PITCH, x * PITCH + SIDE - 1, y * PITCH + SIDE - 1], fill=ON if lit else OFF
            )
    image.save(OUT, optimize=True)
    print(OUT, image.size)


if __name__ == "__main__":
    main()
