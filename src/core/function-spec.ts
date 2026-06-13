// User-function path specs (§6 "function" mode). The UI textarea holds a
// small JSON document — designed so an AI can transcribe a formula image
// into it (docs/ai-function-prompt.md is the matching conversion prompt):
//
//   { "kind": "parametric", "x": "...t...", "y": "...t...",
//     "domain": {"from": 0, "to": 1}, "samples": 500, "closed": true }
//   { "kind": "polar", "r": "...theta...",
//     "domain": {"from": 0, "to": "2*pi"}, "samples": 500, "closed": true }
//   { "kind": "circles", "x": "...t...", "y": "...t...", "r": "...t...",
//     "domain": {"from": -10000, "to": 10000}, "samples": 20001 }
//
// parametric/polar describe ONE curve (rendered as a styled line); circles
// is a union of circles — centre (x(t), y(t)), radius r(t) — rendered as
// placements, so all per-placement styling applies. Coordinates are
// mathematical (y UP, unscaled); the UI scales/flips/centres onto the
// canvas. Expressions compile through core/expr.ts — whitelisted grammar,
// never eval. Only the TEXT is stored in LayerState, so saves stay JSON.

import type { CompiledExpr } from "./expr.js";
import { compileExpression, evalConstant } from "./expr.js";

export type FunctionKind = "parametric" | "polar" | "circles";
export const FUNCTION_KINDS: readonly FunctionKind[] = ["parametric", "polar", "circles"];

export type FunctionSpec =
  | { kind: "parametric"; x: CompiledExpr; y: CompiledExpr; from: number; to: number; samples: number; closed: boolean }
  | { kind: "polar"; r: CompiledExpr; from: number; to: number; samples: number; closed: boolean }
  | { kind: "circles"; x: CompiledExpr; y: CompiledExpr; r: CompiledExpr; from: number; to: number; samples: number };

const MAX_SAMPLES = 50000;

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);

// A domain bound may be a number or a constant expression like "2*pi".
const bound = (v: unknown, what: string, fallback: number | null): number => {
  if (v === undefined && fallback !== null) return fallback;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    try {
      return evalConstant(v);
    } catch (err) {
      throw new Error(`domain.${what}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`domain.${what} must be a number or a constant expression like "2*pi"`);
};

const exprField = (raw: Dict, key: string, varName: string): CompiledExpr => {
  const v = raw[key];
  if (typeof v !== "string") {
    throw new Error(`"${key}" must be an expression string (in ${varName})`);
  }
  try {
    return compileExpression(v, varName);
  } catch (err) {
    throw new Error(`"${key}": ${err instanceof Error ? err.message : String(err)}`);
  }
};

export const parseFunctionSpec = (text: string): FunctionSpec => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Not valid JSON — check quotes, commas and braces.");
  }
  if (!isDict(raw)) throw new Error("The function spec must be a JSON object.");
  const kind = raw.kind;
  if (kind !== "parametric" && kind !== "polar" && kind !== "circles") {
    throw new Error(`"kind" must be "parametric", "polar" or "circles".`);
  }

  const dom = isDict(raw.domain) ? raw.domain : {};
  const samplesRaw = raw.samples;
  const samples = Math.min(
    MAX_SAMPLES,
    Math.max(2, Math.floor(
      typeof samplesRaw === "number" && Number.isFinite(samplesRaw) ? samplesRaw : 500,
    )),
  );
  const closed = raw.closed === true;

  if (kind === "polar") {
    const from = bound(dom.from, "from", 0);
    const to = bound(dom.to, "to", 2 * Math.PI);
    if (to === from) throw new Error("domain.to must differ from domain.from");
    return { kind, r: exprField(raw, "r", "theta"), from, to, samples, closed };
  }

  const from = bound(dom.from, "from", kind === "parametric" ? 0 : null);
  const to = bound(dom.to, "to", kind === "parametric" ? 1 : null);
  if (to === from) throw new Error("domain.to must differ from domain.from");
  const x = exprField(raw, "x", "t");
  const y = exprField(raw, "y", "t");
  if (kind === "circles") {
    return { kind, x, y, r: exprField(raw, "r", "t"), from, to, samples };
  }
  return { kind, x, y, from, to, samples, closed };
};

// Cheap look at the "kind" field only (no expression compiling) — the UI
// uses this to decide line-vs-placements layout without a full parse.
export const peekFunctionKind = (text: string): FunctionKind | null => {
  try {
    const raw: unknown = JSON.parse(text);
    if (isDict(raw) && (FUNCTION_KINDS as readonly unknown[]).includes(raw.kind)) {
      return raw.kind as FunctionKind;
    }
  } catch {
    /* not valid JSON yet — the user may still be typing */
  }
  return null;
};
