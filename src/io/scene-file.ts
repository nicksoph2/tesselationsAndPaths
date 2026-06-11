// Scene save/load (§9). The save format is PARAMETRIC: it stores each
// layer's generator/placement params, loops, and sources — not the resolved
// geometry — so a loaded scene is fully editable. SVG is an export, not the
// save format. Pure module: no DOM, unit-tested in isolation.

import type { LoopState } from "../core/style/loop.js";
import { defaultLoop } from "../core/style/loop.js";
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

export type LayerMode =
  | "harmonograph"
  | "styled-line"
  | "along-path"
  | "spiral-points"
  | "tess-square"
  | "tess-triangle"
  | "tess-hex"
  | "tess-brick";

export const LAYER_MODES: readonly LayerMode[] = [
  "harmonograph", "styled-line", "along-path", "spiral-points",
  "tess-square", "tess-triangle", "tess-hex", "tess-brick",
];

export type ShapeName = "circle" | "square" | "triangle" | "hexagon";
export const SHAPE_NAMES: readonly ShapeName[] = ["circle", "square", "triangle", "hexagon"];

export type ValueSource = "loop" | "bitmap";
export type OrderingChoice = "index" | "distance";
export type ScalarRange = { min: number; max: number };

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
  shapeName: ShapeName;
  shapeSize: number;
  // In tessellation modes, derive the shape size from the cell size so the
  // matching polygon tiles edge-to-edge (and any shape fills its cell).
  fitToGrid: boolean;
  spiral: SpiralParams;
  harmono: HarmonographParams;
  along: AlongPathParams;
  tess: SquareTessParams;
  tri: TriangleTessParams;
  hex: HexTessParams;
  brick: BrickTessParams;
  spiralPts: SpiralPointsParams;
  line: { pieces: number };
  ordering: OrderingChoice;
  loops: {
    color: LoopState<Color>;
    size: LoopState<number>;
    opacity: LoopState<number>;
    width: LoopState<number>;
  };
  sources: { color: ValueSource; size: ValueSource; opacity: ValueSource; width: ValueSource };
  bitmapRange: { size: ScalarRange; opacity: ScalarRange; width: ScalarRange };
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
  activeLayerId: string;
  layers: LayerState[];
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
  line: { pieces: 200 },
  ordering: "index",
  loops: {
    color: defaultLoop<Color>(true, "#3b6ea5", "#e0529c", 100),
    size: defaultLoop<number>(false, 0.5, 1.5, 20),
    opacity: defaultLoop<number>(false, 0.3, 1, 20),
    width: defaultLoop<number>(true, 0.5, 2.5, 150),
  },
  sources: { color: "loop", size: "loop", opacity: "loop", width: "loop" },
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

export const mergeLayer = (saved: unknown): LayerState => {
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
    shapeName: str(s.shapeName, SHAPE_NAMES, base.shapeName),
    shapeSize: num(s.shapeSize, base.shapeSize),
    fitToGrid: typeof s.fitToGrid === "boolean" ? s.fitToGrid : base.fitToGrid,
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
    line: { pieces: Math.max(1, num(sub("line").pieces, base.line.pieces)) },
    ordering: str(s.ordering, ["index", "distance"] as const, base.ordering),
    loops: {
      color: mergeLoop(base.loops.color, loops.color),
      size: mergeLoop(base.loops.size, loops.size),
      opacity: mergeLoop(base.loops.opacity, loops.opacity),
      width: mergeLoop(base.loops.width, loops.width),
    },
    sources: {
      color: str(sources.color, srcKinds, "loop"),
      size: str(sources.size, srcKinds, "loop"),
      opacity: str(sources.opacity, srcKinds, "loop"),
      width: str(sources.width, srcKinds, "loop"),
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

  const layers = (raw.layers as unknown[]).map(mergeLayer);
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
    activeLayerId: active,
    layers,
    ...(bitmap && { bitmap }),
  };
};
