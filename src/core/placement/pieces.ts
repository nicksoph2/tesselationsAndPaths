// Motif pieces (§5.3): combine several shapes into ONE repeating tile group.
// A piece is a relative transform — offset (mm), rotation, size factor —
// applied to EVERY placement of a PointSet. Stamping n pieces over a grid's
// placements yields n derived PointSets; if the offsets are derived from the
// grid's cell metric, the combined motif tiles the plane exactly (e.g. the
// Seed of Life: 3 leaves + 2 concave triangles per triangular-lattice point).
//
// Composition rules (kept deliberately simple and grid-true):
//   - the offset ROTATES with the placement (so triangle-grid up/down
//     alternation and whole-grid rotation carry the motif along), but does
//     NOT scale with placement.scale — offsets are lattice geometry, the
//     placement scale only sizes each piece about its own anchor;
//   - the piece rotation ADDS to the placement rotation;
//   - the piece scale MULTIPLIES the placement scale.
// Pure core: one more derivation on the §4.4 PointSet, usable by any
// placement strategy and any downstream styling.

import type { Vec2 } from "../vec2.js";
import type { PointSet } from "../pointset.js";
import { rotation, apply } from "../transform.js";

export type PieceTransform = {
  offset: Vec2;     // mm, in the UNROTATED cell frame
  rotation: number; // radians, added per placement
  scale: number;    // multiplier on placement scale
};

export const applyPiece = (
  points: PointSet,
  piece: PieceTransform,
  id = `${points.id}-piece`,
): PointSet => ({
  id,
  placements: points.placements.map((p) => {
    const o = apply(rotation(p.rotation), piece.offset);
    return {
      ...p,
      position: { x: p.position.x + o.x, y: p.position.y + o.y },
      rotation: p.rotation + piece.rotation,
      scale: p.scale * piece.scale,
    };
  }),
});
