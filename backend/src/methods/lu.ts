import {
  computeLinearResidualInfinityNorm,
  multiplyMatrixByVector,
  solveBackwardSubstitution,
  solveForwardSubstitution,
} from '../linalg';
import { readMatrixEntry, writeMatrixEntry } from '../matrixAccess';
import {
  cloneMatrix,
  createIdentityMatrix,
  isApproximatelyZero,
  validateLinearSystemInputs,
} from '../numeric';
import type {
  LuSolverOptions,
  LUStep,
  LUTrace,
  Matrix,
  PartialLUTrace,
  Result,
  Vector,
} from '../types';

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function swapMatrixRowsInRange(
  matrix: Matrix,
  firstRowIndex: number,
  secondRowIndex: number,
  columnEndExclusive: number
): void {
  for (let columnIndex = 0; columnIndex < columnEndExclusive; columnIndex += 1) {
    const firstValue = readMatrixEntry(matrix, firstRowIndex, columnIndex);
    const secondValue = readMatrixEntry(matrix, secondRowIndex, columnIndex);
    writeMatrixEntry(matrix, firstRowIndex, columnIndex, secondValue);
    writeMatrixEntry(matrix, secondRowIndex, columnIndex, firstValue);
  }
}

export function solveLinearSystemWithLU(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  solverOptions: LuSolverOptions
): Result<LUTrace, PartialLUTrace> {
  const validatedInputs = validateLinearSystemInputs(coefficientMatrixA, rightHandSideVectorB);
  if (!validatedInputs.ok) {
    return validatedInputs;
  }

  const {
    dimension,
    coefficientMatrixA: validatedMatrixA,
    rightHandSideVectorB: validatedVectorB,
  } = validatedInputs.value;

  const workingMatrixU = cloneMatrix(validatedMatrixA);
  const workingMatrixL = createIdentityMatrix(dimension);
  const workingMatrixP = createIdentityMatrix(dimension);
  const steps: LUStep[] = [
    {
      kind: 'start',
      matrixU: cloneMatrix(workingMatrixU),
      matrixL: cloneMatrix(workingMatrixL),
      matrixP: cloneMatrix(workingMatrixP),
    },
  ];
  let rowSwapCount = 0;

  for (let p = 0; p < dimension - 1; p += 1) {
    if (solverOptions.enablePartialPivoting) {
      let bestPivotRowIndex = p;
      let bestPivotMagnitude = Math.abs(readMatrixEntry(workingMatrixU, p, p));

      for (let candidateRowIndex = p + 1; candidateRowIndex < dimension; candidateRowIndex += 1) {
        const candidateMagnitude = Math.abs(readMatrixEntry(workingMatrixU, candidateRowIndex, p));
        if (candidateMagnitude > bestPivotMagnitude) {
          bestPivotMagnitude = candidateMagnitude;
          bestPivotRowIndex = candidateRowIndex;
        }
      }

      if (isApproximatelyZero(bestPivotMagnitude)) {
        return {
          ok: false,
          error: { code: 'SINGULAR_MATRIX' },
          partialTrace: { steps },
        };
      }

      if (bestPivotRowIndex !== p) {
        swapMatrixRowsInRange(workingMatrixU, p, bestPivotRowIndex, dimension);
        swapMatrixRowsInRange(workingMatrixP, p, bestPivotRowIndex, dimension);
        swapMatrixRowsInRange(workingMatrixL, p, bestPivotRowIndex, p);
        rowSwapCount += 1;
        steps.push({
          kind: 'swap',
          pivotRowIndex: p,
          swappedWithRowIndex: bestPivotRowIndex,
          matrixU: cloneMatrix(workingMatrixU),
          matrixL: cloneMatrix(workingMatrixL),
          matrixP: cloneMatrix(workingMatrixP),
        });
      }
    } else if (isApproximatelyZero(readMatrixEntry(workingMatrixU, p, p))) {
      return {
        ok: false,
        error: { code: 'ZERO_PIVOT', pivotRowIndex: p },
        partialTrace: { steps },
      };
    }

    const pivotValue = readMatrixEntry(workingMatrixU, p, p);

    for (let q = p + 1; q < dimension; q += 1) {
      const targetPivotColumnEntry = readMatrixEntry(workingMatrixU, q, p);
      if (isApproximatelyZero(targetPivotColumnEntry)) {
        writeMatrixEntry(workingMatrixL, q, p, 0);
        writeMatrixEntry(workingMatrixU, q, p, 0);
        continue;
      }

      const multiplierLambda = normalizeNegativeZero(-targetPivotColumnEntry / pivotValue);
      const lowerMultiplierEntry = normalizeNegativeZero(-multiplierLambda);
      if (!Number.isFinite(multiplierLambda) || !Number.isFinite(lowerMultiplierEntry)) {
        return {
          ok: false,
          error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_ELIMINATION' },
          partialTrace: { steps },
        };
      }

      const updatedTargetRowTail: Vector = [];
      for (let c = p + 1; c < dimension; c += 1) {
        const nextEntry =
          readMatrixEntry(workingMatrixU, q, c) +
          multiplierLambda * readMatrixEntry(workingMatrixU, p, c);
        if (!Number.isFinite(nextEntry)) {
          return {
            ok: false,
            error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_ELIMINATION' },
            partialTrace: { steps },
          };
        }
        updatedTargetRowTail.push(normalizeNegativeZero(nextEntry));
      }

      writeMatrixEntry(workingMatrixU, q, p, 0);
      for (let c = p + 1; c < dimension; c += 1) {
        const tailIndex = c - (p + 1);
        const tailValue = updatedTargetRowTail[tailIndex];
        if (tailValue === undefined) {
          throw new RangeError(`Missing updated target row entry at offset ${tailIndex}.`);
        }
        writeMatrixEntry(workingMatrixU, q, c, tailValue);
      }
      writeMatrixEntry(workingMatrixL, q, p, lowerMultiplierEntry);

      steps.push({
        kind: 'eliminate',
        pivotRowIndex: p,
        targetRowIndex: q,
        multiplierLambda,
        matrixU: cloneMatrix(workingMatrixU),
        matrixL: cloneMatrix(workingMatrixL),
      });
    }
  }

  const finalPivotValue = readMatrixEntry(workingMatrixU, dimension - 1, dimension - 1);
  if (isApproximatelyZero(finalPivotValue)) {
    return {
      ok: false,
      error: { code: 'SINGULAR_MATRIX' },
      partialTrace: { steps },
    };
  }

  steps.push({
    kind: 'factorized',
    matrixL: cloneMatrix(workingMatrixL),
    matrixU: cloneMatrix(workingMatrixU),
    matrixP: cloneMatrix(workingMatrixP),
  });

  const permutedVectorB = multiplyMatrixByVector(workingMatrixP, validatedVectorB);
  const forwardResult = solveForwardSubstitution(workingMatrixL, permutedVectorB);
  if (!forwardResult.ok) {
    return {
      ok: false,
      error: forwardResult.error,
      partialTrace: {
        steps,
        forwardSubstitutionSteps: forwardResult.partialTrace?.completedSteps,
      },
    };
  }

  const backwardResult = solveBackwardSubstitution(
    workingMatrixU,
    forwardResult.value.solutionVector
  );
  if (!backwardResult.ok) {
    return {
      ok: false,
      error: backwardResult.error,
      partialTrace: {
        steps,
        forwardSubstitutionSteps: forwardResult.value.steps,
        backwardSubstitutionSteps: backwardResult.partialTrace?.completedSteps,
      },
    };
  }

  const matrixDeterminantL = 1;
  let matrixDeterminantU = 1;
  for (let i = 0; i < dimension; i += 1) {
    matrixDeterminantU *= readMatrixEntry(workingMatrixU, i, i);
  }
  matrixDeterminantU = normalizeNegativeZero(matrixDeterminantU);
  const determinantSign = rowSwapCount % 2 === 0 ? 1 : -1;
  const matrixDeterminantA = normalizeNegativeZero(determinantSign * matrixDeterminantU);

  const residualInfinityNorm = computeLinearResidualInfinityNorm(
    validatedMatrixA,
    backwardResult.value.solutionVector,
    validatedVectorB
  );

  if (
    !Number.isFinite(matrixDeterminantU) ||
    !Number.isFinite(matrixDeterminantA) ||
    !Number.isFinite(residualInfinityNorm)
  ) {
    return {
      ok: false,
      error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_VERIFICATION' },
      partialTrace: {
        steps,
        forwardSubstitutionSteps: forwardResult.value.steps,
        backwardSubstitutionSteps: backwardResult.value.steps,
      },
    };
  }

  return {
    ok: true,
    value: {
      steps,
      rowSwapCount,
      matrixL: workingMatrixL,
      matrixU: workingMatrixU,
      matrixP: workingMatrixP,
      forwardSubstitutionSteps: forwardResult.value.steps,
      backwardSubstitutionSteps: backwardResult.value.steps,
      intermediateVectorY: forwardResult.value.solutionVector,
      solutionVectorX: backwardResult.value.solutionVector,
      matrixDeterminantA,
      matrixDeterminantL,
      matrixDeterminantU,
      residualInfinityNorm,
    },
  };
}
