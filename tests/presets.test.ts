// Presets are real scene documents: every one must survive the same
// serialize → parse → merge path a user save goes through, unchanged.

import { describe, expect, it } from "vitest";
import { PRESETS } from "../src/io/presets.js";
import { parseScene, serializeScene, LAYER_MODES } from "../src/io/scene-file.js";

describe("presets", () => {
  it("every preset round-trips through the save format unchanged", () => {
    for (const p of PRESETS) {
      const made = p.make();
      const out = parseScene(serializeScene(made));
      expect(out, p.id).toEqual(made);
    }
  });

  it("make() returns fresh documents (editing one never mutates the preset)", () => {
    for (const p of PRESETS) {
      const a = p.make();
      const b = p.make();
      expect(a.layers[0]!.id).not.toBe(b.layers[0]!.id); // fresh ids
      a.layers[0]!.shapeSize = 999;
      expect(p.make().layers[0]!.shapeSize).not.toBe(999);
    }
  });

  it("preset ids and labels are unique", () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    expect(new Set(PRESETS.map((p) => p.label)).size).toBe(PRESETS.length);
  });

  it("every preset uses the 1000×1000 box with auto-fit on (content fits the box)", () => {
    for (const p of PRESETS) {
      const d = p.make();
      expect(d.canvas, p.id).toEqual({ width: 1000, height: 1000 });
      expect(d.fitScene, p.id).toBe(true);
    }
  });

  it("there is at least one preset for every pattern mode", () => {
    const covered = new Set(PRESETS.map((p) => p.make().layers[0]!.mode));
    for (const mode of LAYER_MODES) {
      expect(covered, `no preset covers mode "${mode}"`).toContain(mode);
    }
  });
});
