// First-class curve type. A Path is an ordered list of segments starting at `start`.
// See ARCHITECTURE.md §4.2.

import type { Vec2 } from "./vec2.js";

export type Segment =
  | { kind: "line"; to: Vec2 }
  | { kind: "cubic"; c1: Vec2; c2: Vec2; to: Vec2 }
  | { kind: "quad"; c: Vec2; to: Vec2 };

export type Path = {
  readonly id: string;
  readonly start: Vec2;
  readonly segments: readonly Segment[];
  readonly closed: boolean;
};

export const path = (
  id: string,
  start: Vec2,
  segments: Segment[],
  closed = false,
): Path => ({ id, start, segments, closed });

// Build a path from a polyline of points (all line segments).
export const fromPoints = (id: string, points: Vec2[], closed = false): Path => {
  if (points.length === 0) throw new Error("fromPoints: need at least one point");
  const [first, ...rest] = points as [Vec2, ...Vec2[]];
  return path(id, first, rest.map((to) => ({ kind: "line", to })), closed);
};

// The endpoint of a segment (every segment kind has a `to`).
export const segmentEnd = (s: Segment): Vec2 => s.to;
