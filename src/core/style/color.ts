// Colour values and interpolation. Colours are hex strings ("#rrggbb") at the
// edges, HSL internally so gradients sweep through hue (red→blue passes
// through purple, not grey). Pure functions, no DOM. See ARCHITECTURE.md §8.

export type Color = string; // "#rrggbb"

export type RGB = { r: number; g: number; b: number }; // 0–255
export type HSL = { h: number; s: number; l: number }; // h 0–360, s/l 0–1

export const parseHex = (hex: Color): RGB => {
  let s = hex.trim().replace(/^#/, "");
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(s)) throw new Error(`parseHex: bad colour "${hex}"`);
  return {
    r: parseInt(s.slice(0, 2), 16),
    g: parseInt(s.slice(2, 4), 16),
    b: parseInt(s.slice(4, 6), 16),
  };
};

export const toHex = ({ r, g, b }: RGB): Color => {
  const c = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
};

export const rgbToHsl = ({ r, g, b }: RGB): HSL => {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0));
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
};

export const hslToRgb = ({ h, s, l }: HSL): RGB => {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = l * 255;
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return {
    r: channel(hn + 1 / 3) * 255,
    g: channel(hn) * 255,
    b: channel(hn - 1 / 3) * 255,
  };
};

// Interpolate hue along the SHORTEST arc around the colour wheel.
const lerpHue = (a: number, b: number, t: number): number => {
  let d = ((b - a + 540) % 360) - 180; // signed shortest difference in (-180, 180]
  return (a + d * t + 360) % 360;
};

// Hue-sweep interpolation between two hex colours, t ∈ [0,1].
export const lerpColor = (a: Color, b: Color, t: number): Color => {
  const ha = rgbToHsl(parseHex(a));
  const hb = rgbToHsl(parseHex(b));
  // Greys have no meaningful hue — borrow the other stop's hue so the sweep
  // doesn't spin through arbitrary colours.
  const hueA = ha.s === 0 ? hb.h : ha.h;
  const hueB = hb.s === 0 ? ha.h : hb.h;
  return toHex(hslToRgb({
    h: lerpHue(hueA, hueB, t),
    s: ha.s + (hb.s - ha.s) * t,
    l: ha.l + (hb.l - ha.l) * t,
  }));
};

export const lerpNumber = (a: number, b: number, t: number): number => a + (b - a) * t;
