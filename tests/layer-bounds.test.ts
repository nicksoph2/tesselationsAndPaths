// Sizing rework (§12): conservative layer bounds, the contain-fit
// transform, uniform layer transformation, and the export-time document
// resize (longest side = 1000 units).

import { describe, it, expect } from "vitest";
import {
  pathControlBounds, shapeRadius, layerBounds, layersBounds,
  fitTransform, transformLayer,
} from "../src/core/layer-bounds.js";
import { resizeSvgDocument, renderScene, previewDocument } from "../src/render/svg.js";
import { circleShape, squareShape } from "../src/core/shape.js";
import { scene } from "../src/core/scene.js";
import type { Layer } from "../src/core/scene.js";
import { apply } from "../src/core/transform.js";

const placementsLayer = (
  pts: { x: number; y: number; s: number }[],
  r = 1,
): Layer => ({
  kind: "placements",
  id: "l",
  shape: circleShape(r, "c"),
  points: {
    id: "p",
    placements: pts.map((p) => ({ position: { x: p.x, y: p.y }, rotation: 0, scale: p.s })),
  },
  layerStyle: {},
  visible: true,
});

describe("bounds", () => {
  it("pathControlBounds covers start, controls and endpoints", () => {
    const b = pathControlBounds({
      id: "p",
      start: { x: 0, y: 0 },
      segments: [
        { kind: "cubic", c1: { x: 5, y: -3 }, c2: { x: 8, y: 9 }, to: { x: 10, y: 2 } },
        { kind: "line", to: { x: -4, y: 1 } },
      ],
      closed: false,
    });
    expect(b).toEqual({ minX: -4, minY: -3, maxX: 10, maxY: 9 });
  });

  it("shapeRadius bounds the shape at any rotation", () => {
    expect(shapeRadius(circleShape(3, "c"))).toBeGreaterThanOrEqual(3);
    // square of half-width 2: corners at distance 2√2
    expect(shapeRadius(squareShape(4, "s"))).toBeCloseTo(2 * Math.sqrt(2), 9);
  });

  it("layerBounds grows placements by scale × shape radius", () => {
    const b = layerBounds(placementsLayer([{ x: 10, y: 10, s: 2 }, { x: 30, y: 10, s: 1 }], 1));
    expect(b!.minX).toBeLessThanOrEqual(8);
    expect(b!.maxX).toBeGreaterThanOrEqual(31);
    expect(b!.minY).toBeLessThanOrEqual(8);
  });

  it("layersBounds is the union; empty input is null", () => {
    const u = layersBounds([
      placementsLayer([{ x: 0, y: 0, s: 1 }]),
      placementsLayer([{ x: 100, y: 50, s: 1 }]),
    ]);
    expect(u!.maxX).toBeGreaterThanOrEqual(101);
    expect(layersBounds([])).toBeNull();
  });
});

describe("fitTransform + transformLayer", () => {
  const target = { x: 0, y: 0, width: 200, height: 100 };

  it("contains the box with the margin, centred, aspect preserved", () => {
    // a 1000-wide, 100-tall box → limited by width
    const t = fitTransform({ minX: 0, minY: 0, maxX: 1000, maxY: 100 }, target, 0.05)!;
    expect(t.a).toBeCloseTo(t.d, 12); // uniform
    // margin = 5% of min(200,100) = 5 → avail 190×90; scale = min(190/1000, 90/100)
    expect(t.a).toBeCloseTo(0.19, 12);
    const lo = apply(t, { x: 0, y: 0 });
    const hi = apply(t, { x: 1000, y: 100 });
    expect(lo.x).toBeCloseTo(5, 9);
    expect(hi.x).toBeCloseTo(195, 9);
    // centred vertically: box height 19 → from 40.5 to 59.5
    expect((lo.y + hi.y) / 2).toBeCloseTo(50, 9);
  });

  it("an oversized layer lands inside the canvas after transformLayer", () => {
    const big = placementsLayer([{ x: -500, y: 0, s: 10 }, { x: 500, y: 800, s: 10 }]);
    const b = layersBounds([big])!;
    const t = fitTransform(b, target, 0.05)!;
    const moved = transformLayer(big, t);
    if (moved.kind !== "placements") throw new Error("kind");
    const after = layersBounds([moved])!;
    expect(after.minX).toBeGreaterThanOrEqual(4.99);
    expect(after.maxX).toBeLessThanOrEqual(195.01);
    expect(after.minY).toBeGreaterThanOrEqual(4.99);
    expect(after.maxY).toBeLessThanOrEqual(95.01);
    // placement scales shrank by the same uniform factor
    expect(moved.points.placements[0]!.scale).toBeCloseTo(10 * t.a, 12);
  });

  it("degenerate boxes return null", () => {
    expect(fitTransform({ minX: 3, minY: 4, maxX: 3, maxY: 4 }, target)).toBeNull();
  });

  it("scales mm stroke width with the fit so line weight stays proportional", () => {
    const layer: Layer = {
      kind: "stroked-path",
      id: "s",
      path: { id: "p", start: { x: 0, y: 0 }, segments: [{ kind: "line", to: { x: 100, y: 0 } }], closed: false },
      split: "arc",
      pieces: 4,
      layerStyle: { strokeWidth: { driver: { kind: "fixed", evaluate: () => 2 } } },
      visible: true,
    };
    const moved = transformLayer(layer, { a: 3, b: 0, c: 0, d: 3, e: 0, f: 0 });
    if (moved.kind !== "stroked-path") throw new Error("kind");
    const ctx = { placements: [], bounds: target };
    const w = moved.layerStyle.strokeWidth!.driver.evaluate(
      { position: { x: 0, y: 0 }, rotation: 0, scale: 1 }, 0, ctx,
    );
    expect(w).toBe(6); // 2mm × 3
  });
});

describe("resizeSvgDocument", () => {
  it("sets the longest side to 1000, keeps aspect and viewBox", () => {
    const svg = renderScene(scene({ x: 0, y: 0, width: 200, height: 100 }, []));
    const out = resizeSvgDocument(svg);
    expect(out).toContain('viewBox="0 0 200 100"');
    expect(out).toContain('width="1000"');
    expect(out).toContain('height="500"');
    expect(out).not.toContain("mm");
  });

  it("portrait: height becomes the 1000 side", () => {
    const svg = renderScene(scene({ x: 0, y: 0, width: 50, height: 400 }, []));
    const out = resizeSvgDocument(svg);
    expect(out).toContain('width="125"');
    expect(out).toContain('height="1000"');
  });

  it("leaves strings without a viewBox untouched", () => {
    expect(resizeSvgDocument("<svg></svg>")).toBe("<svg></svg>");
  });
});

describe("previewDocument", () => {
  const canvas = { x: 0, y: 0, width: 200, height: 200 };
  const svg = renderScene(scene(canvas, []));

  it("expands the viewBox to contain overflowing content (plus padding)", () => {
    const out = previewDocument(svg, { minX: -100, minY: 0, maxX: 300, maxY: 200 }, canvas);
    const m = /viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(out)!;
    const [x, y, w, h] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    expect(x).toBeLessThanOrEqual(-100);
    expect(y).toBeLessThanOrEqual(0);
    expect(x + w).toBeGreaterThanOrEqual(300);
    expect(y + h).toBeGreaterThanOrEqual(200);
  });

  it("keeps (roughly) the canvas view when content fits inside", () => {
    const out = previewDocument(svg, { minX: 50, minY: 50, maxX: 150, maxY: 150 }, canvas);
    const m = /viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(out)!;
    expect(Number(m[3])).toBeCloseTo(208, 0); // 200 + 2% padding each side
  });

  it("marks the canvas with an outline rect", () => {
    const out = previewDocument(svg, null, canvas);
    expect(out).toContain('<rect x="0" y="0" width="200" height="200" fill="none"');
    expect(out.indexOf("</svg>")).toBeGreaterThan(out.indexOf("<rect"));
  });
});
