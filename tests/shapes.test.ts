// New built-in shapes: petal (pointed oval from two mirrored cubics) and
// star (n points, inner/outer radius). Geometry properties + save format.

import { describe, expect, it } from "vitest";
import { petalShape, starShape } from "../src/core/shape.js";
import { flatten } from "../src/core/path-sampler.js";
import { newLayerState, parseScene, serializeScene, mergeLayer, SHAPE_NAMES } from "../src/io/scene-file.js";
import type { Vec2 } from "../src/core/vec2.js";

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

describe("petal shape", () => {
  const L = 10;
  const petal = petalShape(L);
  const path = petal.paths[0]!;

  it("is one closed path of two cubics with tips at (0, ±length)", () => {
    expect(petal.paths).toHaveLength(1);
    expect(path.closed).toBe(true);
    expect(path.segments).toHaveLength(2);
    expect(path.segments.every((s) => s.kind === "cubic")).toBe(true);
    expect(path.start).toEqual({ x: 0, y: -L });
    expect(path.segments[0]!.to).toEqual({ x: 0, y: L });
    expect(path.segments[1]!.to).toEqual({ x: 0, y: -L });
  });

  it("the two halves mirror each other in x", () => {
    const [right, left] = path.segments as [
      { kind: "cubic"; c1: Vec2; c2: Vec2; to: Vec2 },
      { kind: "cubic"; c1: Vec2; c2: Vec2; to: Vec2 },
    ];
    // left half's controls are the right half's, x-negated, walked backwards
    expect(left.c1).toEqual({ x: -right.c2.x, y: right.c2.y });
    expect(left.c2).toEqual({ x: -right.c1.x, y: right.c1.y });
  });

  it("bulges in the middle but stays narrower than long (leaf proportions)", () => {
    const pts = flatten(path).points;
    const maxX = Math.max(...pts.map((p) => p.x));
    const minX = Math.min(...pts.map((p) => p.x));
    expect(maxX).toBeGreaterThan(0.2 * L); // really bulges
    expect(maxX).toBeLessThan(L);          // narrower than long
    expect(close(maxX, -minX, 1e-6)).toBe(true); // symmetric
    // never overshoots the tips vertically
    expect(Math.max(...pts.map((p) => Math.abs(p.y)))).toBeLessThanOrEqual(L + 1e-9);
  });

  it("anchor is the centre", () => {
    expect(petal.anchor).toEqual({ x: 0, y: 0 });
  });
});

describe("star shape", () => {
  const vertices = (n: number, outer: number, ratio: number): Vec2[] => {
    const p = starShape(n, outer, ratio).paths[0]!;
    return [p.start, ...p.segments.map((s) => (s.kind === "line" ? s.to : p.start))];
  };

  it("has 2n vertices alternating between outer and inner radius", () => {
    const vs = vertices(5, 10, 0.45);
    expect(vs).toHaveLength(10);
    vs.forEach((v, i) => {
      const r = Math.hypot(v.x, v.y);
      expect(close(r, i % 2 === 0 ? 10 : 4.5, 1e-9)).toBe(true);
    });
  });

  it("first point aims straight up and spacing is uniform (π/n)", () => {
    const vs = vertices(6, 8, 0.5);
    expect(close(vs[0]!.x, 0)).toBe(true);
    expect(close(vs[0]!.y, -8)).toBe(true);
    for (let i = 1; i < vs.length; i++) {
      const a0 = Math.atan2(vs[i - 1]!.y, vs[i - 1]!.x);
      const a1 = Math.atan2(vs[i]!.y, vs[i]!.x);
      const d = ((a1 - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      expect(close(d, Math.PI / 6, 1e-9)).toBe(true);
    }
  });

  it("clamps to at least 3 points and stays closed", () => {
    const p = starShape(2, 5).paths[0]!;
    expect(p.closed).toBe(true);
    expect([p.start, ...p.segments.map((s) => s.to)]).toHaveLength(6); // 2·3
  });
});

describe("save format knows the new shapes", () => {
  it("petal and star are in the sanitizer list", () => {
    expect(SHAPE_NAMES).toContain("petal");
    expect(SHAPE_NAMES).toContain("star");
  });

  it("round-trips a star layer", () => {
    const l = newLayerState("Stars", "tess-hex");
    l.shapeName = "star";
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id, layers: [l],
    };
    expect(parseScene(serializeScene(doc)).layers[0]!.shapeName).toBe("star");
  });

  it("mergeLayer accepts petal and still rejects unknown names", () => {
    expect(mergeLayer({ shapeName: "petal" }).shapeName).toBe("petal");
    expect(mergeLayer({ shapeName: "blobfish" }).shapeName).toBe("circle");
  });
});
