// Starter presets: small, real scenes a newcomer can load, look at, and pull
// apart. Presets ARE scene documents (§9) — the same format Save/Load uses —
// built programmatically from defaults so they can never drift out of sync
// with the types. Each `make()` returns a FRESH document (new ids), so
// loading and editing a preset never mutates the preset itself.

import type { LayerState, SceneDocument } from "./scene-file.js";
import { newLayerState } from "./scene-file.js";

// Presets use the nominal 1000×1000 bounding box and scene auto-fit ON, so
// the contents are resized to FIT the box (and the box then scales to the
// screen) rather than the raw geometry being crammed to the viewport.
const doc = (layers: LayerState[]): SceneDocument => ({
  app: "pattern-maker",
  schemaVersion: 1,
  canvas: { width: 1000, height: 1000 },
  fitScene: true,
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
      l.hex = { ...l.hex, sizing: "count", columns: 14 }; // canvas-relative density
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
      l.tri = { ...l.tri, sizing: "count", columns: 14 }; // canvas-relative density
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
    // The Seed of Life as a TILING (§5.3): a brick grid with cellHeight =
    // √3/2·cellWidth and ½ row offset IS the triangular lattice; per lattice
    // point the motif stamps the point's 3 leaves (one per owned edge, along
    // the 0°/60°/120° directions) and 2 concave triangles (its two owned
    // faces). All arcs come from the same radius-s circles, so the pieces
    // meet exactly and tile the plane. Piece sizes are relative to the
    // fitted size √3/4·s: leaf = 2/√3 (half-length s/2), triangle = 4/3
    // (circumradius s/√3).
    id: "seed-of-life",
    label: "Seed of Life tiling",
    make() {
      const s = 100; // lattice spacing (nominal units) — ~10 cells on the 1000 box
      const l = newLayerState("Seed of Life", "tess-brick");
      l.brick = {
        ...l.brick,
        sizing: "cell", // the motif needs the √3/2 cell aspect — keep mm sizing
        cellWidth: s,
        cellHeight: (Math.sqrt(3) / 2) * s,
        rowOffset: 0.5,
        edgeMode: "clip",
        rotation: 0,
        scale: 1,
      };
      l.fitToGrid = true;
      const leaf = 2 / Math.sqrt(3);
      const tri = 4 / 3;
      // pieces show off the colour sources: leaves inherit the layer's
      // colour loop; one triangle is fixed, the other runs its OWN loop
      const layerCol = { kind: "layer" } as const;
      l.pieces = [
        { shapeName: "leaf", dx: 0.5, dy: 0, rotationDeg: 90, size: leaf, color: layerCol },
        { shapeName: "leaf", dx: 0.25, dy: 0.5, rotationDeg: -30, size: leaf, color: layerCol },
        { shapeName: "leaf", dx: -0.25, dy: 0.5, rotationDeg: 30, size: leaf, color: layerCol },
        {
          shapeName: "concave-triangle", dx: 0.5, dy: 1 / 3, rotationDeg: 180, size: tri,
          color: { kind: "fixed", value: "#2b2d42" },
        },
        {
          shapeName: "concave-triangle", dx: 0, dy: 2 / 3, rotationDeg: 0, size: tri,
          color: {
            kind: "loop",
            loop: {
              enabled: true, loopLength: 24, mode: "wrap", easing: "linear",
              stops: [
                { percent: 0, value: "#2b2d42" },
                { percent: 50, value: "#55356e" },
              ],
            },
          },
        },
      ];
      l.loops.color.stops = [
        { percent: 0, value: "#2a9d8f" },
        { percent: 50, value: "#4d7fc4" },
      ];
      l.loops.color.loopLength = 60;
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
  {
    id: "styled-spiral-line",
    label: "Styled spiral line",
    make() {
      const l = newLayerState("Spiral line", "styled-line");
      l.loops.color.stops = [
        { percent: 0, value: "#7b2ff7" },
        { percent: 50, value: "#f72f9b" },
      ];
      l.loops.width.stops = [
        { percent: 0, value: 0.5 },
        { percent: 50, value: 3 },
      ];
      return doc([l]);
    },
  },
  {
    id: "square-grid",
    label: "Square grid",
    make() {
      const l = newLayerState("Grid", "tess-square");
      l.shapeName = "square";
      l.tess = { ...l.tess, sizing: "count", columns: 16, rows: 16 }; // canvas-relative
      l.fitToGrid = true;
      l.loops.color.stops = [
        { percent: 0, value: "#1d3557" },
        { percent: 50, value: "#e63946" },
      ];
      l.loops.color.loopLength = 40;
      l.ordering = "distance";
      return doc([l]);
    },
  },
  {
    id: "function-rose",
    label: "Function curve (rose)",
    make() {
      const l = newLayerState("Rose", "function");
      l.func = {
        source: JSON.stringify(
          {
            kind: "polar",
            r: "sin(4*theta)",
            domain: { from: 0, to: "2*pi" },
            samples: 600,
            closed: true,
          },
          null,
          2,
        ),
        scale: 80,
      };
      l.loops.color.stops = [
        { percent: 0, value: "#0f8a8a" },
        { percent: 50, value: "#9b5de5" },
      ];
      l.loops.width.stops = [
        { percent: 0, value: 0.6 },
        { percent: 50, value: 2 },
      ];
      return doc([l]);
    },
  },
  {
    id: "aligned-rings",
    label: "Aligned rings",
    make() {
      const l = newLayerState("Rings", "ring-aligned");
      l.ringA = { ...l.ringA, circles: 9, rings: 5, innerRadius: 14, centerCircle: true };
      l.loops.color.stops = [
        { percent: 0, value: "#264653" },
        { percent: 50, value: "#2a9d8f" },
      ];
      l.loops.color.loopLength = 45;
      l.ordering = "distance";
      return doc([l]);
    },
  },
  {
    id: "offset-rings",
    label: "Offset rings",
    make() {
      const l = newLayerState("Rings", "ring-offset");
      l.ringO = { ...l.ringO, circles: 8, rings: 5, innerRadius: 14, gapCircles: "inward" };
      l.loops.color.stops = [
        { percent: 0, value: "#e76f51" },
        { percent: 50, value: "#f4a261" },
      ];
      l.loops.color.loopLength = 40;
      l.ordering = "distance";
      return doc([l]);
    },
  },
];
