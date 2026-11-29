import type { MathNode } from 'mathjs';

export type Vector = number[];
export type Matrix = number[][];

export type AppRoute = '#/lu' | '#/jacobi' | '#/gauss-seidel' | '#/newton' | '#/comparar';

export const NUMERIC_ZERO_TOLERANCE = 1e-12;
export const MINIMUM_MATRIX_DIMENSION = 2;
export const MAXIMUM_MATRIX_DIMENSION = 6;
export const DEFAULT_STOPPING_ERROR_TOLERANCE = 1e-6;
export const MINIMUM_STOPPING_ERROR_TOLERANCE = 1e-12;
export const MAXIMUM_STOPPING_ERROR_TOLERANCE = 1;
export const DEFAULT_MAXIMUM_ITERATION_COUNT = 100;
export const MINIMUM_MAXIMUM_ITERATION_COUNT = 1;
export const HARD_MAXIMUM_ITERATION_COUNT = 1000;
export const MINIMUM_RELAXATION_FACTOR_OMEGA = 0;
export const MAXIMUM_RELAXATION_FACTOR_OMEGA = 2;
export const DIVERGENCE_MAGNITUDE_LIMIT = 1e12;
export const DIVERGENCE_CONSECUTIVE_GROWTH_COUNT = 8;
export const SINGULAR_JACOBIAN_RELATIVE_TOLERANCE = 1e-12;
export const IMPLICIT_PLOT_MAGNITUDE_CLIP = 1e6;

export type BoundedInputField =
  | 'matrixDimension'
  | 'stoppingErrorTolerance'
  | 'maximumIterationCount'
  | 'relaxationFactorOmega';

export type NumericInputLocation =
  | {
      field:
        | BoundedInputField
        | 'plotXMinimum'
        | 'plotXMaximum'
        | 'plotYMinimum'
        | 'plotYMaximum';
    }
  | { field: 'coefficientMatrixA'; rowIndex: number; columnIndex: number }
  | { field: 'rightHandSideVectorB' | 'initialGuessVector' | 'initialPoint'; entryIndex: number };

export type InvalidInputError = { code: 'INVALID_INPUT' } & (
  | ({ detailCode: 'REQUIRED' | 'INVALID_NUMBER' | 'ZERO_DENOMINATOR' | 'NOT_FINITE' } & NumericInputLocation)
  | { detailCode: 'NOT_INTEGER'; field: 'matrixDimension' | 'maximumIterationCount' }
  | {
      detailCode: 'OUT_OF_RANGE';
      field: BoundedInputField;
      minimumValue: number;
      maximumValue: number;
      bounds: 'inclusive' | 'exclusive';
    }
  | {
      detailCode: 'INVALID_SHAPE';
      field: 'coefficientMatrixA';
      expectedDimension: number;
      actualRowCount: number;
      mismatchedRow?: { rowIndex: number; actualColumnCount: number };
    }
  | {
      detailCode: 'INVALID_SHAPE';
      field: 'rightHandSideVectorB' | 'initialGuessVector' | 'initialPoint';
      expectedLength: number;
      actualLength: number;
    }
  | { detailCode: 'INVALID_RANGE'; field: 'plotXRange' | 'plotYRange' }
);

export type MethodError =
  | InvalidInputError
  | { code: 'ZERO_PIVOT'; pivotRowIndex: number }
  | { code: 'SINGULAR_MATRIX' }
  | { code: 'ZERO_DIAGONAL'; rowIndex: number }
  | ({ code: 'DIVERGENCE'; iterationIndex: number } & (
      | { detailCode: 'NON_FINITE' }
      | { detailCode: 'MAGNITUDE_LIMIT' | 'SUSTAINED_GROWTH'; maximumIterateMagnitude: number }
    ))
  | {
      code: 'NUMERIC_OVERFLOW';
      stage: 'LU_ELIMINATION' | 'LU_SUBSTITUTION' | 'LU_VERIFICATION' | 'LINEAR_RESIDUAL' | 'NEWTON_JACOBIAN';
    }
  | { code: 'SINGULAR_JACOBIAN'; iterationIndex: number; point: [number, number]; jacobianDeterminant: number }
  | { code: 'DOMAIN_ERROR'; iterationIndex: number; point: [number, number] }
  | {
      code: 'PARSE_ERROR';
      field: 'f1' | 'f2';
      detailCode:
        | 'SYNTAX'
        | 'UNKNOWN_SYMBOL'
        | 'AMBIGUOUS_LOG'
        | 'DISALLOWED_NODE'
        | 'INVALID_ARITY'
        | 'UNSUPPORTED_DERIVATIVE';
      symbolName?: string;
    };

export type Result<TTrace, TPartialTrace = Partial<TTrace>> =
  | { ok: true; value: TTrace }
  | { ok: false; error: MethodError; partialTrace?: TPartialTrace };

export interface DiagonalDominanceRowReport {
  rowIndex: number;
  absoluteDiagonalValue: number;
  sumOfAbsoluteOffDiagonalValues: number;
  isRowStrictlyDiagonallyDominant: boolean;
  isRowWeaklyDiagonallyDominant: boolean;
}

export interface DiagonalDominanceReport {
  isMatrixStrictlyDiagonallyDominant: boolean;
  rows: DiagonalDominanceRowReport[];
}

export type DiagonalDominanceReorderResult =
  | {
      ok: true;
      reorderedMatrixA: Matrix;
      reorderedVectorB: Vector;
      rowPermutationFromOriginal: number[];
    }
  | { ok: false };

export type LUStep =
  | { kind: 'start'; matrixU: Matrix; matrixL: Matrix; matrixP: Matrix }
  | {
      kind: 'swap';
      pivotRowIndex: number;
      swappedWithRowIndex: number;
      matrixU: Matrix;
      matrixL: Matrix;
      matrixP: Matrix;
    }
  | {
      kind: 'eliminate';
      pivotRowIndex: number;
      targetRowIndex: number;
      multiplierLambda: number;
      matrixU: Matrix;
      matrixL: Matrix;
    }
  | { kind: 'factorized'; matrixL: Matrix; matrixU: Matrix; matrixP: Matrix };

export interface SubstitutionStep {
  variableIndex: number;
  solvedValue: number;
  rightHandSideValue: number;
  diagonalCoefficient: number;
  knownTerms: { coefficient: number; knownVariableIndex: number; knownVariableValue: number }[];
}

export interface PartialLUTrace {
  steps: LUStep[];
  forwardSubstitutionSteps?: SubstitutionStep[];
  backwardSubstitutionSteps?: SubstitutionStep[];
}

export interface LUTrace {
  steps: LUStep[];
  rowSwapCount: number;
  matrixL: Matrix;
  matrixU: Matrix;
  matrixP: Matrix;
  forwardSubstitutionSteps: SubstitutionStep[];
  backwardSubstitutionSteps: SubstitutionStep[];
  intermediateVectorY: Vector;
  solutionVectorX: Vector;
  matrixDeterminantA: number;
  matrixDeterminantL: number;
  matrixDeterminantU: number;
  residualInfinityNorm: number;
}

export interface LuSolverOptions {
  enablePartialPivoting: boolean;
}

export interface IterationRow {
  iterationIndex: number;
  stateVectorX: Vector;
  stepErrorInfinityNorm: number | null;
  componentAbsoluteErrors: Vector | null;
}

export interface IterativeMethodOptions {
  stoppingErrorTolerance: number;
  maximumIterationCount: number;
}

export interface SorMethodOptions extends IterativeMethodOptions {
  relaxationFactorOmega: number;
}

export interface RecurrenceEquationData {
  variableIndex: number;
  diagonalCoefficient: number;
  rightHandSideConstant: number;
  offDiagonalTerms: { variableIndex: number; negatedCoefficient: number }[];
}

export type PartialIterativeTrace = {
  recurrenceEquations: RecurrenceEquationData[];
  iterations: IterationRow[];
  dominanceReport: DiagonalDominanceReport;
} & (
  | { method: 'jacobi' }
  | { method: 'gauss-seidel'; relaxationFactorOmega: 1 }
  | { method: 'sor'; relaxationFactorOmega: number }
);

export type IterativeTrace = PartialIterativeTrace & {
  converged: boolean;
  stopReason: 'TOLERANCE' | 'MAX_ITER';
  solutionVectorX: Vector;
  residualInfinityNorm: number;
};

export interface NewtonIterationStep {
  iterationIndex: number;
  previousPoint: [number, number];
  functionValuesF: [number, number];
  jacobianMatrixJ: Matrix;
  jacobianDeterminant: number;
  inverseJacobianMatrix: Matrix;
  newtonStepDelta: [number, number];
  nextPoint: [number, number];
  stepErrorInfinityNorm: number;
  residualInfinityNorm: number;
}

export interface SymbolicNewtonSystem {
  equations: [MathNode, MathNode];
  jacobian: [[MathNode, MathNode], [MathNode, MathNode]];
}

export interface PartialNewtonTrace {
  symbolicSystem: SymbolicNewtonSystem;
  initialPoint: [number, number];
  iterations: NewtonIterationStep[];
}

export interface NewtonTrace extends PartialNewtonTrace {
  converged: boolean;
  stopReason: 'TOLERANCE' | 'MAX_ITER';
  rootPoint: [number, number];
}

export type LinearPresetId =
  | 'lu-3x3-clase'
  | 'lu-robotica-clase'
  | 'jacobi-dominante'
  | 'jacobi-reordenar'
  | 'sor-clasico'
  | 'sor-tolerancia'
  | 'gs-electronica';

export type NonlinearPresetId =
  | 'nr-polinomico'
  | 'nr-circulo-exp'
  | 'nr-trigonometrico'
  | 'nr-logaritmico'
  | 'nr-balizas';

export interface LuPresetExpectation {
  expectedMatrixL: Matrix;
  expectedMatrixU: Matrix;
  expectedDeterminantA: number;
  expectedEliminationCount?: number;
}

export interface IterativeExpectedRun {
  method: 'jacobi' | 'gauss-seidel' | 'sor';
  applyDiagonalDominanceReorder?: boolean;
  relaxationFactorOmega?: number;
  stoppingErrorTolerance?: number;
  maximumIterationCount?: number;
  expectedOutcome: 'TOLERANCE' | 'MAX_ITER' | 'DIVERGENCE';
  expectedIterationCount?: number;
}

export interface LinearSystemPreset {
  id: LinearPresetId;
  route: '#/lu' | '#/jacobi' | '#/gauss-seidel';
  sourceReference: string;
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  initialGuessVector?: Vector;
  stoppingErrorTolerance?: number;
  maximumIterationCount?: number;
  relaxationFactorOmega?: number;
  referenceSolution: Vector;
  expectedRowPermutation?: number[];
  luExpectation?: LuPresetExpectation;
  expectedRuns?: IterativeExpectedRun[];
}

export interface NonlinearExpectedRun {
  method: 'newton-2x2';
  stoppingErrorTolerance?: number;
  maximumIterationCount?: number;
  expectedOutcome: 'TOLERANCE' | 'MAX_ITER' | 'DIVERGENCE' | 'DOMAIN_ERROR' | 'SINGULAR_JACOBIAN';
  expectedIterationCount?: number;
}

export interface NonlinearSystemPreset {
  id: NonlinearPresetId;
  route: '#/newton';
  sourceReference: string;
  equationOneText: string;
  equationTwoText: string;
  initialPoint: [number, number];
  stoppingErrorTolerance: number;
  maximumIterationCount: number;
  suggestedXRange: [number, number];
  suggestedYRange: [number, number];
  referenceSolution: [number, number];
  expectedRuns: NonlinearExpectedRun[];
}
