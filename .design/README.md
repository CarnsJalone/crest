# Designs

Design files for the crest app, made in [FigCraft](https://flathub.org/apps/ai.storyteller.figcraft).
Open `crest.figcraft` in the app. Keep every design file in this folder so it stays in git.
The logo kit (SVG masters, web icons, presentation board, build scripts and usage guide) is in
[`logo/`](logo/GUIDELINES.md).

## What's in `crest.figcraft`

| Page | Holds |
| --- | --- |
| Cover | The title frame, with the wordmark. |
| Foundations | The colour tokens (light and dark) and the type scale. |
| Components | One empty section per component in `src/client/src/app/shared/ui/`. |
| Mobile | A 393×852 frame per screen, a light row and a dark row. |
| Desktop | A 1440×1024 frame per screen, a light row and a dark row. |
| Logo | The logo: the wave c and the crest wordmark (components), their variations, the dark versions, app icons and usage. |
| Scratch | Room to try things. |

**Colour** is one variable collection, `Theme`, with `Light` and `Dark` modes. Its `color/*`
variables match `src/client/src/styles/tokens.css` one for one (a variable's description names its
token). Fill layers with these variables, never raw hex, just as the app styles only with the
semantic utilities. To preview a frame in the other theme, change its `Theme` mode. When a token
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
folders, so the repo has to sit inside one of those. For it to work in the open FigCraft window,
turn on Preferences › AI agents and keep the app's agent folders inside the repo.

Never put personal data in a design: no real names, journal lines or anything from the personal
config. Write example text from scratch.
