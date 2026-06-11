// Parameter schema descriptors. A schema declares each parameter's type,
// range, and default so UI controls can be GENERATED automatically — add a
// generator or strategy and its control panel appears for free. Lives in the
// core so placement strategies can declare schemas without importing upward.
// See ARCHITECTURE.md §6.

export type ParamSpec =
  | { kind: "number"; label: string; min: number; max: number; step: number; default: number }
  | { kind: "boolean"; label: string; default: boolean }
  | { kind: "select"; label: string; options: readonly (readonly [string, string])[]; default: string };

// Partial: a params type may have fields (like internal ids) that the UI
// should not render — only declared keys get controls.
export type ParamsSchema<P> = { readonly [K in keyof P]?: ParamSpec };
