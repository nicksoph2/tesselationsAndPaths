# Pattern Maker — Architecture & Plan

_Draft v0.1 — a working document to refine before writing code._

## 1. What we're building

A program for making patterns. Two core operations:

1. **Create curved paths** — first-class curves, not an afterthought.
2. **Place objects** either **along a path** or **at points that tessellate the plane**.

Primary output is **SVG vector**. Primary way of working is **parametric/generative**: you set parameters (counts, spacing, curve definitions, tessellation type) and the pattern regenerates. The whole thing must be **expandable**, because the full feature set isn't known yet — new curve types, new shapes, new placement rules, and new tessellations should all be addable without rewriting the core.

Built in **TypeScript** with a small **Vite** build. TypeScript is chosen specifically because the recurring bug source in the earlier attempts was transform/coordinate math sprawling and mismatching — types make that class of error visible at compile time.

## 2. Lessons carried from the three prior attempts

This design is a direct response to what those programs taught us.

**From SpotNShape — keep the data model.** Its strongest idea was separating data into independent, serializable kinds: _point sets_ (where), _shapes_ (what), and _shape groups_ (composition). That separation is what makes a system extensible, and we keep it. Its gap was no curved path and no "place along a path" operation — we close that here.

**From mobilefibber — keep the generator registry, drop the DOM coupling.** Its `pattern-factory` / `base-pattern` design (pluggable pattern types: fibonacci, spiral, fermat, petal, radial) is the right shape for parametric generation. But patterns reached straight into the DOM, which produced parallel implementations and `.backup` / `app 2.js` / `untitled folder` sprawl. The fix: **generators are pure functions that emit data; nothing in the core touches the DOM.**

**From Petal Grid — keep the edge handling.** Its real achievement ("good with ends") was cleanly handling shapes at the boundary of a tessellation — clipping or trimming partial cells at the edge. We make boundary handling an explicit, named step rather than something bolted on per-pattern.

**Designed-out problems:** (a) DOM coupling — solved by a pure core; (b) transform/coordinate sprawl — solved by one small, tested transform module that everything routes through; (c) no curve primitive — solved by making `Path` a core type.

## 3. Layered architecture

Strict one-directional dependency: each layer knows only about the layer below it. **The core never imports the renderer or the UI.**

```
┌─────────────────────────────────────────────┐
│  UI layer        controls, canvas, events     │  (DOM lives ONLY here)
├─────────────────────────────────────────────┤
│  Render layer    Scene → SVG / Canvas         │  (reads core data, draws)
├─────────────────────────────────────────────┤
│  Generate layer  parametric pattern builders  │  (registry of generators)
├─────────────────────────────────────────────┤
│  Core            geometry, data model, math   │  (pure, DOM-free, testable)
└─────────────────────────────────────────────┘
```

Why this matters for expandability: a new feature is almost always "add one entry to a registry in the Generate layer" or "add one shape/placement type in the Core" — never a change that ripples upward into the UI.

## 4. The data model (Core)

Everything is plain serializable data (JSON-friendly), so any state can be saved, loaded, copied, and diffed. Geometry types are immutable value objects; transforms produce new values rather than mutating.

**Units are real-world millimetres** throughout the core, so fabrication output (laser/plotter/CNC) is exact. The SVG export carries a `mm`-based `viewBox`; on-screen zoom is a view concern, not a data concern.

### 4.1 Primitives

```ts
type Vec2 = { x: number; y: number };

// One affine transform type used EVERYWHERE. No ad-hoc rotate/scale math
// scattered through the code — that was a top pain point before.
type Transform = {
  // 2x3 affine matrix [a b c d e f]
  a: number; b: number; c: number; d: number; e: number; f: number;
};
```

### 4.2 Path — the first-class curve

A `Path` is an ordered list of segments. This is the type that was missing before.

```ts
type Segment =
  | { kind: "line"; to: Vec2 }
  | { kind: "cubic"; c1: Vec2; c2: Vec2; to: Vec2 }   // bézier
  | { kind: "quad"; c: Vec2; to: Vec2 }
  | { kind: "arc"; /* radius, flags, to */ };

type Path = {
  id: string;
  start: Vec2;
  segments: Segment[];
  closed: boolean;
};
```

A `Path` answers the questions placement needs:
- `pointAt(t)` — position at parameter t ∈ [0,1] along the whole path
- `tangentAt(t)` — direction at t (so placed shapes can orient to the curve)
- `length()` — total arc length (for even spacing)
- `pointsByCount(n)` / `pointsBySpacing(d)` — sample points along it

These live in a `path-sampler` module. Parametric curve _families_ (spiral, fermat, fibonacci, lissajous…) are **generators** (section 6) that emit a `Path` — they are not special-cased in the core.

### 4.3 Shape — the thing being placed

A shape is geometry defined once in its own local coordinate space, reusable anywhere. (Directly carried from SpotNShape's `userShapes`.) Shapes come from a **small built-in set** (circle, square, petal, etc.) **plus SVG import** — an imported SVG's paths are parsed into `Shape.paths`.

```ts
type Shape = {
  id: string;
  name: string;
  paths: Path[];          // a shape can be multiple sub-paths
  anchor: Vec2;           // the "pen point" used when placing
  source: "builtin" | "imported-svg";
  defaultStyle?: Style;
};
```

### 4.4 PointSet — where shapes go

A `PointSet` is just a list of placements: position + orientation + scale. Crucially, **both** core operations produce a `PointSet`:

```ts
type Placement = { position: Vec2; rotation: number; scale: number; t?: number };
type PointSet = { id: string; placements: Placement[] };
```

- "Place along a path" → a `PointSet` sampled from a `Path`.
- "Tessellate the plane" → a `PointSet` from a tiling.

Because placement is one unified type, every downstream feature (styling, jitter, culling, edge handling) works identically regardless of how the points were generated.

### 4.5 Scene — the whole composition

```ts
type Scene = {
  shapes: Record<string, Shape>;
  layers: Layer[];        // each layer = a generator instance + its params
  viewport: { width: number; height: number; bounds: Rect };
};
```

A `Scene` is the complete saved document. (Carries SpotNShape's `shapeGroups` idea, generalized to layers.)

## 5. The two placement strategies (pluggable)

Placement is the key expandability seam. A `PlacementStrategy` takes parameters and returns a `PointSet`. New ways of placing things = new strategies in a registry.

```ts
interface PlacementStrategy<P> {
  id: string;
  defaultParams: P;
  generate(params: P, ctx: SceneContext): PointSet;
}
```

### 5.1 Along-path placement

Params: `{ pathId, count | spacing, orientToTangent, offset, startT, endT }`. Uses `path-sampler` to walk the path and emit placements, optionally rotating each to the curve's tangent.

### 5.2 Tessellation placement

A tessellation produces lattice points (and, if needed, per-cell orientation) that tile the plane. Each tiling is itself a registered strategy:
- square / rectangular grid
- triangular
- hexagonal (carry Petal Grid's math)
- offset / brick
- (room for: Penrose, Truchet, custom wallpaper groups later)

Params include the cell size, the region/bounds to fill, and **edge handling** (`clip` | `trim` | `include-partial` | `exclude-partial`) — the explicit "good with ends" step.

This is the headline expandability win: "add a new tessellation" means writing one `PlacementStrategy` and registering it. Nothing else changes.

## 6. Parametric generators (Generate layer)

A `Generator` is a named, pure builder that turns parameters into scene data. There are two kinds, both registered in a central registry:

- **Path generators** → emit a `Path` (spiral, harmonograph — N damped pendulums per axis with frequency/extent/phase/damping — fermat, fibonacci, lissajous, superellipse…). This replaces mobilefibber's pattern types, decoupled from rendering.
- **Pattern generators** → combine a placement strategy + a shape + styling into a full `Layer`.

```ts
interface Generator<P> {
  id: string;
  label: string;
  paramsSchema: ParamSchema<P>;   // drives auto-generated UI controls
  generate(params: P, ctx): GeneratorOutput;
}

const registry = new GeneratorRegistry();
registry.register(spiralPathGenerator);
registry.register(hexTessellationGenerator);
// adding a feature = one more register() call
```

`paramsSchema` is important: it declares each parameter's type/range/default so the **UI controls can be generated automatically**. Add a generator and its control panel appears for free — no hand-wiring, which is where mobilefibber's DOM coupling came from.

## 7. Rendering (Render layer)

A pure function `renderScene(scene): SVGElement | string`. It walks layers, expands each `PointSet` × `Shape` into transformed path data, applies styles, and emits SVG. Because it only reads core data:

- SVG export and on-screen preview share one code path (no divergence).
- A Canvas renderer for fast live preview can be added later as a second consumer of the same `Scene` — the core doesn't care.
- One `transform.ts` module composes all matrices; the renderer never invents its own math.

SVG specifics: shapes become `<path>` elements grouped per layer; `Path` segments map directly to SVG path commands (`L`, `C`, `Q`, `A`); the document carries a real `mm`-based `viewBox` so output is resolution-independent.

## 8. Styling & modulation

Style is not a fixed set of values per shape — it's **computed per placement** by composable _drivers_. Each visual property of a placed shape is produced by a driver, and drivers are swappable, so the same property can be controlled three different ways without special-casing.

The modulated properties are at least: `fill`, `scale` (size), `opacity` (transparency), and `rotation`. Each property on a layer points at one driver.

```ts
type StyledProperty<T> = { driver: Driver<T> };

type LayerStyle = {
  fill:     StyledProperty<Color>;
  scale:    StyledProperty<number>;
  opacity:  StyledProperty<number>;
  rotation: StyledProperty<number>;
};

interface Driver<T> {
  kind: string;
  // evaluated once per placement; ctx carries index, position, ordering, bitmaps
  evaluate(placement: Placement, i: number, ctx: ModulationContext): T;
}
```

Three driver kinds at launch (registered like everything else, so more can be added):

**1. Loop / gradient driver (primary).** A loop has an explicit **length in points** (e.g. 40) and stops at **percentages** of the loop (`{ percent, value }`, e.g. 0/20/50/75%); the program converts percentages into point positions and graduates values between stops. The **loop mode** decides what happens across/after the loop: `wrap` — the cycle is *closed*: between the last stop and the end of the loop the value graduates back to the first stop's value, which conceptually sits at point loopLength+1 (the first point of the next cycle, shown that way in the UI); `bounce` — the gradient runs forwards then backwards, ping-pong; `hold` — one pass then stay on the last value. Each property — colour, size, opacity, **stroke width** — has its **own independent loop** with its own length and stops. Orderings (placement order, distance from a chosen point, position along the path) reduce to an integer *rank*, so loops work over any ordering. Easing shapes the graduation between adjacent stops. This is the main creative control.

**Styled continuous lines.** The same loops must work along a single curved line, not just across discrete placements. SVG can't graduate stroke colour/width along one path, so the renderer splits the curve into many small pieces, each rendered as its own sub-path with per-piece stroke colour, width, and opacity — together they read as one continuous line. Each piece acts as a virtual placement (index = piece index, `t` = its midpoint parameter), so the identical driver machinery applies. This is the `StrokedPathLayer` kind, alongside `PlacementLayer`. Two split modes: `arc` (flatten, cut into equal arc-length polylines) and `segment` (one piece per path segment, emitted as TRUE curve commands).

**Smooth curves & head-on joints.** Two constructions in `core/smooth.ts`, both emitting C1-continuous cubics so that with `segment` splitting each drawn piece meets its neighbour precisely head-on — no kinks. (1) `fromPointsHermite` — when the curve comes from a known motion (harmonograph), the EXACT analytic velocity is supplied at every sample; tangents are true everywhere including the first/last drawn points, nothing approximated. (2) `fromPointsSmooth` — Catmull-Rom for curves that exist only as sampled points; tangents are finite-difference estimates over a 4-point window, with **ghost samples** (computed one step before/after the drawn range, never drawn) supplying the end tangents.

**2. Bitmap driver.** A **moveable, resizable bitmap image** placed in the scene acts as a colouring/modulation guide. For each shape, the driver samples the image at the shape's position (in mm-space, via the bitmap's own transform) and returns the sampled value — the pixel's colour for `fill`, or a derived scalar (brightness, alpha) for `scale`/`opacity`. Shapes sitting over the image take on its local colour; move or resize the image and the pattern re-modulates. (This is what `mona.png` was doing in the old apps.)

```ts
type BitmapField = {
  pixels: Uint8ClampedArray;   // RGBA buffer — pure data, no DOM
  width: number; height: number;
  transform: Transform;         // position + scale + rotation in mm-space
};
```

Keeping the bitmap as a plain RGBA buffer + transform means sampling stays in the **pure core** — image _loading_ happens in the UI layer, but evaluation does not touch the DOM.

**3. Fixed / picker driver.** A constant value — the colour picker, or a fixed size/opacity. The simplest driver, and the fallback when a property isn't being modulated.

Because drivers share one `evaluate` interface, the renderer treats every property identically: for each placement, evaluate each property's driver, get concrete values, draw. Adding a future control (e.g. noise-based, or driven by distance-along-path) is one new driver in the registry.

## 9. Serialization

The `Scene` is the save format (JSON). Shapes, point sets, and generator params each round-trip cleanly — this is SpotNShape's file-per-thing approach, unified under one document. Versioned with a `schemaVersion` field so the format can evolve without breaking old saves. SVG is an _export_, not the save format (it's lossy — it can't carry the parameters).

## 10. Proposed module layout

```
src/
  core/
    vec2.ts            transform.ts        # the one transform module
    path.ts            path-sampler.ts     # curve + sampling
    shape.ts           pointset.ts  scene.ts
    placement/
      strategy.ts                          # the interface + registry
      along-path.ts
      tessellation/
        square.ts  triangular.ts  hex.ts  brick.ts
      edge-handling.ts                      # "good with ends"
    style/
      driver.ts                             # the Driver interface + registry
      loop.ts            # graduated loops / gradients
      bitmap.ts          # BitmapField sampling (pure, RGBA buffer)
      fixed.ts           # constant / picker values
  generate/
    registry.ts
    paths/   spiral.ts  fermat.ts  fibonacci.ts  lissajous.ts
    params-schema.ts                        # drives auto UI
  io/
    svg-import.ts                           # parse SVG → Shape
  render/
    svg.ts             apply-style.ts
    canvas.ts (later)
  ui/
    app.ts   controls.ts   viewport.ts      # the ONLY place with DOM
    bitmap-loader.ts                         # image load → BitmapField
  index.html
tests/                                       # core is unit-tested in isolation
```

## 11. Phased roadmap

**Phase 0 — skeleton.** Vite + TS project, the module folders, a `Scene` that renders one hardcoded shape to SVG on screen. Proves the core→render→ui pipeline end to end.

**Phase 1 — curves.** `Path` type, `path-sampler`, one path generator (spiral), render a curve to SVG.

**Phase 2 — placement.** Along-path strategy + a square tessellation, both producing `PointSet`s; place a shape via each. This is the moment both core requirements are live.

**Phase 3 — styling.** Driver system with the fixed/picker driver and the graduated-loop driver; modulate fill, size, and opacity across the placements.

**Phase 4 — parametric UI.** Generator registry + auto-generated controls from `paramsSchema`. Tweak parameters and loops, watch the pattern regenerate.

**Phase 5 — bitmap colour guide.** Load an image as a moveable/resizable `BitmapField`; bitmap driver samples it to colour/size/fade the shapes above it.

**Phase 6 — expand.** Hex/triangular tessellations with edge handling, more path generators, built-in shape set + SVG import (port Petal Grid's hex math and SpotNShape's shape JSON), save/load `Scene`, SVG export polish.

**Phase 7 — later seams.** Canvas live-preview renderer, animation, fabrication-friendly export, custom shape editor.

---

## 12. Status (June 2026)

**Phases 0–5 are built**, with several deliberate departures from the plan above (the sections were updated as decisions changed; this is the summary):

- **Loops** (§8): percent stops on an explicit points-per-loop length; wrap mode closes the cycle by graduating back to the first stop (shown at point loopLength+1 in the UI); bounce/hold; per-property independent loops (colour, size, opacity, stroke width); orderings reduce to ranks.
- **Continuous styled lines**: `StrokedPathLayer` with `arc` (equal arc-length polyline pieces) and `segment` (true cubic per piece, tangent-continuous joints) splitting.
- **Harmonograph generator**: N damped pendulums per axis; cubic **Hermite** segments from the exact analytic velocity — true tangents everywhere, no approximation. `fromPointsSmooth` (Catmull-Rom + ghost points) remains for sampled-only curves.
- **Spirals**: expansion laws (archimedean / logarithmic / fermat) in `core/spiral-math.ts`, shared by the path generator and the `spiral-points` placement strategy (fixed angle steps or golden angle → phyllotaxis).
- **Bitmap guide** (Phase 5): pure-core RGBA sampling driver + visible **underlay** rendered inside the SVG with the SAME transform — drag to move, shift+drag to rotate, scroll to resize; per-property source select (loop vs bitmap).
- **UI**: schema-generated controls; multi-stop loop editors; collapsible sections; resizable canvas.
- **Multi-layer UI**: the panel holds a **layers list** (add / delete / duplicate / reorder / rename / show-hide); every pattern, generator, and style control edits the ACTIVE layer; `build()` renders all visible layers in document order. The per-layer parametric state is the `LayerState` type in `io/scene-file.ts`. The bitmap guide stays **scene-level** — one image shared by all layers' bitmap-driven properties.
- **Save/load** (§9, built): the save format is the PARAMETRIC `SceneDocument` (schemaVersion, canvas, layers as `LayerState`, optional guide bitmap) in `io/scene-file.ts` — pure, node-tested. Loading deep-merges each saved layer over fresh defaults, so partial/older files still load; bad files are rejected with clear errors. The guide image is carried as a **data URL**, optionally embedded ("Include guide image" toggle).
- **SVG export** (built): Export button downloads `renderScene` output — the same code path as the preview — with the mm `viewBox`; the guide image (a data URL) embeds directly when included.
- **Regular tessellations** (built): **triangle** and **hexagon** grids alongside square, as registered `PlacementStrategy`s (`tessellation/triangular.ts`, `tessellation/hex.ts`). The triangle grid carries up/down alternation in each placement's ROTATION (+π for down cells, toggleable), so the alternation applies to ANY placed shape; the hex grid is the pointy-top honeycomb. Both use the shared edge handling. New built-in shapes: `polygonShape(n, circumradius)` with `triangleShape` (apex-up) and `hexagonShape` (pointy-top). A per-layer **fit-to-grid** toggle derives shape size from the cell size so the matching polygon tiles edge-to-edge (triangle circumradius = side/√3, hexagon = side, square = cell) while any other shape simply fills its cell — placing arbitrary shapes on the lattice is the same one `PointSet` mechanism as everywhere else.
- **Jiggle** (built): per-placement random variation of **position, colour (hue), size, opacity** (`core/style/jiggle.ts`). Jiggles are **wrapper drivers** — they perturb whatever already feeds the property (loop, bitmap, fixed, or nothing), so randomness composes with every other control. Randomness is a pure hash of (seed, placement index, salt): fully **deterministic**, so saves/exports reproduce exactly; the per-layer seed is saved and a "re-roll" button picks a new one. Position jiggle flows through new `offsetX`/`offsetY` properties in `LayerStyle` (the §4.4 "jitter works identically" promise) which the renderer adds to each placement's position; for line layers, size jiggle maps to stroke width.
- **Panel tidy (interim, not the final UX pass)**: the control panel got cluttered as features landed, so it now has (a) an **Advanced controls** toggle — simple mode (default) shows Layers, pattern type, shape, generator params, colour, and size/width; advanced reveals Pendulums, Opacity, Jiggle, Loop order, Canvas, and Bitmap guide; (b) group headings (**Design / Scene / File**) so the panel reads as a process; (c) **presets** — starter scenes in `io/presets.ts`, built programmatically from the save format (so they can't drift from the types, and round-trip tested), loadable from a dropdown at the top. Presets double as worked examples to pull apart. A real UX restructure (workflow steps, guide) is deliberately deferred until the feature set stabilises — cheap to do then because all controls are schema-generated and rebuilt from plain state.
- **Geometric clip/trim edge modes** (§5.2, built): `EdgeMode` gains `clip` (placed shapes cut at the bounds rect) and `trim` (shapes truly intersecting the edge dropped — no centre test). The strategies only PREFILTER candidates (margin = one cell); the geometric step runs in the renderer per placed shape via pure `core/clip.ts`: exact affine `transformPath`, exact fully-inside test via the bézier control-point hull (fully-inside shapes render untouched, true curves intact), Sutherland–Hodgman for closed paths (stay closed), Liang–Barsky runs for open ones. Curves flatten at 24 steps/segment for the cut (chord error ≈ L/1500 — sub-0.05 mm at typical sizes). Wired into all three tessellations' edge selects via shared `EDGE_MODE_OPTIONS`.
- **Brick / offset tiling** (§5.2, built): `tessellation/brick.ts` — rectangular cells, odd rows shifted by a `rowOffset` FRACTION of the cell width (default ½ = running bond; 0 degenerates to the aligned grid; the offset wraps mod 1). One more registered `PlacementStrategy` with the shared edge handling (incl. clip/trim) — nothing special-cased, so Penrose/Truchet later follow the same recipe. Fit-to-grid fills the cell like the square grid.
- **Testing**: ~203 unit tests (`npm test`), typecheck + Vite build clean.

**Not yet built** (the natural next steps): SVG shape import (§4.3); more built-in shapes; per-layer along-path references to another layer's path; Canvas live-preview renderer.
