// Archimedean spiral path generator. First curve type to validate the
// Path + sampler pipeline. Swappable for any other curve family. See ARCHITECTURE.md §6.

import type { PathGenerator } from "../registry.js";
import { generators } from "../registry.js";
import type { Path } from "../../core/path.js";
import { fromPoints } from "../../core/path.js";
import { vec2 } from "../../core/vec2.js";

export type SpiralParams = {
  turns: number;        // number of revolutions
  startRadius: number;  // mm
  growth: number;       // mm of radius gained per revolution
  centerX: number;      // mm
  centerY: number;      // mm
};

const STEPS_PER_TURN = 90;

export const spiralGenerator: PathGenerator<SpiralParams> = {
  id: "spiral",
  label: "Spiral",
  defaultParams: { turns: 4, startRadius: 4, growth: 14, centerX: 100, centerY: 100 },
  schema: {
    turns: { kind: "number", label: "Turns", min: 0.5, max: 12, step: 0.5, default: 4 },
    startRadius: { kind: "number", label: "Start radius", min: 0, max: 50, step: 1, default: 4 },
    growth: { kind: "number", label: "Growth / turn", min: 1, max: 40, step: 1, default: 14 },
    centerX: { kind: "number", label: "Center X", min: 0, max: 300, step: 1, default: 100 },
    centerY: { kind: "number", label: "Center Y", min: 0, max: 300, step: 1, default: 100 },
  },
  generate(id, params): Path {
    const total = Math.max(1, Math.round(params.turns * STEPS_PER_TURN));
    const pts = [];
    for (let i = 0; i <= total; i++) {
      const theta = (i / STEPS_PER_TURN) * Math.PI * 2;
      const revs = i / STEPS_PER_TURN;
      const r = params.startRadius + params.growth * revs;
      pts.push(vec2(params.centerX + r * Math.cos(theta), params.centerY + r * Math.sin(theta)));
    }
    return fromPoints(id, pts, false);
  },
};

generators.registerPath(spiralGenerator);
