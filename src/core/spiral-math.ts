// Spiral expansion laws — shared by the spiral PATH generator (a continuous
// curve) and the spiral-points PLACEMENT strategy (shapes at set angles), so
// the two always agree about what a given spiral looks like.
//
//   archimedean — r = start + growth·revs          (constant mm per turn)
//   logarithmic — r = start · growth^revs          (constant FACTOR per turn)
//   fermat      — r = start + growth·√revs         (r ∝ √θ; phyllotaxis)

export type SpiralKind = "archimedean" | "logarithmic" | "fermat";

export const spiralRadius = (
  kind: SpiralKind,
  startRadius: number,
  growth: number,
  revs: number, // revolutions from the spiral's origin (θ / 2π)
): number => {
  const t = Math.max(0, revs);
  switch (kind) {
    case "archimedean":
      return startRadius + growth * t;
    case "logarithmic":
      // needs a positive seed radius; growth is the multiply-per-turn factor
      return Math.max(0.001, startRadius) * Math.pow(Math.max(0.001, growth), t);
    case "fermat":
      return startRadius + growth * Math.sqrt(t);
  }
};

// The golden angle: the irrational fraction of a turn (1/φ²) that produces
// optimal packing — 180·(3−√5) ≈ 137.50776°. With a fermat spiral this is
// the classic sunflower/phyllotaxis arrangement.
export const GOLDEN_ANGLE_DEG = 180 * (3 - Math.sqrt(5));
