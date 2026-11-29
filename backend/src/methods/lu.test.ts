import { describe, expect, it } from 'vitest';
import { readMatrixEntry, readVectorEntry } from '../matrixAccess';
import { getLinearPresetById } from '../presets/linearPresets';
import type { Matrix } from '../types';
import { solveLinearSystemWithLU } from './lu';

function multiplySquareMatrices(leftMatrix: Matrix, rightMatrix: Matrix): Matrix {
  const dimension = leftMatrix.length;
  return Array.from({ length: dimension }, (_, rowIndex) =>
    Array.from({ length: dimension }, (_, columnIndex) => {
      let sum = 0;
      for (let k = 0; k < dimension; k += 1) {
        sum += readMatrixEntry(leftMatrix, rowIndex, k) * readMatrixEntry(rightMatrix, k, columnIndex);
      }
      return sum;
    })
  );
}

function expectMatricesClose(actualMatrix: Matrix, expectedMatrix: Matrix, digits = 10): void {
  expect(actualMatrix).toHaveLength(expectedMatrix.length);
  for (let rowIndex = 0; rowIndex < expectedMatrix.length; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < expectedMatrix.length; columnIndex += 1) {
      expect(readMatrixEntry(actualMatrix, rowIndex, columnIndex)).toBeCloseTo(
        readMatrixEntry(expectedMatrix, rowIndex, columnIndex),
        digits
      );
    }
  }
}

describe('solveLinearSystemWithLU', () => {
  it('solves lu-3x3-clase matching L, U, x, det, and elimination count', () => {
    const preset = getLinearPresetById('lu-3x3-clase');
    const expectation = preset.luExpectation;
    expect(expectation).toBeDefined();
    if (!expectation) {
      return;
    }

    const result = solveLinearSystemWithLU(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      { enablePartialPivoting: false }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expectMatricesClose(result.value.matrixL, expectation.expectedMatrixL, 10);
    expectMatricesClose(result.value.matrixU, expectation.expectedMatrixU, 10);
    expect(result.value.intermediateVectorY).toEqual([3, 10, -1]);
    preset.referenceSolution.forEach((expectedValue, index) => {
      expect(readVectorEntry(result.value.solutionVectorX, index)).toBeCloseTo(expectedValue, 10);
    });
    expect(result.value.matrixDeterminantL).toBe(1);
    expect(result.value.matrixDeterminantU).toBeCloseTo(expectation.expectedDeterminantA, 10);
    expect(result.value.matrixDeterminantA).toBeCloseTo(expectation.expectedDeterminantA, 10);
    expect(result.value.rowSwapCount).toBe(0);
    expect(result.value.residualInfinityNorm).toBeLessThan(1e-10);

    const eliminationSteps = result.value.steps.filter((step) => step.kind === 'eliminate');
    expect(eliminationSteps).toHaveLength(expectation.expectedEliminationCount ?? 3);
    expect(eliminationSteps.map((step) => step.multiplierLambda)).toEqual([2, -3, 1]);
  });

  it('solves lu-robotica-clase matching reference solution and factors', () => {
    const preset = getLinearPresetById('lu-robotica-clase');
    const expectation = preset.luExpectation;
    expect(expectation).toBeDefined();
    if (!expectation) {
      return;
    }

    const result = solveLinearSystemWithLU(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      { enablePartialPivoting: false }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expectMatricesClose(result.value.matrixL, expectation.expectedMatrixL, 10);
    expectMatricesClose(result.value.matrixU, expectation.expectedMatrixU, 10);
    preset.referenceSolution.forEach((expectedValue, index) => {
      expect(readVectorEntry(result.value.solutionVectorX, index)).toBeCloseTo(expectedValue, 10);
    });
    expect(result.value.matrixDeterminantA).toBeCloseTo(expectation.expectedDeterminantA, 10);
    expect(result.value.residualInfinityNorm).toBeLessThan(1e-10);
  });

  it('omits eliminate steps when entry below pivot is numerically zero', () => {
    const sorClasico = getLinearPresetById('sor-clasico');
    const result = solveLinearSystemWithLU(
      sorClasico.coefficientMatrixA,
      sorClasico.rightHandSideVectorB,
      { enablePartialPivoting: false }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const eliminationSteps = result.value.steps.filter((step) => step.kind === 'eliminate');
    expect(eliminationSteps).toHaveLength(2);
    expect(readMatrixEntry(result.value.matrixL, 2, 0)).toBe(0);
    sorClasico.referenceSolution.forEach((expectedValue, index) => {
      expect(readVectorEntry(result.value.solutionVectorX, index)).toBeCloseTo(expectedValue, 10);
    });
    expect(result.value.residualInfinityNorm).toBeLessThan(1e-10);
  });

  it('handles zero initial pivot with ZERO_PIVOT (no pivot) and PA = LU with signed determinant (pivoting)', () => {
    const matrixA = [
      [0, 1],
      [1, 0],
    ];
    const vectorB = [1, 2];

    const withoutPivoting = solveLinearSystemWithLU(matrixA, vectorB, {
      enablePartialPivoting: false,
    });
    expect(withoutPivoting.ok).toBe(false);
    if (!withoutPivoting.ok) {
      expect(withoutPivoting.error).toEqual({ code: 'ZERO_PIVOT', pivotRowIndex: 0 });
      expect(withoutPivoting.partialTrace?.steps).toHaveLength(1);
      expect(withoutPivoting.partialTrace?.steps[0]?.kind).toBe('start');
    }

    const withPivoting = solveLinearSystemWithLU(matrixA, vectorB, {
      enablePartialPivoting: true,
    });
    expect(withPivoting.ok).toBe(true);
    if (!withPivoting.ok) {
      return;
    }

    expect(withPivoting.value.rowSwapCount).toBe(1);
    expect(withPivoting.value.solutionVectorX).toEqual([2, 1]);
    expect(withPivoting.value.matrixDeterminantU).toBe(1);
    expect(withPivoting.value.matrixDeterminantA).toBe(-1);
    expect(withPivoting.value.steps.some((step) => step.kind === 'swap')).toBe(true);

    const productPA = multiplySquareMatrices(withPivoting.value.matrixP, matrixA);
    const productLU = multiplySquareMatrices(withPivoting.value.matrixL, withPivoting.value.matrixU);
    expectMatricesClose(productLU, productPA, 10);
  });

  it('preserves first row on equal pivot magnitudes when pivoting', () => {
    const result = solveLinearSystemWithLU(
      [
        [2, 1],
        [-2, 3],
      ],
      [3, 1],
      { enablePartialPivoting: true }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.value.rowSwapCount).toBe(0);
    expect(result.value.steps.some((step) => step.kind === 'swap')).toBe(false);
    expect(readVectorEntry(result.value.solutionVectorX, 0)).toBeCloseTo(1, 10);
    expect(readVectorEntry(result.value.solutionVectorX, 1)).toBeCloseTo(1, 10);
  });

  it('detects final singular pivot both without and with pivoting, preserving accepted steps', () => {
    const matrixA = [
      [1, 2],
      [2, 4],
    ];
    const vectorB = [3, 6];

    const withoutPivoting = solveLinearSystemWithLU(matrixA, vectorB, {
      enablePartialPivoting: false,
    });
    expect(withoutPivoting.ok).toBe(false);
    if (!withoutPivoting.ok) {
      expect(withoutPivoting.error).toEqual({ code: 'SINGULAR_MATRIX' });
      expect(withoutPivoting.partialTrace?.steps.map((step) => step.kind)).toEqual([
        'start',
        'eliminate',
      ]);
    }

    const withPivoting = solveLinearSystemWithLU(matrixA, vectorB, {
      enablePartialPivoting: true,
    });
    expect(withPivoting.ok).toBe(false);
    if (!withPivoting.ok) {
      expect(withPivoting.error).toEqual({ code: 'SINGULAR_MATRIX' });
      expect(withPivoting.partialTrace?.steps.map((step) => step.kind)).toEqual([
        'start',
        'swap',
        'eliminate',
      ]);
    }

    const zeroColumnWithPivoting = solveLinearSystemWithLU(
      [
        [0, 1],
        [0, 2],
      ],
      [1, 2],
      { enablePartialPivoting: true }
    );
    expect(zeroColumnWithPivoting.ok).toBe(false);
    if (!zeroColumnWithPivoting.ok) {
      expect(zeroColumnWithPivoting.error).toEqual({ code: 'SINGULAR_MATRIX' });
      expect(zeroColumnWithPivoting.partialTrace?.steps.map((step) => step.kind)).toEqual(['start']);
    }
  });

  it('reports NUMERIC_OVERFLOW with accepted partial trace across elimination, substitution, and verification', () => {
    const eliminationOverflow = solveLinearSystemWithLU(
      [
        [1e-10, 1e305],
        [1e10, 0],
      ],
      [1, 1],
      { enablePartialPivoting: false }
    );
    expect(eliminationOverflow.ok).toBe(false);
    if (!eliminationOverflow.ok) {
      expect(eliminationOverflow.error).toEqual({
        code: 'NUMERIC_OVERFLOW',
        stage: 'LU_ELIMINATION',
      });
      expect(eliminationOverflow.partialTrace?.steps.map((step) => step.kind)).toEqual(['start']);
    }

    const substitutionOverflow = solveLinearSystemWithLU(
      [
        [1e-10, 0],
        [0, 1],
      ],
      [1e305, 1],
      { enablePartialPivoting: false }
    );
    expect(substitutionOverflow.ok).toBe(false);
    if (!substitutionOverflow.ok) {
      expect(substitutionOverflow.error).toEqual({
        code: 'NUMERIC_OVERFLOW',
        stage: 'LU_SUBSTITUTION',
      });
      expect(substitutionOverflow.partialTrace?.steps.some((step) => step.kind === 'factorized')).toBe(
        true
      );
      expect(substitutionOverflow.partialTrace?.forwardSubstitutionSteps).toHaveLength(2);
      expect(substitutionOverflow.partialTrace?.backwardSubstitutionSteps).toHaveLength(1);
    }

    const verificationOverflow = solveLinearSystemWithLU(
      [
        [1e200, 0],
        [0, 1e200],
      ],
      [1e200, 1e200],
      { enablePartialPivoting: false }
    );
    expect(verificationOverflow.ok).toBe(false);
    if (!verificationOverflow.ok) {
      expect(verificationOverflow.error).toEqual({
        code: 'NUMERIC_OVERFLOW',
        stage: 'LU_VERIFICATION',
      });
      expect(verificationOverflow.partialTrace?.forwardSubstitutionSteps).toHaveLength(2);
      expect(verificationOverflow.partialTrace?.backwardSubstitutionSteps).toHaveLength(2);
    }
  });

  it('solves the reproducible 6x6 oracle from context.md §6 within tolerance', () => {
    const matrixA: Matrix = Array.from({ length: 6 }, (_, rowIndex) =>
      Array.from({ length: 6 }, (_, columnIndex) => (rowIndex === columnIndex ? 8 : 1))
    );
    const vectorB = [28, 35, 42, 49, 56, 63];
    const referenceSolution = [1, 2, 3, 4, 5, 6];

    const result = solveLinearSystemWithLU(matrixA, vectorB, { enablePartialPivoting: false });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    referenceSolution.forEach((expectedValue, index) => {
      expect(readVectorEntry(result.value.solutionVectorX, index)).toBeCloseTo(expectedValue, 10);
    });
    expect(result.value.residualInfinityNorm).toBeLessThan(1e-10);

    const productLU = multiplySquareMatrices(result.value.matrixL, result.value.matrixU);
    expectMatricesClose(productLU, matrixA, 10);
  });

  it('rejects invalid inputs without partialTrace and does not mutate caller inputs', () => {
    const invalidResult = solveLinearSystemWithLU([[1]], [1], { enablePartialPivoting: false });
    expect(invalidResult.ok).toBe(false);
    if (!invalidResult.ok) {
      expect(invalidResult.error.code).toBe('INVALID_INPUT');
      expect(invalidResult.partialTrace).toBeUndefined();
    }

    const matrixA = [
      [2, 1],
      [4, 5],
    ];
    const vectorB = [3, 9];
    solveLinearSystemWithLU(matrixA, vectorB, { enablePartialPivoting: true });
    expect(matrixA).toEqual([
      [2, 1],
      [4, 5],
    ]);
    expect(vectorB).toEqual([3, 9]);
  });
});
