import { describe, it, expect } from "vitest";
import { parseHex, toHex, rgbToHsl, hslToRgb, lerpColor } from "../src/core/style/color.js";

describe("hex parsing and formatting", () => {
  it("round-trips 6-digit hex", () => {
    for (const hex of ["#000000", "#ffffff", "#3b6ea5", "#e0529c", "#00ff7f"]) {
      expect(toHex(parseHex(hex))).toBe(hex);
    }
  });

  it("expands 3-digit shorthand", () => {
    expect(parseHex("#f00")).toEqual({ r: 255, g: 0, b: 0 });
    expect(parseHex("#abc")).toEqual({ r: 170, g: 187, b: 204 });
  });

  it("rejects malformed input", () => {
    expect(() => parseHex("#12345")).toThrow();
    expect(() => parseHex("red")).toThrow();
  });
});

describe("RGB <-> HSL", () => {
  it("round-trips through HSL", () => {
    for (const hex of ["#3b6ea5", "#e0529c", "#123456", "#fedcba"]) {
      const rgb = parseHex(hex);
      expect(toHex(hslToRgb(rgbToHsl(rgb)))).toBe(hex);
    }
  });

  it("knows the primary hues", () => {
    expect(rgbToHsl(parseHex("#ff0000")).h).toBeCloseTo(0, 5);
    expect(rgbToHsl(parseHex("#00ff00")).h).toBeCloseTo(120, 5);
    expect(rgbToHsl(parseHex("#0000ff")).h).toBeCloseTo(240, 5);
  });

  it("greys have zero saturation", () => {
    expect(rgbToHsl(parseHex("#808080")).s).toBe(0);
  });
});

describe("lerpColor (hue sweep)", () => {
  it("returns the endpoints at t=0 and t=1", () => {
    expect(lerpColor("#3b6ea5", "#e0529c", 0)).toBe("#3b6ea5");
    expect(lerpColor("#3b6ea5", "#e0529c", 1)).toBe("#e0529c");
  });

  it("red->blue passes through purple/magenta (shortest hue arc)", () => {
    const mid = rgbToHsl(parseHex(lerpColor("#ff0000", "#0000ff", 0.5)));
    // shortest arc from 0° to 240° goes backwards through 300° (magenta),
    // not forwards through 120° (green)
    expect(mid.h).toBeGreaterThan(270);
    expect(mid.h).toBeLessThan(330);
  });

  it("red->yellow stays on the short forward arc (through orange)", () => {
    const mid = rgbToHsl(parseHex(lerpColor("#ff0000", "#ffff00", 0.5)));
    expect(mid.h).toBeCloseTo(30, 0); // orange
  });

  it("grey endpoints borrow the other stop's hue (no rainbow detour)", () => {
    const quarter = rgbToHsl(parseHex(lerpColor("#808080", "#ff0000", 0.25)));
    const half = rgbToHsl(parseHex(lerpColor("#808080", "#ff0000", 0.5)));
    expect(quarter.h).toBeCloseTo(0, 0); // already red-hued, just less saturated
    expect(half.h).toBeCloseTo(0, 0);
  });
});
