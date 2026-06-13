// Square / rectangular grid tessellation. See ARCHITECTURE.md §5.2.

import type { PlacementStrategy, SceneContext } from "../strategy.js";
import { placementRegistry } from "../strategy.js";
import type { Placement } from "../../pointset.js";
import { pointSet } from "../../pointset.js";
import type { EdgeMode } from "../edge-handling.js";
import { applyEdgeHandling, EDGE_MODE_OPTIONS } from "../edge-handling.js";
import type { GridSizing } from "./sizing.js";
import { SIZING_OPTIONS, reps, whenSizing } from "./sizing.js";
import type { Rect } from "../../scene.js";

export type SquareTessParams = {
  sizing: GridSizing;  // "cell" = explicit mm; "count" = fit columns×rows to the canvas
  columns: number;     // used by "count"
  rows: number;        // used by "count"
  cellWidth: number;   // mm, used by "cell"
  cellHeight: number;  // mm, used by "cell"
  edgeMode: EdgeMode;
  rotation: number;    // radians, applied per placement
  scale: number;
};

// The ONE place the square grid's cell is decided (strategy, fit-to-grid,
// and piece offsets all call this).
export const effectiveSquareCell = (
  p: SquareTessParams,
  bounds: Rect,
): { w: number; h: number } =>
  p.sizing === "count"
    ? { w: bounds.width / reps(p.columns), h: bounds.height / reps(p.rows) }
    : { w: Math.max(0.1, p.cellWidth), h: Math.max(0.1, p.cellHeight) };

export const squareTessellation: PlacementStrategy<SquareTessParams> = {
  id: "tess-square",
  label: "Square grid",
  defaultParams: {
    sizing: "cell",
    columns: 10,
    rows: 10,
    cellWidth: 12,
    cellHeight: 12,
    edgeMode: "exclude-partial",
    rotation: 0,
    scale: 1,
  },
  schema: {
    sizing: { kind: "select", label: "Grid sizing", default: "cell", options: SIZING_OPTIONS },
    columns: { kind: "number", label: "Columns", min: 1, max: 100, step: 1, default: 10, visibleWhen: whenSizing("count") },
    rows: { kind: "number", label: "Rows", min: 1, max: 100, step: 1, default: 10, visibleWhen: whenSizing("count") },
    cellWidth: { kind: "number", label: "Cell width (mm)", min: 2, max: 50, step: 1, default: 12, visibleWhen: whenSizing("cell") },
    cellHeight: { kind: "number", label: "Cell height (mm)", min: 2, max: 50, step: 1, default: 12, visibleWhen: whenSizing("cell") },
    edgeMode: {
      kind: "select", label: "Edge handling", default: "exclude-partial",
      options: EDGE_MODE_OPTIONS,
    },
    rotation: { kind: "number", label: "Rotation (rad)", min: 0, max: 6.28, step: 0.01, default: 0 },
    scale: { kind: "number", label: "Scale within cell", min: 0.1, max: 3, step: 0.05, default: 1 },
  },
  generate(params, ctx: SceneContext) {
    const { bounds } = ctx;
    const { w: cw, h: ch } = effectiveSquareCell(params, bounds);

    const raw: Placement[] = [];
    // Generate one extra ring of cells so include-partial has candidates.
    const x0 = bounds.x - cw, x1 = bounds.x + bounds.width + cw;
    const y0 = bounds.y - ch, y1 = bounds.y + bounds.height + ch;
    for (let y = y0 + ch / 2; y <= y1; y += ch) {
      for (let x = x0 + cw / 2; x <= x1; x += cw) {
        raw.push({ position: { x, y }, rotation: params.rotation, scale: params.scale });
      }
    }

    const filtered = applyEdgeHandling(raw, bounds, params.edgeMode, Math.min(cw, ch));
    return pointSet("tess-square", filtered);
  },
};

placementRegistry.register(squareTessellation);
