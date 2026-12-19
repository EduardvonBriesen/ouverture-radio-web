#!/usr/bin/env python3
"""Make the radio page's text font from the display's 5x7 dot font:

  public/dot5x7.woff  the glyphs of src/display/font.ts as square dots,
                         ASCII 32-126; accented letters (Latin-1, Latin
                         Extended-A) drawn as their plain letter, as the
                         display shows them; and the page's key icons,
                         in the Private Use Area (ICONS), 5x7 like the letters

A dot is 1/8 em: at 8 px a dot is 1 px, and the page sets the font size so
that a dot is a whole number of screen pixels. Each character is 6 dots wide
(5 and a blank column); a line is 8 dots high (7 and a blank row).

Usage:
  python3 tools/make-radio-web-font.py

Needs fontTools (pip install fonttools).
"""
import os
import re
import unicodedata

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

DOT = 100                   # font units
EM = 8 * DOT
ASCENT, DESCENT = 7 * DOT, DOT   # the 7 rows above the baseline, a blank row below
ADVANCE = 6 * DOT
NAME = "Dot5x7"

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_JS = os.path.join(HERE, "..", "src", "display", "font.ts")
OUT = os.path.join(HERE, "..", "public", "dot5x7.woff")

# letters that do not decompose to a plain one, as toDisplayText maps them
EXTRA = {"ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D", "ħ": "h", "Ħ": "H",
         "ß": "s", "æ": "a", "Æ": "A", "œ": "o", "Œ": "O", "ı": "i",
         "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',
         "\u2013": "-", "\u2014": "-", "\u00a0": " "}

# the key icons: 5x7 like the letters, in the same cell (volume and mute are
# the speaker and the font's own - +, and a cross as the +)
ICONS = {
    0xE000: ["#...#",      # previous
             "#..##",
             "#.###",
             "#####",
             "#.###",
             "#..##",
             "#...#"],
    0xE001: [".....",      # pause
             "##.##",
             "##.##",
             "##.##",
             "##.##",
             "##.##",
             "....."],
    0xE002: ["#....",      # play
             "##...",
             "###..",
             "####.",
             "###..",
             "##...",
             "#...."],
    0xE003: ["#...#",      # next
             "##..#",
             "###.#",
             "#####",
             "###.#",
             "##..#",
             "#...#"],
    0xE004: ["...#.",      # speaker
             "..##.",
             "####.",
             "####.",
             "####.",
             "..##.",
             "...#."],
    0xE005: ["..#..",      # standby: a round 5x5 ring, as the letters' O
             "..#..",
             "#.#.#",
             "#...#",
             "#...#",
             "#...#",
             ".###."],
    0xE006: [".....",      # cross: mute, centred as the +
             "#...#",
             ".#.#.",
             "..#..",
             ".#.#.",
             "#...#",
             "....."],
    0xE007: [".....",      # heart: like the song playing
             ".#.#.",
             "#####",
             "#####",
             ".###.",
             "..#..",
             "....."],
}


def read_glyphs():
    """{character: [5 column bytes, bit 0 at the top]} from font.js."""
    source = open(FONT_JS, encoding="utf-8").read()
    table = source[source.index("const GLYPHS"):source.index("];")]
    hexes = re.findall(r'"([0-9a-f]{10})"', table)
    assert len(hexes) == 95, len(hexes)
    return {chr(32 + i): [int(h[2 * k:2 * k + 2], 16) for k in range(5)]
            for i, h in enumerate(hexes)}


def icon_columns(rows):
    """An icon's rows as column bytes (bit 0 at the top), as the letters'."""
    return [sum(1 << y for y, row in enumerate(rows) if row[x] == "#") for x in range(5)]


def outline(columns):
    """A glyph of one square per dot (clockwise, as TrueType wants)."""
    pen = TTGlyphPen(None)
    for x, bits in enumerate(columns):
        for row in range(7):
            if bits >> row & 1:
                left, top = x * DOT, ASCENT - row * DOT
                pen.moveTo((left, top - DOT))
                pen.lineTo((left, top))
                pen.lineTo((left + DOT, top))
                pen.lineTo((left + DOT, top - DOT))
                pen.closePath()
    return pen.glyph()


def glyph_name(ch):
    return "space" if ch == " " else f"uni{ord(ch):04X}"


def main():
    glyphs = read_glyphs()
    order = [".notdef"] + [glyph_name(ch) for ch in glyphs]
    outlines = {".notdef": outline(glyphs["?"])}
    outlines.update({glyph_name(ch): outline(cols) for ch, cols in glyphs.items()})

    cmap = {ord(ch): glyph_name(ch) for ch in glyphs}
    for code in range(0xA0, 0x180):            # accented letters: the plain one
        ch = chr(code)
        base = EXTRA.get(ch) or unicodedata.normalize("NFD", ch)[0]
        if base in glyphs and base != ch:
            cmap[code] = glyph_name(base)
    for ch, base in EXTRA.items():
        cmap.setdefault(ord(ch), glyph_name(base))
    for code, rows in ICONS.items():
        name = glyph_name(chr(code))
        order.append(name)
        outlines[name] = outline(icon_columns(rows))
        cmap[code] = name

    fb = FontBuilder(EM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(outlines)
    glyf = fb.font["glyf"]                     # left side bearing: the outline's left
    fb.setupHorizontalMetrics({name: (ADVANCE, getattr(glyf[name], "xMin", 0)) for name in order})
    fb.setupHorizontalHeader(ascent=ASCENT, descent=-DESCENT)
    fb.setupOS2(version=4, sTypoAscender=ASCENT, sTypoDescender=-DESCENT, sTypoLineGap=0,
                usWinAscent=ASCENT, usWinDescent=DESCENT, fsSelection=0x80,  # USE_TYPO_METRICS
                xAvgCharWidth=ADVANCE)
    fb.font["OS/2"].panose.bProportion = 9     # monospaced
    fb.setupNameTable({"familyName": NAME, "styleName": "Regular"})
    fb.setupPost(isFixedPitch=1)
    fb.font.flavor = "woff"
    fb.save(OUT)
    print(f"{OUT}: {len(order)} glyphs, {len(cmap)} characters")


if __name__ == "__main__":
    main()
