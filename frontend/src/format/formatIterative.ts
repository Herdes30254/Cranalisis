import { readVectorEntry } from '@cranalisis/backend/matrixAccess';
import { isApproximatelyZero } from '@cranalisis/backend/numeric';
import type { IterationRow, RecurrenceEquationData } from '@cranalisis/backend/types';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from './formatNumber';

export type IterativeMethodVariant =
  | { method: 'jacobi' }
  | { method: 'gauss-seidel'; relaxationFactorOmega: 1 }
  | { method: 'sor'; relaxationFactorOmega: number };

export interface FormattedIterativeStepEquation {
  variableIndex: number;
  variableLabel: string;
  latex: string;
  resultText: string;
}

export interface FormattedIterativeStep {
  iterationIndex: number;
  title: string;
  equations: FormattedIterativeStepEquation[];
  stepErrorLatex: string | null;
  stepErrorText: string | null;
}

function wrapNegativeLatex(value: number, formattedLatex: string): string {
  return value < 0 && !isApproximatelyZero(value)
    ? `\\left(${formattedLatex}\\right)`
    : formattedLatex;
}

export function formatRelaxationRegimeLabel(relaxationFactorOmega: number): string {
  if (!Number.isFinite(relaxationFactorOmega) || relaxationFactorOmega <= 0 || relaxationFactorOmega >= 2) {
    return 'Fuera de rango';
  }
  if (relaxationFactorOmega === 1) {
    return 'Gauss–Seidel clásico';
  }
  if (relaxationFactorOmega < 1) {
    return 'Sub-relajación';
  }
  return 'Sobre-relajación (SOR)';
}

export function formatRowPermutationLabel(rowPermutationFromOriginal: readonly number[]): string {
  return rowPermutationFromOriginal.map((originalRowIndex) => `F${originalRowIndex + 1}`).join(', ');
}

export function formatRecurrenceFormulaLatex(
  equation: RecurrenceEquationData,
  variant: IterativeMethodVariant,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): string {
  const visibleVariable = equation.variableIndex + 1;
  const formattedDiagonal = formatNumber(equation.diagonalCoefficient, decimalDigits).latex;
  const formattedRhs = formatNumber(equation.rightHandSideConstant, decimalDigits).latex;

  let innerTermsLatex = formattedRhs;
  for (const term of equation.offDiagonalTerms) {
    if (isApproximatelyZero(term.negatedCoefficient)) {
      continue;
    }
    const signOperator = term.negatedCoefficient >= 0 ? '+' : '-';
    const absCoefficientLatex = formatNumber(Math.abs(term.negatedCoefficient), decimalDigits).latex;
    const termSuperscript =
      variant.method !== 'jacobi' && term.variableIndex < equation.variableIndex ? 'k+1' : 'k';
    const visibleOtherVariable = term.variableIndex + 1;
    innerTermsLatex += ` ${signOperator} ${absCoefficientLatex}\\,x_{${visibleOtherVariable}}^{(${termSuperscript})}`;
  }

  if (variant.method === 'sor') {
    const formattedOmega = formatNumber(variant.relaxationFactorOmega, decimalDigits).latex;
    return `x_{${visibleVariable}}^{(k+1)} = \\left(1 - ${formattedOmega}\\right) x_{${visibleVariable}}^{(k)} + \\frac{${formattedOmega}}{${formattedDiagonal}}\\left(${innerTermsLatex}\\right)`;
  }

  return `x_{${visibleVariable}}^{(k+1)} = \\frac{1}{${formattedDiagonal}}\\left(${innerTermsLatex}\\right)`;
}

export function formatRecurrenceEquationsLatex(
  equations: readonly RecurrenceEquationData[],
  variant: IterativeMethodVariant,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): string[] {
  return equations.map((equation) => formatRecurrenceFormulaLatex(equation, variant, decimalDigits));
}

export function formatIterativeStep(
  recurrenceEquations: readonly RecurrenceEquationData[],
  activeRow: IterationRow,
  previousRow: IterationRow | null,
  variant: IterativeMethodVariant,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedIterativeStep {
  const k = activeRow.iterationIndex;

  if (k === 0 || previousRow === null) {
    const equations: FormattedIterativeStepEquation[] = activeRow.stateVectorX.map(
      (value, variableIndex) => {
        const visibleVariable = variableIndex + 1;
        const formatted = formatNumber(value, decimalDigits);
        return {
          variableIndex,
          variableLabel: `x_${visibleVariable}`,
          latex: `x_{${visibleVariable}}^{(0)} = ${formatted.latex}`,
          resultText: formatted.text,
        };
      }
    );

    return {
      iterationIndex: 0,
      title: 'Semilla inicial (k = 0)',
      equations,
      stepErrorLatex: null,
      stepErrorText: null,
    };
  }

  const equations: FormattedIterativeStepEquation[] = recurrenceEquations.map((equation) => {
    const i = equation.variableIndex;
    const visibleVariable = i + 1;
    const formattedDiagonal = formatNumber(equation.diagonalCoefficient, decimalDigits).latex;
    const formattedRhs = formatNumber(equation.rightHandSideConstant, decimalDigits).latex;
    const activeResultValue = readVectorEntry(activeRow.stateVectorX, i);
    const formattedResult = formatNumber(activeResultValue, decimalDigits);

    let substitutedInnerLatex = formattedRhs;
    for (const term of equation.offDiagonalTerms) {
      if (isApproximatelyZero(term.negatedCoefficient)) {
        continue;
      }
      const signOperator = term.negatedCoefficient >= 0 ? '+' : '-';
      const absCoeffLatex = formatNumber(Math.abs(term.negatedCoefficient), decimalDigits).latex;
      const usesUpdatedValue = variant.method !== 'jacobi' && term.variableIndex < i;
      const sourceVector = usesUpdatedValue ? activeRow.stateVectorX : previousRow.stateVectorX;
      const substitutedValue = readVectorEntry(sourceVector, term.variableIndex);
      const formattedSubstituted = formatNumber(substitutedValue, decimalDigits).latex;
      const wrappedSubstituted = wrapNegativeLatex(substitutedValue, formattedSubstituted);
      substitutedInnerLatex += ` ${signOperator} ${absCoeffLatex} \\cdot ${wrappedSubstituted}`;
    }

    let equationLatex: string;
    if (variant.method === 'sor') {
      const formattedOmega = formatNumber(variant.relaxationFactorOmega, decimalDigits).latex;
      const previousSelfValue = readVectorEntry(previousRow.stateVectorX, i);
      const formattedPreviousSelf = formatNumber(previousSelfValue, decimalDigits).latex;
      const wrappedPreviousSelf = wrapNegativeLatex(previousSelfValue, formattedPreviousSelf);
      equationLatex = `x_{${visibleVariable}}^{(${k})} = \\left(1 - ${formattedOmega}\\right) \\cdot ${wrappedPreviousSelf} + \\frac{${formattedOmega}}{${formattedDiagonal}}\\left(${substitutedInnerLatex}\\right) = ${formattedResult.latex}`;
    } else {
      equationLatex = `x_{${visibleVariable}}^{(${k})} = \\frac{1}{${formattedDiagonal}}\\left(${substitutedInnerLatex}\\right) = ${formattedResult.latex}`;
    }

    return {
      variableIndex: i,
      variableLabel: `x_${visibleVariable}`,
      latex: equationLatex,
      resultText: formattedResult.text,
    };
  });

  const formattedError =
    activeRow.stepErrorInfinityNorm !== null
      ? formatNumber(activeRow.stepErrorInfinityNorm, decimalDigits)
      : null;

  return {
    iterationIndex: k,
    title: `Iteración k = ${k}`,
    equations,
    stepErrorLatex:
      formattedError !== null
        ? `E^{(${k})} = \\left\\|X^{(${k})} - X^{(${k - 1})}\\right\\|_{\\infty} = ${formattedError.latex}`
        : null,
    stepErrorText: formattedError !== null ? formattedError.text : null,
  };
}
