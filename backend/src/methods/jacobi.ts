import { checkDiagonalDominance } from '../diagonal';
import { computeLinearResidualInfinityNorm } from '../linalg';
import { readMatrixEntry, readVectorEntry, writeVectorEntry } from '../matrixAccess';
import {
  cloneVector,
  computeComponentAbsoluteErrors,
  computeVectorInfinityNorm,
  createZeroVector,
  isApproximatelyZero,
  validateIterativeMethodOptions,
  validateLinearSystemInputs,
} from '../numeric';
import {
  DIVERGENCE_CONSECUTIVE_GROWTH_COUNT,
  DIVERGENCE_MAGNITUDE_LIMIT,
  type IterationRow,
  type IterativeMethodOptions,
  type IterativeTrace,
  type Matrix,
  type MethodError,
  type PartialIterativeTrace,
  type RecurrenceEquationData,
  type Result,
  type Vector,
} from '../types';

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

export function findFirstZeroDiagonalRow(coefficientMatrixA: Matrix): number | null {
  for (let rowIndex = 0; rowIndex < coefficientMatrixA.length; rowIndex += 1) {
    if (isApproximatelyZero(readMatrixEntry(coefficientMatrixA, rowIndex, rowIndex))) {
      return rowIndex;
    }
  }
  return null;
}

export function buildLinearRecurrenceEquations(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): RecurrenceEquationData[] {
  const dimension = coefficientMatrixA.length;
  const equations: RecurrenceEquationData[] = [];

  for (let rowIndex = 0; rowIndex < dimension; rowIndex += 1) {
    const diagonalCoefficient = readMatrixEntry(coefficientMatrixA, rowIndex, rowIndex);
    const rightHandSideConstant = readVectorEntry(rightHandSideVectorB, rowIndex);
    const offDiagonalTerms: RecurrenceEquationData['offDiagonalTerms'] = [];

    for (let columnIndex = 0; columnIndex < dimension; columnIndex += 1) {
      if (columnIndex === rowIndex) {
        continue;
      }
      const entryValue = readMatrixEntry(coefficientMatrixA, rowIndex, columnIndex);
      if (isApproximatelyZero(entryValue)) {
        continue;
      }
      offDiagonalTerms.push({
        variableIndex: columnIndex,
        negatedCoefficient: normalizeNegativeZero(-entryValue),
      });
    }

    equations.push({
      variableIndex: rowIndex,
      diagonalCoefficient,
      rightHandSideConstant,
      offDiagonalTerms,
    });
  }

  return equations;
}

export interface DivergenceTrackerState {
  firstStepError: number | null;
  previousStepError: number | null;
  consecutiveGrowthCount: number;
}

export function createDivergenceTrackerState(): DivergenceTrackerState {
  return {
    firstStepError: null,
    previousStepError: null,
    consecutiveGrowthCount: 0,
  };
}

/**
 * Evaluates iterative divergence checks in canonical context.md §3.3 order:
 * 1) NON_FINITE, 2) MAGNITUDE_LIMIT, 3) SUSTAINED_GROWTH.
 * Mutates tracker only when no divergence is triggered.
 */
export function evaluateIterativeDivergence(
  candidateVector: Vector,
  stepErrorInfinityNorm: number,
  iterationIndex: number,
  tracker: DivergenceTrackerState
): MethodError | null {
  for (let entryIndex = 0; entryIndex < candidateVector.length; entryIndex += 1) {
    if (!Number.isFinite(readVectorEntry(candidateVector, entryIndex))) {
      return { code: 'DIVERGENCE', iterationIndex, detailCode: 'NON_FINITE' };
    }
  }

  if (!Number.isFinite(stepErrorInfinityNorm)) {
    return { code: 'DIVERGENCE', iterationIndex, detailCode: 'NON_FINITE' };
  }

  const maximumIterateMagnitude = computeVectorInfinityNorm(candidateVector);
  if (!Number.isFinite(maximumIterateMagnitude)) {
    return { code: 'DIVERGENCE', iterationIndex, detailCode: 'NON_FINITE' };
  }

  if (maximumIterateMagnitude > DIVERGENCE_MAGNITUDE_LIMIT) {
    return {
      code: 'DIVERGENCE',
      iterationIndex,
      detailCode: 'MAGNITUDE_LIMIT',
      maximumIterateMagnitude,
    };
  }

  let nextFirstStepError = tracker.firstStepError;
  let nextConsecutiveGrowthCount = tracker.consecutiveGrowthCount;

  if (iterationIndex === 1) {
    nextFirstStepError = stepErrorInfinityNorm;
    nextConsecutiveGrowthCount = 0;
  } else {
    if (tracker.previousStepError !== null && stepErrorInfinityNorm > tracker.previousStepError) {
      nextConsecutiveGrowthCount += 1;
    } else {
      nextConsecutiveGrowthCount = 0;
    }

    if (
      nextConsecutiveGrowthCount >= DIVERGENCE_CONSECUTIVE_GROWTH_COUNT &&
      nextFirstStepError !== null &&
      stepErrorInfinityNorm > nextFirstStepError
    ) {
      return {
        code: 'DIVERGENCE',
        iterationIndex,
        detailCode: 'SUSTAINED_GROWTH',
        maximumIterateMagnitude,
      };
    }
  }

  tracker.firstStepError = nextFirstStepError;
  tracker.previousStepError = stepErrorInfinityNorm;
  tracker.consecutiveGrowthCount = nextConsecutiveGrowthCount;
  return null;
}

export function solveWithJacobi(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  initialGuessVector: Vector,
  solverOptions: IterativeMethodOptions
): Result<IterativeTrace, PartialIterativeTrace> {
  const validatedInputs = validateLinearSystemInputs(
    coefficientMatrixA,
    rightHandSideVectorB,
    initialGuessVector
  );
  if (!validatedInputs.ok) {
    return validatedInputs;
  }

  const validatedOptions = validateIterativeMethodOptions(solverOptions);
  if (!validatedOptions.ok) {
    return validatedOptions;
  }

  const {
    dimension,
    coefficientMatrixA: validatedMatrixA,
    rightHandSideVectorB: validatedVectorB,
    initialGuessVector: validatedSeed,
  } = validatedInputs.value;

  if (validatedSeed === undefined) {
    throw new RangeError('Expected validated initialGuessVector.');
  }

  const { stoppingErrorTolerance, maximumIterationCount } = validatedOptions.value;
  const dominanceReport = checkDiagonalDominance(validatedMatrixA);
  const seedRow: IterationRow = {
    iterationIndex: 0,
    stateVectorX: cloneVector(validatedSeed),
    stepErrorInfinityNorm: null,
    componentAbsoluteErrors: null,
  };
  const iterations: IterationRow[] = [seedRow];

  const zeroDiagonalRowIndex = findFirstZeroDiagonalRow(validatedMatrixA);
  if (zeroDiagonalRowIndex !== null) {
    return {
      ok: false,
      error: { code: 'ZERO_DIAGONAL', rowIndex: zeroDiagonalRowIndex },
      partialTrace: {
        method: 'jacobi',
        recurrenceEquations: [],
        iterations,
        dominanceReport,
      },
    };
  }

  const recurrenceEquations = buildLinearRecurrenceEquations(validatedMatrixA, validatedVectorB);
  const divergenceTracker = createDivergenceTrackerState();
  let currentVector = cloneVector(validatedSeed);

  for (let iterationIndex = 1; iterationIndex <= maximumIterationCount; iterationIndex += 1) {
    const candidateVector = createZeroVector(dimension);

    for (let i = 0; i < dimension; i += 1) {
      let sum = readVectorEntry(validatedVectorB, i);
      for (let j = 0; j < dimension; j += 1) {
        if (j !== i) {
          sum -= readMatrixEntry(validatedMatrixA, i, j) * readVectorEntry(currentVector, j);
        }
      }
      const nextComponent = normalizeNegativeZero(sum / readMatrixEntry(validatedMatrixA, i, i));
      writeVectorEntry(candidateVector, i, nextComponent);
    }

    const componentAbsoluteErrors = computeComponentAbsoluteErrors(candidateVector, currentVector);
    const stepErrorInfinityNorm = computeVectorInfinityNorm(componentAbsoluteErrors);

    const divergenceError = evaluateIterativeDivergence(
      candidateVector,
      stepErrorInfinityNorm,
      iterationIndex,
      divergenceTracker
    );
    if (divergenceError !== null) {
      return {
        ok: false,
        error: divergenceError,
        partialTrace: {
          method: 'jacobi',
          recurrenceEquations,
          iterations,
          dominanceReport,
        },
      };
    }

    currentVector = candidateVector;
    iterations.push({
      iterationIndex,
      stateVectorX: cloneVector(currentVector),
      stepErrorInfinityNorm,
      componentAbsoluteErrors,
    });

    if (stepErrorInfinityNorm <= stoppingErrorTolerance) {
      const residualInfinityNorm = computeLinearResidualInfinityNorm(
        validatedMatrixA,
        currentVector,
        validatedVectorB
      );
      if (!Number.isFinite(residualInfinityNorm)) {
        return {
          ok: false,
          error: { code: 'NUMERIC_OVERFLOW', stage: 'LINEAR_RESIDUAL' },
          partialTrace: {
            method: 'jacobi',
            recurrenceEquations,
            iterations,
            dominanceReport,
          },
        };
      }

      return {
        ok: true,
        value: {
          method: 'jacobi',
          recurrenceEquations,
          iterations,
          dominanceReport,
          converged: true,
          stopReason: 'TOLERANCE',
          solutionVectorX: cloneVector(currentVector),
          residualInfinityNorm,
        },
      };
    }
  }

  const residualInfinityNorm = computeLinearResidualInfinityNorm(
    validatedMatrixA,
    currentVector,
    validatedVectorB
  );
  if (!Number.isFinite(residualInfinityNorm)) {
    return {
      ok: false,
      error: { code: 'NUMERIC_OVERFLOW', stage: 'LINEAR_RESIDUAL' },
      partialTrace: {
        method: 'jacobi',
        recurrenceEquations,
        iterations,
        dominanceReport,
      },
    };
  }

  return {
    ok: true,
    value: {
      method: 'jacobi',
      recurrenceEquations,
      iterations,
      dominanceReport,
      converged: false,
      stopReason: 'MAX_ITER',
      solutionVectorX: cloneVector(currentVector),
      residualInfinityNorm,
    },
  };
}
