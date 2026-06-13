// Scene save/load (§9). The save format is PARAMETRIC: it stores each
// layer's generator/placement params, loops, and sources — not the resolved
// geometry — so a loaded scene is fully editable. SVG is an export, not the
// save format. Pure module: no DOM, unit-tested in isolation.

import type { LoopState } from "../core/style/loop.js";
import { defaultLoop } from "../core/style/loop.js";
import type { Shape } from "../core/shape.js";
import type { Path, Segment } from "../core/path.js";
import type { Vec2 } from "../core/vec2.js";
import type { Color } from "../core/style/color.js";
import type { SpiralParams } from "../generate/paths/spiral.js";
import { spiralGenerator } from "../generate/paths/spiral.js";
import type { HarmonographParams } from "../generate/paths/harmonograph.js";
import { harmonographGenerator } from "../generate/paths/harmonograph.js";
import type { AlongPathParams } from "../core/placement/along-path.js";
import { alongPathStrategy } from "../core/placement/along-path.js";
import type { SquareTessParams } from "../core/placement/tessellation/square.js";
import { squareTessellation } from "../core/placement/tessellation/square.js";
import type { TriangleTessParams } from "../core/placement/tessellation/triangular.js";
import { triangleTessellation } from "../core/placement/tessellation/triangular.js";
import type { HexTessParams } from "../core/placement/tessellation/hex.js";
import { hexTessellation } from "../core/placement/tessellation/hex.js";
import type { BrickTessParams } from "../core/placement/tessellation/brick.js";
import { brickTessellation } from "../core/placement/tessellation/brick.js";
import type { SpiralPointsParams } from "../core/placement/spiral-points.js";
import { spiralPointsStrategy } from "../core/placement/spiral-points.js";
import { EXAMPLE_FUNCTION_SOURCE } from "../generate/paths/function-path.js";
import type { RingCirclesParams, RingCirclesOffsetParams } from "../core/placement/ring-circles.js";
import { ringAlignedStrategy, ringOffsetStrategy } from "../core/placement/ring-circles.js";

export type LayerMode =
  | "harmonograph"
  | "styled-line"
  | "along-path"
  | "spiral-points"
  | "function"
  | "ring-aligned"
  | "ring-offset"
  | "tess-square"
  | "tess-triangle"
  | "tess-hex"
  | "tess-brick";

export const LAYER_MODES: readonly LayerMode[] = [
  "harmonograph", "styled-line", "along-path", "spiral-points", "function",
  "ring-aligned", "ring-offset",
  "tess-square", "tess-triangle", "tess-hex", "tess-brick",
];

// The BUILT-IN shapes. A layer's `shapeName` is either one of these or the
// id of an imported shape carried in the document's `shapes` list (§4.3).
export type ShapeName =
  | "circle" | "square" | "triangle" | "hexagon"
  | "petal" | "star" | "leaf" | "concave-triangle";
export const SHAPE_NAMES: readonly ShapeName[] =
  ["circle", "square", "triangle", "hexagon", "petal", "star", "leaf", "concave-triangle"];

export type ValueSource = "loop" | "bitmap";
export type OrderingChoice = "index" | "distance";
export type ScalarRange = { min: number; max: number };

// How one motif piece is coloured (§5.3). Pieces use the SAME driver
// machinery as everything else, so every piece can be coloured by placement
// index or by the bitmap guide, exactly like a whole layer:
//   layer  — inherit the layer's Colour property (its loop OR bitmap choice)
//   loop   — the piece's OWN multi-stop loop, ranked by the layer's ordering
//   bitmap — sample the scene's guide image at the piece's position
//   fixed  — a constant colour
export type PieceColorState =
  | { kind: "layer" }
  | { kind: "fixed"; value: string }
  | { kind: "loop"; loop: LoopState<Color> }
  | { kind: "bitmap" };

// One piece of a multi-shape motif (§5.3). Offsets are in CELL UNITS —
// fractions of the layer's grid cell (dx of the cell width, dy of the cell
// height) — so the motif scales with the grid and keeps tiling. `size`
// multiplies the layer's effective shape size.
export type PieceState = {
  shapeName: string; // a ShapeName or an imported shape's id
  dx: number;
  dy: number;
  rotationDeg: number;
  size: number;
  color: PieceColorState;
};

// Per-layer jiggle: seeded random variation per placement (§8). Amount 0 =
// off. The seed is saved, so a loaded scene reproduces exactly; "re-roll"
// just picks a new seed.
export type JiggleState = {
  seed: number;
  position: number; // mm, ± on each axis
  size: number;     // ± fraction of the size (0.3 = ±30%)
  colour: number;   // ± degrees of hue rotation
  opacity: number;  // ± absolute opacity
};

// The complete parametric state of one pattern layer. Plain JSON data; this
// exact shape is what the UI edits and what a scene file stores per layer.
export type LayerState = {
  id: string;
  name: string;
  visible: boolean;
  mode: LayerMode;
  shapeName: string; // a ShapeName or an imported shape's id
  shapeSize: number;
  // In tessellation modes, derive the shape size from the cell size so the
  // matching polygon tiles edge-to-edge (and any shape fills its cell).
  fitToGrid: boolean;
  // Sizing rework (§12): scale + centre THIS layer's output onto the canvas
  // (contain, fixed 5% margin) whatever its parameters produce.
  fitCanvas: boolean;
  // Motif pieces (§5.3): when non-empty, the layer stamps THESE shapes (with
  // their offsets/rotations) at every placement instead of the single shape.
  pieces: PieceState[];
  spiral: SpiralParams;
  harmono: HarmonographParams;
  along: AlongPathParams;
  tess: SquareTessParams;
  tri: TriangleTessParams;
  hex: HexTessParams;
  brick: BrickTessParams;
  spiralPts: SpiralPointsParams;
  ringA: RingCirclesParams;
  ringO: RingCirclesOffsetParams;
  // "function" mode (§6): the textarea's JSON spec — only TEXT is stored,
  // expressions compile at render time — plus the mm-per-unit display scale.
  func: { source: string; scale: number };
  line: { pieces: number };
  ordering: OrderingChoice;
  loops: {
    color: LoopState<Color>;
    size: LoopState<number>;
    opacity: LoopState<number>;
    width: LoopState<number>;
    // Shape OUTLINE colour (placement modes) — a full driver like fill: its
    // own loop, or sampled from the bitmap (via sources.outline).
    outline: LoopState<Color>;
  };
  sources: {
    color: ValueSource; size: ValueSource; opacity: ValueSource; width: ValueSource;
    outline: ValueSource;
  };
  bitmapRange: { size: ScalarRange; opacity: ScalarRange; width: ScalarRange };
  // Outline (stroke) of placed shapes. Off by default; width comes from the
  // `width` property (loops.width / sources.width). `matchFill` paints the
  // outline in the fill colour (a bolder version of the automatic seam-close).
  outline: { enabled: boolean; matchFill: boolean };
  jiggle: JiggleState;
};

// The guide image and its mm-space placement. `dataUrl` is present only when
// the user chose to embed the image in the save.
export type SavedBitmap = {
  dataUrl?: string;
  name: string;
  cx: number;
  cy: number;
  widthMM: number;
  rotationDeg: number;
  show: boolean;
  opacity: number;
};

export type SceneDocument = {
  app: "pattern-maker";
  schemaVersion: 1;
  canvas: { width: number; height: number };
  // Fill colour of the bounding box (omitted = transparent).
  background?: string;
  // Scale + centre the WHOLE composition onto the canvas (layers keep their
  // relative sizes). Absent = off, so older files load identically.
  fitScene?: boolean;
  activeLayerId: string;
  layers: LayerState[];
  // Imported shapes (§4.3), serialized whole (Shape is plain JSON data) so a
  // saved scene is SELF-CONTAINED — no reference to the original SVG file.
  shapes?: Shape[];
  bitmap?: SavedBitmap;
};

// --- defaults ---

let counter = 0;
export const nextLayerId = (): string =>
  `layer-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export const newLayerState = (
  name: string,
  mode: LayerMode = "harmonograph",
  id: string = nextLayerId(),
): LayerState => ({
  id,
  name,
  visible: true,
  mode,
  shapeName: "circle",
  shapeSize: 5,
  fitToGrid: false,
  fitCanvas: false,
  pieces: [],
  spiral: { ...spiralGenerator.defaultParams },
  harmono: {
    ...harmonographGenerator.defaultParams,
    pendulums: harmonographGenerator.defaultParams.pendulums.map((p) => ({ ...p })),
  },
  along: { ...alongPathStrategy.defaultParams },
  tess: { ...squareTessellation.defaultParams },
  tri: { ...triangleTessellation.defaultParams },
  hex: { ...hexTessellation.defaultParams },
  brick: { ...brickTessellation.defaultParams },
  spiralPts: { ...spiralPointsStrategy.defaultParams },
  ringA: { ...ringAlignedStrategy.defaultParams },
  ringO: { ...ringOffsetStrategy.defaultParams },
  func: { source: EXAMPLE_FUNCTION_SOURCE, scale: 38 },
  line: { pieces: 200 },
  ordering: "index",
  loops: {
    color: defaultLoop<Color>(true, "#3b6ea5", "#e0529c", 100),
    size: defaultLoop<number>(false, 0.5, 1.5, 20),
    opacity: defaultLoop<number>(false, 0.3, 1, 20),
    width: defaultLoop<number>(true, 0.5, 2.5, 150),
    outline: defaultLoop<Color>(false, "#222222", "#222222", 100),
  },
  sources: { color: "loop", size: "loop", opacity: "loop", width: "loop", outline: "loop" },
  outline: { enabled: false, matchFill: false },
  bitmapRange: {
    size: { min: 0.2, max: 1.5 },
    opacity: { min: 0.1, max: 1 },
    width: { min: 0.2, max: 4 },
  },
  jiggle: { seed: 1, position: 0, size: 0, colour: 0, opacity: 0 },
});

// --- robust load: merge saved data over fresh defaults ---
// Every field falls back to the default, so files from older versions (or
// hand-edited ones with missing fields) still load.

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : d;
const str = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : d;

const mergeLoop = <T extends string | number>(
  base: LoopState<T>,
  saved: unknown,
): LoopState<T> => {
  if (!isDict(saved)) return base;
  const stops = Array.isArray(saved.stops)
    ? saved.stops
        .filter((s): s is { percent: number; value: T } =>
          isDict(s) && typeof s.percent === "number" &&
          (typeof s.value === "string" || typeof s.value === "number"))
        .map((s) => ({ percent: Math.min(100, Math.max(0, s.percent)), value: s.value }))
    : base.stops;
  return {
    enabled: typeof saved.enabled === "boolean" ? saved.enabled : base.enabled,
    loopLength: Math.max(1, Math.floor(num(saved.loopLength, base.loopLength))),
    stops: stops.length > 0 ? stops : base.stops,
    mode: str(saved.mode, ["wrap", "bounce", "hold"] as const, base.mode),
    easing: str(saved.easing, ["linear", "ease-in", "ease-out", "ease-in-out"] as const, base.easing),
  };
};

const mergeRange = (base: ScalarRange, saved: unknown): ScalarRange =>
  isDict(saved) ? { min: num(saved.min, base.min), max: num(saved.max, base.max) } : base;

// --- imported shapes: sanitize the saved geometry (§4.3) ---

const vec = (v: unknown): Vec2 | null =>
  isDict(v) && typeof v.x === "number" && Number.isFinite(v.x) &&
  typeof v.y === "number" && Number.isFinite(v.y)
    ? { x: v.x, y: v.y }
    : null;

const sanitizeSegment = (v: unknown): Segment | null => {
  if (!isDict(v)) return null;
  const to = vec(v.to);
  if (!to) return null;
  switch (v.kind) {
    case "line":
      return { kind: "line", to };
    case "quad": {
      const c = vec(v.c);
      return c ? { kind: "quad", c, to } : null;
    }
    case "cubic": {
      const c1 = vec(v.c1), c2 = vec(v.c2);
      return c1 && c2 ? { kind: "cubic", c1, c2, to } : null;
    }
    default:
      return null;
  }
};

const sanitizePath = (v: unknown): Path | null => {
  if (!isDict(v)) return null;
  const start = vec(v.start);
  if (!start || !Array.isArray(v.segments)) return null;
  const segments = v.segments.map(sanitizeSegment);
  if (segments.some((s) => s === null) || segments.length === 0) return null;
  return {
    id: typeof v.id === "string" ? v.id : "path",
    start,
    segments: segments as Segment[],
    closed: v.closed === true,
  };
};

const sanitizeShape = (v: unknown): Shape | null => {
  if (!isDict(v) || typeof v.id !== "string" || v.id.length === 0) return null;
  if (!Array.isArray(v.paths)) return null;
  const paths = v.paths.map(sanitizePath).filter((p): p is Path => p !== null);
  if (paths.length === 0) return null;
  return {
    id: v.id,
    name: typeof v.name === "string" && v.name ? v.name : v.id,
    paths,
    anchor: vec(v.anchor) ?? { x: 0, y: 0 },
    source: "imported-svg",
  };
};

// Invalid entries are dropped (layers that referenced them fall back to a
// built-in shape via the validShapeNames check in mergeLayer).
export const sanitizeShapes = (v: unknown): Shape[] =>
  Array.isArray(v) ? v.map(sanitizeShape).filter((s): s is Shape => s !== null) : [];

const defaultPieceLoop = (): LoopState<Color> =>
  defaultLoop<Color>(true, "#3b6ea5", "#e0529c", 100);

const sanitizePieceColor = (v: unknown, legacyFill: unknown): PieceColorState => {
  if (isDict(v)) {
    switch (v.kind) {
      case "fixed":
        return {
          kind: "fixed",
          value: typeof v.value === "string" && v.value ? v.value : "#3b6ea5",
        };
      case "loop":
        return { kind: "loop", loop: mergeLoop(defaultPieceLoop(), v.loop) };
      case "bitmap":
        return { kind: "bitmap" };
      case "layer":
        return { kind: "layer" };
    }
  }
  // pre-PieceColorState saves carried a plain `fill` string override
  if (typeof legacyFill === "string" && legacyFill) return { kind: "fixed", value: legacyFill };
  return { kind: "layer" };
};

const sanitizePiece = (
  v: unknown,
  validShapeNames: readonly string[],
): PieceState | null => {
  if (!isDict(v)) return null;
  return {
    shapeName:
      typeof v.shapeName === "string" && validShapeNames.includes(v.shapeName)
        ? v.shapeName
        : "circle",
    dx: num(v.dx, 0),
    dy: num(v.dy, 0),
    rotationDeg: num(v.rotationDeg, 0),
    size: Math.max(0.01, num(v.size, 1)),
    color: sanitizePieceColor(v.color, v.fill),
  };
};

export const mergeLayer = (
  saved: unknown,
  // builtin names + imported shape ids; references to anything else fall back
  validShapeNames: readonly string[] = SHAPE_NAMES,
): LayerState => {
  const s: Dict = isDict(saved) ? saved : {};
  const base = newLayerState(
    typeof s.name === "string" ? s.name : "Layer",
    str(s.mode, LAYER_MODES, "harmonograph"),
    typeof s.id === "string" && s.id ? s.id : nextLayerId(),
  );
  const sub = (k: string): Dict => (isDict(s[k]) ? (s[k] as Dict) : {});
  const loops = sub("loops");
  const sources = sub("sources");
  const ranges = sub("bitmapRange");
  const srcKinds = ["loop", "bitmap"] as const;
  return {
    ...base,
    visible: typeof s.visible === "boolean" ? s.visible : true,
    shapeName:
      typeof s.shapeName === "string" && validShapeNames.includes(s.shapeName)
        ? s.shapeName
        : base.shapeName,
    shapeSize: num(s.shapeSize, base.shapeSize),
    fitToGrid: typeof s.fitToGrid === "boolean" ? s.fitToGrid : base.fitToGrid,
    fitCanvas: typeof s.fitCanvas === "boolean" ? s.fitCanvas : base.fitCanvas,
    pieces: Array.isArray(s.pieces)
      ? s.pieces
          .map((p) => sanitizePiece(p, validShapeNames))
          .filter((p): p is PieceState => p !== null)
      : base.pieces,
    spiral: { ...base.spiral, ...sub("spiral") } as SpiralParams,
    harmono: {
      ...base.harmono,
      ...sub("harmono"),
      pendulums: Array.isArray(sub("harmono").pendulums)
        ? (sub("harmono").pendulums as HarmonographParams["pendulums"]).map((p) => ({ ...p }))
        : base.harmono.pendulums,
    } as HarmonographParams,
    along: { ...base.along, ...sub("along") } as AlongPathParams,
    tess: { ...base.tess, ...sub("tess") } as SquareTessParams,
    tri: { ...base.tri, ...sub("tri") } as TriangleTessParams,
    hex: { ...base.hex, ...sub("hex") } as HexTessParams,
    brick: { ...base.brick, ...sub("brick") } as BrickTessParams,
    spiralPts: { ...base.spiralPts, ...sub("spiralPts") } as SpiralPointsParams,
    ringA: { ...base.ringA, ...sub("ringA") } as RingCirclesParams,
    ringO: { ...base.ringO, ...sub("ringO") } as RingCirclesOffsetParams,
    func: {
      source: typeof sub("func").source === "string"
        ? (sub("func").source as string)
        : base.func.source,
      scale: Math.max(0.1, num(sub("func").scale, base.func.scale)),
    },
    line: { pieces: Math.max(1, num(sub("line").pieces, base.line.pieces)) },
    ordering: str(s.ordering, ["index", "distance"] as const, base.ordering),
    loops: {
      color: mergeLoop(base.loops.color, loops.color),
      size: mergeLoop(base.loops.size, loops.size),
      opacity: mergeLoop(base.loops.opacity, loops.opacity),
      width: mergeLoop(base.loops.width, loops.width),
      outline: mergeLoop(base.loops.outline, loops.outline),
    },
    sources: {
      color: str(sources.color, srcKinds, "loop"),
      size: str(sources.size, srcKinds, "loop"),
      opacity: str(sources.opacity, srcKinds, "loop"),
      width: str(sources.width, srcKinds, "loop"),
      outline: str(sources.outline, srcKinds, "loop"),
    },
    outline: {
      enabled: typeof sub("outline").enabled === "boolean"
        ? (sub("outline").enabled as boolean) : base.outline.enabled,
      matchFill: typeof sub("outline").matchFill === "boolean"
        ? (sub("outline").matchFill as boolean) : base.outline.matchFill,
    },
    bitmapRange: {
      size: mergeRange(base.bitmapRange.size, ranges.size),
      opacity: mergeRange(base.bitmapRange.opacity, ranges.opacity),
      width: mergeRange(base.bitmapRange.width, ranges.width),
    },
    jiggle: {
      seed: Math.floor(num(sub("jiggle").seed, base.jiggle.seed)),
      position: Math.max(0, num(sub("jiggle").position, base.jiggle.position)),
      size: Math.max(0, num(sub("jiggle").size, base.jiggle.size)),
      colour: Math.max(0, num(sub("jiggle").colour, base.jiggle.colour)),
      opacity: Math.max(0, num(sub("jiggle").opacity, base.jiggle.opacity)),
    },
  };
};

// --- serialize / parse ---

export const serializeScene = (doc: SceneDocument): string => JSON.stringify(doc, null, 2);

export const parseScene = (json: string): SceneDocument => {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("Not a valid JSON file.");
  }
  if (!isDict(raw)) throw new Error("Not a Pattern Maker scene file.");
  if (raw.app !== undefined && raw.app !== "pattern-maker")
    throw new Error("Not a Pattern Maker scene file.");
  if (raw.schemaVersion !== 1)
    throw new Error(`Unsupported scene version: ${String(raw.schemaVersion)} (expected 1).`);
  if (!Array.isArray(raw.layers)) throw new Error("Scene file has no layers.");

  const shapes = sanitizeShapes(raw.shapes);
  const validNames = [...SHAPE_NAMES, ...shapes.map((s) => s.id)];
  const layers = (raw.layers as unknown[]).map((l) => mergeLayer(l, validNames));
  if (layers.length === 0) layers.push(newLayerState("Layer 1"));

  const canvas = isDict(raw.canvas) ? raw.canvas : {};
  const active =
    typeof raw.activeLayerId === "string" && layers.some((l) => l.id === raw.activeLayerId)
      ? raw.activeLayerId
      : layers[0]!.id;

  let bitmap: SavedBitmap | undefined;
  if (isDict(raw.bitmap)) {
    const b = raw.bitmap;
    bitmap = {
      ...(typeof b.dataUrl === "string" && b.dataUrl.startsWith("data:") && { dataUrl: b.dataUrl }),
      name: typeof b.name === "string" ? b.name : "image",
      cx: num(b.cx, 100),
      cy: num(b.cy, 100),
      widthMM: Math.max(1, num(b.widthMM, 200)),
      rotationDeg: num(b.rotationDeg, 0),
      show: typeof b.show === "boolean" ? b.show : true,
      opacity: Math.min(1, Math.max(0, num(b.opacity, 0.5))),
    };
  }

  return {
    app: "pattern-maker",
    schemaVersion: 1,
    canvas: {
      width: Math.max(10, num(canvas.width, 200)),
      height: Math.max(10, num(canvas.height, 200)),
    },
    ...(typeof raw.background === "string" && raw.background && { background: raw.background }),
    ...(raw.fitScene === true && { fitScene: true }),
    activeLayerId: active,
    layers,
    ...(shapes.length > 0 && { shapes }),
    ...(bitmap && { bitmap }),
  };
};
