# Decisions

Every product and technical decision, newest first. A decision that changes a requirement also updates [PRD.md](PRD.md) in the same change.

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-12 | Wings stand on the house only (not on other wings), without a half storey and with the house's floor heights; windows on a wing's end and sides by count per floor. The rest of building-creator-fs25's wing settings later (F22) | Covers L, T, U and Z houses now; nesting and sections add much for little |
| 2026-12-12 | A valley wing's roof reaches to the house's ridge inside the house's walls and is clipped there; the roofs are joined by CSG and each face cut out as a flat part | The valleys come out of the union exactly, and every part still lies flat |
| 2026-12-12 | A wing's walls, plinth and roof sit 5 mm (0.06 mm at 1:87) lower than the house's at the same height | Two faces in one plane can leave flat triangles or edges an STL can't close |
| 2026-12-12 | The export checks every STL for open edges and warns which part to let the slicer repair | In rare meetings of faces (about 3 in 7,650 files of ordinary houses in testing) a corner is still pinched; better said than silently broken |
| 2026-12-12 | M4 is done in two pull requests: flat and lean-to roofs and the chimney first, then the wings | The wings are the largest and riskiest part; smaller steps are easier to review and test print |
| 2026-12-12 | The chimney is a part of its own, printed upside down on its cap, its foot shaped to the roof where it stands, glued on; no hole in the roof | To paint it apart like the windows; no support, and it fits any roof type |
| 2026-12-12 | Flat and lean-to roofs as building-creator-fs25: roofType flat, roofTilt 0 to 30°, tiltHigh the wall it rises towards; 30 cm thick when flat, 14 cm when leaning | Same settings, so its houses can be copied |
| 2026-12-12 | Breakaway supports only in the holes of a hollow body (ribs 0.8 mm thick, about 4 mm apart, 0.2 mm under the hole's top), on by default, a printer setting; recesses in a solid body and the glazing rebates get none | A hole's top is a bridge as wide as the window (up to 27 mm for a garage door at 1:87); a recess's top reaches 1.7 mm in and is held on three sides, a rebate's 0.8 mm |
| 2026-12-12 | In a hollow body the door is a hole through the wall like the windows; its insert's solid leaf closes it. Replaces the recessed door of a hollow body | The insert keeps the light in; a hole lets it sit as deep as the wall |
| 2026-12-12 | Windows and doors are always inserts printed apart (frame, sill and glazing bars; door frame and leaf), one STL per kind and size with the count in its name; the wall only has an opening for them. Replaces frames and sills on the wall | To paint them or print them in another colour |
| 2026-12-12 | The fit between an insert and its opening is a printer setting, default 0.2 mm on each side; the insert's frame reaches past the gap | Printers differ in how tight a fit they print |
| 2026-12-12 | A window insert prints on its front (glazing bars on the plate, so they need no bridging), with the sill in the same plane as the frame; a door insert prints on its back, the leaf set behind the frame | No support, and a clean face where it is seen |
| 2026-12-12 | Windows and the door come from building-creator-fs25's recipe fields (windows per wall and floor, size, sill, panes; one door with wall, place and size), spread along the walls by its `genRow` logic; single windows can't be moved by hand yet (F20) | Gets lit, printable houses soon; the opening list underneath can take hand-placed windows later |
| 2026-12-12 | In a hollow body windows go through the wall with a 0.8 mm rebate inside for a clear sheet; the door stays a recess | A door hole would let light out where no window is |
| 2026-12-12 | Frames, sills and glazing bars stand out at least 0.4 mm; glazing bars thinner than 0.4 mm at the chosen scale are left out, with a warning | What a 0.4 mm nozzle prints |
| 2026-12-12 | From building-creator-fs25's Go API only accounts with password, invites, sessions and saved houses (`/api/houses`) were copied; Google sign-in, sign-in through fs25map-creator, API tokens and folders were left out | Less to keep up; each can be copied over later when needed |
| 2026-12-12 | The printer settings (build plate, scale) belong to the user, not to a house, and are saved in the account (`/api/settings`) | One printer for all houses |
| 2026-12-12 | Main use: lit model railway buildings at 1:87; also ornaments | Sets what the body and the windows must do |
| 2026-12-12 | The body is a setting per house: solid (ornament, windows as recesses) or hollow (lighting, windows as through-holes with a glazing rebate); built in M3 with the openings, not M6 | Lighting needs both a hollow body and real window openings, so they are built together |
| 2026-12-12 | A hollow body is open at the base and at the top, with walls at least 1.2 mm (default 2.0 mm) in print | Open base: room for an LED and cables out through the layout; open top: no inside ceiling that would need support; thick enough walls keep the light in the windows |
| 2026-12-12 | The house is exported as parts that print without support, built now (M1b) before the editor: the body standing, and the roof as flat slabs, one per face (2 for gable, 4 for hip), lying outside up | The eaves are the only overhang; flat roof faces need no support and print their top (and later its texture) best. Doing it now means openings, extensions and textures are built for parts from the start |
| 2026-12-12 | Export in one piece stays as an option | For resin, or when gluing is not wanted |
| 2026-12-12 | The build plate size is a setting (default 220 x 220 mm; `--bed` on the command line until the editor exists); parts larger than the plate are warned about, not split | Printers differ; splitting a large body is left until it is needed |
| 2026-12-12 | M1 exports from the command line (`npm run stl -- house.json`) instead of a JSON textarea page | A page needs the web app, which M2 sets up anyway; the command line gives the same printable STL now |
| 2026-12-12 | manifold-3d pinned to 3.5.5, not 4.0.0 | 4.0.0 was three days old; take a release that has been out a while and upgrade on purpose |
| 2026-12-12 | Facades and roof get surface textures (boards, logs, brick, tiles, sheet metal) modelled as relief, so they show on the print; milestone M5 | Wanted on the printed model; STL carries no colour or image textures |
| 2026-12-12 | The solid is built in the browser with manifold-3d (WASM); the Go API only stores accounts and houses | Instant preview, preview and export are the same mesh, no mature CSG library in Go. The server can run the same core in Node later if other programs need STL from the API |
| 2026-12-12 | Accounts and a Go API, as in building-creator-fs25 | Houses saved per account |
| 2026-12-12 | Code from building-creator-fs25 is copied into this repo, not shared as a package | Keeps the two projects independent |
| 2026-12-12 | Default scale 1:87 (H0), custom scale possible | Main use is model railway scale |
| 2026-12-12 | FDM printer, 0.4 mm nozzle, sets the minimum feature sizes | The printer type in use |
| 2026-12-12 | The STL is for 3D printing | Sets the requirements: one manifold solid, printable details |
