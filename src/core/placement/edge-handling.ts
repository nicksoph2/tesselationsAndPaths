// Boundary handling for tessellations — the explicit "good with ends" step
// (carried in spirit from the Petal Grid project). See ARCHITECTURE.md §5.2.
//
// Two families of mode:
//   include-partial / exclude-partial — whole-cell decisions by CENTRE test
//     (cheap; a cell is kept or dropped by where its centre sits).
//   clip / trim — GEOMETRIC decisions on the actual placed shape, made later
//     at render time (core/clip.ts) where shape × placement geometry exists.
//     Here they only prefilter: candidates anywhere near the bounds are kept
//     (margin = one cell) so the geometric step has everything it needs —
//     clip cuts straddling shapes at the boundary, trim drops shapes that
//     truly intersect it.

import type { Placement } from "../pointset.js";
import type { Rect } from "../scene.js";

export type EdgeMode = "include-partial" | "exclude-partial" | "clip" | "trim";

// The geometric modes — the renderer applies core/clip.ts per placed shape.
export const isGeometricEdgeMode = (m: EdgeMode): m is "clip" | "trim" =>
  m === "clip" || m === "trim";

// Shared select options for tessellation schemas.
export const EDGE_MODE_OPTIONS: ReadonlyArray<readonly [EdgeMode, string]> = [
  ["exclude-partial", "Exclude partial cells"],
  ["include-partial", "Include partial cells"],
  ["clip", "Clip shapes at the edge"],
  ["trim", "Trim shapes touching the edge"],
];

// Tiny tolerance so cells that land EXACTLY on the test line (typical with
// count-based sizing, where cell = bounds/n) survive float rounding.
const EPS = 1e-9;

const inside = (p: Placement, bounds: Rect, margin: number): boolean =>
  p.position.x >= bounds.x - margin - EPS &&
  p.position.x <= bounds.x + bounds.width + margin + EPS &&
  p.position.y >= bounds.y - margin - EPS &&
  p.position.y <= bounds.y + bounds.height + margin + EPS;

export const applyEdgeHandling = (
  placements: Placement[],
  bounds: Rect,
  mode: EdgeMode,
  cellSize: number,
): Placement[] => {
  // include-partial keeps cells whose centre is within half a cell of the edge;
  // exclude-partial keeps only cells fully inside; the geometric modes keep a
  // generous margin of candidates for the per-shape clip/trim at render time.
  const margin = isGeometricEdgeMode(mode)
    ? cellSize
    : mode === "include-partial"
      ? cellSize / 2
      : -cellSize / 2;
  return placements.filter((p) => inside(p, bounds, margin));
};
