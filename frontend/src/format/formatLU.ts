import { isApproximatelyZero } from '@cranalisis/backend/numeric';
import type { LUStep, LUTrace, SubstitutionStep } from '@cranalisis/backend/types';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from './formatNumber';

export type MatrixHighlightKind = 'pivot' | 'modified' | 'converged';

export interface MatrixCellHighlight {
  rowIndex: number;
  columnIndex: number;
  kind: MatrixHighlightKind;
}

export interface FormattedLUStep {
  kind: LUStep['kind'];
  title: string;
  operationText: string;
  operationLatex: string;
  lowerFactorNoteLatex?: string;
  highlightsU: MatrixCellHighlight[];
  highlightsL: MatrixCellHighlight[];
}

export interface FormattedSubstitutionStep {
  variableIndex: number;
  variableLabel: string;
  equationLatex: string;
  solvedValueText: string;
}

export interface FormattedLUVerification {
  determinantPALatex: string;
  determinantALatex: string;
  residualLatex: string;
  determinantAText: string;
  determinantLText: string;
  determinantUText: string;
  residualText: string;
}

function wrapNegativeLatex(value: number, formattedLatex: string): string {
  return value < 0 && !isApproximatelyZero(value) ? `\\left(${formattedLatex}\\right)` : formattedLatex;
}

export function formatLUStep(
  step: LUStep,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS,
  hasRowSwaps: boolean = false
): FormattedLUStep {
  switch (step.kind) {
    case 'start':
      return {
        kind: 'start',
        title: 'Estado inicial',
        operationText: 'U = A, L = I',
        operationLatex: 'U^{(0)} = A,\\quad L^{(0)} = I',
        highlightsU: [],
        highlightsL: [],
      };

    case 'swap': {
      const visiblePivotRow = step.pivotRowIndex + 1;
      const visibleSwappedRow = step.swappedWithRowIndex + 1;
      const dimension = step.matrixU.length;
      const highlightsU: MatrixCellHighlight[] = [];
      const highlightsL: MatrixCellHighlight[] = [];

      for (let columnIndex = 0; columnIndex < dimension; columnIndex += 1) {
        highlightsU.push({
          rowIndex: step.pivotRowIndex,
          columnIndex,
          kind: 'pivot',
        });
        highlightsU.push({
          rowIndex: step.swappedWithRowIndex,
          columnIndex,
          kind: 'modified',
        });
      }

      for (let columnIndex = 0; columnIndex < step.pivotRowIndex; columnIndex += 1) {
        highlightsL.push({
          rowIndex: step.pivotRowIndex,
          columnIndex,
          kind: 'pivot',
        });
        highlightsL.push({
          rowIndex: step.swappedWithRowIndex,
          columnIndex,
          kind: 'modified',
        });
      }

      return {
        kind: 'swap',
        title: `Intercambio de filas F${visiblePivotRow} ↔ F${visibleSwappedRow}`,
        operationText: `F${visiblePivotRow} ↔ F${visibleSwappedRow}`,
        operationLatex: `F_${visiblePivotRow} \\leftrightarrow F_${visibleSwappedRow}`,
        highlightsU,
        highlightsL,
      };
    }

    case 'eliminate': {
      const visiblePivotRow = step.pivotRowIndex + 1;
      const visibleTargetRow = step.targetRowIndex + 1;
      const isPositiveLambda = step.multiplierLambda >= 0;
      const signOperator = isPositiveLambda ? '+' : '-';
      const absoluteLambda = formatNumber(Math.abs(step.multiplierLambda), decimalDigits);
      const lowerMultiplierValue = Object.is(-step.multiplierLambda, -0)
        ? 0
        : -step.multiplierLambda;
      const formattedLowerMultiplier = formatNumber(lowerMultiplierValue, decimalDigits);

      const dimension = step.matrixU.length;
      const highlightsU: MatrixCellHighlight[] = [
        {
          rowIndex: step.pivotRowIndex,
          columnIndex: step.pivotRowIndex,
          kind: 'pivot',
        },
      ];
      for (let columnIndex = step.pivotRowIndex; columnIndex < dimension; columnIndex += 1) {
        highlightsU.push({
          rowIndex: step.targetRowIndex,
          columnIndex,
          kind: 'modified',
        });
      }

      const highlightsL: MatrixCellHighlight[] = [
        {
          rowIndex: step.targetRowIndex,
          columnIndex: step.pivotRowIndex,
          kind: 'modified',
        },
      ];

      return {
        kind: 'eliminate',
        title: `Eliminación en F${visibleTargetRow} usando pivote F${visiblePivotRow}`,
        operationText: `F${visibleTargetRow} ← F${visibleTargetRow} ${signOperator} ${absoluteLambda.text}·F${visiblePivotRow}`,
        operationLatex: `F_${visibleTargetRow} \\leftarrow F_${visibleTargetRow} ${signOperator} ${absoluteLambda.latex} \\cdot F_${visiblePivotRow}`,
        lowerFactorNoteLatex: `L_{${visibleTargetRow},${visiblePivotRow}} = ${formattedLowerMultiplier.latex}`,
        highlightsU,
        highlightsL,
      };
    }

    case 'factorized': {
      const dimension = step.matrixU.length;
      const highlightsU: MatrixCellHighlight[] = [];
      const highlightsL: MatrixCellHighlight[] = [];
      for (let index = 0; index < dimension; index += 1) {
        highlightsU.push({ rowIndex: index, columnIndex: index, kind: 'converged' });
        highlightsL.push({ rowIndex: index, columnIndex: index, kind: 'converged' });
      }
      return {
        kind: 'factorized',
        title: 'Factorización completada',
        operationText: hasRowSwaps ? 'P·A = L·U' : 'A = L·U',
        operationLatex: hasRowSwaps ? 'P \\cdot A = L \\cdot U' : 'A = L \\cdot U',
        highlightsU,
        highlightsL,
      };
    }
  }
}

export function formatSubstitutionStep(
  step: SubstitutionStep,
  variableSymbol: 'y' | 'x',
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedSubstitutionStep {
  const visibleIndex = step.variableIndex + 1;
  const formattedRhs = formatNumber(step.rightHandSideValue, decimalDigits);
  const formattedDiagonal = formatNumber(step.diagonalCoefficient, decimalDigits);
  const formattedSolved = formatNumber(step.solvedValue, decimalDigits);

  const nonZeroKnownTerms = step.knownTerms.filter(
    (term) => !isApproximatelyZero(term.coefficient)
  );

  let numeratorLatex = formattedRhs.latex;
  for (const term of nonZeroKnownTerms) {
    const subtractedCoefficient = -term.coefficient;
    const signOperator = subtractedCoefficient >= 0 ? '+' : '-';
    const absCoeffLatex = formatNumber(Math.abs(subtractedCoefficient), decimalDigits).latex;
    const knownValFormatted = formatNumber(term.knownVariableValue, decimalDigits).latex;
    const wrappedKnownVal = wrapNegativeLatex(term.knownVariableValue, knownValFormatted);
    numeratorLatex += ` ${signOperator} ${absCoeffLatex} \\cdot ${wrappedKnownVal}`;
  }

  const isUnitDiagonal = Math.abs(step.diagonalCoefficient - 1) < 1e-12;
  const rhsExpressionLatex = isUnitDiagonal
    ? numeratorLatex
    : `\\frac{${numeratorLatex}}{${formattedDiagonal.latex}}`;

  const equationLatex =
    nonZeroKnownTerms.length === 0 && isUnitDiagonal
      ? `${variableSymbol}_{${visibleIndex}} = ${formattedSolved.latex}`
      : `${variableSymbol}_{${visibleIndex}} = ${rhsExpressionLatex} = ${formattedSolved.latex}`;

  return {
    variableIndex: step.variableIndex,
    variableLabel: `${variableSymbol}_${visibleIndex}`,
    equationLatex,
    solvedValueText: formattedSolved.text,
  };
}

export function formatSubstitutionSteps(
  steps: readonly SubstitutionStep[],
  variableSymbol: 'y' | 'x',
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedSubstitutionStep[] {
  return steps.map((step) => formatSubstitutionStep(step, variableSymbol, decimalDigits));
}

export function formatLUVerification(
  trace: LUTrace,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedLUVerification {
  const formattedDetL = formatNumber(trace.matrixDeterminantL, decimalDigits);
  const formattedDetU = formatNumber(trace.matrixDeterminantU, decimalDigits);
  const formattedDetA = formatNumber(trace.matrixDeterminantA, decimalDigits);
  const formattedResidual = formatNumber(trace.residualInfinityNorm, decimalDigits);

  const wrappedDetU = wrapNegativeLatex(trace.matrixDeterminantU, formattedDetU.latex);
  const determinantPALatex = `\\det(PA) = \\det(L)\\cdot\\det(U) = ${formattedDetL.latex} \\cdot ${wrappedDetU} = ${formattedDetU.latex}`;
  const determinantALatex = `\\det(A) = (-1)^{${trace.rowSwapCount}} \\cdot \\det(L) \\cdot \\det(U) = ${formattedDetA.latex}`;
  const residualLatex = `\\|Ax - b\\|_{\\infty} = ${formattedResidual.latex}`;

  return {
    determinantPALatex,
    determinantALatex,
    residualLatex,
    determinantAText: formattedDetA.text,
    determinantLText: formattedDetL.text,
    determinantUText: formattedDetU.text,
    residualText: formattedResidual.text,
  };
}
