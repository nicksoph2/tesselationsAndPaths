// Starter presets: small, real scenes a newcomer can load, look at, and pull
// apart. Presets ARE scene documents (§9) — the same format Save/Load uses —
// built programmatically from defaults so they can never drift out of sync
// with the types. Each `make()` returns a FRESH document (new ids), so
// loading and editing a preset never mutates the preset itself.

import type { LayerState, SceneDocument } from "./scene-file.js";
import { newLayerState } from "./scene-file.js";

const doc = (layers: LayerState[]): SceneDocument => ({
  app: "pattern-maker",
  schemaVersion: 1,
  canvas: { width: 200, height: 200 },
  activeLayerId: layers[0]!.id,
  layers,
});

export type Preset = { id: string; label: string; make: () => SceneDocument };

export const PRESETS: Preset[] = [
  {
    id: "harmonograph-ribbon",
    label: "Harmonograph ribbon",
    make() {
      const l = newLayerState("Ribbon", "harmonograph");
      l.loops.color.stops = [
        { percent: 0, value: "#2b6ea5" },
        { percent: 50, value: "#e0529c" },
      ];
      l.loops.width.stops = [
        { percent: 0, value: 0.4 },
        { percent: 50, value: 2.2 },
      ];
      return doc([l]);
    },
  },
  {
    id: "phyllotaxis-bloom",
    label: "Phyllotaxis bloom",
    make() {
      const l = newLayerState("Bloom", "spiral-points");
      l.shapeName = "circle";
      l.shapeSize = 3;
      l.loops.color.stops = [
        { percent: 0, value: "#e8b339" },
        { percent: 60, value: "#c0392b" },
      ];
      l.loops.color.loopLength = 80;
      l.loops.size.enabled = true;
      l.loops.size.stops = [
        { percent: 0, value: 0.5 },
        { percent: 50, value: 1.4 },
      ];
      l.ordering = "distance";
      return doc([l]);
    },
  },
  {
    id: "hex-mosaic",
    label: "Hexagon mosaic",
    make() {
      const l = newLayerState("Mosaic", "tess-hex");
      l.shapeName = "hexagon";
      l.fitToGrid = true;
      l.loops.color.stops = [
        { percent: 0, value: "#1f7a72" },
        { percent: 50, value: "#3b4aa5" },
      ];
      l.loops.color.loopLength = 9;
      l.jiggle = { seed: 7, position: 0, size: 0, colour: 14, opacity: 0 };
      return doc([l]);
    },
  },
  {
    id: "triangle-facets",
    label: "Triangle facets",
    make() {
      const l = newLayerState("Facets", "tess-triangle");
      l.shapeName = "triangle";
      l.fitToGrid = true;
      l.loops.color.stops = [
        { percent: 0, value: "#8a4fb0" },
        { percent: 45, value: "#d96a3b" },
      ];
      l.loops.color.loopLength = 14;
      l.jiggle = { seed: 3, position: 0, size: 0, colour: 0, opacity: 0.25 };
      return doc([l]);
    },
  },
  {
    id: "spiral-beads",
    label: "Spiral of beads",
    make() {
      const l = newLayerState("Beads", "along-path");
      l.shapeName = "circle";
      l.shapeSize = 4;
      l.loops.color.stops = [
        { percent: 0, value: "#3b6ea5" },
        { percent: 50, value: "#52e0b8" },
      ];
      l.loops.size.enabled = true;
      l.loops.size.stops = [
        { percent: 0, value: 0.4 },
        { percent: 50, value: 1.2 },
      ];
      return doc([l]);
    },
  },
];
