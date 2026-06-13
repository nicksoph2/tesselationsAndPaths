// The panel's one-line summaries (§12.1 redesign): pure formatters that
// stand in for the bulky loop / piece editors when collapsed.

import { describe, it, expect } from "vitest";
import {
  loopGradientCSS, numberLoopRange, loopSummaryText, propertySummaryText,
  pieceColorSummary,
} from "../src/ui/summaries.js";
import type { LoopState } from "../src/core/style/loop.js";

const colorLoop = (over: Partial<LoopState<string>> = {}): LoopState<string> => ({
  enabled: true,
  loopLength: 40,
  stops: [
    { percent: 0, value: "#ff0000" },
    { percent: 50, value: "#0000ff" },
  ],
  mode: "wrap",
  easing: "linear",
  ...over,
});

describe("loopGradientCSS", () => {
  it("orders stops by percent and closes the cycle in wrap mode", () => {
    const css = loopGradientCSS(
      colorLoop({ stops: [{ percent: 50, value: "#0000ff" }, { percent: 0, value: "#ff0000" }] }),
    );
    expect(css).toBe(
      "linear-gradient(to right, #ff0000 0%, #0000ff 50%, #ff0000 100%)",
    );
  });

  it("does not append the wrap stop in hold/bounce modes", () => {
    const css = loopGradientCSS(colorLoop({ mode: "hold" }));
    expect(css).toBe("linear-gradient(to right, #ff0000 0%, #0000ff 50%)");
  });

  it("does not double a stop already at 100%", () => {
    const css = loopGradientCSS(
      colorLoop({ stops: [{ percent: 0, value: "#ff0000" }, { percent: 100, value: "#0000ff" }] }),
    );
    expect(css).toBe("linear-gradient(to right, #ff0000 0%, #0000ff 100%)");
  });

  it("renders a single stop as a flat strip", () => {
    const css = loopGradientCSS(
      colorLoop({ mode: "hold", stops: [{ percent: 0, value: "#00ff00" }] }),
    );
    expect(css).toBe("linear-gradient(to right, #00ff00 0%, #00ff00 100%)");
  });

  it("returns empty for no stops", () => {
    expect(loopGradientCSS(colorLoop({ stops: [] }))).toBe("");
  });
});

describe("numberLoopRange", () => {
  const numLoop = (vals: number[]): LoopState<number> => ({
    enabled: true,
    loopLength: 10,
    stops: vals.map((value, i) => ({ percent: i * 10, value })),
    mode: "wrap",
    easing: "linear",
  });

  it("formats min–max across stops", () => {
    expect(numberLoopRange(numLoop([2, 0.5, 1]))).toBe("0.5–2");
  });

  it("collapses equal values to one number", () => {
    expect(numberLoopRange(numLoop([1, 1]))).toBe("1");
  });

  it("is empty with no stops", () => {
    expect(numberLoopRange(numLoop([]))).toBe("");
  });
});

describe("loopSummaryText / propertySummaryText", () => {
  it("summarises an enabled loop", () => {
    expect(loopSummaryText(colorLoop())).toBe("2 stops · 40 pts · wrap");
  });

  it("uses the singular for one stop", () => {
    expect(loopSummaryText(colorLoop({ stops: [{ percent: 0, value: "#fff" }] })))
      .toBe("1 stop · 40 pts · wrap");
  });

  it("says off when not modulated", () => {
    expect(loopSummaryText(colorLoop({ enabled: false }))).toBe("off");
  });

  it("bitmap source wins over the loop", () => {
    expect(propertySummaryText("bitmap", colorLoop())).toBe("bitmap image");
    expect(propertySummaryText("loop", colorLoop())).toBe("2 stops · 40 pts · wrap");
  });
});

describe("pieceColorSummary", () => {
  it("layer / bitmap are labels without swatch", () => {
    expect(pieceColorSummary({ kind: "layer" })).toEqual({ label: "layer", css: null });
    expect(pieceColorSummary({ kind: "bitmap" })).toEqual({ label: "bitmap", css: null });
  });

  it("fixed shows the colour itself", () => {
    expect(pieceColorSummary({ kind: "fixed", value: "#123456" }))
      .toEqual({ label: "#123456", css: "#123456" });
  });

  it("loop shows its gradient", () => {
    const sum = pieceColorSummary({ kind: "loop", loop: colorLoop() });
    expect(sum.label).toBe("loop");
    expect(sum.css).toBe(
      "linear-gradient(to right, #ff0000 0%, #0000ff 50%, #ff0000 100%)",
    );
  });
});
