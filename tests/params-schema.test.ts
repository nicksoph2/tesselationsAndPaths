// Schemas drive the auto-generated UI, so they must stay consistent with
// each module's defaultParams: every schema key exists in the defaults, and
// every schema default matches the defaultParams value.

import { describe, it, expect } from "vitest";
import type { ParamSpec } from "../src/core/params-schema.js";
import { spiralGenerator } from "../src/generate/paths/spiral.js";
import { harmonographGenerator } from "../src/generate/paths/harmonograph.js";
import { alongPathStrategy } from "../src/core/placement/along-path.js";
import { squareTessellation } from "../src/core/placement/tessellation/square.js";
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
