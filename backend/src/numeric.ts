import { readMatrixEntry, readMatrixRow, readVectorEntry } from './matrixAccess';
import {
  HARD_MAXIMUM_ITERATION_COUNT,
  MAXIMUM_MATRIX_DIMENSION,
  MAXIMUM_RELAXATION_FACTOR_OMEGA,
  MAXIMUM_STOPPING_ERROR_TOLERANCE,
  MINIMUM_MATRIX_DIMENSION,
  MINIMUM_MAXIMUM_ITERATION_COUNT,
  MINIMUM_RELAXATION_FACTOR_OMEGA,
  MINIMUM_STOPPING_ERROR_TOLERANCE,
  NUMERIC_ZERO_TOLERANCE,
  type IterativeMethodOptions,
  type Matrix,
  type NumericInputLocation,
  type Result,
  type SorMethodOptions,
  type Vector,
} from './types';

const EXPLICIT_NON_FINITE_REGEX = /^[+-]?(?:infinity|nan)$/i;
const DECIMAL_LITERAL_REGEX = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/;

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

type SingleLiteralParseResult =
  | { ok: true; value: number }
  | { ok: false; detailCode: 'INVALID_NUMBER' | 'NOT_FINITE' };

function parseSingleDecimalLiteral(literalText: string): SingleLiteralParseResult {
  if (EXPLICIT_NON_FINITE_REGEX.test(literalText)) {
    return { ok: false, detailCode: 'NOT_FINITE' };
  }
  if (!DECIMAL_LITERAL_REGEX.test(literalText)) {
    return { ok: false, detailCode: 'INVALID_NUMBER' };
  }

  const parsedNumber = Number(literalText.replace(',', '.'));
  if (!Number.isFinite(parsedNumber)) {
    return { ok: false, detailCode: 'NOT_FINITE' };
  }

  return { ok: true, value: normalizeNegativeZero(parsedNumber) };
}

export function parseNumericInput(
  rawText: string,
  location: NumericInputLocation
): Result<number, never> {
  const trimmedText = rawText.trim();
  if (trimmedText.length === 0) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'REQUIRED', ...location },
    };
  }

  if (trimmedText.includes('/')) {
    const fractionParts = trimmedText.split('/');
    if (fractionParts.length !== 2) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'INVALID_NUMBER', ...location },
      };
    }

    const numeratorText = (fractionParts[0] ?? '').trim();
    const denominatorText = (fractionParts[1] ?? '').trim();
    if (numeratorText.length === 0 || denominatorText.length === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'INVALID_NUMBER', ...location },
      };
    }

    const parsedNumerator = parseSingleDecimalLiteral(numeratorText);
    if (!parsedNumerator.ok) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: parsedNumerator.detailCode, ...location },
      };
    }

    const parsedDenominator = parseSingleDecimalLiteral(denominatorText);
    if (!parsedDenominator.ok) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: parsedDenominator.detailCode, ...location },
      };
    }

    if (parsedDenominator.value === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'ZERO_DENOMINATOR', ...location },
      };
    }

    const quotientValue = parsedNumerator.value / parsedDenominator.value;
    if (!Number.isFinite(quotientValue)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', ...location },
      };
    }

    return { ok: true, value: normalizeNegativeZero(quotientValue) };
  }

  const parsedSingle = parseSingleDecimalLiteral(trimmedText);
  if (!parsedSingle.ok) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: parsedSingle.detailCode, ...location },
    };
  }

  return { ok: true, value: parsedSingle.value };
}

export function isApproximatelyZero(value: number): boolean {
  return Math.abs(value) < NUMERIC_ZERO_TOLERANCE;
}

export function cloneVector(vector: Vector): Vector {
  return [...vector];
}

export function cloneMatrix(matrix: Matrix): Matrix {
  return matrix.map((row) => [...row]);
}

export function createZeroVector(length: number): Vector {
  return Array.from({ length }, () => 0);
}

export function createIdentityMatrix(dimension: number): Matrix {
  return Array.from({ length: dimension }, (_, rowIndex) =>
    Array.from({ length: dimension }, (_, columnIndex) => (rowIndex === columnIndex ? 1 : 0))
  );
}

export function computeVectorInfinityNorm(vector: Vector): number {
  let maximumMagnitude = 0;
  for (let entryIndex = 0; entryIndex < vector.length; entryIndex += 1) {
    const magnitude = Math.abs(readVectorEntry(vector, entryIndex));
    if (!Number.isFinite(magnitude)) {
      return magnitude;
    }
    if (magnitude > maximumMagnitude) {
      maximumMagnitude = magnitude;
    }
  }
  return maximumMagnitude;
}

export function computeComponentAbsoluteErrors(nextVector: Vector, previousVector: Vector): Vector {
  if (nextVector.length !== previousVector.length) {
    throw new RangeError(
      `Vector length mismatch (${nextVector.length} vs ${previousVector.length}).`
    );
  }
  return nextVector.map((_, entryIndex) =>
    Math.abs(readVectorEntry(nextVector, entryIndex) - readVectorEntry(previousVector, entryIndex))
  );
}

export function computeVectorDifferenceInfinityNorm(
  nextVector: Vector,
  previousVector: Vector
): number {
  return computeVectorInfinityNorm(computeComponentAbsoluteErrors(nextVector, previousVector));
}

export function validateMatrixDimension(matrixDimension: number): Result<number, never> {
  if (!Number.isFinite(matrixDimension)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: 'matrixDimension' },
    };
  }
  if (!Number.isInteger(matrixDimension)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_INTEGER', field: 'matrixDimension' },
    };
  }
  if (matrixDimension < MINIMUM_MATRIX_DIMENSION || matrixDimension > MAXIMUM_MATRIX_DIMENSION) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'matrixDimension',
        minimumValue: MINIMUM_MATRIX_DIMENSION,
        maximumValue: MAXIMUM_MATRIX_DIMENSION,
        bounds: 'inclusive',
      },
    };
  }
  return { ok: true, value: matrixDimension };
}

export function validateStoppingErrorTolerance(
  stoppingErrorTolerance: number
): Result<number, never> {
  if (!Number.isFinite(stoppingErrorTolerance)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: 'stoppingErrorTolerance' },
    };
  }
  if (
    stoppingErrorTolerance < MINIMUM_STOPPING_ERROR_TOLERANCE ||
    stoppingErrorTolerance > MAXIMUM_STOPPING_ERROR_TOLERANCE
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'stoppingErrorTolerance',
        minimumValue: MINIMUM_STOPPING_ERROR_TOLERANCE,
        maximumValue: MAXIMUM_STOPPING_ERROR_TOLERANCE,
        bounds: 'inclusive',
      },
    };
  }
  return { ok: true, value: stoppingErrorTolerance };
}

export function validateMaximumIterationCount(
  maximumIterationCount: number
): Result<number, never> {
  if (!Number.isFinite(maximumIterationCount)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: 'maximumIterationCount' },
    };
  }
  if (!Number.isInteger(maximumIterationCount)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_INTEGER', field: 'maximumIterationCount' },
    };
  }
  if (
    maximumIterationCount < MINIMUM_MAXIMUM_ITERATION_COUNT ||
    maximumIterationCount > HARD_MAXIMUM_ITERATION_COUNT
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'maximumIterationCount',
        minimumValue: MINIMUM_MAXIMUM_ITERATION_COUNT,
        maximumValue: HARD_MAXIMUM_ITERATION_COUNT,
        bounds: 'inclusive',
      },
    };
  }
  return { ok: true, value: maximumIterationCount };
}

export function validateRelaxationFactorOmega(
  relaxationFactorOmega: number
): Result<number, never> {
  if (!Number.isFinite(relaxationFactorOmega)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: 'relaxationFactorOmega' },
    };
  }
  if (
    relaxationFactorOmega <= MINIMUM_RELAXATION_FACTOR_OMEGA ||
    relaxationFactorOmega >= MAXIMUM_RELAXATION_FACTOR_OMEGA
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'relaxationFactorOmega',
        minimumValue: MINIMUM_RELAXATION_FACTOR_OMEGA,
        maximumValue: MAXIMUM_RELAXATION_FACTOR_OMEGA,
        bounds: 'exclusive',
      },
    };
  }
  return { ok: true, value: relaxationFactorOmega };
}

export function validateIterativeMethodOptions(
  solverOptions: IterativeMethodOptions
): Result<IterativeMethodOptions, never> {
  const toleranceResult = validateStoppingErrorTolerance(solverOptions.stoppingErrorTolerance);
  if (!toleranceResult.ok) {
    return toleranceResult;
  }
  const iterationCountResult = validateMaximumIterationCount(solverOptions.maximumIterationCount);
  if (!iterationCountResult.ok) {
    return iterationCountResult;
  }
  return {
    ok: true,
    value: {
      stoppingErrorTolerance: toleranceResult.value,
      maximumIterationCount: iterationCountResult.value,
    },
  };
}

export function validateSorMethodOptions(
  solverOptions: SorMethodOptions
): Result<SorMethodOptions, never> {
  const baseResult = validateIterativeMethodOptions(solverOptions);
  if (!baseResult.ok) {
    return baseResult;
  }
  const omegaResult = validateRelaxationFactorOmega(solverOptions.relaxationFactorOmega);
  if (!omegaResult.ok) {
    return omegaResult;
  }
  return {
    ok: true,
    value: {
      ...baseResult.value,
      relaxationFactorOmega: omegaResult.value,
    },
  };
}

export function validatePlotAxisRange(
  minimumValue: number,
  maximumValue: number,
  axis: 'x' | 'y'
): Result<[number, number], never> {
  const minimumField = axis === 'x' ? 'plotXMinimum' : 'plotYMinimum';
  const maximumField = axis === 'x' ? 'plotXMaximum' : 'plotYMaximum';
  const rangeField = axis === 'x' ? 'plotXRange' : 'plotYRange';

  if (!Number.isFinite(minimumValue)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: minimumField },
    };
  }
  if (!Number.isFinite(maximumValue)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field: maximumField },
    };
  }
  if (minimumValue >= maximumValue || !Number.isFinite(maximumValue - minimumValue)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'INVALID_RANGE', field: rangeField },
    };
  }
  return { ok: true, value: [minimumValue, maximumValue] };
}

export function validateMatrixShapeOnly(
  coefficientMatrixA: Matrix,
  expectedDimension: number
): Result<number, never> {
  if (coefficientMatrixA.length !== expectedDimension) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field: 'coefficientMatrixA',
        expectedDimension,
        actualRowCount: coefficientMatrixA.length,
      },
    };
  }

  for (let rowIndex = 0; rowIndex < expectedDimension; rowIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, rowIndex);
    if (row.length !== expectedDimension) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          detailCode: 'INVALID_SHAPE',
          field: 'coefficientMatrixA',
          expectedDimension,
          actualRowCount: coefficientMatrixA.length,
          mismatchedRow: { rowIndex, actualColumnCount: row.length },
        },
      };
    }
  }

  return { ok: true, value: expectedDimension };
}

export function validateVectorShapeOnly(
  vector: Vector,
  field: 'rightHandSideVectorB' | 'initialGuessVector' | 'initialPoint',
  expectedLength: number
): Result<number, never> {
  if (vector.length !== expectedLength) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_SHAPE',
        field,
        expectedLength,
        actualLength: vector.length,
      },
    };
  }
  return { ok: true, value: expectedLength };
}

export function validateMatrixEntriesFinite(coefficientMatrixA: Matrix): Result<Matrix, never> {
  const dimension = coefficientMatrixA.length;
  for (let rowIndex = 0; rowIndex < dimension; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < dimension; columnIndex += 1) {
      const entryValue = readMatrixEntry(coefficientMatrixA, rowIndex, columnIndex);
      if (!Number.isFinite(entryValue)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            detailCode: 'NOT_FINITE',
            field: 'coefficientMatrixA',
            rowIndex,
            columnIndex,
          },
        };
      }
    }
  }
  return { ok: true, value: cloneMatrix(coefficientMatrixA) };
}

export function validateVectorEntriesFinite(
  vector: Vector,
  field: 'rightHandSideVectorB' | 'initialGuessVector' | 'initialPoint'
): Result<Vector, never> {
  for (let entryIndex = 0; entryIndex < vector.length; entryIndex += 1) {
    const entryValue = readVectorEntry(vector, entryIndex);
    if (!Number.isFinite(entryValue)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', detailCode: 'NOT_FINITE', field, entryIndex },
      };
    }
  }
  return { ok: true, value: cloneVector(vector) };
}

export interface ValidatedLinearSystemInputs {
  dimension: number;
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  initialGuessVector?: Vector;
}

/** Valida tamaño, forma y finitud en el orden canónico de context.md §3.0: A, b y semilla. */
export function validateLinearSystemInputs(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  initialGuessVector?: Vector
): Result<ValidatedLinearSystemInputs, never> {
  const dimensionResult = validateMatrixDimension(coefficientMatrixA.length);
  if (!dimensionResult.ok) {
    return dimensionResult;
  }
  const dimension = dimensionResult.value;

  const matrixShapeResult = validateMatrixShapeOnly(coefficientMatrixA, dimension);
  if (!matrixShapeResult.ok) {
    return matrixShapeResult;
  }

  const rhsShapeResult = validateVectorShapeOnly(
    rightHandSideVectorB,
    'rightHandSideVectorB',
    dimension
  );
  if (!rhsShapeResult.ok) {
    return rhsShapeResult;
  }

  if (initialGuessVector !== undefined) {
    const seedShapeResult = validateVectorShapeOnly(
      initialGuessVector,
      'initialGuessVector',
      dimension
    );
    if (!seedShapeResult.ok) {
      return seedShapeResult;
    }
  }

  const matrixValuesResult = validateMatrixEntriesFinite(coefficientMatrixA);
  if (!matrixValuesResult.ok) {
    return matrixValuesResult;
  }

  const rhsValuesResult = validateVectorEntriesFinite(rightHandSideVectorB, 'rightHandSideVectorB');
  if (!rhsValuesResult.ok) {
    return rhsValuesResult;
  }

  if (initialGuessVector !== undefined) {
    const seedValuesResult = validateVectorEntriesFinite(initialGuessVector, 'initialGuessVector');
    if (!seedValuesResult.ok) {
      return seedValuesResult;
    }
    return {
      ok: true,
      value: {
        dimension,
        coefficientMatrixA: matrixValuesResult.value,
        rightHandSideVectorB: rhsValuesResult.value,
        initialGuessVector: seedValuesResult.value,
      },
    };
  }

  return {
    ok: true,
    value: {
      dimension,
      coefficientMatrixA: matrixValuesResult.value,
      rightHandSideVectorB: rhsValuesResult.value,
    },
  };
}

export function validateInitialPoint2D(
  initialPoint: readonly number[]
): Result<[number, number], never> {
  const mutableCopy = [...initialPoint];
  const shapeResult = validateVectorShapeOnly(mutableCopy, 'initialPoint', 2);
  if (!shapeResult.ok) {
    return shapeResult;
  }
  const valuesResult = validateVectorEntriesFinite(mutableCopy, 'initialPoint');
  if (!valuesResult.ok) {
    return valuesResult;
  }
  return {
    ok: true,
    value: [readVectorEntry(valuesResult.value, 0), readVectorEntry(valuesResult.value, 1)],
  };
}
