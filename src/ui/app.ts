// UI layer — the ONLY place that touches the DOM. Placement/generator controls
// are AUTO-GENERATED from each module's ParamsSchema (§6); style properties
// can be driven by multi-stop loops OR by a loaded bitmap image (§8).
//
// The composition is MULTI-LAYER: state.layers holds the parametric state of
// every pattern layer (the LayerState shape from io/scene-file, which is also
// the save format §9); the control panel edits the ACTIVE layer, and build()
// renders all visible layers in order, sharing one scene-level bitmap guide.

import { scene } from "../core/scene.js";
import type { Layer, Rect, Underlay } from "../core/scene.js";
import { renderScene } from "../render/svg.js";
import { circleShape, squareShape, triangleShape, hexagonShape } from "../core/shape.js";
import type { Shape } from "../core/shape.js";
import { chain, scaling, translate, rotation } from "../core/transform.js";
import type { Transform } from "../core/transform.js";

// Importing these registers the generators/strategies as a side effect.
import { spiralGenerator } from "../generate/paths/spiral.js";
import { harmonographGenerator } from "../generate/paths/harmonograph.js";
import { alongPathStrategy } from "../core/placement/along-path.js";
import { squareTessellation } from "../core/placement/tessellation/square.js";
import { triangleTessellation } from "../core/placement/tessellation/triangular.js";
import { hexTessellation } from "../core/placement/tessellation/hex.js";
import { brickTessellation } from "../core/placement/tessellation/brick.js";
import { spiralPointsStrategy } from "../core/placement/spiral-points.js";
import { isGeometricEdgeMode } from "../core/placement/edge-handling.js";
import type { SceneContext } from "../core/placement/strategy.js";

import type { Driver, LayerStyle, StyledProperty } from "../core/style/driver.js";
import { colorLoop, numberLoop } from "../core/style/loop.js";
import type { Ordering } from "../core/style/loop.js";
import type { Color } from "../core/style/color.js";
import type { BitmapField } from "../core/style/bitmap.js";
import { bitmapColor, bitmapScalar } from "../core/style/bitmap.js";
import { jiggleNumber, jiggleColor, JIGGLE_SALT } from "../core/style/jiggle.js";

import type { LayerState, LayerMode, ShapeName, SceneDocument } from "../io/scene-file.js";
import { newLayerState, mergeLayer, serializeScene, parseScene, SHAPE_NAMES } from "../io/scene-file.js";
import { PRESETS } from "../io/presets.js";

import {
  field, slider, selectControl, checkbox, schemaControls,
  loopEditor, pendulumEditor, numberRow, collapsible,
} from "./controls.js";
import type { LoopUIState } from "./controls.js";
import { loadImageFile, imageFromDataUrl } from "./bitmap-loader.js";
import type { LoadedImage } from "./bitmap-loader.js";

const firstLayer = newLayerState("Layer 1");

const state = {
  layers: [firstLayer] as LayerState[],
  activeId: firstLayer.id,
  // which collapsible sections are open (persisted across panel rebuilds)
  open: {
    layers: true,
    generator: true,
    pendulums: false,
    shape: true,
    bitmap: false,
    colour: true,
    sizewidth: false,
    opacity: false,
    jiggle: false,
    order: false,
    file: true,
  } as Record<string, boolean>,
  // The loaded guide image (SCENE-level, shared by all layers) and its
  // placement in mm-space: centre position, width, rotation.
  bitmap: {
    image: null as LoadedImage | null,
    name: "",
    dataUrl: "",
    cx: 100,
    cy: 100,
    widthMM: 200,
    rotationDeg: 0,
    show: true,
    opacity: 0.5,
  },
  // Whether scene saves and SVG exports carry the guide image.
  includeImage: true,
  // Panel mode: simple (default) hides the power-user sections.
  advanced: false,
  // The drawing area in mm (drives the SVG viewBox) — user-resizable.
  canvas: { width: 200, height: 200 },
};

const active = (): LayerState =>
  state.layers.find((l) => l.id === state.activeId) ?? state.layers[0]!;

const canvasBounds = (): Rect =>
  ({ x: 0, y: 0, width: state.canvas.width, height: state.canvas.height });

// --- style assembly: per property, loop OR bitmap ---

const isTessMode = (ls: LayerState): boolean =>
  ls.mode === "tess-square" || ls.mode === "tess-triangle" ||
  ls.mode === "tess-hex" || ls.mode === "tess-brick";

// With fit-to-grid on, derive the shape size from the cell size so the
// MATCHING polygon tiles edge-to-edge: square ↔ square grid, apex-up
// triangle ↔ triangle grid (circumradius = side/√3), pointy-top hexagon ↔
// hex grid (circumradius = side). Other shapes just fill their cell.
const fittedSize = (ls: LayerState): number | null => {
  if (!ls.fitToGrid) return null;
  switch (ls.mode) {
    case "tess-square": return Math.min(ls.tess.cellWidth, ls.tess.cellHeight) / 2;
    case "tess-triangle": return ls.tri.side / Math.sqrt(3);
    case "tess-hex": return ls.hex.side;
    case "tess-brick": return Math.min(ls.brick.cellWidth, ls.brick.cellHeight) / 2;
    default: return null;
  }
};

const makeShape = (ls: LayerState): Shape => {
  const size = fittedSize(ls) ?? ls.shapeSize; // circle radius / square half-width / polygon circumradius
  switch (ls.shapeName) {
    case "circle": return circleShape(size, `${ls.id}-circle`);
    case "square": return squareShape(size * 2, `${ls.id}-square`);
    case "triangle": return triangleShape(size, `${ls.id}-triangle`);
    case "hexagon": return hexagonShape(size, `${ls.id}-hexagon`);
  }
};

const makeOrdering = (ls: LayerState): Ordering =>
  ls.ordering === "distance"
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
  if (!b.image || !b.dataUrl || !b.show || !t) return undefined;
  return {
    href: b.dataUrl,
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

const colorProperty = (ls: LayerState): StyledProperty<Color> | undefined => {
  if (ls.sources.color === "bitmap") {
    const f = makeBitmapField();
    if (f) {
      const fallback = ls.loops.color.stops[0]?.value ?? "#888888";
      return { driver: bitmapColor(f, fallback) };
    }
    return undefined;
  }
  return loopProp(ls.loops.color, (l) =>
    colorLoop({
      stops: l.stops, loopLength: l.loopLength,
      mode: l.mode, easing: l.easing, ordering: makeOrdering(ls),
    }),
  );
};

const numberProperty = (
  ls: LayerState,
  key: "size" | "opacity" | "width",
): StyledProperty<number> | undefined => {
  if (ls.sources[key] === "bitmap") {
    const f = makeBitmapField();
    if (f) return { driver: bitmapScalar(f, { ...ls.bitmapRange[key] }) };
    return undefined;
  }
  return loopProp(ls.loops[key], (l) =>
    numberLoop({
      stops: l.stops, loopLength: l.loopLength,
      mode: l.mode, easing: l.easing, ordering: makeOrdering(ls),
    }),
  );
};

// Wrap each property's driver (or its absence) in the layer's jiggle, so the
// seeded random variation composes with loops and bitmaps. Amount 0 = no wrap.
const applyJiggle = (ls: LayerState, style: LayerStyle, kind: "placements" | "line"): LayerStyle => {
  const j = ls.jiggle;
  const out: LayerStyle = { ...style };
  const fallbackColor = ls.loops.color.stops[0]?.value ?? "#888888";

  if (j.colour > 0) {
    const key = kind === "line" ? "stroke" : "fill";
    out[key] = {
      driver: jiggleColor(out[key]?.driver, fallbackColor,
        { seed: j.seed, amountDeg: j.colour, salt: JIGGLE_SALT.colour }),
    };
  }
  if (j.size > 0) {
    if (kind === "line") {
      out.strokeWidth = {
        driver: jiggleNumber(out.strokeWidth?.driver, 1,
          { seed: j.seed, amount: j.size, salt: JIGGLE_SALT.width, mode: "multiply", clamp: { min: 0.01, max: 100 } }),
      };
    } else {
      out.scale = {
        driver: jiggleNumber(out.scale?.driver, 1,
          { seed: j.seed, amount: j.size, salt: JIGGLE_SALT.size, mode: "multiply", clamp: { min: 0.01, max: 100 } }),
      };
    }
  }
  if (j.opacity > 0) {
    out.opacity = {
      driver: jiggleNumber(out.opacity?.driver, 1,
        { seed: j.seed, amount: j.opacity, salt: JIGGLE_SALT.opacity, mode: "add", clamp: { min: 0, max: 1 } }),
    };
  }
  if (j.position > 0 && kind === "placements") {
    out.offsetX = {
      driver: jiggleNumber(undefined, 0,
        { seed: j.seed, amount: j.position, salt: JIGGLE_SALT.x, mode: "add" }),
    };
    out.offsetY = {
      driver: jiggleNumber(undefined, 0,
        { seed: j.seed, amount: j.position, salt: JIGGLE_SALT.y, mode: "add" }),
    };
  }
  return out;
};

const placementLayerStyle = (ls: LayerState): LayerStyle =>
  applyJiggle(ls, {
    fill: colorProperty(ls),
    scale: numberProperty(ls, "size"),
    opacity: numberProperty(ls, "opacity"),
  }, "placements");

const lineLayerStyle = (ls: LayerState): LayerStyle =>
  applyJiggle(ls, {
    stroke: colorProperty(ls),
    strokeWidth: numberProperty(ls, "width"),
    opacity: numberProperty(ls, "opacity"),
  }, "line");

// --- scene assembly ---

// One UI layer state → the core Layer(s) it contributes (ids prefixed with
// the layer id so multiple layers never collide).
const coreLayers = (ls: LayerState): Layer[] => {
  const bounds = canvasBounds();
  const out: Layer[] = [];

  if (ls.mode === "harmonograph") {
    // C1-smooth cubics; split per segment so every piece meets head-on.
    const path = harmonographGenerator.generate(`${ls.id}-harmono`, ls.harmono);
    out.push({
      kind: "stroked-path",
      id: `${ls.id}-line`,
      path,
      split: "segment",
      pieces: 0,
      layerStyle: lineLayerStyle(ls),
      visible: ls.visible,
    });
    return out;
  }

  const pathId = `${ls.id}-spiral`;
  const path = spiralGenerator.generate(pathId, ls.spiral);
  const ctx: SceneContext = { bounds, paths: { [pathId]: path } };

  if (ls.mode === "styled-line") {
    out.push({
      kind: "stroked-path",
      id: `${ls.id}-styled-line`,
      path,
      split: "arc",
      pieces: ls.line.pieces,
      layerStyle: lineLayerStyle(ls),
      visible: ls.visible,
    });
    return out;
  }

  if (ls.mode === "along-path") {
    out.push({
      kind: "placements",
      id: `${ls.id}-guide`,
      shape: { id: `${ls.id}-g`, name: "guide", anchor: { x: 0, y: 0 }, source: "builtin", paths: [path] },
      points: { id: `${ls.id}-single`, placements: [{ position: { x: 0, y: 0 }, rotation: 0, scale: 1 }] },
      style: { fill: "none", stroke: "#bbb", strokeWidth: 0.4 },
      visible: ls.visible,
    });
  }

  const points =
    ls.mode === "along-path"
      ? alongPathStrategy.generate({ ...ls.along, pathId }, ctx)
      : ls.mode === "spiral-points"
        ? spiralPointsStrategy.generate(ls.spiralPts, ctx)
        : ls.mode === "tess-triangle"
          ? triangleTessellation.generate(ls.tri, ctx)
          : ls.mode === "tess-hex"
            ? hexTessellation.generate(ls.hex, ctx)
            : ls.mode === "tess-brick"
              ? brickTessellation.generate(ls.brick, ctx)
              : squareTessellation.generate(ls.tess, ctx);

  // Geometric edge modes (§5.2): the strategy only prefilters candidates;
  // the per-shape clip/trim happens in the renderer against the bounds.
  const em =
    ls.mode === "tess-square" ? ls.tess.edgeMode
    : ls.mode === "tess-triangle" ? ls.tri.edgeMode
    : ls.mode === "tess-hex" ? ls.hex.edgeMode
    : ls.mode === "tess-brick" ? ls.brick.edgeMode
    : null;

  out.push({
    kind: "placements",
    id: `${ls.id}-pattern`,
    shape: makeShape(ls),
    points,
    layerStyle: placementLayerStyle(ls),
    ...(em && isGeometricEdgeMode(em) && { edge: { mode: em } }),
    visible: ls.visible,
  });

  return out;
};

const build = (includeUnderlay = true): string => {
  const underlay = includeUnderlay ? makeUnderlay() : undefined;
  const layers = state.layers.flatMap(coreLayers);
  return renderScene(scene(canvasBounds(), layers, underlay));
};

// --- save / load / export (§9) ---

const toDocument = (includeImage: boolean): SceneDocument => {
  const b = state.bitmap;
  return {
    app: "pattern-maker",
    schemaVersion: 1,
    canvas: { ...state.canvas },
    activeLayerId: state.activeId,
    layers: structuredClone(state.layers),
    ...(b.image && {
      bitmap: {
        ...(includeImage && b.dataUrl && { dataUrl: b.dataUrl }),
        name: b.name,
        cx: b.cx, cy: b.cy, widthMM: b.widthMM, rotationDeg: b.rotationDeg,
        show: b.show, opacity: b.opacity,
      },
    }),
  };
};

const applyDocument = async (doc: SceneDocument): Promise<void> => {
  state.canvas = { ...doc.canvas };
  state.layers = doc.layers;
  state.activeId = doc.activeLayerId;
  const b = state.bitmap;
  if (doc.bitmap) {
    b.name = doc.bitmap.name;
    b.cx = doc.bitmap.cx;
    b.cy = doc.bitmap.cy;
    b.widthMM = doc.bitmap.widthMM;
    b.rotationDeg = doc.bitmap.rotationDeg;
    b.show = doc.bitmap.show;
    b.opacity = doc.bitmap.opacity;
    if (doc.bitmap.dataUrl) {
      b.dataUrl = doc.bitmap.dataUrl;
      b.image = await imageFromDataUrl(doc.bitmap.dataUrl);
    } else {
      b.image = null;
      b.dataUrl = "";
    }
  } else {
    b.image = null;
    b.dataUrl = "";
    b.name = "";
  }
};

const download = (filename: string, text: string, type: string): void => {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

// --- wiring ---

const controls = document.getElementById("controls")!;
const viewport = document.getElementById("viewport")!;

const rerender = () => {
  viewport.innerHTML = build();
};

const isLineMode = (ls: LayerState) => ls.mode === "styled-line" || ls.mode === "harmonograph";

// One style property block: source select (loop/bitmap) + the matching editor.
const propertyBlock = (
  ls: LayerState,
  title: string,
  key: "color" | "size" | "opacity" | "width",
  valueKind: { kind: "color" } | { kind: "number"; min: number; max: number; step: number },
): HTMLElement => {
  const wrap = document.createElement("div");

  const rebuild = () => {
    wrap.innerHTML = "";
    wrap.append(
      selectControl(`${title} source`, ls.sources[key], [
        ["loop", "Loop / stops"],
        ["bitmap", "Bitmap image"],
      ] as const, (v) => {
        ls.sources[key] = v;
        rebuild();
        rerender();
      }),
    );

    if (ls.sources[key] === "loop") {
      wrap.append(loopEditor(title, ls.loops[key] as LoopUIState<string | number>, valueKind, rerender));
    } else if (!state.bitmap.image) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "Load an image in the Bitmap guide section (under Advanced controls).";
      wrap.append(hint);
    } else if (key !== "color") {
      const box = document.createElement("div");
      box.className = "loop-editor";
      const r = ls.bitmapRange[key];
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

// --- jiggle: seeded random variation per placement ---

const jiggleSection = (ls: LayerState): HTMLElement => {
  const wrap = document.createElement("div");
  const j = ls.jiggle;

  if (!isLineMode(ls)) {
    wrap.append(
      slider("Position (± mm)", j.position, 0, 20, 0.5, (v) => { j.position = v; rerender(); }),
    );
  }
  wrap.append(
    slider(isLineMode(ls) ? "Width (± %)" : "Size (± %)", Math.round(j.size * 100), 0, 100, 5, (v) => {
      j.size = v / 100;
      rerender();
    }),
    slider("Colour (± hue °)", j.colour, 0, 180, 5, (v) => { j.colour = v; rerender(); }),
    slider("Opacity (±)", j.opacity, 0, 1, 0.05, (v) => { j.opacity = v; rerender(); }),
  );

  const row = document.createElement("div");
  row.className = "btn-row";
  const reroll = document.createElement("button");
  reroll.type = "button";
  reroll.textContent = `Re-roll (seed ${j.seed})`;
  reroll.title = "Pick a new random variation (the seed is saved with the scene)";
  reroll.addEventListener("click", () => {
    j.seed = Math.floor(Math.random() * 0x7fffffff);
    reroll.textContent = `Re-roll (seed ${j.seed})`;
    rerender();
  });
  row.append(reroll);
  wrap.append(row);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent =
    "Random per shape, on top of loops/bitmap. Seeded: the same scene always renders the same — re-roll for a new variation.";
  wrap.append(hint);

  return wrap;
};

// --- the layers panel ---

const iconButton = (text: string, title: string, onClick: () => void, disabled = false): HTMLButtonElement => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.title = title;
  b.disabled = disabled;
  b.addEventListener("click", (e) => {
    e.stopPropagation(); // don't also trigger row selection
    onClick();
  });
  return b;
};

const layersSection = (): HTMLElement => {
  const wrap = document.createElement("div");

  state.layers.forEach((ls, i) => {
    const row = document.createElement("div");
    row.className = "layer-row" + (ls.id === state.activeId ? " active" : "");
    row.title = "Click to edit this layer";
    row.addEventListener("click", () => {
      if (state.activeId !== ls.id) {
        state.activeId = ls.id;
        buildControls();
      }
    });

    const vis = document.createElement("input");
    vis.type = "checkbox";
    vis.checked = ls.visible;
    vis.title = "Show / hide layer";
    vis.addEventListener("click", (e) => e.stopPropagation());
    vis.addEventListener("change", () => {
      ls.visible = vis.checked;
      rerender();
    });

    const name = document.createElement("input");
    name.type = "text";
    name.value = ls.name;
    name.className = "layer-name";
    name.title = "Layer name";
    name.addEventListener("click", (e) => e.stopPropagation());
    name.addEventListener("change", () => {
      ls.name = name.value.trim() || ls.name;
      buildControls(); // labels elsewhere show the layer name
    });

    const move = (di: number) => {
      const j = i + di;
      if (j < 0 || j >= state.layers.length) return;
      const arr = state.layers;
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
      buildControls();
      rerender();
    };

    row.append(
      vis,
      name,
      iconButton("↑", "Move up (drawn earlier)", () => move(-1), i === 0),
      iconButton("↓", "Move down (drawn later)", () => move(1), i === state.layers.length - 1),
      iconButton("⧉", "Duplicate layer", () => {
        const copy = mergeLayer({ ...structuredClone(ls), id: undefined, name: `${ls.name} copy` });
        state.layers.splice(i + 1, 0, copy);
        state.activeId = copy.id;
        buildControls();
        rerender();
      }),
      iconButton("×", "Delete layer", () => {
        state.layers.splice(i, 1);
        if (state.activeId === ls.id) state.activeId = (state.layers[Math.max(0, i - 1)] ?? state.layers[0])!.id;
        buildControls();
        rerender();
      }, state.layers.length <= 1),
    );
    wrap.append(row);
  });

  const add = document.createElement("button");
  add.type = "button";
  add.className = "add-stop";
  add.textContent = "+ layer";
  add.addEventListener("click", () => {
    const ls = newLayerState(`Layer ${state.layers.length + 1}`);
    state.layers.push(ls);
    state.activeId = ls.id;
    buildControls();
    rerender();
  });
  wrap.append(add);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Layers draw top → bottom; later layers sit on top.";
  wrap.append(hint);

  return wrap;
};

// --- file: SVG export, scene save / load ---

const fileSection = (): HTMLElement => {
  const wrap = document.createElement("div");

  wrap.append(
    checkbox("Include guide image in save / export", state.includeImage, (v) => {
      state.includeImage = v;
    }),
  );

  const row = document.createElement("div");
  row.className = "btn-row";

  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.textContent = "Export SVG";
  exportBtn.addEventListener("click", () => {
    download("pattern.svg", build(state.includeImage), "image/svg+xml");
  });

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.textContent = "Save scene";
  saveBtn.addEventListener("click", () => {
    download("pattern-scene.json", serializeScene(toDocument(state.includeImage)), "application/json");
  });

  const loadInput = document.createElement("input");
  loadInput.type = "file";
  loadInput.accept = ".json,application/json";
  loadInput.style.display = "none";
  loadInput.addEventListener("change", async () => {
    const f = loadInput.files?.[0];
    loadInput.value = "";
    if (!f) return;
    try {
      const doc = parseScene(await f.text());
      await applyDocument(doc);
      buildControls();
      rerender();
    } catch (err) {
      alert(`Could not load scene: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  const loadBtn = document.createElement("button");
  loadBtn.type = "button";
  loadBtn.textContent = "Load scene";
  loadBtn.addEventListener("click", () => loadInput.click());

  row.append(exportBtn, saveBtn, loadBtn, loadInput);
  wrap.append(row);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Scene files are editable saves (parameters); SVG is the artwork export.";
  wrap.append(hint);

  return wrap;
};

// --- bitmap guide (scene-level) ---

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
      const loaded = await loadImageFile(f);
      b.image = loaded.image;
      b.dataUrl = loaded.dataUrl;
      b.name = f.name;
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

const groupHeading = (text: string): HTMLElement => {
  const e = document.createElement("h2");
  e.textContent = text;
  return e;
};

// Dropdown of starter scenes. Loading one replaces the current scene (with a
// confirm), so it doubles as a worked example to pull apart.
const presetPicker = (): HTMLElement => {
  const sel = document.createElement("select");
  const ph = document.createElement("option");
  ph.value = "";
  ph.textContent = "Start from a preset…";
  sel.append(ph);
  for (const p of PRESETS) {
    const o = document.createElement("option");
    o.value = p.id;
    o.textContent = p.label;
    sel.append(o);
  }
  sel.addEventListener("change", async () => {
    const preset = PRESETS.find((p) => p.id === sel.value);
    sel.value = "";
    if (!preset) return;
    if (!confirm(`Replace the current scene with "${preset.label}"?`)) return;
    await applyDocument(preset.make());
    buildControls();
    rerender();
  });
  return field("Preset", sel);
};

const buildControls = () => {
  controls.innerHTML = "";
  const h = document.createElement("h1");
  h.textContent = "Pattern Maker";
  controls.append(h);

  const open = state.open;
  const ls = active();
  const adv = state.advanced;

  controls.append(
    checkbox("Advanced controls", adv, (v) => {
      state.advanced = v;
      buildControls();
    }),
    presetPicker(),
  );

  // layers panel — everything below it edits the ACTIVE layer
  controls.append(collapsible("Layers", open, "layers", layersSection()));

  controls.append(groupHeading("Design"));

  const modeSel = document.createElement("select");
  for (const [val, label] of [
    ["harmonograph", "Harmonograph line"],
    ["styled-line", "Styled line (spiral)"],
    ["along-path", "Along path (spiral)"],
    ["spiral-points", "Spiral points (phyllotaxis)"],
    ["tess-square", "Square tessellation"],
    ["tess-triangle", "Triangle tessellation"],
    ["tess-hex", "Hexagon tessellation"],
    ["tess-brick", "Brick / offset tessellation"],
  ] as const) {
    const o = document.createElement("option");
    o.value = val; o.textContent = label;
    if (val === ls.mode) o.selected = true;
    modeSel.append(o);
  }
  modeSel.addEventListener("change", () => {
    ls.mode = modeSel.value as LayerMode;
    buildControls();
    rerender();
  });
  controls.append(field(`Pattern type — ${ls.name}`, modeSel));

  if (!isLineMode(ls)) {
    const shapeSel = document.createElement("select");
    for (const name of SHAPE_NAMES) {
      const o = document.createElement("option");
      o.value = name; o.textContent = name;
      if (name === ls.shapeName) o.selected = true;
      shapeSel.append(o);
    }
    shapeSel.addEventListener("change", () => {
      ls.shapeName = shapeSel.value as ShapeName;
      rerender();
    });

    const shapeChildren: HTMLElement[] = [field("Shape", shapeSel)];
    if (isTessMode(ls)) {
      shapeChildren.push(
        checkbox("Fit shape to grid (exact tiling)", ls.fitToGrid, (v) => {
          ls.fitToGrid = v;
          buildControls();
          rerender();
        }),
      );
      if (ls.fitToGrid) {
        const hint = document.createElement("p");
        hint.className = "hint";
        hint.textContent =
          "Size follows the cell size — the matching polygon (triangle / square / hexagon) tiles edge-to-edge.";
        shapeChildren.push(hint);
      }
    }
    if (!(isTessMode(ls) && ls.fitToGrid)) {
      shapeChildren.push(
        slider("Shape size", ls.shapeSize, 1, 20, 0.5, (v) => {
          ls.shapeSize = v;
          rerender();
        }),
      );
    }
    controls.append(collapsible("Shape", open, "shape", ...shapeChildren));
  }

  // auto-generated controls, straight from each module's ParamsSchema
  if (ls.mode === "harmonograph") {
    controls.append(
      collapsible(harmonographGenerator.label, open, "generator",
        ...schemaControls(harmonographGenerator.schema, ls.harmono, rerender)),
    );
    if (adv) {
      controls.append(
        collapsible("Pendulums", open, "pendulums",
          pendulumEditor(ls.harmono.pendulums, rerender)),
      );
    }
  }
  if (ls.mode === "along-path" || ls.mode === "styled-line") {
    const extras: HTMLElement[] = [];
    if (ls.mode === "styled-line") {
      extras.push(
        slider("Pieces", ls.line.pieces, 10, 600, 10, (v) => {
          ls.line.pieces = v;
          rerender();
        }),
      );
    }
    controls.append(
      collapsible(spiralGenerator.label, open, "generator",
        ...schemaControls(spiralGenerator.schema, ls.spiral, rerender), ...extras),
    );
  }
  if (ls.mode === "along-path" && alongPathStrategy.schema) {
    controls.append(
      collapsible(alongPathStrategy.label, open, "placement",
        ...schemaControls(alongPathStrategy.schema, ls.along, rerender)),
    );
  }
  if (ls.mode === "tess-square" && squareTessellation.schema) {
    controls.append(
      collapsible(squareTessellation.label, open, "generator",
        ...schemaControls(squareTessellation.schema, ls.tess, rerender)),
    );
  }
  if (ls.mode === "tess-triangle" && triangleTessellation.schema) {
    controls.append(
      collapsible(triangleTessellation.label, open, "generator",
        ...schemaControls(triangleTessellation.schema, ls.tri, rerender)),
    );
  }
  if (ls.mode === "tess-hex" && hexTessellation.schema) {
    controls.append(
      collapsible(hexTessellation.label, open, "generator",
        ...schemaControls(hexTessellation.schema, ls.hex, rerender)),
    );
  }
  if (ls.mode === "tess-brick" && brickTessellation.schema) {
    controls.append(
      collapsible(brickTessellation.label, open, "generator",
        ...schemaControls(brickTessellation.schema, ls.brick, rerender)),
    );
  }
  if (ls.mode === "spiral-points" && spiralPointsStrategy.schema) {
    controls.append(
      collapsible(spiralPointsStrategy.label, open, "generator",
        ...schemaControls(spiralPointsStrategy.schema, ls.spiralPts, rerender)),
    );
  }

  // style properties — each driven by its own loop or by the bitmap
  controls.append(
    collapsible("Colour", open, "colour", propertyBlock(ls, "Colour", "color", { kind: "color" })),
  );
  controls.append(
    isLineMode(ls)
      ? collapsible("Line width", open, "sizewidth",
          propertyBlock(ls, "Line width", "width", { kind: "number", min: 0.1, max: 8, step: 0.1 }))
      : collapsible("Size", open, "sizewidth",
          propertyBlock(ls, "Size", "size", { kind: "number", min: 0.1, max: 3, step: 0.05 })),
  );
  if (adv) {
    controls.append(
      collapsible("Opacity", open, "opacity",
        propertyBlock(ls, "Opacity", "opacity", { kind: "number", min: 0, max: 1, step: 0.05 })),
    );
    controls.append(collapsible("Jiggle", open, "jiggle", jiggleSection(ls)));

    if (!isLineMode(ls)) {
      controls.append(
        collapsible("Loop order", open, "order",
          selectControl("Loop order", ls.ordering, [
            ["index", "Placement order"],
            ["distance", "Distance from centre"],
          ] as const, (v) => {
            ls.ordering = v;
            rerender();
          })),
      );
    }

    // scene-level: drawing area and the shared bitmap guide
    controls.append(groupHeading("Scene"));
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
    controls.append(collapsible("Bitmap guide", open, "bitmap", bitmapSection()));
  }

  controls.append(groupHeading("File"));
  controls.append(collapsible("File", open, "file", fileSection()));
};

attachImageInteractions();
buildControls();
rerender();
