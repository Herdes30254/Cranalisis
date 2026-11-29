import type { MathNode } from 'mathjs';
import type { NewtonIterationStep, SymbolicNewtonSystem } from '@cranalisis/backend/types';
import {
  DEFAULT_DECIMAL_DIGITS,
  formatColumnVectorLatex,
  formatMatrixLatex,
  formatNumber,
  formatPoint2D,
} from './formatNumber';

export interface FormattedSymbolicNewtonSystem {
  equationOneExpressionLatex: string;
  equationTwoExpressionLatex: string;
  equationOneLatex: string;
  equationTwoLatex: string;
  jacobianEntriesLatex: [[string, string], [string, string]];
  jacobianLatex: string;
}

export interface FormattedNewtonSeed {
  iterationIndex: 0;
  title: string;
  pointText: string;
  pointLatex: string;
}

export interface FormattedNewtonStep {
  iterationIndex: number;
  title: string;
  previousPointText: string;
  previousPointLatex: string;
  functionVectorLatex: string;
  jacobianMatrixLatex: string;
  determinantLatex: string;
  determinantText: string;
  inverseJacobianLatex: string;
  deltaVectorLatex: string;
  updateEquationLatex: string;
  nextPointText: string;
  stepErrorLatex: string;
  stepErrorText: string;
  residualLatex: string;
  residualText: string;
}

const KATEX_TEX_OPTIONS = {
  parenthesis: 'auto',
  implicit: 'hide',
};

export function formatNewtonExpressionPreviewLatex(expressionAst: MathNode): string {
  return expressionAst.toTex(KATEX_TEX_OPTIONS);
}

export function formatSymbolicNewtonSystem(
  symbolicSystem: SymbolicNewtonSystem
): FormattedSymbolicNewtonSystem {
  const equationOneExpressionLatex = formatNewtonExpressionPreviewLatex(
    symbolicSystem.equations[0]
  );
  const equationTwoExpressionLatex = formatNewtonExpressionPreviewLatex(
    symbolicSystem.equations[1]
  );

  const j00Latex = formatNewtonExpressionPreviewLatex(symbolicSystem.jacobian[0][0]);
  const j01Latex = formatNewtonExpressionPreviewLatex(symbolicSystem.jacobian[0][1]);
  const j10Latex = formatNewtonExpressionPreviewLatex(symbolicSystem.jacobian[1][0]);
  const j11Latex = formatNewtonExpressionPreviewLatex(symbolicSystem.jacobian[1][1]);

  return {
    equationOneExpressionLatex,
    equationTwoExpressionLatex,
    equationOneLatex: `f_1(x, y) = ${equationOneExpressionLatex} = 0`,
    equationTwoLatex: `f_2(x, y) = ${equationTwoExpressionLatex} = 0`,
    jacobianEntriesLatex: [
      [j00Latex, j01Latex],
      [j10Latex, j11Latex],
    ],
    jacobianLatex: `J(x, y) = \\begin{bmatrix} ${j00Latex} & ${j01Latex} \\\\ ${j10Latex} & ${j11Latex} \\end{bmatrix}`,
  };
}

export function formatNewtonSeedStep(
  initialPoint: readonly [number, number],
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedNewtonSeed {
  const formattedPoint = formatPoint2D(initialPoint, decimalDigits);
  return {
    iterationIndex: 0,
    title: 'Semilla inicial (k = 0)',
    pointText: formattedPoint.text,
    pointLatex: `X^{(0)} = ${formatColumnVectorLatex(initialPoint, decimalDigits)}`,
  };
}

export function formatNewtonIterationStep(
  step: NewtonIterationStep,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedNewtonStep {
  const k = step.iterationIndex;
  const previousPointFormatted = formatPoint2D(step.previousPoint, decimalDigits);
  const nextPointFormatted = formatPoint2D(step.nextPoint, decimalDigits);
  const determinantFormatted = formatNumber(step.jacobianDeterminant, decimalDigits);
  const stepErrorFormatted = formatNumber(step.stepErrorInfinityNorm, decimalDigits);
  const residualFormatted = formatNumber(step.residualInfinityNorm, decimalDigits);

  const previousVectorLatex = formatColumnVectorLatex(step.previousPoint, decimalDigits);
  const functionVectorValuesLatex = formatColumnVectorLatex(step.functionValuesF, decimalDigits);
  const jacobianValuesLatex = formatMatrixLatex(step.jacobianMatrixJ, decimalDigits);
  const inverseValuesLatex = formatMatrixLatex(step.inverseJacobianMatrix, decimalDigits);
  const deltaValuesLatex = formatColumnVectorLatex(step.newtonStepDelta, decimalDigits);
  const nextVectorLatex = formatColumnVectorLatex(step.nextPoint, decimalDigits);

  return {
    iterationIndex: k,
    title: `Iteración k = ${k}`,
    previousPointText: previousPointFormatted.text,
    previousPointLatex: `X^{(${k - 1})} = ${previousVectorLatex}`,
    functionVectorLatex: `F\\left(X^{(${k - 1})}\\right) = ${functionVectorValuesLatex}`,
    jacobianMatrixLatex: `J\\left(X^{(${k - 1})}\\right) = ${jacobianValuesLatex}`,
    determinantLatex: `\\det J\\left(X^{(${k - 1})}\\right) = ${determinantFormatted.latex}`,
    determinantText: determinantFormatted.text,
    inverseJacobianLatex: `J\\left(X^{(${k - 1})}\\right)^{-1} = ${inverseValuesLatex}`,
    deltaVectorLatex: `\\Delta X^{(${k})} = J^{-1} F = ${deltaValuesLatex}`,
    updateEquationLatex: `X^{(${k})} = ${previousVectorLatex} - ${deltaValuesLatex} = ${nextVectorLatex}`,
    nextPointText: nextPointFormatted.text,
    stepErrorLatex: `E^{(${k})} = \\left\\|X^{(${k})} - X^{(${k - 1})}\\right\\|_{\\infty} = ${stepErrorFormatted.latex}`,
    stepErrorText: stepErrorFormatted.text,
    residualLatex: `\\left\\|F\\left(X^{(${k})}\\right)\\right\\|_{\\infty} = ${residualFormatted.latex}`,
    residualText: residualFormatted.text,
  };
}
