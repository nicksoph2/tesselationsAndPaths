// Loop / gradient driver.
//
// A loop has an explicit LENGTH IN POINTS (say 40) and stops at PERCENTAGES
// of that loop (0%, 20%, 50%, 75%…). The program converts percentages to
// point positions, graduating values between stops. After the loop:
//
//   wrap   — the cycle is CLOSED: between the last stop and the end of the
//            loop, the value graduates back to the FIRST stop's value, which
//            conceptually sits at point loopLength+1 (the first point of the
//            next cycle). No jumps.
//   bounce — the gradient runs forwards over the loop, then backwards, then
//            forwards again, ping-pong.
//   hold   — one pass, then stay on the last value.
//
// Each property (colour, stroke width, opacity, scale…) gets its own
// independent loop with its own length and stops. See ARCHITECTURE.md §8.

import type { Vec2 } from "../vec2.js";
import { dist } from "../vec2.js";
import type { Placement } from "../pointset.js";
import type { Driver, ModulationContext } from "./driver.js";
import { driverRegistry } from "./driver.js";
import type { Color } from "./color.js";
import { lerpColor, lerpNumber } from "./color.js";

// --- orderings: which sequence the loop runs over ---
// Every ordering reduces to an integer RANK per placement, so loops work the
// same whether they run in placement order, by distance from a point, or by
// position along the path.

export type Ordering =
  | { kind: "index" }                 // placement order (default)
  | { kind: "distance"; from: Vec2 }  // rank by distance from a point (mm)
  | { kind: "t" };                    // rank by 0..1 parameter along the path

const rankMemo = new WeakMap<readonly Placement[], Map<string, number[]>>();

const rankTable = (
  placements: readonly Placement[],
  key: string,
  score: (p: Placement, i: number) => number,
): number[] => {
  let perSet = rankMemo.get(placements);
  if (!perSet) {
    perSet = new Map();
    rankMemo.set(placements, perSet);
  }
  const hit = perSet.get(key);
  if (hit) return hit;
  const order = placements
    .map((p, i) => ({ i, s: score(p, i) }))
    .sort((a, b) => a.s - b.s || a.i - b.i);
  const out = new Array<number>(placements.length);
  order.forEach((e, rank) => (out[e.i] = rank));
  perSet.set(key, out);
  return out;
};

export const orderingRank = (
  ordering: Ordering,
  _placement: Placement, // kept for signature symmetry with Driver.evaluate
  i: number,
  ctx: ModulationContext,
): number => {
  switch (ordering.kind) {
    case "index":
      return i;
    case "distance": {
      const { from } = ordering;
      const table = rankTable(ctx.placements, `d:${from.x},${from.y}`, (p) =>
        dist(p.position, from),
      );
      return table[i] ?? i;
    }
    case "t": {
      const table = rankTable(ctx.placements, "t", (p, j) => p.t ?? j);
      return table[i] ?? i;
    }
  }
};

// --- easing of the graduation between adjacent stops ---

export type Easing = "linear" | "ease-in" | "ease-out" | "ease-in-out";

export const ease = (kind: Easing, t: number): number => {
  switch (kind) {
    case "linear": return t;
    case "ease-in": return t * t;
    case "ease-out": return t * (2 - t);
    case "ease-in-out": return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
  }
};

// --- the loop itself ---

export type PercentStop<T> = { percent: number; value: T }; // percent ∈ [0,100]

export type LoopMode = "wrap" | "bounce" | "hold";

export type LoopParams<T> = {
  stops: PercentStop<T>[]; // ≥1; sorted internally by percent
  loopLength: number;      // points per loop
  mode: LoopMode;
  easing?: Easing;         // graduation shape between adjacent stops (default linear)
  ordering?: Ordering;     // what counts as the point sequence (default placement order)
};

export type Interpolate<T> = (a: T, b: T, t: number) => T;

// Map a point rank to a fraction of the loop, per mode.
//   wrap   — a loop of L points covers fractions 0..(L−1)/L; point L is the
//            next cycle's first point (fraction 0 again).
//   bounce — fraction runs 0→1 over L steps, then 1→0, repeating.
//   hold   — fraction runs 0→1 over L steps once, then stays at 1.
export const loopFraction = (rank: number, loopLength: number, mode: LoopMode): number => {
  const L = Math.max(1, Math.floor(loopLength));
  const r = Math.max(0, rank);
  switch (mode) {
    case "wrap":
      return (r % L) / L;
    case "bounce": {
      const m = r % (2 * L);
      return m <= L ? m / L : (2 * L - m) / L;
    }
    case "hold":
      return Math.min(r / L, 1);
  }
};

// Sample the stops at fraction u. In cyclic (wrap) mode the gap between the
// last stop and 100% — and any gap before the first stop — is the WRAP
// segment, graduating from the last stop's value back to the first stop's.
const sampleStops = <T>(
  sorted: PercentStop<T>[],
  u: number,
  cyclic: boolean,
  easing: Easing,
  lerp: Interpolate<T>,
): T => {
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const fp = first.percent / 100;
  const lp = last.percent / 100;

  if (sorted.length === 1) return first.value;

  if (u < fp || u >= lp) {
    if (!cyclic) return u < fp ? first.value : last.value; // clamp
    // wrap segment: last stop → (first stop one cycle later)
    const span = fp + 1 - lp;
    if (span <= 0) return u < fp ? first.value : last.value;
    const t = (u >= lp ? u - lp : u + 1 - lp) / span;
    return lerp(last.value, first.value, ease(easing, t));
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!, b = sorted[i + 1]!;
    const ap = a.percent / 100, bp = b.percent / 100;
    if (u >= ap && u <= bp) {
      const span = bp - ap;
      if (span === 0) continue;
      return lerp(a.value, b.value, ease(easing, (u - ap) / span));
    }
  }
  return last.value;
};

export const loopDriver = <T>(params: LoopParams<T>, lerp: Interpolate<T>): Driver<T> => {
  if (params.stops.length === 0) throw new Error("loopDriver: need at least one stop");
  const sorted = [...params.stops].sort((a, b) => a.percent - b.percent);
  const easing = params.easing ?? "linear";
  const ordering = params.ordering ?? { kind: "index" as const };
  return {
    kind: "loop",
    evaluate: (placement, i, ctx) => {
      if (sorted.length === 1) return sorted[0]!.value;
      const rank = orderingRank(ordering, placement, i, ctx);
      const u = loopFraction(rank, params.loopLength, params.mode);
      return sampleStops(sorted, u, params.mode === "wrap", easing, lerp);
    },
  };
};

// --- serializable per-property loop state ---
// The plain-data form of one property's loop as edited in the UI and stored
// in scene saves (§9). `enabled: false` means the property is not modulated.
// Pure data — JSON round-trips cleanly.

export type LoopState<T extends string | number> = {
  enabled: boolean;
  loopLength: number; // points per loop
  stops: PercentStop<T>[];
  mode: LoopMode;
  easing: Easing;
};

export const defaultLoop = <T extends string | number>(
  enabled: boolean,
  a: T,
  b: T,
  loopLength = 40,
): LoopState<T> => ({
  enabled,
  loopLength,
  stops: [{ percent: 0, value: a }, { percent: 50, value: b }],
  mode: "wrap",
  easing: "linear",
});

// Convenience constructors for the common property types.
export const colorLoop = (params: LoopParams<Color>): Driver<Color> =>
  loopDriver(params, lerpColor);

export const numberLoop = (params: LoopParams<number>): Driver<number> =>
  loopDriver(params, lerpNumber);

driverRegistry.register({ kind: "loop", label: "Loop / gradient" });
