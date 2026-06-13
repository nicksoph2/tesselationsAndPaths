// User-function specs (§6 "function" mode): the JSON format, the sampled
// geometry, and the bundled bird example round-tripping through LayerState.

import { describe, it, expect } from "vitest";
import { parseFunctionSpec, peekFunctionKind } from "../src/core/function-spec.js";
import {
  samplePathPoints, functionPath, sampleCircles, functionBounds,
  EXAMPLE_FUNCTION_SOURCE,
} from "../src/generate/paths/function-path.js";
import { length as pathLength, pointAt } from "../src/core/path-sampler.js";
import { mergeLayer, newLayerState } from "../src/io/scene-file.js";

const circleSpec = JSON.stringify({
  kind: "parametric",
  x: "cos(2*pi*t)",
  y: "sin(2*pi*t)",
  samples: 64,
  closed: true,
});

describe("parseFunctionSpec", () => {
  it("parses parametric with defaults (domain 0–1, samples)", () => {
    const s = parseFunctionSpec(JSON.stringify({ kind: "parametric", x: "t", y: "t" }));
    if (s.kind !== "parametric") throw new Error("kind");
    expect(s.from).toBe(0);
    expect(s.to).toBe(1);
    expect(s.samples).toBe(500);
    expect(s.closed).toBe(false);
    expect(s.x(0.25)).toBe(0.25);
  });

  it("parses polar with default 0–2π domain and constant-expression bounds", () => {
    const s = parseFunctionSpec(JSON.stringify({ kind: "polar", r: "1 + cos(theta)" }));
    if (s.kind !== "polar") throw new Error("kind");
    expect(s.to).toBeCloseTo(2 * Math.PI, 12);
    const s2 = parseFunctionSpec(JSON.stringify({
      kind: "polar", r: "theta", domain: { from: 0, to: "6*pi" },
    }));
    if (s2.kind !== "polar") throw new Error("kind");
    expect(s2.to).toBeCloseTo(6 * Math.PI, 12);
  });

  it("circles requires x, y, r and an explicit domain", () => {
    const ok = parseFunctionSpec(JSON.stringify({
      kind: "circles", x: "t", y: "0", r: "1", domain: { from: -1, to: 1 }, samples: 5,
    }));
    expect(ok.kind).toBe("circles");
    expect(() => parseFunctionSpec(JSON.stringify({
      kind: "circles", x: "t", y: "0", r: "1",
    }))).toThrow(/domain/);
    expect(() => parseFunctionSpec(JSON.stringify({
      kind: "circles", x: "t", y: "0", domain: { from: 0, to: 1 },
    }))).toThrow(/"r"/);
  });

  it("clamps samples and rejects bad input with clear errors", () => {
    const s = parseFunctionSpec(JSON.stringify({
      kind: "parametric", x: "t", y: "t", samples: 1e9,
    }));
    expect(s.samples).toBe(50000);
    expect(() => parseFunctionSpec("not json")).toThrow(/Not valid JSON/);
    expect(() => parseFunctionSpec(JSON.stringify({ kind: "spiral" }))).toThrow(/"kind"/);
    expect(() => parseFunctionSpec(JSON.stringify({ kind: "parametric", x: "t" })))
      .toThrow(/"y"/);
    expect(() => parseFunctionSpec(JSON.stringify({
      kind: "parametric", x: "2q", y: "t",
    }))).toThrow(/"x"/);
    expect(() => parseFunctionSpec(JSON.stringify({
      kind: "parametric", x: "t", y: "t", domain: { from: 1, to: 1 },
    }))).toThrow(/differ/);
  });

  it("peekFunctionKind reads only the kind, tolerating bad JSON", () => {
    expect(peekFunctionKind(circleSpec)).toBe("parametric");
    expect(peekFunctionKind(EXAMPLE_FUNCTION_SOURCE)).toBe("circles");
    expect(peekFunctionKind("{ typing…")).toBeNull();
    expect(peekFunctionKind(JSON.stringify({ kind: "nope" }))).toBeNull();
  });
});

describe("function geometry", () => {
  it("parametric unit circle: all samples on radius 1, distinct endpoints when closed", () => {
    const spec = parseFunctionSpec(circleSpec);
    if (spec.kind === "circles") throw new Error("kind");
    const pts = samplePathPoints(spec);
    expect(pts).toHaveLength(64);
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeCloseTo(1, 9);
    // closed sampling covers [from, to): the last point is NOT the start
    const last = pts[pts.length - 1]!;
    expect(Math.hypot(last.x - pts[0]!.x, last.y - pts[0]!.y)).toBeGreaterThan(1e-3);
  });

  it("closed path returns to its start and has roughly the right length", () => {
    const spec = parseFunctionSpec(circleSpec);
    if (spec.kind === "circles") throw new Error("kind");
    const path = functionPath("p", spec);
    const start = pointAt(path, 0);
    const end = pointAt(path, 1);
    expect(end.x).toBeCloseTo(start.x, 9);
    expect(end.y).toBeCloseTo(start.y, 9);
    expect(pathLength(path)).toBeCloseTo(2 * Math.PI, 2);
  });

  it("polar rose r=cos(3θ) closes over 0–π", () => {
    const spec = parseFunctionSpec(JSON.stringify({
      kind: "polar", r: "cos(3*theta)", domain: { from: 0, to: "pi" }, samples: 120, closed: true,
    }));
    if (spec.kind === "circles") throw new Error("kind");
    const path = functionPath("rose", spec);
    const a = pointAt(path, 0);
    const b = pointAt(path, 1);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
  });

  it("sampleCircles evaluates centre and radius per k", () => {
    const spec = parseFunctionSpec(JSON.stringify({
      kind: "circles", x: "t", y: "2*t", r: "abs(t)/2",
      domain: { from: -2, to: 2 }, samples: 5,
    }));
    if (spec.kind !== "circles") throw new Error("kind");
    const cs = sampleCircles(spec);
    expect(cs).toHaveLength(5);
    expect(cs[0]).toEqual({ x: -2, y: -4, r: 1 });
    expect(cs[2]).toEqual({ x: 0, y: 0, r: 0 });
    expect(cs[4]).toEqual({ x: 2, y: 4, r: 1 });
  });

  it("functionBounds includes circle radii", () => {
    const spec = parseFunctionSpec(JSON.stringify({
      kind: "circles", x: "t", y: "0", r: "1", domain: { from: -1, to: 1 }, samples: 3,
    }));
    const b = functionBounds(spec);
    expect(b.minX).toBe(-2);
    expect(b.maxX).toBe(2);
    expect(b.minY).toBe(-1);
    expect(b.maxY).toBe(1);
  });
});

describe("the bundled bird example", () => {
  it("parses, samples 20001 finite circles, and spans a sensible box", () => {
    const spec = parseFunctionSpec(EXAMPLE_FUNCTION_SOURCE);
    if (spec.kind !== "circles") throw new Error("kind");
    expect(spec.samples).toBe(20001);
    expect(spec.from).toBe(-10000);
    expect(spec.to).toBe(10000);
    const cs = sampleCircles(spec);
    expect(cs).toHaveLength(20001);
    for (const c of cs) {
      expect(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.r)).toBe(true);
      expect(c.r).toBeGreaterThan(0);
      expect(c.r).toBeLessThan(0.2); // R(k) ∈ [1/50, 1/50+1/10+1/20]
    }
    const b = functionBounds(spec);
    expect(b.maxX - b.minX).toBeGreaterThan(1); // the bird is wider than a unit
    expect(b.maxX - b.minX).toBeLessThan(10);
    expect(b.maxY - b.minY).toBeGreaterThan(0.5);
  });
});

describe("LayerState round-trip", () => {
  it("new layers carry the example; merge keeps a custom function", () => {
    expect(newLayerState("L").func.source).toBe(EXAMPLE_FUNCTION_SOURCE);
    const merged = mergeLayer({
      mode: "function",
      func: { source: '{"kind":"polar","r":"theta"}', scale: 20 },
    });
    expect(merged.mode).toBe("function");
    expect(merged.func.source).toBe('{"kind":"polar","r":"theta"}');
    expect(merged.func.scale).toBe(20);
  });

  it("old saves without func load with defaults (back-compat)", () => {
    const merged = mergeLayer({ mode: "tess-square", shapeSize: 7 });
    expect(merged.func.source).toBe(EXAMPLE_FUNCTION_SOURCE);
    expect(merged.func.scale).toBe(38);
    expect(merged.shapeSize).toBe(7);
  });
});
