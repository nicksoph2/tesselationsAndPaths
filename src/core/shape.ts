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
