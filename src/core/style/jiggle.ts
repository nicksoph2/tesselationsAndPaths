// Jiggle: per-placement random variation of a property — position, colour,
// size, opacity — by a bounded amount. See ARCHITECTURE.md §8.
//
// Two design rules:
//
// 1. DETERMINISTIC. The randomness is a pure hash of (seed, placement index,
//    salt), not Math.random(): the same scene renders identically every time,
//    saves/loads reproduce exactly, and the preview equals the export. A new
//    variation = a new seed ("re-roll"), which is itself saved.
//
// 2. COMPOSABLE. A jiggle is a WRAPPER around whatever driver already feeds
//    the property (loop, bitmap, fixed — or none): it evaluates the inner
//    driver, then perturbs the result. So a bitmap-coloured grid can still
//    have its hues jiggled, a size loop can still be jiggled per cell, etc.

import type { Driver } from "./driver.js";
import { driverRegistry } from "./driver.js";
import type { Color } from "./color.js";
import { parseHex, toHex, rgbToHsl, hslToRgb } from "./color.js";

// --- the deterministic random source ---

// Stable hash of (seed, index, salt) → [0, 1). Each property uses its own
// salt so e.g. x-offset and y-offset of the same placement are independent.
export const jiggleRand = (seed: number, i: number, salt: number): number => {
  let h = (Math.imul(seed | 0, 0x9e3779b9) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

// Symmetric variant → [-1, 1).
export const jiggleSym = (seed: number, i: number, salt: number): number =>
  jiggleRand(seed, i, salt) * 2 - 1;

// Conventional salts, one per jiggled property.
export const JIGGLE_SALT = { x: 1, y: 2, size: 3, colour: 4, opacity: 5, width: 6 } as const;

// --- drivers ---

export type JiggleNumberParams = {
  seed: number;
  amount: number;          // "add": ± amount (absolute) · "multiply": ± amount (fraction)
  salt: number;
  mode: "add" | "multiply";
  clamp?: { min: number; max: number };
};

// Perturb a numeric property. `base` is used when there is no inner driver
// (e.g. scale defaults to 1, an offset to 0).
export const jiggleNumber = (
  inner: Driver<number> | undefined,
  base: number,
  params: JiggleNumberParams,
): Driver<number> => ({
  kind: "jiggle",
  evaluate(placement, i, ctx) {
    const v = inner ? inner.evaluate(placement, i, ctx) : base;
    const r = jiggleSym(params.seed, i, params.salt);
    let out = params.mode === "add" ? v + r * params.amount : v * (1 + r * params.amount);
    if (params.clamp) out = Math.min(params.clamp.max, Math.max(params.clamp.min, out));
    return out;
  },
});

export type JiggleColorParams = {
  seed: number;
  amountDeg: number; // hue rotation, ± degrees
  salt: number;
};

// Perturb a colour by rotating its hue ± amountDeg around the wheel
// (saturation/lightness untouched, so the palette stays recognisably itself).
export const jiggleColor = (
  inner: Driver<Color> | undefined,
  base: Color,
  params: JiggleColorParams,
): Driver<Color> => ({
  kind: "jiggle",
  evaluate(placement, i, ctx) {
    const v = inner ? inner.evaluate(placement, i, ctx) : base;
    if (params.amountDeg === 0) return v;
    const hsl = rgbToHsl(parseHex(v));
    const shifted = { ...hsl, h: hsl.h + jiggleSym(params.seed, i, params.salt) * params.amountDeg };
    return toHex(hslToRgb(shifted));
  },
});

driverRegistry.register({ kind: "jiggle", label: "Jiggle (seeded random)" });
