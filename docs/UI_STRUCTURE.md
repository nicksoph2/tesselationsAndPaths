# Pattern Maker — Current UI Structure (reference)

_A snapshot of the UI as it is today, for you to mark up with the rearrangement you want. Defaults are the values a control shows on a fresh layer / fresh app load._

Edit this freely — strike things out, move them around, change defaults. When you're done, hand it back and I'll implement the changes.

---

## 1. Overall layout

```
┌───────────────────────────────────────────────────────────┐
│ TOP BAR:  [logo] Pattern Maker   File  Edit  View          │
├──────┬───────────────────────────────────┬────────────────┤
│ LEFT │                                   │  RIGHT PANEL    │
│ RAIL │            VIEWPORT               │  (controls)     │
│ (pre-│            (artboard)             │                 │
│ sets)│                                   │                 │
└──────┴───────────────────────────────────┴────────────────┘
```

- **Top bar** — brand + the File / Edit / View dropdown menus.
- **Left rail** — a vertical gallery of preset icons (each loads a starter scene), then Fit-to-view and Export at the bottom.
- **Viewport** — the artboard / live preview.
- **Right panel** — status pills, the Layers panel (hidden by default), a Pattern / Style / Scene tab bar, and the collapsible sections under each tab.

---

## 2. Top bar menus

### File

| Item                                   | Action                                                   |
| -------------------------------------- | -------------------------------------------------------- |
| Save scene…                            | Download the scene as JSON (editable save).              |
| Open scene…                            | Load a scene JSON (replaces current scene).              |
| Export SVG…                            | Download the artwork as SVG (longest side = 1000 units). |
| —                                      |                                                          |
| ☑ Include guide image in save / export | Toggle. **Default: on.**                                 |

### Edit

| Item                             | Action                                            |
| -------------------------------- | ------------------------------------------------- |
| Add layer                        | New layer, becomes active.                        |
| Duplicate layer                  | Copy of the active layer.                         |
| Delete layer                     | Remove active layer (disabled when only 1 layer). |
| —                                |                                                   |
| Re-roll variation (active layer) | New random jiggle seed.                           |

### View

| Item                                                  | Default                                           |
| ----------------------------------------------------- | ------------------------------------------------- |
| **Panels** (header)                                   |                                                   |
| ☐ Layers panel                                        | **Default: hidden** (auto-reveals when >1 layer). |
| **Sections** (header) — show/hide each panel section: |                                                   |
| ☑ Pattern settings                                    | shown                                             |
| ☑ Spacing                                             | shown                                             |
| ☑ Shape                                               | shown                                             |
| ☑ Size & fit                                          | shown                                             |
| ☑ Pieces (motif)                                      | shown                                             |
| ☑ Appearance                                          | shown                                             |
| ☑ Variation                                           | shown                                             |
| ☑ Canvas                                              | shown                                             |
| ☑ Bitmap guide                                        | shown                                             |
| —                                                     |                                                   |
| Expand all sections                                   | action                                            |
| Collapse all sections                                 | action                                            |
| —                                                     |                                                   |
| Fit to view                                           | action                                            |

> Note: "show/hide" controls whether a section appears at all; "collapse/expand" controls whether a shown section is open. Each section's open/closed state is remembered **per pattern mode**.

---

## 3. Left rail — preset gallery

Clicking a preset **replaces the current scene immediately** (no confirm). Icon is by pattern family; tooltip is the preset's name.

| #   | Icon    | Preset (tooltip)          | Loads                 | Key default values                                                                                                                                                   |
| --- | ------- | ------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | grid    | **Hexagon mosaic**        | hex tessellation      | shape hexagon · sizing = count, 14 across · fit-to-grid on · colour #1f7a72→#3b4aa5 (loop len 9) · jiggle hue ±14 (seed 7)                                           |
| 2   | grid    | **Triangle facets**       | triangle tessellation | shape triangle · sizing = count, 14 across · fit-to-grid on · colour #8a4fb0→#d96a3b (loop len 14) · jiggle opacity ±0.25 (seed 3)                                   |
| 3   | grid    | **Square grid**           | square tessellation   | shape square · sizing = count, 16×16 · fit-to-grid on · colour #1d3557→#e63946 (loop len 40) · order by distance                                                     |
| 4   | grid    | **Seed of Life tiling**   | brick tessellation    | spacing s=100, cell aspect √3/2, row offset 0.5, clip edges · fit-to-grid on · 5-piece motif (3 leaves + 2 concave triangles) · colour #2a9d8f→#4d7fc4 (loop len 60) |
| 5   | path    | **Spiral of beads**       | along-path            | shape circle, size 4 · colour #3b6ea5→#52e0b8 · size loop on 0.4→1.2                                                                                                 |
| 6   | curve   | **Styled spiral line**    | styled-line           | colour #7b2ff7→#f72f9b · width loop 0.5→3                                                                                                                            |
| 7   | curve   | **Harmonograph ribbon**   | harmonograph          | colour #2b6ea5→#e0529c · width loop 0.4→2.2                                                                                                                          |
| 8   | rings   | **Aligned rings**         | ring-aligned          | 9 circles × 5 rings · inner radius 14 · centre filled · colour #264653→#2a9d8f (loop len 45) · order by distance                                                     |
| 9   | rings   | **Offset rings**          | ring-offset           | 8 circles × 5 rings · inner radius 14 · inward gaps · colour #e76f51→#f4a261 (loop len 40) · order by distance                                                       |
| 10  | points  | **Phyllotaxis bloom**     | spiral-points         | shape circle, size 3 · colour #e8b339→#c0392b (loop len 80) · size loop 0.5→1.4 · order by distance                                                                  |
| 11  | formula | **Function curve (rose)** | function              | polar r = sin(4·θ), 0→2π, 600 samples, closed · scale 80 · colour #0f8a8a→#9b5de5 · width loop 0.6→2                                                                 |
| —   | fit     | **Fit to view**           | —                     | re-fits the artboard (also key `0`).                                                                                                                                 |
| —   | export  | **Export SVG**            | —                     | download SVG (also key `E`).                                                                                                                                         |

> Icons reused per family: grid (4 presets), curve (2), rings (2). Tooltips disambiguate.

---

## 4. Right panel

Top to bottom: **status pills → Layers panel → tab bar → tab sections.**

### 4.0 Status pills

Two static pills at the top of the panel: **`Fit`** (zoom mode) and **`mm`** (units). Display-only.

### 4.1 Layers panel (hidden by default)

A collapsible "Layers" card. Each row: visibility checkbox · name · ↑ · ↓ · duplicate · delete. Plus a "+ layer" button. Hidden until you turn it on in View (or until there's more than one layer).

### 4.2 Tab bar

`Pattern | Style | Scene`. Pattern & Style edit the **active layer**; Scene is document-level.

---

## 5. Pattern tab

Leads with a **Pattern type — {layer name}** dropdown (switches the active layer's mode), then the sections below. **App starts on `harmonograph`,** so a fresh load shows Pattern settings + Size & fit only.

Sections and their default open-state:

| Section                                  | id            | Default state |
| ---------------------------------------- | ------------- | ------------- |
| Pattern settings                         | `modeParams`  | **open**      |
| (second mode section, e.g. "Along path") | `modeParams2` | **open**      |
| Shape                                    | `shape`       | **open**      |
| Size & fit                               | `sizeFit`     | collapsed     |
| Pieces (motif)                           | `pieces`      | collapsed     |

### 5.1 "Pattern settings" — contents depend on mode

**Harmonograph** (`harmonograph`)
| Control | Range / options | Default |
|---|---|---|
| Start time | 0–60, step 0.1 | 0 |
| Duration | 0.5–60, step 0.5 | 10 |
| Points | 50–4000, step 50 | 800 |
| Center X | 0–300 | 100 |
| Center Y | 0–300 | 100 |
| _more…_ → Pendulums editor | list | 2 pendulums: X freq 2 / Y freq 3, extent 80, damping 0.02 |

**Curve / line** (`styled-line`) and **Along path** (`along-path`) share the **Spiral** generator:
| Control | Range / options | Default |
|---|---|---|
| Expansion | Archimedean / Logarithmic / Fermat | Archimedean |
| Turns | 0.5–12, step 0.5 | 4 |
| Start radius | 0–50, step 0.5 | 4 |
| Growth | 0.1–40, step 0.1 | 14 |
| Center X / Y | 0–300 | 100 / 100 |
| _styled-line only:_ Pieces | 10–600, step 10 | 200 |

**Along path** adds a second section **"Along path"** (`modeParams2`):
| Control | Range / options | Default |
|---|---|---|
| Spacing mode | By count / By distance | By count |
| Count | 2–300 | 24 |
| Spacing (mm) | 1–50, step 0.5 | 10 |
| Orient to curve | toggle | on |
| _(Placement scale moved to Size & fit)_ | | 1 |

**Spiral points** (`spiral-points`)
| Control | Range / options | Default |
|---|---|---|
| Expansion | Archimedean / Logarithmic / Fermat | Fermat |
| Start radius | 0–50, step 0.5 | 0 |
| Growth | 0.1–40, step 0.1 | 6 |
| Golden angle (137.508°) | toggle | on |
| Angle step (°) | 0.5–360, step 0.5 | 10 |
| Count | 1–2000 | 300 |
| Center X / Y | 0–300 | 100 / 100 |
| Orientation | Upright / Point outward / Follow spiral | Upright |

**Rings of circles** (`ring-aligned`, `ring-offset`)
| Control | Range / options | Default |
|---|---|---|
| Circles per ring | 3–60 | 8 |
| Rings | 1–16 | 4 |
| Inner ring radius (mm) | 2–100 | 16 |
| Fill gaps between rings | aligned: toggle (off) · offset: None/Inward/Outward/Both (None) | off / None |
| Fill the centre | toggle | off |
| Rotation (rad) | 0–6.28, step 0.01 | 0 |
| _(Circle scale moved to Size & fit)_ | | 1 |

**Tessellations** — square / triangle / hex / brick:
| Control | square | triangle | hex | brick |
|---|---|---|---|---|
| Grid sizing | Cell size (mm) / Repetitions (default **Cell size**) | same | same | same |
| Count fields | Columns 10 · Rows 10 | Triangles across 10 | Hexagons across 10 | Columns 10 · Rows 16 |
| Cell-size fields | Cell W 12 · H 12 | Triangle side 14 | Hexagon side 8 | Cell W 16 · H 8 · Row offset 0.5 |
| Edge handling | Exclude partial (default) / Include / Clip / Trim | same | same | same |
| Rotation (rad) | 0 | 0 | 0 | 0 |
| Extra | — | Alternate up/down (on) | — | — |
| _(Scale within cell moved to Size & fit)_ | 1 | 1 | 1 | 1 |

**Function** (`function`) — a JSON textarea (the formula spec) + Apply. Default = the example "circles" spec; display scale 38. No Shape / Size / Pieces (the formula is the geometry).

### 5.2 Shape (non-line modes)

| Control           | Default                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| Shape             | circle (options: circle, square, triangle, hexagon, petal, star, leaf, concave-triangle, + any imported) |
| Import SVG shape… | button                                                                                                   |

### 5.3 Size & fit

| Control                                       | Range                                                                                                              | Default |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------- |
| Fit layer to canvas                           | toggle                                                                                                             | off     |
| _tess only:_ Fit shape to grid (exact tiling) | toggle                                                                                                             | off     |
| Shape size                                    | 1–20, step 0.5 _(hidden when fit-to-grid on)_                                                                      | 5       |
| Placement scale                               | 0.1–3, step 0.05 — labelled "Scale within cell" (grids) / "Circle scale" (rings) / "Placement scale" (path/points) | 1       |

_Ring modes:_ shows only the scale multiplier + a note (sizes come from the touching-circles geometry). _Line modes:_ shows only "Fit layer to canvas".

### 5.4 Pieces (motif)

Empty by default. A table editor to stamp multiple shapes per placement (shape, offset X/Y in cell units, rotation, size ×, colour). "+ piece" to add.

---

## 6. Style tab

| Section    | id           | Default state |
| ---------- | ------------ | ------------- |
| Appearance | `appearance` | **open**      |
| Variation  | `variation`  | collapsed     |

### 6.1 Appearance

- **Fill** (placement modes) / **Line colour** (line modes) — opens a multi-stop loop/gradient editor.
  Default colour loop: **on**, stops `#3b6ea5 @0%` → `#e0529c @50%`, length 100, mode wrap, easing linear.
- **Line width** (line modes only) — 0.1–8, step 0.1. Default width loop: **on**, `0.5 @0%` → `2.5 @50%`, length 150.
- **Outline** (placement modes) — off by default; "Match fill colour" off.
- **Piece colour** summary — only shown when the layer has motif pieces.

### 6.2 Variation

- **Size variation** (placement modes) — 0.1–3, step 0.05. Default size loop: **off**, 0.5→1.5, length 20.
- **Opacity** — 0–1, step 0.05. Default opacity loop: **off**, 0.3→1, length 20.
- **more…** disclosure:
  - **Loop order** — Placement order / Distance from centre. Default **Placement order**.
  - **Jiggle** (seeded random per placement):
    | Control | Range | Default |
    |---|---|---|
    | Position (± mm) | 0–20, step 0.5 | 0 |
    | Size / Width (± %) | 0–100, step 5 | 0 |
    | Colour (± hue °) | 0–180, step 5 | 0 |
    | Opacity (±) | 0–1, step 0.05 | 0 |
    | Re-roll (seed) | button | seed 1 |

---

## 7. Scene tab (document-level)

| Section      | id       | Default state |
| ------------ | -------- | ------------- |
| Canvas       | `canvas` | **open**      |
| Bitmap guide | `bitmap` | collapsed     |

### 7.1 Canvas

| Control                     | Default |
| --------------------------- | ------- |
| Width (mm)                  | 1000    |
| Height (mm)                 | 1000    |
| Fit whole drawing to canvas | on      |
| Fill background             | on      |
| Background colour           | #ffffff |

### 7.2 Bitmap guide

No image by default. After loading an image: Show beneath drawing (on) · Image opacity (0.5) · Centre X / Y · Width (mm) · Rotation (°). On-canvas: drag = move, shift+drag = rotate, scroll = resize.

---

## 8. Keyboard shortcuts

- `0` — Fit to view
- `E` — Export SVG
- `Esc` — close an open top-bar menu

---

## 9. Defaults summary (the "fresh layer")

mode `harmonograph` · shape `circle` · shape size 5 · fit-to-grid off · fit-to-canvas off · no pieces · ordering "Placement order" · colour loop on (#3b6ea5→#e0529c) · width loop on (0.5→2.5) · size/opacity loops off · outline off · jiggle all 0 (seed 1). Scene: 1000×1000 mm, fit-scene on, white background, include-image on, no bitmap. Layers panel hidden.
