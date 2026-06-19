// UI layer — the ONLY place that touches the DOM. Placement/generator controls
// are AUTO-GENERATED from each module's ParamsSchema (§6); style properties
// can be driven by multi-stop loops OR by a loaded bitmap image (§8).
//
// The composition is MULTI-LAYER: state.layers holds the parametric state of
// every pattern layer (the LayerState shape from io/scene-file, which is also
// the save format §9); the control panel edits the ACTIVE layer, and build()
// renders all visible layers in order, sharing one scene-level bitmap guide.

import { scene } from "../core/scene.js";
import type { Layer, Rect, Underlay } from "../core/scene.js";
import { renderScene, resizeSvgDocument, previewDocument } from "../render/svg.js";
import type { ContentBounds } from "../render/svg.js";
import { layersBounds, fitTransform, transformLayer } from "../core/layer-bounds.js";
import {
  circleShape, squareShape, triangleShape, hexagonShape,
  petalShape, starShape, leafShape, concaveTriangleShape, scaleShape,
} from "../core/shape.js";
import { applyPiece } from "../core/placement/pieces.js";
import { fixed } from "../core/style/fixed.js";
import type { Shape } from "../core/shape.js";
import { shapeFromSvg } from "../io/svg-import.js";
import { chain, scaling, translate, rotation } from "../core/transform.js";
import type { Transform } from "../core/transform.js";

// Importing these registers the generators/strategies as a side effect.
import { spiralGenerator } from "../generate/paths/spiral.js";
import { harmonographGenerator } from "../generate/paths/harmonograph.js";
import { alongPathStrategy } from "../core/placement/along-path.js";
import { squareTessellation, effectiveSquareCell } from "../core/placement/tessellation/square.js";
import { triangleTessellation, effectiveTriangleSide } from "../core/placement/tessellation/triangular.js";
import { hexTessellation, effectiveHexSide } from "../core/placement/tessellation/hex.js";
import { brickTessellation, effectiveBrickCell } from "../core/placement/tessellation/brick.js";
import { spiralPointsStrategy } from "../core/placement/spiral-points.js";
import { ringAlignedStrategy, ringOffsetStrategy } from "../core/placement/ring-circles.js";
import { parseFunctionSpec, peekFunctionKind } from "../core/function-spec.js";
import { functionPath, sampleCircles, functionBounds } from "../generate/paths/function-path.js";
import { transformPath } from "../core/clip.js";
import { isGeometricEdgeMode } from "../core/placement/edge-handling.js";
import type { SceneContext } from "../core/placement/strategy.js";
import type { ParamsSchema } from "../core/params-schema.js";

import type { Driver, LayerStyle, StyledProperty } from "../core/style/driver.js";
import { colorLoop, numberLoop } from "../core/style/loop.js";
import type { Ordering } from "../core/style/loop.js";
import type { Color } from "../core/style/color.js";
import type { BitmapField } from "../core/style/bitmap.js";
import { bitmapColor, bitmapScalar } from "../core/style/bitmap.js";
import { jiggleNumber, jiggleColor, JIGGLE_SALT } from "../core/style/jiggle.js";

import type { LayerState, LayerMode, PieceState, SceneDocument } from "../io/scene-file.js";
import { newLayerState, mergeLayer, serializeScene, parseScene, SHAPE_NAMES } from "../io/scene-file.js";
import { PRESETS } from "../io/presets.js";

import {
  field, slider, selectControl, checkbox, colorInput, schemaControls,
  loopEditor, pendulumEditor, numberRow, collapsible, tabBar, moreDisclosure,
} from "./controls.js";
import type { LoopUIState } from "./controls.js";
import {
  loopGradientCSS, numberLoopRange, propertySummaryText, pieceColorSummary,
} from "./summaries.js";
import { loadImageFile, imageFromDataUrl } from "./bitmap-loader.js";
import type { LoadedImage } from "./bitmap-loader.js";

const firstLayer = newLayerState("Layer 1");

const state = {
  layers: [firstLayer] as LayerState[],
  activeId: firstLayer.id,
  // Imported SVG shapes (document-level, shared by all layers; saved with the
  // scene so saved files are self-contained). Normalised to unit radius.
  customShapes: [] as Shape[],
  // which collapsibles / "more…" disclosures / panel sections are open
  // (persisted across panel rebuilds; transient — never serialized). Section
  // keys are "<mode>:<id>" so each pattern type remembers its own open set.
  open: {
    layers: true,
  } as Record<string, boolean>,
  // Panel sections the user has hidden via the View menu (id → true = hidden;
  // transient UI state, never serialized). Layers starts hidden — it's rarely
  // needed and auto-reveals whenever there's more than one layer.
  hidden: { layers: true } as Record<string, boolean>,
  // Panel UI state (transient): the active tab, which Style property row is
  // expanded (exclusive — at most ONE loop editor on screen, §12.1(a)), which
  // piece's colour editor is open, and which top-bar menu is open.
  ui: {
    tab: "pattern" as "pattern" | "style" | "scene",
    styleOpen: null as null | "color" | "outline" | "size" | "opacity" | "width",
    pieceOpen: null as number | null,
    menuOpen: null as null | "file" | "edit" | "view",
  },
  // The loaded guide image (SCENE-level, shared by all layers) and its
  // placement in mm-space: centre position, width, rotation.
  bitmap: {
    image: null as LoadedImage | null,
    name: "",
    dataUrl: "",
    cx: 100,
    cy: 100,
    widthMM: 200,
    rotationDeg: 0,
    show: true,
    opacity: 0.5,
  },
  // Whether scene saves and SVG exports carry the guide image.
  includeImage: true,
  // Scale + centre the WHOLE composition onto the canvas (layers keep their
  // relative sizes); per-layer fit lives on each LayerState. ON by default so
  // any parameter change auto-resizes the drawing to fit — turn off for exact
  // mm work (the preview still shows everything via the expanded viewBox).
  fitScene: true,
  // The bounding box / drawing area (nominal units; drives the SVG viewBox)
  // — 1000×1000 by default so the box, the auto-fit target, and the export
  // size all agree. User-resizable in the Scene tab.
  canvas: { width: 1000, height: 1000 },
  // Bounding-box background fill; null = transparent.
  background: "#ffffff" as string | null,
};

const active = (): LayerState =>
  state.layers.find((l) => l.id === state.activeId) ?? state.layers[0]!;

const canvasBounds = (): Rect =>
  ({ x: 0, y: 0, width: state.canvas.width, height: state.canvas.height });

// --- style assembly: per property, loop OR bitmap ---

const isTessMode = (ls: LayerState): boolean =>
  ls.mode === "tess-square" || ls.mode === "tess-triangle" ||
  ls.mode === "tess-hex" || ls.mode === "tess-brick";

// Ring-of-circles modes: each placement's SCALE is its circle radius in mm,
// so the layer places a UNIT shape — the size is the pattern's geometry.
const isRingMode = (ls: LayerState): boolean =>
  ls.mode === "ring-aligned" || ls.mode === "ring-offset";

// With fit-to-grid on, derive the shape size from the EFFECTIVE cell (mm or
// count-derived — the strategies' own effective-cell functions, so UI and
// lattice can never disagree) so the MATCHING polygon tiles edge-to-edge:
// square ↔ square grid, apex-up triangle ↔ triangle grid (circumradius =
// side/√3), pointy-top hexagon ↔ hex grid (circumradius = side). Other
// shapes just fill their cell. With count sizing, this is what makes shapes
// resize automatically when the canvas or the counts change.
const fittedSize = (ls: LayerState): number | null => {
  if (isRingMode(ls)) return 1; // unit shape — the placement scale IS the mm radius
  if (!ls.fitToGrid) return null;
  const bounds = canvasBounds();
  switch (ls.mode) {
    case "tess-square": {
      const c = effectiveSquareCell(ls.tess, bounds);
      return Math.min(c.w, c.h) / 2;
    }
    case "tess-triangle": return effectiveTriangleSide(ls.tri, bounds) / Math.sqrt(3);
    case "tess-hex": return effectiveHexSide(ls.hex, bounds);
    case "tess-brick": {
      const c = effectiveBrickCell(ls.brick, bounds);
      return Math.min(c.w, c.h) / 2;
    }
    default: return null;
  }
};

// the layer's effective shape size (mm): fitted to the grid, or the slider
const effectiveSize = (ls: LayerState): number => fittedSize(ls) ?? ls.shapeSize;

// One shape by name at the given size (circle radius / square half-width /
// polygon circumradius). Names not in the builtin set are imported-shape ids.
const shapeByName = (name: string, size: number, idPrefix: string): Shape => {
  switch (name) {
    case "circle": return circleShape(size, `${idPrefix}-circle`);
    case "square": return squareShape(size * 2, `${idPrefix}-square`);
    case "triangle": return triangleShape(size, `${idPrefix}-triangle`);
    case "hexagon": return hexagonShape(size, `${idPrefix}-hexagon`);
    case "petal": return petalShape(size, `${idPrefix}-petal`);
    case "star": return starShape(5, size, 0.45, `${idPrefix}-star`);
    case "leaf": return leafShape(size, `${idPrefix}-leaf`);
    case "concave-triangle": return concaveTriangleShape(size, `${idPrefix}-ctri`);
    default: {
      // an imported shape id; normalised to unit radius, so scale by size
      const custom = state.customShapes.find((s) => s.id === name);
      return custom
        ? scaleShape(custom, size, `${idPrefix}-${custom.id}`)
        : circleShape(size, `${idPrefix}-circle`); // missing reference: fall back
    }
  }
};

const makeShape = (ls: LayerState): Shape => shapeByName(ls.shapeName, effectiveSize(ls), ls.id);

// The grid's cell metric in mm — the unit that piece offsets (§5.3) are
// fractions of. Non-grid modes fall back to the shape size, so pieces still
// scale sensibly along paths and spirals.
const cellUnit = (ls: LayerState): { x: number; y: number } => {
  const bounds = canvasBounds();
  switch (ls.mode) {
    case "tess-square": {
      const c = effectiveSquareCell(ls.tess, bounds);
      return { x: c.w, y: c.h };
    }
    case "tess-brick": {
      const c = effectiveBrickCell(ls.brick, bounds);
      return { x: c.w, y: c.h };
    }
    case "tess-triangle": {
      const s = effectiveTriangleSide(ls.tri, bounds);
      return { x: s, y: (s * Math.sqrt(3)) / 2 };
    }
    case "tess-hex": {
      const s = effectiveHexSide(ls.hex, bounds);
      return { x: Math.sqrt(3) * s, y: 1.5 * s };
    }
    default: {
      const s = effectiveSize(ls);
      return { x: s, y: s };
    }
  }
};

// builtin names + imported ids — what a layer's shapeName may reference
const validShapeNames = (): string[] =>
  [...SHAPE_NAMES, ...state.customShapes.map((s) => s.id)];

const makeOrdering = (ls: LayerState): Ordering =>
  ls.ordering === "distance"
    ? { kind: "distance", from: { x: state.canvas.width / 2, y: state.canvas.height / 2 } }
    : { kind: "index" };

// When the SCENE fit is active, the guide image scales/moves WITH the
// artwork: this transform composes into the bitmap's px→mm mapping, for the
// visible underlay AND the sampling drivers alike (set during assembly).
let sceneFitT: Transform | null = null;

// pixel-space → mm-space: scale to mm, centre on origin, rotate, move to (cx,cy).
// Used by BOTH the bitmap driver (sampling) and the visible underlay, so what
// the user sees beneath the artwork is exactly what drives the colours.
const bitmapTransform = (): Transform | null => {
  const b = state.bitmap;
  if (!b.image) return null;
  const pxToMM = b.widthMM / b.image.width;
  const hMM = b.image.height * pxToMM;
  const base = chain(
    scaling(pxToMM),
    translate(-b.widthMM / 2, -hMM / 2),
    rotation((b.rotationDeg * Math.PI) / 180),
    translate(b.cx, b.cy),
  );
  return sceneFitT ? chain(base, sceneFitT) : base;
};

const makeBitmapField = (): BitmapField | null => {
  const b = state.bitmap;
  const t = bitmapTransform();
  if (!b.image || !t) return null;
  return {
    pixels: b.image.pixels,
    width: b.image.width,
    height: b.image.height,
    transform: t,
  };
};

const makeUnderlay = (): Underlay | undefined => {
  const b = state.bitmap;
  const t = bitmapTransform();
  if (!b.image || !b.dataUrl || !b.show || !t) return undefined;
  return {
    href: b.dataUrl,
    widthPx: b.image.width,
    heightPx: b.image.height,
    transform: t,
    opacity: b.opacity,
  };
};

const loopProp = <T extends string | number>(
  loop: LoopUIState<T>,
  make: (l: LoopUIState<T>) => Driver<T>,
): StyledProperty<T> | undefined =>
  loop.enabled && loop.stops.length > 0 ? { driver: make(loop) } : undefined;

const colorProperty = (ls: LayerState): StyledProperty<Color> | undefined => {
  if (ls.sources.color === "bitmap") {
    const f = makeBitmapField();
    if (f) {
      const fallback = ls.loops.color.stops[0]?.value ?? "#888888";
      return { driver: bitmapColor(f, fallback) };
    }
    return undefined;
  }
  return loopProp(ls.loops.color, (l) =>
    colorLoop({
      stops: l.stops, loopLength: l.loopLength,
      mode: l.mode, easing: l.easing, ordering: makeOrdering(ls),
    }),
  );
};

// Shape OUTLINE colour — same driver machinery as fill (§8): its own loop or
// the bitmap. `matchFill` (handled in placementLayerStyle) bypasses this.
const outlineColorProperty = (ls: LayerState): StyledProperty<Color> | undefined => {
  if (ls.sources.outline === "bitmap") {
    const f = makeBitmapField();
    if (f) {
      const fallback = ls.loops.outline.stops[0]?.value ?? "#222222";
      return { driver: bitmapColor(f, fallback) };
    }
    return undefined;
  }
  return loopProp(ls.loops.outline, (l) =>
    colorLoop({
      stops: l.stops, loopLength: l.loopLength,
      mode: l.mode, easing: l.easing, ordering: makeOrdering(ls),
    }),
  );
};

const numberProperty = (
  ls: LayerState,
  key: "size" | "opacity" | "width",
): StyledProperty<number> | undefined => {
  if (ls.sources[key] === "bitmap") {
    const f = makeBitmapField();
    if (f) return { driver: bitmapScalar(f, { ...ls.bitmapRange[key] }) };
    return undefined;
  }
  return loopProp(ls.loops[key], (l) =>
    numberLoop({
      stops: l.stops, loopLength: l.loopLength,
      mode: l.mode, easing: l.easing, ordering: makeOrdering(ls),
    }),
  );
};

// Wrap each property's driver (or its absence) in the layer's jiggle, so the
// seeded random variation composes with loops and bitmaps. Amount 0 = no wrap.
const applyJiggle = (ls: LayerState, style: LayerStyle, kind: "placements" | "line"): LayerStyle => {
  const j = ls.jiggle;
  const out: LayerStyle = { ...style };
  const fallbackColor = ls.loops.color.stops[0]?.value ?? "#888888";

  if (j.colour > 0) {
    const key = kind === "line" ? "stroke" : "fill";
    out[key] = {
      driver: jiggleColor(out[key]?.driver, fallbackColor,
        { seed: j.seed, amountDeg: j.colour, salt: JIGGLE_SALT.colour }),
    };
  }
  if (j.size > 0) {
    if (kind === "line") {
      out.strokeWidth = {
        driver: jiggleNumber(out.strokeWidth?.driver, 1,
          { seed: j.seed, amount: j.size, salt: JIGGLE_SALT.width, mode: "multiply", clamp: { min: 0.01, max: 100 } }),
      };
    } else {
      out.scale = {
        driver: jiggleNumber(out.scale?.driver, 1,
          { seed: j.seed, amount: j.size, salt: JIGGLE_SALT.size, mode: "multiply", clamp: { min: 0.01, max: 100 } }),
      };
    }
  }
  if (j.opacity > 0) {
    out.opacity = {
      driver: jiggleNumber(out.opacity?.driver, 1,
        { seed: j.seed, amount: j.opacity, salt: JIGGLE_SALT.opacity, mode: "add", clamp: { min: 0, max: 1 } }),
    };
  }
  if (j.position > 0 && kind === "placements") {
    out.offsetX = {
      driver: jiggleNumber(undefined, 0,
        { seed: j.seed, amount: j.position, salt: JIGGLE_SALT.x, mode: "add" }),
    };
    out.offsetY = {
      driver: jiggleNumber(undefined, 0,
        { seed: j.seed, amount: j.position, salt: JIGGLE_SALT.y, mode: "add" }),
    };
  }
  return out;
};

// A piece's colour (§5.3) goes through the SAME driver machinery as a layer:
// inherit the layer property, run the piece's own index-ranked loop, sample
// the bitmap at the piece's position, or hold a fixed colour.
const pieceColorProperty = (ls: LayerState, piece: PieceState): StyledProperty<Color> | undefined => {
  const c = piece.color;
  switch (c.kind) {
    case "fixed":
      return { driver: fixed(c.value) };
    case "loop":
      return loopProp(c.loop, (l) =>
        colorLoop({
          stops: l.stops, loopLength: l.loopLength,
          mode: l.mode, easing: l.easing, ordering: makeOrdering(ls),
        }),
      );
    case "bitmap": {
      const f = makeBitmapField();
      const fallback = ls.loops.color.stops[0]?.value ?? "#888888";
      return f ? { driver: bitmapColor(f, fallback) } : undefined;
    }
    case "layer":
      return colorProperty(ls);
  }
};

// When a `piece` is given, its colour source drives the fill; jiggle still
// composes on top either way.
const placementLayerStyle = (ls: LayerState, piece?: PieceState): LayerStyle => {
  const fill = piece ? pieceColorProperty(ls, piece) : colorProperty(ls);
  const style: LayerStyle = {
    fill,
    scale: numberProperty(ls, "size"),
    opacity: numberProperty(ls, "opacity"),
  };
  if (ls.outline.enabled) {
    // outline colour: match the fill, or its own loop/bitmap driver
    style.stroke = ls.outline.matchFill ? fill : outlineColorProperty(ls);
    // width from the `width` property (loop/bitmap), with a fixed fallback so
    // an enabled outline is always visible
    style.strokeWidth = numberProperty(ls, "width") ?? { driver: fixed(0.5) };
  }
  return applyJiggle(ls, style, "placements");
};

const lineLayerStyle = (ls: LayerState): LayerStyle =>
  applyJiggle(ls, {
    stroke: colorProperty(ls),
    strokeWidth: numberProperty(ls, "width"),
    opacity: numberProperty(ls, "opacity"),
  }, "line");

// --- scene assembly ---

// One UI layer state → the core Layer(s) it contributes (ids prefixed with
// the layer id so multiple layers never collide).
const coreLayers = (ls: LayerState): Layer[] => {
  const bounds = canvasBounds();
  const out: Layer[] = [];

  if (ls.mode === "harmonograph") {
    // C1-smooth cubics; split per segment so every piece meets head-on.
    const path = harmonographGenerator.generate(`${ls.id}-harmono`, ls.harmono);
    out.push({
      kind: "stroked-path",
      id: `${ls.id}-line`,
      path,
      split: "segment",
      pieces: 0,
      layerStyle: lineLayerStyle(ls),
      visible: ls.visible,
    });
    return out;
  }

  if (ls.mode === "function") {
    // User-function layer (§6): the textarea's JSON spec. Parse errors are
    // shown in the panel (functionSection); here the layer just goes blank.
    let spec;
    try {
      spec = parseFunctionSpec(ls.func.source);
    } catch {
      return out;
    }
    // Centre the function's own bounding box on the canvas, scale mm/unit,
    // flip y (maths is y-up, the scene is y-down).
    const s = ls.func.scale;
    const fb = functionBounds(spec);
    const e = bounds.x + bounds.width / 2 - (s * (fb.minX + fb.maxX)) / 2;
    const f = bounds.y + bounds.height / 2 + (s * (fb.minY + fb.maxY)) / 2;

    if (spec.kind === "circles") {
      const circles = sampleCircles(spec);
      out.push({
        kind: "placements",
        id: `${ls.id}-fn`,
        shape: circleShape(1, `${ls.id}-fn-circle`), // unit circle; radius rides placement scale
        points: {
          id: `${ls.id}-fn-pts`,
          placements: circles
            .filter((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.r))
            .map((c) => ({
              position: { x: e + s * c.x, y: f - s * c.y },
              rotation: 0,
              scale: Math.max(1e-6, s * c.r),
            })),
        },
        layerStyle: placementLayerStyle(ls),
        visible: ls.visible,
      });
    } else {
      out.push({
        kind: "stroked-path",
        id: `${ls.id}-fn-line`,
        path: transformPath(functionPath(`${ls.id}-fn-path`, spec), { a: s, b: 0, c: 0, d: -s, e, f }),
        split: "arc",
        pieces: ls.line.pieces,
        layerStyle: lineLayerStyle(ls),
        visible: ls.visible,
      });
    }
    return out;
  }

  const pathId = `${ls.id}-spiral`;
  const path = spiralGenerator.generate(pathId, ls.spiral);
  const ctx: SceneContext = { bounds, paths: { [pathId]: path } };

  if (ls.mode === "styled-line") {
    out.push({
      kind: "stroked-path",
      id: `${ls.id}-styled-line`,
      path,
      split: "arc",
      pieces: ls.line.pieces,
      layerStyle: lineLayerStyle(ls),
      visible: ls.visible,
    });
    return out;
  }

  if (ls.mode === "along-path") {
    out.push({
      kind: "placements",
      id: `${ls.id}-guide`,
      shape: { id: `${ls.id}-g`, name: "guide", anchor: { x: 0, y: 0 }, source: "builtin", paths: [path] },
      points: { id: `${ls.id}-single`, placements: [{ position: { x: 0, y: 0 }, rotation: 0, scale: 1 }] },
      style: { fill: "none", stroke: "#bbb", strokeWidth: 0.4 },
      visible: ls.visible,
    });
  }

  const points =
    ls.mode === "along-path"
      ? alongPathStrategy.generate({ ...ls.along, pathId }, ctx)
      : ls.mode === "spiral-points"
        ? spiralPointsStrategy.generate(ls.spiralPts, ctx)
        : ls.mode === "ring-aligned"
          ? ringAlignedStrategy.generate(ls.ringA, ctx)
          : ls.mode === "ring-offset"
            ? ringOffsetStrategy.generate(ls.ringO, ctx)
            : ls.mode === "tess-triangle"
              ? triangleTessellation.generate(ls.tri, ctx)
              : ls.mode === "tess-hex"
                ? hexTessellation.generate(ls.hex, ctx)
                : ls.mode === "tess-brick"
                  ? brickTessellation.generate(ls.brick, ctx)
                  : squareTessellation.generate(ls.tess, ctx);

  // Geometric edge modes (§5.2): the strategy only prefilters candidates;
  // the per-shape clip/trim happens in the renderer against the bounds.
  const em =
    ls.mode === "tess-square" ? ls.tess.edgeMode
    : ls.mode === "tess-triangle" ? ls.tri.edgeMode
    : ls.mode === "tess-hex" ? ls.hex.edgeMode
    : ls.mode === "tess-brick" ? ls.brick.edgeMode
    : null;

  const edge = em && isGeometricEdgeMode(em) ? { edge: { mode: em } } : {};

  if (ls.pieces.length > 0) {
    // Motif (§5.3): stamp each piece — offset in cell units, rotated with the
    // placement — as its own core layer over the SAME placements.
    const unit = cellUnit(ls);
    const size = effectiveSize(ls);
    ls.pieces.forEach((piece, i) => {
      out.push({
        kind: "placements",
        id: `${ls.id}-piece-${i}`,
        shape: shapeByName(piece.shapeName, size * piece.size, `${ls.id}-p${i}`),
        points: applyPiece(points, {
          offset: { x: piece.dx * unit.x, y: piece.dy * unit.y },
          rotation: (piece.rotationDeg * Math.PI) / 180,
          scale: 1, // piece.size is folded into the shape size above
        }, `${ls.id}-piece-${i}-pts`),
        layerStyle: placementLayerStyle(ls, piece),
        ...edge,
        visible: ls.visible,
      });
    });
    return out;
  }

  out.push({
    kind: "placements",
    id: `${ls.id}-pattern`,
    shape: makeShape(ls),
    points,
    layerStyle: placementLayerStyle(ls),
    ...edge,
    visible: ls.visible,
  });

  return out;
};

// Fit helpers (sizing rework, §12): contain-fit a set of core layers onto
// the canvas — bbox over VISIBLE layers only, so hidden layers don't steer
// the framing. Fixed 5% margin.
const fitted = (layers: Layer[], bounds: Rect): Layer[] => {
  const b = layersBounds(layers.filter((l) => l.visible));
  const t = b && fitTransform(b, bounds, 0.05);
  return t ? layers.map((l) => transformLayer(l, t)) : layers;
};

// Assemble all core layers, applying per-layer fits and then the scene fit.
// The scene fit needs TWO passes: the first finds the composite bounds; the
// second rebuilds with `sceneFitT` set, so bitmap drivers sample through the
// SAME fitted transform the underlay is displayed with, then transforms the
// geometry. (Per-layer fit moves a layer relative to the scene — the guide
// image deliberately stays put for that case.)
const assembleLayers = (): Layer[] => {
  const bounds = canvasBounds();
  sceneFitT = null;
  const pass = (): Layer[] =>
    state.layers.flatMap((ls) => {
      const out = coreLayers(ls);
      return ls.fitCanvas ? fitted(out, bounds) : out; // per-layer fit
    });
  let layers = pass();
  if (state.fitScene) {
    const b = layersBounds(layers.filter((l) => l.visible));
    const t = b && fitTransform(b, bounds, 0.05);
    if (t) {
      sceneFitT = t;
      layers = pass().map((l) => transformLayer(l, t)); // whole-composition fit
    }
  }
  return layers;
};

const build = (includeUnderlay = true): string => {
  const layers = assembleLayers(); // sets sceneFitT — must precede makeUnderlay
  const underlay = includeUnderlay ? makeUnderlay() : undefined;
  return renderScene(scene(canvasBounds(), layers, underlay, state.background ?? undefined));
};

// --- save / load / export (§9) ---

const toDocument = (includeImage: boolean): SceneDocument => {
  const b = state.bitmap;
  return {
    app: "pattern-maker",
    schemaVersion: 1,
    canvas: { ...state.canvas },
    ...(state.background && { background: state.background }),
    ...(state.fitScene && { fitScene: true }),
    activeLayerId: state.activeId,
    layers: structuredClone(state.layers),
    ...(state.customShapes.length > 0 && { shapes: structuredClone(state.customShapes) }),
    ...(b.image && {
      bitmap: {
        ...(includeImage && b.dataUrl && { dataUrl: b.dataUrl }),
        name: b.name,
        cx: b.cx, cy: b.cy, widthMM: b.widthMM, rotationDeg: b.rotationDeg,
        show: b.show, opacity: b.opacity,
      },
    }),
  };
};

const applyDocument = async (doc: SceneDocument): Promise<void> => {
  state.canvas = { ...doc.canvas };
  state.background = typeof doc.background === "string" ? doc.background : null;
  state.fitScene = doc.fitScene === true;
  state.layers = doc.layers;
  state.activeId = doc.activeLayerId;
  state.customShapes = doc.shapes ?? [];
  const b = state.bitmap;
  if (doc.bitmap) {
    b.name = doc.bitmap.name;
    b.cx = doc.bitmap.cx;
    b.cy = doc.bitmap.cy;
    b.widthMM = doc.bitmap.widthMM;
    b.rotationDeg = doc.bitmap.rotationDeg;
    b.show = doc.bitmap.show;
    b.opacity = doc.bitmap.opacity;
    if (doc.bitmap.dataUrl) {
      b.dataUrl = doc.bitmap.dataUrl;
      b.image = await imageFromDataUrl(doc.bitmap.dataUrl);
    } else {
      b.image = null;
      b.dataUrl = "";
    }
  } else {
    b.image = null;
    b.dataUrl = "";
    b.name = "";
  }
};

const download = (filename: string, text: string, type: string): void => {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

// --- wiring ---

const controls = document.getElementById("controls")!;
const viewport = document.getElementById("viewport")!;

// Preview: the viewBox EXPANDS to contain everything (canvas, content, and
// the guide image when shown), so large settings never push the drawing out
// of sight; a solid 1px outline marks the canvas (the export frame). Export
// (`build`) keeps the canvas viewBox — output sizes stay consistent.
const rerender = () => {
  const layers = assembleLayers();
  const underlay = makeUnderlay();
  const svg = renderScene(scene(canvasBounds(), layers, underlay, state.background ?? undefined));

  let box: ContentBounds | null = layersBounds(layers.filter((l) => l.visible));
  if (underlay) {
    // include the guide image's transformed corners
    const t = underlay.transform;
    const pts = [
      { x: 0, y: 0 },
      { x: underlay.widthPx, y: 0 },
      { x: 0, y: underlay.heightPx },
      { x: underlay.widthPx, y: underlay.heightPx },
    ].map((p) => ({
      x: t.a * p.x + t.c * p.y + t.e,
      y: t.b * p.x + t.d * p.y + t.f,
    }));
    const b = box ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const p of pts) {
      b.minX = Math.min(b.minX, p.x);
      b.minY = Math.min(b.minY, p.y);
      b.maxX = Math.max(b.maxX, p.x);
      b.maxY = Math.max(b.maxY, p.y);
    }
    box = b;
  }
  viewport.innerHTML = previewDocument(svg, box, canvasBounds());
};

// "function" layers are line-like for parametric/polar specs and
// placement-like for "circles" specs (peek only reads the JSON "kind").
const isLineMode = (ls: LayerState) =>
  ls.mode === "styled-line" || ls.mode === "harmonograph" ||
  (ls.mode === "function" && peekFunctionKind(ls.func.source) !== "circles");

// One style property block: source select (loop/bitmap) + the matching editor.
type StyleKey = "color" | "outline" | "size" | "opacity" | "width";

const propertyBlock = (
  ls: LayerState,
  title: string,
  key: StyleKey,
  valueKind: { kind: "color" } | { kind: "number"; min: number; max: number; step: number },
): HTMLElement => {
  const wrap = document.createElement("div");

  const rebuild = () => {
    wrap.innerHTML = "";
    wrap.append(
      selectControl(`${title} source`, ls.sources[key], [
        ["loop", "Loop / stops"],
        ["bitmap", "Bitmap image"],
      ] as const, (v) => {
        ls.sources[key] = v;
        rebuild();
        rerender();
      }),
    );

    if (ls.sources[key] === "loop") {
      wrap.append(loopEditor(title, ls.loops[key] as LoopUIState<string | number>, valueKind, rerender));
    } else if (!state.bitmap.image) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "Load an image in the Scene tab's Bitmap guide section.";
      wrap.append(hint);
    } else if (valueKind.kind === "number" && key !== "color" && key !== "outline") {
      const box = document.createElement("div");
      box.className = "loop-editor";
      const r = ls.bitmapRange[key];
      box.append(
        numberRow("Value at black", r.min, 0.05, (v) => { r.min = v; rerender(); }),
        numberRow("Value at white", r.max, 0.05, (v) => { r.max = v; rerender(); }),
      );
      wrap.append(box);
    }
  };

  rebuild();
  return wrap;
};

// A Style-tab property as a ONE-LINE summary row (title + gradient strip /
// range text) that expands to the full block on click. Expansion is
// EXCLUSIVE — opening one property collapses the others — so at most one
// loop editor is on screen at a time (§12.1(a)).
const propertyRow = (
  ls: LayerState,
  title: string,
  key: "color" | "size" | "opacity" | "width",
  valueKind: { kind: "color" } | { kind: "number"; min: number; max: number; step: number },
): HTMLElement => {
  const row = document.createElement("div");
  row.className = "prop-row";
  const expanded = state.ui.styleOpen === key;

  const head = document.createElement("div");
  head.className = "prop-head";
  head.title = expanded ? "Collapse" : "Click to edit";
  const t = document.createElement("span");
  t.className = "prop-title";
  t.textContent = title;
  head.append(t);

  const loop = ls.loops[key];
  const source = ls.sources[key];
  if (key === "color" && source === "loop" && loop.enabled) {
    // colour loops summarise as the actual gradient
    const chip = document.createElement("span");
    chip.className = "grad-chip";
    chip.style.background = loopGradientCSS(ls.loops.color);
    head.append(chip);
  }
  const sum = document.createElement("span");
  sum.className = "prop-sum";
  sum.textContent =
    key !== "color" && source === "loop" && loop.enabled
      ? `${numberLoopRange(ls.loops[key] as LoopUIState<number>)} · ${loop.loopLength} pts · ${loop.mode}`
      : key === "color" && source === "loop" && loop.enabled
        ? `${loop.loopLength} pts · ${loop.mode}`
        : propertySummaryText(source, loop);
  head.append(sum);

  head.addEventListener("click", () => {
    state.ui.styleOpen = expanded ? null : key;
    buildControls();
  });
  row.append(head);

  if (expanded) {
    const body = document.createElement("div");
    body.className = "prop-body";
    body.append(propertyBlock(ls, title, key, valueKind));
    row.append(body);
  }
  return row;
};

// Outline (shape stroke) summary row — sits in the Appearance group beside
// Fill. A checkbox enables it; the row expands to a match-fill toggle plus
// the outline-colour and outline-width property blocks (full drivers).
const outlineRow = (ls: LayerState): HTMLElement => {
  const row = document.createElement("div");
  row.className = "prop-row";
  const expanded = state.ui.styleOpen === "outline";

  const head = document.createElement("div");
  head.className = "prop-head";

  const en = document.createElement("input");
  en.type = "checkbox";
  en.checked = ls.outline.enabled;
  en.title = "Enable outline";
  en.addEventListener("click", (e) => e.stopPropagation());
  en.addEventListener("change", () => {
    ls.outline.enabled = en.checked;
    if (en.checked && state.ui.styleOpen === null) state.ui.styleOpen = "outline";
    buildControls();
    rerender();
  });

  const t = document.createElement("span");
  t.className = "prop-title";
  t.textContent = "Outline";
  head.append(en, t);

  if (ls.outline.enabled && !ls.outline.matchFill &&
      ls.sources.outline === "loop" && ls.loops.outline.enabled) {
    const chip = document.createElement("span");
    chip.className = "grad-chip";
    chip.style.background = loopGradientCSS(ls.loops.outline);
    head.append(chip);
  }
  const sum = document.createElement("span");
  sum.className = "prop-sum";
  sum.textContent = !ls.outline.enabled
    ? "off"
    : ls.outline.matchFill
      ? "match fill"
      : propertySummaryText(ls.sources.outline, ls.loops.outline);
  head.append(sum);

  head.addEventListener("click", () => {
    state.ui.styleOpen = expanded ? null : "outline";
    buildControls();
  });
  row.append(head);

  if (expanded) {
    const body = document.createElement("div");
    body.className = "prop-body";
    body.append(
      checkbox("Match fill colour", ls.outline.matchFill, (v) => {
        ls.outline.matchFill = v;
        buildControls();
        rerender();
      }),
    );
    if (!ls.outline.matchFill) {
      body.append(propertyBlock(ls, "Outline", "outline", { kind: "color" }));
    }
    body.append(
      propertyBlock(ls, "Outline width", "width", { kind: "number", min: 0.1, max: 8, step: 0.1 }),
    );
    if (!ls.outline.enabled) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "Enable the outline (the checkbox) to draw it.";
      body.append(hint);
    }
    row.append(body);
  }
  return row;
};

// Read-only piece-colour summary in the Style tab's Appearance group — keeps
// the two "colour" places visible together; clicking jumps to the Pieces
// editor in the Pattern tab.
const pieceColourSummaryRow = (ls: LayerState): HTMLElement => {
  const row = document.createElement("div");
  row.className = "prop-row";
  const head = document.createElement("div");
  head.className = "prop-head";
  head.title = "Edit piece colours in the Pattern tab";

  const t = document.createElement("span");
  t.className = "prop-title";
  t.textContent = "Pieces";
  const strip = document.createElement("span");
  strip.style.cssText = "display:flex; gap:3px; flex:1;";
  for (const piece of ls.pieces) {
    const sw = pieceColorSummary(piece.color);
    const cell = document.createElement("span");
    cell.style.cssText =
      "width:16px;height:16px;border-radius:3px;border:0.5px solid var(--color-border-tertiary);";
    if (sw.css) cell.style.background = sw.css;
    else cell.textContent = sw.label === "layer" ? "=" : "▦";
    cell.title = sw.label;
    strip.append(cell);
  }
  const sum = document.createElement("span");
  sum.className = "prop-sum";
  sum.textContent = `${ls.pieces.length} pieces →`;
  head.append(t, strip, sum);
  head.addEventListener("click", () => {
    state.ui.tab = "pattern";
    buildControls();
  });
  row.append(head);
  return row;
};

// --- pieces: combine several shapes into one repeating motif (§5.3) ---

const shapeOptions = (selected: string): HTMLSelectElement => {
  const sel = document.createElement("select");
  for (const name of SHAPE_NAMES) {
    const o = document.createElement("option");
    o.value = name; o.textContent = name;
    if (name === selected) o.selected = true;
    sel.append(o);
  }
  for (const s of state.customShapes) {
    const o = document.createElement("option");
    o.value = s.id; o.textContent = `${s.name} (imported)`;
    if (s.id === selected) o.selected = true;
    sel.append(o);
  }
  return sel;
};

// A compact unlabelled number cell for the pieces table.
const cellNum = (
  value: number,
  step: number,
  title: string,
  onChange: (v: number) => void,
): HTMLInputElement => {
  const input = document.createElement("input");
  input.type = "number";
  input.className = "piece-num";
  input.step = String(step);
  input.value = String(value);
  input.title = title;
  input.addEventListener("change", () => onChange(Number(input.value)));
  return input;
};

// The colour detail for ONE piece — the same driver choices as a layer:
// inherit, own index loop, bitmap sample, or fixed.
const pieceColorDetail = (
  ls: LayerState,
  piece: PieceState,
  rebuild: () => void,
): HTMLElement => {
  const box = document.createElement("div");
  box.className = "loop-editor piece-detail";

  box.append(
    selectControl("Colour", piece.color.kind, [
      ["layer", "Layer colour"],
      ["loop", "Own loop / stops"],
      ["bitmap", "Bitmap image"],
      ["fixed", "Fixed colour"],
    ] as const, (v) => {
      piece.color =
        v === "fixed"
          ? { kind: "fixed", value: piece.color.kind === "fixed" ? piece.color.value : "#3b6ea5" }
          : v === "loop"
            ? {
                kind: "loop",
                loop: piece.color.kind === "loop"
                  ? piece.color.loop
                  : structuredClone(ls.loops.color), // seed from the layer's loop
              }
            : v === "bitmap"
              ? { kind: "bitmap" }
              : { kind: "layer" };
      rebuild();
      rerender();
    }),
  );
  if (piece.color.kind === "fixed") {
    const c = piece.color;
    box.append(colorInput("Piece colour", c.value, (v) => { c.value = v; rerender(); }));
  } else if (piece.color.kind === "loop") {
    box.append(
      loopEditor("Piece colour", piece.color.loop as LoopUIState<string | number>,
        { kind: "color" }, rerender),
    );
  } else if (piece.color.kind === "bitmap" && !state.bitmap.image) {
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "Load an image in the Scene tab's Bitmap guide section.";
    box.append(hint);
  }
  return box;
};

// Pieces as a COMPACT TABLE (§12.1(e)): one row per piece — shape · dx · dy ·
// rot° · ×size · colour — with the colour cell expanding the full editor
// below the row (exclusive: one piece's colour open at a time).
const piecesSection = (ls: LayerState): HTMLElement => {
  const wrap = document.createElement("div");

  const rebuild = () => {
    wrap.innerHTML = "";

    if (ls.pieces.length > 0) {
      const table = document.createElement("div");
      table.className = "piece-table";

      const headRow = document.createElement("div");
      headRow.className = "piece-row piece-head";
      for (const text of ["shape", "dx", "dy", "rot°", "× size", "col", ""]) {
        const s = document.createElement("span");
        s.textContent = text;
        headRow.append(s);
      }
      table.append(headRow);

      ls.pieces.forEach((piece, i) => {
        const row = document.createElement("div");
        row.className = "piece-row";

        const sel = shapeOptions(piece.shapeName);
        sel.className = "piece-shape";
        sel.title = "Piece shape";
        sel.addEventListener("change", () => {
          piece.shapeName = sel.value;
          rerender();
        });

        const colSum = pieceColorSummary(piece.color);
        const colBtn = document.createElement("button");
        colBtn.type = "button";
        colBtn.className = "piece-color";
        colBtn.title = `Colour: ${colSum.label} — click to edit`;
        if (colSum.css) colBtn.style.background = colSum.css;
        else colBtn.textContent = colSum.label === "layer" ? "=" : "▦";
        colBtn.addEventListener("click", () => {
          state.ui.pieceOpen = state.ui.pieceOpen === i ? null : i;
          rebuild();
        });

        row.append(
          sel,
          cellNum(piece.dx, 0.05, "Offset X (cell units)", (v) => { piece.dx = v; rerender(); }),
          cellNum(piece.dy, 0.05, "Offset Y (cell units)", (v) => { piece.dy = v; rerender(); }),
          cellNum(piece.rotationDeg, 5, "Rotation (°)", (v) => { piece.rotationDeg = v; rerender(); }),
          cellNum(piece.size, 0.05, "Size (× layer size)", (v) => {
            piece.size = Math.max(0.01, v);
            rerender();
          }),
          colBtn,
          iconButton("×", "Remove piece", () => {
            ls.pieces.splice(i, 1);
            state.ui.pieceOpen = null;
            rebuild();
            rerender();
          }),
        );
        table.append(row);

        if (state.ui.pieceOpen === i) {
          table.append(pieceColorDetail(ls, piece, rebuild));
        }
      });
      wrap.append(table);
    }

    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-stop";
    add.textContent = "+ piece";
    add.addEventListener("click", () => {
      ls.pieces.push({
        shapeName: ls.shapeName, dx: 0, dy: 0, rotationDeg: 0, size: 1,
        color: { kind: "layer" },
      });
      rebuild();
      rerender();
    });
    wrap.append(add);

    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = ls.pieces.length === 0
      ? "No pieces: the layer places its single Shape. Add pieces to build a multi-shape motif stamped at every grid point — offsets are in cell units, so the motif scales (and keeps tiling) with the grid. Try the Seed of Life preset."
      : "Offsets are fractions of the grid cell; sizes are × the layer's size; the motif repeats at every placement and rotates with it.";
    wrap.append(hint);
  };

  rebuild();
  return wrap;
};

// --- jiggle: seeded random variation per placement ---

const jiggleSection = (ls: LayerState): HTMLElement => {
  const wrap = document.createElement("div");
  const j = ls.jiggle;

  if (!isLineMode(ls)) {
    wrap.append(
      slider("Position (± mm)", j.position, 0, 20, 0.5, (v) => { j.position = v; rerender(); }),
    );
  }
  wrap.append(
    slider(isLineMode(ls) ? "Width (± %)" : "Size (± %)", Math.round(j.size * 100), 0, 100, 5, (v) => {
      j.size = v / 100;
      rerender();
    }),
    slider("Colour (± hue °)", j.colour, 0, 180, 5, (v) => { j.colour = v; rerender(); }),
    slider("Opacity (±)", j.opacity, 0, 1, 0.05, (v) => { j.opacity = v; rerender(); }),
  );

  const row = document.createElement("div");
  row.className = "btn-row";
  const reroll = document.createElement("button");
  reroll.type = "button";
  reroll.textContent = `Re-roll (seed ${j.seed})`;
  reroll.title = "Pick a new random variation (the seed is saved with the scene)";
  reroll.addEventListener("click", () => {
    j.seed = Math.floor(Math.random() * 0x7fffffff);
    reroll.textContent = `Re-roll (seed ${j.seed})`;
    rerender();
  });
  row.append(reroll);
  wrap.append(row);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent =
    "Random per shape, on top of loops/bitmap. Seeded: the same scene always renders the same — re-roll for a new variation.";
  wrap.append(hint);

  return wrap;
};

// --- the layers panel ---

const iconButton = (text: string, title: string, onClick: () => void, disabled = false): HTMLButtonElement => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.title = title;
  b.disabled = disabled;
  b.addEventListener("click", (e) => {
    e.stopPropagation(); // don't also trigger row selection
    onClick();
  });
  return b;
};

const layersSection = (): HTMLElement => {
  const wrap = document.createElement("div");

  state.layers.forEach((ls, i) => {
    const row = document.createElement("div");
    row.className = "layer-row" + (ls.id === state.activeId ? " active" : "");
    row.title = "Click to edit this layer";
    row.addEventListener("click", () => {
      if (state.activeId !== ls.id) {
        state.activeId = ls.id;
        buildControls();
      }
    });

    const vis = document.createElement("input");
    vis.type = "checkbox";
    vis.checked = ls.visible;
    vis.title = "Show / hide layer";
    vis.addEventListener("click", (e) => e.stopPropagation());
    vis.addEventListener("change", () => {
      ls.visible = vis.checked;
      rerender();
    });

    const name = document.createElement("input");
    name.type = "text";
    name.value = ls.name;
    name.className = "layer-name";
    name.title = "Layer name";
    name.addEventListener("click", (e) => e.stopPropagation());
    name.addEventListener("change", () => {
      ls.name = name.value.trim() || ls.name;
      buildControls(); // labels elsewhere show the layer name
    });

    const move = (di: number) => {
      const j = i + di;
      if (j < 0 || j >= state.layers.length) return;
      const arr = state.layers;
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
      buildControls();
      rerender();
    };

    row.append(
      vis,
      name,
      iconButton("↑", "Move up (drawn earlier)", () => move(-1), i === 0),
      iconButton("↓", "Move down (drawn later)", () => move(1), i === state.layers.length - 1),
      iconButton("⧉", "Duplicate layer", () => {
        const copy = mergeLayer(
          { ...structuredClone(ls), id: undefined, name: `${ls.name} copy` },
          validShapeNames(),
        );
        state.layers.splice(i + 1, 0, copy);
        state.activeId = copy.id;
        buildControls();
        rerender();
      }),
      iconButton("×", "Delete layer", () => {
        state.layers.splice(i, 1);
        if (state.activeId === ls.id) state.activeId = (state.layers[Math.max(0, i - 1)] ?? state.layers[0])!.id;
        buildControls();
        rerender();
      }, state.layers.length <= 1),
    );
    wrap.append(row);
  });

  const add = document.createElement("button");
  add.type = "button";
  add.className = "add-stop";
  add.textContent = "+ layer";
  add.addEventListener("click", () => {
    const ls = newLayerState(`Layer ${state.layers.length + 1}`);
    state.layers.push(ls);
    state.activeId = ls.id;
    buildControls();
    rerender();
  });
  wrap.append(add);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Layers draw top → bottom; later layers sit on top.";
  wrap.append(hint);

  return wrap;
};

// --- file: SVG export, scene save / load ---

// Open a scene file (File menu → Open). A hidden <input type=file> is created
// on demand and clicked; on pick, the scene replaces the current document.
const openSceneFile = (): void => {
  const loadInput = document.createElement("input");
  loadInput.type = "file";
  loadInput.accept = ".json,application/json";
  loadInput.style.display = "none";
  loadInput.addEventListener("change", async () => {
    const f = loadInput.files?.[0];
    loadInput.value = "";
    if (!f) return;
    try {
      const doc = parseScene(await f.text());
      await applyDocument(doc);
      buildControls();
      rerender();
    } catch (err) {
      alert(`Could not load scene: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  document.body.append(loadInput);
  loadInput.click();
  loadInput.remove();
};

// Start a new scene from a preset (the left rail). Replaces the current scene
// immediately — no confirm prompt.
const applyPreset = async (id: string): Promise<void> => {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return;
  await applyDocument(preset.make());
  buildControls();
  rerender();
};


// --- bitmap guide (scene-level) ---

const bitmapSection = (): HTMLElement => {
  const wrap = document.createElement("div");
  const b = state.bitmap;

  const rebuild = () => {
    wrap.innerHTML = "";

    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/*";
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      const loaded = await loadImageFile(f);
      b.image = loaded.image;
      b.dataUrl = loaded.dataUrl;
      b.name = f.name;
      // span the canvas by default, centred
      b.widthMM = state.canvas.width;
      b.cx = state.canvas.width / 2;
      b.cy = state.canvas.height / 2;
      b.rotationDeg = 0;
      rebuild();
      rerender();
    });
    wrap.append(field(b.image ? `Image: ${b.name}` : "Load image", file));

    if (b.image) {
      const show = document.createElement("input");
      show.type = "checkbox";
      show.checked = b.show;
      show.addEventListener("change", () => { b.show = show.checked; rerender(); });
      const showLabel = document.createElement("label");
      showLabel.className = "check";
      showLabel.append(show, document.createTextNode(" Show beneath drawing"));
      const showField = document.createElement("div");
      showField.className = "field";
      showField.append(showLabel);
      wrap.append(showField);

      wrap.append(
        slider("Image opacity", b.opacity, 0.05, 1, 0.05, (v) => { b.opacity = v; rerender(); }),
        slider("Centre X (mm)", b.cx, -200, 400, 1, (v) => { b.cx = v; rerender(); }),
        slider("Centre Y (mm)", b.cy, -200, 400, 1, (v) => { b.cy = v; rerender(); }),
        slider("Width (mm)", b.widthMM, 10, 600, 5, (v) => { b.widthMM = v; rerender(); }),
        slider("Rotation (°)", b.rotationDeg, -180, 180, 1, (v) => { b.rotationDeg = v; rerender(); }),
      );

      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "On the canvas: drag = move · shift+drag = rotate · scroll = resize";
      wrap.append(hint);
    }
  };

  rebuild();
  return wrap;
};

// --- direct manipulation of the guide image on the canvas ---

const screenToMM = (clientX: number, clientY: number): { x: number; y: number } | null => {
  const svgEl = viewport.querySelector("svg");
  if (!svgEl) return null;
  const r = svgEl.getBoundingClientRect();
  // the preview viewBox may be EXPANDED beyond the canvas — read the real one
  const vb = (svgEl as SVGSVGElement).viewBox.baseVal;
  if (!vb || vb.width <= 0 || vb.height <= 0) return null;
  const s = Math.min(r.width / vb.width, r.height / vb.height);
  if (s <= 0) return null;
  const ox = r.left + (r.width - vb.width * s) / 2;
  const oy = r.top + (r.height - vb.height * s) / 2;
  return { x: vb.x + (clientX - ox) / s, y: vb.y + (clientY - oy) / s };
};

// Rebuild the control panel shortly after direct manipulation ends, so the
// sliders catch up with the dragged values.
let syncTimer: number | undefined;
const syncControlsSoon = () => {
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(buildControls, 250);
};

const attachImageInteractions = () => {
  type DragState = {
    mode: "move" | "rotate";
    startMM: { x: number; y: number };
    startCx: number; startCy: number;
    startRot: number; startAngle: number;
  };
  let drag: DragState | null = null;

  viewport.addEventListener("pointerdown", (e) => {
    const b = state.bitmap;
    if (!b.image || !b.show) return;
    const mm = screenToMM(e.clientX, e.clientY);
    if (!mm) return;
    drag = e.shiftKey
      ? {
          mode: "rotate", startMM: mm,
          startCx: b.cx, startCy: b.cy,
          startRot: b.rotationDeg,
          startAngle: Math.atan2(mm.y - b.cy, mm.x - b.cx),
        }
      : {
          mode: "move", startMM: mm,
          startCx: b.cx, startCy: b.cy,
          startRot: b.rotationDeg, startAngle: 0,
        };
    viewport.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  viewport.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const b = state.bitmap;
    const mm = screenToMM(e.clientX, e.clientY);
    if (!mm) return;
    if (drag.mode === "move") {
      b.cx = drag.startCx + (mm.x - drag.startMM.x);
      b.cy = drag.startCy + (mm.y - drag.startMM.y);
    } else {
      const a = Math.atan2(mm.y - drag.startCy, mm.x - drag.startCx);
      b.rotationDeg = drag.startRot + ((a - drag.startAngle) * 180) / Math.PI;
    }
    rerender();
  });

  const endDrag = () => {
    if (!drag) return;
    drag = null;
    syncControlsSoon();
  };
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);

  viewport.addEventListener(
    "wheel",
    (e) => {
      const b = state.bitmap;
      if (!b.image || !b.show) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.001);
      b.widthMM = Math.min(2000, Math.max(5, b.widthMM * factor));
      rerender();
      syncControlsSoon();
    },
    { passive: false },
  );
};

const groupHeading = (text: string): HTMLElement => {
  const e = document.createElement("h2");
  e.textContent = text;
  return e;
};

// --- panel sections: collapsible, hideable, with per-mode open memory ---
// Every editing group is registered here so (a) the View menu can offer a
// show/hide toggle for it, and (b) it renders as a collapsible card that
// remembers its open state PER pattern mode — switch tools and the panel
// returns to the working set you last had for that tool. `perMode: false`
// pins the open-state to a single key (scene-level sections).
type SectionDef = { id: string; label: string; defaultOpen: boolean; perMode?: boolean };
const PANEL_SECTIONS: SectionDef[] = [
  { id: "modeParams", label: "Pattern settings", defaultOpen: true },
  { id: "modeParams2", label: "Spacing", defaultOpen: true },
  { id: "shape", label: "Shape", defaultOpen: true },
  { id: "sizeFit", label: "Size & fit", defaultOpen: false },
  { id: "pieces", label: "Pieces (motif)", defaultOpen: false },
  { id: "appearance", label: "Appearance", defaultOpen: true },
  { id: "variation", label: "Variation", defaultOpen: false },
  { id: "canvas", label: "Canvas", defaultOpen: true, perMode: false },
  { id: "bitmap", label: "Bitmap guide", defaultOpen: false, perMode: false },
];
const sectionDef = (id: string): SectionDef =>
  PANEL_SECTIONS.find((s) => s.id === id) ?? { id, label: id, defaultOpen: true };

// Append one registered section to the panel, unless the View menu has hidden
// it. Wraps the children in a collapsible whose open-state key is mode-scoped
// (unless the section is scene-level).
const appendSection = (id: string, title: string, children: HTMLElement[]): void => {
  if (state.hidden[id]) return;
  const def = sectionDef(id);
  const key = def.perMode === false ? `sec:${id}` : `${active().mode}:${id}`;
  if (state.open[key] === undefined) state.open[key] = def.defaultOpen;
  controls.append(collapsible(title, state.open, key, ...children));
};

// --- the tabbed panel (§12.1 redesign): Pattern | Style | Scene ---
// Layers sits above the tabs; Pattern and Style edit the ACTIVE layer, Scene
// is scene-level. File/Edit/View operations live in the top-bar menus. The
// active tab is transient UI state — never serialized.

const PANEL_TABS = [
  ["pattern", "Pattern"],
  ["style", "Style"],
  ["scene", "Scene"],
] as const;

// The active tessellation's schema/params, when the mode is a grid — used to
// GATHER its "scale" control into Size & fit (away from the grid section).
const tessSchemaParams = (
  ls: LayerState,
): { schema: ParamsSchema<Record<string, unknown>>; params: Record<string, unknown> } | null => {
  switch (ls.mode) {
    case "tess-square":
      return { schema: squareTessellation.schema as never, params: ls.tess as never };
    case "tess-triangle":
      return { schema: triangleTessellation.schema as never, params: ls.tri as never };
    case "tess-hex":
      return { schema: hexTessellation.schema as never, params: ls.hex as never };
    case "tess-brick":
      return { schema: brickTessellation.schema as never, params: ls.brick as never };
    default:
      return null;
  }
};

// Any mode's placement-scale schema/params (grids + along-path + spiral
// points), so EVERY scale control lives in Size & fit, not in its mode's
// param section.
const scaleSchemaParams = (
  ls: LayerState,
): { schema: ParamsSchema<Record<string, unknown>>; params: Record<string, unknown> } | null => {
  const tess = tessSchemaParams(ls);
  if (tess) return tess;
  if (ls.mode === "along-path" && alongPathStrategy.schema) {
    return { schema: alongPathStrategy.schema as never, params: ls.along as never };
  }
  if (ls.mode === "spiral-points" && spiralPointsStrategy.schema) {
    return { schema: spiralPointsStrategy.schema as never, params: ls.spiralPts as never };
  }
  if (ls.mode === "ring-aligned" && ringAlignedStrategy.schema) {
    return { schema: ringAlignedStrategy.schema as never, params: ls.ringA as never };
  }
  if (ls.mode === "ring-offset" && ringOffsetStrategy.schema) {
    return { schema: ringOffsetStrategy.schema as never, params: ls.ringO as never };
  }
  return null;
};

// Size & fit — ALL the geometric size controls in one place (§12.1(c)):
// fit-to-grid, the shape size when not fitted, and the placement scale
// (scale-within-cell for grids). Per-placement size MODULATION is the Style
// tab's "Size variation".
const fitCanvasCheckbox = (ls: LayerState): HTMLElement =>
  checkbox("Fit layer to canvas", ls.fitCanvas, (v) => {
    ls.fitCanvas = v;
    rerender();
  });

const sizeFitSection = (ls: LayerState): HTMLElement[] => {
  const out: HTMLElement[] = [fitCanvasCheckbox(ls)];
  if (isRingMode(ls)) {
    // sizes come from the touching-circles geometry; only the multiplier shows
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent =
      "Each circle's size comes from the touching-rings geometry. Circle scale shrinks (<1, breathing room) or grows (>1, overlap) the shapes without moving them.";
    out.push(hint);
    const scaled = scaleSchemaParams(ls);
    if (scaled) out.push(...schemaControls(scaled.schema, scaled.params, rerender, { only: ["scale"] }));
    return out;
  }
  if (isTessMode(ls)) {
    out.push(
      checkbox("Fit shape to grid (exact tiling)", ls.fitToGrid, (v) => {
        ls.fitToGrid = v;
        buildControls();
        rerender();
      }),
    );
    if (ls.fitToGrid) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent =
        "Size follows the cell size — the matching polygon (triangle / square / hexagon) tiles edge-to-edge.";
      out.push(hint);
    }
  }
  // hidden entirely when fit-to-grid derives it (§12.1 decision: no inert controls)
  if (!(isTessMode(ls) && ls.fitToGrid)) {
    out.push(
      slider("Shape size", ls.shapeSize, 1, 20, 0.5, (v) => {
        ls.shapeSize = v;
        rerender();
      }),
    );
  }
  const scaled = scaleSchemaParams(ls);
  if (scaled) {
    out.push(...schemaControls(scaled.schema, scaled.params, rerender, { only: ["scale"] }));
  }
  return out;
};

// "Function (formula)" editor: a JSON spec the user can edit or replace —
// e.g. pasted from an AI conversion of a formula image (the matching prompt
// is in docs/ai-function-prompt.md). Apply re-parses; errors show inline.
const functionSection = (ls: LayerState): HTMLElement => {
  const wrap = document.createElement("div");

  const ta = document.createElement("textarea");
  ta.className = "func-text";
  ta.rows = 12;
  ta.spellcheck = false;
  ta.value = ls.func.source;

  const err = document.createElement("p");
  err.className = "hint func-error";

  const showParseState = () => {
    try {
      parseFunctionSpec(ta.value);
      err.textContent = "";
    } catch (ex) {
      err.textContent = ex instanceof Error ? ex.message : String(ex);
    }
  };
  showParseState();

  const apply = document.createElement("button");
  apply.type = "button";
  apply.textContent = "Apply function";
  apply.addEventListener("click", () => {
    ls.func.source = ta.value;
    showParseState();
    buildControls(); // kind may have flipped line ↔ circles
    rerender();
  });
  const applyRow = document.createElement("div");
  applyRow.className = "btn-row";
  applyRow.append(apply);

  wrap.append(ta, err, applyRow);

  wrap.append(
    slider("Scale (mm per unit)", ls.func.scale, 1, 300, 1, (v) => {
      ls.func.scale = v;
      rerender();
    }),
    fitCanvasCheckbox(ls), // fit overrides the scale slider's framing
  );
  if (peekFunctionKind(ls.func.source) !== "circles") {
    wrap.append(
      slider("Line pieces", ls.line.pieces, 10, 600, 10, (v) => {
        ls.line.pieces = v;
        rerender();
      }),
    );
  }

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent =
    "kinds: parametric x(t),y(t) · polar r(theta) · circles x(t),y(t),r(t). " +
    "Expressions use explicit *, ^ for powers, pi, and sin/cos/tan/sqrt/abs/exp/log/min/max/pow. " +
    "The drawing auto-centres; lower \"samples\" for a faster preview.";
  wrap.append(hint);

  return wrap;
};

const buildPatternTab = (ls: LayerState): void => {
  const modeSel = document.createElement("select");
  for (const [val, label] of [
    ["harmonograph", "Harmonograph line"],
    ["styled-line", "Styled line (spiral)"],
    ["along-path", "Along path (spiral)"],
    ["spiral-points", "Spiral points (phyllotaxis)"],
    ["function", "Function (formula)"],
    ["ring-aligned", "Rings of circles (aligned)"],
    ["ring-offset", "Rings of circles (offset)"],
    ["tess-square", "Square tessellation"],
    ["tess-triangle", "Triangle tessellation"],
    ["tess-hex", "Hexagon tessellation"],
    ["tess-brick", "Brick / offset tessellation"],
  ] as const) {
    const o = document.createElement("option");
    o.value = val; o.textContent = label;
    if (val === ls.mode) o.selected = true;
    modeSel.append(o);
  }
  modeSel.addEventListener("change", () => {
    ls.mode = modeSel.value as LayerMode;
    buildControls();
    rerender();
  });
  controls.append(field(`Pattern type — ${ls.name}`, modeSel));

  if (ls.mode === "function") {
    appendSection("modeParams", "Function (formula)", [functionSection(ls)]);
    return; // shape/size/pieces don't apply — the formula IS the geometry
  }

  // Per-pattern tailoring: lead with the geometry that DEFINES this pattern
  // (the "style of pattern being worked on"), then shape, sizing, pieces.
  appendModeParams(ls);

  if (!isLineMode(ls)) {
    appendSection("shape", "Shape", [shapePicker(ls)]);
    appendSection("sizeFit", "Size & fit", sizeFitSection(ls));
    appendSection(
      "pieces",
      ls.pieces.length > 0 ? `Pieces (motif) — ${ls.pieces.length}` : "Pieces (motif)",
      [piecesSection(ls)],
    );
  } else {
    // line modes have no shape; still offer fit (e.g. an overflowing harmonograph)
    appendSection("sizeFit", "Size & fit", [fitCanvasCheckbox(ls)]);
  }
};

// Shape picker + SVG import (placement modes). Extracted so the Pattern tab
// can lead with the mode's defining params and place the shape afterwards.
const shapePicker = (ls: LayerState): HTMLElement => {
  const box = document.createElement("div");
  const shapeSel = document.createElement("select");
  for (const name of SHAPE_NAMES) {
    const o = document.createElement("option");
    o.value = name; o.textContent = name;
    if (name === ls.shapeName) o.selected = true;
    shapeSel.append(o);
  }
  for (const s of state.customShapes) {
    const o = document.createElement("option");
    o.value = s.id; o.textContent = `${s.name} (imported)`;
    if (s.id === ls.shapeName) o.selected = true;
    shapeSel.append(o);
  }
  shapeSel.addEventListener("change", () => {
    ls.shapeName = shapeSel.value;
    rerender();
  });

  const importInput = document.createElement("input");
  importInput.type = "file";
  importInput.accept = ".svg,image/svg+xml";
  importInput.style.display = "none";
  importInput.addEventListener("change", async () => {
    const f = importInput.files?.[0];
    importInput.value = "";
    if (!f) return;
    try {
      const id = `svg-${Date.now().toString(36)}-${state.customShapes.length}`;
      const shape = shapeFromSvg(await f.text(), id, f.name.replace(/\.svg$/i, ""));
      state.customShapes.push(shape);
      ls.shapeName = id;
      buildControls();
      rerender();
    } catch (err) {
      alert(`Could not import SVG: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.textContent = "Import SVG shape…";
  importBtn.addEventListener("click", () => importInput.click());
  const importRow = document.createElement("div");
  importRow.className = "btn-row";
  importRow.append(importBtn, importInput);

  box.append(field("Shape", shapeSel), importRow);
  return box;
};

// The active mode's generator/placement params — schema-generated, with
// conditional visibility (visibleWhen) hiding inert controls; "scale" is
// gathered into Size & fit, so it's skipped here.
const appendModeParams = (ls: LayerState): void => {
  if (ls.mode === "harmonograph") {
    appendSection("modeParams", harmonographGenerator.label, [
      ...schemaControls(harmonographGenerator.schema, ls.harmono, rerender),
      moreDisclosure(state.open, "pendulums", pendulumEditor(ls.harmono.pendulums, rerender)),
    ]);
  }
  if (ls.mode === "along-path" || ls.mode === "styled-line") {
    const kids = [...schemaControls(spiralGenerator.schema, ls.spiral, rerender)];
    if (ls.mode === "styled-line") {
      kids.push(
        slider("Pieces", ls.line.pieces, 10, 600, 10, (v) => {
          ls.line.pieces = v;
          rerender();
        }),
      );
    }
    appendSection("modeParams", spiralGenerator.label, kids);
  }
  if (ls.mode === "along-path" && alongPathStrategy.schema) {
    appendSection("modeParams2", alongPathStrategy.label,
      schemaControls(alongPathStrategy.schema, ls.along, rerender, { skip: ["scale"] }));
  }
  const tess = tessSchemaParams(ls);
  if (tess && isTessMode(ls)) {
    const label =
      ls.mode === "tess-square" ? squareTessellation.label
      : ls.mode === "tess-triangle" ? triangleTessellation.label
      : ls.mode === "tess-hex" ? hexTessellation.label
      : brickTessellation.label;
    appendSection("modeParams", label,
      schemaControls(tess.schema, tess.params, rerender, { skip: ["scale"] }));
  }
  if (ls.mode === "spiral-points" && spiralPointsStrategy.schema) {
    appendSection("modeParams", spiralPointsStrategy.label,
      schemaControls(spiralPointsStrategy.schema, ls.spiralPts, rerender, { skip: ["scale"] }));
  }
  if (ls.mode === "ring-aligned" && ringAlignedStrategy.schema) {
    appendSection("modeParams", ringAlignedStrategy.label,
      schemaControls(ringAlignedStrategy.schema, ls.ringA, rerender, { skip: ["scale"] }));
  }
  if (ls.mode === "ring-offset" && ringOffsetStrategy.schema) {
    appendSection("modeParams", ringOffsetStrategy.label,
      schemaControls(ringOffsetStrategy.schema, ls.ringO, rerender, { skip: ["scale"] }));
  }
};

const buildStyleTab = (ls: LayerState): void => {
  const line = isLineMode(ls);

  // Appearance — all the COLOUR controls in one place (§12.1 redesign): fill,
  // outline, and (for motifs) the piece-colour summary read together.
  const appearance: HTMLElement[] = [
    propertyRow(ls, line ? "Line colour" : "Fill", "color", { kind: "color" }),
  ];
  if (line) {
    appearance.push(propertyRow(ls, "Line width", "width", { kind: "number", min: 0.1, max: 8, step: 0.1 }));
  } else {
    appearance.push(outlineRow(ls));
    if (ls.pieces.length > 0) appearance.push(pieceColourSummaryRow(ls));
  }
  appendSection("appearance", "Appearance", appearance);

  // Variation — per-placement size/opacity modulation.
  const variation: HTMLElement[] = [];
  if (!line) {
    variation.push(propertyRow(ls, "Size variation", "size", { kind: "number", min: 0.1, max: 3, step: 0.05 }));
  }
  variation.push(propertyRow(ls, "Opacity", "opacity", { kind: "number", min: 0, max: 1, step: 0.05 }));

  const moreKids: HTMLElement[] = [];
  if (!line) {
    moreKids.push(
      selectControl("Loop order", ls.ordering, [
        ["index", "Placement order"],
        ["distance", "Distance from centre"],
      ] as const, (v) => {
        ls.ordering = v;
        rerender();
      }),
    );
  }
  moreKids.push(groupHeading("Jiggle"), jiggleSection(ls));
  variation.push(moreDisclosure(state.open, "stylemore", ...moreKids));
  appendSection("variation", "Variation", variation);
};

const buildSceneTab = (): void => {
  const canvas: HTMLElement[] = [
    numberRow("Width (mm)", state.canvas.width, 10, (v) => {
      state.canvas.width = Math.max(10, v);
      rerender();
    }),
    numberRow("Height (mm)", state.canvas.height, 10, (v) => {
      state.canvas.height = Math.max(10, v);
      rerender();
    }),
    checkbox("Fit whole drawing to canvas", state.fitScene, (v) => {
      state.fitScene = v;
      rerender();
    }),
    checkbox("Fill background", state.background !== null, (v) => {
      state.background = v ? (state.background ?? "#ffffff") : null;
      buildControls();
      rerender();
    }),
  ];
  if (state.background !== null) {
    canvas.push(
      colorInput("Background colour", state.background, (v) => {
        state.background = v;
        rerender();
      }),
    );
  }
  appendSection("canvas", "Canvas", canvas);
  appendSection("bitmap", "Bitmap guide", [bitmapSection()]);
};

// --- application chrome: top bar + left icon tool rail (graphics-app shell) ---
// The rail's creation tools map directly to the active layer's pattern mode, so
// the chrome drives the real document — no parallel state. Tooltips and keyboard
// shortcuts are wired here; styling lives in index.html (Studio Light theme).

const topbar = document.getElementById("topbar")!;
const toolrail = document.getElementById("toolrail")!;

const ICONS: Record<string, string> = {
  logo: '<path d="M12 3 L19 7.5 V16.5 L12 21 L5 16.5 V7.5 Z"/>',
  tess: '<path d="M3 18 L8 8 L13 18 Z"/><path d="M13 18 L18 8 L23 18"/>',
  path: '<path d="M4.5 19.5 L7 18.8 L17.4 8.4 L15 6 L4.5 16.5 Z"/><path d="M14.7 6.3 L17.7 9.3"/>',
  curve: '<path d="M3 14 C7 14 7 8 11 8 C15 8 15 14 19 14"/><circle cx="3" cy="14" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="14" r="1.5" fill="currentColor" stroke="none"/>',
  rings: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  points: '<g fill="currentColor" stroke="none"><circle cx="12" cy="12" r="1.3"/><circle cx="15" cy="11" r="1.3"/><circle cx="14.5" cy="14.2" r="1.3"/><circle cx="11.4" cy="15" r="1.3"/><circle cx="9" cy="13" r="1.3"/><circle cx="9.3" cy="9.8" r="1.3"/><circle cx="12" cy="8.3" r="1.3"/><circle cx="17.4" cy="13.6" r="1.2"/><circle cx="15.8" cy="16.8" r="1.2"/><circle cx="8.2" cy="16.4" r="1.2"/><circle cx="6.7" cy="10.6" r="1.2"/><circle cx="10.6" cy="6.3" r="1.2"/></g>',
  fx: '<path d="M5 18 C5 9 8 6 12 6"/><path d="M3.5 12 H10"/><path d="M13.5 9 L19.5 17 M19.5 9 L13.5 17"/>',
  fit: '<path d="M4 9 V5 H9"/><path d="M15 5 H20 V10"/><path d="M20 15 V19 H15"/><path d="M9 19 H4 V14"/>',
  export: '<path d="M12 4 V14"/><path d="M8 10.5 L12 14 L16 10.5"/><path d="M5 19 H19"/>',
  save: '<path d="M5 5 H16 L19 8 V19 H5 Z"/><path d="M8 5 V9 H15 V5"/><rect x="8.5" y="13" width="7" height="4"/>',
};

const svgIcon = (name: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;

// The left rail is the gallery of starter presets (each loads a fresh scene).
// Icon is chosen by pattern family; the tooltip carries the preset's own label.
// Order groups families together (grids, path/curve, rings, points, formula).
const RAIL_PRESETS: { id: string; icon: string }[] = [
  { id: "hex-mosaic", icon: "tess" },
  { id: "triangle-facets", icon: "tess" },
  { id: "square-grid", icon: "tess" },
  { id: "seed-of-life", icon: "tess" },
  { id: "spiral-beads", icon: "path" },
  { id: "styled-spiral-line", icon: "curve" },
  { id: "harmonograph-ribbon", icon: "curve" },
  { id: "aligned-rings", icon: "rings" },
  { id: "offset-rings", icon: "rings" },
  { id: "phyllotaxis-bloom", icon: "points" },
  { id: "function-rose", icon: "fx" },
];

const exportSvgFile = (): void =>
  download("pattern.svg", resizeSvgDocument(build(state.includeImage)), "image/svg+xml");
const saveSceneFile = (): void =>
  download("pattern-scene.json", serializeScene(toDocument(state.includeImage)), "application/json");

const railButton = (tip: string, icon: string, onClick: () => void, active = false): HTMLButtonElement => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tool" + (active ? " active" : "");
  b.dataset.tip = tip;
  b.innerHTML = svgIcon(icon);
  b.addEventListener("click", onClick);
  return b;
};

// --- layer / edit operations (shared by the Edit menu and the layers list) ---

const addLayer = (): void => {
  const ls = newLayerState(`Layer ${state.layers.length + 1}`);
  state.layers.push(ls);
  state.activeId = ls.id;
  buildControls();
  rerender();
};

const duplicateActiveLayer = (): void => {
  const ls = active();
  const i = state.layers.indexOf(ls);
  const copy = mergeLayer(
    { ...structuredClone(ls), id: undefined, name: `${ls.name} copy` },
    validShapeNames(),
  );
  state.layers.splice(i + 1, 0, copy);
  state.activeId = copy.id;
  buildControls();
  rerender();
};

const deleteActiveLayer = (): void => {
  if (state.layers.length <= 1) return;
  const i = state.layers.indexOf(active());
  state.layers.splice(i, 1);
  state.activeId = (state.layers[Math.max(0, i - 1)] ?? state.layers[0])!.id;
  buildControls();
  rerender();
};

const rerollActiveJiggle = (): void => {
  active().jiggle.seed = Math.floor(Math.random() * 0x7fffffff);
  buildControls();
  rerender();
};

// --- top-bar dropdown menus (File / Edit / View) ---
// The panel rebuilds from state on every change, so menus follow the same
// rule: `state.ui.menuOpen` records which menu is open, and rebuilding the
// chrome re-renders it. Checkbox items leave the menu open (toggle several
// at once); action items close it first, then run.

type MenuItem =
  | { kind: "action"; label: string; run: () => void; disabled?: boolean }
  | { kind: "checkbox"; label: string; checked: boolean; toggle: () => void }
  | { kind: "sep" }
  | { kind: "header"; label: string };

type MenuId = "file" | "edit" | "view";

const closeMenus = (): void => {
  if (state.ui.menuOpen !== null) {
    state.ui.menuOpen = null;
    buildChrome();
  }
};

let menuDismissAttached = false;
const attachMenuDismiss = (): void => {
  if (menuDismissAttached) return;
  menuDismissAttached = true;
  document.addEventListener("click", (e) => {
    const t = e.target as HTMLElement | null;
    if (state.ui.menuOpen !== null && !t?.closest(".menu")) closeMenus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenus();
  });
};

const buildMenu = (id: MenuId, label: string, items: MenuItem[]): HTMLElement => {
  const open = state.ui.menuOpen === id;
  const wrap = document.createElement("div");
  wrap.className = "menu" + (open ? " open" : "");

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "menu-btn" + (open ? " active" : "");
  btn.textContent = label;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    state.ui.menuOpen = open ? null : id;
    buildChrome();
  });
  wrap.append(btn);

  if (!open) return wrap;

  const pop = document.createElement("div");
  pop.className = "menu-pop";
  for (const it of items) {
    if (it.kind === "sep") {
      const s = document.createElement("div");
      s.className = "menu-sep";
      pop.append(s);
      continue;
    }
    if (it.kind === "header") {
      const h = document.createElement("div");
      h.className = "menu-header";
      h.textContent = it.label;
      pop.append(h);
      continue;
    }
    const mi = document.createElement("button");
    mi.type = "button";
    mi.className = "menu-item";
    if (it.kind === "checkbox") {
      mi.innerHTML =
        `<span class="menu-tick">${it.checked ? "✓" : ""}</span><span>${it.label}</span>`;
      mi.addEventListener("click", (e) => {
        e.stopPropagation();
        it.toggle();
        buildControls(); // reflect hidden/shown sections; keeps the menu open
      });
    } else {
      mi.textContent = it.label;
      if (it.disabled) mi.disabled = true;
      mi.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenus();
        it.run();
      });
    }
    pop.append(mi);
  }
  wrap.append(pop);
  return wrap;
};

// Open / collapse every registered section for the current view at once.
const setAllSections = (open: boolean): void => {
  for (const s of PANEL_SECTIONS) {
    const key = s.perMode === false ? `sec:${s.id}` : `${active().mode}:${s.id}`;
    state.open[key] = open;
  }
  buildControls();
};

const fileMenuItems = (): MenuItem[] => [
  { kind: "action", label: "Save scene…", run: saveSceneFile },
  { kind: "action", label: "Open scene…", run: openSceneFile },
  { kind: "action", label: "Export SVG…", run: exportSvgFile },
  { kind: "sep" },
  {
    kind: "checkbox",
    label: "Include guide image in save / export",
    checked: state.includeImage,
    toggle: () => { state.includeImage = !state.includeImage; },
  },
];

const editMenuItems = (): MenuItem[] => [
  { kind: "action", label: "Add layer", run: addLayer },
  { kind: "action", label: "Duplicate layer", run: duplicateActiveLayer },
  { kind: "action", label: "Delete layer", run: deleteActiveLayer, disabled: state.layers.length <= 1 },
  { kind: "sep" },
  { kind: "action", label: "Re-roll variation (active layer)", run: rerollActiveJiggle },
];

const viewMenuItems = (): MenuItem[] => [
  { kind: "header", label: "Panels" },
  {
    kind: "checkbox",
    label: "Layers panel",
    checked: !state.hidden.layers,
    toggle: () => { state.hidden.layers = !state.hidden.layers; },
  },
  { kind: "sep" },
  { kind: "header", label: "Sections" },
  ...PANEL_SECTIONS.map((s): MenuItem => ({
    kind: "checkbox",
    label: s.label,
    checked: !state.hidden[s.id],
    toggle: () => { state.hidden[s.id] = !state.hidden[s.id]; },
  })),
  { kind: "sep" },
  { kind: "action", label: "Expand all sections", run: () => setAllSections(true) },
  { kind: "action", label: "Collapse all sections", run: () => setAllSections(false) },
  { kind: "sep" },
  { kind: "action", label: "Fit to view", run: () => rerender() },
];

const buildChrome = (): void => {
  attachMenuDismiss();
  // top bar -------------------------------------------------------------
  topbar.innerHTML = "";
  const brand = document.createElement("div");
  brand.className = "brand";
  brand.innerHTML =
    `<span class="logo">${svgIcon("logo")}</span><span class="brand-name">Pattern Maker</span>`;
  const menubar = document.createElement("nav");
  menubar.className = "menubar";
  menubar.setAttribute("aria-label", "Menus");
  menubar.append(
    buildMenu("file", "File", fileMenuItems()),
    buildMenu("edit", "Edit", editMenuItems()),
    buildMenu("view", "View", viewMenuItems()),
  );
  const spacer = document.createElement("div");
  spacer.className = "topbar-spacer";
  topbar.append(brand, menubar, spacer);

  // tool rail — a gallery of starter presets (replaces the old mode tools) ---
  toolrail.innerHTML = "";
  for (const p of RAIL_PRESETS) {
    const label = PRESETS.find((x) => x.id === p.id)?.label ?? p.id;
    toolrail.append(railButton(label, p.icon, () => { void applyPreset(p.id); }));
  }
  const div = document.createElement("div");
  div.className = "rail-div";
  toolrail.append(div);
  toolrail.append(railButton("Fit to view  (0)", "fit", rerender));
  const grow = document.createElement("div");
  grow.className = "rail-spacer";
  toolrail.append(grow);
  toolrail.append(railButton("Export SVG  (E)", "export", exportSvgFile));
};

const buildControls = () => {
  controls.innerHTML = "";
  buildChrome();

  const ls = active();

  // status pills (zoom mode + units) — moved here from the top bar
  const status = document.createElement("div");
  status.className = "panel-status";
  const zoom = document.createElement("span");
  zoom.className = "pill is-static";
  zoom.textContent = "Fit";
  const units = document.createElement("span");
  units.className = "pill is-static";
  units.textContent = "mm";
  status.append(zoom, units);
  controls.append(status);

  // layers panel — hideable (View menu); auto-revealed when >1 layer so you
  // can always switch between layers when they actually exist
  if (!state.hidden.layers || state.layers.length > 1) {
    controls.append(collapsible("Layers", state.open, "layers", layersSection()));
  }

  controls.append(
    tabBar(PANEL_TABS, state.ui.tab, (k) => {
      state.ui.tab = k;
      buildControls();
    }),
  );

  switch (state.ui.tab) {
    case "pattern": buildPatternTab(ls); break;
    case "style": buildStyleTab(ls); break;
    case "scene": buildSceneTab(); break;
  }
};

// Single-key shortcuts (ignored while typing in a field): 0 = fit, E = export.
window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const k = e.key.toUpperCase();
  if (k === "0") { rerender(); return; }
  if (k === "E") { exportSvgFile(); return; }
});

attachImageInteractions();
buildControls();
rerender();
