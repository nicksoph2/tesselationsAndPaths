// Count-based grid sizing (§5.2): repetitions by column/row derive the cell
// from the canvas bounds, so grids (and fitted shapes) resize with the
// canvas. The effective-cell functions are the single source of truth.

import { describe, expect, it } from "vitest";
import { squareTessellation, effectiveSquareCell } from "../src/core/placement/tessellation/square.js";
import { brickTessellation, effectiveBrickCell } from "../src/core/placement/tessellation/brick.js";
import { triangleTessellation, effectiveTriangleSide } from "../src/core/placement/tessellation/triangular.js";
import { hexTessellation, effectiveHexSide } from "../src/core/placement/tessellation/hex.js";
import type { SceneContext } from "../src/core/placement/strategy.js";
import type { Rect } from "../src/core/scene.js";
import { newLayerState, parseScene, serializeScene, mergeLayer } from "../src/io/scene-file.js";

const bounds: Rect = { x: 0, y: 0, width: 200, height: 100 };
const ctx = (): SceneContext => ({ bounds, paths: {} });
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

describe("effective cell derivation", () => {
  it("square: count divides the canvas; cell mode passes mm through", () => {
    const p = { ...squareTessellation.defaultParams, sizing: "count" as const, columns: 8, rows: 5 };
    expect(effectiveSquareCell(p, bounds)).toEqual({ w: 25, h: 20 });
    expect(effectiveSquareCell({ ...p, sizing: "cell" }, bounds))
      .toEqual({ w: p.cellWidth, h: p.cellHeight });
  });

  it("clamps counts to whole numbers ≥ 1", () => {
    const p = { ...squareTessellation.defaultParams, sizing: "count" as const, columns: 0, rows: 2.9 };
    expect(effectiveSquareCell(p, bounds)).toEqual({ w: 200, h: 50 });
  });

  it("triangle: `columns` side-lengths across the width", () => {
    const p = { ...triangleTessellation.defaultParams, sizing: "count" as const, columns: 10 };
    expect(close(effectiveTriangleSide(p, bounds), 20)).toBe(true);
  });

  it("hex: `columns` hexagons across the width (column spacing √3·side)", () => {
    const p = { ...hexTessellation.defaultParams, sizing: "count" as const, columns: 10 };
    const side = effectiveHexSide(p, bounds);
    expect(close(Math.sqrt(3) * side * 10, bounds.width)).toBe(true);
  });

  it("the cell shrinks when counts grow and grows with the canvas — auto-resize", () => {
    const p = { ...brickTessellation.defaultParams, sizing: "count" as const, columns: 10, rows: 10 };
    const small = effectiveBrickCell(p, bounds);
    const more = effectiveBrickCell({ ...p, columns: 20 }, bounds);
    const bigger = effectiveBrickCell(p, { ...bounds, width: 400 });
    expect(more.w).toBeLessThan(small.w);
    expect(close(bigger.w, 2 * small.w)).toBe(true);
  });
});

describe("count sizing drives the lattice", () => {
  it("square 8×5 with exclude-partial yields exactly 40 placements", () => {
    const ps = squareTessellation.generate(
      { ...squareTessellation.defaultParams, sizing: "count", columns: 8, rows: 5 },
      ctx(),
    ).placements;
    expect(ps).toHaveLength(40);
    const xs = [...new Set(ps.map((p) => p.position.x))].sort((a, b) => a - b);
    expect(xs).toHaveLength(8);
    expect(close(xs[0]!, 12.5)).toBe(true);            // first column centred in its cell
    expect(close(xs[1]! - xs[0]!, 25)).toBe(true);     // spacing = width / columns
  });

  it("brick: row spacing height/rows, column spacing width/columns", () => {
    const ps = brickTessellation.generate(
      { ...brickTessellation.defaultParams, sizing: "count", columns: 10, rows: 4 },
      ctx(),
    ).placements;
    const ys = [...new Set(ps.map((p) => p.position.y))].sort((a, b) => a - b);
    expect(ys).toHaveLength(4);
    for (let i = 1; i < ys.length; i++) expect(close(ys[i]! - ys[i - 1]!, 25)).toBe(true);
    const row = ps.filter((p) => p.position.y === ys[0]).sort((a, b) => a.position.x - b.position.x);
    for (let i = 1; i < row.length; i++) {
      expect(close(row[i]!.position.x - row[i - 1]!.position.x, 20)).toBe(true);
    }
  });

  it("triangle: derived side flows into cell positions", () => {
    const ps = triangleTessellation.generate(
      { ...triangleTessellation.defaultParams, sizing: "count", columns: 10 },
      ctx(),
    ).placements;
    // cells sharing a y are one orientation of one band → spaced a full side
    const ys = [...new Set(ps.map((p) => p.position.y))].sort((a, b) => a - b);
    const row = ps.filter((p) => p.position.y === ys[0]).sort((a, b) => a.position.x - b.position.x);
    expect(close(row[1]!.position.x - row[0]!.position.x, 20)).toBe(true); // side = 200/10
  });

  it("hex: column spacing equals width / columns", () => {
    const ps = hexTessellation.generate(
      { ...hexTessellation.defaultParams, sizing: "count", columns: 10 },
      ctx(),
    ).placements;
    const ys = [...new Set(ps.map((p) => p.position.y))].sort((a, b) => a - b);
    const row = ps.filter((p) => p.position.y === ys[0]).sort((a, b) => a.position.x - b.position.x);
    expect(close(row[1]!.position.x - row[0]!.position.x, 20)).toBe(true);
  });
});

describe("save format", () => {
  it("round-trips count sizing on every grid", () => {
    const l = newLayerState("Grid", "tess-square");
    l.tess.sizing = "count";
    l.tess.columns = 7;
    l.tess.rows = 3;
    l.hex.sizing = "count";
    l.hex.columns = 12;
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id, layers: [l],
    };
    const out = parseScene(serializeScene(doc));
    expect(out.layers[0]).toEqual(l);
  });

  it("old saves without sizing fields default to cell sizing", () => {
    const merged = mergeLayer({ mode: "tess-square", tess: { cellWidth: 9, cellHeight: 9 } });
    expect(merged.tess.sizing).toBe("cell");
    expect(merged.tess.columns).toBe(10);
    expect(merged.tess.cellWidth).toBe(9);
  });
});
