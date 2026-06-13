// Auto seam-closing hairline + explicit outline, and the outline driver's
// save round-trip.

import { describe, it, expect } from "vitest";
import { renderScene } from "../src/render/svg.js";
import { scene } from "../src/core/scene.js";
import type { Layer } from "../src/core/scene.js";
import { circleShape } from "../src/core/shape.js";
import { fixed } from "../src/core/style/fixed.js";
import { mergeLayer, newLayerState } from "../src/io/scene-file.js";

const placed = (style: Layer extends { layerStyle?: infer S } ? S : never): Layer => ({
  kind: "placements",
  id: "l",
  shape: circleShape(5, "c"),
  points: { id: "p", placements: [{ position: { x: 100, y: 100 }, rotation: 0, scale: 1 }] },
  layerStyle: style,
  visible: true,
});

describe("anti-aliasing seam closing", () => {
  it("a filled shape with no explicit stroke gets a fill-matched NON-SCALING hairline", () => {
    const svg = renderScene(scene({ x: 0, y: 0, width: 200, height: 200 },
      [placed({ fill: { driver: fixed("#ff0000") } })]));
    expect(svg).toContain('fill="#ff0000"');
    expect(svg).toContain('stroke="#ff0000"');
    expect(svg).toContain('vector-effect="non-scaling-stroke"');
  });

  it("no fill, no stroke → no seam hairline", () => {
    const layer: Layer = {
      kind: "placements",
      id: "l",
      shape: circleShape(5, "c"),
      style: { fill: "none" }, // override the shape's default fill
      points: { id: "p", placements: [{ position: { x: 100, y: 100 }, rotation: 0, scale: 1 }] },
      layerStyle: {},
      visible: true,
    };
    const svg = renderScene(scene({ x: 0, y: 0, width: 200, height: 200 }, [layer]));
    expect(svg).toContain('fill="none"');
    expect(svg).not.toContain("non-scaling-stroke");
  });

  it("an explicit outline overrides the hairline and uses round joins", () => {
    const svg = renderScene(scene({ x: 0, y: 0, width: 200, height: 200 },
      [placed({
        fill: { driver: fixed("#00ff00") },
        stroke: { driver: fixed("#000000") },
        strokeWidth: { driver: fixed(1.5) },
      })]));
    expect(svg).toContain('stroke="#000000"');
    expect(svg).toContain('stroke-width="1.5"');
    expect(svg).toContain('stroke-linejoin="round"');
    expect(svg).not.toContain("non-scaling-stroke"); // explicit stroke, not the hairline
  });
});

describe("bounding-box background", () => {
  it("draws a background rect at the bounds, behind the layers", () => {
    const svg = renderScene(scene({ x: 0, y: 0, width: 200, height: 200 },
      [placed({ fill: { driver: fixed("#ff0000") } })], undefined, "#101820"));
    const rect = '<rect x="0" y="0" width="200" height="200" fill="#101820" />';
    expect(svg).toContain(rect);
    // background comes before the red shape in document order (i.e. behind it)
    expect(svg.indexOf(rect)).toBeLessThan(svg.indexOf("#ff0000"));
  });

  it("omitted background = transparent (no rect)", () => {
    const svg = renderScene(scene({ x: 0, y: 0, width: 200, height: 200 }, []));
    expect(svg).not.toContain("<rect");
  });
});

describe("outline driver round-trip", () => {
  it("defaults off and survives merge", () => {
    const fresh = newLayerState("L");
    expect(fresh.outline).toEqual({ enabled: false, matchFill: false });
    expect(fresh.loops.outline.enabled).toBe(false);
    expect(fresh.sources.outline).toBe("loop");
    expect(mergeLayer({}).outline).toEqual({ enabled: false, matchFill: false }); // old saves
  });

  it("keeps saved outline fields", () => {
    const m = mergeLayer({
      outline: { enabled: true, matchFill: true },
      sources: { outline: "bitmap" },
      loops: { outline: { enabled: true, loopLength: 50, mode: "wrap", easing: "linear",
        stops: [{ percent: 0, value: "#123456" }] } },
    });
    expect(m.outline).toEqual({ enabled: true, matchFill: true });
    expect(m.sources.outline).toBe("bitmap");
    expect(m.loops.outline.stops[0]!.value).toBe("#123456");
  });
});
