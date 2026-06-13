// The Scene is the whole composition and the (future) save format.
// See ARCHITECTURE.md §4.5. A Layer pairs a shape with a set of placements
// and a style; how those placements were produced (path vs tessellation) is
// not the renderer's concern.

import type { Shape, Style } from "./shape.js";
import type { PointSet } from "./pointset.js";
import type { Path } from "./path.js";
import type { LayerStyle } from "./style/driver.js";
import type { Transform } from "./transform.js";

export type Rect = { x: number; y: number; width: number; height: number }; // mm

// A bitmap shown BENEATH all layers — the visible counterpart of the bitmap
// driver's guide image. It carries the SAME pixel→mm transform the driver
// samples with, so what the user sees under the artwork is exactly what
// drives the colours. `href` is just a string (object/data URL), keeping the
// core DOM-free. See ARCHITECTURE.md §8.
export type Underlay = {
  readonly href: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly transform: Transform; // pixel-space → mm-space
  readonly opacity: number;
};

// A layer of placed shapes (along-path or tessellation — renderer doesn't care).
export type PlacementLayer = {
  readonly kind: "placements";
  readonly id: string;
  readonly shape: Shape;
  readonly points: PointSet;
  readonly style?: Style;           // base (stroke etc.) and fallback fill/opacity
  readonly layerStyle?: LayerStyle; // per-placement modulation via drivers (§8)
  // Geometric edge handling against the scene bounds (§5.2): "clip" cuts each
  // placed shape at the boundary (core/clip.ts); "trim" drops shapes that
  // truly intersect it. Absent = no geometric step (centre-test modes only).
  readonly edge?: { readonly mode: "clip" | "trim" };
  readonly visible: boolean;
};

// A single continuous curve drawn as many sub-curves so stroke colour,
// width, and opacity can graduate along the line. See ARCHITECTURE.md §8.
//
// split modes:
//   "arc"     — flatten and cut into `pieces` equal arc-length polylines
//   "segment" — one piece per path segment, rendered with TRUE curve commands;
//               for smooth (Catmull-Rom) paths the joints are exactly
//               tangent-continuous, each piece meeting the next head-on.
export type StrokedPathLayer = {
  readonly kind: "stroked-path";
  readonly id: string;
  readonly path: Path;
  readonly split?: "arc" | "segment"; // default "arc"
  readonly pieces: number;            // used by "arc" (ignored by "segment")
  readonly layerStyle: LayerStyle;    // stroke / strokeWidth / opacity apply
  readonly visible: boolean;
};

export type Layer = PlacementLayer | StrokedPathLayer;

export type Scene = {
  readonly schemaVersion: 1;
  readonly bounds: Rect; // drawing area in mm — drives the SVG viewBox
  readonly layers: readonly Layer[];
  readonly underlay?: Underlay; // guide image drawn beneath all layers
  readonly background?: string; // fill of the bounding box (omitted = transparent)
};

export const scene = (
  bounds: Rect,
  layers: Layer[],
  underlay?: Underlay,
  background?: string,
): Scene =>
  ({ schemaVersion: 1, bounds, layers, ...(underlay && { underlay }), ...(background && { background }) });
