"""crest logo kit from the wave c artwork.

Inputs (next to this file):
  wave-c.png             the original artwork (transparent PNG)
  wave-c.svg             colour vector trace of it (vtracer), in the cropped image's pixel space
  wave-c-mono.svg        one-colour trace (foam knocked out), same pixel space
  rest.json, crest_word.json   Lora Bold outlines of "rest" and "crest" (font units, baseline at 0)
Outputs: ../svg/
The c sits on the baseline and is scaled to a chosen height in font units (500 = Lora's x-height,
640 = the top of the t). "rest" follows at the c's widest point within the x-height band, so foam and
spray above the band may hang over the r, as an accent would.
"""
import json, re
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE.parent / 'svg'
OUT.mkdir(exist_ok=True)

NAVY, INK, FOAM, TEAL, WHITE = '#043f68', '#0f2a35', '#e6f1f5', '#0e7490', '#ffffff'
C_TOP, C_BOT = 8, 825                   # the c's first and last opaque rows in the cropped artwork
C_H = C_BOT - C_TOP + 1
ROWS = json.load(open(HERE / 'rows.json'))['rows']      # per row: [left, right] opaque pixels, or null
REST = json.load(open(HERE / 'rest.json'))
WORD = json.load(open(HERE / 'crest_word.json'))
R_LEFT = 34                              # the r's left edge (its serif), font units

def inner(svg_text):
    return re.sub(r'(?s)^.*?<svg[^>]*>|</svg>\s*$', '', svg_text).strip()

COLOUR = inner((HERE / 'wave-c.svg').read_text())
MONO = inner((HERE / 'wave-c-mono.svg').read_text())

def mono_paths(fill):
    # the mono trace is black-on-white: keep only the dark paths and recolour them
    paths = re.findall(r'<path[^>]*/>', MONO)
    keep = [p for p in paths if re.search(r'fill="#0{3,6}"', p)]
    return ''.join(re.sub(r'fill="#[0-9A-Fa-f]{3,6}"', f'fill="{fill}"', p) for p in keep)

def c_art(fill=None):
    return COLOUR if fill is None else mono_paths(fill)

def c_right_in_band(s, band_top_units):
    """Rightmost c pixel (in artwork px) among rows that fall inside the band from the baseline up to
    band_top_units, when the c is scaled by s font-units per px and sits on the baseline."""
    best = 0
    for y in range(C_TOP, C_BOT + 1):
        units_above_base = (C_BOT - y) * s
        if units_above_base <= band_top_units and ROWS[y]:
            best = max(best, ROWS[y][1])
    return best

def wordmark(height=500, text=NAVY, c_fill=None, F=240, base=196, pad=24, gap=4, title='crest'):
    """height: the c's height in font units. gap: space between c and r, font units."""
    s = height / C_H                                     # font units per artwork px
    k = F / 1000                                         # px per font unit
    left = min(r[0] for r in ROWS if r)
    tx = pad - left * s * k
    ty = base - (C_BOT + 0.5) * s * k + 0.01 * height * k    # 1 % overshoot below the baseline
    right = c_right_in_band(s, 520)
    rest_x = tx + right * s * k + (gap - R_LEFT) * k
    w = rest_x + REST['advance'] * k + pad
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} 256" width="{w:.0f}" height="256">'
            f'<title>{title}</title>'
            f'<g transform="translate({tx:.2f} {ty:.2f}) scale({s * k:.5f})">{c_art(c_fill)}</g>'
            f'<g fill="{text}" transform="translate({rest_x:.2f} {base}) scale({k:.4f})"><path d="{REST["d"]}"/></g>'
            f'</svg>')

def symbol(fill=None, size=256, margin=0.08, tile=None, rx=0.225, scale=1.0, title='crest'):
    """The c alone, centred in a square, optionally on a rounded tile."""
    xs = [r for r in ROWS if r]
    left, right = min(r[0] for r in xs), max(r[1] for r in xs)
    w, h = right - left + 1, C_H
    avail = size * (1 - 2 * margin) * scale
    s = avail / max(w, h)
    tx = (size - w * s) / 2 - left * s
    ty = (size - h * s) / 2 - C_TOP * s - size * 0.01            # optical lift
    bg = (f'<rect width="{size}" height="{size}" rx="{size * rx:.0f}" fill="{tile}"/>' if tile else '')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}">'
            f'<title>{title}</title>{bg}<g transform="translate({tx:.2f} {ty:.2f}) scale({s:.5f})">{c_art(fill)}</g></svg>')

def stacked(text=NAVY, c_fill=None, title='crest'):
    W, H, F = 256, 320, 72
    adv = WORD['advance'] * F / 1000
    sym = re.sub(r'(?s)^<svg[^>]*><title>[^<]*</title>|</svg>$', '', symbol(c_fill, size=256, margin=0.14))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
            f'<title>{title}</title><g transform="translate(0 -24)">{sym}</g>'
            f'<g fill="{text}" transform="translate({(W - adv) / 2:.2f} 292) scale({F / 1000:.4f})"><path d="{WORD["d"]}"/></g></svg>')

FILES = {
    # the c alone
    'crest-c.svg': symbol(),
    'crest-c-navy.svg': symbol(NAVY),
    'crest-c-teal.svg': symbol(TEAL),
    'crest-c-black.svg': symbol('#000000'),
    'crest-c-white.svg': symbol(WHITE),
    'crest-c-tile-white.svg': symbol(tile=WHITE, margin=0.14),
    'crest-c-tile-navy.svg': symbol(tile=NAVY, margin=0.14),
    'crest-c-tile-teal-mono.svg': symbol(WHITE, tile=TEAL, margin=0.16),
    # the whole word: the c at Lora's x-height (primary), the middle, and the t's height
    'crest-wordmark.svg': wordmark(500, NAVY),
    'crest-wordmark-ink.svg': wordmark(500, INK),
    'crest-wordmark-560.svg': wordmark(560, NAVY, gap=10),
    'crest-wordmark-640.svg': wordmark(640, NAVY, gap=30),
    'crest-wordmark-on-dark.svg': wordmark(500, FOAM),
    'crest-wordmark-navy-mono.svg': wordmark(500, NAVY, c_fill=NAVY),
    'crest-wordmark-black.svg': wordmark(500, '#000000', c_fill='#000000'),
    'crest-wordmark-white.svg': wordmark(500, WHITE, c_fill=WHITE),
    'crest-stacked.svg': stacked(),
    'crest-stacked-on-dark.svg': stacked(FOAM),
    # app icons (full-bleed: platforms round them; maskable keeps the c in the safe zone)
    'crest-app-icon.svg': symbol(tile=WHITE, margin=0.14, size=512),
    'crest-app-icon-square.svg': symbol(tile=WHITE, margin=0.14, size=512, rx=0),
    'crest-app-icon-maskable.svg': symbol(tile=WHITE, margin=0.22, size=512, rx=0),
}

if __name__ == '__main__':
    for name, svg in FILES.items():
        (OUT / name).write_text(svg)
    print('\n'.join(sorted(FILES)))
