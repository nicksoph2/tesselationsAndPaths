// Bitmap driver: a moveable, resizable bitmap placed in the scene acts as a
// colouring/modulation guide. For each placement (or line piece) the driver
// samples the image at that position in mm-space — the pixel colour drives
// `fill`/`stroke`, or a derived scalar (brightness/alpha) drives width, size,
// or opacity. The bitmap is a plain RGBA buffer + transform, so sampling stays
// in the pure core (image LOADING happens in the UI layer). ARCHITECTURE.md §8.

import type { Vec2 } from "../vec2.js";
import type { Transform } from "../transform.js";
import { apply, invert } from "../transform.js";
import type { Driver } from "./driver.js";
import { driverRegistry } from "./driver.js";
import type { Color } from "./color.js";
import { toHex } from "./color.js";

export type BitmapField = {
  readonly pixels: Uint8ClampedArray; // RGBA, row-major — pure data, no DOM
  readonly width: number;             // px
  readonly height: number;            // px
  readonly transform: Transform;      // pixel-space → mm-space (position/scale/rotation)
};

export type RGBA = { r: number; g: number; b: number; a: number };

// Sample the pixel under a mm-space position; undefined when outside the image.
export const sampleBitmap = (field: BitmapField, pos: Vec2): RGBA | undefined => {
  const p = apply(invert(field.transform), pos); // mm → pixel space
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  if (x < 0 || y < 0 || x >= field.width || y >= field.height) return undefined;
  const i = 4 * (y * field.width + x);
  return {
    r: field.pixels[i]!,
    g: field.pixels[i + 1]!,
    b: field.pixels[i + 2]!,
    a: field.pixels[i + 3]!,
  };
};

// Perceived brightness, 0..1 (Rec. 709 luma).
export const brightness = (px: RGBA): number =>
  (0.2126 * px.r + 0.7152 * px.g + 0.0722 * px.b) / 255;

// Colour driver: the sampled pixel's colour; `fallback` outside the image.
export const bitmapColor = (field: BitmapField, fallback: Color): Driver<Color> => ({
  kind: "bitmap",
  evaluate: (placement) => {
    const px = sampleBitmap(field, placement.position);
    return px ? toHex(px) : fallback;
  },
});

export type BitmapScalarOptions = {
  channel?: "brightness" | "alpha"; // default brightness
  min: number;                      // value at channel = 0
  max: number;                      // value at channel = 1
  fallback?: number;                // outside the image (default min)
};

// Scalar driver: a derived 0..1 channel mapped onto [min, max] — drives
// scale, stroke width, or opacity.
export const bitmapScalar = (field: BitmapField, opts: BitmapScalarOptions): Driver<number> => ({
  kind: "bitmap",
  evaluate: (placement) => {
    const px = sampleBitmap(field, placement.position);
    if (!px) return opts.fallback ?? opts.min;
    const v = opts.channel === "alpha" ? px.a / 255 : brightness(px);
    return opts.min + (opts.max - opts.min) * v;
  },
});

driverRegistry.register({ kind: "bitmap", label: "Bitmap guide" });
