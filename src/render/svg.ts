// Pure Scene -> SVG string renderer. Reads core data only; no DOM dependency,
// so on-screen preview and file export share this one path. See ARCHITECTURE.md §7.

import type { Scene, Layer, PlacementLayer, StrokedPathLayer, Rect } from "../core/scene.js";
import type { Shape, Style } from "../core/shape.js";
import type { Path } from "../core/path.js";
import type { Placement } from "../core/pointset.js";
import { fromTRS, apply, identity } from "../core/transform.js";
import type { Transform } from "../core/transform.js";
import { transformPath, clipPathToRect, pathFullyInside } from "../core/clip.js";
import type { ModulationContext } from "../core/style/driver.js";
import { evaluateStyle } from "../core/style/driver.js";
import { splitByArcLength } from "../core/path-sampler.js";
import type { Vec2 } from "../core/vec2.js";

const fmt = (n: number) => Number(n.toFixed(3)).toString();

// One Path -> an SVG path `d` string, with every point pushed through `t`.
const pathToD = (path: Path, t: Transform): string => {
  const m = (x: number, y: number) => {
    const p = apply(t, { x, y });
    return `${fmt(p.x)} ${fmt(p.y)}`;
  };
  const s = apply(t, path.start);
  let d = `M ${fmt(s.x)} ${fmt(s.y)}`;
  for (const seg of path.segments) {
    switch (seg.kind) {
      case "line":
        d += ` L ${m(seg.to.x, seg.to.y)}`;
        break;
      case "quad":
        d += ` Q ${m(seg.c.x, seg.c.y)} ${m(seg.to.x, seg.to.y)}`;
        break;
      case "cubic":
        d += ` C ${m(seg.c1.x, seg.c1.y)} ${m(seg.c2.x, seg.c2.y)} ${m(seg.to.x, seg.to.y)}`;
        break;
    }
  }
  if (path.closed) d += " Z";
  return d;
};

const styleAttrs = (s: Style | undefined): string => {
  const fill = s?.fill ?? "none";
  const stroke = s?.stroke ?? "none";
  const sw = s?.strokeWidth ?? 0;
  const op = s?.opacity ?? 1;
  return `fill="${fill}" stroke="${stroke}" stroke-width="${fmt(sw)}" opacity="${fmt(op)}"`;
};

const renderPlacement = (
  shape: Shape,
  p: Placement,
  style: Style | undefined,
  edge?: { mode: "clip" | "trim" },
  bounds?: Rect,
): string => {
  const t = fromTRS(p.position, p.rotation, p.scale);
  const merged = style ?? shape.defaultStyle;

  if (edge && bounds) {
    // Geometric edge handling (§5.2): work on the placed (world-space) paths.
    const world = shape.paths.map((path) => transformPath(path, t));
    if (edge.mode === "trim") {
      // Drop the shape if any part truly crosses the bounds; otherwise
      // render normally (true curves intact).
      if (!world.every((path) => pathFullyInside(path, bounds))) return "";
    } else {
      const clipped = world.flatMap((path) => clipPathToRect(path, bounds));
      if (clipped.length === 0) return "";
      const ds = clipped.map((path) => `<path d="${pathToD(path, identity)}" />`).join("");
      return `<g ${styleAttrs(merged)}>${ds}</g>`;
    }
  }

  const ds = shape.paths.map((path) => `<path d="${pathToD(path, t)}" />`).join("");
  return `<g ${styleAttrs(merged)}>${ds}</g>`;
};

const renderPlacementLayer = (layer: PlacementLayer, bounds: Rect): string => {
  const base = layer.style ?? layer.shape.defaultStyle;

  if (!layer.layerStyle) {
    return layer.points.placements
      .map((p) => renderPlacement(layer.shape, p, layer.style, layer.edge, bounds))
      .join("");
  }

  // Modulated: evaluate each property's driver once per placement; properties
  // without a driver fall back to the base style.
  const ctx: ModulationContext = { placements: layer.points.placements, bounds };
  return layer.points.placements
    .map((p, i) => {
      const ev = evaluateStyle(layer.layerStyle!, p, i, ctx);
      const placed: Placement = {
        ...p,
        position: {                                 // driver offsets add (jiggle)
          x: p.position.x + (ev.offsetX ?? 0),
          y: p.position.y + (ev.offsetY ?? 0),
        },
        rotation: p.rotation + (ev.rotation ?? 0), // driver rotation adds
        scale: p.scale * (ev.scale ?? 1),          // driver scale multiplies
      };
      const style: Style = {
        fill: ev.fill ?? base?.fill,
        stroke: ev.stroke ?? base?.stroke,
        strokeWidth: ev.strokeWidth ?? base?.strokeWidth,
        opacity: ev.opacity ?? base?.opacity,
      };
      return renderPlacement(layer.shape, placed, style, layer.edge, bounds);
    })
    .join("");
};

// One drawable piece of a continuous line: its `d` string plus a virtual
// placement (index/t/position) so the SAME drivers/loops apply to pieces.
type LinePiece = { d: string; placement: Placement };

const polyToD = (pts: Vec2[]): string =>
  pts.map((p, i) => `${i === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`).join(" ");

// "arc" split: flatten and cut into equal arc-length polyline chunks.
const arcPieces = (layer: StrokedPathLayer): LinePiece[] =>
  splitByArcLength(layer.path, Math.max(1, Math.floor(layer.pieces))).map((piece) => {
    const mid = piece.points[Math.floor(piece.points.length / 2)]!;
    return {
      d: polyToD(piece.points),
      placement: { position: mid, rotation: 0, scale: 1, t: (piece.t0 + piece.t1) / 2 },
    };
  });

// "segment" split: one piece per path segment, emitted with its TRUE curve
// command (C/Q/L). Adjacent pieces share an endpoint, and for smooth
// (Catmull-Rom-built) paths also the tangent there — so each drawn piece
// meets the next precisely head-on. No flattening, no chords.
const segmentPieces = (layer: StrokedPathLayer): LinePiece[] => {
  const { path } = layer;
  const n = path.segments.length;
  const out: LinePiece[] = [];
  let from = path.start;
  path.segments.forEach((seg, i) => {
    let d = `M ${fmt(from.x)} ${fmt(from.y)}`;
    switch (seg.kind) {
      case "line":
        d += ` L ${fmt(seg.to.x)} ${fmt(seg.to.y)}`;
        break;
      case "quad":
        d += ` Q ${fmt(seg.c.x)} ${fmt(seg.c.y)} ${fmt(seg.to.x)} ${fmt(seg.to.y)}`;
        break;
      case "cubic":
        d += ` C ${fmt(seg.c1.x)} ${fmt(seg.c1.y)} ${fmt(seg.c2.x)} ${fmt(seg.c2.y)} ${fmt(seg.to.x)} ${fmt(seg.to.y)}`;
        break;
    }
    const mid = { x: (from.x + seg.to.x) / 2, y: (from.y + seg.to.y) / 2 };
    out.push({
      d,
      placement: { position: mid, rotation: 0, scale: 1, t: n <= 1 ? 0 : (i + 0.5) / n },
    });
    from = seg.to;
  });
  return out;
};

// A continuous curve drawn as many sub-curves, each with its own stroke
// colour/width/opacity, so the values graduate along what reads as one line.
const renderStrokedPathLayer = (layer: StrokedPathLayer, bounds: Rect): string => {
  const pieces = layer.split === "segment" ? segmentPieces(layer) : arcPieces(layer);
  const placements = pieces.map((p) => p.placement);
  const ctx: ModulationContext = { placements, bounds };

  return pieces
    .map((piece, i) => {
      const ev = evaluateStyle(layer.layerStyle, piece.placement, i, ctx);
      const stroke = ev.stroke ?? "#000000";
      const sw = ev.strokeWidth ?? 1;
      const op = ev.opacity ?? 1;
      return (
        `<path d="${piece.d}" fill="none" stroke="${stroke}" ` +
        `stroke-width="${fmt(sw)}" opacity="${fmt(op)}" stroke-linecap="round" />`
      );
    })
    .join("");
};

const renderLayer = (layer: Layer, bounds: Rect): string => {
  if (!layer.visible) return "";
  const body =
    layer.kind === "stroked-path"
      ? renderStrokedPathLayer(layer, bounds)
      : renderPlacementLayer(layer, bounds);
  return `<g data-layer="${layer.id}">${body}</g>`;
};

// The guide image, drawn first so every layer sits on top of it. Its
// transform is the SAME pixel→mm matrix the bitmap driver samples with.
const renderUnderlay = (u: NonNullable<Scene["underlay"]>): string => {
  const t = u.transform;
  const matrix = `matrix(${fmt(t.a)} ${fmt(t.b)} ${fmt(t.c)} ${fmt(t.d)} ${fmt(t.e)} ${fmt(t.f)})`;
  return (
    `<image href="${u.href}" width="${fmt(u.widthPx)}" height="${fmt(u.heightPx)}" ` +
    `opacity="${fmt(u.opacity)}" preserveAspectRatio="none" transform="${matrix}" />`
  );
};

export const renderScene = (s: Scene): string => {
  const { bounds } = s;
  const view = `${fmt(bounds.x)} ${fmt(bounds.y)} ${fmt(bounds.width)} ${fmt(bounds.height)}`;
  const underlay = s.underlay ? renderUnderlay(s.underlay) : "";
  const layers = s.layers.map((l) => renderLayer(l, s.bounds)).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" ` +
    `width="${fmt(bounds.width)}mm" height="${fmt(bounds.height)}mm">` +
    underlay +
    layers +
    `</svg>`
  );
};
