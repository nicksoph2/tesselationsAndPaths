// Motif pieces (§5.3): the seed-of-life shapes (leaf, concave triangle),
// the piece transform over PointSets, the save format, and the Seed of Life
// preset's tiling geometry (pieces land exactly on the triangular lattice).

import { describe, expect, it } from "vitest";
import { leafShape, concaveTriangleShape, arcSegments } from "../src/core/shape.js";
import { applyPiece } from "../src/core/placement/pieces.js";
import { flatten } from "../src/core/path-sampler.js";
import { transformPath, pathFullyInside } from "../src/core/clip.js";
import { fromTRS } from "../src/core/transform.js";
import {
  newLayerState, mergeLayer, parseScene, serializeScene,
} from "../src/io/scene-file.js";
import { PRESETS } from "../src/io/presets.js";
import type { Vec2 } from "../src/core/vec2.js";
import type { PointSet } from "../src/core/pointset.js";

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const closeV = (a: Vec2, b: Vec2, eps = 1e-6) => close(a.x, b.x, eps) && close(a.y, b.y, eps);

describe("arcSegments", () => {
  it("lands exactly on the arc endpoints and stays on the circle", () => {
    const segs = arcSegments({ x: 2, y: 1 }, 5, 0, Math.PI); // half circle → 2 cubics
    expect(segs).toHaveLength(2);
    expect(closeV(segs[1]!.to, { x: -3, y: 1 })).toBe(true);
    const path = { id: "a", start: { x: 7, y: 1 }, segments: segs, closed: false };
    for (const p of flatten(path).points) {
      expect(close(Math.hypot(p.x - 2, p.y - 1), 5, 0.005)).toBe(true); // ≤0.03% r
    }
  });
});

describe("leaf shape (vesica)", () => {
  const a = 10; // half-length; the seed-of-life circles then have radius 2a
  const leaf = leafShape(a);
  const path = leaf.paths[0]!;

  it("is closed with tips at (0, ±a)", () => {
    expect(path.closed).toBe(true);
    expect(path.start).toEqual({ x: 0, y: -a });
    const ends = path.segments.map((s) => s.to);
    expect(ends.some((p) => closeV(p, { x: 0, y: a }))).toBe(true);
    expect(closeV(ends[ends.length - 1]!, { x: 0, y: -a })).toBe(true);
  });

  it("each side lies on a radius-2a circle centred (∓√3a, 0) — true seed-of-life arcs", () => {
    const pts = flatten(path).points;
    for (const p of pts) {
      const dRight = Math.hypot(p.x + Math.sqrt(3) * a, p.y); // centre (−√3a, 0)
      const dLeft = Math.hypot(p.x - Math.sqrt(3) * a, p.y);  // centre (+√3a, 0)
      // every boundary point sits on one of the two circles
      expect(close(dRight, 2 * a, 0.02) || close(dLeft, 2 * a, 0.02)).toBe(true);
    }
  });

  it("has the slim vesica width 2(2−√3)·a, symmetric in x", () => {
    const pts = flatten(path).points;
    const maxX = Math.max(...pts.map((p) => p.x));
    const minX = Math.min(...pts.map((p) => p.x));
    expect(close(maxX, (2 - Math.sqrt(3)) * a, 0.01)).toBe(true);
    expect(close(maxX, -minX, 0.01)).toBe(true);
  });
});

describe("concave triangle shape", () => {
  const rc = 10;
  const s = rc * Math.sqrt(3);
  const tri = concaveTriangleShape(rc);
  const path = tri.paths[0]!;
  const corners = [0, 1, 2].map((i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
    return { x: rc * Math.cos(ang), y: rc * Math.sin(ang) };
  });

  it("is closed with corners on the circumcircle (apex up, like triangleShape)", () => {
    expect(path.closed).toBe(true);
    expect(closeV(path.start, corners[0]!)).toBe(true);
    const ends = path.segments.map((seg) => seg.to);
    expect(ends.some((p) => closeV(p, corners[1]!))).toBe(true);
    expect(ends.some((p) => closeV(p, corners[2]!))).toBe(true);
  });

  it("each side is an arc of radius s about the reflected opposite vertex", () => {
    // side V0→V1 (the first segment(s)): centre V0+V1−V2
    const k = {
      x: corners[0]!.x + corners[1]!.x - corners[2]!.x,
      y: corners[0]!.y + corners[1]!.y - corners[2]!.y,
    };
    const firstSide = {
      id: "s", start: path.start,
      segments: [path.segments[0]!], closed: false,
    };
    for (const p of flatten(firstSide).points) {
      expect(close(Math.hypot(p.x - k.x, p.y - k.y), s, 0.02)).toBe(true);
    }
  });

  it("is genuinely concave: side midpoints sit INSIDE the straight triangle", () => {
    // straight-side inradius is rc/2; the arc midpoint must be closer in
    const pts = flatten(path).points;
    const interior = pts.filter(
      (p) => !corners.some((c) => closeV(p, c, 1e-3)),
    );
    const minDist = Math.min(...interior.map((p) => Math.hypot(p.x, p.y)));
    expect(minDist).toBeLessThan(rc / 2 - 0.01 * rc);
    // expected: |centroid→reflected vertex| − s = (2√3/3 − 1)·s… in rc terms:
    expect(close(minDist, 2 * rc - s, 0.02)).toBe(true); // = (2−√3)·rc ≈ 0.268·rc
  });
});

describe("applyPiece", () => {
  const points: PointSet = {
    id: "pts",
    placements: [
      { position: { x: 10, y: 10 }, rotation: 0, scale: 1 },
      { position: { x: 30, y: 10 }, rotation: Math.PI, scale: 2 },
    ],
  };

  it("offsets in the placement's rotated frame, adds rotation, multiplies scale", () => {
    const out = applyPiece(points, { offset: { x: 5, y: 0 }, rotation: 0.5, scale: 3 });
    expect(closeV(out.placements[0]!.position, { x: 15, y: 10 })).toBe(true);
    // placement rotated π → offset flips
    expect(closeV(out.placements[1]!.position, { x: 25, y: 10 })).toBe(true);
    expect(close(out.placements[0]!.rotation, 0.5)).toBe(true);
    expect(close(out.placements[1]!.rotation, Math.PI + 0.5)).toBe(true);
    expect(out.placements[0]!.scale).toBe(3);
    expect(out.placements[1]!.scale).toBe(6);
  });

  it("does NOT scale the offset by the placement scale (offsets are lattice geometry)", () => {
    const out = applyPiece(points, { offset: { x: 5, y: 0 }, rotation: 0, scale: 1 });
    // placement[1] has scale 2 but the offset is still 5mm (rotated by π)
    expect(closeV(out.placements[1]!.position, { x: 25, y: 10 })).toBe(true);
  });
});

describe("pieces in the save format", () => {
  it("round-trips every colour source: layer, fixed, own loop, bitmap", () => {
    const l = newLayerState("Motif", "tess-brick");
    l.pieces = [
      { shapeName: "leaf", dx: 0.5, dy: 0, rotationDeg: 90, size: 1.25, color: { kind: "layer" } },
      {
        shapeName: "concave-triangle", dx: 0, dy: 2 / 3, rotationDeg: 0, size: 4 / 3,
        color: { kind: "fixed", value: "#112233" },
      },
      {
        shapeName: "star", dx: 0.5, dy: 0.5, rotationDeg: 0, size: 1,
        color: {
          kind: "loop",
          loop: {
            enabled: true, loopLength: 12, mode: "bounce", easing: "ease-in",
            stops: [{ percent: 0, value: "#111111" }, { percent: 60, value: "#eeeeee" }],
          },
        },
      },
      { shapeName: "petal", dx: 0, dy: 0, rotationDeg: 45, size: 0.8, color: { kind: "bitmap" } },
    ];
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id, layers: [l],
    };
    expect(parseScene(serializeScene(doc)).layers[0]).toEqual(l);
  });

  it("migrates the legacy `fill` override to a fixed colour source", () => {
    const merged = mergeLayer({
      pieces: [{ shapeName: "leaf", dx: 0.5, dy: 0, rotationDeg: 90, size: 1, fill: "#112233" }],
    });
    expect(merged.pieces[0]!.color).toEqual({ kind: "fixed", value: "#112233" });
  });

  it("sanitizes bad pieces: unknown shapes fall back, sizes clamp, junk dropped", () => {
    const merged = mergeLayer({
      pieces: [
        { shapeName: "nope", dx: "x", size: -2, color: { kind: "what" } },
        "garbage",
        { shapeName: "star", dx: 1, dy: 1, rotationDeg: 45, size: 0.5 },
      ],
    });
    expect(merged.pieces).toHaveLength(2);
    expect(merged.pieces[0]).toEqual({
      shapeName: "circle", dx: 0, dy: 0, rotationDeg: 0, size: 0.01, color: { kind: "layer" },
    });
    expect(merged.pieces[1]!.shapeName).toBe("star");
    expect(merged.pieces[1]!.color).toEqual({ kind: "layer" });
  });

  it("a piece's own loop is sanitized like any loop (bad stops fall back)", () => {
    const merged = mergeLayer({
      pieces: [{
        shapeName: "leaf", dx: 0, dy: 0, rotationDeg: 0, size: 1,
        color: { kind: "loop", loop: { loopLength: -5, stops: "junk", mode: "sideways" } },
      }],
    });
    const c = merged.pieces[0]!.color;
    expect(c.kind).toBe("loop");
    if (c.kind === "loop") {
      expect(c.loop.loopLength).toBeGreaterThanOrEqual(1);
      expect(c.loop.stops.length).toBeGreaterThan(0);
      expect(["wrap", "bounce", "hold"]).toContain(c.loop.mode);
    }
  });

  it("old saves without pieces load with an empty list", () => {
    expect(mergeLayer({ name: "Old" }).pieces).toEqual([]);
  });
});

describe("Seed of Life preset tiles the triangular lattice", () => {
  const preset = PRESETS.find((p) => p.id === "seed-of-life")!;
  const doc = preset.make();
  const l = doc.layers[0]!;
  const s = l.brick.cellWidth;
  const ch = l.brick.cellHeight;
  const fitted = Math.min(s, ch) / 2; // what fit-to-grid passes as shape size

  it("exists, uses the brick grid as a triangular lattice, round-trips", () => {
    expect(l.mode).toBe("tess-brick");
    expect(close(ch, (Math.sqrt(3) / 2) * s)).toBe(true);
    expect(l.brick.rowOffset).toBe(0.5);
    expect(l.pieces).toHaveLength(5);
    expect(parseScene(serializeScene(doc)).layers[0]).toEqual(l);
  });

  it("demonstrates the colour sources: layer-coloured leaves, fixed + own-loop triangles", () => {
    const kinds = l.pieces.map((p) => p.color.kind);
    expect(kinds.filter((k) => k === "layer")).toHaveLength(3);
    expect(kinds).toContain("fixed");
    expect(kinds).toContain("loop");
  });

  it("each leaf spans exactly one lattice edge (tips ON the lattice points)", () => {
    const cell: PointSet = { id: "c", placements: [{ position: { x: 0, y: 0 }, rotation: 0, scale: 1 }] };
    const neighbours = [
      { x: s, y: 0 },
      { x: s / 2, y: ch },
      { x: -s / 2, y: ch },
    ];
    const leaves = l.pieces.filter((p) => p.shapeName === "leaf");
    expect(leaves).toHaveLength(3);
    leaves.forEach((piece, i) => {
      const a = fitted * piece.size; // leaf half-length in mm
      expect(close(a, s / 2)).toBe(true); // leaf length = lattice spacing
      const [pl] = applyPiece(cell, {
        offset: { x: piece.dx * s, y: piece.dy * ch },
        rotation: (piece.rotationDeg * Math.PI) / 180,
        scale: 1,
      }).placements;
      // local tips (0, ±a) through the placed transform
      const t = fromTRS(pl!.position, pl!.rotation, pl!.scale);
      const leaf = transformPath(leafShape(a).paths[0]!, t);
      const tipA = leaf.start;
      const tipB = leaf.segments[leaf.segments.length / 2 - 1]!.to;
      const tips = [tipA, tipB];
      // one tip on P=(0,0), the other on the i-th neighbour
      expect(tips.some((p) => closeV(p, { x: 0, y: 0 }, 1e-6))).toBe(true);
      expect(tips.some((p) => closeV(p, neighbours[i]!, 1e-6))).toBe(true);
    });
  });

  it("each concave triangle's corners land on its face's three lattice points", () => {
    const cell: PointSet = { id: "c", placements: [{ position: { x: 0, y: 0 }, rotation: 0, scale: 1 }] };
    const faces: Vec2[][] = [
      [{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s / 2, y: ch }],
      [{ x: 0, y: 0 }, { x: s / 2, y: ch }, { x: -s / 2, y: ch }],
    ];
    const tris = l.pieces.filter((p) => p.shapeName === "concave-triangle");
    expect(tris).toHaveLength(2);
    tris.forEach((piece, i) => {
      const rc = fitted * piece.size;
      expect(close(rc, s / Math.sqrt(3))).toBe(true); // circumradius of a side-s face
      const [pl] = applyPiece(cell, {
        offset: { x: piece.dx * s, y: piece.dy * ch },
        rotation: (piece.rotationDeg * Math.PI) / 180,
        scale: 1,
      }).placements;
      const t = fromTRS(pl!.position, pl!.rotation, pl!.scale);
      const tri = transformPath(concaveTriangleShape(rc).paths[0]!, t);
      const corners = [tri.start, tri.segments[0]!.to, tri.segments[1]!.to];
      for (const f of faces[i]!) {
        expect(corners.some((c) => closeV(c, f, 1e-6))).toBe(true);
      }
    });
  });

  it("the motif stays renderable with clip edge handling (pieces near bounds clip cleanly)", () => {
    // a leaf straddling the bounds must NOT be fully inside (so clip engages)
    const bounds = { x: 0, y: 0, width: 100, height: 100 };
    const leaf = transformPath(
      leafShape(10).paths[0]!,
      fromTRS({ x: 0, y: 50 }, Math.PI / 2, 1),
    );
    expect(pathFullyInside(leaf, bounds)).toBe(false);
  });
});
