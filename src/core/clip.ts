// Geometric clipping of Paths against an axis-aligned rect — the other half
// of "good with ends" (§5.2). Used by the renderer for the "clip" and "trim"
// edge modes: a placed shape that straddles the canvas boundary is either cut
// to the bounds rectangle (clip) or dropped because it truly intersects the
// edge (trim) — no centre tests.
//
// Tolerance: curved segments are flattened at 24 sub-steps per segment (the
// same FLATTEN_STEPS constant as path-sampler), so a clipped curve becomes a
// polyline. For a cubic of chord length L the max chord error is ≈ L/1500
// (well under 0.05 mm for shapes up to ~50 mm) — fine for placements at the
// canvas edge. Shapes FULLY inside the bounds are returned untouched, true
// curves intact: only boundary-straddling geometry pays the flattening cost.
// Pure core: no DOM, unit-tested in isolation.

import type { Vec2 } from "./vec2.js";
import type { Path, Segment } from "./path.js";
import { path as makePath, fromPoints } from "./path.js";
import type { Rect } from "./scene.js";
import type { Transform } from "./transform.js";
import { apply } from "./transform.js";
import { flatten } from "./path-sampler.js";

const EPS = 1e-9;

// Apply an affine transform to every control point of a path. Exact: an
// affine image of a bézier is the bézier of the affine-imaged control points.
export const transformPath = (p: Path, t: Transform): Path => {
  const seg = (s: Segment): Segment => {
    switch (s.kind) {
      case "line":
        return { kind: "line", to: apply(t, s.to) };
      case "quad":
        return { kind: "quad", c: apply(t, s.c), to: apply(t, s.to) };
      case "cubic":
        return { kind: "cubic", c1: apply(t, s.c1), c2: apply(t, s.c2), to: apply(t, s.to) };
    }
  };
  return makePath(p.id, apply(t, p.start), p.segments.map(seg), p.closed);
};

export const pointInRect = (p: Vec2, r: Rect, eps = EPS): boolean =>
  p.x >= r.x - eps &&
  p.x <= r.x + r.width + eps &&
  p.y >= r.y - eps &&
  p.y <= r.y + r.height + eps;

// Every control point of every segment (a bézier lies within the convex hull
// of its control points, so all-points-inside ⇒ whole curve inside).
const controlPoints = (p: Path): Vec2[] => {
  const out: Vec2[] = [p.start];
  for (const s of p.segments) {
    if (s.kind === "cubic") out.push(s.c1, s.c2);
    if (s.kind === "quad") out.push(s.c);
    out.push(s.to);
  }
  return out;
};

// True iff the whole path lies inside the rect (boundary counts as inside).
// Exact via the convex-hull property — no flattening needed.
export const pathFullyInside = (p: Path, r: Rect, eps = EPS): boolean =>
  controlPoints(p).every((pt) => pointInRect(pt, r, eps));

// Flattened outline of the path (curves → 24-step polylines, see header).
// For closed paths the closing point is dropped (polygon form).
const flatPoints = (p: Path): Vec2[] => {
  const pts = flatten(p).points;
  return p.closed && pts.length > 1 ? pts.slice(0, -1) : pts;
};

// --- Sutherland–Hodgman: closed polygon ∩ rect ---
// Clipping a (possibly non-convex) polygon against a convex window. The
// result stays a single closed polygon; for polygons that leave and re-enter
// the window it may contain edges running along the boundary — that is the
// standard S–H behaviour and is fine for filled shapes.

type HalfPlane = { inside: (p: Vec2) => boolean; cross: (a: Vec2, b: Vec2) => Vec2 };

const halfPlanes = (r: Rect): HalfPlane[] => {
  const x0 = r.x, x1 = r.x + r.width, y0 = r.y, y1 = r.y + r.height;
  const atX = (x: number) => (a: Vec2, b: Vec2): Vec2 => {
    const t = (x - a.x) / (b.x - a.x);
    return { x, y: a.y + t * (b.y - a.y) };
  };
  const atY = (y: number) => (a: Vec2, b: Vec2): Vec2 => {
    const t = (y - a.y) / (b.y - a.y);
    return { x: a.x + t * (b.x - a.x), y };
  };
  return [
    { inside: (p) => p.x >= x0 - EPS, cross: atX(x0) },
    { inside: (p) => p.x <= x1 + EPS, cross: atX(x1) },
    { inside: (p) => p.y >= y0 - EPS, cross: atY(y0) },
    { inside: (p) => p.y <= y1 + EPS, cross: atY(y1) },
  ];
};

export const clipPolygonToRect = (points: Vec2[], r: Rect): Vec2[] => {
  let poly = points;
  for (const hp of halfPlanes(r)) {
    if (poly.length === 0) break;
    const out: Vec2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      const aIn = hp.inside(a), bIn = hp.inside(b);
      if (aIn) out.push(a);
      if (aIn !== bIn) out.push(hp.cross(a, b));
    }
    poly = out;
  }
  return poly;
};

// --- Liang–Barsky-style segment clip: open polyline ∩ rect → sub-polylines ---

// Clip segment a→b to the rect; null if invisible, else the visible piece.
const clipSegment = (a: Vec2, b: Vec2, r: Rect): [Vec2, Vec2] | null => {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  const edges: Array<[number, number]> = [
    [-dx, a.x - r.x],                  // x >= r.x
    [dx, r.x + r.width - a.x],         // x <= r.x + w
    [-dy, a.y - r.y],                  // y >= r.y
    [dy, r.y + r.height - a.y],        // y <= r.y + h
  ];
  for (const [den, num] of edges) {
    if (den === 0) {
      if (num < 0) return null; // parallel and outside
    } else {
      const t = num / den;
      if (den < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return [
    { x: a.x + t0 * dx, y: a.y + t0 * dy },
    { x: a.x + t1 * dx, y: a.y + t1 * dy },
  ];
};

const samePoint = (a: Vec2, b: Vec2): boolean =>
  Math.abs(a.x - b.x) < 1e-7 && Math.abs(a.y - b.y) < 1e-7;

export const clipPolylineToRect = (points: Vec2[], r: Rect): Vec2[][] => {
  const runs: Vec2[][] = [];
  let run: Vec2[] = [];
  const closeRun = () => {
    if (run.length >= 2) runs.push(run);
    run = [];
  };
  for (let i = 0; i + 1 < points.length; i++) {
    const piece = clipSegment(points[i]!, points[i + 1]!, r);
    if (!piece) {
      closeRun();
      continue;
    }
    const [pa, pb] = piece;
    if (run.length === 0) run.push(pa, pb);
    else if (samePoint(run[run.length - 1]!, pa)) run.push(pb);
    else {
      closeRun();
      run.push(pa, pb);
    }
    // the segment exits the rect partway: the next piece can't be contiguous
    if (!samePoint(pb, points[i + 1]!)) closeRun();
  }
  closeRun();
  return runs;
};

// --- the public clip step ---

// Clip one path against the rect. Returns:
//   - [path] UNCHANGED (true curves intact) when fully inside,
//   - [] when nothing remains,
//   - otherwise flattened-and-clipped sub-paths (closed input → one closed
//     polygon; open input → one open polyline per visible run).
export const clipPathToRect = (p: Path, r: Rect): Path[] => {
  if (pathFullyInside(p, r)) return [p];
  const pts = flatPoints(p);
  if (p.closed) {
    const poly = clipPolygonToRect(pts, r);
    return poly.length >= 3 ? [fromPoints(`${p.id}-clip`, poly, true)] : [];
  }
  return clipPolylineToRect(pts, r)
    .map((run, i) => fromPoints(`${p.id}-clip${i}`, run, false));
};
