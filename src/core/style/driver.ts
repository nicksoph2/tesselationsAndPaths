// The Driver seam: every visual property of a placed shape is produced by a
// driver, evaluated once per placement. Swap the driver, change how the
// property is controlled — no special-casing downstream. See ARCHITECTURE.md §8.

import type { Placement } from "../pointset.js";
import type { Rect } from "../scene.js";
import type { Color } from "./color.js";

export type ModulationContext = {
  readonly placements: readonly Placement[]; // the whole set being styled
  readonly bounds: Rect;                     // drawing area in mm
};

export interface Driver<T> {
  readonly kind: string;
  evaluate(placement: Placement, i: number, ctx: ModulationContext): T;
}

export type StyledProperty<T> = { driver: Driver<T> };

// The modulated properties of a layer. `scale` multiplies the placement's own
// scale; `rotation` (radians) adds to the placement's own rotation.
export type LayerStyle = {
  fill: StyledProperty<Color>;
  scale: StyledProperty<number>;
  opacity: StyledProperty<number>;
  rotation: StyledProperty<number>;
};

export type EvaluatedStyle = {
  fill: Color;
  scale: number;
  opacity: number;
  rotation: number;
};

export const evaluateStyle = (
  style: LayerStyle,
  placement: Placement,
  i: number,
  ctx: ModulationContext,
): EvaluatedStyle => ({
  fill: style.fill.driver.evaluate(placement, i, ctx),
  scale: style.scale.driver.evaluate(placement, i, ctx),
  opacity: style.opacity.driver.evaluate(placement, i, ctx),
  rotation: style.rotation.driver.evaluate(placement, i, ctx),
});

// --- registry of driver kinds (the expandability seam) ---

export type DriverKindInfo = { kind: string; label: string };

class DriverRegistry {
  private kinds = new Map<string, DriverKindInfo>();

  register(info: DriverKindInfo): void {
    this.kinds.set(info.kind, info);
  }
  get(kind: string): DriverKindInfo | undefined {
    return this.kinds.get(kind);
  }
  list(): DriverKindInfo[] {
    return [...this.kinds.values()];
  }
}

export const driverRegistry = new DriverRegistry();
