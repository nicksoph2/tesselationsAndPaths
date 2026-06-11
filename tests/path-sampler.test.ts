// Tests for arc-length sampling on known geometry: straight lines (exact),
// closed squares (exact), and circles built from cubic béziers (approximate —
// tolerances account for FLATTEN_STEPS polyline flattening).

import { describe, it, expect } from "vitest";
import { path, fromPoints } from "../src/core/path.js";
import type { Path } from "../src/core/path.js";
import {
  length, pointAt, tangentAt, pointsByCount, pointsBySpacing,
} from "../src/core/path-sampler.js";
import { vec2 } from "../src/core/vec2.js";
import type { Vec2 } from "../src/core/vec2.js";

const expectVec = (actual: Vec2, expected: Vec2, digits = 10) => {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
};

// Horizontal line from (0,0) to (100,0).
const hline = (): Path => fromPoints("hline", [vec2(0, 0), vec2(100, 0)]);

// Closed unit-ish square, side 10, CCW from origin.
const square = (): Path =>
  fromPoints("sq", [vec2(0, 0), vec2(10, 0), vec2(10, 10), vec2(0, 10)], true);

// Circle of radius r as 4 cubic bézier arcs (standard kappa approximation).
const circle = (r: number): Path => {
  const k = 0.5522847498307936 * r;
  return path(
    "circle",
    vec2(r, 0),
    [
      { kind: "cubic", c1: vec2(r, k), c2: vec2(k, r), to: vec2(0, r) },
      { kind: "cubic", c1: vec2(-k, r), c2: vec2(-r, k), to: vec2(-r, 0) },
      { kind: "cubic", c1: vec2(-r, -k), c2: vec2(-k, -r), to: vec2(0, -r) },
      { kind: "cubic", c1: vec2(k, -r), c2: vec2(r, -k), to: vec2(r, 0) },
    ],
    true,
  );
};

describe("length", () => {
  it("straight line is exact", () => {
    expect(length(hline())).toBe(100);
  });

  it("closed square includes the closing edge", () => {
    expect(length(square())).toBe(40);
  });

  it("bézier circle is close to 2πr", () => {
    const r = 50;
    expect(length(circle(r))).toBeCloseTo(2 * Math.PI * r, 0);
  });
});

describe("pointAt", () => {
  it("t=0 is the start, t=1 the end", () => {
    expectVec(pointAt(hline(), 0), vec2(0, 0));
    expectVec(pointAt(hline(), 1), vec2(100, 0));
  });

  it("t is arc-length parameterised (midpoint of line)", () => {
    expectVec(pointAt(hline(), 0.5), vec2(50, 0));
    expectVec(pointAt(hline(), 0.25), vec2(25, 0));
  });

  it("clamps t outside [0,1]", () => {
    expectVec(pointAt(hline(), -0.5), vec2(0, 0));
    expectVec(pointAt(hline(), 1.5), vec2(100, 0));
  });

  it("walks corners of a closed square by quarter-lengths", () => {
    const sq = square();
    expectVec(pointAt(sq, 0.25), vec2(10, 0));
    expectVec(pointAt(sq, 0.5), vec2(10, 10));
    expectVec(pointAt(sq, 0.75), vec2(0, 10));
    expectVec(pointAt(sq, 1), vec2(0, 0)); // closed: ends back at start
  });

  it("every sampled point on a circle stays on the circle", () => {
    const c = circle(30);
    for (let i = 0; i <= 20; i++) {
      const p = pointAt(c, i / 20);
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(30, 1);
    }
  });
});

describe("tangentAt", () => {
  it("is a unit vector along a straight line", () => {
    const t = tangentAt(hline(), 0.5);
    expectVec(t, vec2(1, 0), 6);
  });

  it("is perpendicular to the radius on a circle", () => {
    const c = circle(40);
    for (const tt of [0.1, 0.35, 0.6, 0.9]) {
      const p = pointAt(c, tt);
      const tan = tangentAt(c, tt);
      const dot = p.x * tan.x + p.y * tan.y;
      expect(Math.abs(dot)).toBeLessThan(0.5); // ~unit tangent · radius-40 vector
      expect(Math.hypot(tan.x, tan.y)).toBeCloseTo(1, 6);
    }
  });
});

describe("pointsByCount", () => {
  it("n=0 gives nothing, n=1 gives the start", () => {
    expect(pointsByCount(hline(), 0)).toEqual([]);
    expect(pointsByCount(hline(), 1)).toEqual([vec2(0, 0)]);
  });

  it("includes both ends and spaces evenly by arc length", () => {
    const pts = pointsByCount(hline(), 5);
    expect(pts).toHaveLength(5);
    expectVec(pts[0]!, vec2(0, 0));
    expectVec(pts[4]!, vec2(100, 0));
    expectVec(pts[1]!, vec2(25, 0));
    expectVec(pts[2]!, vec2(50, 0));
  });

  it("spacing is even on a multi-segment path with uneven segments", () => {
    // L-shape: 30mm across + 10mm up = 40mm total; 5 points every 10mm.
    const L = fromPoints("L", [vec2(0, 0), vec2(30, 0), vec2(30, 10)]);
    const pts = pointsByCount(L, 5);
    expectVec(pts[0]!, vec2(0, 0));
    expectVec(pts[1]!, vec2(10, 0));
    expectVec(pts[2]!, vec2(20, 0));
    expectVec(pts[3]!, vec2(30, 0)); // the corner
    expectVec(pts[4]!, vec2(30, 10));
  });
});

describe("pointsBySpacing", () => {
  it("emits points every `spacing` mm starting at the start", () => {
    const pts = pointsBySpacing(hline(), 25);
    expect(pts).toHaveLength(5); // 0, 25, 50, 75, 100
    expectVec(pts[0]!, vec2(0, 0));
    expectVec(pts[2]!, vec2(50, 0));
    expectVec(pts[4]!, vec2(100, 0));
  });

  it("handles spacing that does not divide the length evenly", () => {
    const pts = pointsBySpacing(hline(), 30);
    expect(pts).toHaveLength(4); // 0, 30, 60, 90 — no point past the end
    expectVec(pts[3]!, vec2(90, 0));
  });

  it("guards against zero/negative spacing", () => {
    expect(pointsBySpacing(hline(), 0)).toEqual([vec2(0, 0)]);
    expect(pointsBySpacing(hline(), -5)).toEqual([vec2(0, 0)]);
  });

  it("guards against zero-length paths", () => {
    const dot = fromPoints("dot", [vec2(5, 5)]);
    expect(pointsBySpacing(dot, 10)).toEqual([vec2(5, 5)]);
  });
});
