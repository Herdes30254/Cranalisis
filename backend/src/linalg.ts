import { readMatrixEntry, readVectorEntry, writeVectorEntry } from './matrixAccess';
import { createZeroVector, isApproximatelyZero } from './numeric';
import {
  SINGULAR_JACOBIAN_RELATIVE_TOLERANCE,
  type Matrix,
  type Result,
  type SubstitutionStep,
  type Vector,
} from './types';

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

export function multiplyMatrixByVector(matrix: Matrix, vector: Vector): Vector {
  const rowCount = matrix.length;
  const resultVector = createZeroVector(rowCount);

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    let dotProduct = 0;
    for (let columnIndex = 0; columnIndex < vector.length; columnIndex += 1) {
      dotProduct += readMatrixEntry(matrix, rowIndex, columnIndex) * readVectorEntry(vector, columnIndex);
    }
    writeVectorEntry(resultVector, rowIndex, dotProduct);
  }

  return resultVector;
}

export function computeLinearResidualInfinityNorm(
  coefficientMatrixA: Matrix,
  solutionVectorX: Vector,
  rightHandSideVectorB: Vector
): number {
  const productVector = multiplyMatrixByVector(coefficientMatrixA, solutionVectorX);
  let maximumResidual = 0;

  for (let rowIndex = 0; rowIndex < rightHandSideVectorB.length; rowIndex += 1) {
    const residual = Math.abs(
      readVectorEntry(productVector, rowIndex) - readVectorEntry(rightHandSideVectorB, rowIndex)
    );
    if (!Number.isFinite(residual)) {
      return residual;
    }
    if (residual > maximumResidual) {
      maximumResidual = residual;
    }
  }

  return maximumResidual;
}

export interface SubstitutionResultValue {
  solutionVector: Vector;
  steps: SubstitutionStep[];
}

export interface PartialSubstitutionTrace {
  completedSteps: SubstitutionStep[];
}

export function solveForwardSubstitution(
  lowerTriangularMatrixL: Matrix,
  rightHandSideVector: Vector
): Result<SubstitutionResultValue, PartialSubstitutionTrace> {
  const dimension = lowerTriangularMatrixL.length;
  const solutionVector = createZeroVector(dimension);
  const completedSteps: SubstitutionStep[] = [];

  for (let i = 0; i < dimension; i += 1) {
    const diagonalCoefficient = readMatrixEntry(lowerTriangularMatrixL, i, i);
    if (isApproximatelyZero(diagonalCoefficient)) {
      return {
        ok: false,
        error: { code: 'SINGULAR_MATRIX' },
        partialTrace: { completedSteps },
      };
    }

    const rightHandSideValue = readVectorEntry(rightHandSideVector, i);
    const knownTerms: SubstitutionStep['knownTerms'] = [];
    let accumulatedKnownSum = 0;

    for (let j = 0; j < i; j += 1) {
      const coefficient = readMatrixEntry(lowerTriangularMatrixL, i, j);
      const knownVariableValue = readVectorEntry(solutionVector, j);
      knownTerms.push({ coefficient, knownVariableIndex: j, knownVariableValue });
      accumulatedKnownSum += coefficient * knownVariableValue;
      if (!Number.isFinite(accumulatedKnownSum)) {
        return {
          ok: false,
          error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_SUBSTITUTION' },
          partialTrace: { completedSteps },
        };
      }
    }

    const numerator = rightHandSideValue - accumulatedKnownSum;
    const solvedValue = numerator / diagonalCoefficient;
    if (!Number.isFinite(numerator) || !Number.isFinite(solvedValue)) {
      return {
        ok: false,
        error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_SUBSTITUTION' },
        partialTrace: { completedSteps },
      };
    }

    const cleanSolvedValue = normalizeNegativeZero(solvedValue);
    writeVectorEntry(solutionVector, i, cleanSolvedValue);
    completedSteps.push({
      variableIndex: i,
      solvedValue: cleanSolvedValue,
      rightHandSideValue,
      diagonalCoefficient,
      knownTerms,
    });
  }

  return { ok: true, value: { solutionVector, steps: completedSteps } };
}

export function solveBackwardSubstitution(
  upperTriangularMatrixU: Matrix,
  rightHandSideVector: Vector
): Result<SubstitutionResultValue, PartialSubstitutionTrace> {
  const dimension = upperTriangularMatrixU.length;
  const solutionVector = createZeroVector(dimension);
  const completedSteps: SubstitutionStep[] = [];

  for (let i = dimension - 1; i >= 0; i -= 1) {
    const diagonalCoefficient = readMatrixEntry(upperTriangularMatrixU, i, i);
    if (isApproximatelyZero(diagonalCoefficient)) {
      return {
        ok: false,
        error: { code: 'SINGULAR_MATRIX' },
        partialTrace: { completedSteps },
      };
    }

    const rightHandSideValue = readVectorEntry(rightHandSideVector, i);
    const knownTerms: SubstitutionStep['knownTerms'] = [];
    let accumulatedKnownSum = 0;

    for (let j = i + 1; j < dimension; j += 1) {
      const coefficient = readMatrixEntry(upperTriangularMatrixU, i, j);
      const knownVariableValue = readVectorEntry(solutionVector, j);
      knownTerms.push({ coefficient, knownVariableIndex: j, knownVariableValue });
      accumulatedKnownSum += coefficient * knownVariableValue;
      if (!Number.isFinite(accumulatedKnownSum)) {
        return {
          ok: false,
          error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_SUBSTITUTION' },
          partialTrace: { completedSteps },
        };
      }
    }

    const numerator = rightHandSideValue - accumulatedKnownSum;
    const solvedValue = numerator / diagonalCoefficient;
    if (!Number.isFinite(numerator) || !Number.isFinite(solvedValue)) {
      return {
        ok: false,
        error: { code: 'NUMERIC_OVERFLOW', stage: 'LU_SUBSTITUTION' },
        partialTrace: { completedSteps },
      };
    }

    const cleanSolvedValue = normalizeNegativeZero(solvedValue);
    writeVectorEntry(solutionVector, i, cleanSolvedValue);
    completedSteps.push({
      variableIndex: i,
      solvedValue: cleanSolvedValue,
      rightHandSideValue,
      diagonalCoefficient,
      knownTerms,
    });
  }

  return { ok: true, value: { solutionVector, steps: completedSteps } };
}

export function computeDeterminant2x2(matrix2x2: Matrix): number {
  const a = readMatrixEntry(matrix2x2, 0, 0);
  const b = readMatrixEntry(matrix2x2, 0, 1);
  const c = readMatrixEntry(matrix2x2, 1, 0);
  const d = readMatrixEntry(matrix2x2, 1, 1);
  return a * d - b * c;
}

export type InvertMatrix2x2Result =
  | { ok: true; determinant: number; inverseMatrix: Matrix }
  | { ok: false; reason: 'SINGULAR'; determinant: number }
  | { ok: false; reason: 'OVERFLOW' };

export function invertMatrix2x2(matrix2x2: Matrix): InvertMatrix2x2Result {
  const a = readMatrixEntry(matrix2x2, 0, 0);
  const b = readMatrixEntry(matrix2x2, 0, 1);
  const c = readMatrixEntry(matrix2x2, 1, 0);
  const d = readMatrixEntry(matrix2x2, 1, 1);

  const mainProduct = a * d;
  const antiProduct = b * c;
  const determinant = mainProduct - antiProduct;
  const scaleSum = Math.abs(mainProduct) + Math.abs(antiProduct);
  const relativeThreshold = SINGULAR_JACOBIAN_RELATIVE_TOLERANCE * scaleSum;

  if (
    !Number.isFinite(mainProduct) ||
    !Number.isFinite(antiProduct) ||
    !Number.isFinite(determinant) ||
    !Number.isFinite(scaleSum) ||
    !Number.isFinite(relativeThreshold)
  ) {
    return { ok: false, reason: 'OVERFLOW' };
  }

  if (determinant === 0 || Math.abs(determinant) <= relativeThreshold) {
    return { ok: false, reason: 'SINGULAR', determinant: normalizeNegativeZero(determinant) };
  }

  const inverse00 = normalizeNegativeZero(d / determinant);
  const inverse01 = normalizeNegativeZero(-b / determinant);
  const inverse10 = normalizeNegativeZero(-c / determinant);
  const inverse11 = normalizeNegativeZero(a / determinant);

  if (
    !Number.isFinite(inverse00) ||
    !Number.isFinite(inverse01) ||
    !Number.isFinite(inverse10) ||
    !Number.isFinite(inverse11)
  ) {
    return { ok: false, reason: 'OVERFLOW' };
  }

  return {
    ok: true,
    determinant: normalizeNegativeZero(determinant),
    inverseMatrix: [
      [inverse00, inverse01],
      [inverse10, inverse11],
    ],
  };
}
