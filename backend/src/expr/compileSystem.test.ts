import { describe, expect, it } from 'vitest';
import { compileNewtonSystem, parseNewtonExpression } from './compileSystem';

describe('compileSystem and parseNewtonExpression', () => {
  it('compiles polynomial systems and evaluates equations and Jacobian accurately', () => {
    const compiled = compileNewtonSystem('x^2 + x*y - 10', 'y + 3*x*y^2 - 57');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) {
      return;
    }

    expect(compiled.value.evaluateEquation(0, [1.5, 3.5])).toBeCloseTo(-2.5, 12);
    expect(compiled.value.evaluateEquation(1, [1.5, 3.5])).toBeCloseTo(1.625, 12);

    const jacobianAtSeed = compiled.value.evaluateJacobian([1.5, 3.5]);
    expect(jacobianAtSeed[0][0]).toBeCloseTo(6.5, 12);
    expect(jacobianAtSeed[0][1]).toBeCloseTo(1.5, 12);
    expect(jacobianAtSeed[1][0]).toBeCloseTo(36.75, 12);
    expect(jacobianAtSeed[1][1]).toBeCloseTo(32.5, 12);
  });

  it('normalizes ln to log for differentiation and evaluation while preserving ln in original AST', () => {
    const compiled = compileNewtonSystem('ln(x*y) + x^2*y^2 - 8', 'x^2 - y^3 - 9');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) {
      return;
    }

    expect(compiled.value.symbolicSystem.equations[0].toString()).toContain('ln(');
    expect(compiled.value.evaluateEquation(0, [2, 2])).toBeCloseTo(Math.log(4) + 16 - 8, 12);
    expect(compiled.value.evaluateEquation(1, [2, 2])).toBeCloseTo(4 - 8 - 9, 12);

    const jacobianAtTwo = compiled.value.evaluateJacobian([2, 2]);
    // d/dx(ln(x*y) + x^2*y^2) = 1/x + 2*x*y^2 = 0.5 + 16 = 16.5
    expect(jacobianAtTwo[0][0]).toBeCloseTo(16.5, 12);
    expect(jacobianAtTwo[0][1]).toBeCloseTo(16.5, 12);
    expect(jacobianAtTwo[1][0]).toBeCloseTo(4, 12);
    expect(jacobianAtTwo[1][1]).toBeCloseTo(-12, 12);

    // Nested ln calls also normalize cleanly
    const nested = compileNewtonSystem('ln(ln(x)) - 1', 'y - 1');
    expect(nested.ok).toBe(true);
    if (nested.ok) {
      expect(nested.value.symbolicSystem.equations[0].toString()).toContain('ln(ln(x))');
      expect(nested.value.evaluateEquation(0, [Math.E, 1])).toBeCloseTo(-1, 12);
      expect(nested.value.evaluateJacobian([Math.E, 1])[0][0]).toBeCloseTo(1 / Math.E, 12);
    }
  });

  it('normalizes Spanish sen(...) alias to sin(...) while preserving sen in original AST', () => {
    const compiled = compileNewtonSystem('x^2 + y^3 - 5', 'x*sen(x) - y*cos(x) - 1');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) {
      return;
    }

    expect(compiled.value.symbolicSystem.equations[1].toString()).toContain('sen(');
    expect(compiled.value.evaluateEquation(1, [1, 1])).toBeCloseTo(
      Math.sin(1) - Math.cos(1) - 1,
      12
    );
    // d/dx(x*sin(x) - y*cos(x) - 1) = sin(x) + x*cos(x) + y*sin(x)
    expect(compiled.value.evaluateJacobian([1, 1])[1][0]).toBeCloseTo(
      Math.sin(1) + Math.cos(1) + Math.sin(1),
      12
    );
    expect(compiled.value.evaluateJacobian([1, 1])[1][1]).toBeCloseTo(-Math.cos(1), 12);

    // Implicit multiplication + nested alias sen(ln(x))
    const combined = compileNewtonSystem('2sen(ln(x)) - y', 'x - 1');
    expect(combined.ok).toBe(true);
    if (combined.ok) {
      expect(combined.value.symbolicSystem.equations[0].toString()).toContain('sen(ln(x))');
      expect(combined.value.evaluateEquation(0, [Math.E, 0])).toBeCloseTo(2 * Math.sin(1), 12);
      expect(combined.value.evaluateJacobian([Math.E, 0])[0][0]).toBeCloseTo(
        (2 * Math.cos(1)) / Math.E,
        12
      );
    }

    // Invalid arity on sen(...) is rejected cleanly
    expect(parseNewtonExpression('sen(x, y)', 'f2')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f2',
        detailCode: 'INVALID_ARITY',
        symbolName: 'sen',
      },
    });
  });

  it('supports implicit multiplication, unary operators, constants e/pi, and all whitelisted unary functions', () => {
    const compiled = compileNewtonSystem('-3x + 2sin(pi*y) + x y + e', '+log10(x) + (x + 1)(y - 1)');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) {
      return;
    }

    expect(compiled.value.evaluateEquation(0, [2, 0.5])).toBeCloseTo(-6 + 2 + 1 + Math.E, 12);
    expect(compiled.value.evaluateEquation(1, [10, 2])).toBeCloseTo(1 + 11, 12);
    expect(compiled.value.evaluateJacobian([10, 2])[1][0]).toBeCloseTo(
      1 / (10 * Math.LN10) + 1,
      12
    );

    const allowedUnaryFunctions = [
      'sin',
      'sen',
      'cos',
      'tan',
      'asin',
      'acos',
      'atan',
      'sinh',
      'cosh',
      'tanh',
      'exp',
      'ln',
      'log10',
      'sqrt',
      'abs',
    ];
    for (const fnName of allowedUnaryFunctions) {
      const parsed = parseNewtonExpression(`${fnName}(x) + y`, 'f1');
      expect(parsed.ok).toBe(true);
      const systemResult = compileNewtonSystem(`${fnName}(x) + y`, 'x - y');
      expect(systemResult.ok).toBe(true);
      if (systemResult.ok) {
        expect(Number.isFinite(systemResult.value.evaluateEquation(0, [0.5, 0.25]))).toBe(true);
        expect(Number.isFinite(systemResult.value.evaluateJacobian([0.5, 0.25])[0][0])).toBe(true);
      }
    }
  });

  it('validates f1 before f2 when both equations contain errors', () => {
    expect(compileNewtonSystem('log(x)', 'z + 1')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f1',
        detailCode: 'AMBIGUOUS_LOG',
        symbolName: 'log',
      },
    });
  });

  it('rejects log(...) with AMBIGUOUS_LOG on the failing field', () => {
    expect(parseNewtonExpression('log(x*y)', 'f1')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f1',
        detailCode: 'AMBIGUOUS_LOG',
        symbolName: 'log',
      },
    });

    expect(compileNewtonSystem('x - 1', 'log(y) - 1')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f2',
        detailCode: 'AMBIGUOUS_LOG',
        symbolName: 'log',
      },
    });
  });

  it('rejects multi-letter symbol 3xy^2 and unknown free symbols with UNKNOWN_SYMBOL', () => {
    expect(parseNewtonExpression('3xy^2 - 1', 'f1')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f1',
        detailCode: 'UNKNOWN_SYMBOL',
        symbolName: 'xy',
      },
    });

    expect(parseNewtonExpression('x + z - 1', 'f2')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f2',
        detailCode: 'UNKNOWN_SYMBOL',
        symbolName: 'z',
      },
    });
  });

  it('rejects invalid arity, disallowed functions/operators/nodes, and syntax errors', () => {
    expect(parseNewtonExpression('sin(x, y)', 'f1')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f1',
        detailCode: 'INVALID_ARITY',
        symbolName: 'sin',
      },
    });
    expect(parseNewtonExpression('ln()', 'f2')).toEqual({
      ok: false,
      error: {
        code: 'PARSE_ERROR',
        field: 'f2',
        detailCode: 'INVALID_ARITY',
        symbolName: 'ln',
      },
    });

    for (const disallowed of [
      'x!',
      'x % 2',
      'x == 1',
      'x = 2',
      '[x, y]',
      'foo(x)',
      'x > 0 ? x : y',
      'import("fs")',
      '"hello"',
    ]) {
      const result = parseNewtonExpression(disallowed, 'f1');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('PARSE_ERROR');
        if (result.error.code === 'PARSE_ERROR') {
          expect(result.error.detailCode).toBe('DISALLOWED_NODE');
        }
      }
    }

    for (const syntaxBad of ['', '   ', 'x + * y', 'sin(']) {
      expect(parseNewtonExpression(syntaxBad, 'f1')).toEqual({
        ok: false,
        error: { code: 'PARSE_ERROR', field: 'f1', detailCode: 'SYNTAX' },
      });
    }
  });

  it('returns NaN on out-of-domain real evaluations instead of Complex or throwing', () => {
    const compiled = compileNewtonSystem('ln(x) + sqrt(y)', '1 / x + asin(y)');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) {
      return;
    }

    expect(Number.isNaN(compiled.value.evaluateEquation(0, [-1, 4]))).toBe(true);
    expect(Number.isNaN(compiled.value.evaluateEquation(0, [2, -4]))).toBe(true);
    expect(Number.isNaN(compiled.value.evaluateEquation(1, [0, 0]))).toBe(true);
    expect(Number.isNaN(compiled.value.evaluateEquation(1, [1, 2]))).toBe(true);
    expect(Number.isNaN(compiled.value.evaluateJacobian([-1, 4])[0][0])).toBe(false); // 1 / -1 = -1
    expect(Number.isNaN(compiled.value.evaluateJacobian([0, 4])[1][0])).toBe(true); // -1 / 0^2 = -Infinity -> NaN
  });
});
