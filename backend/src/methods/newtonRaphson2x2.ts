import { compileNewtonSystem, type CompiledNewtonSystem } from '../expr/compileSystem';
import { invertMatrix2x2, multiplyMatrixByVector } from '../linalg';
import { readVectorEntry } from '../matrixAccess';
import {
  cloneMatrix,
  computeVectorDifferenceInfinityNorm,
  computeVectorInfinityNorm,
  validateInitialPoint2D,
  validateIterativeMethodOptions,
} from '../numeric';
import type {
  IterativeMethodOptions,
  Matrix,
  NewtonIterationStep,
  NewtonTrace,
  PartialNewtonTrace,
  Result,
} from '../types';
import { createDivergenceTrackerState, evaluateIterativeDivergence } from './jacobi';

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function buildPartialNewtonTrace(
  compiledSystem: CompiledNewtonSystem,
  initialPoint: [number, number],
  iterations: NewtonIterationStep[]
): PartialNewtonTrace {
  return {
    symbolicSystem: compiledSystem.symbolicSystem,
    initialPoint: [initialPoint[0], initialPoint[1]],
    iterations,
  };
}

export function solveCompiledNewtonSystem(
  compiledSystem: CompiledNewtonSystem,
  initialPoint: [number, number],
  solverOptions: IterativeMethodOptions
): Result<NewtonTrace, PartialNewtonTrace> {
  const validatedPoint = validateInitialPoint2D(initialPoint);
  if (!validatedPoint.ok) {
    return validatedPoint;
  }

  const validatedOptions = validateIterativeMethodOptions(solverOptions);
  if (!validatedOptions.ok) {
    return validatedOptions;
  }

  const seedPoint: [number, number] = [validatedPoint.value[0], validatedPoint.value[1]];
  const { stoppingErrorTolerance, maximumIterationCount } = validatedOptions.value;

  const iterations: NewtonIterationStep[] = [];
  const divergenceTracker = createDivergenceTrackerState();
  let currentPoint: [number, number] = [seedPoint[0], seedPoint[1]];

  for (let iterationIndex = 1; iterationIndex <= maximumIterationCount; iterationIndex += 1) {
    const previousPoint: [number, number] = [currentPoint[0], currentPoint[1]];

    const equationOneValue = compiledSystem.evaluateEquation(0, previousPoint);
    const equationTwoValue = compiledSystem.evaluateEquation(1, previousPoint);
    if (!Number.isFinite(equationOneValue) || !Number.isFinite(equationTwoValue)) {
      return {
        ok: false,
        error: {
          code: 'DOMAIN_ERROR',
          iterationIndex,
          point: [previousPoint[0], previousPoint[1]],
        },
        partialTrace: buildPartialNewtonTrace(compiledSystem, seedPoint, iterations),
      };
    }

    const rawJacobian = compiledSystem.evaluateJacobian(previousPoint);
    const j00 = rawJacobian[0][0];
    const j01 = rawJacobian[0][1];
    const j10 = rawJacobian[1][0];
    const j11 = rawJacobian[1][1];
    if (
      !Number.isFinite(j00) ||
      !Number.isFinite(j01) ||
      !Number.isFinite(j10) ||
      !Number.isFinite(j11)
    ) {
      return {
        ok: false,
        error: {
          code: 'DOMAIN_ERROR',
          iterationIndex,
          point: [previousPoint[0], previousPoint[1]],
        },
        partialTrace: buildPartialNewtonTrace(compiledSystem, seedPoint, iterations),
      };
    }

    const jacobianMatrixJ: Matrix = [
      [normalizeNegativeZero(j00), normalizeNegativeZero(j01)],
      [normalizeNegativeZero(j10), normalizeNegativeZero(j11)],
    ];

    const inversionResult = invertMatrix2x2(jacobianMatrixJ);
    if (!inversionResult.ok) {
      if (inversionResult.reason === 'OVERFLOW') {
        return {
          ok: false,
          error: { code: 'NUMERIC_OVERFLOW', stage: 'NEWTON_JACOBIAN' },
          partialTrace: buildPartialNewtonTrace(compiledSystem, seedPoint, iterations),
        };
      }
      return {
        ok: false,
        error: {
          code: 'SINGULAR_JACOBIAN',
          iterationIndex,
          point: [previousPoint[0], previousPoint[1]],
          jacobianDeterminant: inversionResult.determinant,
        },
        partialTrace: buildPartialNewtonTrace(compiledSystem, seedPoint, iterations),
      };
    }

    const functionValuesF: [number, number] = [
      normalizeNegativeZero(equationOneValue),
      normalizeNegativeZero(equationTwoValue),
    ];
    const deltaVector = multiplyMatrixByVector(inversionResult.inverseMatrix, functionValuesF);
    const deltaX = normalizeNegativeZero(readVectorEntry(deltaVector, 0));
    const deltaY = normalizeNegativeZero(readVectorEntry(deltaVector, 1));

    const candidatePoint: [number, number] = [
      normalizeNegativeZero(previousPoint[0] - deltaX),
      normalizeNegativeZero(previousPoint[1] - deltaY),
    ];

    const stepErrorInfinityNorm = computeVectorDifferenceInfinityNorm(candidatePoint, previousPoint);
    const divergenceError = evaluateIterativeDivergence(
      candidatePoint,
      stepErrorInfinityNorm,
      iterationIndex,
      divergenceTracker
    );
    if (divergenceError !== null) {
      return {
        ok: false,
        error: divergenceError,
        partialTrace: buildPartialNewtonTrace(compiledSystem, seedPoint, iterations),
      };
    }

    const candidateEquationOne = compiledSystem.evaluateEquation(0, candidatePoint);
    const candidateEquationTwo = compiledSystem.evaluateEquation(1, candidatePoint);
    const residualInfinityNorm = computeVectorInfinityNorm([
      candidateEquationOne,
      candidateEquationTwo,
    ]);
    if (
      !Number.isFinite(candidateEquationOne) ||
      !Number.isFinite(candidateEquationTwo) ||
      !Number.isFinite(residualInfinityNorm)
    ) {
      return {
        ok: false,
        error: {
          code: 'DOMAIN_ERROR',
          iterationIndex,
          point: [candidatePoint[0], candidatePoint[1]],
        },
        partialTrace: buildPartialNewtonTrace(compiledSystem, seedPoint, iterations),
      };
    }

    iterations.push({
      iterationIndex,
      previousPoint: [previousPoint[0], previousPoint[1]],
      functionValuesF,
      jacobianMatrixJ: cloneMatrix(jacobianMatrixJ),
      jacobianDeterminant: inversionResult.determinant,
      inverseJacobianMatrix: cloneMatrix(inversionResult.inverseMatrix),
      newtonStepDelta: [deltaX, deltaY],
      nextPoint: [candidatePoint[0], candidatePoint[1]],
      stepErrorInfinityNorm,
      residualInfinityNorm,
    });
    currentPoint = [candidatePoint[0], candidatePoint[1]];

    if (stepErrorInfinityNorm <= stoppingErrorTolerance) {
      return {
        ok: true,
        value: {
          symbolicSystem: compiledSystem.symbolicSystem,
          initialPoint: [seedPoint[0], seedPoint[1]],
          iterations,
          converged: true,
          stopReason: 'TOLERANCE',
          rootPoint: [currentPoint[0], currentPoint[1]],
        },
      };
    }
  }

  return {
    ok: true,
    value: {
      symbolicSystem: compiledSystem.symbolicSystem,
      initialPoint: [seedPoint[0], seedPoint[1]],
      iterations,
      converged: false,
      stopReason: 'MAX_ITER',
      rootPoint: [currentPoint[0], currentPoint[1]],
    },
  };
}

export function solveWithNewtonRaphson2x2(
  equationOneText: string,
  equationTwoText: string,
  initialPoint: [number, number],
  solverOptions: IterativeMethodOptions
): Result<NewtonTrace, PartialNewtonTrace> {
  const validatedPoint = validateInitialPoint2D(initialPoint);
  if (!validatedPoint.ok) {
    return validatedPoint;
  }

  const validatedOptions = validateIterativeMethodOptions(solverOptions);
  if (!validatedOptions.ok) {
    return validatedOptions;
  }

  const compiledSystemResult = compileNewtonSystem(equationOneText, equationTwoText);
  if (!compiledSystemResult.ok) {
    return compiledSystemResult;
  }

  return solveCompiledNewtonSystem(
    compiledSystemResult.value,
    validatedPoint.value,
    validatedOptions.value
  );
}
