// Boundary handling for tessellations — the explicit "good with ends" step
// (carried in spirit from the Petal Grid project). See ARCHITECTURE.md §5.2.
//
// Phase 0–2 implements include/exclude-partial by testing the cell centre
// against the bounds (optionally with a margin). Geometric clip/trim of the
// shape itself is a later phase.

import type { Placement } from "../pointset.js";
import type { Rect } from "../scene.js";

export type EdgeMode = "include-partial" | "exclude-partial";

const inside = (p: Placement, bounds: Rect, margin: number): boolean =>
  p.position.x >= bounds.x - margin &&
  p.position.x <= bounds.x + bounds.width + margin &&
  p.position.y >= bounds.y - margin &&
  p.position.y <= bounds.y + bounds.height + margin;

export const applyEdgeHandling = (
  placements: Placement[],
  bounds: Rect,
  mode: EdgeMode,
  cellSize: number,
): Placement[] => {
  // include-partial keeps cells whose centre is within half a cell of the edge;
  // exclude-partial keeps only cells fully inside.
  const margin = mode === "include-partial" ? cellSize / 2 : -cellSize / 2;
  return placements.filter((p) => inside(p, bounds, margin));
};
