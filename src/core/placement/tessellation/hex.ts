// Hexagonal grid tessellation. See ARCHITECTURE.md §5.2.
//
// Pointy-top hexagons of side (= circumradius) `side`. Centres sit
// √3·side apart horizontally and 1.5·side apart vertically, with odd rows
// offset by half a column — the classic honeycomb. A pointy-top hexagon
// shape with circumradius = side tiles exactly; any other shape just uses
// the honeycomb points.

import type { PlacementStrategy, SceneContext } from "../strategy.js";
import { placementRegistry } from "../strategy.js";
import type { Placement } from "../../pointset.js";
import { pointSet } from "../../pointset.js";
import type { EdgeMode } from "../edge-handling.js";
import { applyEdgeHandling, EDGE_MODE_OPTIONS } from "../edge-handling.js";
import type { GridSizing } from "./sizing.js";
import { SIZING_OPTIONS, reps, whenSizing } from "./sizing.js";
import type { Rect } from "../../scene.js";

export type HexTessParams = {
  sizing: GridSizing;  // "cell" = explicit side; "count" = fit `columns` hexagons across
  columns: number;     // hexagons across the canvas width ("count")
  side: number;        // mm — hexagon side / circumradius ("cell")
  edgeMode: EdgeMode;
  rotation: number;    // radians, added to every placement
  scale: number;
};

// The ONE place the hexagon side is decided. Honeycomb geometry fixes the
// column spacing at √3·side, so "count" fits COLUMNS across; rows follow.
export const effectiveHexSide = (p: HexTessParams, bounds: Rect): number =>
  p.sizing === "count"
    ? bounds.width / (Math.sqrt(3) * reps(p.columns))
    : Math.max(0.1, p.side);

export const hexTessellation: PlacementStrategy<HexTessParams> = {
  id: "tess-hex",
  label: "Hexagon grid",
  defaultParams: {
    sizing: "cell",
    columns: 10,
    side: 8,
    edgeMode: "exclude-partial",
    rotation: 0,
    scale: 1,
  },
  schema: {
    sizing: { kind: "select", label: "Grid sizing", default: "cell", options: SIZING_OPTIONS },
    columns: { kind: "number", label: "Hexagons across", min: 1, max: 100, step: 1, default: 10, visibleWhen: whenSizing("count") },
    side: { kind: "number", label: "Hexagon side (mm)", min: 2, max: 40, step: 0.5, default: 8, visibleWhen: whenSizing("cell") },
    edgeMode: {
      kind: "select", label: "Edge handling", default: "exclude-partial",
      options: EDGE_MODE_OPTIONS,
    },
    rotation: { kind: "number", label: "Rotation (rad)", min: 0, max: 6.28, step: 0.01, default: 0 },
    scale: { kind: "number", label: "Scale within cell", min: 0.1, max: 3, step: 0.05, default: 1 },
  },
  generate(params, ctx: SceneContext) {
    const { bounds } = ctx;
    const s = effectiveHexSide(params, bounds);
    const colW = Math.sqrt(3) * s; // horizontal centre spacing
    const rowH = 1.5 * s;          // vertical centre spacing

    const raw: Placement[] = [];
    // One extra ring of cells so include-partial has candidates.
    const x1 = bounds.x + bounds.width + colW;
    const y1 = bounds.y + bounds.height + rowH;
    for (let row = -1, cy = bounds.y - rowH; cy <= y1; row++, cy += rowH) {
      const offset = ((row % 2) + 2) % 2 === 1 ? colW / 2 : 0;
      for (let cx = bounds.x - colW + offset; cx <= x1; cx += colW) {
        raw.push({
          position: { x: cx, y: cy },
          rotation: params.rotation,
          scale: params.scale,
        });
      }
    }

    const filtered = applyEdgeHandling(raw, bounds, params.edgeMode, colW);
    return pointSet("tess-hex", filtered);
  },
};

placementRegistry.register(hexTessellation);
