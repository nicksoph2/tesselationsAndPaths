import { describe, it, expect } from "vitest";
import { vec2, add, sub, scale, length, dist, lerp, angle } from "../src/core/vec2.js";

describe("vec2 ops", () => {
  it("add / sub", () => {
    expect(add(vec2(1, 2), vec2(3, -4))).toEqual({ x: 4, y: -2 });
    expect(sub(vec2(1, 2), vec2(3, -4))).toEqual({ x: -2, y: 6 });
  });

  it("scale", () => {
    expect(scale(vec2(2, -3), 2.5)).toEqual({ x: 5, y: -7.5 });
  });

  it("length and dist", () => {
    expect(length(vec2(3, 4))).toBe(5);
    expect(dist(vec2(1, 1), vec2(4, 5))).toBe(5);
  });

  it("lerp at endpoints and midpoint", () => {
    const a = vec2(0, 0), b = vec2(10, -20);
    expect(lerp(a, b, 0)).toEqual(a);
    expect(lerp(a, b, 1)).toEqual(b);
    expect(lerp(a, b, 0.5)).toEqual({ x: 5, y: -10 });
  });

  it("angle", () => {
    expect(angle(vec2(1, 0))).toBeCloseTo(0, 12);
    expect(angle(vec2(0, 1))).toBeCloseTo(Math.PI / 2, 12);
    expect(angle(vec2(-1, 0))).toBeCloseTo(Math.PI, 12);
  });

  it("operations are immutable", () => {
    const a = vec2(1, 2);
    add(a, vec2(5, 5));
    scale(a, 10);
    expect(a).toEqual({ x: 1, y: 2 });
  });
});
