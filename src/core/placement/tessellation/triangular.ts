// Triangular grid tessellation. See ARCHITECTURE.md §5.2.
//
// Equilateral triangles of side `side`. Cells alternate apex-up / apex-down
// along each row, and the pattern flips each row, giving the standard
// edge-to-edge triangle tiling. The alternation is carried in each
// placement's ROTATION (+π for down cells), so an apex-up triangle shape
// with circumradius side/√3 tiles the plane exactly — and any other shape
// placed on the grid alternates orientation the same way.

import type { PlacementStrategy, SceneContext } from "../strategy.js";
import { placementRegistry } from "../strategy.js";
import type { Placement } from "../../pointset.js";
import { pointSet } from "../../pointset.js";
import type { EdgeMode } from "../edge-handling.js";
import { applyEdgeHandling, EDGE_MODE_OPTIONS } from "../edge-handling.js";
import type { GridSizing } from "./sizing.js";
import { SIZING_OPTIONS, reps, whenSizing } from "./sizing.js";
import type { Rect } from "../../scene.js";

export type TriangleTessParams = {
  sizing: GridSizing;  // "cell" = explicit side; "count" = fit `columns` side-lengths across
  columns: number;     // side-lengths across the canvas width ("count")
  side: number;        // mm — triangle edge length ("cell")
  edgeMode: EdgeMode;
  rotation: number;    // radians, added to every placement
  alternate: boolean;  // rotate down-cells by π (true tiling); off = all same way
  scale: number;
};

// The ONE place the triangle side is decided. Equilateral geometry fixes the
// row height at √3/2·side, so "count" sizing fits COLUMNS; rows follow.
export const effectiveTriangleSide = (p: TriangleTessParams, bounds: Rect): number =>
  p.sizing === "count" ? bounds.width / reps(p.columns) : Math.max(0.1, p.side);

export const triangleTessellation: PlacementStrategy<TriangleTessParams> = {
  id: "tess-triangle",
  label: "Triangle grid",
  defaultParams: {
    sizing: "cell",
    columns: 10,
    side: 14,
    edgeMode: "exclude-partial",
    rotation: 0,
    alternate: true,
    scale: 1,
  },
  schema: {
    sizing: { kind: "select", label: "Grid sizing", default: "cell", options: SIZING_OPTIONS },
    columns: { kind: "number", label: "Triangles across", min: 1, max: 100, step: 1, default: 10, visibleWhen: whenSizing("count") },
    side: { kind: "number", label: "Triangle side (mm)", min: 2, max: 60, step: 1, default: 14, visibleWhen: whenSizing("cell") },
    edgeMode: {
      kind: "select", label: "Edge handling", default: "exclude-partial",
      options: EDGE_MODE_OPTIONS,
    },
    rotation: { kind: "number", label: "Rotation (rad)", min: 0, max: 6.28, step: 0.01, default: 0 },
    alternate: { kind: "boolean", label: "Alternate up/down cells", default: true },
    scale: { kind: "number", label: "Scale within cell", min: 0.1, max: 3, step: 0.05, default: 1 },
  },
  generate(params, ctx: SceneContext) {
    const { bounds } = ctx;
    const s = effectiveTriangleSide(params, bounds);
    const h = (s * Math.sqrt(3)) / 2; // row height

    // Cell (row, col): spans x ∈ [col·s/2, col·s/2 + s], y ∈ [row·h, (row+1)·h].
    // Apex-up when (row + col) is even. Centroids:
    //   up:   (col·s/2 + s/2, rowY + 2h/3)
    //   down: (col·s/2 + s/2, rowY +  h/3)
    const raw: Placement[] = [];
    // One extra ring of cells so include-partial has candidates.
    const x1 = bounds.x + bounds.width + s;
    const y1 = bounds.y + bounds.height + h;
    for (let row = -1, rowY = bounds.y - h; rowY <= y1; row++, rowY += h) {
      for (let col = -2, cx = bounds.x - s + s / 2; cx <= x1; col++, cx += s / 2) {
        const up = ((row + col) % 2 + 2) % 2 === 0;
        raw.push({
          position: { x: cx, y: rowY + (up ? (2 * h) / 3 : h / 3) },
          rotation: params.rotation + (params.alternate && !up ? Math.PI : 0),
          scale: params.scale,
        });
      }
    }

    const filtered = applyEdgeHandling(raw, bounds, params.edgeMode, h);
    return pointSet("tess-triangle", filtered);
  },
};

placementRegistry.register(triangleTessellation);
