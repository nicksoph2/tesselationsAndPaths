// SVG shape import (§4.3): path-data parsing (absolute/relative commands,
// shorthands, arcs, multiple sub-paths), d-attribute extraction, geometry
// normalisation, save-format round-trip with sanitization.

import { describe, expect, it } from "vitest";
import {
  parsePathData, extractPathData, normalizePaths, shapeFromSvg,
} from "../src/io/svg-import.js";
import { flatten } from "../src/core/path-sampler.js";
import { parseScene, serializeScene, newLayerState, sanitizeShapes } from "../src/io/scene-file.js";
import type { Vec2 } from "../src/core/vec2.js";

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const closeV = (a: Vec2, b: Vec2, eps = 1e-6) => close(a.x, b.x, eps) && close(a.y, b.y, eps);

describe("parsePathData — commands", () => {
  it("parses M/L/Z into a closed line path", () => {
    const [p] = parsePathData("M 0 0 L 10 0 L 10 10 Z");
    expect(p).toBeDefined();
    expect(p!.start).toEqual({ x: 0, y: 0 });
    expect(p!.segments).toEqual([
      { kind: "line", to: { x: 10, y: 0 } },
      { kind: "line", to: { x: 10, y: 10 } },
    ]);
    expect(p!.closed).toBe(true);
  });

  it("parses relative commands and h/v shorthands", () => {
    const [p] = parsePathData("m 5 5 l 10 0 v 10 h -10 z");
    expect(p!.start).toEqual({ x: 5, y: 5 });
    expect(p!.segments).toEqual([
      { kind: "line", to: { x: 15, y: 5 } },
      { kind: "line", to: { x: 15, y: 15 } },
      { kind: "line", to: { x: 5, y: 15 } },
    ]);
    expect(p!.closed).toBe(true);
  });

  it("parses C/Q and the S/T reflected shorthands", () => {
    const [p] = parsePathData("M 0 0 C 1 1 2 1 3 0 S 5 -1 6 0 Q 7 1 8 0 T 10 0");
    const segs = p!.segments;
    expect(segs[0]).toEqual({ kind: "cubic", c1: { x: 1, y: 1 }, c2: { x: 2, y: 1 }, to: { x: 3, y: 0 } });
    // S reflects the previous c2 (2,1) about (3,0) → (4,-1)
    expect(segs[1]).toEqual({ kind: "cubic", c1: { x: 4, y: -1 }, c2: { x: 5, y: -1 }, to: { x: 6, y: 0 } });
    expect(segs[2]).toEqual({ kind: "quad", c: { x: 7, y: 1 }, to: { x: 8, y: 0 } });
    // T reflects the previous quad control (7,1) about (8,0) → (9,-1)
    expect(segs[3]).toEqual({ kind: "quad", c: { x: 9, y: -1 }, to: { x: 10, y: 0 } });
  });

  it("handles implicit command repetition and comma separators", () => {
    const [p] = parsePathData("M0,0 L1,0 2,0 3,0");
    expect(p!.segments).toHaveLength(3);
    expect(p!.segments[2]).toEqual({ kind: "line", to: { x: 3, y: 0 } });
  });

  it("implicit pairs after M become lines", () => {
    const [p] = parsePathData("M 0 0 1 1 2 2");
    expect(p!.segments).toEqual([
      { kind: "line", to: { x: 1, y: 1 } },
      { kind: "line", to: { x: 2, y: 2 } },
    ]);
  });

  it("parses scientific notation and packed negative numbers", () => {
    const [p] = parsePathData("M1e1 0L-5-5");
    expect(p!.start).toEqual({ x: 10, y: 0 });
    expect(p!.segments[0]).toEqual({ kind: "line", to: { x: -5, y: -5 } });
  });

  it("splits multiple sub-paths in one d", () => {
    const ps = parsePathData("M 0 0 L 1 0 Z M 5 5 L 6 5 L 6 6 Z");
    expect(ps).toHaveLength(2);
    expect(ps[0]!.closed).toBe(true);
    expect(ps[1]!.start).toEqual({ x: 5, y: 5 });
  });

  it("approximates arcs with cubics that land exactly on the endpoint", () => {
    const [p] = parsePathData("M 10 0 A 10 10 0 0 1 0 10"); // quarter circle r=10
    expect(p!.segments.every((s) => s.kind === "cubic")).toBe(true);
    const last = p!.segments[p!.segments.length - 1]!;
    expect(closeV(last.to, { x: 0, y: 10 })).toBe(true);
    // every flattened point sits on the r=10 circle about the origin (≈0.1% tol)
    for (const pt of flatten(p!).points) {
      expect(close(Math.hypot(pt.x, pt.y), 10, 0.05)).toBe(true);
    }
  });

  it("handles packed arc flags (a1 1 0 011 0 style)", () => {
    const ps = parsePathData("M 0 0 a10 10 0 011 1");
    expect(ps[0]!.segments.length).toBeGreaterThan(0);
    const last = ps[0]!.segments[ps[0]!.segments.length - 1]!;
    expect(closeV(last.to, { x: 1, y: 1 })).toBe(true);
  });

  it("rejects garbage", () => {
    expect(() => parsePathData("L 1 2")).not.toThrow(); // L before M is tolerated as data...
    expect(() => parsePathData("xyz")).toThrow();
  });
});

describe("extractPathData", () => {
  it("finds every path d across attribute styles, ignoring styling", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">
      <path fill="#f00" d="M 0 0 L 1 1"/>
      <path d='M 2 2 L 3 3' stroke="blue" />
      <rect x="0" y="0" width="5" height="5"/>
    </svg>`;
    expect(extractPathData(svg)).toEqual(["M 0 0 L 1 1", "M 2 2 L 3 3"]);
  });
});

describe("normalizePaths / shapeFromSvg", () => {
  const svg = `<svg><path d="M 100 100 L 140 100 L 140 120 L 100 120 Z"/></svg>`;

  it("centres the bbox on the anchor and scales max dimension to 2", () => {
    const shape = shapeFromSvg(svg, "test", "rect");
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of shape.paths) {
      for (const pt of flatten(p).points) {
        minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
        minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
      }
    }
    expect(close(minX + maxX, 0)).toBe(true); // centred
    expect(close(minY + maxY, 0)).toBe(true);
    expect(close(maxX - minX, 2)).toBe(true); // 40 wide → 2 (the max dim)
    expect(close(maxY - minY, 1)).toBe(true); // 20 tall → 1 (aspect kept)
    expect(shape.source).toBe("imported-svg");
    expect(shape.anchor).toEqual({ x: 0, y: 0 });
    expect(shape.paths[0]!.closed).toBe(true);
  });

  it("supports multiple sub-paths across multiple path elements", () => {
    const multi = `<svg><path d="M0 0 L1 0 L1 1 Z"/><path d="M5 5 L6 5 L6 6 Z"/></svg>`;
    expect(shapeFromSvg(multi, "m", "multi").paths).toHaveLength(2);
  });

  it("throws when the file has no path data", () => {
    expect(() => shapeFromSvg("<svg><rect width='5' height='5'/></svg>", "x", "x")).toThrow();
  });

  it("normalizePaths leaves an empty list alone", () => {
    expect(normalizePaths([])).toEqual([]);
  });
});

describe("save format carries imported shapes (§4.3)", () => {
  const shape = shapeFromSvg(
    `<svg><path d="M 0 0 C 1 1 2 1 3 0 L 3 3 Z"/></svg>`, "svg-abc", "blob");

  it("round-trips a scene with an imported shape referenced by a layer", () => {
    const l = newLayerState("Blobs", "tess-square");
    l.shapeName = "svg-abc";
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id,
      layers: [l], shapes: [shape],
    };
    const out = parseScene(serializeScene(doc));
    expect(out.shapes).toEqual([shape]);
    expect(out.layers[0]!.shapeName).toBe("svg-abc");
  });

  it("a reference to a missing shape falls back to the default builtin", () => {
    const l = newLayerState("Lost", "tess-square");
    l.shapeName = "svg-gone";
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id, layers: [l],
    };
    const out = parseScene(serializeScene(doc));
    expect(out.layers[0]!.shapeName).toBe("circle");
  });

  it("sanitizeShapes drops malformed entries but keeps valid ones", () => {
    const good = JSON.parse(JSON.stringify(shape));
    const out = sanitizeShapes([
      good,
      { id: "bad", paths: [{ start: { x: 0, y: "no" }, segments: [] }] },
      { paths: [] },
      42,
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe("svg-abc");
  });
});
