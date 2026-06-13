// Reusable DOM control builders. Two jobs:
//   1. schemaControls — render a ParamsSchema as live controls automatically,
//      so new generators/strategies get a control panel for free (§6).
//   2. loopEditor — a multi-stop editor for one property's independent loop:
//      stops pinned at indexes, add/remove, mode (wrap/bounce/hold), easing (§8).

import type { ParamSpec, ParamsSchema } from "../core/params-schema.js";
import { visibleKeys } from "../core/params-schema.js";
import type { LoopState, PercentStop } from "../core/style/loop.js";
import { defaultLoop } from "../core/style/loop.js";
import type { Pendulum } from "../generate/paths/harmonograph.js";

// --- collapsible section: <details>/<summary>, open-state persisted ---

export const collapsible = (
  title: string,
  openState: Record<string, boolean>,
  key: string,
  ...children: HTMLElement[]
): HTMLElement => {
  const det = document.createElement("details");
  det.className = "section";
  det.open = openState[key] ?? false;
  const sum = document.createElement("summary");
  sum.textContent = title;
  det.append(sum, ...children);
  det.addEventListener("toggle", () => {
    openState[key] = det.open;
  });
  return det;
};

// --- tab bar: second-level layout for the panel (§12.1 redesign) ---
// Selecting a tab is a UI-state change only (never serialized); the caller
// rebuilds the panel with the new active tab.

export const tabBar = <K extends string>(
  items: readonly (readonly [K, string])[],
  activeKey: K,
  onSelect: (key: K) => void,
): HTMLElement => {
  const bar = document.createElement("div");
  bar.className = "tabs";
  bar.setAttribute("role", "tablist");
  for (const [key, label] of items) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tab" + (key === activeKey ? " active" : "");
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(key === activeKey));
    b.textContent = label;
    b.addEventListener("click", () => {
      if (key !== activeKey) onSelect(key);
    });
    bar.append(b);
  }
  return bar;
};

// --- per-section "more…" disclosure: each section shows its essentials and
// tucks expert controls behind a small inline disclosure (replaces the old
// global Advanced toggle). Open-state persists across rebuilds like sections.

export const moreDisclosure = (
  openState: Record<string, boolean>,
  key: string,
  ...children: HTMLElement[]
): HTMLElement => {
  const det = document.createElement("details");
  det.className = "more";
  det.open = openState[key] ?? false;
  const sum = document.createElement("summary");
  sum.textContent = "more…";
  det.append(sum, ...children);
  det.addEventListener("toggle", () => {
    openState[key] = det.open;
  });
  return det;
};

// --- primitives ---

export const field = (label: string, control: HTMLElement): HTMLElement => {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const l = document.createElement("label");
  l.textContent = label;
  wrap.append(l, control);
  return wrap;
};

export const slider = (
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

export const selectControl = <T extends string>(
  label: string,
  value: T,
  options: readonly (readonly [T, string])[],
  onChange: (v: T) => void,
): HTMLElement => {
  const sel = document.createElement("select");
  for (const [val, text] of options) {
    const o = document.createElement("option");
    o.value = val;
    o.textContent = text;
    if (val === value) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener("change", () => onChange(sel.value as T));
  return field(label, sel);
};

export const checkbox = (
  label: string,
  value: boolean,
  onChange: (v: boolean) => void,
): HTMLElement => {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = value;
  input.addEventListener("change", () => onChange(input.checked));
  const l = document.createElement("label");
  l.className = "check";
  l.append(input, document.createTextNode(" " + label));
  const wrap = document.createElement("div");
  wrap.className = "field";
  wrap.append(l);
  return wrap;
};

export const colorInput = (
  label: string,
  value: string,
  onInput: (v: string) => void,
): HTMLElement => {
  const input = document.createElement("input");
  input.type = "color";
  input.value = value;
  input.addEventListener("input", () => onInput(input.value));
  return field(label, input);
};

// --- 1. schema-driven controls: ParamsSchema + params object → live controls ---

// `only` / `skip` let the panel GATHER related schema keys into a different
// section (e.g. "scale" into Size & fit) without hand-wiring controls.
export type SchemaControlsOptions<P> = {
  only?: readonly (keyof P)[];
  skip?: readonly (keyof P)[];
};

export const schemaControls = <P extends object>(
  schema: ParamsSchema<P>,
  params: P,
  onChange: () => void,
  opts?: SchemaControlsOptions<P>,
): HTMLElement[] => {
  const box = document.createElement("div");

  // Selects and checkboxes can change which controls are visible (visibleWhen,
  // §6) — rebuild this block in place after those, so irrelevant controls
  // disappear instead of sitting inert (§12.1(b)). Slider drags don't rebuild
  // (rebuilding mid-drag would drop the thumb).
  const rebuild = () => {
    box.innerHTML = "";
    let keys = visibleKeys(schema, params);
    if (opts?.only) keys = keys.filter((k) => opts.only!.includes(k));
    if (opts?.skip) keys = keys.filter((k) => !opts.skip!.includes(k));
    for (const key of keys) {
      const spec = schema[key] as ParamSpec;
      const obj = params as Record<keyof P, unknown>;
      switch (spec.kind) {
        case "number":
          box.append(
            slider(spec.label, obj[key] as number, spec.min, spec.max, spec.step, (v) => {
              obj[key] = v;
              onChange();
            }),
          );
          break;
        case "boolean":
          box.append(
            checkbox(spec.label, obj[key] as boolean, (v) => {
              obj[key] = v;
              rebuild();
              onChange();
            }),
          );
          break;
        case "select":
          box.append(
            selectControl(spec.label, obj[key] as string, spec.options, (v) => {
              obj[key] = v;
              rebuild();
              onChange();
            }),
          );
          break;
      }
    }
  };

  rebuild();
  return [box];
};

// Compact inline "label: number input" row (for editors with many fields).
export const numberRow = (
  label: string,
  value: number,
  step: number,
  onChange: (v: number) => void,
): HTMLElement => {
  const input = document.createElement("input");
  input.type = "number";
  input.step = String(step);
  input.value = String(value);
  input.addEventListener("change", () => onChange(Number(input.value)));
  const row = document.createElement("div");
  row.className = "num-row";
  const l = document.createElement("label");
  l.textContent = label;
  row.append(l, input);
  return row;
};

// --- pendulum list editor (harmonograph) ---

export const pendulumEditor = (
  pendulums: Pendulum[],
  onChange: () => void,
): HTMLElement => {
  const box = document.createElement("div");
  box.className = "loop-editor";

  const rebuild = () => {
    box.innerHTML = "";

    pendulums.forEach((p, i) => {
      const card = document.createElement("div");
      card.className = "pendulum";

      const head = document.createElement("div");
      head.className = "stop-row";
      const title = document.createElement("strong");
      title.textContent = `Pendulum ${i + 1}`;

      const axisSel = document.createElement("select");
      for (const ax of ["x", "y"] as const) {
        const o = document.createElement("option");
        o.value = ax;
        o.textContent = ax.toUpperCase() + " axis";
        if (ax === p.axis) o.selected = true;
        axisSel.append(o);
      }
      axisSel.addEventListener("change", () => {
        p.axis = axisSel.value as "x" | "y";
        onChange();
      });

      const rm = document.createElement("button");
      rm.type = "button";
      rm.textContent = "×";
      rm.title = "Remove pendulum";
      rm.disabled = pendulums.length <= 1;
      rm.addEventListener("click", () => {
        pendulums.splice(i, 1);
        rebuild();
        onChange();
      });

      head.append(title, axisSel, rm);
      card.append(head);

      card.append(
        numberRow("Frequency", p.frequency, 0.01, (v) => { p.frequency = v; onChange(); }),
        numberRow("Extent (mm)", p.extent, 1, (v) => { p.extent = v; onChange(); }),
        numberRow("Phase (rad)", p.phase, 0.01, (v) => { p.phase = v; onChange(); }),
        numberRow("Damping", p.damping, 0.005, (v) => { p.damping = v; onChange(); }),
      );
      box.append(card);
    });

    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-stop";
    add.textContent = "+ pendulum";
    add.addEventListener("click", () => {
      const last = pendulums[pendulums.length - 1];
      pendulums.push(
        last
          ? { ...last, axis: last.axis === "x" ? "y" : "x" }
          : { axis: "x", frequency: 2, extent: 80, phase: 0, damping: 0.02 },
      );
      rebuild();
      onChange();
    });
    box.append(add);
  };

  rebuild();
  return box;
};

// --- 2. the multi-stop loop editor ---
// A loop is `loopLength` points long; stops sit at PERCENTAGES of the loop and
// the program converts those to point positions. In wrap mode the cycle closes:
// after the last stop the value graduates back to the first stop's value, which
// sits at point loopLength+1 (the first point of the next cycle) — shown as a
// read-only final row.

export type StopValueKind =
  | { kind: "color" }
  | { kind: "number"; min: number; max: number; step: number };

// UI-side state of one property's loop — the core's serializable LoopState
// (`enabled: false` = not modulated, falls back to the base style).
export type LoopUIState<T extends string | number> = LoopState<T>;
export { defaultLoop };

// 1-based point number of a percentage within the loop.
const pointOfPercent = (percent: number, loopLength: number): number =>
  Math.min(loopLength, Math.round((percent / 100) * loopLength) + 1);

export const loopEditor = <T extends string | number>(
  title: string,
  state: LoopUIState<T>,
  valueKind: StopValueKind,
  onChange: () => void,
): HTMLElement => {
  const box = document.createElement("div");
  box.className = "loop-editor";

  const rebuild = () => {
    box.innerHTML = "";

    // header: title + enable toggle
    const head = document.createElement("div");
    head.className = "loop-head";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = state.enabled;
    toggle.addEventListener("change", () => {
      state.enabled = toggle.checked;
      rebuild();
      onChange();
    });
    const t = document.createElement("label");
    t.append(toggle, document.createTextNode(" " + title));
    head.append(t);
    box.append(head);

    if (!state.enabled) return;

    box.append(
      numberRow("Points per loop", state.loopLength, 1, (v) => {
        state.loopLength = Math.max(1, Math.floor(v));
        rebuild();
        onChange();
      }),
    );

    // column headings
    const headings = document.createElement("div");
    headings.className = "stop-row stop-headings";
    for (const text of ["%", "point", "value", ""]) {
      const s = document.createElement("span");
      s.textContent = text;
      headings.append(s);
    }
    box.append(headings);

    // stop rows: percent + computed point number + value + remove
    for (let s = 0; s < state.stops.length; s++) {
      const stop = state.stops[s]!;
      const row = document.createElement("div");
      row.className = "stop-row";

      const pct = document.createElement("input");
      pct.type = "number";
      pct.min = "0";
      pct.max = "100";
      pct.step = "1";
      pct.value = String(stop.percent);
      pct.title = "Position in the loop (%)";
      const ptLabel = document.createElement("span");
      ptLabel.className = "pt-label";
      ptLabel.textContent = String(pointOfPercent(stop.percent, state.loopLength));
      pct.addEventListener("change", () => {
        stop.percent = Math.min(100, Math.max(0, Number(pct.value) || 0));
        ptLabel.textContent = String(pointOfPercent(stop.percent, state.loopLength));
        onChange();
      });

      let val: HTMLInputElement;
      if (valueKind.kind === "color") {
        val = document.createElement("input");
        val.type = "color";
        val.value = String(stop.value);
        val.addEventListener("input", () => {
          (stop as PercentStop<string>).value = val.value;
          onChange();
        });
      } else {
        val = document.createElement("input");
        val.type = "number";
        val.min = String(valueKind.min);
        val.max = String(valueKind.max);
        val.step = String(valueKind.step);
        val.value = String(stop.value);
        val.addEventListener("change", () => {
          (stop as PercentStop<number>).value = Number(val.value);
          onChange();
        });
      }

      const rm = document.createElement("button");
      rm.type = "button";
      rm.textContent = "×";
      rm.title = "Remove stop";
      rm.disabled = state.stops.length <= 1;
      rm.addEventListener("click", () => {
        state.stops.splice(s, 1);
        rebuild();
        onChange();
      });

      row.append(pct, ptLabel, val, rm);
      box.append(row);
    }

    // wrap mode: the cycle closes on the FIRST stop's value at point
    // loopLength+1 — shown as a read-only row so the wrap target is visible.
    if (state.mode === "wrap") {
      const sorted = [...state.stops].sort((a, b) => a.percent - b.percent);
      const first = sorted[0]!;
      const row = document.createElement("div");
      row.className = "stop-row wrap-row";
      const pctS = document.createElement("span");
      pctS.textContent = "100";
      const ptS = document.createElement("span");
      ptS.className = "pt-label";
      ptS.textContent = String(state.loopLength + 1);
      let valEl: HTMLElement;
      if (valueKind.kind === "color") {
        valEl = document.createElement("span");
        valEl.className = "swatch";
        valEl.style.background = String(first.value);
        valEl.title = `wraps to ${first.value}`;
      } else {
        valEl = document.createElement("span");
        valEl.textContent = String(first.value);
      }
      const note = document.createElement("span");
      note.className = "pt-label";
      note.textContent = "↩ first";
      row.append(pctS, ptS, valEl, note);
      box.append(row);
    }

    // add-stop button: midway between the last stop and the end of the loop
    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-stop";
    add.textContent = "+ stop";
    add.addEventListener("click", () => {
      const last = state.stops.reduce((m, s2) => (s2.percent > m.percent ? s2 : m), state.stops[0]!);
      state.stops.push({
        percent: Math.min(100, Math.round((last.percent + 100) / 2)),
        value: last.value,
      });
      rebuild();
      onChange();
    });
    box.append(add);

    box.append(
      selectControl("After the loop", state.mode, [
        ["wrap", "Wrap — graduate back to first"],
        ["bounce", "Bounce — back & forth"],
        ["hold", "Hold — stay on last"],
      ] as const, (v) => {
        state.mode = v;
        rebuild();
        onChange();
      }),
      selectControl("Easing", state.easing, [
        ["linear", "Linear"],
        ["ease-in", "Ease in"],
        ["ease-out", "Ease out"],
        ["ease-in-out", "Ease in-out"],
      ] as const, (v) => {
        state.easing = v;
        onChange();
      }),
    );
  };

  rebuild();
  return box;
};
