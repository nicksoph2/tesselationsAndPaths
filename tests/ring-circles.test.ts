// Rings of touching circles (§5.2): every claimed tangency is asserted —
// within a ring, ring to ring (aligned and offset), and the optional centre
// and gap circles against ALL their surrounding circles.

import { describe, it, expect } from "vitest";
import {
  ringRadii, alignedGapCircle, offsetGapInward, offsetGapOutward,
  ringAlignedStrategy, ringOffsetStrategy,
} from "../src/core/placement/ring-circles.js";
import type { SceneContext } from "../src/core/placement/strategy.js";
import { mergeLayer, newLayerState, parseScene } from "../src/io/scene-file.js";

const ctx: SceneContext = { bounds: { x: 0, y: 0, width: 200, height: 200 }, paths: {} };

const touching = (
  a: { position: { x: number; y: number }; scale: number },
  b: { position: { x: number; y: number }; scale: number },
): number =>
  Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) - (a.scale + b.scale);

describe("ringRadii", () => {
  it("within-ring touching: r = R·sin(π/n)", () => {
    for (const kind of ["aligned", "offset"] as const) {
      const rr = ringRadii(kind, 8, 3, 20);
      for (const { R, r } of rr) expect(r).toBeCloseTo(R * Math.sin(Math.PI / 8), 12);
    }
  });

  it("aligned ratio is (1+s)/(1−s); consecutive rings touch radially", () => {
    const rr = ringRadii("aligned", 6, 4, 10);
    const s = Math.sin(Math.PI / 6);
    for (let k = 1; k < rr.length; k++) {
      expect(rr[k]!.R / rr[k - 1]!.R).toBeCloseTo((1 + s) / (1 - s), 10);
      // same-angle circles: centre distance = R₂ − R₁ = r₁ + r₂
      expect(rr[k]!.R - rr[k - 1]!.R).toBeCloseTo(rr[k]!.r + rr[k - 1]!.r, 10);
    }
  });

  it("offset rings: each circle touches the two nearest in the ring below", () => {
    for (const n of [3, 5, 8, 12]) {
      const rr = ringRadii("offset", n, 3, 15);
      const c = Math.cos(Math.PI / n);
      for (let k = 1; k < rr.length; k++) {
        const d = Math.sqrt(
          rr[k]!.R ** 2 + rr[k - 1]!.R ** 2 - 2 * rr[k]!.R * rr[k - 1]!.R * c,
        );
        expect(d).toBeCloseTo(rr[k]!.r + rr[k - 1]!.r, 9);
      }
    }
  });
});

describe("generated placements (aligned)", () => {
  const params = { ...ringAlignedStrategy.defaultParams, circles: 8, rings: 3, innerRadius: 18 };

  it("emits rings·n circles, neighbours in a ring touch, rings touch", () => {
    const pts = ringAlignedStrategy.generate(params, ctx).placements;
    expect(pts).toHaveLength(3 * 8);
    const ring = (k: number) => pts.slice(k * 8, (k + 1) * 8);
    for (let k = 0; k < 3; k++) {
      const r = ring(k);
      for (let j = 0; j < 8; j++) expect(touching(r[j]!, r[(j + 1) % 8]!)).toBeCloseTo(0, 9);
    }
    for (let k = 1; k < 3; k++) {
      for (let j = 0; j < 8; j++) expect(touching(ring(k)[j]!, ring(k - 1)[j]!)).toBeCloseTo(0, 9);
    }
  });

  it("centre circle touches every ring-1 circle", () => {
    const pts = ringAlignedStrategy.generate({ ...params, centerCircle: true }, ctx).placements;
    expect(pts).toHaveLength(3 * 8 + 1);
    const centre = pts[0]!;
    expect(centre.position.x).toBeCloseTo(100, 12);
    expect(centre.position.y).toBeCloseTo(100, 12);
    for (let j = 1; j <= 8; j++) expect(touching(centre, pts[j]!)).toBeCloseTo(0, 9);
  });

  it("gap circles touch BOTH adjacent circles in BOTH bounding rings", () => {
    const rr = ringRadii("aligned", 8, 2, 18);
    const g = alignedGapCircle(8, rr[0]!.R, rr[0]!.r, rr[1]!.R, rr[1]!.r);
    expect(g).not.toBeNull();
    // place the gap circle at the mid-angle and check all four neighbours
    const at = (R: number, a: number, r: number) =>
      ({ position: { x: R * Math.cos(a), y: R * Math.sin(a) }, scale: r });
    const step = (2 * Math.PI) / 8;
    const gap = at(g!.R, step / 2, g!.r);
    expect(touching(gap, at(rr[0]!.R, 0, rr[0]!.r))).toBeCloseTo(0, 9);
    expect(touching(gap, at(rr[0]!.R, step, rr[0]!.r))).toBeCloseTo(0, 9);
    expect(touching(gap, at(rr[1]!.R, 0, rr[1]!.r))).toBeCloseTo(0, 9);
    expect(touching(gap, at(rr[1]!.R, step, rr[1]!.r))).toBeCloseTo(0, 9);
    // and the generate() count: + n gap circles per ring pair
    const pts = ringAlignedStrategy.generate({ ...params, gapCircles: true }, ctx).placements;
    expect(pts).toHaveLength(3 * 8 + 2 * 8);
  });
});

describe("generated placements (offset)", () => {
  const params = { ...ringOffsetStrategy.defaultParams, circles: 8, rings: 3, innerRadius: 18 };

  it("each circle touches its in-ring neighbours and two below", () => {
    const pts = ringOffsetStrategy.generate(params, ctx).placements;
    expect(pts).toHaveLength(24);
    const ring = (k: number) => pts.slice(k * 8, (k + 1) * 8);
    for (let k = 0; k < 3; k++) {
      const r = ring(k);
      for (let j = 0; j < 8; j++) expect(touching(r[j]!, r[(j + 1) % 8]!)).toBeCloseTo(0, 9);
    }
    for (let k = 1; k < 3; k++) {
      for (const outer of ring(k)) {
        const ds = ring(k - 1)
          .map((inner) => touching(outer, inner))
          .sort((a, b) => Math.abs(a) - Math.abs(b));
        // the two nearest circles below are tangent
        expect(ds[0]!).toBeCloseTo(0, 9);
        expect(ds[1]!).toBeCloseTo(0, 9);
      }
    }
  });

  it("inward and outward gap circles touch all three surrounding circles", () => {
    const n = 8;
    const rr = ringRadii("offset", n, 2, 18);
    const step = (2 * Math.PI) / n;
    const at = (R: number, a: number, r: number) =>
      ({ position: { x: R * Math.cos(a), y: R * Math.sin(a) }, scale: r });

    const gi = offsetGapInward(n, rr[0]!.R, rr[0]!.r, rr[1]!.R, rr[1]!.r);
    expect(gi).not.toBeNull();
    const gapIn = at(gi!.R, step / 2, gi!.r); // on the outer circle's line
    expect(touching(gapIn, at(rr[0]!.R, 0, rr[0]!.r))).toBeCloseTo(0, 9);
    expect(touching(gapIn, at(rr[0]!.R, step, rr[0]!.r))).toBeCloseTo(0, 9);
    expect(touching(gapIn, at(rr[1]!.R, step / 2, rr[1]!.r))).toBeCloseTo(0, 9);

    const go = offsetGapOutward(n, rr[0]!.R, rr[0]!.r, rr[1]!.R, rr[1]!.r);
    expect(go).not.toBeNull();
    const gapOut = at(go!.R, 0, go!.r); // on the inner circle's line
    expect(touching(gapOut, at(rr[0]!.R, 0, rr[0]!.r))).toBeCloseTo(0, 9);
    expect(touching(gapOut, at(rr[1]!.R, step / 2, rr[1]!.r))).toBeCloseTo(0, 9);
    expect(touching(gapOut, at(rr[1]!.R, -step / 2, rr[1]!.r))).toBeCloseTo(0, 9);

    // counts: inward/outward add n per ring pair; both adds 2n
    const count = (mode: "none" | "inward" | "outward" | "both") =>
      ringOffsetStrategy.generate({ ...params, gapCircles: mode }, ctx).placements.length;
    expect(count("none")).toBe(24);
    expect(count("inward")).toBe(24 + 16);
    expect(count("outward")).toBe(24 + 16);
    expect(count("both")).toBe(24 + 32);
  });

  it("circle scale shrinks drawn sizes but keeps positions", () => {
    const a = ringOffsetStrategy.generate(params, ctx).placements;
    const b = ringOffsetStrategy.generate({ ...params, scale: 0.5 }, ctx).placements;
    expect(b[0]!.position).toEqual(a[0]!.position);
    expect(b[0]!.scale).toBeCloseTo(a[0]!.scale / 2, 12);
  });
});

describe("fit fields round-trip (sizing rework)", () => {
  it("fitCanvas defaults false and survives merge", () => {
    expect(newLayerState("L").fitCanvas).toBe(false);
    expect(mergeLayer({ fitCanvas: true }).fitCanvas).toBe(true);
    expect(mergeLayer({}).fitCanvas).toBe(false); // old saves unchanged
  });

  it("fitScene parses when present and stays absent otherwise", () => {
    const base = {
      app: "pattern-maker", schemaVersion: 1,
      canvas: { width: 200, height: 200 }, activeLayerId: "x", layers: [{}],
    };
    expect(parseScene(JSON.stringify({ ...base, fitScene: true })).fitScene).toBe(true);
    expect(parseScene(JSON.stringify(base)).fitScene).toBeUndefined();
  });

  it("background round-trips as a string, absent stays absent", () => {
    const base = {
      app: "pattern-maker", schemaVersion: 1,
      canvas: { width: 1000, height: 1000 }, activeLayerId: "x", layers: [{}],
    };
    expect(parseScene(JSON.stringify({ ...base, background: "#abcdef" })).background).toBe("#abcdef");
    expect(parseScene(JSON.stringify(base)).background).toBeUndefined();
  });
});

describe("LayerState wiring", () => {
  it("new layers carry ring params; merge keeps saved values and defaults the rest", () => {
    const fresh = newLayerState("L");
    expect(fresh.ringA.circles).toBe(8);
    expect(fresh.ringO.gapCircles).toBe("none");
    const merged = mergeLayer({ mode: "ring-offset", ringO: { circles: 12, gapCircles: "both" } });
    expect(merged.mode).toBe("ring-offset");
    expect(merged.ringO.circles).toBe(12);
    expect(merged.ringO.gapCircles).toBe("both");
    expect(merged.ringO.rings).toBe(4); // default fills the gap
    expect(merged.ringA.circles).toBe(8); // old saves: untouched defaults
  });
});
