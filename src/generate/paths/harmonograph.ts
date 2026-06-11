// Harmonograph path generator: the curve traced by summing an arbitrary
// number of damped pendulums, each contributing to the x or y axis.
//
//   contribution(t) = extent · sin(2π · frequency · t + phase) · e^(−damping·t)
//   x(t) = centerX + Σ contributions of x-axis pendulums
//   y(t) = centerY + Σ contributions of y-axis pendulums
//
// The line is sampled at `points` instants across [startTime, startTime+duration]
// and built as cubic Hermite segments using the EXACT analytic velocity of the
// motion at every sample — d/dt of the pendulum sum. Every drawn segment
// therefore begins and ends on the true tangent of the curve (including the
// very first and last points), and adjacent segments share that exact tangent,
// meeting head-on. This is stronger than ghost-point tangent estimation: the
// derivative is known, so it isn't approximated at all. See ARCHITECTURE.md §6, §8.

import type { PathGenerator } from "../registry.js";
import { generators } from "../registry.js";
import type { Path } from "../../core/path.js";
import { fromPointsHermite } from "../../core/smooth.js";
import { vec2 } from "../../core/vec2.js";
import type { Vec2 } from "../../core/vec2.js";

export type Pendulum = {
  axis: "x" | "y";
  frequency: number; // oscillations per unit time
  extent: number;    // amplitude, mm
  phase: number;     // radians
  damping: number;   // exponential decay rate per unit time
};

export type HarmonographParams = {
  pendulums: Pendulum[];
  startTime: number; // where along the motion the drawn line begins
  duration: number;  // how much of the motion the line covers
  points: number;    // number of sampled points on the drawn line
  centerX: number;   // mm
  centerY: number;   // mm
};

export const harmonographPoint = (
  pendulums: readonly Pendulum[],
  cx: number,
  cy: number,
  t: number,
): Vec2 => {
  let x = cx, y = cy;
  for (const p of pendulums) {
    const v = p.extent * Math.sin(2 * Math.PI * p.frequency * t + p.phase) * Math.exp(-p.damping * t);
    if (p.axis === "x") x += v;
    else y += v;
  }
  return vec2(x, y);
};

// Exact velocity (d/dt) of the motion — the product rule over each pendulum:
//   d/dt [ A·sin(ωt+φ)·e^(−dt) ] = A·e^(−dt)·( ω·cos(ωt+φ) − d·sin(ωt+φ) )
export const harmonographVelocity = (
  pendulums: readonly Pendulum[],
  t: number,
): Vec2 => {
  let x = 0, y = 0;
  for (const p of pendulums) {
    const w = 2 * Math.PI * p.frequency;
    const theta = w * t + p.phase;
    const v = p.extent * Math.exp(-p.damping * t) * (w * Math.cos(theta) - p.damping * Math.sin(theta));
    if (p.axis === "x") x += v;
    else y += v;
  }
  return vec2(x, y);
};

export const defaultPendulums = (): Pendulum[] => [
  { axis: "x", frequency: 2, extent: 80, phase: 0, damping: 0.02 },
  { axis: "y", frequency: 3, extent: 80, phase: Math.PI / 2, damping: 0.02 },
];

export const harmonographGenerator: PathGenerator<HarmonographParams> = {
  id: "harmonograph",
  label: "Harmonograph",
  defaultParams: {
    pendulums: defaultPendulums(),
    startTime: 0,
    duration: 10,
    points: 800,
    centerX: 100,
    centerY: 100,
  },
  // pendulums are a dynamic list — they get a dedicated editor, not schema controls
  schema: {
    startTime: { kind: "number", label: "Start time", min: 0, max: 60, step: 0.1, default: 0 },
    duration: { kind: "number", label: "Duration", min: 0.5, max: 60, step: 0.5, default: 10 },
    points: { kind: "number", label: "Points", min: 50, max: 4000, step: 50, default: 800 },
    centerX: { kind: "number", label: "Center X", min: 0, max: 300, step: 1, default: 100 },
    centerY: { kind: "number", label: "Center Y", min: 0, max: 300, step: 1, default: 100 },
  },
  generate(id, params): Path {
    const n = Math.max(2, Math.floor(params.points));
    const dt = params.duration / (n - 1);

    const pts: Vec2[] = [];
    const vels: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const t = params.startTime + i * dt;
      pts.push(harmonographPoint(params.pendulums, params.centerX, params.centerY, t));
      vels.push(harmonographVelocity(params.pendulums, t));
    }

    // Exact analytic tangents at every sample — including the first and last
    // drawn points, which therefore begin/end on the true curve direction.
    return fromPointsHermite(id, pts, vels, dt);
  },
};

generators.registerPath(harmonographGenerator);
