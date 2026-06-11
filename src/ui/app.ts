// UI layer — the ONLY place that touches the DOM. Placement/generator controls
// are AUTO-GENERATED from each module's ParamsSchema (§6); style properties
// can be driven by multi-stop loops OR by a loaded bitmap image (§8).

import { scene } from "../core/scene.js";
import type { Layer, Rect, Underlay } from "../core/scene.js";
import { renderScene } from "../render/svg.js";
import { circleShape, squareShape } from "../core/shape.js";
import type { Shape } from "../core/shape.js";
import { chain, scaling, translate, rotation } from "../core/transform.js";
import type { Transform } from "../core/transform.js";

// Importing these registers the generators/strategies as a side effect.
import { spiralGenerator } from "../generate/paths/spiral.js";
import type { SpiralParams } from "../generate/paths/spiral.js";
import { harmonographGenerator } from "../generate/paths/harmonograph.js";
import type { HarmonographParams } from "../generate/paths/harmonograph.js";
import { alongPathStrategy } from "../core/placement/along-path.js";
import type { AlongPathParams } from "../core/placement/along-path.js";
import { squareTessellation } from "../core/placement/tessellation/square.js";
import type { SquareTessParams } from "../core/placement/tessellation/square.js";
import { spiralPointsStrategy } from "../core/placement/spiral-points.js";
import type { SpiralPointsParams } from "../core/placement/spiral-points.js";
import type { SceneContext } from "../core/placement/strategy.js";

import type { Driver, LayerStyle, StyledProperty } from "../core/style/driver.js";
import { colorLoop, numberLoop } from "../core/style/loop.js";
import type { Ordering } from "../core/style/loop.js";
import type { Color } from "../core/style/color.js";
import type { BitmapField } from "../core/style/bitmap.js";
import { bitmapColor, bitmapScalar } from "../core/style/bitmap.js";

import {
  field, slider, selectControl, schemaControls,
  loopEditor, defaultLoop, pendulumEditor, numberRow, collapsible,
} from "./controls.js";
import type { LoopUIState } from "./controls.js";
import { loadImageFile } from "./bitmap-loader.js";
import type { LoadedImage } from "./bitmap-loader.js";

type Mode = "along-path" | "tess-square" | "styled-line" | "harmonograph" | "spiral-points";
type OrderingChoice = "index" | "distance";
type Source = "loop" | "bitmap";

const state = {
  mode: "harmonograph" as Mode,
  shapeName: "circle" as "circle" | "square",
  shapeSize: 5,
  spiral: { ...spiralGenerator.defaultParams } as SpiralParams,
  harmono: {
    ...harmonographGenerator.defaultParams,
    pendulums: harmonographGenerator.defaultParams.pendulums.map((p) => ({ ...p })),
  } as HarmonographParams,
  along: { ...alongPathStrategy.defaultParams } as AlongPathParams,
  tess: { ...squareTessellation.defaultParams } as SquareTessParams,
  spiralPts: { ...spiralPointsStrategy.defaultParams } as SpiralPointsParams,
  line: { pieces: 200 },
  ordering: "index" as OrderingChoice,
  // One independent loop per property. Colour doubles as fill (shapes) and
  // stroke (lines); size is shape scale; width is line stroke width.
  loops: {
    color: defaultLoop<Color>(true, "#3b6ea5", "#e0529c", 100),
    size: defaultLoop<number>(false, 0.5, 1.5, 20),
    opacity: defaultLoop<number>(false, 0.3, 1, 20),
    width: defaultLoop<number>(true, 0.5, 2.5, 150),
  },
  // which collapsible sections are open (persisted across panel rebuilds)
  open: {
    generator: true,
    pendulums: false,
    shape: true,
    bitmap: false,
    colour: true,
    sizewidth: false,
    opacity: false,
    order: false,
  } as Record<string, boolean>,
  // Each property's value source: its loop, or sampling the loaded bitmap.
  sources: {
    color: "loop" as Source,
    size: "loop" as Source,
    opacity: "loop" as Source,
    width: "loop" as Source,
  },
  // How a bitmap's brightness maps onto each numeric property.
  bitmapRange: {
    size: { min: 0.2, max: 1.5 },
    opacity: { min: 0.1, max: 1 },
    width: { min: 0.2, max: 4 },
  },
  // The loaded image and its placement in mm-space: centre position, width,
  // and rotation (moveable / resizable / rotatable, shown beneath the SVG).
  bitmap: {
    image: null as LoadedImage | null,
    name: "",
    url: "",
    cx: 100,
    cy: 100,
    widthMM: 200,
    rotationDeg: 0,
    show: true,
    opacity: 0.5,
  },
  // The drawing area in mm (drives the SVG viewBox) — user-resizable.
  canvas: { width: 200, height: 200 },
};

const canvasBounds = (): Rect =>
  ({ x: 0, y: 0, width: state.canvas.width, height: state.canvas.height });

// --- style assembly: per property, loop OR bitmap ---

const makeShape = (): Shape =>
  state.shapeName === "circle"
    ? circleShape(state.shapeSize)
    : squareShape(state.shapeSize * 2);

const makeOrdering = (): Ordering =>
  state.ordering === "distance"
    ? { kind: "distance", from: { x: state.canvas.width / 2, y: state.canvas.height / 2 } }
    : { kind: "index" };

// pixel-space → mm-space: scale to mm, centre on origin, rotate, move to (cx,cy).
// Used by BOTH the bitmap driver (sampling) and the visible underlay, so what
// the user sees beneath the artwork is exactly what drives the colours.
const bitmapTransform = (): Transform | null => {
  const b = state.bitmap;
  if (!b.image) return null;
  const pxToMM = b.widthMM / b.image.width;
  const hMM = b.image.height * pxToMM;
  return chain(
    scaling(pxToMM),
    translate(-b.widthMM / 2, -hMM / 2),
    rotation((b.rotationDeg * Math.PI) / 180),
    translate(b.cx, b.cy),
  );
};

const makeBitmapField = (): BitmapField | null => {
  const b = state.bitmap;
  const t = bitmapTransform();
  if (!b.image || !t) return null;
  return {
    pixels: b.image.pixels,
    width: b.image.width,
    height: b.image.height,
    transform: t,
  };
};

const makeUnderlay = (): Underlay | undefined => {
  const b = state.bitmap;
  const t = bitmapTransform();
  if (!b.image || !b.url || !b.show || !t) return undefined;
  return {
    href: b.url,
    widthPx: b.image.width,
    heightPx: b.image.height,
    transform: t,
    opacity: b.opacity,
  };
};

const loopProp = <T extends string | number>(
  loop: LoopUIState<T>,
  make: (l: LoopUIState<T>) => Driver<T>,
): StyledProperty<T> | undefined =>
  loop.enabled && loop.stops.length > 0 ? { driver: make(loop) } : undefined;

const colorDriver = (l: LoopUIState<Color>) =>
  colorLoop({
    stops: l.stops, loopLength: l.loopLength,
    mode: l.mode, easing: l.easing, ordering: makeOrdering(),
  });
const numberDriver = (l: LoopUIState<number>) =>
  numberLoop({
    stops: l.stops, loopLength: l.loopLength,
    mode: l.mode, easing: l.easing, ordering: makeOrdering(),
  });

const colorProperty = (): StyledProperty<Color> | undefined => {
  if (state.sources.color === "bitmap") {
    const f = makeBitmapField();
    if (f) {
      const fallback = state.loops.color.stops[0]?.value ?? "#888888";
      return { driver: bitmapColor(f, fallback) };
    }
    return undefined;
  }
  return loopProp(state.loops.color, colorDriver);
};

const numberProperty = (key: "size" | "opacity" | "width"): StyledProperty<number> | undefined => {
  if (state.sources[key] === "bitmap") {
    const f = makeBitmapField();
    if (f) return { driver: bitmapScalar(f, { ...state.bitmapRange[key] }) };
    return undefined;
  }
  return loopProp(state.loops[key], numberDriver);
};

const placementLayerStyle = (): LayerStyle => ({
  fill: colorProperty(),
  scale: numberProperty("size"),
  opacity: numberProperty("opacity"),
});

const lineLayerStyle = (): LayerStyle => ({
  stroke: colorProperty(),
  strokeWidth: numberProperty("width"),
  opacity: numberProperty("opacity"),
});

// --- scene assembly ---

const build = (): string => {
  const bounds = canvasBounds();
  const underlay = makeUnderlay();
  const layers: Layer[] = [];

  if (state.mode === "harmonograph") {
    // C1-smooth cubics; split per segment so every piece meets head-on.
    const path = harmonographGenerator.generate("harmono", state.harmono);
    layers.push({
      kind: "stroked-path",
      id: "harmono-line",
      path,
      split: "segment",
      pieces: 0,
      layerStyle: lineLayerStyle(),
      visible: true,
    });
    return renderScene(scene(bounds, layers, underlay));
  }

  const path = spiralGenerator.generate("spiral-main", state.spiral);
  const ctx: SceneContext = { bounds, paths: { "spiral-main": path } };

  if (state.mode === "styled-line") {
    layers.push({
      kind: "stroked-path",
      id: "line",
      path,
      split: "arc",
      pieces: state.line.pieces,
      layerStyle: lineLayerStyle(),
      visible: true,
    });
    return renderScene(scene(bounds, layers, underlay));
  }

  if (state.mode === "along-path") {
    layers.push({
      kind: "placements",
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
      : state.mode === "spiral-points"
        ? spiralPointsStrategy.generate(state.spiralPts, ctx)
        : squareTessellation.generate(state.tess, ctx);

  layers.push({
    kind: "placements",
    id: "pattern",
    shape: makeShape(),
    points,
    layerStyle: placementLayerStyle(),
    visible: true,
  });

  return renderScene(scene(bounds, layers, underlay));
};

// --- wiring ---

const controls = document.getElementById("controls")!;
const viewport = document.getElementById("viewport")!;

const rerender = () => {
  viewport.innerHTML = build();
};

const isLineMode = () => state.mode === "styled-line" || state.mode === "harmonograph";

// One style property block: source select (loop/bitmap) + the matching editor.
const propertyBlock = (
  title: string,
  key: "color" | "size" | "opacity" | "width",
  valueKind: { kind: "color" } | { kind: "number"; min: number; max: number; step: number },
): HTMLElement => {
  const wrap = document.createElement("div");

  const rebuild = () => {
    wrap.innerHTML = "";
    wrap.append(
      selectControl(`${title} source`, state.sources[key], [
        ["loop", "Loop / stops"],
        ["bitmap", "Bitmap image"],
      ] as const, (v) => {
        state.sources[key] = v;
        rebuild();
        rerender();
      }),
    );

    if (state.sources[key] === "loop") {
      wrap.append(loopEditor(title, state.loops[key] as LoopUIState<string | number>, valueKind, rerender));
    } else if (!state.bitmap.image) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "Load an image in the Bitmap guide section above.";
      wrap.append(hint);
    } else if (key !== "color") {
      const box = document.createElement("div");
      box.className = "loop-editor";
      const r = state.bitmapRange[key];
      box.append(
        numberRow("Value at black", r.min, 0.05, (v) => { r.min = v; rerender(); }),
        numberRow("Value at white", r.max, 0.05, (v) => { r.max = v; rerender(); }),
      );
      wrap.append(box);
    }
  };

  rebuild();
  return wrap;
};

const bitmapSection = (): HTMLElement => {
  const wrap = document.createElement("div");
  const b = state.bitmap;

  const rebuild = () => {
    wrap.innerHTML = "";

    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/*";
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      b.image = await loadImageFile(f);
      b.name = f.name;
      if (b.url) URL.revokeObjectURL(b.url);
      b.url = URL.createObjectURL(f);
      // span the canvas by default, centred
      b.widthMM = state.canvas.width;
      b.cx = state.canvas.width / 2;
      b.cy = state.canvas.height / 2;
      b.rotationDeg = 0;
      rebuild();
      rerender();
    });
    wrap.append(field(b.image ? `Image: ${b.name}` : "Load image", file));

    if (b.image) {
      const show = document.createElement("input");
      show.type = "checkbox";
      show.checked = b.show;
      show.addEventListener("change", () => { b.show = show.checked; rerender(); });
      const showLabel = document.createElement("label");
      showLabel.className = "check";
      showLabel.append(show, document.createTextNode(" Show beneath drawing"));
      const showField = document.createElement("div");
      showField.className = "field";
      showField.append(showLabel);
      wrap.append(showField);

      wrap.append(
        slider("Image opacity", b.opacity, 0.05, 1, 0.05, (v) => { b.opacity = v; rerender(); }),
        slider("Centre X (mm)", b.cx, -200, 400, 1, (v) => { b.cx = v; rerender(); }),
        slider("Centre Y (mm)", b.cy, -200, 400, 1, (v) => { b.cy = v; rerender(); }),
        slider("Width (mm)", b.widthMM, 10, 600, 5, (v) => { b.widthMM = v; rerender(); }),
        slider("Rotation (°)", b.rotationDeg, -180, 180, 1, (v) => { b.rotationDeg = v; rerender(); }),
      );

      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "On the canvas: drag = move · shift+drag = rotate · scroll = resize";
      wrap.append(hint);
    }
  };

  rebuild();
  return wrap;
};

// --- direct manipulation of the guide image on the canvas ---

const screenToMM = (clientX: number, clientY: number): { x: number; y: number } | null => {
  const svgEl = viewport.querySelector("svg");
  if (!svgEl) return null;
  const r = svgEl.getBoundingClientRect();
  const bnd = canvasBounds();
  const s = Math.min(r.width / bnd.width, r.height / bnd.height);
  if (s <= 0) return null;
  const ox = r.left + (r.width - bnd.width * s) / 2;
  const oy = r.top + (r.height - bnd.height * s) / 2;
  return { x: (clientX - ox) / s, y: (clientY - oy) / s };
};

// Rebuild the control panel shortly after direct manipulation ends, so the
// sliders catch up with the dragged values.
let syncTimer: number | undefined;
const syncControlsSoon = () => {
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(buildControls, 250);
};

const attachImageInteractions = () => {
  type DragState = {
    mode: "move" | "rotate";
    startMM: { x: number; y: number };
    startCx: number; startCy: number;
    startRot: number; startAngle: number;
  };
  let drag: DragState | null = null;

  viewport.addEventListener("pointerdown", (e) => {
    const b = state.bitmap;
    if (!b.image || !b.show) return;
    const mm = screenToMM(e.clientX, e.clientY);
    if (!mm) return;
    drag = e.shiftKey
      ? {
          mode: "rotate", startMM: mm,
          startCx: b.cx, startCy: b.cy,
          startRot: b.rotationDeg,
          startAngle: Math.atan2(mm.y - b.cy, mm.x - b.cx),
        }
      : {
          mode: "move", startMM: mm,
          startCx: b.cx, startCy: b.cy,
          startRot: b.rotationDeg, startAngle: 0,
        };
    viewport.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  viewport.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const b = state.bitmap;
    const mm = screenToMM(e.clientX, e.clientY);
    if (!mm) return;
    if (drag.mode === "move") {
      b.cx = drag.startCx + (mm.x - drag.startMM.x);
      b.cy = drag.startCy + (mm.y - drag.startMM.y);
    } else {
      const a = Math.atan2(mm.y - drag.startCy, mm.x - drag.startCx);
      b.rotationDeg = drag.startRot + ((a - drag.startAngle) * 180) / Math.PI;
    }
    rerender();
  });

  const endDrag = () => {
    if (!drag) return;
    drag = null;
    syncControlsSoon();
  };
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);

  viewport.addEventListener(
    "wheel",
    (e) => {
      const b = state.bitmap;
      if (!b.image || !b.show) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.001);
      b.widthMM = Math.min(2000, Math.max(5, b.widthMM * factor));
      rerender();
      syncControlsSoon();
    },
    { passive: false },
  );
};

const buildControls = () => {
  controls.innerHTML = "";
  const h = document.createElement("h1");
  h.textContent = "Pattern Maker";
  controls.append(h);

  const modeSel = document.createElement("select");
  for (const [val, label] of [
    ["harmonograph", "Harmonograph line"],
    ["styled-line", "Styled line (spiral)"],
    ["along-path", "Along path (spiral)"],
    ["spiral-points", "Spiral points (phyllotaxis)"],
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
  controls.append(field("Pattern type", modeSel));

  const open = state.open;

  if (!isLineMode()) {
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
    controls.append(
      collapsible("Shape", open, "shape",
        field("Shape", shapeSel),
        slider("Shape size", state.shapeSize, 1, 20, 0.5, (v) => {
          state.shapeSize = v;
          rerender();
        }),
      ),
    );
  }

  // auto-generated controls, straight from each module's ParamsSchema
  if (state.mode === "harmonograph") {
    controls.append(
      collapsible(harmonographGenerator.label, open, "generator",
        ...schemaControls(harmonographGenerator.schema, state.harmono, rerender)),
      collapsible("Pendulums", open, "pendulums",
        pendulumEditor(state.harmono.pendulums, rerender)),
    );
  }
  if (state.mode === "along-path" || state.mode === "styled-line") {
    const extras: HTMLElement[] = [];
    if (state.mode === "styled-line") {
      extras.push(
        slider("Pieces", state.line.pieces, 10, 600, 10, (v) => {
          state.line.pieces = v;
          rerender();
        }),
      );
    }
    controls.append(
      collapsible(spiralGenerator.label, open, "generator",
        ...schemaControls(spiralGenerator.schema, state.spiral, rerender), ...extras),
    );
  }
  if (state.mode === "along-path" && alongPathStrategy.schema) {
    controls.append(
      collapsible(alongPathStrategy.label, open, "placement",
        ...schemaControls(alongPathStrategy.schema, state.along, rerender)),
    );
  }
  if (state.mode === "tess-square" && squareTessellation.schema) {
    controls.append(
      collapsible(squareTessellation.label, open, "generator",
        ...schemaControls(squareTessellation.schema, state.tess, rerender)),
    );
  }
  if (state.mode === "spiral-points" && spiralPointsStrategy.schema) {
    controls.append(
      collapsible(spiralPointsStrategy.label, open, "generator",
        ...schemaControls(spiralPointsStrategy.schema, state.spiralPts, rerender)),
    );
  }

  // drawing area size
  controls.append(
    collapsible("Canvas", open, "canvas",
      numberRow("Width (mm)", state.canvas.width, 10, (v) => {
        state.canvas.width = Math.max(10, v);
        rerender();
      }),
      numberRow("Height (mm)", state.canvas.height, 10, (v) => {
        state.canvas.height = Math.max(10, v);
        rerender();
      }),
    ),
  );

  // bitmap guide (image source for any property, shown beneath the drawing)
  controls.append(collapsible("Bitmap guide", open, "bitmap", bitmapSection()));

  // style properties — each driven by its own loop or by the bitmap
  controls.append(
    collapsible("Colour", open, "colour", propertyBlock("Colour", "color", { kind: "color" })),
  );
  controls.append(
    isLineMode()
      ? collapsible("Line width", open, "sizewidth",
          propertyBlock("Line width", "width", { kind: "number", min: 0.1, max: 8, step: 0.1 }))
      : collapsible("Size", open, "sizewidth",
          propertyBlock("Size", "size", { kind: "number", min: 0.1, max: 3, step: 0.05 })),
  );
  controls.append(
    collapsible("Opacity", open, "opacity",
      propertyBlock("Opacity", "opacity", { kind: "number", min: 0, max: 1, step: 0.05 })),
  );

  if (!isLineMode()) {
    controls.append(
      collapsible("Loop order", open, "order",
        selectControl("Loop order", state.ordering, [
          ["index", "Placement order"],
          ["distance", "Distance from centre"],
        ] as const, (v) => {
          state.ordering = v;
          rerender();
        })),
    );
  }
};

attachImageInteractions();
buildControls();
rerender();
