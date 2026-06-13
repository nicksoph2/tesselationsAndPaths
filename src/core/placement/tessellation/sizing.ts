// Grid sizing (§5.2): a tessellation's cell can be given directly in mm
// ("cell") or derived from a repetition COUNT and the canvas bounds
// ("count") — n columns/rows of cells fitted to the drawing area, so the
// whole grid (and, with fit-to-grid, the shapes on it) resizes with the
// canvas. Each tessellation exposes ONE effective-cell function used by its
// generate() AND by the UI's fit-to-grid / piece-offset math, so they can
// never disagree.

export type GridSizing = "cell" | "count";

// Shared select options for tessellation schemas.
export const SIZING_OPTIONS: ReadonlyArray<readonly [GridSizing, string]> = [
  ["cell", "Cell size (mm)"],
  ["count", "Repetitions — fit to canvas"],
];

// A whole number of repetitions ≥ 1.
export const reps = (n: number): number => Math.max(1, Math.floor(n));

// Shared visibleWhen predicate (§6): show a control only in one sizing mode,
// so the panel never renders the OTHER mode's inert sliders (§12.1(b)).
export const whenSizing =
  (mode: GridSizing) =>
  (p: Record<string, unknown>): boolean =>
    p.sizing === mode;
