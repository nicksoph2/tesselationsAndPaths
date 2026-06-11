import { describe, it, expect } from "vitest";
import { spiralRadius, GOLDEN_ANGLE_DEG } from "../src/core/spiral-math.js";
import { spiralGenerator } from "../src/generate/paths/spiral.js";
import { spiralPointsStrategy } from "../src/core/placement/spiral-points.js";
import type { SpiralPointsParams } from "../src/core/placement/spiral-points.js";
import type { SceneContext } from "../src/core/placement/strategy.js";

const ctx: SceneContext = { bounds: { x: 0, y: 0, width: 200, height: 200 }, paths: {} };

describe("spiralRadius (expansion laws)", () => {
  it("archimedean grows linearly: constant mm per turn", () => {
    expect(spiralRadius("archimedean", 4, 10, 0)).toBe(4);
    expect(spiralRadius("archimedean", 4, 10, 1)).toBe(14);
    expect(spiralRadius("archimedean", 4, 10, 2.5)).toBe(29);
  });

  it("logarithmic grows by a constant factor per turn", () => {
    expect(spiralRadius("logarithmic", 4, 2, 0)).toBe(4);
    expect(spiralRadius("logarithmic", 4, 2, 1)).toBe(8);
    expect(spiralRadius("logarithmic", 4, 2, 3)).toBe(32);
    // ratio between successive turns is constant — the log spiral signature
    const r = (t: number) => spiralRadius("logarithmic", 5, 1.7, t);
    expect(r(2) / r(1)).toBeCloseTo(r(5) / r(4), 10);
  });

  it("fermat grows with the square root of the angle", () => {
    expect(spiralRadius("fermat", 0, 10, 0)).toBe(0);
    expect(spiralRadius("fermat", 0, 10, 1)).toBe(10);
    expect(spiralRadius("fermat", 0, 10, 4)).toBe(20);
    expect(spiralRadius("fermat", 0, 10, 9)).toBe(30);
  });

  it("logarithmic guards against non-positive seed radius", () => {
    expect(spiralRadius("logarithmic", 0, 2, 1)).toBeGreaterThan(0);
  });

  it("golden angle is 180·(3−√5) ≈ 137.50776°", () => {
    expect(GOLDEN_ANGLE_DEG).toBeCloseTo(137.50776405003785, 10);
  });
});

describe("spiral path generator with expansion kinds", () => {
  it("a logarithmic spiral's radius doubles each turn (growth 2)", () => {
    const p = spiralGenerator.generate("s", {
      kind: "logarithmic", turns: 2, startRadius: 5, growth: 2, centerX: 0, centerY: 0,
    });
    // points at full turns sit on the +x axis: start, after 1 turn, after 2
    const r0 = Math.hypot(p.start.x, p.start.y);
    const r1pt = p.segments[89]!.to; // 90 steps per turn
    const r2pt = p.segments[179]!.to;
    expect(r0).toBeCloseTo(5, 9);
    expect(Math.hypot(r1pt.x, r1pt.y)).toBeCloseTo(10, 9);
    expect(Math.hypot(r2pt.x, r2pt.y)).toBeCloseTo(20, 9);
  });
});

describe("spiral-points placement (set rotations around the spiral)", () => {
  const base: SpiralPointsParams = {
    kind: "archimedean", startRadius: 0, growth: 10,
    goldenAngle: false, angleStepDeg: 90, count: 5,
    centerX: 0, centerY: 0, orient: "none", scale: 1,
  };

  it("places a shape every angleStepDeg degrees at the spiral's radius", () => {
    const ps = spiralPointsStrategy.generate(base, ctx).placements;
    expect(ps).toHaveLength(5);
    // θ = 0°,90°,180°,270°,360° on r = 10·revs → r = 0, 2.5, 5, 7.5, 10
    expect(ps[0]!.position.x).toBeCloseTo(0, 9);
    expect(ps[1]!.position.x).toBeCloseTo(0, 9);
    expect(ps[1]!.position.y).toBeCloseTo(2.5, 9);
    expect(ps[2]!.position.x).toBeCloseTo(-5, 9);
    expect(ps[2]!.position.y).toBeCloseTo(0, 9);
    expect(ps[3]!.position.y).toBeCloseTo(-7.5, 9);
    expect(ps[4]!.position.x).toBeCloseTo(10, 9);
    expect(ps[4]!.position.y).toBeCloseTo(0, 9);
  });

  it("goldenAngle overrides the step with 137.50776°", () => {
    const ps = spiralPointsStrategy.generate({ ...base, goldenAngle: true, count: 3 }, ctx).placements;
    const theta1 = Math.atan2(ps[1]!.position.y, ps[1]!.position.x);
    expect(((theta1 * 180) / Math.PI + 360) % 360).toBeCloseTo(GOLDEN_ANGLE_DEG, 6);
  });

  it("fermat + golden angle gives √i radii (phyllotaxis)", () => {
    const ps = spiralPointsStrategy.generate(
      { ...base, kind: "fermat", growth: 6, goldenAngle: true, count: 50 },
      ctx,
    ).placements;
    const rOf = (i: number) => Math.hypot(ps[i]!.position.x, ps[i]!.position.y);
    const revs = (i: number) => (i * GOLDEN_ANGLE_DEG) / 360;
    for (const i of [1, 10, 25, 49]) {
      expect(rOf(i)).toBeCloseTo(6 * Math.sqrt(revs(i)), 9);
    }
    // neighbouring seeds never collide (the point of the golden angle)
    for (let i = 1; i < 49; i++) {
      const d = Math.hypot(
        ps[i + 1]!.position.x - ps[i]!.position.x,
        ps[i + 1]!.position.y - ps[i]!.position.y,
      );
      expect(d).toBeGreaterThan(1);
    }
  });

  it("orient outward rotates each shape to its angle from the centre", () => {
    const ps = spiralPointsStrategy.generate({ ...base, orient: "outward" }, ctx).placements;
    expect(ps[1]!.rotation).toBeCloseTo(Math.PI / 2, 9);
    expect(ps[2]!.rotation).toBeCloseTo(Math.PI, 9);
  });

  it("orient tangent follows the spiral's direction", () => {
    // on a near-circular spiral (tiny growth) the tangent at θ=0 is ~+y
    const ps = spiralPointsStrategy.generate(
      { ...base, startRadius: 20, growth: 0.1, orient: "tangent" },
      ctx,
    ).placements;
    expect(ps[0]!.rotation).toBeCloseTo(Math.PI / 2, 2);
  });

  it("sets t so loops can run along the spiral order", () => {
    const ps = spiralPointsStrategy.generate({ ...base, count: 3 }, ctx).placements;
    expect(ps.map((p) => p.t)).toEqual([0, 0.5, 1]);
  });
});
