// The styled-line capability: one curve split into pieces, each piece styled
// by the same loop drivers, so values graduate along a continuous line.

import { describe, it, expect } from "vitest";
import { fromPoints } from "../src/core/path.js";
import { splitByArcLength } from "../src/core/path-sampler.js";
import { dist, vec2 } from "../src/core/vec2.js";
import { scene } from "../src/core/scene.js";
import { renderScene } from "../src/render/svg.js";
import { colorLoop, numberLoop } from "../src/core/style/loop.js";

const hline = () => fromPoints("h", [vec2(0, 0), vec2(100, 0)]);
const lshape = () => fromPoints("L", [vec2(0, 0), vec2(30, 0), vec2(30, 10)]);

describe("splitByArcLength", () => {
  it("splits into n contiguous pieces of equal arc length", () => {
    const pieces = splitByArcLength(hline(), 4);
    expect(pieces).toHaveLength(4);
    expect(pieces[0]!.points[0]).toEqual(vec2(0, 0));
    expect(pieces[3]!.points.at(-1)).toEqual(vec2(100, 0));
    for (const p of pieces) {
      expect(dist(p.points[0]!, p.points.at(-1)!)).toBeCloseTo(25, 9);
    }
  });

  it("neighbouring pieces share endpoints (continuous line)", () => {
    const pieces = splitByArcLength(hline(), 5);
    for (let i = 0; i < pieces.length - 1; i++) {
      expect(pieces[i]!.points.at(-1)).toEqual(pieces[i + 1]!.points[0]);
    }
  });

  it("keeps original corner points inside pieces (true shape, not chords)", () => {
    // L-shape is 40mm; with 2 pieces the corner (30,0) falls inside piece 2
    const pieces = splitByArcLength(lshape(), 2);
    expect(pieces[1]!.points).toContainEqual(vec2(30, 0));
    expect(pieces[1]!.points.at(-1)).toEqual(vec2(30, 10));
  });

  it("carries t0/t1 parameters per piece", () => {
    const pieces = splitByArcLength(hline(), 4);
    expect(pieces[0]).toMatchObject({ t0: 0, t1: 0.25 });
    expect(pieces[3]).toMatchObject({ t0: 0.75, t1: 1 });
  });

  it("n<=1 returns the whole path as one piece", () => {
    const pieces = splitByArcLength(hline(), 1);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ t0: 0, t1: 1 });
  });
});

describe("segment-split rendering (smooth curves)", () => {
  it("renders one TRUE cubic piece per segment, styled individually", async () => {
    const { fromPointsSmooth } = await import("../src/core/smooth.js");
    const curve = fromPointsSmooth(
      "c",
      [vec2(0, 0), vec2(20, 30), vec2(40, 0), vec2(60, 30)],
      vec2(-20, -30),
      vec2(80, 0),
    );
    const svg = renderScene(
      scene({ x: 0, y: 0, width: 100, height: 50 }, [{
        kind: "stroked-path",
        id: "smooth",
        path: curve,
        split: "segment",
        pieces: 0,
        layerStyle: {
          stroke: {
            driver: colorLoop({
              stops: [{ percent: 0, value: "#ff0000" }, { percent: 100, value: "#0000ff" }],
              loopLength: 2, mode: "hold",
            }),
          },
        },
        visible: true,
      }]),
    );
    const ds = [...svg.matchAll(/d="([^"]+)"/g)].map((m) => m[1]!);
    expect(ds).toHaveLength(3); // one piece per segment
    for (const d of ds) expect(d).toMatch(/^M [\d.-]+ [\d.-]+ C /); // true cubics, no chords
    // contiguous: each piece starts where the previous one ends
    for (let i = 0; i < ds.length - 1; i++) {
      const end = ds[i]!.split(" ").slice(-2).join(" ");
      expect(ds[i + 1]!.startsWith(`M ${end}`)).toBe(true);
    }
    const strokes = [...svg.matchAll(/stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
    expect(new Set(strokes).size).toBe(3); // graduated per piece
  });
});

describe("stroked-path rendering", () => {
  it("renders one sub-path per piece with graduating stroke and width", () => {
    const svg = renderScene(
      scene({ x: 0, y: 0, width: 200, height: 100 }, [{
        kind: "stroked-path",
        id: "line",
        path: hline(),
        pieces: 5,
        layerStyle: {
          stroke: {
            driver: colorLoop({
              stops: [{ percent: 0, value: "#ff0000" }, { percent: 100, value: "#0000ff" }],
              loopLength: 4, mode: "hold",
            }),
          },
          strokeWidth: {
            driver: numberLoop({
              stops: [{ percent: 0, value: 1 }, { percent: 100, value: 3 }],
              loopLength: 4, mode: "hold",
            }),
          },
        },
        visible: true,
      }]),
    );

    const strokes = [...svg.matchAll(/stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
    const widths = [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(strokes).toHaveLength(5);
    expect(new Set(strokes).size).toBe(5);   // every piece a different colour
    expect(strokes[0]).toBe("#ff0000");
    expect(strokes[4]).toBe("#0000ff");
    expect(widths).toEqual([1, 1.5, 2, 2.5, 3]); // width graduates too
    expect(svg).toContain('stroke-linecap="round"');
    expect((svg.match(/fill="none"/g) ?? []).length).toBe(5); // pieces never filled
  });
});
