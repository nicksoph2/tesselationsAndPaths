// Geometric bounds of core layers + the contain-fit transform (sizing
// rework, §12): patterns whose parameters produce ANY size can be scaled
// and centred onto the canvas, because everything is vector. Pure module —
// the UI applies the resulting Transform to placements/paths at assembly.
//
// Bounds are CONSERVATIVE: paths are measured over their bézier control
// points (the curve lies inside the control hull), and a placed shape is
// bounded by a circle of its max control-point distance (rotation-
// invariant, so grids with per-cell rotation need no per-placement hull).
// For fitting with a margin, conservative-by-a-hair is exactly right.

import type { Path } from "./path.js";
import type { Shape } from "./shape.js";
import type { Layer } from "./scene.js";
import type { Rect } from "./scene.js";
import type { Transform } from "./transform.js";
import type { StyledProperty } from "./style/driver.js";
import { apply } from "./transform.js";
import { transformPath } from "./clip.js";

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

const empty = (): Bounds =>
  ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
const isEmpty = (b: Bounds): boolean => b.minX > b.maxX;

const grow = (b: Bounds, x: number, y: number, r = 0): void => {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x - r < b.minX) b.minX = x - r;
  if (x + r > b.maxX) b.maxX = x + r;
  if (y - r < b.minY) b.minY = y - r;
  if (y + r > b.maxY) b.maxY = y + r;
};

// Control-point bbox of a path (start + every segment's points).
export const pathControlBounds = (p: Path): Bounds => {
  const b = empty();
  grow(b, p.start.x, p.start.y);
  for (const s of p.segments) {
    if (s.kind === "cubic") {
      grow(b, s.c1.x, s.c1.y);
      grow(b, s.c2.x, s.c2.y);
    } else if (s.kind === "quad") {
      grow(b, s.c.x, s.c.y);
    }
    grow(b, s.to.x, s.to.y);
  }
  return b;
};

// Max control-point distance from the shape's local origin — a circle that
// contains the shape at ANY rotation.
export const shapeRadius = (shape: Shape): number => {
  let r = 0;
  for (const p of shape.paths) {
    const consider = (x: number, y: number) => {
      const d = Math.hypot(x, y);
      if (d > r) r = d;
    };
    consider(p.start.x, p.start.y);
    for (const s of p.segments) {
      if (s.kind === "cubic") {
        consider(s.c1.x, s.c1.y);
        consider(s.c2.x, s.c2.y);
      } else if (s.kind === "quad") {
        consider(s.c.x, s.c.y);
      }
      consider(s.to.x, s.to.y);
    }
  }
  return r;
};

export const layerBounds = (layer: Layer): Bounds | null => {
  const b = empty();
  if (layer.kind === "stroked-path") {
    const pb = pathControlBounds(layer.path);
    grow(b, pb.minX, pb.minY);
    grow(b, pb.maxX, pb.maxY);
  } else {
    const r = shapeRadius(layer.shape);
    for (const pl of layer.points.placements) {
      grow(b, pl.position.x, pl.position.y, r * pl.scale);
    }
  }
  return isEmpty(b) ? null : b;
};

export const layersBounds = (layers: readonly Layer[]): Bounds | null => {
  const b = empty();
  for (const l of layers) {
    const lb = layerBounds(l);
    if (lb) {
      grow(b, lb.minX, lb.minY);
      grow(b, lb.maxX, lb.maxY);
    }
  }
  return isEmpty(b) ? null : b;
};

// The affine that scales `b` uniformly (contain — aspect preserved) into
// `target` with `marginFrac` of the target's smaller side left clear all
// round, centred. Returns null when the box is degenerate.
export const fitTransform = (
  b: Bounds,
  target: Rect,
  marginFrac = 0.05,
): Transform | null => {
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  if (!(w > 0) && !(h > 0)) return null;
  const margin = Math.min(target.width, target.height) * marginFrac;
  const availW = Math.max(1e-9, target.width - 2 * margin);
  const availH = Math.max(1e-9, target.height - 2 * margin);
  const s = Math.min(availW / Math.max(w, 1e-9), availH / Math.max(h, 1e-9));
  const cx = target.x + target.width / 2;
  const cy = target.y + target.height / 2;
  return {
    a: s, b: 0, c: 0, d: s,
    e: cx - s * (b.minX + b.maxX) / 2,
    f: cy - s * (b.minY + b.maxY) / 2,
  };
};

// Scale a number-valued StyledProperty's output by `s` — used so MILLIMETRE
// properties (stroke/outline width, jiggle position offsets) stay
// proportional when a fit rescales the geometry. Unitless multipliers
// (scale, opacity) and colours are left untouched.
const scaleNumberProp = (
  sp: StyledProperty<number> | undefined,
  s: number,
): StyledProperty<number> | undefined =>
  sp
    ? { driver: { kind: sp.driver.kind, evaluate: (p, i, ctx) => sp.driver.evaluate(p, i, ctx) * s } }
    : sp;

// Apply a UNIFORM-scale transform to a core layer: placements move and scale
// (rotation unchanged); stroked paths transform exactly. Stroke/outline width
// and position offsets — all in mm — scale with `s` so a fitted drawing keeps
// its line weights and jitter proportional.
export const transformLayer = (layer: Layer, t: Transform): Layer => {
  const s = Math.hypot(t.a, t.b); // uniform scale factor
  if (layer.kind === "stroked-path") {
    return {
      ...layer,
      path: transformPath(layer.path, t),
      layerStyle: {
        ...layer.layerStyle,
        strokeWidth: scaleNumberProp(layer.layerStyle.strokeWidth, s),
      },
    };
  }
  return {
    ...layer,
    layerStyle: layer.layerStyle && {
      ...layer.layerStyle,
      strokeWidth: scaleNumberProp(layer.layerStyle.strokeWidth, s),
      offsetX: scaleNumberProp(layer.layerStyle.offsetX, s),
      offsetY: scaleNumberProp(layer.layerStyle.offsetY, s),
    },
    points: {
      ...layer.points,
      placements: layer.points.placements.map((p) => ({
        ...p,
        position: apply(t, p.position),
        scale: p.scale * s,
      })),
    },
  };
};
