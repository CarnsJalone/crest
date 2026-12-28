# Designs

Design files for the crest app, made in [FigCraft](https://flathub.org/apps/ai.storyteller.figcraft).
Open `crest.figcraft` in the app. Keep every design file in this folder so it stays in git.
The logo kit (SVG masters, web icons, presentation board, build scripts and usage guide) is in
[`logo/`](logo/GUIDELINES.md).

## What's in `crest.figcraft`

Every design is a light and dark pair: light on the left, dark beside it.

| Page | Holds |
| --- | --- |
| Cover | The title frame, with the wordmark. |
| Foundations | The colour tokens and the type scale. |
| Components | One empty section per component in `src/client/src/app/shared/ui/`, and `layout/sidebar`: the menu, its rows, the phone header, bottom nav and sheet, and the menu icons. `layout/settings` is the kit for every settings and integrations page: page header, tabs, sections, rows, buttons, fields, pop-ups, item rows, steps and the map's nodes, with its rules written beside it. `layout/reports` holds the parts for Reports (tabs, bar, heat day, choice and history rows) and its rules. |
| Mobile | A 393×852 light and dark pair per screen, the phone menu included. Settings pages are drawn at their full scroll height. |
| Core Loop | The three ways in from Home (a wave swelling, about to capsize, calm waters) as flows: one card per step holding its light and dark pair, joined by labelled arrows. Phone (393×852) on top, desktop (1440×1024, cards named `Desktop: …`) below. Its parts are in `layout/core-loop` on Components. |
| Desktop | A 1440×1024 light and dark pair per screen, the menu states included (the short-window one is 580 high; a page with more to show is taller). Below the menu states: every settings, integrations and Shape page, one frame holding the small pop-ups, then sign-in, first account and not found. |
| Logo | The logo: the wave c and the crest wordmark (components), their variations, the dark versions, app icons and usage. |
| Scratch | Room to try things. Holds the two Account layouts that were not chosen (options B and C). |

**Colour** is one variable collection, `Theme`, with `Light` and `Dark` modes. Its `color/*`
variables match `src/client/src/styles/tokens.css` one for one (a variable's description names its
token). Fill layers with these variables, never raw hex, just as the app styles only with the
semantic utilities. A dark twin is a copy of the light frame with its `Theme` mode set to Dark. Logo art is the exception: on dark use foam lettering and the white one-colour wave, and hide the black versions. When a token
changes, change it in both places: `tokens.css` is the source of truth.

**Type** uses six text styles: Display, Title and Heading set in Lora; Body, Label and Caption set
in Inter. These are the app's two fonts. Until they're installed, FigCraft draws a stand-in. Get them
from Text › Missing fonts.

## Working with an agent

To let Claude Code work on the designs, add FigCraft's MCP server (Flatpak install), run from the repo root:

```sh
claude mcp add figcraft -- flatpak run --command=figcraft-cli ai.storyteller.figcraft mcp \
  --automation-read-root "$PWD" --automation-write-root "$PWD"
```

It needs both roots, and the Flatpak sandbox can only see your Documents, Pictures and Downloads
folders, so the repo has to sit inside one of those. For it to work in the open FigCraft window, turn on
Preferences › AI agents and start the app with the same folders (the preferences have no field for them):

```sh
flatpak run ai.storyteller.figcraft --automation-read-root "$PWD" --automation-write-root "$PWD" \
  "$PWD/.design/crest.figcraft"
```

Never put personal data in a design: no real names, journal lines or anything from the personal
config. Write example text from scratch.
