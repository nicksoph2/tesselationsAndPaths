// The ONE affine transform module. Every rotate/scale/translate in the app
// routes through here — no ad-hoc coordinate math elsewhere. See ARCHITECTURE.md §4.1.

import type { Vec2 } from "./vec2.js";

// 2x3 affine matrix:  [ a c e ]   x' = a*x + c*y + e
//                     [ b d f ]   y' = b*x + d*y + f
export type Transform = {
  readonly a: number; readonly b: number;
  readonly c: number; readonly d: number;
  readonly e: number; readonly f: number;
};

export const identity: Transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export const translate = (x: number, y: number): Transform =>
  ({ a: 1, b: 0, c: 0, d: 1, e: x, f: y });

export const scaling = (sx: number, sy: number = sx): Transform =>
  ({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });

export const rotation = (rad: number): Transform => {
  const cos = Math.cos(rad), sin = Math.sin(rad);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
};

// Compose: result applies `second` AFTER `first` (i.e. second * first).
export const compose = (second: Transform, first: Transform): Transform => ({
  a: second.a * first.a + second.c * first.b,
  b: second.b * first.a + second.d * first.b,
  c: second.a * first.c + second.c * first.d,
  d: second.b * first.c + second.d * first.d,
  e: second.a * first.e + second.c * first.f + second.e,
  f: second.b * first.e + second.d * first.f + second.f,
});

// Compose a chain left-to-right: chain(A, B, C) applies A first, then B, then C.
export const chain = (...ts: Transform[]): Transform =>
  ts.reduce((acc, t) => compose(t, acc), identity);

export const apply = (t: Transform, p: Vec2): Vec2 => ({
  x: t.a * p.x + t.c * p.y + t.e,
  y: t.b * p.x + t.d * p.y + t.f,
});

// Build the place-a-shape transform from a placement: scale, then rotate, then move.
export const fromTRS = (pos: Vec2, rotationRad: number, uniformScale: number): Transform =>
  chain(scaling(uniformScale), rotation(rotationRad), translate(pos.x, pos.y));

// Inverse transform: apply(invert(t), apply(t, p)) === p.
export const invert = (t: Transform): Transform => {
  const det = t.a * t.d - t.b * t.c;
  if (det === 0) throw new Error("invert: transform is singular");
  const ia = t.d / det, ib = -t.b / det, ic = -t.c / det, id = t.a / det;
  return {
    a: ia, b: ib, c: ic, d: id,
    e: -(ia * t.e + ic * t.f),
    f: -(ib * t.e + id * t.f),
  };
};
