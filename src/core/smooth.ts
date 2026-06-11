// Smooth (C1-continuous) path construction through sample points.
//
// Builds cubic Bézier segments through a list of points using Catmull-Rom
// tangents, so every segment meets its neighbour at EXACTLY the same tangent —
// joints are head-on, never kinked. The tangent at each interior point is
// (next − prev)/2, which both adjoining segments share by construction.
//
// The first and last points have no neighbour on one side, so the caller
// supplies GHOST points — computed before and after the drawn range but never
// drawn — giving the curve the correct entry and exit tangents. Without
// ghosts the ends fall back to one-sided tangents.

import type { Vec2 } from "./vec2.js";
import { add, scale, sub } from "./vec2.js";
import type { Path, Segment } from "./path.js";
import { path as makePath } from "./path.js";

// Hermite construction: when the curve comes from a known motion, pass the
// EXACT velocity at every sample instead of estimating tangents from
// neighbours. Every joint then carries the true tangent of the underlying
// curve — strictly better than Catmull-Rom, and no ghost points are needed.
// `dt` is the parameter step between consecutive samples.
export const fromPointsHermite = (
  id: string,
  points: Vec2[],
  velocities: Vec2[],
  dt: number,
): Path => {
  if (points.length === 0) throw new Error("fromPointsHermite: need at least one point");
  if (points.length !== velocities.length)
    throw new Error("fromPointsHermite: points and velocities must match");
  if (points.length === 1) return makePath(id, points[0]!, [], false);

  const segments: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i]!, p2 = points[i + 1]!;
    const v1 = velocities[i]!, v2 = velocities[i + 1]!;
    // cubic Hermite → Bézier: control points sit a third of a step along
    // the true tangents at each end of the segment
    const c1 = add(p1, scale(v1, dt / 3));
    const c2 = sub(p2, scale(v2, dt / 3));
    segments.push({ kind: "cubic", c1, c2, to: p2 });
  }
  return makePath(id, points[0]!, segments, false);
};

export const fromPointsSmooth = (
  id: string,
  points: Vec2[],
  ghostBefore?: Vec2,
  ghostAfter?: Vec2,
): Path => {
  if (points.length === 0) throw new Error("fromPointsSmooth: need at least one point");
  if (points.length === 1) return makePath(id, points[0]!, [], false);

  const n = points.length;
  const at = (i: number): Vec2 => {
    if (i < 0) return ghostBefore ?? points[0]!;
    if (i >= n) return ghostAfter ?? points[n - 1]!;
    return points[i]!;
  };

  const segments: Segment[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    // Catmull-Rom → Bézier: tangent at p1 is (p2−p0)/2, at p2 is (p3−p1)/2.
    const c1 = add(p1, scale(sub(p2, p0), 1 / 6));
    const c2 = sub(p2, scale(sub(p3, p1), 1 / 6));
    segments.push({ kind: "cubic", c1, c2, to: p2 });
  }
  return makePath(id, points[0]!, segments, false);
};
