import { checkDiagonalDominance } from '../diagonal';
import { computeLinearResidualInfinityNorm } from '../linalg';
import { readMatrixEntry, readVectorEntry, writeVectorEntry } from '../matrixAccess';
import {
  cloneVector,
  computeComponentAbsoluteErrors,
  computeVectorInfinityNorm,
  validateLinearSystemInputs,
  validateSorMethodOptions,
} from '../numeric';
import type {
  IterationRow,
  IterativeTrace,
  Matrix,
  PartialIterativeTrace,
  Result,
  SorMethodOptions,
  Vector,
} from '../types';
import {
  buildLinearRecurrenceEquations,
  createDivergenceTrackerState,
  evaluateIterativeDivergence,
  findFirstZeroDiagonalRow,
} from './jacobi';

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

export function solveWithGaussSeidelOrSor(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  initialGuessVector: Vector,
  solverOptions: SorMethodOptions
): Result<IterativeTrace, PartialIterativeTrace> {
  const validatedInputs = validateLinearSystemInputs(
    coefficientMatrixA,
    rightHandSideVectorB,
    initialGuessVector
  );
  if (!validatedInputs.ok) {
    return validatedInputs;
  }

  const validatedOptions = validateSorMethodOptions(solverOptions);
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

  const { stoppingErrorTolerance, maximumIterationCount, relaxationFactorOmega } =
    validatedOptions.value;

  const methodTag =
    relaxationFactorOmega === 1
      ? ({ method: 'gauss-seidel', relaxationFactorOmega: 1 } as const)
      : ({ method: 'sor', relaxationFactorOmega } as const);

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
        ...methodTag,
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
    const candidateVector = cloneVector(currentVector);

    for (let i = 0; i < dimension; i += 1) {
      let sum = readVectorEntry(validatedVectorB, i);
      for (let j = 0; j < dimension; j += 1) {
        if (j !== i) {
          sum -= readMatrixEntry(validatedMatrixA, i, j) * readVectorEntry(candidateVector, j);
        }
      }

      const gaussSeidelComponent = sum / readMatrixEntry(validatedMatrixA, i, i);
      const previousComponent = readVectorEntry(currentVector, i);
      const nextComponent =
        relaxationFactorOmega === 1
          ? gaussSeidelComponent
          : (1 - relaxationFactorOmega) * previousComponent +
            relaxationFactorOmega * gaussSeidelComponent;

      writeVectorEntry(candidateVector, i, normalizeNegativeZero(nextComponent));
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
          ...methodTag,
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
            ...methodTag,
            recurrenceEquations,
            iterations,
            dominanceReport,
          },
        };
      }

      return {
        ok: true,
        value: {
          ...methodTag,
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
        ...methodTag,
        recurrenceEquations,
        iterations,
        dominanceReport,
      },
    };
  }

  return {
    ok: true,
    value: {
      ...methodTag,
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
