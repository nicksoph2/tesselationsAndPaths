// Square / rectangular grid tessellation. See ARCHITECTURE.md §5.2.

import type { PlacementStrategy, SceneContext } from "../strategy.js";
import { placementRegistry } from "../strategy.js";
import type { Placement } from "../../pointset.js";
import { pointSet } from "../../pointset.js";
import type { EdgeMode } from "../edge-handling.js";
import { applyEdgeHandling } from "../edge-handling.js";

export type SquareTessParams = {
  cellWidth: number;   // mm
  cellHeight: number;  // mm
  edgeMode: EdgeMode;
  rotation: number;    // radians, applied per placement
  scale: number;
};

export const squareTessellation: PlacementStrategy<SquareTessParams> = {
  id: "tess-square",
  label: "Square grid",
  defaultParams: {
    cellWidth: 12,
    cellHeight: 12,
    edgeMode: "exclude-partial",
    rotation: 0,
    scale: 1,
  },
  generate(params, ctx: SceneContext) {
    const { bounds } = ctx;
    const cw = Math.max(0.1, params.cellWidth);
    const ch = Math.max(0.1, params.cellHeight);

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
