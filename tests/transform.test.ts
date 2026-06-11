// Tests for the ONE transform module — the historical bug source.
// Conventions verified here: compose(second, first) applies `first` first;
// chain(A, B, C) applies A, then B, then C; positive rotation is CCW in
// standard math coords (x right, y up).

import { describe, it, expect } from "vitest";
import {
  identity, translate, scaling, rotation, compose, chain, apply, fromTRS,
} from "../src/core/transform.js";
import { vec2 } from "../src/core/vec2.js";
import type { Vec2 } from "../src/core/vec2.js";

const expectVec = (actual: Vec2, expected: Vec2, digits = 10) => {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
};

describe("basic transforms", () => {
  it("identity leaves points unchanged", () => {
    expectVec(apply(identity, vec2(3.5, -7)), vec2(3.5, -7));
  });

  it("translate moves points", () => {
    expectVec(apply(translate(10, -5), vec2(1, 2)), vec2(11, -3));
  });

  it("scaling scales about the origin (uniform default)", () => {
    expectVec(apply(scaling(2), vec2(3, 4)), vec2(6, 8));
    expectVec(apply(scaling(2, 3), vec2(1, 1)), vec2(2, 3));
  });

  it("rotation by 90° maps +x to +y", () => {
    expectVec(apply(rotation(Math.PI / 2), vec2(1, 0)), vec2(0, 1));
  });

  it("rotation by 180° negates", () => {
    expectVec(apply(rotation(Math.PI), vec2(2, 3)), vec2(-2, -3));
  });

  it("rotation preserves length", () => {
    const p = apply(rotation(0.7331), vec2(3, 4));
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(5, 10);
  });
});

describe("compose", () => {
  it("applies `first` first, then `second`", () => {
    // rotate 90° then translate (10,0): (1,0) -> (0,1) -> (10,1)
    const t = compose(translate(10, 0), rotation(Math.PI / 2));
    expectVec(apply(t, vec2(1, 0)), vec2(10, 1));
  });

  it("order matters: translate-then-rotate differs", () => {
    // translate (10,0) then rotate 90°: (1,0) -> (11,0) -> (0,11)
    const t = compose(rotation(Math.PI / 2), translate(10, 0));
    expectVec(apply(t, vec2(1, 0)), vec2(0, 11));
  });

  it("compose(t, identity) === compose(identity, t) === t", () => {
    const t = chain(scaling(2), rotation(0.5), translate(3, 4));
    const p = vec2(1.5, -2.5);
    expectVec(apply(compose(t, identity), p), apply(t, p));
    expectVec(apply(compose(identity, t), p), apply(t, p));
  });

  it("composing a transform equals applying both in sequence", () => {
    const first = chain(rotation(0.3), translate(2, 1));
    const second = chain(scaling(1.5), rotation(-1.1));
    const p = vec2(4, -7);
    expectVec(apply(compose(second, first), p), apply(second, apply(first, p)));
  });

  it("rotation(a) ∘ rotation(b) === rotation(a + b)", () => {
    const p = vec2(2, 5);
    expectVec(
      apply(compose(rotation(0.4), rotation(1.1)), p),
      apply(rotation(1.5), p),
    );
  });

  it("inverse pairs cancel out", () => {
    const p = vec2(3, 9);
    expectVec(apply(compose(translate(-5, -6), translate(5, 6)), p), p);
    expectVec(apply(compose(rotation(-0.8), rotation(0.8)), p), p);
    expectVec(apply(compose(scaling(0.25), scaling(4)), p), p);
  });
});

describe("chain", () => {
  it("chain() with no args is identity", () => {
    expectVec(apply(chain(), vec2(7, 8)), vec2(7, 8));
  });

  it("chain applies left-to-right", () => {
    // scale 2: (1,0)->(2,0); rotate 90°: ->(0,2); translate (5,5): ->(5,7)
    const t = chain(scaling(2), rotation(Math.PI / 2), translate(5, 5));
    expectVec(apply(t, vec2(1, 0)), vec2(5, 7));
  });

  it("chain(A, B) === compose(B, A)", () => {
    const A = rotation(0.9), B = translate(3, -2);
    const p = vec2(-1, 6);
    expectVec(apply(chain(A, B), p), apply(compose(B, A), p));
  });
});

describe("fromTRS (placement transform)", () => {
  it("scales, then rotates, then translates", () => {
    // (1,0) scaled by 2 -> (2,0); rotated 90° -> (0,2); moved to (10,20) -> (10,22)
    const t = fromTRS(vec2(10, 20), Math.PI / 2, 2);
    expectVec(apply(t, vec2(1, 0)), vec2(10, 22));
  });

  it("maps the local origin (shape anchor) to the placement position", () => {
    const t = fromTRS(vec2(42, -13), 1.23, 3.7);
    expectVec(apply(t, vec2(0, 0)), vec2(42, -13));
  });

  it("with no rotation/scale it is a pure translation", () => {
    const t = fromTRS(vec2(5, 6), 0, 1);
    expectVec(apply(t, vec2(1, 1)), vec2(6, 7));
  });
});
