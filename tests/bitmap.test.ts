import { describe, it, expect } from "vitest";
import { sampleBitmap, brightness, bitmapColor, bitmapScalar } from "../src/core/style/bitmap.js";
import type { BitmapField } from "../src/core/style/bitmap.js";
import { chain, scaling, translate, identity, invert, apply, rotation } from "../src/core/transform.js";
import { vec2 } from "../src/core/vec2.js";
import type { Placement } from "../src/core/pointset.js";
import type { ModulationContext } from "../src/core/style/driver.js";

// 2×2 test image: red, green / blue, white
const testField = (transform = identity): BitmapField => ({
  pixels: new Uint8ClampedArray([
    255, 0, 0, 255,    0, 255, 0, 255,
    0, 0, 255, 255,    255, 255, 255, 255,
  ]),
  width: 2,
  height: 2,
  transform,
});

const place = (x: number, y: number): Placement =>
  ({ position: vec2(x, y), rotation: 0, scale: 1 });

const ctx: ModulationContext = {
  placements: [],
  bounds: { x: 0, y: 0, width: 200, height: 200 },
};

describe("transform.invert", () => {
  it("round-trips points through arbitrary transforms", () => {
    const t = chain(scaling(2.5), rotation(0.7), translate(13, -4));
    const p = vec2(7, 11);
    const back = apply(invert(t), apply(t, p));
    expect(back.x).toBeCloseTo(p.x, 10);
    expect(back.y).toBeCloseTo(p.y, 10);
  });

  it("throws on singular transforms", () => {
    expect(() => invert(scaling(0))).toThrow();
  });
});

describe("sampleBitmap", () => {
  it("samples pixels in image space with the identity transform", () => {
    const f = testField();
    expect(sampleBitmap(f, vec2(0.5, 0.5))).toMatchObject({ r: 255, g: 0, b: 0 });
    expect(sampleBitmap(f, vec2(1.5, 0.5))).toMatchObject({ r: 0, g: 255, b: 0 });
    expect(sampleBitmap(f, vec2(0.5, 1.5))).toMatchObject({ r: 0, g: 0, b: 255 });
    expect(sampleBitmap(f, vec2(1.5, 1.5))).toMatchObject({ r: 255, g: 255, b: 255 });
  });

  it("respects the bitmap's mm-space transform (move + resize)", () => {
    // image scaled to 100mm wide (50mm per pixel) and moved to (100, 100)
    const f = testField(chain(scaling(50), translate(100, 100)));
    expect(sampleBitmap(f, vec2(125, 125))).toMatchObject({ r: 255, g: 0, b: 0 });
    expect(sampleBitmap(f, vec2(175, 125))).toMatchObject({ r: 0, g: 255, b: 0 });
    expect(sampleBitmap(f, vec2(175, 175))).toMatchObject({ r: 255, g: 255, b: 255 });
  });

  it("returns undefined outside the image", () => {
    const f = testField();
    expect(sampleBitmap(f, vec2(-1, 0))).toBeUndefined();
    expect(sampleBitmap(f, vec2(0.5, 2.5))).toBeUndefined();
  });
});

describe("bitmap drivers", () => {
  it("bitmapColor returns the pixel colour, fallback outside", () => {
    const d = bitmapColor(testField(), "#123456");
    expect(d.evaluate(place(0.5, 0.5), 0, ctx)).toBe("#ff0000");
    expect(d.evaluate(place(1.5, 1.5), 0, ctx)).toBe("#ffffff");
    expect(d.evaluate(place(99, 99), 0, ctx)).toBe("#123456");
  });

  it("bitmapScalar maps brightness onto [min, max]", () => {
    const d = bitmapScalar(testField(), { min: 1, max: 5 });
    // white pixel → brightness 1 → max
    expect(d.evaluate(place(1.5, 1.5), 0, ctx)).toBeCloseTo(5, 10);
    // red pixel → brightness 0.2126 → 1 + 4·0.2126
    expect(d.evaluate(place(0.5, 0.5), 0, ctx)).toBeCloseTo(1 + 4 * 0.2126, 10);
    // outside → fallback (defaults to min)
    expect(d.evaluate(place(99, 99), 0, ctx)).toBe(1);
  });

  it("brightness is Rec. 709 luma", () => {
    expect(brightness({ r: 255, g: 255, b: 255, a: 255 })).toBeCloseTo(1, 10);
    expect(brightness({ r: 0, g: 0, b: 0, a: 255 })).toBe(0);
  });
});
