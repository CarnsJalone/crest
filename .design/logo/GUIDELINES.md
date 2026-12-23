# crest logo guidelines

## 1. The logo
**Idea:** a cresting wave curls into the c of crest. The wave rises, breaks into foam and spray, and
passes, the way a craving does.

The c is the original artwork (`source/wave-c.png`), vectorised. In the wordmark it stands at Lora's
x-height on the baseline, the same height as r, e and s, so crest reads as one word.

| Version | File (`svg/`) | Use it for |
|---|---|---|
| Wordmark (primary) | `crest-wordmark.svg` | Headers, sign-in, anywhere the name appears |
| Wordmark, ink text | `crest-wordmark-ink.svg` | Next to app UI set in ink |
| Wordmark, larger c | `crest-wordmark-560.svg`, `crest-wordmark-640.svg` | Display sizes where the wave should lead (640 matches the t) |
| Wordmark on dark | `crest-wordmark-on-dark.svg` | Dark backgrounds |
| Stacked | `crest-stacked.svg`, `-on-dark` | Square spaces: splash screens, profile images |
| The c | `crest-c.svg` | The symbol on its own, any size from 16 px |
| The c, one colour | `crest-c-navy.svg`, `-teal`, `-black`, `-white` | Single-colour printing, embossing, overlays |
| The c on a tile | `crest-c-tile-white.svg`, `-tile-navy`, `-tile-teal-mono` | Avatars and badges |
| App icon | `crest-app-icon.svg`, `-square`, `-maskable` | Home screens and stores |
| One-colour wordmark | `crest-wordmark-navy-mono.svg`, `-black`, `-white` | When only one colour is possible |

Don't put the c beside a typed "crest": that spells the name twice. The stacked lockup (the c above
"crest") is the one exception.

## 2. Clear space and minimum size
Keep clear space on every side equal to the height of the r in the wordmark. The wordmark needs at least
120 px of width; the c alone holds up down to 16 px (it is the favicon).

## 3. Colour
The c keeps the artwork's blues. Text and one-colour versions use:

| Name | HEX | Use |
|---|---|---|
| Deep water | #043F68 | "rest" in the primary wordmark, the navy one-colour c (the wave's darkest blue) |
| Ink | #0F2A35 | "rest" next to app UI (`--ink` light) |
| Foam | #E6F1F5 | "rest" on dark (`--ink` dark) |
| Crest teal | #0E7490 | The teal one-colour c and tile (`--primary` light) |

## 4. Typography
"rest" is Lora Bold, converted to outlines, so the wordmark never depends on an installed font. Lora is
under the SIL Open Font License, which allows logo use.

## 5. Don'ts
Don't stretch, squash, rotate or recolour the c. Don't add shadows, outlines or effects. Don't move the c
off the baseline or change its size against "rest" (use the 560 or 640 versions instead). Don't type the
wordmark out in a font: use the files. Don't put the full-colour c on a busy photo; use a one-colour
version or a tile.

## 6. Files
- `svg/`: all masters, built by `source/wave_kit.py` (`python3 source/wave_kit.py`).
- `web/`: `favicon.ico`, `favicon.svg`, PNG icons (16, 32, 48, 180, 192, 512, maskable), `site.webmanifest`
  and `head-snippet.html`. The app does not use these yet; its icons live in `src/client/public/icons/`.
- `board/slides/`: the presentation board as PNG.
- `source/`: the artwork, its traces and the build.
  - `wave-c.svg` (colour) and `wave-c-mono.svg` (one colour, foam knocked out) are vtracer traces of
    `wave-c.png` cropped to the artwork (`magick wave-c.png -crop 795x818+233+180 +repage -bordercolor
    none -border 8`) with its alpha made fully on or off (`-channel A -threshold 50%`), via `trace.py`
    (`uv run --no-project --with vtracer python trace.py <png> <svg> color 6 20 14`). `rows.json` records
    the c's extent per pixel row, which sets the spacing to the r.
  - `rest.json` and `crest_word.json` are Lora Bold outlines from `rest_glyphs.py`
    (`uv run --no-project --with fonttools python rest_glyphs.py <Lora[wght].ttf> rest`).
  - `web/` comes from the logo-design skill's `export_variants.py svg/crest-c.svg --web-icons`, with
    `icon-192`, `icon-512` and `apple-touch-icon` rendered from `crest-app-icon-square.svg` and
    `maskable-512` from `crest-app-icon-maskable.svg`; the board from `presentation_board.py
    source/board-spec.json --png-dir board/slides`.

The c is an illustration (many colours and fine foam), so it carries more detail than a typical logo;
that is a deliberate choice. Trademark clearance has not been checked; do a professional search before
any public launch.
