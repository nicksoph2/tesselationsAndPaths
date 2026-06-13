// Parameter schema descriptors. A schema declares each parameter's type,
// range, and default so UI controls can be GENERATED automatically — add a
// generator or strategy and its control panel appears for free. Lives in the
// core so placement strategies can declare schemas without importing upward.
// See ARCHITECTURE.md §6.
//
// `visibleWhen` (optional) makes a control CONDITIONAL on the current params:
// the UI only renders specs whose predicate passes (e.g. mm cell sliders only
// in "cell" sizing mode). Irrelevant controls disappear entirely — they are
// never greyed out (§12.1 redesign decision). Predicates are pure functions
// of the params object; schemas are never serialized, so this stays
// JSON-safe.

type ParamSpecBase = {
  label: string;
  /** Render this control only when the predicate passes (absent = always). */
  visibleWhen?: (params: Record<string, unknown>) => boolean;
};

export type ParamSpec =
  | (ParamSpecBase & { kind: "number"; min: number; max: number; step: number; default: number })
  | (ParamSpecBase & { kind: "boolean"; default: boolean })
  | (ParamSpecBase & { kind: "select"; options: readonly (readonly [string, string])[]; default: string });

// Partial: a params type may have fields (like internal ids) that the UI
// should not render — only declared keys get controls.
export type ParamsSchema<P> = { readonly [K in keyof P]?: ParamSpec };

// The schema keys that should currently be rendered, in declaration order:
// declared, and passing their visibleWhen (if any). Pure — unit-testable
// without DOM; `schemaControls` in the UI is a thin consumer of this.
export const visibleKeys = <P extends object>(
  schema: ParamsSchema<P>,
  params: P,
): (keyof P)[] =>
  (Object.keys(schema) as (keyof P)[]).filter((key) => {
    const spec = schema[key] as ParamSpec | undefined;
    if (!spec) return false;
    return spec.visibleWhen ? spec.visibleWhen(params as Record<string, unknown>) : true;
  });
