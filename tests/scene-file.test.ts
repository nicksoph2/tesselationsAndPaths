// Scene save/load (§9): the parametric document round-trips through JSON,
// bad input is rejected with clear errors, and partial/old files load by
// falling back to defaults per field.

import { describe, expect, it } from "vitest";
import {
  newLayerState,
  mergeLayer,
  serializeScene,
  parseScene,
} from "../src/io/scene-file.js";
import type { SceneDocument } from "../src/io/scene-file.js";

const doc = (): SceneDocument => {
  const a = newLayerState("Spiral", "styled-line");
  const b = newLayerState("Dots", "tess-square");
  b.visible = false;
  b.shapeName = "square";
  b.loops.color.stops = [
    { percent: 0, value: "#102030" },
    { percent: 80, value: "#a0b0c0" },
  ];
  b.sources.size = "bitmap";
  return {
    app: "pattern-maker",
    schemaVersion: 1,
    canvas: { width: 300, height: 150 },
    activeLayerId: b.id,
    layers: [a, b],
    bitmap: {
      dataUrl: "data:image/png;base64,AAAA",
      name: "mona.png",
      cx: 10, cy: 20, widthMM: 120, rotationDeg: 15,
      show: true, opacity: 0.4,
    },
  };
};

describe("scene file round-trip", () => {
  it("serialize → parse preserves the whole document", () => {
    const d = doc();
    const out = parseScene(serializeScene(d));
    expect(out).toEqual(d);
  });

  it("omits the bitmap data URL when it was not embedded", () => {
    const d = doc();
    delete d.bitmap!.dataUrl;
    const out = parseScene(serializeScene(d));
    expect(out.bitmap).toBeDefined();
    expect(out.bitmap!.dataUrl).toBeUndefined();
    expect(out.bitmap!.cx).toBe(10);
  });

  it("keeps layer order and the active layer", () => {
    const d = doc();
    const out = parseScene(serializeScene(d));
    expect(out.layers.map((l) => l.name)).toEqual(["Spiral", "Dots"]);
    expect(out.activeLayerId).toBe(d.layers[1]!.id);
  });
});

describe("parse rejects bad input", () => {
  it("rejects non-JSON", () => {
    expect(() => parseScene("<svg>")).toThrow(/JSON/);
  });

  it("rejects other apps' files and wrong versions", () => {
    expect(() => parseScene(JSON.stringify({ app: "other", schemaVersion: 1, layers: [] })))
      .toThrow(/Pattern Maker/);
    expect(() => parseScene(JSON.stringify({ app: "pattern-maker", schemaVersion: 99, layers: [] })))
      .toThrow(/version/);
  });

  it("rejects documents without a layers array", () => {
    expect(() => parseScene(JSON.stringify({ app: "pattern-maker", schemaVersion: 1 })))
      .toThrow(/layers/);
  });

  it("supplies a default layer when the layers array is empty", () => {
    const out = parseScene(JSON.stringify({ app: "pattern-maker", schemaVersion: 1, layers: [] }));
    expect(out.layers).toHaveLength(1);
    expect(out.activeLayerId).toBe(out.layers[0]!.id);
  });
});

describe("mergeLayer fills missing fields with defaults", () => {
  it("accepts a minimal layer", () => {
    const out = mergeLayer({ name: "Sparse", mode: "spiral-points" });
    const base = newLayerState("x");
    expect(out.name).toBe("Sparse");
    expect(out.mode).toBe("spiral-points");
    expect(out.visible).toBe(true);
    expect(out.spiral).toEqual(base.spiral);
    expect(out.loops.color.stops.length).toBeGreaterThan(0);
  });

  it("sanitizes bad values instead of crashing", () => {
    const out = mergeLayer({
      mode: "no-such-mode",
      shapeSize: "huge",
      ordering: 42,
      loops: { color: { loopLength: -5, stops: [], mode: "sideways" } },
      sources: { size: "telepathy" },
    });
    const base = newLayerState("x");
    expect(out.mode).toBe("harmonograph");
    expect(out.shapeSize).toBe(base.shapeSize);
    expect(out.ordering).toBe("index");
    expect(out.loops.color.loopLength).toBeGreaterThanOrEqual(1);
    expect(out.loops.color.stops.length).toBeGreaterThan(0);
    expect(out.loops.color.mode).toBe(base.loops.color.mode);
    expect(out.sources.size).toBe("loop");
  });

  it("preserves nested saved params over defaults", () => {
    const out = mergeLayer({
      mode: "styled-line",
      spiral: { turns: 9 },
      harmono: { pendulums: [{ axis: "y", frequency: 3, extent: 50, phase: 1, damping: 0.01 }] },
      line: { pieces: 333 },
    });
    expect(out.spiral.turns).toBe(9);
    expect(out.spiral.kind).toBeDefined(); // default kept
    expect(out.harmono.pendulums).toHaveLength(1);
    expect(out.harmono.pendulums[0]!.frequency).toBe(3);
    expect(out.line.pieces).toBe(333);
  });
});
