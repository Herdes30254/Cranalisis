import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { solveWithGaussSeidelOrSor } from '@cranalisis/backend/methods/gaussSeidelSor';
import { solveWithJacobi } from '@cranalisis/backend/methods/jacobi';
import { solveLinearSystemWithLU } from '@cranalisis/backend/methods/lu';
import { solveWithNewtonRaphson2x2 } from '@cranalisis/backend/methods/newtonRaphson2x2';
import { getLinearPresetById } from '@cranalisis/backend/presets/linearPresets';
import { getNonlinearPresetById } from '@cranalisis/backend/presets/nonlinearPresets';
import type { MethodError } from '@cranalisis/backend/types';
import { formatMethodError } from './formatErrors';
import {
  formatIterativeStep,
  formatRecurrenceEquationsLatex,
  formatRelaxationRegimeLabel,
  formatRowPermutationLabel,
} from './formatIterative';
import { formatLUStep, formatLUVerification, formatSubstitutionSteps } from './formatLU';
import {
  formatNewtonIterationStep,
  formatNewtonSeedStep,
  formatSymbolicNewtonSystem,
} from './formatNewton';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from './formatNumber';

function expectValidKatex(latex: string): void {
  expect(() => katex.renderToString(latex, { throwOnError: true })).not.toThrow();
}

describe('formatNumber', () => {
  it('defaults to 5 decimal digits', () => {
    expect(DEFAULT_DECIMAL_DIGITS).toBe(5);
    expect(formatNumber(-12.345678)).toEqual({
      text: '-12,34568',
      latex: '-12{,}34568',
    });
  });

  it('formats negative decimals, zero threshold, and scientific thresholds from original value', () => {
    // Negative number with Spanish comma in text and {,} in KaTeX
    expect(formatNumber(-12.3456, 2)).toEqual({
      text: '-12,35',
      latex: '-12{,}35',
    });
    expect(formatNumber(-12.3456, 10)).toEqual({
      text: '-12,3456000000',
      latex: '-12{,}3456000000',
    });
    expectValidKatex(formatNumber(-12.3456, 2).latex);

    // Zero rule (< 1e-12)
    expect(formatNumber(0, 6)).toEqual({ text: '0', latex: '0' });
    expect(formatNumber(-5e-13, 6)).toEqual({ text: '0', latex: '0' });

    // Lower scientific threshold (< 1e-4 and >= 1e-12) evaluated on original value
    expect(formatNumber(-9.9999e-5, 2)).toEqual({
      text: '-1,00 × 10^-4',
      latex: '-1{,}00 \\times 10^{-4}',
    });
    expectValidKatex(formatNumber(-9.9999e-5, 2).latex);
    expect(formatNumber(1e-4, 4)).toEqual({
      text: '0,0001',
      latex: '0{,}0001',
    });

    // Upper scientific threshold (>= 1e6) evaluated on original value
    expect(formatNumber(999999.999, 2)).toEqual({
      text: '1000000,00',
      latex: '1000000{,}00',
    });
    expect(formatNumber(1e6, 2)).toEqual({
      text: '1,00 × 10^6',
      latex: '1{,}00 \\times 10^{6}',
    });
    expectValidKatex(formatNumber(1e6, 2).latex);
  });
});

describe('formatMethodError', () => {
  it('formats every MethodError code and detailCode in Spanish with 1-based locations and preserved k', () => {
    const allErrors: MethodError[] = [
      { code: 'INVALID_INPUT', detailCode: 'REQUIRED', field: 'coefficientMatrixA', rowIndex: 0, columnIndex: 2 },
      { code: 'INVALID_INPUT', detailCode: 'INVALID_NUMBER', field: 'rightHandSideVectorB', entryIndex: 1 },
      { code: 'INVALID_INPUT', detailCode: 'ZERO_DENOMINATOR', field: 'initialGuessVector', entryIndex: 0 },
      { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: 'initialPoint', entryIndex: 1 },
      { code: 'INVALID_INPUT', detailCode: 'NOT_INTEGER', field: 'maximumIterationCount' },
      {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'relaxationFactorOmega',
        minimumValue: 0,
        maximumValue: 2,
        bounds: 'exclusive',
      },
      {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'stoppingErrorTolerance',
        minimumValue: 1e-12,
        maximumValue: 1,
        bounds: 'inclusive',
      },
      {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field: 'coefficientMatrixA',
        expectedDimension: 3,
        actualRowCount: 3,
        mismatchedRow: { rowIndex: 1, actualColumnCount: 2 },
      },
      {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field: 'initialPoint',
        expectedLength: 2,
        actualLength: 1,
      },
      { code: 'INVALID_INPUT', detailCode: 'INVALID_RANGE', field: 'plotXRange' },
      { code: 'ZERO_PIVOT', pivotRowIndex: 0 },
      { code: 'SINGULAR_MATRIX' },
      { code: 'ZERO_DIAGONAL', rowIndex: 1 },
      { code: 'DIVERGENCE', iterationIndex: 4, detailCode: 'NON_FINITE' },
      {
        code: 'DIVERGENCE',
        iterationIndex: 6,
        detailCode: 'MAGNITUDE_LIMIT',
        maximumIterateMagnitude: 2.5e12,
      },
      {
        code: 'DIVERGENCE',
        iterationIndex: 9,
        detailCode: 'SUSTAINED_GROWTH',
        maximumIterateMagnitude: 1234.5,
      },
      { code: 'NUMERIC_OVERFLOW', stage: 'LU_ELIMINATION' },
      { code: 'NUMERIC_OVERFLOW', stage: 'LU_SUBSTITUTION' },
      { code: 'NUMERIC_OVERFLOW', stage: 'LU_VERIFICATION' },
      { code: 'NUMERIC_OVERFLOW', stage: 'LINEAR_RESIDUAL' },
      { code: 'NUMERIC_OVERFLOW', stage: 'NEWTON_JACOBIAN' },
      { code: 'SINGULAR_JACOBIAN', iterationIndex: 1, point: [0, 1], jacobianDeterminant: 0 },
      { code: 'DOMAIN_ERROR', iterationIndex: 2, point: [-1.25, 0.5] },
      { code: 'PARSE_ERROR', field: 'f1', detailCode: 'SYNTAX' },
      { code: 'PARSE_ERROR', field: 'f1', detailCode: 'UNKNOWN_SYMBOL', symbolName: 'xy' },
      { code: 'PARSE_ERROR', field: 'f2', detailCode: 'UNKNOWN_SYMBOL', symbolName: 'z' },
      { code: 'PARSE_ERROR', field: 'f1', detailCode: 'AMBIGUOUS_LOG', symbolName: 'log' },
      { code: 'PARSE_ERROR', field: 'f2', detailCode: 'INVALID_ARITY', symbolName: 'sin' },
      { code: 'PARSE_ERROR', field: 'f1', detailCode: 'DISALLOWED_NODE', symbolName: 'foo' },
      { code: 'PARSE_ERROR', field: 'f2', detailCode: 'UNSUPPORTED_DERIVATIVE' },
    ];

    for (const error of allErrors) {
      const formatted = formatMethodError(error, 4);
      expect(formatted.title.length).toBeGreaterThan(0);
      expect(formatted.message.length).toBeGreaterThan(0);
    }

    // Specific contract assertions: 1-based conversion for 0-based coordinates
    const cellError = formatMethodError(
      { code: 'INVALID_INPUT', detailCode: 'REQUIRED', field: 'coefficientMatrixA', rowIndex: 0, columnIndex: 2 },
      4
    );
    expect(cellError.message).toContain('fila 1, columna 3');

    const zeroDiagonal = formatMethodError({ code: 'ZERO_DIAGONAL', rowIndex: 1 }, 4);
    expect(zeroDiagonal.message).toContain('fila 2');

    const zeroPivot = formatMethodError({ code: 'ZERO_PIVOT', pivotRowIndex: 0 }, 4);
    expect(zeroPivot.message).toContain('fila 1, columna 1');

    // Compound symbol suggestion xy -> x*y
    const compoundSymbol = formatMethodError(
      { code: 'PARSE_ERROR', field: 'f1', detailCode: 'UNKNOWN_SYMBOL', symbolName: 'xy' },
      4
    );
    expect(compoundSymbol.message).toContain('«xy»');
    expect(compoundSymbol.message).toContain('x*y');

    // Ambiguous log suggests ln(x)
    const ambiguousLog = formatMethodError(
      { code: 'PARSE_ERROR', field: 'f1', detailCode: 'AMBIGUOUS_LOG', symbolName: 'log' },
      4
    );
    expect(ambiguousLog.message).toContain('ln(x)');

    // Preserves mathematical iteration index k and formats coordinates with Spanish decimal comma
    const domainError = formatMethodError(
      { code: 'DOMAIN_ERROR', iterationIndex: 2, point: [-1.25, 0.5] },
      2
    );
    expect(domainError.message).toContain('k = 2');
    expect(domainError.message).toContain('(-1,25; 0,50)');
  });
});

describe('trace formatters reformatting at precision 2 vs 10', () => {
  it('formats LU steps, substitutions, and verification cleanly at 2 and 10 decimals', () => {
    const preset = getLinearPresetById('lu-3x3-clase');
    const result = solveLinearSystemWithLU(preset.coefficientMatrixA, preset.rightHandSideVectorB, {
      enablePartialPivoting: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const eliminateStep = result.value.steps.find((step) => step.kind === 'eliminate');
    expect(eliminateStep).toBeDefined();
    if (!eliminateStep) {
      return;
    }

    const formatted2 = formatLUStep(eliminateStep, 2);
    const formatted10 = formatLUStep(eliminateStep, 10);
    expect(formatted2.operationText).toBe('F2 ← F2 + 2,00·F1');
    expect(formatted10.operationText).toBe('F2 ← F2 + 2,0000000000·F1');
    expectValidKatex(formatted2.operationLatex);
    expectValidKatex(formatted10.operationLatex);
    if (formatted2.lowerFactorNoteLatex !== undefined) {
      expectValidKatex(formatted2.lowerFactorNoteLatex);
    }

    const forwardSteps = formatSubstitutionSteps(result.value.forwardSubstitutionSteps, 'y', 2);
    const backwardSteps = formatSubstitutionSteps(result.value.backwardSubstitutionSteps, 'x', 2);
    for (const sub of [...forwardSteps, ...backwardSteps]) {
      expectValidKatex(sub.equationLatex);
    }

    const verification2 = formatLUVerification(result.value, 2);
    const verification10 = formatLUVerification(result.value, 10);
    expect(verification2.determinantAText).toBe('-6,00');
    expect(verification10.determinantAText).toBe('-6,0000000000');
    expectValidKatex(verification2.determinantPALatex);
    expectValidKatex(verification2.determinantALatex);
    expectValidKatex(verification2.residualLatex);
  });

  it('formats Jacobi, Gauss-Seidel, and SOR recurrences and steps distinguishing updated vs previous values', () => {
    expect(formatRelaxationRegimeLabel(1)).toBe('Gauss–Seidel clásico');
    expect(formatRelaxationRegimeLabel(0.75)).toBe('Sub-relajación');
    expect(formatRelaxationRegimeLabel(1.25)).toBe('Sobre-relajación (SOR)');
    expect(formatRowPermutationLabel([2, 0, 1])).toBe('F3, F1, F2');

    const sorPreset = getLinearPresetById('sor-clasico');
    const jacobiRes = solveWithJacobi(
      sorPreset.coefficientMatrixA,
      sorPreset.rightHandSideVectorB,
      sorPreset.initialGuessVector ?? [1, 1, 1],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 100 }
    );
    const sorRes = solveWithGaussSeidelOrSor(
      sorPreset.coefficientMatrixA,
      sorPreset.rightHandSideVectorB,
      sorPreset.initialGuessVector ?? [1, 1, 1],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 100, relaxationFactorOmega: 1.25 }
    );
    expect(jacobiRes.ok && sorRes.ok).toBe(true);
    if (!jacobiRes.ok || !sorRes.ok) {
      return;
    }

    const jacobiFormulas = formatRecurrenceEquationsLatex(
      jacobiRes.value.recurrenceEquations,
      { method: 'jacobi' },
      2
    );
    const sorFormulas = formatRecurrenceEquationsLatex(
      sorRes.value.recurrenceEquations,
      { method: 'sor', relaxationFactorOmega: 1.25 },
      2
    );
    for (const formula of [...jacobiFormulas, ...sorFormulas]) {
      expectValidKatex(formula);
    }
    // Second equation in SOR uses x_1^{(k+1)} and x_3^{(k)}
    expect(sorFormulas[1]).toContain('x_{1}^{(k+1)}');
    expect(sorFormulas[1]).toContain('x_{3}^{(k)}');

    const seedRow = sorRes.value.iterations[0];
    const firstRow = sorRes.value.iterations[1];
    expect(seedRow && firstRow).toBeDefined();
    if (!seedRow || !firstRow) {
      return;
    }

    const formattedSeed = formatIterativeStep(
      sorRes.value.recurrenceEquations,
      seedRow,
      null,
      { method: 'sor', relaxationFactorOmega: 1.25 },
      2
    );
    expect(formattedSeed.iterationIndex).toBe(0);
    expect(formattedSeed.stepErrorLatex).toBeNull();
    for (const eq of formattedSeed.equations) {
      expectValidKatex(eq.latex);
    }

    const sorStep2 = formatIterativeStep(
      sorRes.value.recurrenceEquations,
      firstRow,
      seedRow,
      { method: 'sor', relaxationFactorOmega: 1.25 },
      2
    );
    const sorStep10 = formatIterativeStep(
      sorRes.value.recurrenceEquations,
      firstRow,
      seedRow,
      { method: 'sor', relaxationFactorOmega: 1.25 },
      10
    );
    expect(sorStep2.equations[0]?.latex).toContain('1{,}25');
    expect(sorStep10.equations[0]?.latex).toContain('1{,}2500000000');
    expect(sorStep2.stepErrorLatex).not.toBeNull();
    if (sorStep2.stepErrorLatex !== null) {
      expectValidKatex(sorStep2.stepErrorLatex);
    }
    for (const eq of [...sorStep2.equations, ...sorStep10.equations]) {
      expectValidKatex(eq.latex);
    }
  });

  it('formats Newton symbolic system (preserving ln) and numeric steps at precision 2 and 10', () => {
    const preset = getNonlinearPresetById('nr-logaritmico');
    const result = solveWithNewtonRaphson2x2(
      preset.equationOneText,
      preset.equationTwoText,
      preset.initialPoint,
      {
        stoppingErrorTolerance: preset.stoppingErrorTolerance,
        maximumIterationCount: preset.maximumIterationCount,
      }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const symbolic = formatSymbolicNewtonSystem(result.value.symbolicSystem);
    expect(symbolic.equationOneLatex).toContain('ln');
    expectValidKatex(symbolic.equationOneLatex);
    expectValidKatex(symbolic.equationTwoLatex);
    expectValidKatex(symbolic.jacobianLatex);

    // Spanish sen(...) alias also renders valid KaTeX preserving sen in equation preview
    const senResult = solveWithNewtonRaphson2x2('x^2 + y^3 - 5', 'x*sen(x) - y*cos(x) - 1', [1, 1], {
      stoppingErrorTolerance: 1e-8,
      maximumIterationCount: 100,
    });
    expect(senResult.ok).toBe(true);
    if (senResult.ok) {
      const senSymbolic = formatSymbolicNewtonSystem(senResult.value.symbolicSystem);
      expect(senSymbolic.equationTwoLatex).toContain('sen');
      expectValidKatex(senSymbolic.equationTwoLatex);
      expectValidKatex(senSymbolic.jacobianLatex);
    }

    const seed = formatNewtonSeedStep(result.value.initialPoint, 2);
    expect(seed.iterationIndex).toBe(0);
    expectValidKatex(seed.pointLatex);

    const firstStep = result.value.iterations[0];
    expect(firstStep).toBeDefined();
    if (!firstStep) {
      return;
    }

    const step2 = formatNewtonIterationStep(firstStep, 2);
    const step10 = formatNewtonIterationStep(firstStep, 10);
    expect(step2.nextPointText).not.toBe(step10.nextPointText);
    expect(step2.stepErrorText).not.toBe(step10.stepErrorText);

    for (const latexString of [
      step2.previousPointLatex,
      step2.functionVectorLatex,
      step2.jacobianMatrixLatex,
      step2.determinantLatex,
      step2.inverseJacobianLatex,
      step2.deltaVectorLatex,
      step2.updateEquationLatex,
      step2.stepErrorLatex,
      step2.residualLatex,
      step10.updateEquationLatex,
    ]) {
      expectValidKatex(latexString);
    }
  });
});
