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

// The modulated properties of a layer. Every property is independent — its
// own driver, its own loop. Omitted properties fall back to the layer's base
// style. `scale` multiplies the placement's own scale; `rotation` (radians)
// adds to the placement's own rotation; `offsetX`/`offsetY` (mm) add to the
// placement's position — this is how jiggle/jitter moves individual shapes
// without touching the underlying PointSet.
export type LayerStyle = {
  fill?: StyledProperty<Color>;
  stroke?: StyledProperty<Color>;
  strokeWidth?: StyledProperty<number>; // mm
  opacity?: StyledProperty<number>;
  scale?: StyledProperty<number>;
  rotation?: StyledProperty<number>;
  offsetX?: StyledProperty<number>; // mm
  offsetY?: StyledProperty<number>; // mm
};

export type EvaluatedStyle = {
  fill?: Color;
  stroke?: Color;
  strokeWidth?: number;
  opacity?: number;
  scale?: number;
  rotation?: number;
  offsetX?: number;
  offsetY?: number;
};

const evalProp = <T>(
  prop: StyledProperty<T> | undefined,
  placement: Placement,
  i: number,
  ctx: ModulationContext,
): T | undefined => prop?.driver.evaluate(placement, i, ctx);

export const evaluateStyle = (
  style: LayerStyle,
  placement: Placement,
  i: number,
  ctx: ModulationContext,
): EvaluatedStyle => ({
  fill: evalProp(style.fill, placement, i, ctx),
  stroke: evalProp(style.stroke, placement, i, ctx),
  strokeWidth: evalProp(style.strokeWidth, placement, i, ctx),
  opacity: evalProp(style.opacity, placement, i, ctx),
  scale: evalProp(style.scale, placement, i, ctx),
  rotation: evalProp(style.rotation, placement, i, ctx),
  offsetX: evalProp(style.offsetX, placement, i, ctx),
  offsetY: evalProp(style.offsetY, placement, i, ctx),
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
