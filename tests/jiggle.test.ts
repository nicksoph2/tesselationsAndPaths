// Jiggle (§8): deterministic seeded per-placement randomness, composition
// with inner drivers, clamping, position offsets through the renderer, and
// the save-format round-trip.

import { describe, expect, it } from "vitest";
import {
  jiggleRand, jiggleSym, jiggleNumber, jiggleColor,
} from "../src/core/style/jiggle.js";
import type { Driver, ModulationContext } from "../src/core/style/driver.js";
import { evaluateStyle } from "../src/core/style/driver.js";
import { parseHex, rgbToHsl } from "../src/core/style/color.js";
import type { Placement } from "../src/core/pointset.js";
import { renderScene, } from "../src/render/svg.js";
import { scene } from "../src/core/scene.js";
import { mergeLayer } from "../src/io/scene-file.js";

const place = (x = 0, y = 0): Placement => ({ position: { x, y }, rotation: 0, scale: 1 });
const ctx = (placements: Placement[] = [place()]): ModulationContext =>
  ({ placements, bounds: { x: 0, y: 0, width: 100, height: 100 } });

const constDriver = (v: number): Driver<number> => ({ kind: "fixed", evaluate: () => v });

describe("the deterministic random source", () => {
  it("is stable: same (seed, index, salt) → same value", () => {
    expect(jiggleRand(42, 7, 1)).toBe(jiggleRand(42, 7, 1));
    expect(jiggleSym(42, 7, 1)).toBe(jiggleSym(42, 7, 1));
  });

  it("varies with each argument independently", () => {
    expect(jiggleRand(42, 7, 1)).not.toBe(jiggleRand(43, 7, 1)); // seed
    expect(jiggleRand(42, 7, 1)).not.toBe(jiggleRand(42, 8, 1)); // index
    expect(jiggleRand(42, 7, 1)).not.toBe(jiggleRand(42, 7, 2)); // salt
  });

  it("stays in range and is roughly centred", () => {
    let sum = 0;
    for (let i = 0; i < 1000; i++) {
      const r = jiggleRand(5, i, 3);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
      sum += jiggleSym(5, i, 3);
    }
    expect(Math.abs(sum / 1000)).toBeLessThan(0.1); // symmetric around 0
  });
});

describe("jiggleNumber", () => {
  it("add mode stays within ± amount of the inner value", () => {
    const d = jiggleNumber(constDriver(10), 0, { seed: 1, amount: 2, salt: 1, mode: "add" });
    for (let i = 0; i < 50; i++) {
      const v = d.evaluate(place(), i, ctx());
      expect(v).toBeGreaterThanOrEqual(8);
      expect(v).toBeLessThanOrEqual(12);
    }
  });

  it("multiply mode scales the inner value by 1 ± amount", () => {
    const d = jiggleNumber(constDriver(10), 0, { seed: 1, amount: 0.5, salt: 1, mode: "multiply" });
    for (let i = 0; i < 50; i++) {
      const v = d.evaluate(place(), i, ctx());
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThanOrEqual(15);
    }
  });

  it("uses the base when there is no inner driver, and clamps", () => {
    const d = jiggleNumber(undefined, 0.95, { seed: 1, amount: 0.5, salt: 1, mode: "add", clamp: { min: 0, max: 1 } });
    for (let i = 0; i < 50; i++) {
      const v = d.evaluate(place(), i, ctx());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("amount 0 is the identity", () => {
    const d = jiggleNumber(constDriver(7), 0, { seed: 9, amount: 0, salt: 1, mode: "add" });
    expect(d.evaluate(place(), 3, ctx())).toBe(7);
  });
});

describe("jiggleColor", () => {
  it("amount 0 returns the inner colour unchanged", () => {
    const inner: Driver<string> = { kind: "fixed", evaluate: () => "#3b6ea5" };
    const d = jiggleColor(inner, "#000000", { seed: 1, amountDeg: 0, salt: 4 });
    expect(d.evaluate(place(), 0, ctx())).toBe("#3b6ea5");
  });

  it("rotates hue by at most ± amountDeg, keeping s/l", () => {
    const base = "#3b6ea5";
    const baseHsl = rgbToHsl(parseHex(base));
    const inner: Driver<string> = { kind: "fixed", evaluate: () => base };
    const d = jiggleColor(inner, "#000000", { seed: 1, amountDeg: 30, salt: 4 });
    for (let i = 0; i < 50; i++) {
      const hsl = rgbToHsl(parseHex(d.evaluate(place(), i, ctx())));
      const dh = Math.abs(((hsl.h - baseHsl.h + 540) % 360) - 180);
      expect(dh).toBeLessThanOrEqual(30 + 1); // 8-bit rounding tolerance
      expect(Math.abs(hsl.s - baseHsl.s)).toBeLessThan(0.03);
      expect(Math.abs(hsl.l - baseHsl.l)).toBeLessThan(0.03);
    }
  });

  it("is deterministic per seed and varies across placements", () => {
    const inner: Driver<string> = { kind: "fixed", evaluate: () => "#3b6ea5" };
    const d = jiggleColor(inner, "#000000", { seed: 1, amountDeg: 60, salt: 4 });
    expect(d.evaluate(place(), 0, ctx())).toBe(d.evaluate(place(), 0, ctx()));
    expect(d.evaluate(place(), 0, ctx())).not.toBe(d.evaluate(place(), 1, ctx()));
  });
});

describe("position offsets through the seam", () => {
  it("evaluateStyle surfaces offsetX/offsetY", () => {
    const ev = evaluateStyle(
      { offsetX: { driver: constDriver(3) }, offsetY: { driver: constDriver(-2) } },
      place(), 0, ctx(),
    );
    expect(ev.offsetX).toBe(3);
    expect(ev.offsetY).toBe(-2);
  });

  it("the renderer moves the placed shape by the offset", () => {
    const shape = {
      id: "s", name: "s", anchor: { x: 0, y: 0 }, source: "builtin" as const,
      paths: [{ id: "p", start: { x: 0, y: 0 }, segments: [{ kind: "line" as const, to: { x: 1, y: 0 } }], closed: false }],
    };
    const layer = {
      kind: "placements" as const, id: "l", shape,
      points: { id: "ps", placements: [place(10, 10)] },
      layerStyle: { offsetX: { driver: constDriver(5) }, offsetY: { driver: constDriver(7) } },
      visible: true,
    };
    const svg = renderScene(scene({ x: 0, y: 0, width: 100, height: 100 }, [layer]));
    expect(svg).toContain("M 15 17"); // 10+5, 10+7
  });
});

describe("save format", () => {
  it("round-trips jiggle state and defaults to off", () => {
    const merged = mergeLayer({ jiggle: { seed: 99, position: 3, colour: 45 } });
    expect(merged.jiggle).toEqual({ seed: 99, position: 3, size: 0, colour: 45, opacity: 0 });
    const plain = mergeLayer({});
    expect(plain.jiggle).toEqual({ seed: 1, position: 0, size: 0, colour: 0, opacity: 0 });
  });
});
