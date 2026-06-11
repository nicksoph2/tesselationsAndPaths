// Sampling utilities for Path: arc-length parameterised point/tangent lookup
// and evenly spaced sampling. Pure functions, no DOM. See ARCHITECTURE.md §4.2.

import type { Vec2 } from "./vec2.js";
import { scale as vscale, sub, dist, lerp } from "./vec2.js";
import type { Path, Segment } from "./path.js";

const FLATTEN_STEPS = 24; // sub-steps per curved segment

const cubicAt = (p0: Vec2, c1: Vec2, c2: Vec2, p1: Vec2, t: number): Vec2 => {
  const u = 1 - t;
  const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
  return {
    x: w0 * p0.x + w1 * c1.x + w2 * c2.x + w3 * p1.x,
    y: w0 * p0.y + w1 * c1.y + w2 * c2.y + w3 * p1.y,
  };
};

const quadAt = (p0: Vec2, c: Vec2, p1: Vec2, t: number): Vec2 => {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
};

const flattenSegment = (from: Vec2, seg: Segment): Vec2[] => {
  switch (seg.kind) {
    case "line":
      return [seg.to];
    case "cubic": {
      const out: Vec2[] = [];
      for (let i = 1; i <= FLATTEN_STEPS; i++)
        out.push(cubicAt(from, seg.c1, seg.c2, seg.to, i / FLATTEN_STEPS));
      return out;
    }
    case "quad": {
      const out: Vec2[] = [];
      for (let i = 1; i <= FLATTEN_STEPS; i++)
        out.push(quadAt(from, seg.c, seg.to, i / FLATTEN_STEPS));
      return out;
    }
  }
};

// A polyline + cumulative arc-length table for a path.
export type Polyline = { points: Vec2[]; cumulative: number[]; total: number };

export const flatten = (p: Path): Polyline => {
  const points: Vec2[] = [p.start];
  let from = p.start;
  for (const seg of p.segments) {
    for (const pt of flattenSegment(from, seg)) points.push(pt);
    from = seg.to;
  }
  if (p.closed) points.push(p.start);

  const cumulative: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist(points[i - 1]!, points[i]!);
    cumulative.push(total);
  }
  return { points, cumulative, total };
};

export const length = (p: Path): number => flatten(p).total;

// Position at parameter t in [0,1] of total arc length.
export const pointAt = (p: Path, t: number): Vec2 => pointAtPoly(flatten(p), t);

const pointAtPoly = (poly: Polyline, t: number): Vec2 => {
  const target = clamp01(t) * poly.total;
  const i = findSegment(poly.cumulative, target);
  const segLen = poly.cumulative[i + 1]! - poly.cumulative[i]!;
  const local = segLen === 0 ? 0 : (target - poly.cumulative[i]!) / segLen;
  return lerp(poly.points[i]!, poly.points[i + 1]!, local);
};

// Unit tangent (direction) at parameter t.
export const tangentAt = (p: Path, t: number): Vec2 => {
  const poly = flatten(p);
  const eps = 1e-3;
  const a = pointAtPoly(poly, clamp01(t - eps));
  const b = pointAtPoly(poly, clamp01(t + eps));
  const d = sub(b, a);
  const len = Math.hypot(d.x, d.y) || 1;
  return vscale(d, 1 / len);
};

// n evenly spaced points (by arc length) along the path, inclusive of both ends.
export const pointsByCount = (p: Path, n: number): Vec2[] => {
  if (n <= 0) return [];
  if (n === 1) return [p.start];
  const poly = flatten(p);
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) out.push(pointAtPoly(poly, i / (n - 1)));
  return out;
};

// Points spaced `spacing` mm apart along the path.
export const pointsBySpacing = (p: Path, spacing: number): Vec2[] => {
  const poly = flatten(p);
  if (spacing <= 0 || poly.total === 0) return [p.start];
  const out: Vec2[] = [];
  for (let d = 0; d <= poly.total + 1e-9; d += spacing)
    out.push(pointAtPoly(poly, d / poly.total));
  return out;
};

// --- piece splitting: one curve → n contiguous sub-polylines ---
// Used to draw a single continuous line whose colour/width/opacity graduate
// along it: each piece is rendered separately but shares endpoints with its
// neighbours, so together they read as one stroke. See ARCHITECTURE.md §8.

export type PathPiece = {
  points: Vec2[]; // ≥2 points; first/last shared with neighbouring pieces
  t0: number;     // arc-length parameter at the piece start
  t1: number;     // …and at the piece end
};

export const splitByArcLength = (p: Path, n: number): PathPiece[] => {
  const poly = flatten(p);
  if (n <= 1 || poly.total === 0)
    return [{ points: [...poly.points], t0: 0, t1: 1 }];

  const pieces: PathPiece[] = [];
  let cursor = 1; // index into poly.points of the next interior point to consume
  for (let k = 0; k < n; k++) {
    const d0 = (poly.total * k) / n;
    const d1 = (poly.total * (k + 1)) / n;
    const pts: Vec2[] = [pointAtPoly(poly, d0 / poly.total)];
    // carry along any original polyline points inside (d0, d1) to keep the
    // curve's true shape, not just a chord between the boundaries
    while (cursor < poly.points.length && poly.cumulative[cursor]! < d1) {
      if (poly.cumulative[cursor]! > d0) pts.push(poly.points[cursor]!);
      cursor++;
    }
    pts.push(pointAtPoly(poly, d1 / poly.total));
    pieces.push({ points: pts, t0: k / n, t1: (k + 1) / n });
  }
  return pieces;
};

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

const findSegment = (cumulative: number[], target: number): number => {
  // last index i such that cumulative[i] <= target, bounded so i+1 is valid
  let lo = 0, hi = cumulative.length - 2;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cumulative[mid]! <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};
