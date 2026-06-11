# Next session — prompt

Copy-paste the prompt below into a fresh session with this folder connected.

---

Read ARCHITECTURE.md fully, especially the **Status** section (§12), before writing any code. This is a layered TypeScript/Vite app: pure core (geometry/data, DOM-free, unit-tested), generate (registries), render (pure Scene→SVG string), ui (the ONLY DOM code, in `src/ui/`). Run `npm test` and `npx tsc --noEmit` before and after changes; keep both clean. All new capability must be: registered through the existing registries, carried in the parametric save format (`src/io/scene-file.ts` — extend `LayerState` + `mergeLayer` with defaults so old saves still load), exposed through schema-generated controls where possible, and unit-tested in `tests/`. Put power-user controls behind the existing Advanced toggle.

Implement, in this order:

1. **Geometric clip/trim edge modes** (§5.2 — the other half of "good with ends"). Today `edge-handling.ts` only includes/excludes whole boundary cells by centre test. Add real geometric handling so shapes at the boundary of the canvas are clipped: extend `EdgeMode` with `"clip"` (shape geometry is cut at the bounds rectangle) and `"trim"` (shapes that would cross the edge are dropped only if they actually intersect it, not by centre test). Clipping a `Path` against a rect needs a core polygon/bezier clipping step — flattening cubics to polylines for the clip is acceptable for placements (document the tolerance), but keep the implementation in pure core (`core/placement/edge-handling.ts` or a new `core/clip.ts`) with thorough tests (shapes fully inside untouched; straddling shapes clipped to the boundary; fully outside dropped; closed paths stay closed). Wire the new modes into all three tessellations' `edgeMode` selects.

2. **Offset/brick tiling** (§5.2). A new `PlacementStrategy` in `core/placement/tessellation/brick.ts`: rectangular cells where alternate rows shift by a configurable fraction (default ½ — classic brick). Params: cell width/height, row offset fraction, edge handling, rotation, scale. Register it, add it to the UI mode list and save format, test the lattice geometry (offsets, spacing, edge modes). Keep the door open for Penrose/Truchet later by not special-casing anything.

3. **SVG shape import** (§4.3). `io/svg-import.ts`: parse an SVG file's path data into a `Shape` (multiple sub-paths supported; map M/L/C/Q/Z; A may be approximated with cubics; ignore styling — fills/strokes come from the layer). Pure parsing (string → Shape) lives in `io/` and is unit-tested with real path-data fixtures; only the file-reading goes in `ui/`. Imported shapes join the per-layer shape picker (extend `ShapeName`/`LayerState` so a layer can reference an imported shape; imported shapes must serialize into the scene save so saved scenes are self-contained). Normalise the imported geometry: centre its bounding box on the anchor and scale to a sensible default size, so it behaves like the built-ins, fit-to-grid included.

4. **More built-in shapes**. At minimum a petal (the SpotNShape/Petal Grid heritage shape — a pointed-oval/leaf built from two mirrored cubics) and a star (n-points, inner/outer radius via the existing `polygonShape` pattern). Add them to `SHAPE_NAMES`, the shape picker, `makeShape`, and the save format's sanitizer list. Test vertex/geometry properties.

After each numbered item: run the full test suite + typecheck, and update ARCHITECTURE.md §12 (move the item from "Not yet built" into the built list, with a one-line description of the design decisions taken). Use `npx vite build --emptyOutDir false` if `dist/` can't be emptied in a sandbox. If vitest fails with a missing rolldown native binding on Linux, run: `npm i --no-save @rolldown/binding-linux-arm64-gnu@$(node -p "require('rolldown/package.json').version")`.

---

## Context the prompt assumes (for the human)

- The "quick tidy" (Advanced toggle, Design/Scene/File grouping, presets) is done; the full UX restructure is deferred until after these features land.
- After this session, the remaining roadmap items are: per-layer path references (along-path following another layer's path), Canvas live-preview renderer, animation, fabrication export polish, custom shape editor, Penrose/Truchet/wallpaper tilings — and then the real UX pass (workflow steps + guide).
