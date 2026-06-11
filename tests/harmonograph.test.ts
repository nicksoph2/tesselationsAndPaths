import { describe, it, expect } from "vitest";
import {
  harmonographGenerator, harmonographPoint, harmonographVelocity,
} from "../src/generate/paths/harmonograph.js";
import type { Pendulum, HarmonographParams } from "../src/generate/paths/harmonograph.js";

const px: Pendulum = { axis: "x", frequency: 2, extent: 50, phase: 0, damping: 0 };
const py: Pendulum = { axis: "y", frequency: 3, extent: 40, phase: Math.PI / 2, damping: 0 };

describe("harmonographPoint", () => {
  it("sums pendulums onto their axes around the centre", () => {
    const t = 0.123;
    const p = harmonographPoint([px, py], 100, 100, t);
    expect(p.x).toBeCloseTo(100 + 50 * Math.sin(2 * Math.PI * 2 * t), 10);
    expect(p.y).toBeCloseTo(100 + 40 * Math.sin(2 * Math.PI * 3 * t + Math.PI / 2), 10);
  });

  it("multiple pendulums on one axis add together", () => {
    const px2: Pendulum = { axis: "x", frequency: 5, extent: 10, phase: 1, damping: 0 };
    const t = 0.37;
    const p = harmonographPoint([px, px2], 0, 0, t);
    expect(p.x).toBeCloseTo(
      50 * Math.sin(2 * Math.PI * 2 * t) + 10 * Math.sin(2 * Math.PI * 5 * t + 1),
      10,
    );
    expect(p.y).toBe(0);
  });

  it("damping decays the amplitude exponentially", () => {
    const damped: Pendulum = { ...px, damping: 0.5, phase: Math.PI / 2 }; // cos → starts at peak
    const at = (t: number) => harmonographPoint([damped], 0, 0, t).x;
    expect(at(0)).toBeCloseTo(50, 10);
    // at t where sin term is again 1: t = one full period (freq 2 → t=0.5)
    expect(at(0.5)).toBeCloseTo(50 * Math.exp(-0.25), 10);
  });
});

describe("harmonographGenerator", () => {
  const params: HarmonographParams = {
    pendulums: [{ ...px, damping: 0.02 }, { ...py, damping: 0.02 }],
    startTime: 2,
    duration: 8,
    points: 200,
    centerX: 100,
    centerY: 100,
  };

  it("samples `points` knots across [startTime, startTime+duration]", () => {
    const path = harmonographGenerator.generate("h", params);
    expect(path.segments).toHaveLength(199); // points - 1 segments
    // first knot at t = startTime
    const first = harmonographPoint(params.pendulums, 100, 100, 2);
    expect(path.start.x).toBeCloseTo(first.x, 10);
    expect(path.start.y).toBeCloseTo(first.y, 10);
    // last knot at t = startTime + duration
    const last = harmonographPoint(params.pendulums, 100, 100, 10);
    const end = path.segments.at(-1)!.to;
    expect(end.x).toBeCloseTo(last.x, 10);
    expect(end.y).toBeCloseTo(last.y, 10);
  });

  it("emits cubic segments (smooth, not polyline)", () => {
    const path = harmonographGenerator.generate("h", params);
    for (const s of path.segments) expect(s.kind).toBe("cubic");
  });

  it("tangents are the EXACT analytic derivative at both drawn ends", () => {
    const path = harmonographGenerator.generate("h", params);
    const n = 200;
    const dt = params.duration / (n - 1);

    // first drawn point: c1 = start + v(t0)·dt/3, v from the true derivative
    const firstSeg = path.segments[0]!;
    if (firstSeg.kind !== "cubic") throw new Error("expected cubic");
    const v0 = harmonographVelocity(params.pendulums, params.startTime);
    expect(firstSeg.c1.x).toBeCloseTo(path.start.x + (v0.x * dt) / 3, 9);
    expect(firstSeg.c1.y).toBeCloseTo(path.start.y + (v0.y * dt) / 3, 9);

    // last drawn point: c2 = end − v(t1)·dt/3
    const lastSeg = path.segments.at(-1)!;
    if (lastSeg.kind !== "cubic") throw new Error("expected cubic");
    const v1 = harmonographVelocity(params.pendulums, params.startTime + params.duration);
    expect(lastSeg.c2.x).toBeCloseTo(lastSeg.to.x - (v1.x * dt) / 3, 9);
    expect(lastSeg.c2.y).toBeCloseTo(lastSeg.to.y - (v1.y * dt) / 3, 9);
  });

  it("every interior joint carries the exact shared tangent (head-on)", () => {
    const path = harmonographGenerator.generate("h", params);
    const n = 200;
    const dt = params.duration / (n - 1);
    for (let i = 0; i < path.segments.length - 1; i++) {
      const a = path.segments[i]!, b = path.segments[i + 1]!;
      if (a.kind !== "cubic" || b.kind !== "cubic") throw new Error("expected cubics");
      const t = params.startTime + (i + 1) * dt;
      const v = harmonographVelocity(params.pendulums, t);
      // arriving direction (P − c2) and leaving direction (c1 − P) are BOTH
      // exactly v·dt/3 — the same vector, not merely parallel
      expect(a.to.x - a.c2.x).toBeCloseTo((v.x * dt) / 3, 9);
      expect(a.to.y - a.c2.y).toBeCloseTo((v.y * dt) / 3, 9);
      expect(b.c1.x - a.to.x).toBeCloseTo((v.x * dt) / 3, 9);
      expect(b.c1.y - a.to.y).toBeCloseTo((v.y * dt) / 3, 9);
    }
  });

  it("the curve between knots tracks the true motion closely", () => {
    // sample the rendered cubic at its midpoint and compare to the true curve
    const path = harmonographGenerator.generate("h", params);
    const n = 200;
    const dt = params.duration / (n - 1);
    const seg = path.segments[50]!;
    if (seg.kind !== "cubic") throw new Error("expected cubic");
    const from = path.segments[49]!.to;
    // Bézier midpoint
    const mx = (from.x + 3 * seg.c1.x + 3 * seg.c2.x + seg.to.x) / 8;
    const my = (from.y + 3 * seg.c1.y + 3 * seg.c2.y + seg.to.y) / 8;
    const truth = harmonographPoint(params.pendulums, 100, 100, params.startTime + 50.5 * dt);
    // Hermite error is O(dt⁴·|f⁗|) ≈ a few hundredths of a mm at 200 points —
    // far below a stroke width, and it shrinks rapidly as `points` increases.
    expect(Math.abs(mx - truth.x)).toBeLessThan(0.1);
    expect(Math.abs(my - truth.y)).toBeLessThan(0.1);
  });

  it("registers itself with the generator registry", async () => {
    const { generators } = await import("../src/generate/registry.js");
    expect(generators.getPath("harmonograph")).toBeDefined();
  });
});
