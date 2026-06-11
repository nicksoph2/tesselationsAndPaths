// A PointSet is the unified output of BOTH placement modes (along-path and
// tessellation). Everything downstream consumes this. See ARCHITECTURE.md §4.4.

import type { Vec2 } from "./vec2.js";

export type Placement = {
  position: Vec2;     // mm
  rotation: number;   // radians
  scale: number;      // multiplier on the shape's own size
  t?: number;         // 0..1 parameter when sampled along a path
};

export type PointSet = {
  readonly id: string;
  readonly placements: readonly Placement[];
};

export const pointSet = (id: string, placements: Placement[]): PointSet =>
  ({ id, placements });
