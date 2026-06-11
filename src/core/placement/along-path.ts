// Place shapes along a curve. See ARCHITECTURE.md §5.1.

import type { PlacementStrategy, SceneContext } from "./strategy.js";
import { placementRegistry } from "./strategy.js";
import type { Placement } from "../pointset.js";
import { pointSet } from "../pointset.js";
import { length, pointAt, tangentAt } from "../path-sampler.js";
import { angle } from "../vec2.js";

export type AlongPathParams = {
  pathId: string;
  mode: "count" | "spacing";
  count: number;     // when mode === "count"
  spacing: number;   // mm, when mode === "spacing"
  orientToTangent: boolean;
  scale: number;
};

export const alongPathStrategy: PlacementStrategy<AlongPathParams> = {
  id: "along-path",
  label: "Along path",
  defaultParams: {
    pathId: "",
    mode: "count",
    count: 24,
    spacing: 10,
    orientToTangent: true,
    scale: 1,
  },
  // pathId is wired by the caller, not user-edited — so it has no schema entry.
  schema: {
    mode: {
      kind: "select", label: "Spacing mode", default: "count",
      options: [["count", "By count"], ["spacing", "By distance"]],
    },
    count: { kind: "number", label: "Count", min: 2, max: 300, step: 1, default: 24 },
    spacing: { kind: "number", label: "Spacing (mm)", min: 1, max: 50, step: 0.5, default: 10 },
    orientToTangent: { kind: "boolean", label: "Orient to curve", default: true },
    scale: { kind: "number", label: "Placement scale", min: 0.1, max: 3, step: 0.05, default: 1 },
  },
  generate(params, ctx: SceneContext) {
    const path = ctx.paths[params.pathId];
    if (!path) return pointSet("along-path", []);

    const ts: number[] = [];
    if (params.mode === "count") {
      const n = Math.max(1, Math.floor(params.count));
      for (let i = 0; i < n; i++) ts.push(n === 1 ? 0 : i / (n - 1));
    } else {
      const total = length(path);
      const step = Math.max(0.001, params.spacing);
      for (let d = 0; d <= total + 1e-9; d += step) ts.push(total === 0 ? 0 : d / total);
    }

    const placements: Placement[] = ts.map((t) => {
      const position = pointAt(path, t);
      const rotation = params.orientToTangent ? angle(tangentAt(path, t)) : 0;
      return { position, rotation, scale: params.scale, t };
    });

    return pointSet("along-path", placements);
  },
};

placementRegistry.register(alongPathStrategy);
