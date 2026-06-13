// Schemas drive the auto-generated UI, so they must stay consistent with
// each module's defaultParams: every schema key exists in the defaults, and
// every schema default matches the defaultParams value.

import { describe, it, expect } from "vitest";
import type { ParamSpec } from "../src/core/params-schema.js";
import { visibleKeys } from "../src/core/params-schema.js";
import { whenSizing } from "../src/core/placement/tessellation/sizing.js";
import { spiralGenerator } from "../src/generate/paths/spiral.js";
import { harmonographGenerator } from "../src/generate/paths/harmonograph.js";
import { alongPathStrategy } from "../src/core/placement/along-path.js";
import { squareTessellation } from "../src/core/placement/tessellation/square.js";
import { triangleTessellation } from "../src/core/placement/tessellation/triangular.js";
import { hexTessellation } from "../src/core/placement/tessellation/hex.js";
import { brickTessellation } from "../src/core/placement/tessellation/brick.js";
import { spiralPointsStrategy } from "../src/core/placement/spiral-points.js";

const checkSchema = (
  name: string,
  schema: Record<string, ParamSpec | undefined>,
  defaults: Record<string, unknown>,
) => {
  describe(`${name} schema`, () => {
    it("only declares keys that exist in defaultParams", () => {
      for (const key of Object.keys(schema)) {
        expect(defaults, `${name}.${key}`).toHaveProperty(key);
      }
    });

    it("schema defaults agree with defaultParams", () => {
      for (const [key, spec] of Object.entries(schema)) {
        if (!spec) continue;
        expect(spec.default, `${name}.${key}`).toBe(defaults[key]);
      }
    });

    it("number specs have sane ranges containing the default", () => {
      for (const [key, spec] of Object.entries(schema)) {
        if (spec?.kind !== "number") continue;
        expect(spec.min, `${name}.${key}`).toBeLessThan(spec.max);
        expect(spec.default, `${name}.${key}`).toBeGreaterThanOrEqual(spec.min);
        expect(spec.default, `${name}.${key}`).toBeLessThanOrEqual(spec.max);
        expect(spec.step, `${name}.${key}`).toBeGreaterThan(0);
      }
    });

    it("select specs include the default among their options", () => {
      for (const [key, spec] of Object.entries(schema)) {
        if (spec?.kind !== "select") continue;
        const values = spec.options.map(([v]) => v);
        expect(values, `${name}.${key}`).toContain(spec.default);
      }
    });
  });
};

checkSchema(
  "spiral",
  spiralGenerator.schema as Record<string, ParamSpec>,
  spiralGenerator.defaultParams as unknown as Record<string, unknown>,
);
checkSchema(
  "along-path",
  alongPathStrategy.schema as Record<string, ParamSpec>,
  alongPathStrategy.defaultParams as unknown as Record<string, unknown>,
);
checkSchema(
  "tess-square",
  squareTessellation.schema as Record<string, ParamSpec>,
  squareTessellation.defaultParams as unknown as Record<string, unknown>,
);
checkSchema(
  "spiral-points",
  spiralPointsStrategy.schema as Record<string, ParamSpec>,
  spiralPointsStrategy.defaultParams as unknown as Record<string, unknown>,
);
checkSchema(
  "harmonograph",
  harmonographGenerator.schema as Record<string, ParamSpec>,
  harmonographGenerator.defaultParams as unknown as Record<string, unknown>,
);

// --- conditional visibility (visibleWhen, §6 / §12.1(b)) ---

describe("visibleKeys", () => {
  it("returns declared keys in order when no predicates", () => {
    const schema = {
      a: { kind: "number", label: "A", min: 0, max: 1, step: 0.1, default: 0 },
      b: { kind: "boolean", label: "B", default: true },
    } as const;
    expect(visibleKeys(schema as never, { a: 0, b: true })).toEqual(["a", "b"]);
  });

  it("filters keys whose predicate fails, keeps those that pass", () => {
    const schema = {
      mode: { kind: "select", label: "M", options: [["x", "X"], ["y", "Y"]], default: "x" },
      onlyX: {
        kind: "number", label: "OX", min: 0, max: 1, step: 0.1, default: 0,
        visibleWhen: (p: Record<string, unknown>) => p.mode === "x",
      },
      onlyY: {
        kind: "number", label: "OY", min: 0, max: 1, step: 0.1, default: 0,
        visibleWhen: (p: Record<string, unknown>) => p.mode === "y",
      },
    };
    expect(visibleKeys(schema as never, { mode: "x", onlyX: 0, onlyY: 0 }))
      .toEqual(["mode", "onlyX"]);
    expect(visibleKeys(schema as never, { mode: "y", onlyX: 0, onlyY: 0 }))
      .toEqual(["mode", "onlyY"]);
  });

  it("skips undeclared keys", () => {
    const schema = { a: { kind: "boolean", label: "A", default: false } };
    expect(visibleKeys(schema as never, { a: false, hidden: 1 })).toEqual(["a"]);
  });
});

describe("tessellation sizing visibility", () => {
  const cases = [
    ["square", squareTessellation, { count: ["columns", "rows"], cell: ["cellWidth", "cellHeight"] }],
    ["triangle", triangleTessellation, { count: ["columns"], cell: ["side"] }],
    ["hex", hexTessellation, { count: ["columns"], cell: ["side"] }],
    ["brick", brickTessellation, { count: ["columns", "rows"], cell: ["cellWidth", "cellHeight"] }],
  ] as const;

  for (const [name, strat, expected] of cases) {
    it(`${name}: count mode shows count controls and hides mm controls (and vice versa)`, () => {
      for (const sizing of ["count", "cell"] as const) {
        const other = sizing === "count" ? "cell" : "count";
        const keys = visibleKeys(
          strat.schema as never,
          { ...(strat.defaultParams as object), sizing } as never,
        ) as string[];
        for (const k of expected[sizing]) expect(keys, `${name}/${sizing}`).toContain(k);
        for (const k of expected[other]) expect(keys, `${name}/${sizing}`).not.toContain(k);
        // always-on controls survive both modes
        expect(keys).toContain("sizing");
        expect(keys).toContain("edgeMode");
      }
    });
  }

  it("whenSizing is a pure predicate on the params object", () => {
    expect(whenSizing("cell")({ sizing: "cell" })).toBe(true);
    expect(whenSizing("cell")({ sizing: "count" })).toBe(false);
    expect(whenSizing("count")({ sizing: "count" })).toBe(true);
    expect(whenSizing("count")({})).toBe(false);
  });
});
