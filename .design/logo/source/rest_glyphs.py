"""Outline 'rest' in Lora Bold (wght 700) as SVG path data, in font units, with advances."""
import json, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
font = TTFont(sys.argv[1])
inst = instantiateVariableFont(font, {"wght": 700})
gs = inst.getGlyphSet()
cmap = inst.getBestCmap()
upm = inst["head"].unitsPerEm
os2 = inst["OS/2"]
x, parts = 0, []
hmtx = inst["hmtx"]
kern = None
for ch in (sys.argv[2] if len(sys.argv) > 2 else "rest"):
    g = cmap[ord(ch)]
    pen = SVGPathPen(gs)
    gs[g].draw(TransformPen(pen, (1, 0, 0, -1, x, 0)))   # flip y: baseline at 0, up is negative
    parts.append(pen.getCommands())
    x += hmtx[g][0]
print(json.dumps({"upm": upm, "xHeight": os2.sxHeight, "capHeight": os2.sCapHeight,
                  "advance": x, "d": " ".join(parts)}))
