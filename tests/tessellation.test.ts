// Triangle & hexagon tessellations (§5.2) and the regular polygon shapes
// that tile them: lattice geometry, up/down alternation, edge handling, and
// the exact-tiling size relations.

import { describe, expect, it } from "vitest";
import { triangleTessellation } from "../src/core/placement/tessellation/triangular.js";
import { hexTessellation } from "../src/core/placement/tessellation/hex.js";
import type { SceneContext } from "../src/core/placement/strategy.js";
import { placementRegistry } from "../src/core/placement/strategy.js";
import { polygonShape, triangleShape, hexagonShape } from "../src/core/shape.js";
import type { Vec2 } from "../src/core/vec2.js";

const ctx = (): SceneContext => ({ bounds: { x: 0, y: 0, width: 100, height: 100 }, paths: {} });
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

// All vertices of a single-subpath polygon shape (line segments + start).
const vertices = (paths: ReturnType<typeof triangleShape>["paths"]): Vec2[] => {
  const p = paths[0]!;
  return [p.start, ...p.segments.map((s) => (s.kind === "line" ? s.to : p.start))];
};

describe("regular polygon shapes", () => {
  it("puts every vertex on the circumcircle", () => {
    for (const n of [3, 4, 6]) {
      const sh = polygonShape(n, 10);
      const vs = vertices(sh.paths);
      expect(vs).toHaveLength(n);
      for (const v of vs) expect(close(Math.hypot(v.x, v.y), 10)).toBe(true);
    }
  });

  it("triangle with circumradius s/√3 has side s (exact tiling size)", () => {
    const s = 14;
    const vs = vertices(triangleShape(s / Math.sqrt(3)).paths);
    const side = Math.hypot(vs[1]!.x - vs[0]!.x, vs[1]!.y - vs[0]!.y);
    expect(close(side, s, 1e-9)).toBe(true);
  });

  it("triangle points up (apex above centroid) and hexagon is pointy-top", () => {
    const tri = vertices(triangleShape(5).paths);
    expect(tri[0]!.y).toBeLessThan(0); // apex at -y (up on screen)
    const hex = vertices(hexagonShape(5).paths);
    expect(close(hex[0]!.x, 0)).toBe(true); // a vertex straight up
    expect(hex[0]!.y).toBeLessThan(0);
  });

  it("both tessellations are registered", () => {
    expect(placementRegistry.get("tess-triangle")).toBeDefined();
    expect(placementRegistry.get("tess-hex")).toBeDefined();
  });
});

describe("triangle tessellation", () => {
  const params = { ...triangleTessellation.defaultParams, side: 14 };
  const s = 14;
  const h = (s * Math.sqrt(3)) / 2;

  it("alternates up/down cells: neighbours in a row differ by π", () => {
    const ps = triangleTessellation.generate(params, ctx()).placements;
    expect(ps.length).toBeGreaterThan(0);
    // group by row (two centroid heights per row band)
    const ups = ps.filter((p) => p.rotation === 0);
    const downs = ps.filter((p) => close(p.rotation, Math.PI));
    expect(ups.length).toBeGreaterThan(0);
    expect(downs.length).toBeGreaterThan(0);
    expect(ups.length + downs.length).toBe(ps.length);
    // an up cell has a down neighbour s/2 away in x, with centroid h/3 higher on screen? (down centroid is h/3 above up's within the same band)
    const up = ups[Math.floor(ups.length / 2)]!;
    const neighbour = downs.find(
      (d) => close(Math.abs(d.position.x - up.position.x), s / 2, 1e-6) &&
             close(up.position.y - d.position.y, h / 3, 1e-6),
    );
    expect(neighbour).toBeDefined();
  });

  it("up and down centroids sit at 2h/3 and h/3 within their row band", () => {
    const ps = triangleTessellation.generate(params, ctx()).placements;
    for (const p of ps) {
      const within = ((p.position.y % h) + h) % h;
      const expected = p.rotation === 0 ? (2 * h) / 3 : h / 3;
      expect(close(within, expected, 1e-6)).toBe(true);
    }
  });

  it("alternate=false keeps every cell the same way up", () => {
    const ps = triangleTessellation
      .generate({ ...params, alternate: false, rotation: 0.5 }, ctx())
      .placements;
    expect(ps.every((p) => close(p.rotation, 0.5))).toBe(true);
  });

  it("edge handling: include-partial keeps more cells than exclude-partial", () => {
    const inc = triangleTessellation.generate({ ...params, edgeMode: "include-partial" }, ctx());
    const exc = triangleTessellation.generate({ ...params, edgeMode: "exclude-partial" }, ctx());
    expect(inc.placements.length).toBeGreaterThan(exc.placements.length);
    const b = ctx().bounds;
    for (const p of exc.placements) {
      expect(p.position.x).toBeGreaterThanOrEqual(b.x);
      expect(p.position.x).toBeLessThanOrEqual(b.x + b.width);
      expect(p.position.y).toBeGreaterThanOrEqual(b.y);
      expect(p.position.y).toBeLessThanOrEqual(b.y + b.height);
    }
  });
});

describe("hexagon tessellation", () => {
  const params = { ...hexTessellation.defaultParams, side: 8 };
  const colW = Math.sqrt(3) * 8;
  const rowH = 1.5 * 8;

  it("rows are 1.5·side apart; columns √3·side apart", () => {
    const ps = hexTessellation.generate(params, ctx()).placements;
    const ys = [...new Set(ps.map((p) => p.position.y))].sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThan(2);
    for (let i = 1; i < ys.length; i++) expect(close(ys[i]! - ys[i - 1]!, rowH, 1e-6)).toBe(true);
    const row = ps.filter((p) => p.position.y === ys[0]).sort((a, b) => a.position.x - b.position.x);
    for (let i = 1; i < row.length; i++) {
      expect(close(row[i]!.position.x - row[i - 1]!.position.x, colW, 1e-6)).toBe(true);
    }
  });

  it("adjacent rows are offset by half a column (honeycomb)", () => {
    const ps = hexTessellation.generate({ ...params, edgeMode: "include-partial" }, ctx()).placements;
    const ys = [...new Set(ps.map((p) => p.position.y))].sort((a, b) => a - b);
    const xAt = (y: number) => ps.filter((p) => p.position.y === y).map((p) => p.position.x).sort((a, b) => a - b)[0]!;
    const dx = Math.abs(xAt(ys[1]!) - xAt(ys[0]!));
    expect(close(dx % colW, colW / 2, 1e-6) || close(dx % colW, 0.5 * colW, 1e-6)).toBe(true);
  });

  it("passes rotation and scale through to every placement", () => {
    const ps = hexTessellation.generate({ ...params, rotation: 1.2, scale: 0.7 }, ctx()).placements;
    expect(ps.every((p) => p.rotation === 1.2 && p.scale === 0.7)).toBe(true);
  });
});

describe("save format carries the new modes", () => {
  it("round-trips a triangle-tess layer with fit-to-grid", async () => {
    const { newLayerState, parseScene, serializeScene } = await import("../src/io/scene-file.js");
    const l = newLayerState("Tri", "tess-triangle");
    l.shapeName = "triangle";
    l.fitToGrid = true;
    l.tri.side = 21;
    const doc = {
      app: "pattern-maker" as const, schemaVersion: 1 as const,
      canvas: { width: 200, height: 200 }, activeLayerId: l.id, layers: [l],
    };
    const out = parseScene(serializeScene(doc));
    expect(out.layers[0]).toEqual(l);
  });
});
