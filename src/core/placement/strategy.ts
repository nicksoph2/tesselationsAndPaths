// Placement strategies turn parameters into a PointSet. This is the key
// expandability seam: new ways to place shapes = new registered strategies.
// See ARCHITECTURE.md §5.

import type { PointSet } from "../pointset.js";
import type { Rect } from "../scene.js";
import type { Path } from "../path.js";
import type { ParamsSchema } from "../params-schema.js";

export type SceneContext = {
  bounds: Rect;            // drawing area in mm
  paths: Record<string, Path>; // available paths by id
};

export interface PlacementStrategy<P> {
  readonly id: string;
  readonly label: string;
  readonly defaultParams: P;
  readonly schema?: ParamsSchema<P>; // drives auto-generated UI controls
  generate(params: P, ctx: SceneContext): PointSet;
}

class PlacementRegistry {
  private map = new Map<string, PlacementStrategy<unknown>>();

  register<P>(strategy: PlacementStrategy<P>): void {
    this.map.set(strategy.id, strategy as PlacementStrategy<unknown>);
  }
  get(id: string): PlacementStrategy<unknown> | undefined {
    return this.map.get(id);
  }
  list(): PlacementStrategy<unknown>[] {
    return [...this.map.values()];
  }
}

export const placementRegistry = new PlacementRegistry();
