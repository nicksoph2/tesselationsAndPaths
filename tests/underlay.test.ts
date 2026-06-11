// The guide image is rendered beneath all layers, inside the SVG, using the
// SAME pixel→mm transform the bitmap driver samples with.

import { describe, it, expect } from "vitest";
import { scene } from "../src/core/scene.js";
import type { Underlay } from "../src/core/scene.js";
import { renderScene } from "../src/render/svg.js";
import { circleShape } from "../src/core/shape.js";
import { chain, scaling, translate, rotation, apply } from "../src/core/transform.js";
import { sampleBitmap } from "../src/core/style/bitmap.js";
import type { BitmapField } from "../src/core/style/bitmap.js";
import { vec2 } from "../src/core/vec2.js";

const bounds = { x: 0, y: 0, width: 200, height: 200 };

const layer = () => ({
  kind: "placements" as const,
  id: "dots",
  shape: circleShape(5),
  points: { id: "p", placements: [{ position: vec2(100, 100), rotation: 0, scale: 1 }] },
  visible: true,
});

describe("scene underlay", () => {
  const underlay: Underlay = {
    href: "blob:test-image",
    widthPx: 640,
    heightPx: 480,
    transform: chain(scaling(0.3125), translate(-100, -75), rotation(0.5), translate(100, 100)),
    opacity: 0.5,
  };

  it("renders an <image> with the transform matrix and px dimensions", () => {
    const svg = renderScene(scene(bounds, [layer()], underlay));
    expect(svg).toContain('<image href="blob:test-image"');
    expect(svg).toContain('width="640" height="480"');
    expect(svg).toContain('opacity="0.5"');
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toMatch(/transform="matrix\([\d.\- ]+\)"/);
  });

  it("draws the image BENEATH all layers", () => {
    const svg = renderScene(scene(bounds, [layer()], underlay));
    expect(svg.indexOf("<image")).toBeLessThan(svg.indexOf("<g data-layer"));
  });

  it("omits the image when no underlay is given", () => {
    const svg = renderScene(scene(bounds, [layer()]));
    expect(svg).not.toContain("<image");
  });
});

describe("centred bitmap transform (what you see is what is sampled)", () => {
  // 4×2 image scaled to 100mm wide (25mm/px → 50mm tall), centred at
  // (100,100), no rotation: pixel (0,0) maps to the top-left corner
  // (50,75); the image centre pixel maps to (100,100).
  const t = chain(scaling(25), translate(-50, -25), rotation(0), translate(100, 100));

  it("maps pixel space about the image centre", () => {
    const topLeft = apply(t, vec2(0, 0));
    expect(topLeft).toEqual({ x: 50, y: 75 });
    const centre = apply(t, vec2(2, 1));
    expect(centre).toEqual({ x: 100, y: 100 });
  });

  it("rotation spins sampling about the centre, not a corner", () => {
    const rot = chain(scaling(25), translate(-50, -25), rotation(Math.PI), translate(100, 100));
    // 4×2 image: pixels row-major; pixel (0,0)=red, (3,1)=white-ish pattern
    const pixels = new Uint8ClampedArray(4 * 2 * 4);
    // pixel (0,0) red
    pixels.set([255, 0, 0, 255], 0);
    // pixel (3,1) blue
    pixels.set([0, 0, 255, 255], 4 * (1 * 4 + 3));
    const field: BitmapField = { pixels, width: 4, height: 2, transform: rot };
    // after 180° rotation about the centre, the red corner pixel (top-left)
    // is found at the BOTTOM-RIGHT of the mm-space footprint
    expect(sampleBitmap(field, vec2(140, 115))).toMatchObject({ r: 255, g: 0, b: 0 });
    // and the blue pixel near the top-left
    expect(sampleBitmap(field, vec2(60, 85))).toMatchObject({ b: 255, r: 0 });
  });
});
