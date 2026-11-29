import { describe, expect, it } from 'vitest';
import {
  computeDeterminant2x2,
  computeLinearResidualInfinityNorm,
  invertMatrix2x2,
  multiplyMatrixByVector,
  solveBackwardSubstitution,
  solveForwardSubstitution,
} from './linalg';
import { readMatrixEntry, readVectorEntry, writeMatrixEntry, writeVectorEntry } from './matrixAccess';
import {
  computeVectorDifferenceInfinityNorm,
  computeVectorInfinityNorm,
  isApproximatelyZero,
  parseNumericInput,
  validateInitialPoint2D,
  validateLinearSystemInputs,
  validateMatrixDimension,
  validateMaximumIterationCount,
  validatePlotAxisRange,
  validateRelaxationFactorOmega,
  validateStoppingErrorTolerance,
} from './numeric';
import {
  getLinearPresetById,
  getLinearPresetsForRoute,
  LINEAR_PRESETS,
  LINEAR_PRESETS_BY_ID,
} from './presets/linearPresets';
import { NUMERIC_ZERO_TOLERANCE, type LinearPresetId } from './types';

describe('matrixAccess', () => {
  it('preserves zero entries and enforces bounds without non-null assertions', () => {
    const matrix = [
      [0, -2],
      [3, 0],
    ];
    const vector = [0, 5];

    expect(readMatrixEntry(matrix, 0, 0)).toBe(0);
    expect(readVectorEntry(vector, 0)).toBe(0);

    writeMatrixEntry(matrix, 1, 1, 9);
    writeVectorEntry(vector, 0, -4);
    expect(readMatrixEntry(matrix, 1, 1)).toBe(9);
    expect(readVectorEntry(vector, 0)).toBe(-4);

    expect(() => readMatrixEntry(matrix, 2, 0)).toThrow(RangeError);
    expect(() => readMatrixEntry(matrix, 0, 2)).toThrow(RangeError);
    expect(() => readVectorEntry(vector, 2)).toThrow(RangeError);
    expect(() => writeMatrixEntry(matrix, 0, -1, 1)).toThrow(RangeError);
    expect(() => writeVectorEntry(vector, 5, 1)).toThrow(RangeError);
  });
});

describe('parseNumericInput', () => {
  const cellLocation = { field: 'coefficientMatrixA' as const, rowIndex: 1, columnIndex: 2 };

  it('accepts signed decimals with dot or comma, scientific notation, and fractions', () => {
    expect(parseNumericInput(' -1,5 ', cellLocation)).toEqual({ ok: true, value: -1.5 });
    expect(parseNumericInput('.25', cellLocation)).toEqual({ ok: true, value: 0.25 });
    expect(parseNumericInput(',5', cellLocation)).toEqual({ ok: true, value: 0.5 });
    expect(parseNumericInput('1.', cellLocation)).toEqual({ ok: true, value: 1 });
    expect(parseNumericInput('1e-6', cellLocation)).toEqual({ ok: true, value: 1e-6 });
    expect(parseNumericInput('+2,5E+2', cellLocation)).toEqual({ ok: true, value: 250 });
    expect(parseNumericInput('-0', cellLocation)).toEqual({ ok: true, value: 0 });

    const fractionResult = parseNumericInput(' 1 / 3 ', cellLocation);
    expect(fractionResult.ok).toBe(true);
    if (fractionResult.ok) {
      expect(fractionResult.value).toBeCloseTo(1 / 3, 15);
    }

    const decimalFractionResult = parseNumericInput('-1,5 / 0.5', cellLocation);
    expect(decimalFractionResult).toEqual({ ok: true, value: -3 });
  });

  it('rejects empty fields with REQUIRED and preserves location', () => {
    expect(parseNumericInput('   ', cellLocation)).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'REQUIRED', ...cellLocation },
    });
  });

  it('rejects malformed literals and malformed fractions with INVALID_NUMBER', () => {
    for (const invalidText of ['.', ',', '-.', '1.2.3', '1,2,3', '1e', '1e+', '0x10', '1/2/3', '1/', '/2', 'abc']) {
      expect(parseNumericInput(invalidText, cellLocation)).toEqual({
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'INVALID_NUMBER', ...cellLocation },
      });
    }
  });

  it('rejects explicit NaN/Infinity and overflow with NOT_FINITE', () => {
    for (const nonFiniteText of ['NaN', 'Infinity', '-Infinity', '+infinity', '1e309', 'Infinity/0', '1/Infinity', '1e308/1e-308']) {
      expect(parseNumericInput(nonFiniteText, cellLocation)).toEqual({
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', ...cellLocation },
      });
    }
  });

  it('rejects zero denominators in fractions with finite operands using ZERO_DENOMINATOR', () => {
    for (const zeroDenominatorText of ['1/0', '0/0', '5/-0.0', '3/0,0']) {
      expect(parseNumericInput(zeroDenominatorText, { field: 'rightHandSideVectorB', entryIndex: 0 })).toEqual({
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          detailCode: 'ZERO_DENOMINATOR',
          field: 'rightHandSideVectorB',
          entryIndex: 0,
        },
      });
    }
  });
});

describe('numeric validators and norms', () => {
  it('checks zero threshold strictly against NUMERIC_ZERO_TOLERANCE', () => {
    expect(isApproximatelyZero(0)).toBe(true);
    expect(isApproximatelyZero(NUMERIC_ZERO_TOLERANCE * 0.5)).toBe(true);
    expect(isApproximatelyZero(NUMERIC_ZERO_TOLERANCE)).toBe(false);
    expect(isApproximatelyZero(-NUMERIC_ZERO_TOLERANCE)).toBe(false);
  });

  it('enforces NOT_INTEGER before OUT_OF_RANGE on integer bounded fields', () => {
    expect(validateMatrixDimension(1.5)).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_INTEGER', field: 'matrixDimension' },
    });
    expect(validateMatrixDimension(1)).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'matrixDimension',
        minimumValue: 2,
        maximumValue: 6,
        bounds: 'inclusive',
      },
    });
    expect(validateMaximumIterationCount(0.5)).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_INTEGER', field: 'maximumIterationCount' },
    });
    expect(validateMaximumIterationCount(1001)).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'maximumIterationCount',
        minimumValue: 1,
        maximumValue: 1000,
        bounds: 'inclusive',
      },
    });
  });

  it('validates tolerance inclusive bounds, omega exclusive bounds, and plot ranges', () => {
    expect(validateStoppingErrorTolerance(1e-12).ok).toBe(true);
    expect(validateStoppingErrorTolerance(1).ok).toBe(true);
    expect(validateStoppingErrorTolerance(0)).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'stoppingErrorTolerance',
        minimumValue: 1e-12,
        maximumValue: 1,
        bounds: 'inclusive',
      },
    });

    expect(validateRelaxationFactorOmega(0)).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'relaxationFactorOmega',
        minimumValue: 0,
        maximumValue: 2,
        bounds: 'exclusive',
      },
    });
    expect(validateRelaxationFactorOmega(2).ok).toBe(false);
    expect(validateRelaxationFactorOmega(1.25)).toEqual({ ok: true, value: 1.25 });

    expect(validatePlotAxisRange(-5, 5, 'x')).toEqual({ ok: true, value: [-5, 5] });
    expect(validatePlotAxisRange(5, 5, 'x')).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'INVALID_RANGE', field: 'plotXRange' },
    });
    expect(validatePlotAxisRange(-1e308, 1e308, 'y')).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'INVALID_RANGE', field: 'plotYRange' },
    });
    expect(validatePlotAxisRange(Number.NaN, 5, 'y')).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: 'plotYMinimum' },
    });
  });

  it('validates linear system inputs in canonical order (dimension, shape, then values)', () => {
    expect(
      validateLinearSystemInputs(
        [
          [1, 2],
          [3],
        ],
        [1, 2]
      )
    ).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field: 'coefficientMatrixA',
        expectedDimension: 2,
        actualRowCount: 2,
        mismatchedRow: { rowIndex: 1, actualColumnCount: 1 },
      },
    });

    expect(
      validateLinearSystemInputs(
        [
          [1, 2],
          [3, 4],
        ],
        [1]
      )
    ).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field: 'rightHandSideVectorB',
        expectedLength: 2,
        actualLength: 1,
      },
    });

    expect(
      validateLinearSystemInputs(
        [
          [1, Number.POSITIVE_INFINITY],
          [3, Number.NaN],
        ],
        [Number.NaN, 2],
        [Number.NaN, 0]
      )
    ).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'NOT_FINITE',
        field: 'coefficientMatrixA',
        rowIndex: 0,
        columnIndex: 1,
      },
    });

    expect(
      validateLinearSystemInputs(
        [
          [1, 2],
          [3, 4],
        ],
        [1, 2],
        [0, Number.NaN]
      )
    ).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'NOT_FINITE',
        field: 'initialGuessVector',
        entryIndex: 1,
      },
    });

    expect(validateInitialPoint2D([1])).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field: 'initialPoint',
        expectedLength: 2,
        actualLength: 1,
      },
    });

    expect(computeVectorInfinityNorm([1, -7, 3])).toBe(7);
    expect(computeVectorDifferenceInfinityNorm([1, 4], [2, 1])).toBe(3);
  });
});

describe('linalg operations', () => {
  it('computes matrix-vector products, residuals, and triangular substitutions', () => {
    const preset = getLinearPresetById('lu-3x3-clase');
    const luExpectation = preset.luExpectation;
    expect(luExpectation).toBeDefined();
    if (!luExpectation) {
      return;
    }

    expect(multiplyMatrixByVector(preset.coefficientMatrixA, preset.referenceSolution)).toEqual(
      preset.rightHandSideVectorB
    );
    expect(
      computeLinearResidualInfinityNorm(
        preset.coefficientMatrixA,
        preset.referenceSolution,
        preset.rightHandSideVectorB
      )
    ).toBe(0);

    const forward = solveForwardSubstitution(luExpectation.expectedMatrixL, preset.rightHandSideVectorB);
    expect(forward.ok).toBe(true);
    if (forward.ok) {
      expect(forward.value.solutionVector).toEqual([3, 10, -1]);
      expect(forward.value.steps).toHaveLength(3);

      const backward = solveBackwardSubstitution(
        luExpectation.expectedMatrixU,
        forward.value.solutionVector
      );
      expect(backward.ok).toBe(true);
      if (backward.ok) {
        expect(backward.value.solutionVector).toEqual([4, 2, 1]);
        expect(backward.value.steps).toHaveLength(3);
      }
    }

    const overflow = solveBackwardSubstitution(
      [
        [1e-10, 0],
        [0, 1],
      ],
      [1e305, 1]
    );
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.error).toEqual({ code: 'NUMERIC_OVERFLOW', stage: 'LU_SUBSTITUTION' });
      expect(overflow.partialTrace?.completedSteps).toHaveLength(1);
    }

    const multiplicationOverflow = solveBackwardSubstitution(
      [
        [1, 1e200],
        [0, 1],
      ],
      [0, 1e200]
    );
    expect(multiplicationOverflow.ok).toBe(false);
    if (!multiplicationOverflow.ok) {
      expect(multiplicationOverflow.error).toEqual({
        code: 'NUMERIC_OVERFLOW',
        stage: 'LU_SUBSTITUTION',
      });
      expect(multiplicationOverflow.partialTrace?.completedSteps).toHaveLength(1);
    }
  });

  it('computes 2x2 determinant, inverse, singularity, and overflow', () => {
    expect(
      computeDeterminant2x2([
        [6.5, 1.5],
        [36.75, 32.5],
      ])
    ).toBeCloseTo(156.125, 10);

    const inverted = invertMatrix2x2([
      [4, 7],
      [2, 6],
    ]);
    expect(inverted.ok).toBe(true);
    if (inverted.ok) {
      expect(inverted.determinant).toBe(10);
      expect(readMatrixEntry(inverted.inverseMatrix, 0, 0)).toBeCloseTo(0.6, 12);
      expect(readMatrixEntry(inverted.inverseMatrix, 0, 1)).toBeCloseTo(-0.7, 12);
      expect(readMatrixEntry(inverted.inverseMatrix, 1, 0)).toBeCloseTo(-0.2, 12);
      expect(readMatrixEntry(inverted.inverseMatrix, 1, 1)).toBeCloseTo(0.4, 12);
    }

    expect(
      invertMatrix2x2([
        [1, 2],
        [2, 4],
      ])
    ).toEqual({ ok: false, reason: 'SINGULAR', determinant: 0 });

    expect(
      invertMatrix2x2([
        [1e200, 1],
        [1, 1e200],
      ])
    ).toEqual({ ok: false, reason: 'OVERFLOW' });
  });
});

describe('linearPresets catalog', () => {
  it('publishes all seven canonical linear preset IDs with consistent reference solutions', () => {
    const expectedIds: LinearPresetId[] = [
      'lu-3x3-clase',
      'lu-robotica-clase',
      'jacobi-dominante',
      'jacobi-reordenar',
      'sor-clasico',
      'sor-tolerancia',
      'gs-electronica',
    ];

    expect(LINEAR_PRESETS).toHaveLength(7);
    expect(Object.keys(LINEAR_PRESETS_BY_ID)).toEqual(expectedIds);
    expect(getLinearPresetsForRoute('#/lu')).toHaveLength(2);
    expect(getLinearPresetsForRoute('#/jacobi')).toHaveLength(2);
    expect(getLinearPresetsForRoute('#/gauss-seidel')).toHaveLength(3);

    for (const preset of LINEAR_PRESETS) {
      const residual = computeLinearResidualInfinityNorm(
        preset.coefficientMatrixA,
        preset.referenceSolution,
        preset.rightHandSideVectorB
      );
      expect(residual).toBeLessThan(1e-6);
    }
  });
});
