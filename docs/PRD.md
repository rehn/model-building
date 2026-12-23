# House model builder PRD

A browser tool where you describe a house with parameters (size, floors, roof, windows, doors, extensions) and download its exterior as a single watertight STL, ready to slice and 3D print at a chosen scale.

Decisions are logged in [DECISIONS.md](DECISIONS.md). When a decision changes a requirement, this file is updated in the same change.

## Overview

The parametric house model and its editor already exist in building-creator-fs25, built for Farming Simulator. That model is a render mesh: hundreds of overlapping boxes and panels with textures, an interior and game objects. An STL for printing needs the opposite: one closed solid, no inside, no colour, and every detail thick enough to survive at 1:87 on an FDM printer. This project keeps the house model and replaces everything downstream of it.

## Goals and non-goals

The MVP is done when a typical Swedish 1½-storey house with a gable roof, an L-shaped extension and 10 windows exports as one manifold STL that slices without repair in PrusaSlicer and Cura.

**Goals**

- Model a house exterior from parameters in minutes, with a live 3D preview.
- Export one watertight, manifold binary STL in millimetres, at 1:87 by default.
- Keep every feature printable at that scale (minimum wall and detail thickness).
- Split the house into parts that print without support: the body standing, each roof face lying flat.
- Light the house from inside: a hollow body, open at the base, with windows as real openings.
- Give facades and roof a surface texture (boards, logs, tiles, sheet metal) modelled as relief, so it shows on the print.
- Save houses to your account and reopen them later.

**Non-goals**

- Interiors, rooms, furniture, floors between storeys.
- Colours and image textures (STL has none); surface textures are modelled as relief instead.
- Game export (i3d, mods) and game objects.
- Free-form modelling (sculpting, arbitrary meshes). The house is always parametric.
- Generating houses from photos or OpenStreetMap in the MVP (possible later, both exist in building-creator-fs25).

## What we take from building-creator-fs25

We copy its parameter model, layout rules and Go backend into this repo, but not its geometry code. Its core (`frontend/src/editor/model.mjs`, about 3,400 lines) builds a render mesh with `poly()` and `box()` calls per material; walls, trim and roof overlap instead of joining, which is fine for a game and fatal for a slicer.

| Area | In building-creator-fs25 | In this project |
| --- | --- | --- |
| Settings | `DEFAULTS` + `SCHEMA`: width, depth, floors, per-floor heights, `halfStorey`, `kneeWall`, `foundation` | Take: same names and ranges, so presets can be copied |
| Roof | `roofType` gable, hip, flat (with `roofTilt` for a lean-to), `ridge` direction, `roofPitch`, `overhang`, chimney | Take all four types; chimney as a solid block |
| Dormers and porches | `DTYPES` frontespis, gable, shed; `PORCH_OPTIONS` canopy or porch with posts | Take; posts get a minimum thickness |
| Extensions | `p.wings`, up to 4 (L, T, U, Z); `layout.mjs wingsOf()` decides valley, eave, gable annex or flat | Take the rules; build each wing as a solid and union it |
| Openings | Windows and doors in wall coordinates (s along, t up, d out); styles in `openings.mjs` | Take the coordinates; draw openings as recesses with frames, not holes |
| Input format | `sanitize()` accepts a short "recipe" (`winFront: 2`, `doorWall`...) and expands it | Take: it makes presets and tests short, and houses saved before windows were objects open as they were |
| Architecture | Pure core with no DOM, tested with `node --test`; one module per building kind; three.js preview | Take the same split, and copy the Go API (accounts, invites, projects in SQLite or Postgres) |
| Export | `buildObj()` writes OBJ from the render mesh | Replace with a CSG solid and binary STL |
| Leave out | Interior, game objects, textures, i3d, mods, photo and OSM generators | — |

The useful lesson is the split: a pure model that turns settings into geometry, and an editor that only edits settings. It made 170+ Node test files possible without a browser, and the same holds here.

## Users and use cases

The first user is a model railway hobbyist with an FDM printer who wants recognisable, lit buildings for the layout, and also prints houses as ornaments.

1. **Lit model railway building.** Pick a preset, set 1:87 (H0), adjust size and windows to match a photo, choose a hollow body, export, print, glue clear sheet behind the windows and put an LED inside.
2. **Ornament.** The same house with a solid body and recessed windows, printed and painted.
3. **Own home as a gift or keepsake.** Enter the real measurements in metres, add the extension and porch, print at 1:87 or a custom scale.
4. **Architectural massing study.** Compare roof shapes or extensions quickly; detail turned down, export each variant.
5. **Printing in parts.** Export the roof separately from the body so the house prints without supports and can be painted before assembly.

## Functional requirements

Must-haves are marked MVP; the rest follow in later milestones.

| ID | Requirement | Priority |
| --- | --- | --- |
| F1 | Footprint: width and depth in metres (2.5 to 60 m), rectangular main body | MVP |
| F2 | Storeys: 1 to 3 full floors with own heights, optional half storey with knee wall | MVP |
| F3 | Foundation/plinth height (0 to 1.2 m), stepped out from the wall | MVP |
| F4 | Roof: gable, hip, flat or lean-to (a flat roof tilted up to 30°, rising towards a chosen wall); pitch 5 to 60°, ridge direction, overhang 0 to 1.2 m with a printable eave thickness | MVP |
| F5 | Chimney: place along the ridge, width and height above the roof; a part of its own (to paint), printed on its cap, its foot shaped to the roof it is glued to | MVP |
| F6 | Windows and doors are objects of their own (building-creator-fs25's `windows` list), each with its wall (the house's or an extension's), floor, place along the wall, width, height, sill and panes; as many doors as wanted, on the ground floor; gable windows in a half storey where they fit under the roof. One that doesn't fit (behind an extension, over another, on a floor the wall hasn't got) is left out and says why. A house saved with window counts per wall (the recipe fields) gets them as objects where they used to be spread | MVP |
| F20 | The structure tree: the house, its floors, their walls and on each wall its windows, doors and extensions (an extension with its own floors and walls), as building-creator-fs25's; choose one to change it below the tree, add a window, door or extension on a wall, duplicate and remove; a warning sign on what is left out. The chosen window, door or extension is shown in the 3D view, and clicking one there chooses it in the tree | MVP |
| F23 | Moving windows, doors and extensions by dragging them in the tree; keyboard shortcuts | Later |
| F7 | Windows and doors are inserts printed apart, to paint or print in another colour, one STL per kind and size with how many to print in its name. A window insert (frame, sill, glazing bars) prints on its front, a door insert (frame and leaf) on its back. The wall has an opening the size of the insert plus a fit (default 0.2 mm each side, a printer setting): a recess in a solid body, a hole in a hollow one with a rebate inside each window for a clear sheet | MVP |
| F8 | Extensions: up to 4 wings on the house's walls (L, T, U, Z), each with its wall, place, width, depth, floors and pitch, and windows and doors on its end and sides (F6); its roof meets the house's in a valley, runs up under the eaves when lower, is an annex under a gable, or flat under a flat roof (building-creator-fs25's `wingsOf()` rules); each roof face a flat part | MVP |
| F22 | Wings on wings, a half storey in a wing, and floor heights of its own | Later |
| F9 | Presets: at least 4 (villa 1½-plan, red farmhouse, bungalow with hip roof, garage) | MVP |
| F10 | Live 3D preview with orbit, and a print-scale size readout in mm | MVP |
| F11 | Export binary STL in mm at 1:87 (H0) by default, or a custom scale | MVP |
| F12 | Invite-only accounts as in building-creator-fs25; houses saved per account as one JSON document each, autosaved about a second after each change; JSON file import and export | MVP |
| F13 | Dormers (frontespis, gable, shed) as building-creator-fs25's `dormers` (type, slope, place, width, wall height, setback, and their windows by count, width and height), on a gable or hip roof's long slopes; built into the body, which still prints standing, their roofs flat parts like a wing's, with the house's cladding and covering in relief; in a hollow body their walls stand on the ground inside the house, open to it behind, and the roof is open under them. One that doesn't fit is left out and says why | MVP |
| F24 | Porches or canopies with posts at a door, each a part of its own | Later |
| F14 | Surface textures in relief on facades and roof (see Surface textures below): the facades in M5's first step, the roofs in its second | MVP |
| F15 | Export in parts that print without support: the body (walls, plinth, attic) standing, and one slab per roof face (2 for gable, 4 for hip) lying on its underside, outside up; the whole house in one piece as an option | MVP |
| F19 | Build plate size (x × y mm) chosen in the settings, default 220 × 220; a part larger than the plate is warned about | MVP |
| F21 | Breakaway supports in the window and door holes of a hollow body: thin ribs (0.8 mm, about 4 mm apart) standing on each hole's foot and stopping one layer (0.2 mm) under its top; on by default, a printer setting | MVP |
| F16 | Body solid (ornament) or hollow (lighting). Hollow: a shell of a chosen wall thickness in print mm (default 2.0, at least 1.2 so light does not shine through the wall), open at the base and at the top so an LED fits inside and cables run out through the base; the roof rests on the wall tops | MVP |
| F17 | 3MF export (one file, several parts) | Later |
| F18 | Shareable link to a house | Later |

### Surface textures

Facades and roof get a texture built as relief in the solid, so it shows on the print without paint. Relief depth is set in print millimetres, not scaled from reality: a real 2 cm board joint is 0.23 mm at 1:87, too shallow to see, so the default depth is exaggerated to 0.4 mm.

| Surface | Texture | Real size | At 1:87 | Printable on FDM (0.4 mm nozzle) |
| --- | --- | --- | --- | --- |
| Facade | Horizontal boards | 0.2 m boards | 2.3 mm | Yes |
| Facade | Board and batten (lockpanel) | 0.2 m boards, 0.06 m battens | 2.3 mm, 0.7 mm battens | Yes |
| Facade | Vertical boards | 0.2 m boards | 2.3 mm | Yes |
| Facade | Log wall | 0.2 m logs | 2.3 mm | Yes |
| Facade | Brick | 250 × 65 mm, 10 mm joints | 2.9 × 0.75 mm, 0.11 mm joints | Marginal: joints widened to 0.4 mm |
| Facade, roof | Corrugated sheet metal | 76 mm pitch | 0.87 mm | Marginal: about two nozzle widths |
| Facade | Plaster | Fine grain | Under 0.1 mm | Printed smooth |
| Roof | Concrete tiles | 0.33 m courses | 3.8 mm | Yes, as stepped courses |
| Roof | Standing seam metal | Seams every 0.5 m | 5.7 mm | Yes |
| Roof | Swedish sheet metal (falsad plåt) | Seams every 0.6 m, cross joints | 6.9 mm | Yes |
| Roof | Plain | — | — | Smooth |

- A texture is set for the whole facade, split into a lower and an upper part if wanted (as `wallSplit` in building-creator-fs25, at the top of the ground floor or at a height, with a smooth drip board between), and can be overridden per wall and per extension. Settings as building-creator-fs25's (`wallCladding`, `wallSplit`, `splitHeight`, `lowerCladding`, `panelSpacing`, `battenWidth`, `wallStyles`, and the same on an extension), plus brick and the relief depth. A house without a cladding is plastered (smooth).
- The relief is cut into the wall: the wall's face is the top of the relief, and a hollow wall is thicker by the relief's depth, so it is still the shell's thickness in the grooves.
- Texture size is adjustable (board width, batten width, tile course), with the ranges from building-creator-fs25 (`panelSpacing`, `battenWidth`).
- Relief depth 0.2 to 1.0 mm in print, default 0.4 mm. Grooves and ridges narrower than 0.4 mm are widened or left out, with a warning that names the texture.
- Window and door openings cut through the relief; the inserts' frames sit on top of it, and the relief stops under their flanges. Corners get a smooth corner board (at least 0.1 m, and the relief's depth and 0.8 mm in print), so relief from two walls never meets. The relief also stops a little over the plinth, a little under the roof's underside, and where an extension stands against a wall (with its roof's overhang).
- Roof relief is on the upper side only; tile courses run along the eave and step down the slope, seams and waves run down the slope, and the eave, verge, ridge and hip edges stay smooth (at least 0.1 m, and the relief's depth and 0.8 mm in print), as do where an extension's roof meets the house's and round the chimney. The covering is building-creator-fs25's `roofMaterial` (tiles, metal, seamed, corrugated, plain), the house's or an extension's own; a flat roof or lean-to is never tiled. A roof without a covering is plain.
- The preview shows the same relief geometry as the export.

## Non-functional requirements

The export must be a valid solid every time; a nice preview with a broken STL is a failed release.

- **Manifold.** Every exported mesh is closed, 2-manifold, consistently wound (outward normals), with no self-intersections and no zero-area triangles. Checked in tests for every preset and for randomised settings.
- **One body.** Walls, roof, wings, chimney and frames are unioned into one solid (or one per part when exporting in parts).
- **Printable on FDM.** Minimum feature sizes for a 0.4 mm nozzle: 0.8 mm for walls and roof edges, 0.4 mm for relief. Settings that fall under it at the chosen scale are thickened, or dropped with a visible warning (e.g. glazing bars at 1:200).
- **No supports.** Every part stands or lies on z = 0 on a whole flat face, with no overhang that needs support: the body stands on its footprint, roof faces lie on their undersides; window and door inserts lie on their front or back.
- **Units.** STL in millimetres, z up, origin at the footprint's centre.
- **Size.** Under 20 MB for the largest house at 1:87; under 2 s to regenerate the solid after a change on a mid-range laptop (5 s with relief textures).
- **Client-side.** The editor and the export run in the browser, the building of the solid in a Web Worker so the editor stays responsive while a large house is built; the Go API stores accounts and houses, so editing and exporting need no round trip.
- **Deterministic.** The same JSON always gives the same STL, byte for byte, so tests can compare against golden files.

## Architecture

A Next.js app with a Go API for accounts and storage, as in building-creator-fs25, and a pure core that turns settings into one manifold solid. The preview draws the same solid that is exported, so what you see is what prints.

```mermaid
flowchart LR
  editor["Editor (browser)<br/>settings panel, presets,<br/>three.js preview"] --> settings["House settings (JSON)<br/>sanitize() expands recipes,<br/>autosaved to the Go API"]
  settings --> layout["Layout<br/>walls, wings, roof planes,<br/>openings in wall coords"]
  layout --> solid["Solid builder (CSG)<br/>manifold-3d: union bodies,<br/>subtract window recesses"]
  solid --> check["Print check<br/>min. feature at scale:<br/>thicken or warn"]
  check --> export["Export<br/>binary STL in mm, one per part<br/>(later: 3MF)"]
  solid -. "same mesh drawn in the preview" .-> editor
```

Everything right of the editor is plain JavaScript modules with no DOM, tested with `node --test`, as in building-creator-fs25.

Relief textures are made per wall and roof plane in that plane's own 2D coordinates, as the openings are, and unioned onto the plain solid as a thin relief layer. Window and door recesses are subtracted afterwards, so they cut through the relief.

| Choice | Proposal | Why |
| --- | --- | --- |
| Booleans | [manifold-3d](https://github.com/elalish/manifold) (WASM, runs in browser and Node) | Guarantees manifold output from union and difference, which is the main risk |
| Preview | three.js | Already known from building-creator-fs25 |
| App shell | Next.js (App Router), TypeScript for the UI, `.mjs` for the core | Same stack as building-creator-fs25; `/api/*` proxied to the Go API |
| STL writer | Own, about 50 lines (binary STL) | Simple format, no dependency |
| Storage | Go API copied from building-creator-fs25: accounts, invites, one JSON document per house (SQLite or Postgres) | Already built and tested there |
| Tests | `node --test`: manifold check per preset, golden STL hashes, fuzzed settings | Catches broken solids before a print does |

## Milestones

Each milestone ends with something you can print; the order puts the riskiest part, a reliably manifold solid, first.

1. **M1 Solid box with a roof.** Core module with settings and `sanitize()`, main body, plinth, gable and hip roof, binary STL export, manifold tests. No UI: a command line writes the STL from a JSON file. Print one at 1:87.
2. **M1b Print in parts.** Body and roof faces as separate parts laid out for printing without support, one-piece export as an option, build plate check.
3. **M2 Editor.** Settings panel (including the build plate size), three.js preview, presets, the Go API copied from building-creator-fs25 (accounts, invites, saved houses), autosave.
4. **M3 Openings and lighting.** Hollow body option; windows and doors as recesses in a solid body and as through-holes with a glazing rebate in a hollow one; auto-spread; minimum-feature checks with warnings. Test print one lit house.
5. **M4 Extensions.** In two steps: flat and lean-to roofs and the chimney; then wings with valley and eave joins.
6. **M5 Surface textures.** Relief on facades and roof, lower/upper split, per-wall override, test prints of each texture at 1:87.
7. **M6 Detail.** In three pull requests: dormers (F13), then porches and canopies (F24, each a part of its own), then 3MF (F17).
