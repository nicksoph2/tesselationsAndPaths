# Next session — UI redesign (interview first, then build)

Copy-paste the prompt below into a fresh session with this folder connected.

---

Read ARCHITECTURE.md fully before doing anything — especially **§12 Status** and **§12.1 Current UI inventory & the clutter problem**, which describe exactly what is on screen today and why it became cluttered. Then skim `src/ui/app.ts` (`buildControls()`) and `src/ui/controls.ts` so you know the real layout, not just the description.

This session is a **UI/UX redesign of the control panel**. The feature set is stable and well-tested (~261 unit tests); the panel is the problem. Nothing in `core/`, `render/`, or `io/` should need to change except possibly `ParamSpec` (e.g. adding conditional visibility) — and the save format must NOT change behaviourally (old scene files must load identically).

**Step 1 — interview me before designing anything.** Use the AskUserQuestion tool, a few questions at a time, not a wall of text. Cover at least:

1. **Mental model / workflow** — do I think in steps (choose pattern → shape → colour → export) that the panel should mirror as a wizard/accordion, or do I tweak everything non-linearly and want everything reachable at once? Would a step-based "guided" mode plus a free mode be worth the complexity?
2. **Layout form** — one scrolling panel with better hierarchy, tabs (e.g. Pattern / Style / Scene / File), exclusive accordion (opening one section closes others), or a two-pane arrangement? Should the Layers list stay pinned/always visible while the rest changes?
3. **Loop editors** — these are the bulkiest widgets and can appear 4–5× (colour/size/opacity/width + per-piece). Should they collapse to a one-line summary (e.g. a gradient swatch + length) that expands on click / opens in a popover? Is editing more than one loop at a time something I actually do?
4. **Conditional controls** — confirm that controls irrelevant to the current selection (mm cell sliders in count mode, rows for triangle/hex, fit-to-grid + size slider interplay, pieces vs single shape) should disappear entirely rather than grey out, and whether the "size" concepts (shape size / placement scale / piece size factor / fit-to-grid) should be unified or relabelled.
5. **Pieces editor** — compact table vs the current stacked rows? Should piece colour editing move into a popover? Is direct manipulation (dragging pieces on the canvas) in or out of scope for this pass?
6. **Advanced toggle** — keep, replace with per-section "more…" disclosure, or eliminate by better defaults? Which controls do I genuinely consider expert-only?
7. **Presets** — keep as a dropdown, or become a visual gallery (thumbnails rendered via `renderScene` from the preset docs — cheap since presets are scene documents)?
8. Anything I volunteer about what annoys me most — weight my answers over your taste, and if my answers conflict with good practice, say so and propose an alternative before building it.

**Step 2 — propose, then build.** Summarise the agreed design back to me in a short written plan (panel map + what moves where + new UI primitives needed) and get my OK. Then implement incrementally, keeping the app working at every step:

- Keep ALL DOM in `src/ui/`; keep controls rebuilt from plain `LayerState` state; keep schema generation (extend `ParamSpec`/`schemaControls` if you need conditional visibility — e.g. a `visibleWhen(params)` predicate — rather than hand-wiring per control).
- Do not change `io/scene-file.ts` semantics; presets and saved files must round-trip exactly as before (the existing tests enforce this).
- `npm test` and `npx tsc --noEmit` before and after; keep both clean. UI modules have no unit tests, but every pure helper you add (e.g. visibility predicates, summary formatting) should be testable and tested in `tests/`.
- Update ARCHITECTURE.md: rewrite the §12 "panel tidy" and §12.1 entries to describe the NEW panel, and record the design decisions taken (and which interview answers drove them).
- Use `npx vite build --emptyOutDir false` if `dist/` can't be emptied in a sandbox. If vitest fails with a missing rolldown native binding on Linux, run: `npm i --no-save @rolldown/binding-linux-arm64-gnu@$(node -p "require('rolldown/package.json').version")`.

**Out of scope** unless I ask: new pattern/styling features, Canvas live-preview renderer, per-layer path references, animation. This pass is about making the existing power comprehensible.

---

## Context the prompt assumes (for the human)

- Everything through count-based grid sizing is built and tested (261 tests green at last run; see §12).
- §12.1 was written specifically as the redesign brief: current panel order, the six clutter symptoms (a)–(f), and the properties that make the redesign cheap (state-driven rebuild, schema-generated controls, DOM only in `src/ui/`).
- After this session, the remaining roadmap is: per-layer along-path references, Canvas live-preview renderer, animation, fabrication export polish, custom shape editor, Penrose/Truchet/wallpaper tilings.
