// Concentric rings of touching circles (§5.2) — two PlacementStrategies.
//
// Ring k has n circle-centres on an imaginary circle of radius R_k. Within a
// ring, adjacent centres are 2·R·sin(π/n) apart, so circles of radius
// r = R·sin(π/n) JUST touch their neighbours. Ring-to-ring:
//
//   aligned — ring k+1 circles sit at the SAME angles as ring k and touch
//   the circle below: R₂ − R₁ = r₁ + r₂ with r = R·s gives the geometric
//   ratio R₂/R₁ = (1+s)/(1−s), s = sin(π/n).
//
//   offset — ring k+1 circles sit in the GAPS (half a slot round) and touch
//   the TWO nearest circles below: |centres|² = R₁² + R₂² − 2R₁R₂cos(π/n)
//   = (r₁+r₂)². With r = R·s this is a quadratic in x = R₂/R₁:
//   x²(1−s²) − 2x(c+s²) + (1−s²) = 0, c = cos(π/n) — take the root > 1.
//
// Both strategies can fill the leftover spaces: a CENTRE circle inscribed
// inside ring 1 (radius R₁ − r₁), and GAP circles tangent to all their
// surrounding circles — closed forms for the offset pattern's triangular
// gaps, a monotonic bisection for the aligned pattern's four-circle gaps.
//
// Each circle is one Placement whose SCALE IS ITS RADIUS IN MM (the layer
// places a unit shape), so any shape can ride the packing and all styling
// (loops, bitmap, jiggle) applies per circle. The pattern is centred on the
// canvas. `scale` multiplies drawn sizes only (1 = exactly touching).

import type { PlacementStrategy, SceneContext } from "./strategy.js";
import { placementRegistry } from "./strategy.js";
import type { Placement } from "../pointset.js";
import { pointSet } from "../pointset.js";
import type { Vec2 } from "../vec2.js";

export type RingGapMode = "none" | "inward" | "outward" | "both";

export type RingCirclesParams = {
  circles: number;      // per ring (n ≥ 3)
  rings: number;        // number of rings
  innerRadius: number;  // mm — the imaginary circle of ring-1 centres
  gapCircles: boolean;  // tangent circle in each four-circle gap
  centerCircle: boolean;
  rotation: number;     // radians — phase of the whole pattern
  scale: number;        // drawn-size multiplier (1 = touching)
};

export type RingCirclesOffsetParams = Omit<RingCirclesParams, "gapCircles"> & {
  gapCircles: RingGapMode; // triangular gaps point inward, outward, or both
};

const n3 = (n: number): number => Math.max(3, Math.floor(n));

// Per-ring centre radius R and circle radius r for `rings` rings.
export const ringRadii = (
  kind: "aligned" | "offset",
  circles: number,
  rings: number,
  innerRadius: number,
): { R: number; r: number }[] => {
  const n = n3(circles);
  const s = Math.sin(Math.PI / n);
  const c = Math.cos(Math.PI / n);
  const ratio =
    kind === "aligned"
      ? (1 + s) / (1 - s)
      : ((c + s * s) + Math.sqrt((c + s * s) ** 2 - (1 - s * s) ** 2)) / (1 - s * s);
  const out: { R: number; r: number }[] = [];
  let R = Math.max(0.1, innerRadius);
  for (let k = 0; k < Math.max(1, Math.floor(rings)); k++) {
    out.push({ R, r: R * s });
    R *= ratio;
  }
  return out;
};

// Aligned pattern, gap between rings i/i+1: the circle on the mid-angle line
// tangent to BOTH adjacent circles of ring i and BOTH of ring i+1. Tangency
// to the inner pair and outer pair give the same gap radius at exactly one
// centre radius Rg — found by bisection (the difference is monotonic in Rg).
export const alignedGapCircle = (
  n: number,
  R1: number, r1: number,
  R2: number, r2: number,
): { R: number; r: number } | null => {
  const c = Math.cos(Math.PI / n3(n));
  const inner = (Rg: number) => Math.sqrt(Rg * Rg + R1 * R1 - 2 * Rg * R1 * c) - r1;
  const outer = (Rg: number) => Math.sqrt(Rg * Rg + R2 * R2 - 2 * Rg * R2 * c) - r2;
  const f = (Rg: number) => inner(Rg) - outer(Rg);
  let lo = R1, hi = R2;
  if (f(lo) > 0 || f(hi) < 0) return null; // no gap (defensive)
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  const Rg = (lo + hi) / 2;
  const rg = inner(Rg);
  return rg > 1e-9 ? { R: Rg, r: rg } : null;
};

// Offset pattern, INWARD-pointing triangular gap (two ring-i circles + the
// ring-(i+1) circle nestled between them). The gap circle sits on the outer
// circle's radial line, below it: R₂ − Rg = rg + r₂ and tangency to the
// inner pair solves in closed form.
export const offsetGapInward = (
  n: number,
  R1: number, r1: number,
  R2: number, r2: number,
): { R: number; r: number } | null => {
  const c = Math.cos(Math.PI / n3(n));
  const K = R2 - r2 + r1;
  const denom = 2 * (K - R1 * c);
  if (Math.abs(denom) < 1e-12) return null;
  const Rg = (K * K - R1 * R1) / denom;
  const rg = R2 - Rg - r2;
  return rg > 1e-9 ? { R: Rg, r: rg } : null;
};

// Offset pattern, OUTWARD-pointing triangular gap (one ring-i circle + the
// two ring-(i+1) circles flanking it). On the inner circle's radial line,
// above it: Rg − R₁ = rg + r₁.
export const offsetGapOutward = (
  n: number,
  R1: number, r1: number,
  R2: number, r2: number,
): { R: number; r: number } | null => {
  const c = Math.cos(Math.PI / n3(n));
  const M = R1 + r1 - r2;
  const denom = 2 * (R2 * c - M);
  if (Math.abs(denom) < 1e-12) return null;
  const Rg = (R2 * R2 - M * M) / denom;
  const rg = Rg - R1 - r1;
  return rg > 1e-9 ? { R: Rg, r: rg } : null;
};

// --- placement assembly (shared) ---

const place = (
  centre: Vec2,
  R: number,
  angle: number,
  r: number,
  sizeScale: number,
): Placement => ({
  position: { x: centre.x + R * Math.cos(angle), y: centre.y + R * Math.sin(angle) },
  rotation: angle,
  scale: Math.max(1e-6, r * sizeScale),
});

const generateRings = (
  kind: "aligned" | "offset",
  p: RingCirclesParams | RingCirclesOffsetParams,
  ctx: SceneContext,
): Placement[] => {
  const n = n3(p.circles);
  const step = (2 * Math.PI) / n;
  const half = Math.PI / n;
  const centre: Vec2 = {
    x: ctx.bounds.x + ctx.bounds.width / 2,
    y: ctx.bounds.y + ctx.bounds.height / 2,
  };
  const radii = ringRadii(kind, n, p.rings, p.innerRadius);
  const phase = (k: number): number =>
    p.rotation + (kind === "offset" && k % 2 === 1 ? half : 0);

  const out: Placement[] = [];

  if (p.centerCircle) {
    const rc = radii[0]!.R - radii[0]!.r;
    if (rc > 1e-9) {
      out.push({ position: centre, rotation: 0, scale: Math.max(1e-6, rc * p.scale) });
    }
  }

  for (let k = 0; k < radii.length; k++) {
    const { R, r } = radii[k]!;
    // gap circles live between ring k−1 and ring k (emitted first, so the
    // placement order stays radial for loop orderings)
    if (k > 0) {
      const prev = radii[k - 1]!;
      if (kind === "aligned") {
        if ((p as RingCirclesParams).gapCircles === true) {
          const g = alignedGapCircle(n, prev.R, prev.r, R, r);
          if (g) {
            for (let j = 0; j < n; j++) {
              out.push(place(centre, g.R, phase(0) + j * step + half, g.r, p.scale));
            }
          }
        }
      } else {
        const mode = (p as RingCirclesOffsetParams).gapCircles;
        // inward gaps sit on the OUTER ring's angular lines, outward gaps on
        // the INNER ring's lines
        if (mode === "inward" || mode === "both") {
          const g = offsetGapInward(n, prev.R, prev.r, R, r);
          if (g) {
            for (let j = 0; j < n; j++) out.push(place(centre, g.R, phase(k) + j * step, g.r, p.scale));
          }
        }
        if (mode === "outward" || mode === "both") {
          const g = offsetGapOutward(n, prev.R, prev.r, R, r);
          if (g) {
            for (let j = 0; j < n; j++) out.push(place(centre, g.R, phase(k - 1) + j * step, g.r, p.scale));
          }
        }
      }
    }
    for (let j = 0; j < n; j++) out.push(place(centre, R, phase(k) + j * step, r, p.scale));
  }
  return out;
};

// --- the two registered strategies ---

const SHARED_SCHEMA = {
  circles: { kind: "number", label: "Circles per ring", min: 3, max: 60, step: 1, default: 8 },
  rings: { kind: "number", label: "Rings", min: 1, max: 16, step: 1, default: 4 },
  innerRadius: { kind: "number", label: "Inner ring radius (mm)", min: 2, max: 100, step: 1, default: 16 },
  centerCircle: { kind: "boolean", label: "Fill the centre", default: false },
  rotation: { kind: "number", label: "Rotation (rad)", min: 0, max: 6.28, step: 0.01, default: 0 },
  scale: { kind: "number", label: "Circle scale (1 = touching)", min: 0.1, max: 3, step: 0.05, default: 1 },
} as const;

export const ringAlignedStrategy: PlacementStrategy<RingCirclesParams> = {
  id: "ring-aligned",
  label: "Rings of circles (aligned)",
  defaultParams: {
    circles: 8, rings: 4, innerRadius: 16,
    gapCircles: false, centerCircle: false, rotation: 0, scale: 1,
  },
  schema: {
    circles: SHARED_SCHEMA.circles,
    rings: SHARED_SCHEMA.rings,
    innerRadius: SHARED_SCHEMA.innerRadius,
    gapCircles: { kind: "boolean", label: "Fill gaps between rings", default: false },
    centerCircle: SHARED_SCHEMA.centerCircle,
    rotation: SHARED_SCHEMA.rotation,
    scale: SHARED_SCHEMA.scale,
  },
  generate(params, ctx: SceneContext) {
    return pointSet("ring-aligned", generateRings("aligned", params, ctx));
  },
};

export const ringOffsetStrategy: PlacementStrategy<RingCirclesOffsetParams> = {
  id: "ring-offset",
  label: "Rings of circles (offset)",
  defaultParams: {
    circles: 8, rings: 4, innerRadius: 16,
    gapCircles: "none", centerCircle: false, rotation: 0, scale: 1,
  },
  schema: {
    circles: SHARED_SCHEMA.circles,
    rings: SHARED_SCHEMA.rings,
    innerRadius: SHARED_SCHEMA.innerRadius,
    gapCircles: {
      kind: "select", label: "Fill gaps between rings", default: "none",
      options: [
        ["none", "None"],
        ["inward", "Inward-pointing gaps"],
        ["outward", "Outward-pointing gaps"],
        ["both", "Both"],
      ],
    },
    centerCircle: SHARED_SCHEMA.centerCircle,
    rotation: SHARED_SCHEMA.rotation,
    scale: SHARED_SCHEMA.scale,
  },
  generate(params, ctx: SceneContext) {
    return pointSet("ring-offset", generateRings("offset", params, ctx));
  },
};

placementRegistry.register(ringAlignedStrategy);
placementRegistry.register(ringOffsetStrategy);
