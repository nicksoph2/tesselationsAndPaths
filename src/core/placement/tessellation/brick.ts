// Offset / brick tessellation. See ARCHITECTURE.md §5.2.
//
// Rectangular cells where alternate rows shift horizontally by a configurable
// fraction of the cell width — ½ gives the classic running-bond brick wall,
// 0 degenerates to the square grid, ⅓ gives a third-bond, etc. Nothing here
// is special-cased: it is one more registered PlacementStrategy producing a
// PointSet, so edge handling, styling, jiggle, and fit-to-grid all apply
// unchanged (and future Penrose/Truchet tilings follow the same pattern).

import type { PlacementStrategy, SceneContext } from "../strategy.js";
import { placementRegistry } from "../strategy.js";
import type { Placement } from "../../pointset.js";
import { pointSet } from "../../pointset.js";
import type { EdgeMode } from "../edge-handling.js";
import { applyEdgeHandling, EDGE_MODE_OPTIONS } from "../edge-handling.js";
import type { GridSizing } from "./sizing.js";
import { SIZING_OPTIONS, reps, whenSizing } from "./sizing.js";
import type { Rect } from "../../scene.js";

export type BrickTessParams = {
  sizing: GridSizing;  // "cell" = explicit mm; "count" = fit columns×rows to the canvas
  columns: number;     // used by "count"
  rows: number;        // used by "count"
  cellWidth: number;   // mm, used by "cell"
  cellHeight: number;  // mm, used by "cell"
  rowOffset: number;   // fraction of cellWidth that odd rows shift (½ = brick)
  edgeMode: EdgeMode;
  rotation: number;    // radians, applied per placement
  scale: number;
};

// The ONE place the brick grid's cell is decided.
export const effectiveBrickCell = (
  p: BrickTessParams,
  bounds: Rect,
): { w: number; h: number } =>
  p.sizing === "count"
    ? { w: bounds.width / reps(p.columns), h: bounds.height / reps(p.rows) }
    : { w: Math.max(0.1, p.cellWidth), h: Math.max(0.1, p.cellHeight) };

export const brickTessellation: PlacementStrategy<BrickTessParams> = {
  id: "tess-brick",
  label: "Brick / offset grid",
  defaultParams: {
    sizing: "cell",
    columns: 10,
    rows: 16,
    cellWidth: 16,
    cellHeight: 8,
    rowOffset: 0.5,
    edgeMode: "exclude-partial",
    rotation: 0,
    scale: 1,
  },
  schema: {
    sizing: { kind: "select", label: "Grid sizing", default: "cell", options: SIZING_OPTIONS },
    columns: { kind: "number", label: "Columns", min: 1, max: 100, step: 1, default: 10, visibleWhen: whenSizing("count") },
    rows: { kind: "number", label: "Rows", min: 1, max: 100, step: 1, default: 16, visibleWhen: whenSizing("count") },
    cellWidth: { kind: "number", label: "Cell width (mm)", min: 2, max: 60, step: 1, default: 16, visibleWhen: whenSizing("cell") },
    cellHeight: { kind: "number", label: "Cell height (mm)", min: 2, max: 50, step: 1, default: 8, visibleWhen: whenSizing("cell") },
    rowOffset: { kind: "number", label: "Row offset (fraction)", min: 0, max: 1, step: 0.05, default: 0.5 },
    edgeMode: {
      kind: "select", label: "Edge handling", default: "exclude-partial",
      options: EDGE_MODE_OPTIONS,
    },
    rotation: { kind: "number", label: "Rotation (rad)", min: 0, max: 6.28, step: 0.01, default: 0 },
    scale: { kind: "number", label: "Scale within cell", min: 0.1, max: 3, step: 0.05, default: 1 },
  },
  generate(params, ctx: SceneContext) {
    const { bounds } = ctx;
    const { w: cw, h: ch } = effectiveBrickCell(params, bounds);
    // Wrap the offset into [0, cw) so e.g. 1 behaves like 0 (full-period shift).
    const shift = ((params.rowOffset % 1) + 1) % 1 * cw;

    const raw: Placement[] = [];
    // One extra ring of cells so include-partial / clip / trim have candidates;
    // shifted rows start a further cell to the left so the row still spans.
    const x1 = bounds.x + bounds.width + cw;
    const y1 = bounds.y + bounds.height + ch;
    for (let row = -1, cy = bounds.y - ch / 2; cy <= y1; row++, cy += ch) {
      const odd = ((row % 2) + 2) % 2 === 1;
      const rowShift = odd ? shift : 0;
      for (let cx = bounds.x - 2 * cw + cw / 2 + rowShift; cx <= x1; cx += cw) {
        raw.push({ position: { x: cx, y: cy }, rotation: params.rotation, scale: params.scale });
      }
    }

    const filtered = applyEdgeHandling(raw, bounds, params.edgeMode, Math.min(cw, ch));
    return pointSet("tess-brick", filtered);
  },
};

placementRegistry.register(brickTessellation);
