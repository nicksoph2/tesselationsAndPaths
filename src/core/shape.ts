// A reusable shape: geometry defined once in its own local mm-space.
// See ARCHITECTURE.md §4.3.

import type { Vec2 } from "./vec2.js";
import { vec2 } from "./vec2.js";
import type { Path } from "./path.js";
import { fromPoints, path as makePath } from "./path.js";

export type Style = {
  fill?: string;
  stroke?: string;
  strokeWidth?: number; // mm
  opacity?: number;
};

export type Shape = {
  readonly id: string;
  readonly name: string;
  readonly paths: readonly Path[];
  readonly anchor: Vec2; // the "pen point" used when placing
  readonly source: "builtin" | "imported-svg";
  readonly defaultStyle?: Style;
};

// --- a couple of built-ins so there is something to place (Phase 0–2) ---

export const circleShape = (radius: number, id = "circle"): Shape => {
  const k = 0.5522847498 * radius; // cubic bézier circle constant
  const r = radius;
  return {
    id,
    name: "circle",
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [
      makePath(
        id + "-path",
        vec2(r, 0),
        [
          { kind: "cubic", c1: vec2(r, k), c2: vec2(k, r), to: vec2(0, r) },
          { kind: "cubic", c1: vec2(-k, r), c2: vec2(-r, k), to: vec2(-r, 0) },
          { kind: "cubic", c1: vec2(-r, -k), c2: vec2(-k, -r), to: vec2(0, -r) },
          { kind: "cubic", c1: vec2(k, -r), c2: vec2(r, -k), to: vec2(r, 0) },
        ],
        true,
      ),
    ],
    defaultStyle: { fill: "#3b6ea5" },
  };
};

// Regular n-gon, centroid-anchored, first vertex at `startAngle` (default
// -π/2 = pointing up in y-down screen space). The orientation matters for
// tiling: an apex-up triangle rotated π becomes the down-pointing cell, and a
// pointy-top hexagon tiles the hex grid exactly.
export const polygonShape = (
  sides: number,
  circumradius: number,
  id = `poly${sides}`,
  startAngle = -Math.PI / 2,
  defaultStyle: Style = { fill: "#3b6ea5" },
): Shape => {
  const n = Math.max(3, Math.floor(sides));
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = startAngle + (i * 2 * Math.PI) / n;
    pts.push(vec2(circumradius * Math.cos(a), circumradius * Math.sin(a)));
  }
  return {
    id,
    name: `polygon-${n}`,
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [fromPoints(id + "-path", pts, true)],
    defaultStyle,
  };
};

// Equilateral triangle, apex up. Side length = circumradius·√3; on a
// triangular grid of side s it tiles exactly when circumradius = s/√3.
export const triangleShape = (circumradius: number, id = "triangle"): Shape =>
  polygonShape(3, circumradius, id, -Math.PI / 2, { fill: "#3ba56e" });

// Regular hexagon, pointy-top. On a hex grid of side s it tiles exactly when
// circumradius = s.
export const hexagonShape = (circumradius: number, id = "hexagon"): Shape =>
  polygonShape(6, circumradius, id, -Math.PI / 2, { fill: "#6e3ba5" });

export const squareShape = (size: number, id = "square"): Shape => {
  const h = size / 2;
  return {
    id,
    name: "square",
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [
      fromPoints(id + "-path", [vec2(-h, -h), vec2(h, -h), vec2(h, h), vec2(-h, h)], true),
    ],
    defaultStyle: { fill: "#a5563b" },
  };
};
