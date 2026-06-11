// Central registry of parametric generators. A path generator emits a Path
// from parameters; adding one is a single register() call. See ARCHITECTURE.md §6.

import type { Path } from "../core/path.js";

// Schema types live in core/params-schema.ts (placement strategies need them
// too, and core must not import upward); re-exported here for convenience.
import type { ParamSpec, ParamsSchema } from "../core/params-schema.js";
export type { ParamSpec, ParamsSchema };

export interface PathGenerator<P> {
  readonly id: string;
  readonly label: string;
  readonly schema: ParamsSchema<P>;
  readonly defaultParams: P;
  generate(id: string, params: P): Path;
}

class GeneratorRegistry {
  private paths = new Map<string, PathGenerator<unknown>>();

  registerPath<P>(g: PathGenerator<P>): void {
    this.paths.set(g.id, g as PathGenerator<unknown>);
  }
  getPath(id: string): PathGenerator<unknown> | undefined {
    return this.paths.get(id);
  }
  listPaths(): PathGenerator<unknown>[] {
    return [...this.paths.values()];
  }
}

export const generators = new GeneratorRegistry();
