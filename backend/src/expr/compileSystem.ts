import type { EvalFunction, MathNode } from 'mathjs';
import type { MethodError, Result, SymbolicNewtonSystem } from '../types';
import { isolatedMath } from './mathInstance';

const ALLOWED_FREE_SYMBOLS = new Set(['x', 'y', 'e', 'pi']);

const ALLOWED_BINARY_OPERATOR_FUNCTIONS = new Set([
  'add',
  'subtract',
  'multiply',
  'divide',
  'pow',
]);

const ALLOWED_UNARY_OPERATOR_FUNCTIONS = new Set(['unaryPlus', 'unaryMinus']);

const ALLOWED_UNARY_FUNCTIONS = new Set([
  'sin',
  'sen',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'exp',
  'ln',
  'log10',
  'sqrt',
  'abs',
]);

const FUNCTION_ALIASES_TO_MATHJS: Readonly<Record<string, string>> = {
  ln: 'log',
  sen: 'sin',
};

export interface CompiledNewtonSystem {
  symbolicSystem: SymbolicNewtonSystem;
  evaluateEquation: (equationIndex: 0 | 1, point: [number, number]) => number;
  evaluateJacobian: (point: [number, number]) => [[number, number], [number, number]];
}

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function validateOriginalAstNode(node: MathNode, field: 'f1' | 'f2'): MethodError | null {
  if (isolatedMath.isConstantNode(node)) {
    const rawValue: unknown = node.value;
    if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      return null;
    }
    return { code: 'PARSE_ERROR', field, detailCode: 'DISALLOWED_NODE' };
  }

  if (isolatedMath.isSymbolNode(node)) {
    if (ALLOWED_FREE_SYMBOLS.has(node.name)) {
      return null;
    }
    return {
      code: 'PARSE_ERROR',
      field,
      detailCode: 'UNKNOWN_SYMBOL',
      symbolName: node.name,
    };
  }

  if (isolatedMath.isParenthesisNode(node)) {
    return validateOriginalAstNode(node.content, field);
  }

  if (isolatedMath.isOperatorNode(node)) {
    const operatorFnName: string = node.fn;
    const argumentCount = node.args.length;

    const isAllowedBinary =
      ALLOWED_BINARY_OPERATOR_FUNCTIONS.has(operatorFnName) && argumentCount === 2;
    const isAllowedUnary =
      ALLOWED_UNARY_OPERATOR_FUNCTIONS.has(operatorFnName) && argumentCount === 1;

    if (!isAllowedBinary && !isAllowedUnary) {
      return { code: 'PARSE_ERROR', field, detailCode: 'DISALLOWED_NODE' };
    }

    for (const argNode of node.args) {
      const childError = validateOriginalAstNode(argNode, field);
      if (childError !== null) {
        return childError;
      }
    }
    return null;
  }

  if (isolatedMath.isFunctionNode(node)) {
    if (!isolatedMath.isSymbolNode(node.fn)) {
      return { code: 'PARSE_ERROR', field, detailCode: 'DISALLOWED_NODE' };
    }

    const functionName = node.fn.name;
    if (functionName === 'log') {
      return {
        code: 'PARSE_ERROR',
        field,
        detailCode: 'AMBIGUOUS_LOG',
        symbolName: functionName,
      };
    }

    if (!ALLOWED_UNARY_FUNCTIONS.has(functionName)) {
      return {
        code: 'PARSE_ERROR',
        field,
        detailCode: 'DISALLOWED_NODE',
        symbolName: functionName,
      };
    }

    if (node.args.length !== 1) {
      return {
        code: 'PARSE_ERROR',
        field,
        detailCode: 'INVALID_ARITY',
        symbolName: functionName,
      };
    }

    const singleArgument = node.args[0];
    if (singleArgument === undefined) {
      return {
        code: 'PARSE_ERROR',
        field,
        detailCode: 'INVALID_ARITY',
        symbolName: functionName,
      };
    }

    return validateOriginalAstNode(singleArgument, field);
  }

  return { code: 'PARSE_ERROR', field, detailCode: 'DISALLOWED_NODE' };
}

function rewriteFunctionAliasesForMathJs(node: MathNode): MathNode {
  return node.transform<MathNode>((currentNode, path, parent) => {
    if (
      path === 'fn' &&
      isolatedMath.isFunctionNode(parent) &&
      isolatedMath.isSymbolNode(currentNode)
    ) {
      const normalizedFunctionName = FUNCTION_ALIASES_TO_MATHJS[currentNode.name];
      if (normalizedFunctionName !== undefined) {
        return new isolatedMath.SymbolNode(normalizedFunctionName);
      }
    }
    return currentNode;
  });
}

function evaluateCompiledReal(compiled: EvalFunction, point: [number, number]): number {
  const [x, y] = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return Number.NaN;
  }
  try {
    const rawValue: unknown = compiled.evaluate({ x, y });
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
      return Number.NaN;
    }
    return normalizeNegativeZero(rawValue);
  } catch {
    return Number.NaN;
  }
}

export function parseNewtonExpression(
  equationText: string,
  field: 'f1' | 'f2'
): Result<MathNode, never> {
  const trimmedEquation = equationText.trim();
  if (trimmedEquation.length === 0) {
    return { ok: false, error: { code: 'PARSE_ERROR', field, detailCode: 'SYNTAX' } };
  }

  let parsedAst: MathNode;
  try {
    parsedAst = isolatedMath.parse(trimmedEquation);
  } catch {
    return { ok: false, error: { code: 'PARSE_ERROR', field, detailCode: 'SYNTAX' } };
  }

  const validationError = validateOriginalAstNode(parsedAst, field);
  if (validationError !== null) {
    return { ok: false, error: validationError };
  }

  return { ok: true, value: parsedAst };
}

interface CompiledEquationBundle {
  compiledEquation: EvalFunction;
  partials: [MathNode, MathNode];
  compiledPartials: [EvalFunction, EvalFunction];
}

function compileEquationAndPartials(
  normalizedAst: MathNode,
  field: 'f1' | 'f2'
): Result<CompiledEquationBundle, never> {
  let partialX: MathNode;
  let partialY: MathNode;
  try {
    partialX = isolatedMath.simplify(isolatedMath.derivative(normalizedAst, 'x'));
    partialY = isolatedMath.simplify(isolatedMath.derivative(normalizedAst, 'y'));
  } catch {
    return {
      ok: false,
      error: { code: 'PARSE_ERROR', field, detailCode: 'UNSUPPORTED_DERIVATIVE' },
    };
  }

  let compiledEquation: EvalFunction;
  try {
    compiledEquation = normalizedAst.compile();
  } catch {
    return {
      ok: false,
      error: { code: 'PARSE_ERROR', field, detailCode: 'SYNTAX' },
    };
  }

  let compiledPartialX: EvalFunction;
  let compiledPartialY: EvalFunction;
  try {
    compiledPartialX = partialX.compile();
    compiledPartialY = partialY.compile();
  } catch {
    return {
      ok: false,
      error: { code: 'PARSE_ERROR', field, detailCode: 'UNSUPPORTED_DERIVATIVE' },
    };
  }

  return {
    ok: true,
    value: {
      compiledEquation,
      partials: [partialX, partialY],
      compiledPartials: [compiledPartialX, compiledPartialY],
    },
  };
}

export function compileNewtonSystem(
  equationOneText: string,
  equationTwoText: string
): Result<CompiledNewtonSystem, never> {
  const parsedOne = parseNewtonExpression(equationOneText, 'f1');
  if (!parsedOne.ok) {
    return parsedOne;
  }

  const parsedTwo = parseNewtonExpression(equationTwoText, 'f2');
  if (!parsedTwo.ok) {
    return parsedTwo;
  }

  const originalOne = parsedOne.value;
  const originalTwo = parsedTwo.value;

  const normalizedOne = rewriteFunctionAliasesForMathJs(originalOne);
  const normalizedTwo = rewriteFunctionAliasesForMathJs(originalTwo);

  const bundleOne = compileEquationAndPartials(normalizedOne, 'f1');
  if (!bundleOne.ok) {
    return bundleOne;
  }

  const bundleTwo = compileEquationAndPartials(normalizedTwo, 'f2');
  if (!bundleTwo.ok) {
    return bundleTwo;
  }

  const symbolicSystem: SymbolicNewtonSystem = {
    equations: [originalOne, originalTwo],
    jacobian: [bundleOne.value.partials, bundleTwo.value.partials],
  };

  const compiledEquationOne = bundleOne.value.compiledEquation;
  const compiledEquationTwo = bundleTwo.value.compiledEquation;
  const [compiledJ00, compiledJ01] = bundleOne.value.compiledPartials;
  const [compiledJ10, compiledJ11] = bundleTwo.value.compiledPartials;

  return {
    ok: true,
    value: {
      symbolicSystem,
      evaluateEquation: (equationIndex, point) =>
        evaluateCompiledReal(
          equationIndex === 0 ? compiledEquationOne : compiledEquationTwo,
          point
        ),
      evaluateJacobian: (point) => [
        [evaluateCompiledReal(compiledJ00, point), evaluateCompiledReal(compiledJ01, point)],
        [evaluateCompiledReal(compiledJ10, point), evaluateCompiledReal(compiledJ11, point)],
      ],
    },
  };
}
