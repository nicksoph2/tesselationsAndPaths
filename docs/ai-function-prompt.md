# AI conversion prompt — formula image → Function (formula) JSON

Paste the prompt below into any capable AI together with an image of a
formula. The JSON it returns goes straight into the **Function (formula)**
pattern type's text box (Pattern tab). The expression vocabulary in rule 3
matches the app's parser (`src/core/expr.ts`) exactly.

---

Convert the mathematical function shown in this image into JSON for a path
generator. Output ONLY the JSON — no explanation, no code fences.

Schema:

    {
      "kind": "parametric" | "polar" | "circles",
      "x": "<expression in t>",      // parametric and circles
      "y": "<expression in t>",      // parametric and circles
      "r": "<expression>",           // polar (in theta) and circles (in t)
      "domain": { "from": <number or constant expression>, "to": <same> },
      "samples": <integer>,
      "closed": <true|false>         // parametric/polar only
    }

Rules:

1. Choose the kind: "polar" when the formula gives a radius as a function
   of an angle (r = f(θ)); "parametric" when it gives x and y as functions
   of one parameter; "circles" when it describes a FAMILY/UNION of circles
   with a centre (A(k), B(k)) and radius R(k) per index — then x, y, r are
   all expressions in t.
2. Expressions are plain ASCII text: explicit * for EVERY multiplication,
   / for division, ^ for powers, parentheses wherever precedence could be
   unclear. No implicit multiplication, no unicode (write pi, not π), no
   sin² notation — write sin(...)^2.
3. Allowed vocabulary: numbers; constants pi and e; the variable (t, or
   theta for polar); functions sin, cos, tan, asin, acos, atan, sqrt, abs,
   exp, log, sign, floor, ceil, round, min(a,b), max(a,b), pow(a,b),
   atan2(a,b), mod(a,b). Nothing else.
4. If the formula indexes discrete points with an integer k, you may keep
   k's own range as the domain (e.g. from −10000 to 10000) and write k as
   t; set "samples" to the number of k values (e.g. 20001).
5. "domain": numbers or constant expressions like "2*pi". Parametric
   default is 0 to 1; for polar give the angle range that completes the
   curve (a rose r = sin(p/q·θ) may need more than 2π). "circles" always
   needs an explicit domain.
6. "samples": how many points to evaluate; default 500 if the image
   doesn't imply a count.
7. "closed": true if the curve returns exactly to its start point at the
   end of the domain (omit for "circles").
8. Do NOT scale, translate, or simplify the maths to fit a canvas — output
   it exactly as given; the application auto-centres and the user sets the
   scale.
9. If the image contains several formulas, output a JSON array of these
   objects, in reading order.

---

## Worked example

Hamid Naderi Yeganeh's bird — "the union of all circles with centre
(A(k), B(k)) and radius R(k), k = −10000…10000" — converts to the JSON that
ships as the Function mode's starter example (`EXAMPLE_FUNCTION_SOURCE` in
`src/generate/paths/function-path.ts`): kind "circles", domain −10000 to
10000, samples 20001, with A, B, R transcribed per rules 2–3. Lower
"samples" (e.g. 4001) for a faster preview while experimenting.
