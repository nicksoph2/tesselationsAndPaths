// Place shapes at SET ROTATIONS around a spiral — every Δθ degrees, or the
// golden angle (180·(3−√5)° ≈ 137.508°). Golden angle + fermat expansion is
// the classic phyllotaxis / sunflower arrangement. Unlike along-path
// placement (which walks arc length), this walks the spiral's ANGLE, so the
// shapes land exactly where the spiral function puts each rotation step.
// See ARCHITECTURE.md §5.

import type { PlacementStrategy, SceneContext } from "./strategy.js";
import { placementRegistry } from "./strategy.js";
import type { Placement } from "../pointset.js";
import { pointSet } from "../pointset.js";
import type { SpiralKind } from "../spiral-math.js";
import { spiralRadius, GOLDEN_ANGLE_DEG } from "../spiral-math.js";

export type SpiralPointsParams = {
  kind: SpiralKind;
  startRadius: number;   // mm
  growth: number;        // archimedean: mm/turn · logarithmic: ×/turn · fermat: mm/√turn
  goldenAngle: boolean;  // use the golden angle (overrides angleStepDeg)
  angleStepDeg: number;  // degrees between successive shapes
  count: number;
  centerX: number;       // mm
  centerY: number;       // mm
  orient: "none" | "outward" | "tangent";
  scale: number;
};

export const spiralPointsStrategy: PlacementStrategy<SpiralPointsParams> = {
  id: "spiral-points",
  label: "Spiral points",
  defaultParams: {
    kind: "fermat",
    startRadius: 0,
    growth: 6,
    goldenAngle: true,
    angleStepDeg: 10,
    count: 300,
    centerX: 100,
    centerY: 100,
    orient: "none",
    scale: 1,
  },
  schema: {
    kind: {
      kind: "select", label: "Expansion", default: "fermat",
      options: [
        ["archimedean", "Archimedean (mm / turn)"],
        ["logarithmic", "Logarithmic (× / turn)"],
        ["fermat", "Fermat (∝ √turn)"],
      ],
    },
    startRadius: { kind: "number", label: "Start radius", min: 0, max: 50, step: 0.5, default: 0 },
    growth: { kind: "number", label: "Growth", min: 0.1, max: 40, step: 0.1, default: 6 },
    goldenAngle: { kind: "boolean", label: "Golden angle (137.508°)", default: true },
    angleStepDeg: { kind: "number", label: "Angle step (°)", min: 0.5, max: 360, step: 0.5, default: 10 },
    count: { kind: "number", label: "Count", min: 1, max: 2000, step: 1, default: 300 },
    centerX: { kind: "number", label: "Center X", min: 0, max: 300, step: 1, default: 100 },
    centerY: { kind: "number", label: "Center Y", min: 0, max: 300, step: 1, default: 100 },
    orient: {
      kind: "select", label: "Orientation", default: "none",
      options: [["none", "Upright"], ["outward", "Point outward"], ["tangent", "Follow spiral"]],
    },
    scale: { kind: "number", label: "Placement scale", min: 0.1, max: 3, step: 0.05, default: 1 },
  },
  generate(params, _ctx: SceneContext) {
    const stepDeg = params.goldenAngle ? GOLDEN_ANGLE_DEG : params.angleStepDeg;
    const n = Math.max(1, Math.floor(params.count));
    const eps = 1e-4; // revs, for the tangent finite difference

    const posAt = (revs: number) => {
      const theta = revs * 2 * Math.PI;
      const r = spiralRadius(params.kind, params.startRadius, params.growth, revs);
      return {
        x: params.centerX + r * Math.cos(theta),
        y: params.centerY + r * Math.sin(theta),
      };
    };

    const placements: Placement[] = [];
    for (let i = 0; i < n; i++) {
      const revs = (i * stepDeg) / 360;
      const theta = revs * 2 * Math.PI;
      const position = posAt(revs);

      let rotation = 0;
      if (params.orient === "outward") {
        rotation = theta;
      } else if (params.orient === "tangent") {
        const a = posAt(Math.max(0, revs - eps));
        const b = posAt(revs + eps);
        rotation = Math.atan2(b.y - a.y, b.x - a.x);
      }

      placements.push({
        position,
        rotation,
        scale: params.scale,
        t: n <= 1 ? 0 : i / (n - 1),
      });
    }
    return pointSet("spiral-points", placements);
  },
};

placementRegistry.register(spiralPointsStrategy);
