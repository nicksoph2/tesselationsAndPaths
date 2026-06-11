import { describe, it, expect } from "vitest";
import { fixed } from "../src/core/style/fixed.js";
import {
  numberLoop, colorLoop, ease, orderingRank, loopFraction,
} from "../src/core/style/loop.js";
import { evaluateStyle, driverRegistry } from "../src/core/style/driver.js";
import type { ModulationContext, LayerStyle } from "../src/core/style/driver.js";
import type { Placement } from "../src/core/pointset.js";
import { vec2 } from "../src/core/vec2.js";

// n placements in a row, 10mm apart, starting at the origin.
const rowOf = (n: number): Placement[] =>
  Array.from({ length: n }, (_, i) => ({
    position: vec2(i * 10, 0),
    rotation: 0,
    scale: 1,
  }));

const ctxOf = (placements: readonly Placement[]): ModulationContext => ({
  placements,
  bounds: { x: 0, y: 0, width: 200, height: 200 },
});

// Evaluate a driver across a whole row, for sequence assertions.
const sweep = <T>(driver: { evaluate: (p: Placement, i: number, c: ModulationContext) => T }, n: number): T[] => {
  const ps = rowOf(n);
  const ctx = ctxOf(ps);
  return ps.map((p, i) => driver.evaluate(p, i, ctx));
};

describe("fixed driver", () => {
  it("returns its value regardless of placement", () => {
    const d = fixed("#123456");
    const ps = rowOf(3);
    const ctx = ctxOf(ps);
    expect(d.evaluate(ps[0]!, 0, ctx)).toBe("#123456");
    expect(d.evaluate(ps[2]!, 2, ctx)).toBe("#123456");
  });
});

describe("loopFraction (loop-of-N-points arithmetic)", () => {
  it("wrap: a loop of L points covers 0..(L−1)/L; point L starts the next cycle", () => {
    expect(loopFraction(0, 4, "wrap")).toBe(0);
    expect(loopFraction(1, 4, "wrap")).toBe(0.25);
    expect(loopFraction(3, 4, "wrap")).toBe(0.75);
    expect(loopFraction(4, 4, "wrap")).toBe(0); // point L+1 (rank L) = first again
    expect(loopFraction(6, 4, "wrap")).toBe(0.5);
  });

  it("bounce: forwards over L steps, then backwards", () => {
    const fr = (r: number) => loopFraction(r, 4, "bounce");
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(fr)).toEqual([0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0]);
  });

  it("hold: one pass then stays at the end", () => {
    const fr = (r: number) => loopFraction(r, 4, "hold");
    expect([0, 2, 4, 5, 9].map(fr)).toEqual([0, 0.5, 1, 1, 1]);
  });
});

describe("numberLoop with percent stops", () => {
  it("graduates between percent stops across the loop length", () => {
    const d = numberLoop({
      stops: [{ percent: 0, value: 0 }, { percent: 100, value: 10 }],
      loopLength: 4, mode: "hold",
    });
    expect(sweep(d, 7)).toEqual([0, 2.5, 5, 7.5, 10, 10, 10]);
  });

  it("wrap graduates back to the FIRST stop's value at the end of the loop", () => {
    // stops at 0% and 50%; the 50→100% gap is the wrap segment back to 0
    const d = numberLoop({
      stops: [{ percent: 0, value: 0 }, { percent: 50, value: 10 }],
      loopLength: 4, mode: "wrap",
    });
    expect(sweep(d, 8)).toEqual([0, 5, 10, 5, 0, 5, 10, 5]);
  });

  it("the 0/20/50/75% example: values past 75% graduate toward the first stop", () => {
    const d = numberLoop({
      stops: [
        { percent: 0, value: 0 },
        { percent: 20, value: 20 },
        { percent: 50, value: 50 },
        { percent: 75, value: 75 },
      ],
      loopLength: 20, mode: "wrap",
    });
    const ps = rowOf(21);
    const ctx = ctxOf(ps);
    const at = (i: number) => d.evaluate(ps[i]!, i, ctx);
    expect(at(0)).toBe(0);    // 0%
    expect(at(4)).toBe(20);   // 20% → point 5
    expect(at(10)).toBe(50);  // 50% → point 11
    expect(at(15)).toBe(75);  // 75% → point 16
    // 85% sits inside the wrap segment 75%→100%: 40% of the way back to 0
    expect(at(17)).toBeCloseTo(75 + (0 - 75) * 0.4, 10);
    // point 21 (rank 20) = first point of the next cycle = first value
    expect(at(20)).toBe(0);
  });

  it("a loop whose first stop is not at 0% wraps through it cyclically", () => {
    const d = numberLoop({
      stops: [{ percent: 25, value: 10 }, { percent: 75, value: 20 }],
      loopLength: 4, mode: "wrap",
    });
    // rank 0 → u=0, inside the wrap segment (75% → 125%≡25%), halfway
    expect(sweep(d, 4)).toEqual([15, 10, 15, 20]);
  });

  it("bounce runs the gradient backwards then forwards", () => {
    const d = numberLoop({
      stops: [{ percent: 0, value: 0 }, { percent: 100, value: 10 }],
      loopLength: 4, mode: "bounce",
    });
    expect(sweep(d, 9)).toEqual([0, 2.5, 5, 7.5, 10, 7.5, 5, 2.5, 0]);
  });

  it("hold clamps outside the stop range instead of wrapping", () => {
    const d = numberLoop({
      stops: [{ percent: 25, value: 1 }, { percent: 75, value: 3 }],
      loopLength: 4, mode: "hold",
    });
    expect(sweep(d, 5)).toEqual([1, 1, 2, 3, 3]);
  });

  it("a single stop is a constant", () => {
    const d = numberLoop({ stops: [{ percent: 30, value: 7 }], loopLength: 10, mode: "wrap" });
    expect(sweep(d, 5)).toEqual([7, 7, 7, 7, 7]);
  });

  it("rejects an empty stop list", () => {
    expect(() => numberLoop({ stops: [], loopLength: 10, mode: "wrap" })).toThrow();
  });

  it("easing shapes the graduation between stops", () => {
    const d = numberLoop({
      stops: [{ percent: 0, value: 0 }, { percent: 100, value: 10 }],
      loopLength: 4, mode: "hold", easing: "ease-in",
    });
    const vals = sweep(d, 5);
    expect(vals[0]).toBe(0);
    expect(vals[4]).toBe(10);
    expect(vals[2]!).toBeLessThan(5); // ease-in lags below linear at the midpoint
  });
});

describe("orderings (rank-based, so percent loops apply over any sequence)", () => {
  it("index ordering is the placement order", () => {
    const ps = rowOf(4);
    const ctx = ctxOf(ps);
    expect(orderingRank({ kind: "index" }, ps[2]!, 2, ctx)).toBe(2);
  });

  it("distance ordering ranks placements by distance from a point", () => {
    const ps = rowOf(5); // x = 0,10,20,30,40
    const ctx = ctxOf(ps);
    const ord = { kind: "distance", from: vec2(40, 0) } as const;
    expect(orderingRank(ord, ps[4]!, 4, ctx)).toBe(0);
    expect(orderingRank(ord, ps[0]!, 0, ctx)).toBe(4);
    expect(orderingRank(ord, ps[2]!, 2, ctx)).toBe(2);
  });

  it("t ordering ranks by the path parameter", () => {
    const ps: Placement[] = [
      { position: vec2(0, 0), rotation: 0, scale: 1, t: 0.9 },
      { position: vec2(0, 0), rotation: 0, scale: 1, t: 0.1 },
      { position: vec2(0, 0), rotation: 0, scale: 1, t: 0.5 },
    ];
    const ctx = ctxOf(ps);
    expect(orderingRank({ kind: "t" }, ps[0]!, 0, ctx)).toBe(2);
    expect(orderingRank({ kind: "t" }, ps[1]!, 1, ctx)).toBe(0);
    expect(orderingRank({ kind: "t" }, ps[2]!, 2, ctx)).toBe(1);
  });
});

describe("easing", () => {
  it("all easings are anchored at 0 and 1", () => {
    for (const k of ["linear", "ease-in", "ease-out", "ease-in-out"] as const) {
      expect(ease(k, 0)).toBe(0);
      expect(ease(k, 1)).toBe(1);
    }
  });
});

describe("colorLoop", () => {
  it("graduates colour between stops and wraps back to the first colour", () => {
    const d = colorLoop({
      stops: [{ percent: 0, value: "#ff0000" }, { percent: 50, value: "#ffff00" }],
      loopLength: 4, mode: "wrap",
    });
    const ps = rowOf(6);
    const ctx = ctxOf(ps);
    expect(d.evaluate(ps[0]!, 0, ctx)).toBe("#ff0000");
    expect(d.evaluate(ps[1]!, 1, ctx)).toBe("#ff8000"); // halfway to yellow
    expect(d.evaluate(ps[2]!, 2, ctx)).toBe("#ffff00"); // 50%
    expect(d.evaluate(ps[3]!, 3, ctx)).toBe("#ff8000"); // graduating BACK to red
    expect(d.evaluate(ps[4]!, 4, ctx)).toBe("#ff0000"); // next cycle's first point
  });
});

describe("evaluateStyle (independent per-property loops)", () => {
  it("evaluates only the properties that have drivers", () => {
    const style: LayerStyle = {
      fill: { driver: fixed("#112233") },
      strokeWidth: {
        driver: numberLoop({
          stops: [{ percent: 0, value: 1 }, { percent: 100, value: 3 }],
          loopLength: 2, mode: "hold",
        }),
      },
    };
    const ps = rowOf(3);
    const ctx = ctxOf(ps);
    const ev = evaluateStyle(style, ps[1]!, 1, ctx);
    expect(ev.fill).toBe("#112233");
    expect(ev.strokeWidth).toBe(2);
    expect(ev.opacity).toBeUndefined();
    expect(ev.scale).toBeUndefined();
  });

  it("properties loop independently (different loop lengths)", () => {
    const style: LayerStyle = {
      scale: {
        driver: numberLoop({
          stops: [{ percent: 0, value: 0 }, { percent: 100, value: 3 }],
          loopLength: 3, mode: "wrap",
        }),
      },
      opacity: {
        driver: numberLoop({
          stops: [{ percent: 0, value: 0 }, { percent: 100, value: 1 }],
          loopLength: 5, mode: "wrap",
        }),
      },
    };
    const ps = rowOf(6);
    const ctx = ctxOf(ps);
    const at = (i: number) => evaluateStyle(style, ps[i]!, i, ctx);
    expect(at(3).scale).toBe(0);    // scale wrapped (loop of 3)
    expect(at(3).opacity).toBe(0.6); // opacity still climbing (loop of 5)
  });
});

describe("driver registry", () => {
  it("has fixed and loop registered", () => {
    const kinds = driverRegistry.list().map((d) => d.kind);
    expect(kinds).toContain("fixed");
    expect(kinds).toContain("loop");
  });
});
