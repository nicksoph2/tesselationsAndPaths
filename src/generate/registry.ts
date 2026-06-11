// Central registry of parametric generators. A path generator emits a Path
// from parameters; adding one is a single register() call. See ARCHITECTURE.md §6.

import type { Path } from "../core/path.js";

// Minimal parameter-schema descriptor — enough to auto-build UI controls later.
export type ParamSpec =
  | { kind: "number"; label: string; min: number; max: number; step: number; default: number }
  | { kind: "boolean"; label: string; default: boolean };

export type ParamsSchema<P> = { [K in keyof P]: ParamSpec };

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
