// PURE summary formatters for the control panel (§12.1 redesign): the bulky
// editors (loop editors, per-piece editors) collapse to one-line summaries,
// and these functions decide what that line says/shows. No DOM here — every
// function is a plain value→string mapping, unit-tested in tests/.

import type { LoopState } from "../core/style/loop.js";
import type { PieceColorState } from "../io/scene-file.js";

// CSS linear-gradient equivalent of a colour loop, for a swatch strip.
// Stops are sorted by percent; in wrap mode the cycle closes, so the first
// stop's colour is appended at 100% (matching the loop editor's ↩ row).
export const loopGradientCSS = (loop: LoopState<string>): string => {
  const sorted = [...loop.stops].sort((a, b) => a.percent - b.percent);
  if (sorted.length === 0) return "";
  const parts = sorted.map((s) => `${s.value} ${s.percent}%`);
  const last = sorted[sorted.length - 1]!;
  if (loop.mode === "wrap" && last.percent < 100) {
    parts.push(`${sorted[0]!.value} 100%`);
  } else if (sorted.length === 1) {
    parts.push(`${last.value} 100%`);
  }
  return `linear-gradient(to right, ${parts.join(", ")})`;
};

// "0.5–2" — the value range a number loop covers.
export const numberLoopRange = (loop: LoopState<number>): string => {
  if (loop.stops.length === 0) return "";
  const vals = loop.stops.map((s) => s.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
};

// One-line text for a property's loop: "4 stops · 40 pts · wrap", or "off"
// when the property isn't modulated.
export const loopSummaryText = (loop: LoopState<string | number>): string => {
  if (!loop.enabled) return "off";
  const stops = `${loop.stops.length} stop${loop.stops.length === 1 ? "" : "s"}`;
  return `${stops} · ${loop.loopLength} pts · ${loop.mode}`;
};

// One-line text for a whole property block, loop- or bitmap-sourced.
export const propertySummaryText = (
  source: "loop" | "bitmap",
  loop: LoopState<string | number>,
): string => (source === "bitmap" ? "bitmap image" : loopSummaryText(loop));

// Label + optional swatch background for a piece's colour cell.
export const pieceColorSummary = (
  color: PieceColorState,
): { label: string; css: string | null } => {
  switch (color.kind) {
    case "layer": return { label: "layer", css: null };
    case "bitmap": return { label: "bitmap", css: null };
    case "fixed": return { label: color.value, css: color.value };
    case "loop": return { label: "loop", css: loopGradientCSS(color.loop) };
  }
};
