// The smoothness contract: every segment joint is tangent-continuous (C1) —
// pieces meet their neighbours precisely head-on — and ghost points give the
// drawn ends the correct entry/exit curvature.

import { describe, it, expect } from "vitest";
import { fromPointsSmooth } from "../src/core/smooth.js";
import { vec2, sub, length } from "../src/core/vec2.js";
import type { Vec2 } from "../src/core/vec2.js";
import type { Segment } from "../src/core/path.js";

// Assert vectors are parallel AND same direction (head-on join, no kink).
const expectSameDirection = (a: Vec2, b: Vec2) => {
  const la = length(a), lb = length(b);
  expect(la).toBeGreaterThan(0);
  expect(lb).toBeGreaterThan(0);
  const cross = a.x * b.y - a.y * b.x;
  const dot = a.x * b.x + a.y * b.y;
  expect(Math.abs(cross) / (la * lb)).toBeLessThan(1e-9); // parallel
  expect(dot).toBeGreaterThan(0);                         // not reversed
};

const cubics = (segs: readonly Segment[]) =>
  segs.map((s) => {
    if (s.kind !== "cubic") throw new Error("expected cubic");
    return s;
  });

describe("fromPointsSmooth", () => {
  const wave = (n: number): Vec2[] =>
    Array.from({ length: n }, (_, i) => vec2(i * 10, Math.sin(i * 0.8) * 20));

  it("interpolates every sample point exactly", () => {
    const pts = wave(8);
    const p = fromPointsSmooth("s", pts);
    expect(p.start).toEqual(pts[0]);
    const ends = p.segments.map((s) => s.to);
    pts.slice(1).forEach((pt, i) => expect(ends[i]).toEqual(pt));
  });

  it("every interior joint is tangent-continuous (meets head-on)", () => {
    const segs = cubics(fromPointsSmooth("s", wave(10)).segments);
    for (let i = 0; i < segs.length - 1; i++) {
      const P = segs[i]!.to; // the joint
      const inDir = sub(P, segs[i]!.c2);        // direction arriving at P
      const outDir = sub(segs[i + 1]!.c1, P);   // direction leaving P
      expectSameDirection(inDir, outDir);
    }
  });

  it("ghost points change the end tangents (ends start on-curve)", () => {
    const pts = wave(6);
    const withGhosts = cubics(
      fromPointsSmooth("g", pts, vec2(-10, Math.sin(-0.8) * 20), vec2(60, Math.sin(4.8) * 20)).segments,
    );
    const without = cubics(fromPointsSmooth("n", pts).segments);
    // first segment's entry control point differs when a ghost precedes it
    expect(withGhosts[0]!.c1).not.toEqual(without[0]!.c1);
    // and the last segment's exit control point differs too
    expect(withGhosts.at(-1)!.c2).not.toEqual(without.at(-1)!.c2);
    // but the drawn endpoints themselves are identical — ghosts are never drawn
    expect(withGhosts[0]!.to).toEqual(without[0]!.to);
    expect(withGhosts.at(-1)!.to).toEqual(without.at(-1)!.to);
  });

  it("ghost tangent matches the curve through the ghost (correct entry curve)", () => {
    // On a straight line with collinear ghosts the entry tangent must follow the line.
    const pts = [vec2(0, 0), vec2(10, 0), vec2(20, 0)];
    const segs = cubics(fromPointsSmooth("l", pts, vec2(-10, 0), vec2(30, 0)).segments);
    expectSameDirection(sub(segs[0]!.c1, pts[0]!), vec2(1, 0));
  });

  it("handles tiny inputs without crashing", () => {
    expect(fromPointsSmooth("one", [vec2(1, 2)]).segments).toHaveLength(0);
    expect(fromPointsSmooth("two", [vec2(0, 0), vec2(10, 10)]).segments).toHaveLength(1);
    expect(() => fromPointsSmooth("zero", [])).toThrow();
  });
});
