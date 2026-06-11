// The Scene is the whole composition and the (future) save format.
// See ARCHITECTURE.md §4.5. A Layer pairs a shape with a set of placements
// and a style; how those placements were produced (path vs tessellation) is
// not the renderer's concern.

import type { Shape, Style } from "./shape.js";
import type { PointSet } from "./pointset.js";

export type Rect = { x: number; y: number; width: number; height: number }; // mm

export type Layer = {
  readonly id: string;
  readonly shape: Shape;
  readonly points: PointSet;
  readonly style?: Style;
  readonly visible: boolean;
};

export type Scene = {
  readonly schemaVersion: 1;
  readonly bounds: Rect; // drawing area in mm — drives the SVG viewBox
  readonly layers: readonly Layer[];
};

export const scene = (bounds: Rect, layers: Layer[]): Scene =>
  ({ schemaVersion: 1, bounds, layers });
