// UI layer — the ONLY place that touches the DOM. Wires controls to the pure
// core/render pipeline and re-renders on change. See ARCHITECTURE.md §3.

import { scene } from "../core/scene.js";
import type { Layer, Rect } from "../core/scene.js";
import { renderScene } from "../render/svg.js";
import { circleShape, squareShape } from "../core/shape.js";
import type { Shape } from "../core/shape.js";

// Importing these registers the generators/strategies as a side effect.
import { spiralGenerator } from "../generate/paths/spiral.js";
import type { SpiralParams } from "../generate/paths/spiral.js";
import { alongPathStrategy } from "../core/placement/along-path.js";
import type { AlongPathParams } from "../core/placement/along-path.js";
import { squareTessellation } from "../core/placement/tessellation/square.js";
import type { SquareTessParams } from "../core/placement/tessellation/square.js";
import type { SceneContext } from "../core/placement/strategy.js";

const BOUNDS: Rect = { x: 0, y: 0, width: 200, height: 200 };

type Mode = "along-path" | "tess-square";

const state = {
  mode: "along-path" as Mode,
  shapeName: "circle" as "circle" | "square",
  shapeSize: 5,
  spiral: { ...spiralGenerator.defaultParams } as SpiralParams,
  along: { ...alongPathStrategy.defaultParams } as AlongPathParams,
  tess: { ...squareTessellation.defaultParams } as SquareTessParams,
};

const makeShape = (): Shape =>
  state.shapeName === "circle"
    ? circleShape(state.shapeSize)
    : squareShape(state.shapeSize * 2);

const build = (): string => {
  const path = spiralGenerator.generate("spiral-main", state.spiral);
  const ctx: SceneContext = { bounds: BOUNDS, paths: { "spiral-main": path } };

  const layers: Layer[] = [];

  // Always show the spiral guide curve faintly when in along-path mode.
  if (state.mode === "along-path") {
    layers.push({
      id: "guide",
      shape: { id: "g", name: "guide", anchor: { x: 0, y: 0 }, source: "builtin", paths: [path] },
      points: { id: "single", placements: [{ position: { x: 0, y: 0 }, rotation: 0, scale: 1 }] },
      style: { fill: "none", stroke: "#bbb", strokeWidth: 0.4 },
      visible: true,
    });
  }

  const points =
    state.mode === "along-path"
      ? alongPathStrategy.generate({ ...state.along, pathId: "spiral-main" }, ctx)
      : squareTessellation.generate(state.tess, ctx);

  layers.push({
    id: "pattern",
    shape: makeShape(),
    points,
    visible: true,
  });

  return renderScene(scene(BOUNDS, layers));
};

// --- tiny control-builder helpers (DOM) ---

const controls = document.getElementById("controls")!;
const viewport = document.getElementById("viewport")!;

const rerender = () => {
  viewport.innerHTML = build();
};

const field = (label: string, control: HTMLElement): HTMLElement => {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const l = document.createElement("label");
  l.textContent = label;
  wrap.append(l, control);
  return wrap;
};

const slider = (
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  onInput: (v: number) => void,
): HTMLElement => {
  const input = document.createElement("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  const out = document.createElement("span");
  out.textContent = String(value);
  input.addEventListener("input", () => {
    const v = Number(input.value);
    out.textContent = String(v);
    onInput(v);
    rerender();
  });
  const row = document.createElement("div");
  row.className = "row";
  const l = document.createElement("label");
  l.textContent = label;
  row.append(l, out);
  const wrap = document.createElement("div");
  wrap.className = "field";
  wrap.append(row, input);
  return wrap;
};

const buildControls = () => {
  controls.innerHTML = "";
  const h = document.createElement("h1");
  h.textContent = "Pattern Maker";
  controls.append(h);

  // mode
  const modeSel = document.createElement("select");
  for (const [val, label] of [
    ["along-path", "Along path (spiral)"],
    ["tess-square", "Square tessellation"],
  ] as const) {
    const o = document.createElement("option");
    o.value = val; o.textContent = label;
    if (val === state.mode) o.selected = true;
    modeSel.append(o);
  }
  modeSel.addEventListener("change", () => {
    state.mode = modeSel.value as Mode;
    buildControls();
    rerender();
  });
  controls.append(field("Placement", modeSel));

  // shape
  const shapeSel = document.createElement("select");
  for (const name of ["circle", "square"] as const) {
    const o = document.createElement("option");
    o.value = name; o.textContent = name;
    if (name === state.shapeName) o.selected = true;
    shapeSel.append(o);
  }
  shapeSel.addEventListener("change", () => {
    state.shapeName = shapeSel.value as "circle" | "square";
    rerender();
  });
  controls.append(field("Shape", shapeSel));
  controls.append(slider("Shape size", state.shapeSize, 1, 20, 0.5, (v) => (state.shapeSize = v)));

  if (state.mode === "along-path") {
    controls.append(slider("Count", state.along.count, 2, 200, 1, (v) => (state.along.count = v)));
    controls.append(slider("Turns", state.spiral.turns, 0.5, 12, 0.5, (v) => (state.spiral.turns = v)));
    controls.append(slider("Growth / turn", state.spiral.growth, 1, 40, 1, (v) => (state.spiral.growth = v)));
  } else {
    controls.append(slider("Cell width", state.tess.cellWidth, 2, 50, 1, (v) => (state.tess.cellWidth = v)));
    controls.append(slider("Cell height", state.tess.cellHeight, 2, 50, 1, (v) => (state.tess.cellHeight = v)));
  }
};

buildControls();
rerender();
