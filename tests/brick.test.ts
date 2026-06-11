// Brick / offset tessellation (§5.2): lattice geometry (row spacing, column
// spacing, alternate-row offset), edge modes, registration, save format.

import { describe, expect, it } from "vitest";
import { brickTessellation } from "../src/core/placement/tessellation/brick.js";
import { placementRegistry } from "../src/core/placement/strategy.js";
import type { SceneContext } from "../src/core/placement/strategy.js";
import { newLayerState, parseScene, serializeScene, mergeLayer } from "../src/io/scene-file.js";

const ctx = (): SceneContext => ({ bounds: { x: 0, y: 0, width: 100, height: 100 }, paths: {} });
const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const params = { ...brickTessellation.defaultParams, cellWidth: 16, cellHeight: 8, rowOffset: 0.5 };

const rows = (ps: readonly { position: { x: number; y: number } }[]) => {
  const ys = [...new Set(ps.map((p) => p.position.y))].sort((a, b) => a - b);
  return ys.map((y) => ({
    y,
    xs: ps.filter((p) => p.position.y === y).map((p) => p.position.x).sort((a, b) => a - b),
  }));
};

describe("brick tessellation", () => {
  it("is registered", () => {
    expect(placementRegistry.get("tess-brick")).toBeDefined();
  });

  it("rows are cellHeight apart; columns cellWidth apart within a row", () => {
    const ps = brickTessellation.generate(params, ctx()).placements;
    const rs = rows(ps);
    expect(rs.length).toBeGreaterThan(2);
    for (let i = 1; i < rs.length; i++) expect(close(rs[i]!.y - rs[i - 1]!.y, 8)).toBe(true);
    for (const r of rs) {
      for (let i = 1; i < r.xs.length; i++) expect(close(r.xs[i]! - r.xs[i - 1]!, 16)).toBe(true);
    }
  });

  it("adjacent rows shift by rowOffset·cellWidth (default ½ — classic brick)", () => {
    const ps = brickTessellation.generate({ ...params, edgeMode: "include-partial" }, ctx()).placements;
    const rs = rows(ps);
    for (let i = 1; i < rs.length; i++) {
      const dx = ((rs[i]!.xs[0]! - rs[i - 1]!.xs[0]!) % 16 + 16) % 16;
      expect(close(dx, 8)).toBe(true); // half a cell, either direction
    }
  });

  it("supports other offset fractions (⅓-bond)", () => {
    const ps = brickTessellation
      .generate({ ...params, rowOffset: 1 / 3, edgeMode: "include-partial" }, ctx())
      .placements;
    const rs = rows(ps);
    for (let i = 1; i < rs.length; i++) {
      const dx = ((rs[i]!.xs[0]! - rs[i - 1]!.xs[0]!) % 16 + 16) % 16;
      // even→odd rows shift by +16/3; odd→even shift back
      expect(close(dx, 16 / 3) || close(dx, 16 - 16 / 3)).toBe(true);
    }
  });

  it("rowOffset 0 degenerates to an aligned grid", () => {
    const ps = brickTessellation
      .generate({ ...params, rowOffset: 0, edgeMode: "include-partial" }, ctx())
      .placements;
    const rs = rows(ps);
    for (let i = 1; i < rs.length; i++) {
      expect(close(((rs[i]!.xs[0]! - rs[i - 1]!.xs[0]!) % 16 + 16) % 16, 0)).toBe(true);
    }
  });

  it("edge handling: include-partial keeps more cells; exclude keeps centres inside", () => {
    const inc = brickTessellation.generate({ ...params, edgeMode: "include-partial" }, ctx());
    const exc = brickTessellation.generate({ ...params, edgeMode: "exclude-partial" }, ctx());
    expect(inc.placements.length).toBeGreaterThan(exc.placements.length);
    const b = ctx().bounds;
    for (const p of exc.placements) {
      expect(p.position.x).toBeGreaterThanOrEqual(b.x);
      expect(p.position.x).toBeLessThanOrEqual(b.x + b.width);
      expect(p.position.y).toBeGreaterThanOrEqual(b.y);
      expect(p.position.y).toBeLessThanOrEqual(b.y + b.height);
    }
  });

  it("clip/trim modes keep a generous ring of candidates for the geometric step", () => {
    const clip = brickTessellation.generate({ ...params, edgeMode: "clip" }, ctx());
    const inc = brickTessellation.generate({ ...params, edgeMode: "include-partial" }, ctx());
    expect(clip.placements.length).toBeGreaterThanOrEqual(inc.placements.length);
  });

  it("passes rotation and scale through to every placement", () => {
    const ps = brickTessellation.generate({ ...params, rotation: 0.9, scale: 1.4 }, ctx()).placements;
    expect(ps.every((p) => p.rotation === 0.9 && p.scale === 1.4)).toBe(true);
  });
});

describe("save format carries the brick mode", () => {
  it("round-trips a brick layer", () => {
    const l = newLayerState("Bricks", "tess-brick");
    l.brick.cellWidth = 20;
    l.brick.rowOffset = 0.25;
    l.brick.edgeMode = "clip";
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id, layers: [l],
    };
    const out = parseScene(serializeScene(doc));
    expect(out.layers[0]).toEqual(l);
  });

  it("old saves without a brick block still load (defaults fill in)", () => {
    const merged = mergeLayer({ name: "Old", mode: "tess-square" });
    expect(merged.brick).toEqual(brickTessellation.defaultParams);
  });
});
