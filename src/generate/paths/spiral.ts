// Spiral path generator with selectable expansion law: archimedean (linear),
// logarithmic (constant factor per turn), or fermat (r ∝ √θ). The radius
// maths lives in core/spiral-math.ts, shared with the spiral-points placement
// strategy. See ARCHITECTURE.md §6.

import type { PathGenerator } from "../registry.js";
import { generators } from "../registry.js";
import type { Path } from "../../core/path.js";
import { fromPoints } from "../../core/path.js";
import { vec2 } from "../../core/vec2.js";
import type { SpiralKind } from "../../core/spiral-math.js";
import { spiralRadius } from "../../core/spiral-math.js";

export type SpiralParams = {
  kind: SpiralKind;
  turns: number;        // number of revolutions
  startRadius: number;  // mm (seed radius; must be > 0 for logarithmic)
  growth: number;       // archimedean: mm/turn · logarithmic: ×/turn · fermat: mm/√turn
  centerX: number;      // mm
  centerY: number;      // mm
};

const STEPS_PER_TURN = 90;

export const spiralGenerator: PathGenerator<SpiralParams> = {
  id: "spiral",
  label: "Spiral",
  defaultParams: { kind: "archimedean", turns: 4, startRadius: 4, growth: 14, centerX: 100, centerY: 100 },
  schema: {
    kind: {
      kind: "select", label: "Expansion", default: "archimedean",
      options: [
        ["archimedean", "Archimedean (mm / turn)"],
        ["logarithmic", "Logarithmic (× / turn)"],
        ["fermat", "Fermat (∝ √turn)"],
      ],
    },
    turns: { kind: "number", label: "Turns", min: 0.5, max: 12, step: 0.5, default: 4 },
    startRadius: { kind: "number", label: "Start radius", min: 0, max: 50, step: 0.5, default: 4 },
    growth: { kind: "number", label: "Growth", min: 0.1, max: 40, step: 0.1, default: 14 },
    centerX: { kind: "number", label: "Center X", min: 0, max: 300, step: 1, default: 100 },
    centerY: { kind: "number", label: "Center Y", min: 0, max: 300, step: 1, default: 100 },
  },
  generate(id, params): Path {
    const total = Math.max(1, Math.round(params.turns * STEPS_PER_TURN));
    const pts = [];
    for (let i = 0; i <= total; i++) {
      const revs = i / STEPS_PER_TURN;
      const theta = revs * Math.PI * 2;
      const r = spiralRadius(params.kind, params.startRadius, params.growth, revs);
      pts.push(vec2(params.centerX + r * Math.cos(theta), params.centerY + r * Math.sin(theta)));
    }
    return fromPoints(id, pts, false);
  },
};

generators.registerPath(spiralGenerator);
