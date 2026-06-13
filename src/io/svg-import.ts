// SVG shape import (§4.3). PURE parsing: SVG text → Shape. No DOM — the
// file-reading lives in the UI layer; this module is string → data and is
// unit-tested with real path-data fixtures.
//
// Scope (documented limitations):
//   - Only <path> elements are read; basic shapes (<rect>, <circle>, …) and
//     per-element `transform` attributes are ignored.
//   - Styling (fill/stroke) is ignored — colours come from the LAYER (§8).
//   - All path commands are supported: M/m L/l H/h V/v C/c S/s Q/q T/t A/a
//     Z/z. Arcs (A) are approximated with cubics (≤90° per cubic, the
//     standard 4/3·tan(Δ/4) construction — error well under 0.1%).
//   - The imported geometry is NORMALISED: bounding-box centre moved to the
//     anchor (origin) and scaled so the larger bbox dimension is 2 (unit
//     "radius" 1). The layer's shape size then scales it exactly like the
//     built-ins, fit-to-grid included.

import type { Vec2 } from "../core/vec2.js";
import type { Path, Segment } from "../core/path.js";
import { path as makePath } from "../core/path.js";
import type { Shape } from "../core/shape.js";
import { transformPath } from "../core/clip.js";
import { chain, scaling, translate } from "../core/transform.js";
import { flatten } from "../core/path-sampler.js";

// --- path-data tokenizer ---

const NUMBER = /-?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/y;
const COMMAND = /[MmLlHhVvCcSsQqTtAaZz]/;

type Tokens = { d: string; pos: number };

const skipSep = (t: Tokens): void => {
  while (t.pos < t.d.length && /[\s,]/.test(t.d[t.pos]!)) t.pos++;
};

const peekCommand = (t: Tokens): string | null => {
  skipSep(t);
  const ch = t.d[t.pos];
  return ch !== undefined && COMMAND.test(ch) ? ch : null;
};

const readNumber = (t: Tokens): number => {
  skipSep(t);
  NUMBER.lastIndex = t.pos;
  const m = NUMBER.exec(t.d);
  if (!m || m.index !== t.pos) {
    throw new Error(`SVG path data: expected a number at position ${t.pos}`);
  }
  t.pos = NUMBER.lastIndex;
  return parseFloat(m[0]);
};

// Arc flags are single characters and may be packed ("a1 1 0 011 0").
const readFlag = (t: Tokens): number => {
  skipSep(t);
  const ch = t.d[t.pos];
  if (ch !== "0" && ch !== "1") {
    throw new Error(`SVG path data: expected an arc flag at position ${t.pos}`);
  }
  t.pos++;
  return ch === "1" ? 1 : 0;
};

const hasMoreNumbers = (t: Tokens): boolean => {
  skipSep(t);
  if (t.pos >= t.d.length) return false;
  const ch = t.d[t.pos]!;
  return !COMMAND.test(ch);
};

// --- arc → cubic approximation (SVG endpoint parameterization, F.6) ---

const arcToCubics = (
  from: Vec2, rx0: number, ry0: number, xRotDeg: number,
  largeArc: number, sweep: number, to: Vec2,
): Segment[] => {
  if (rx0 === 0 || ry0 === 0 || (from.x === to.x && from.y === to.y)) {
    return [{ kind: "line", to }];
  }
  let rx = Math.abs(rx0), ry = Math.abs(ry0);
  const phi = (xRotDeg * Math.PI) / 180;
  const cosP = Math.cos(phi), sinP = Math.sin(phi);

  // F.6.5: to centre parameterization
  const dx = (from.x - to.x) / 2, dy = (from.y - to.y) / 2;
  const x1 = cosP * dx + sinP * dy;
  const y1 = -sinP * dx + cosP * dy;

  // F.6.6: scale radii up if the endpoints are too far apart
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }

  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const co = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (co * rx * y1) / ry;
  const cy1 = (-co * ry * x1) / rx;
  const cx = cosP * cx1 - sinP * cy1 + (from.x + to.x) / 2;
  const cy = sinP * cx1 + cosP * cy1 + (from.y + to.y) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / len)));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const t1 = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (sweep === 0 && dt > 0) dt -= 2 * Math.PI;
  if (sweep === 1 && dt < 0) dt += 2 * Math.PI;

  // split into ≤90° pieces, one cubic each
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (theta: number): { p: Vec2; d: Vec2 } => {
    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    return {
      p: {
        x: cx + rx * cosT * cosP - ry * sinT * sinP,
        y: cy + rx * cosT * sinP + ry * sinT * cosP,
      },
      d: {
        x: -rx * sinT * cosP - ry * cosT * sinP,
        y: -rx * sinT * sinP + ry * cosT * cosP,
      },
    };
  };

  const out: Segment[] = [];
  for (let i = 0; i < n; i++) {
    const a = at(t1 + i * step);
    const b = at(t1 + (i + 1) * step);
    out.push({
      kind: "cubic",
      c1: { x: a.p.x + k * a.d.x, y: a.p.y + k * a.d.y },
      c2: { x: b.p.x - k * b.d.x, y: b.p.y - k * b.d.y },
      to: i === n - 1 ? to : b.p, // land exactly on the endpoint
    });
  }
  return out;
};

// --- the path-data parser ---

// Parse one `d` attribute into sub-paths (a d may contain several M…Z runs).
export const parsePathData = (d: string, idPrefix = "svg"): Path[] => {
  const t: Tokens = { d, pos: 0 };
  const paths: Path[] = [];

  let start: Vec2 = { x: 0, y: 0 };   // current subpath start
  let cur: Vec2 = { x: 0, y: 0 };     // current point
  let segments: Segment[] = [];
  let began = false; // a subpath is open
  // previous control points for the S/T reflected shorthands
  const prev: { c2: Vec2 | null; q: Vec2 | null } = { c2: null, q: null };

  const finish = (closed: boolean): void => {
    if (began && segments.length > 0) {
      paths.push(makePath(`${idPrefix}-${paths.length}`, start, segments, closed));
    }
    segments = [];
    began = false;
  };

  const push = (s: Segment): void => {
    segments.push(s);
    cur = s.to;
    prev.c2 = s.kind === "cubic" ? s.c2 : null;
    prev.q = s.kind === "quad" ? s.c : null;
  };

  let cmd: string | null = null;
  for (;;) {
    const next = peekCommand(t);
    if (next) {
      cmd = next;
      t.pos++;
    } else {
      skipSep(t);
      if (t.pos >= t.d.length) break;
      if (cmd === null) throw new Error("SVG path data: must start with a command");
      // implicit repeat; an implicit command after M is L (after m is l)
      if (cmd === "M") cmd = "L";
      if (cmd === "m") cmd = "l";
    }

    const rel = cmd === cmd!.toLowerCase();
    const rx = () => (rel ? cur.x : 0) + readNumber(t);
    const ry = () => (rel ? cur.y : 0) + readNumber(t);

    switch (cmd!.toUpperCase()) {
      case "M": {
        finish(false);
        const x = rx(), y = ry();
        start = { x, y };
        cur = { x, y };
        began = true;
        prev.c2 = prev.q = null;
        break;
      }
      case "L":
        push({ kind: "line", to: { x: rx(), y: ry() } });
        break;
      case "H":
        push({ kind: "line", to: { x: (rel ? cur.x : 0) + readNumber(t), y: cur.y } });
        break;
      case "V":
        push({ kind: "line", to: { x: cur.x, y: (rel ? cur.y : 0) + readNumber(t) } });
        break;
      case "C": {
        const c1 = { x: rx(), y: ry() }, c2 = { x: rx(), y: ry() }, to = { x: rx(), y: ry() };
        push({ kind: "cubic", c1, c2, to });
        break;
      }
      case "S": {
        const r = prev.c2;
        const c1 = r ? { x: 2 * cur.x - r.x, y: 2 * cur.y - r.y } : { ...cur };
        const c2 = { x: rx(), y: ry() }, to = { x: rx(), y: ry() };
        push({ kind: "cubic", c1, c2, to });
        break;
      }
      case "Q": {
        const c = { x: rx(), y: ry() }, to = { x: rx(), y: ry() };
        push({ kind: "quad", c, to });
        break;
      }
      case "T": {
        const r = prev.q;
        const c = r ? { x: 2 * cur.x - r.x, y: 2 * cur.y - r.y } : { ...cur };
        push({ kind: "quad", c, to: { x: rx(), y: ry() } });
        break;
      }
      case "A": {
        const arx = readNumber(t), ary = readNumber(t), rot = readNumber(t);
        const large = readFlag(t), sweep = readFlag(t);
        const to = { x: rx(), y: ry() };
        const from = cur;
        for (const s of arcToCubics(from, arx, ary, rot, large, sweep, to)) push(s);
        break;
      }
      case "Z": {
        finish(true);
        cur = start;
        began = true; // Z without a following M continues from the start point
        break;
      }
    }

    // commands repeat while numbers remain (handled by the implicit-repeat
    // logic at the top of the loop); Z takes no numbers.
    if (cmd!.toUpperCase() === "Z" && !hasMoreNumbers(t) && !peekCommand(t)) break;
  }
  finish(false);
  return paths;
};

// --- SVG document → Shape ---

// All `d` attributes of <path> elements, no DOM (a tolerant regex is fine
// here: we only need the d strings, not a full XML parse).
export const extractPathData = (svgText: string): string[] => {
  const out: string[] = [];
  const re = /<path\b[^>]*?\bd\s*=\s*("([^"]*)"|'([^']*)')/gis;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svgText)) !== null) out.push(m[2] ?? m[3] ?? "");
  return out.filter((d) => d.trim().length > 0);
};

// Centre the bbox on the origin and scale the larger dimension to 2, so an
// imported shape has unit "radius" like the built-ins (the layer's shape
// size then multiplies it).
export const normalizePaths = (paths: Path[]): Path[] => {
  if (paths.length === 0) return paths;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of paths) {
    for (const pt of flatten(p).points) {
      minX = Math.min(minX, pt.x);
      maxX = Math.max(maxX, pt.x);
      minY = Math.min(minY, pt.y);
      maxY = Math.max(maxY, pt.y);
    }
  }
  const maxDim = Math.max(maxX - minX, maxY - minY);
  const t = chain(
    translate(-(minX + maxX) / 2, -(minY + maxY) / 2),
    scaling(maxDim > 0 ? 2 / maxDim : 1),
  );
  return paths.map((p) => transformPath(p, t));
};

// The full import: SVG text → normalised Shape. Throws if no path data found.
export const shapeFromSvg = (svgText: string, id: string, name: string): Shape => {
  const paths = extractPathData(svgText).flatMap((d, i) => parsePathData(d, `${id}-p${i}`));
  if (paths.length === 0) {
    throw new Error("No <path> data found in the SVG (only path elements are imported).");
  }
  return {
    id,
    name,
    paths: normalizePaths(paths),
    anchor: { x: 0, y: 0 },
    source: "imported-svg",
  };
};
