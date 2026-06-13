// A reusable shape: geometry defined once in its own local mm-space.
// See ARCHITECTURE.md §4.3.

import type { Vec2 } from "./vec2.js";
import { vec2 } from "./vec2.js";
import type { Path } from "./path.js";
import { fromPoints, path as makePath } from "./path.js";
import { transformPath } from "./clip.js";
import { scaling } from "./transform.js";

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

// Uniformly scale a shape about its anchor. Imported shapes are normalised to
// unit "radius" (bbox max dimension 2), so scaling by the layer's shape size
// makes them behave exactly like the built-ins (§4.3).
export const scaleShape = (shape: Shape, factor: number, id = shape.id): Shape => ({
  ...shape,
  id,
  paths: shape.paths.map((p) => transformPath(p, scaling(factor))),
});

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

// --- circular arcs as cubics ---
// One cubic per ≤90° span using the standard 4/3·tan(Δ/4) construction
// (max radial error ≈ 0.03% of r at 90°, far less at the 60° arcs the
// seed-of-life shapes use). Angles in radians; the arc sweeps a0 → a1.
export const arcSegments = (
  centre: Vec2,
  r: number,
  a0: number,
  a1: number,
): Array<{ kind: "cubic"; c1: Vec2; c2: Vec2; to: Vec2 }> => {
  const sweep = a1 - a0;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
  const step = sweep / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const pt = (a: number): Vec2 => vec2(centre.x + r * Math.cos(a), centre.y + r * Math.sin(a));
  const dir = (a: number): Vec2 => vec2(-Math.sin(a), Math.cos(a));
  const out: Array<{ kind: "cubic"; c1: Vec2; c2: Vec2; to: Vec2 }> = [];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + i * step, t1 = a0 + (i + 1) * step;
    const p0 = pt(t0), p1 = pt(t1), d0 = dir(t0), d1 = dir(t1);
    out.push({
      kind: "cubic",
      c1: vec2(p0.x + k * r * d0.x, p0.y + k * r * d0.y),
      c2: vec2(p1.x - k * r * d1.x, p1.y - k * r * d1.y),
      to: p1,
    });
  }
  return out;
};

// Vesica / seed-of-life leaf: the slim pointed oval formed where two circles
// of radius 2a overlap, tips at (0, ±a). Each side is a single 60° arc of
// radius 2a centred at (∓√3·a, 0) — EXACTLY the arcs of the seed-of-life
// circles (lattice spacing s = 2a, i.e. size a = s/2 spans one lattice edge),
// so leaves and concave triangles built from the same circles tile seamlessly.
// `a` plays the circumradius role like the other built-ins.
export const leafShape = (a: number, id = "leaf"): Shape => {
  const r = 2 * a;
  const cRight = vec2(-Math.sqrt(3) * a, 0); // circle forming the RIGHT side
  const cLeft = vec2(Math.sqrt(3) * a, 0);   // …and the LEFT side
  return {
    id,
    name: "leaf",
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [
      makePath(
        id + "-path",
        vec2(0, -a),
        [
          ...arcSegments(cRight, r, -Math.PI / 6, Math.PI / 6),          // tip → tip, bulging +x
          ...arcSegments(cLeft, r, (5 * Math.PI) / 6, (7 * Math.PI) / 6), // tip → tip, bulging −x
        ],
        true,
      ),
    ],
    defaultStyle: { fill: "#3ba56e" },
  };
};

// Concave-sided equilateral triangle — the other seed-of-life tile. Corners
// on the circumcircle (radius rc, apex up like triangleShape); each side is
// the 60° arc of radius s = rc·√3 centred at the REFLECTION of the opposite
// vertex across that side (i.e. an arc of the neighbouring seed-of-life
// circle), bulging inward.
export const concaveTriangleShape = (rc: number, id = "concave-triangle"): Shape => {
  const v: Vec2[] = [0, 1, 2].map((i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
    return vec2(rc * Math.cos(ang), rc * Math.sin(ang));
  });
  const s = rc * Math.sqrt(3);
  const side = (a: Vec2, b: Vec2, opposite: Vec2) => {
    const k = vec2(a.x + b.x - opposite.x, a.y + b.y - opposite.y); // reflection of the opposite vertex
    const a0 = Math.atan2(a.y - k.y, a.x - k.x);
    let a1 = Math.atan2(b.y - k.y, b.x - k.x);
    // take the short (60°) way round
    while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
    while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI;
    return arcSegments(k, s, a0, a1);
  };
  return {
    id,
    name: "concave-triangle",
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [
      makePath(
        id + "-path",
        v[0]!,
        [...side(v[0]!, v[1]!, v[2]!), ...side(v[1]!, v[2]!, v[0]!), ...side(v[2]!, v[0]!, v[1]!)],
        true,
      ),
    ],
    defaultStyle: { fill: "#6e3ba5" },
  };
};

// Pointed oval / leaf — the SpotNShape/Petal Grid heritage shape. Two
// mirrored cubics meeting at sharp tips on the y-axis at ±length (so `length`
// plays the circumradius role: tips sit ON the radius-`length` circle).
// The control points pull the sides out to a smooth bulge ≈ 0.6·length wide
// at the middle; the tangents at each tip are angled, keeping the tips pointed.
export const petalShape = (length: number, id = "petal"): Shape => {
  const L = length;
  const w = 0.6 * L;        // half-width of the bulge
  const b = L / 3;          // how far along the side the bulge develops
  return {
    id,
    name: "petal",
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [
      makePath(
        id + "-path",
        vec2(0, -L),
        [
          { kind: "cubic", c1: vec2(w, -b), c2: vec2(w, b), to: vec2(0, L) },
          { kind: "cubic", c1: vec2(-w, b), c2: vec2(-w, -b), to: vec2(0, -L) },
        ],
        true,
      ),
    ],
    defaultStyle: { fill: "#3ba56e" },
  };
};

// n-pointed star: alternating outer/inner vertices (the polygonShape pattern
// with two radii). First OUTER vertex at `startAngle` (default pointing up).
export const starShape = (
  points: number,
  outerRadius: number,
  innerRatio = 0.45,
  id = "star",
  startAngle = -Math.PI / 2,
): Shape => {
  const n = Math.max(3, Math.floor(points));
  const inner = outerRadius * innerRatio;
  const pts: Vec2[] = [];
  for (let i = 0; i < 2 * n; i++) {
    const r = i % 2 === 0 ? outerRadius : inner;
    const a = startAngle + (i * Math.PI) / n;
    pts.push(vec2(r * Math.cos(a), r * Math.sin(a)));
  }
  return {
    id,
    name: `star-${n}`,
    anchor: vec2(0, 0),
    source: "builtin",
    paths: [fromPoints(id + "-path", pts, true)],
    defaultStyle: { fill: "#a59a3b" },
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
