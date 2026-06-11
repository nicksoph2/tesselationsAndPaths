// Pure Scene -> SVG string renderer. Reads core data only; no DOM dependency,
// so on-screen preview and file export share this one path. See ARCHITECTURE.md §7.

import type { Scene, Layer } from "../core/scene.js";
import type { Shape, Style } from "../core/shape.js";
import type { Path } from "../core/path.js";
import type { Placement } from "../core/pointset.js";
import { fromTRS, apply } from "../core/transform.js";
import type { Transform } from "../core/transform.js";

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

const renderPlacement = (shape: Shape, p: Placement, style: Style | undefined): string => {
  const t = fromTRS(p.position, p.rotation, p.scale);
  const ds = shape.paths.map((path) => `<path d="${pathToD(path, t)}" />`).join("");
  const merged = style ?? shape.defaultStyle;
  return `<g ${styleAttrs(merged)}>${ds}</g>`;
};

const renderLayer = (layer: Layer): string => {
  if (!layer.visible) return "";
  const body = layer.points.placements
    .map((p) => renderPlacement(layer.shape, p, layer.style))
    .join("");
  return `<g data-layer="${layer.id}">${body}</g>`;
};

export const renderScene = (s: Scene): string => {
  const { bounds } = s;
  const view = `${fmt(bounds.x)} ${fmt(bounds.y)} ${fmt(bounds.width)} ${fmt(bounds.height)}`;
  const layers = s.layers.map(renderLayer).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" ` +
    `width="${fmt(bounds.width)}mm" height="${fmt(bounds.height)}mm">` +
    layers +
    `</svg>`
  );
};
