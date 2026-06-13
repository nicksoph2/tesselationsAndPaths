// "Function" generator (§6): turns a parsed FunctionSpec into geometry.
// parametric/polar specs become ONE smooth path (Catmull-Rom via
// core/smooth.ts — ghost samples for open ends, wrap ghosts + a closing
// point for closed curves, so the joint is C1 like everything else);
// circles specs become centre+radius samples that the UI mounts as a
// placements layer (unit circle shape, radius in the placement scale), so
// the whole driver system — colour/size/opacity loops, bitmap, jiggle —
// runs across the circles. All output is in MATHEMATICAL coordinates
// (y up, unscaled); the UI scales, flips and centres onto the canvas.

import type { Vec2 } from "../../core/vec2.js";
import type { Path } from "../../core/path.js";
import { fromPointsSmooth } from "../../core/smooth.js";
import type { FunctionSpec } from "../../core/function-spec.js";

type PathSpec = Extract<FunctionSpec, { kind: "parametric" | "polar" }>;
type CirclesSpec = Extract<FunctionSpec, { kind: "circles" }>;

const pointAt = (spec: PathSpec, v: number): Vec2 =>
  spec.kind === "polar"
    ? { x: spec.r(v) * Math.cos(v), y: spec.r(v) * Math.sin(v) }
    : { x: spec.x(v), y: spec.y(v) };

// The sample points of a parametric/polar curve (y up). For closed curves
// the last domain step is the one that returns to the start, so the points
// cover [from, to) and the path builder appends the closing point.
export const samplePathPoints = (spec: PathSpec): Vec2[] => {
  const n = spec.samples;
  const steps = spec.closed ? n : n - 1; // closed: to == from + full cycle
  const dt = (spec.to - spec.from) / steps;
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) pts.push(pointAt(spec, spec.from + dt * i));
  return pts;
};

export const functionPath = (id: string, spec: PathSpec): Path => {
  const pts = samplePathPoints(spec);
  if (spec.closed && pts.length > 2) {
    // wrap: end on the first point again, ghosts from the cycle itself
    return fromPointsSmooth(id, [...pts, pts[0]!], pts[pts.length - 1]!, pts[1]!);
  }
  // open: ghost samples one step OUTSIDE the domain give true end tangents
  const steps = Math.max(1, spec.samples - 1);
  const dt = (spec.to - spec.from) / steps;
  return fromPointsSmooth(
    id, pts,
    pointAt(spec, spec.from - dt),
    pointAt(spec, spec.to + dt),
  );
};

export type SampledCircle = { x: number; y: number; r: number };

export const sampleCircles = (spec: CirclesSpec): SampledCircle[] => {
  const dt = (spec.to - spec.from) / (spec.samples - 1);
  const out: SampledCircle[] = [];
  for (let i = 0; i < spec.samples; i++) {
    const v = spec.from + dt * i;
    out.push({ x: spec.x(v), y: spec.y(v), r: Math.abs(spec.r(v)) });
  }
  return out;
};

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

// Bounding box of the sampled geometry (circles grow by their radius) — the
// UI centres this box on the canvas, so any function lands in view whatever
// its native range.
export const functionBounds = (spec: FunctionSpec): Bounds => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number, r = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x - r < minX) minX = x - r;
    if (x + r > maxX) maxX = x + r;
    if (y - r < minY) minY = y - r;
    if (y + r > maxY) maxY = y + r;
  };
  if (spec.kind === "circles") {
    for (const c of sampleCircles(spec)) grow(c.x, c.y, c.r);
  } else {
    for (const p of samplePathPoints(spec)) grow(p.x, p.y);
  }
  if (minX > maxX) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
};

// The starter example shown in a new layer's Function textarea: Hamid
// Naderi Yeganeh's bird — the union of 20001 circles with centre
// (A(k), B(k)) and radius R(k) for k = −10000…10000 (k is `t` here).
// Lower "samples" for a faster preview while editing.
export const EXAMPLE_FUNCTION_SOURCE = JSON.stringify(
  {
    kind: "circles",
    x: "3*t/20000 + sin((pi/2)*(t/10000)^7) * cos(41*pi*t/10000)^6 + (1/4)*cos(41*pi*t/10000)^16 * cos(pi*t/20000)^12 * sin(6*pi*t/10000)",
    y: "-cos((pi/2)*(t/10000)^7) * (1 + (3/2)*cos(pi*t/20000)^6 * cos(3*pi*t/20000)^6) * cos(41*pi*t/10000)^6 + (1/2)*cos(3*pi*t/100000)^10 * cos(9*pi*t/100000)^10 * cos(18*pi*t/100000)^10",
    r: "1/50 + (1/10)*sin(41*pi*t/10000)^2 * sin(9*pi*t/100000)^2 + (1/20)*cos(41*pi*t/10000)^2 * cos(pi*t/20000)^10",
    domain: { from: -10000, to: 10000 },
    samples: 20001,
  },
  null,
  2,
);
