// Geometric clip/trim edge handling (§5.2): transformPath exactness, the
// polygon/polyline clip step, the full-path clip, the edge-mode prefilter,
// and renderer integration of the "clip" and "trim" modes.

import { describe, expect, it } from "vitest";
import {
  transformPath, pathFullyInside, clipPathToRect,
  clipPolygonToRect, clipPolylineToRect, pointInRect,
} from "../src/core/clip.js";
import { fromPoints, path as makePath } from "../src/core/path.js";
import { fromTRS, translate } from "../src/core/transform.js";
import { squareShape, circleShape } from "../src/core/shape.js";
import { applyEdgeHandling } from "../src/core/placement/edge-handling.js";
import type { Rect } from "../src/core/scene.js";
import { scene } from "../src/core/scene.js";
import { renderScene } from "../src/render/svg.js";
import { flatten } from "../src/core/path-sampler.js";
import type { Vec2 } from "../src/core/vec2.js";

const rect: Rect = { x: 0, y: 0, width: 100, height: 100 };
const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

// Signed area via the shoelace formula (positive in y-down for CW screen order).
const area = (pts: Vec2[]): number => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
};

const squareAt = (cx: number, cy: number, half: number) =>
  fromPoints("sq", [
    { x: cx - half, y: cy - half }, { x: cx + half, y: cy - half },
    { x: cx + half, y: cy + half }, { x: cx - half, y: cy + half },
  ], true);

describe("transformPath", () => {
  it("maps every control point exactly (affine image of a bézier)", () => {
    const p = makePath("p", { x: 1, y: 2 }, [
      { kind: "line", to: { x: 3, y: 4 } },
      { kind: "quad", c: { x: 5, y: 6 }, to: { x: 7, y: 8 } },
      { kind: "cubic", c1: { x: 9, y: 10 }, c2: { x: 11, y: 12 }, to: { x: 13, y: 14 } },
    ], true);
    const out = transformPath(p, translate(10, 20));
    expect(out.start).toEqual({ x: 11, y: 22 });
    expect(out.segments[0]).toEqual({ kind: "line", to: { x: 13, y: 24 } });
    expect(out.segments[1]).toEqual({ kind: "quad", c: { x: 15, y: 26 }, to: { x: 17, y: 28 } });
    expect(out.segments[2]).toEqual({
      kind: "cubic", c1: { x: 19, y: 30 }, c2: { x: 21, y: 32 }, to: { x: 23, y: 34 },
    });
    expect(out.closed).toBe(true);
  });

  it("scale+rotate+translate matches manual computation", () => {
    const p = fromPoints("p", [{ x: 1, y: 0 }], false);
    const t = fromTRS({ x: 10, y: 10 }, Math.PI / 2, 2);
    const out = transformPath(p, t);
    expect(close(out.start.x, 10)).toBe(true);
    expect(close(out.start.y, 12)).toBe(true); // (1,0)·2 rotated 90° → (0,2)
  });
});

describe("pathFullyInside / pointInRect", () => {
  it("accepts points on the boundary", () => {
    expect(pointInRect({ x: 0, y: 0 }, rect)).toBe(true);
    expect(pointInRect({ x: 100, y: 100 }, rect)).toBe(true);
    expect(pointInRect({ x: -0.001, y: 50 }, rect)).toBe(false);
  });

  it("is exact for curves via the control-point hull", () => {
    const inside = circleShape(10).paths[0]!; // around origin, r=10
    const centred = transformPath(inside, translate(50, 50));
    expect(pathFullyInside(centred, rect)).toBe(true);
    const straddling = transformPath(inside, translate(5, 50)); // crosses x=0
    expect(pathFullyInside(straddling, rect)).toBe(false);
  });
});

describe("clipPolygonToRect / clipPolylineToRect", () => {
  it("clips a polygon straddling an edge to the boundary", () => {
    const out = clipPolygonToRect(
      [{ x: -10, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 30 }, { x: -10, y: 30 }], rect);
    expect(out.length).toBeGreaterThanOrEqual(3);
    for (const p of out) expect(pointInRect(p, rect, 1e-7)).toBe(true);
    expect(close(area(out), 200)).toBe(true); // half of the 20×20 square
  });

  it("returns [] for a polygon fully outside", () => {
    const out = clipPolygonToRect(
      [{ x: -30, y: 10 }, { x: -10, y: 10 }, { x: -10, y: 30 }, { x: -30, y: 30 }], rect);
    expect(out).toEqual([]);
  });

  it("splits an open polyline that leaves and re-enters into two runs", () => {
    const runs = clipPolylineToRect(
      [{ x: 10, y: 50 }, { x: -20, y: 50 }, { x: -20, y: 60 }, { x: 10, y: 60 }], rect);
    expect(runs).toHaveLength(2);
    for (const run of runs) {
      expect(run.length).toBeGreaterThanOrEqual(2);
      for (const p of run) expect(pointInRect(p, rect, 1e-7)).toBe(true);
    }
    // each run is cut at x = 0
    expect(runs.some((r) => r.some((p) => close(p.x, 0)))).toBe(true);
  });

  it("keeps a fully-inside polyline as one run", () => {
    const runs = clipPolylineToRect([{ x: 10, y: 10 }, { x: 90, y: 90 }], rect);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toHaveLength(2);
  });
});

describe("clipPathToRect", () => {
  it("returns a fully-inside path UNTOUCHED (true curves intact)", () => {
    const circle = transformPath(circleShape(10).paths[0]!, translate(50, 50));
    const out = clipPathToRect(circle, rect);
    expect(out).toHaveLength(1);
    expect(out[0]).toBe(circle); // identity, not a flattened copy
    expect(out[0]!.segments.every((s) => s.kind === "cubic")).toBe(true);
  });

  it("clips a straddling closed square to the boundary and keeps it closed", () => {
    const out = clipPathToRect(squareAt(0, 50, 10), rect); // half outside x<0
    expect(out).toHaveLength(1);
    expect(out[0]!.closed).toBe(true);
    const pts = flatten(out[0]!).points;
    for (const p of pts) expect(pointInRect(p, rect, 1e-7)).toBe(true);
    expect(close(area(pts.slice(0, -1)), 200)).toBe(true); // half of 20×20
  });

  it("clips a straddling circle: result closed, all points inside", () => {
    const circle = transformPath(circleShape(10).paths[0]!, translate(0, 50));
    const out = clipPathToRect(circle, rect);
    expect(out).toHaveLength(1);
    expect(out[0]!.closed).toBe(true);
    const pts = flatten(out[0]!).points;
    for (const p of pts) expect(pointInRect(p, rect, 1e-6)).toBe(true);
    // roughly half the circle's area survives (flattening tolerance applies)
    expect(area(pts.slice(0, -1))).toBeGreaterThan(0.45 * Math.PI * 100);
    expect(area(pts.slice(0, -1))).toBeLessThan(0.55 * Math.PI * 100);
  });

  it("drops a fully-outside shape", () => {
    expect(clipPathToRect(squareAt(-30, 50, 10), rect)).toEqual([]);
    const circle = transformPath(circleShape(10).paths[0]!, translate(-50, 50));
    expect(clipPathToRect(circle, rect)).toEqual([]);
  });
});

describe("edge-handling prefilter for geometric modes", () => {
  const placements = [
    { position: { x: -8, y: 50 }, rotation: 0, scale: 1 },  // near edge, outside
    { position: { x: 2, y: 50 }, rotation: 0, scale: 1 },   // near edge, inside
    { position: { x: 50, y: 50 }, rotation: 0, scale: 1 },  // deep inside
    { position: { x: -25, y: 50 }, rotation: 0, scale: 1 }, // far outside
  ];

  it("clip/trim keep all candidates within one cell of the bounds", () => {
    for (const mode of ["clip", "trim"] as const) {
      const out = applyEdgeHandling(placements, rect, mode, 10);
      expect(out).toHaveLength(3); // only the far-outside one dropped
    }
  });

  it("centre-test modes behave as before", () => {
    expect(applyEdgeHandling(placements, rect, "exclude-partial", 10)).toHaveLength(1);
    expect(applyEdgeHandling(placements, rect, "include-partial", 10)).toHaveLength(2);
  });
});

describe("renderer integration", () => {
  const layer = (edge: { mode: "clip" | "trim" } | undefined, x: number) => ({
    kind: "placements" as const,
    id: "l",
    shape: squareShape(20), // 20mm square, half-width 10
    points: { id: "pts", placements: [{ position: { x, y: 50 }, rotation: 0, scale: 1 }] },
    ...(edge && { edge }),
    visible: true,
  });

  it("clip mode cuts a straddling shape at the boundary", () => {
    const svg = renderScene(scene(rect, [layer({ mode: "clip" }, 0)]));
    expect(svg).toContain("<path");
    // no negative x coordinate survives in the path data
    const ds = [...svg.matchAll(/d="([^"]+)"/g)].map((m) => m[1]!);
    for (const d of ds) expect(d.includes("-")).toBe(false);
  });

  it("trim mode drops a straddling shape but keeps an inside one", () => {
    const crossing = renderScene(scene(rect, [layer({ mode: "trim" }, 0)]));
    expect(crossing).not.toContain("<path");
    const inside = renderScene(scene(rect, [layer({ mode: "trim" }, 50)]));
    expect(inside).toContain("<path");
  });

  it("no edge mode renders the straddling shape untouched", () => {
    const svg = renderScene(scene(rect, [layer(undefined, 0)]));
    expect(svg).toContain("-10"); // geometry extends outside the bounds
  });
});
