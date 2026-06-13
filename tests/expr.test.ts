// The safe expression compiler behind user functions (§6 "function" mode).
// No eval anywhere: a whitelist grammar compiled to closures.

import { describe, it, expect } from "vitest";
import { compileExpression, evalConstant, EXPR_FUNCTIONS } from "../src/core/expr.js";

const f = (src: string, varName = "t") => compileExpression(src, varName);

describe("compileExpression", () => {
  it("arithmetic with standard precedence", () => {
    expect(f("2+3*4")(0)).toBe(14);
    expect(f("(2+3)*4")(0)).toBe(20);
    expect(f("10-4/2")(0)).toBe(8);
    expect(f("1/50")(0)).toBeCloseTo(0.02, 12);
  });

  it("^ binds tighter than * and is right-associative", () => {
    expect(f("2*3^2")(0)).toBe(18);
    expect(f("2^3^2")(0)).toBe(512); // 2^(3^2)
    expect(f("2^-2")(0)).toBe(0.25);
  });

  it("unary minus: -x^2 = -(x^2)", () => {
    expect(f("-t^2")(3)).toBe(-9);
    expect(f("(-t)^2")(3)).toBe(9);
    expect(f("--3")(0)).toBe(3);
  });

  it("the variable, pi and e", () => {
    expect(f("t")(7)).toBe(7);
    expect(f("theta*2", "theta")(3)).toBe(6);
    expect(f("pi")(0)).toBeCloseTo(Math.PI, 15);
    expect(f("e")(0)).toBeCloseTo(Math.E, 15);
  });

  it("functions, 1- and 2-argument", () => {
    expect(f("sin(pi/2)")(0)).toBeCloseTo(1, 12);
    expect(f("cos(0)")(0)).toBe(1);
    expect(f("sqrt(abs(-9))")(0)).toBe(3);
    expect(f("min(2, t)")(5)).toBe(2);
    expect(f("max(2, t)")(5)).toBe(5);
    expect(f("pow(2, 10)")(0)).toBe(1024);
    expect(f("mod(-1, 3)")(0)).toBe(2);
  });

  it("powers of trig terms, as the AI prompt requires (sin(x)^2)", () => {
    expect(f("sin(pi/2)^2")(0)).toBeCloseTo(1, 12);
    expect(f("cos(41*pi*t/10000)^6")(10000)).toBeCloseTo(1, 9);
  });

  it("scientific notation and decimals", () => {
    expect(f("1.5e2")(0)).toBe(150);
    expect(f(".5*4")(0)).toBe(2);
  });

  it("rejects unknown names, functions, and implicit multiplication", () => {
    expect(() => f("q + 1")).toThrow(/Unknown name 'q'/);
    expect(() => f("foo(1)")).toThrow(/Unknown function 'foo'/);
    expect(() => f("2pi")).toThrow(/explicit '\*'/);
    expect(() => f("theta")).toThrow(/variable here is 't'/); // wrong variable name
  });

  it("rejects wrong arity, empty input, and unbalanced parens", () => {
    expect(() => f("sin(1,2)")).toThrow(/takes 1 argument/);
    expect(() => f("min(1)")).toThrow(/takes 2 arguments/);
    expect(() => f("")).toThrow(/Empty/);
    expect(() => f("(1+2")).toThrow(/Expected '\)'/);
    expect(() => f("1+")).toThrow(/Unexpected end/);
  });

  it("exposes the whitelist (single source of truth for docs/prompt)", () => {
    for (const name of ["sin", "cos", "sqrt", "min", "pow"]) {
      expect(EXPR_FUNCTIONS).toContain(name);
    }
  });
});

describe("evalConstant", () => {
  it("evaluates constant expressions", () => {
    expect(evalConstant("2*pi")).toBeCloseTo(2 * Math.PI, 12);
    expect(evalConstant("-10000")).toBe(-10000);
  });

  it("rejects anything using a variable", () => {
    expect(() => evalConstant("2*t")).toThrow(/Unknown name 't'/);
  });
});
