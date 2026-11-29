import type {
  BoundedInputField,
  InvalidInputError,
  MethodError,
  NumericInputLocation,
} from '@cranalisis/backend/types';
import { DEFAULT_DECIMAL_DIGITS, formatNumber, formatPoint2D } from './formatNumber';

export interface FormattedMethodError {
  title: string;
  message: string;
  suggestion?: string;
  fieldId?: string;
}

const ALLOWED_SYMBOL_TOKENS = ['pi', 'x', 'y', 'e'] as const;

function assertNever(value: never): never {
  throw new Error(`Unhandled error variant: ${JSON.stringify(value)}`);
}

function formatBoundedFieldLabel(field: BoundedInputField): string {
  switch (field) {
    case 'matrixDimension':
      return 'Dimensión del sistema (n)';
    case 'stoppingErrorTolerance':
      return 'Tolerancia (ε)';
    case 'maximumIterationCount':
      return 'Máximo de iteraciones';
    case 'relaxationFactorOmega':
      return 'Factor de relajación (ω)';
    default:
      return assertNever(field);
  }
}

function formatInputLocationLabel(location: NumericInputLocation): string {
  switch (location.field) {
    case 'matrixDimension':
    case 'stoppingErrorTolerance':
    case 'maximumIterationCount':
    case 'relaxationFactorOmega':
      return formatBoundedFieldLabel(location.field);
    case 'plotXMinimum':
      return 'Límite mínimo del eje X';
    case 'plotXMaximum':
      return 'Límite máximo del eje X';
    case 'plotYMinimum':
      return 'Límite mínimo del eje Y';
    case 'plotYMaximum':
      return 'Límite máximo del eje Y';
    case 'coefficientMatrixA':
      return `Matriz A, fila ${location.rowIndex + 1}, columna ${location.columnIndex + 1}`;
    case 'rightHandSideVectorB':
      return `Vector b, fila ${location.entryIndex + 1}`;
    case 'initialGuessVector':
      return `Vector inicial X⁽⁰⁾, componente ${location.entryIndex + 1}`;
    case 'initialPoint': {
      const coordinateLabel =
        location.entryIndex === 0
          ? 'x₀'
          : location.entryIndex === 1
            ? 'y₀'
            : String(location.entryIndex + 1);
      return `Punto inicial, coordenada ${coordinateLabel}`;
    }
    default:
      return assertNever(location);
  }
}

function formatRangeBound(
  field: BoundedInputField,
  boundValue: number,
  decimalDigits: number
): string {
  if (field === 'matrixDimension' || field === 'maximumIterationCount') {
    return String(boundValue);
  }
  return formatNumber(boundValue, decimalDigits).text;
}

function suggestCompoundSymbolMultiplication(symbolName: string): string | null {
  if (symbolName.length < 2) {
    return null;
  }

  const tokens: string[] = [];
  let cursor = 0;

  while (cursor < symbolName.length) {
    const matchedToken = ALLOWED_SYMBOL_TOKENS.find((token) =>
      symbolName.startsWith(token, cursor)
    );
    if (matchedToken === undefined) {
      return null;
    }
    tokens.push(matchedToken);
    cursor += matchedToken.length;
  }

  return tokens.length >= 2 ? tokens.join('*') : null;
}

function formatInvalidInputError(
  error: InvalidInputError,
  decimalDigits: number
): FormattedMethodError {
  switch (error.detailCode) {
    case 'REQUIRED': {
      const label = formatInputLocationLabel(error);
      return {
        title: 'Campo numérico requerido',
        message: `El campo «${label}» está vacío. Ingrese un valor numérico.`,
        fieldId: error.field,
      };
    }
    case 'INVALID_NUMBER': {
      const label = formatInputLocationLabel(error);
      return {
        title: 'Número inválido',
        message: `El valor en «${label}» no tiene un formato numérico válido.`,
        suggestion: 'Use decimales (p. ej. -1,5), notación científica (1e-6) o fracciones (1/3).',
        fieldId: error.field,
      };
    }
    case 'ZERO_DENOMINATOR': {
      const label = formatInputLocationLabel(error);
      return {
        title: 'Denominador cero',
        message: `La fracción ingresada en «${label}» tiene denominador igual a cero.`,
        suggestion: 'Ingrese un denominador distinto de cero.',
        fieldId: error.field,
      };
    }
    case 'NOT_FINITE': {
      const label = formatInputLocationLabel(error);
      return {
        title: 'Valor no finito',
        message: `El valor en «${label}» no es finito (NaN, infinito o desborde numérico).`,
        suggestion: 'Ingrese un número real finito.',
        fieldId: error.field,
      };
    }
    case 'NOT_INTEGER': {
      const label = formatBoundedFieldLabel(error.field);
      return {
        title: 'Se requiere un número entero',
        message: `El campo «${label}» debe ser un número entero.`,
        fieldId: error.field,
      };
    }
    case 'OUT_OF_RANGE': {
      const label = formatBoundedFieldLabel(error.field);
      const minimumText = formatRangeBound(error.field, error.minimumValue, decimalDigits);
      const maximumText = formatRangeBound(error.field, error.maximumValue, decimalDigits);
      const intervalNotation =
        error.bounds === 'inclusive'
          ? `[${minimumText}; ${maximumText}]`
          : `(${minimumText}; ${maximumText})`;
      const boundsDescription =
        error.bounds === 'inclusive' ? 'extremos incluidos' : 'sin incluir los extremos';

      return {
        title: 'Valor fuera de rango',
        message: `El campo «${label}» debe estar en el intervalo ${intervalNotation} (${boundsDescription}).`,
        fieldId: error.field,
      };
    }
    case 'INVALID_SHAPE': {
      if (error.field === 'coefficientMatrixA') {
        if (error.mismatchedRow !== undefined) {
          return {
            title: 'Dimensión inconsistente de la matriz A',
            message: `La matriz A debe ser cuadrada de ${error.expectedDimension}×${error.expectedDimension}, pero la fila ${error.mismatchedRow.rowIndex + 1} tiene ${error.mismatchedRow.actualColumnCount} columnas.`,
            fieldId: error.field,
          };
        }
        return {
          title: 'Dimensión inconsistente de la matriz A',
          message: `La matriz A debe ser cuadrada de ${error.expectedDimension}×${error.expectedDimension}, pero tiene ${error.actualRowCount} filas.`,
          fieldId: error.field,
        };
      }

      const vectorLabel =
        error.field === 'rightHandSideVectorB'
          ? 'El vector de términos independientes b'
          : error.field === 'initialGuessVector'
            ? 'El vector inicial X⁽⁰⁾'
            : 'El punto inicial (x₀, y₀)';
      return {
        title: 'Longitud de vector inválida',
        message: `${vectorLabel} debe tener exactamente ${error.expectedLength} entradas, pero tiene ${error.actualLength}.`,
        fieldId: error.field,
      };
    }
    case 'INVALID_RANGE': {
      const axisLabel = error.field === 'plotXRange' ? 'X' : 'Y';
      return {
        title: `Rango inválido en el eje ${axisLabel}`,
        message: `El rango del eje ${axisLabel} requiere un límite mínimo estrictamente menor que el máximo y una amplitud finita.`,
        suggestion: 'Verifique que mínimo < máximo con valores finitos.',
        fieldId: error.field,
      };
    }
    default:
      return assertNever(error);
  }
}

export function formatMethodError(
  error: MethodError,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedMethodError {
  switch (error.code) {
    case 'INVALID_INPUT':
      return formatInvalidInputError(error, decimalDigits);

    case 'ZERO_PIVOT': {
      const visibleRow = error.pivotRowIndex + 1;
      return {
        title: 'Pivote nulo en la factorización LU',
        message: `Se encontró un pivote numéricamente nulo en la fila ${visibleRow}, columna ${visibleRow} sin pivoteo parcial.`,
        suggestion: 'Active el pivoteo parcial (PA = LU) para intercambiar filas y recalcular.',
      };
    }

    case 'SINGULAR_MATRIX':
      return {
        title: 'Matriz singular',
        message:
          'La matriz de coeficientes es singular (determinante nulo) y el sistema no admite solución única.',
        suggestion: 'Revise si existen filas nulas, proporcionales o linealmente dependientes.',
      };

    case 'ZERO_DIAGONAL': {
      const visibleRow = error.rowIndex + 1;
      return {
        title: 'Elemento nulo en la diagonal principal',
        message: `El coeficiente diagonal de la fila ${visibleRow} (a_${visibleRow},${visibleRow}) es numéricamente nulo y no permite despejar la variable.`,
        suggestion:
          'Use «Reordenar filas» o ajuste el orden de las ecuaciones para obtener una diagonal no nula.',
      };
    }

    case 'DIVERGENCE': {
      switch (error.detailCode) {
        case 'NON_FINITE':
          return {
            title: 'Divergencia numérica (valor no finito)',
            message: `Se obtuvo un valor no finito (NaN o infinito) al evaluar la iteración k = ${error.iterationIndex}.`,
            suggestion:
              'Verifique la dominancia diagonal, ajuste el factor de relajación ω o cambie el punto inicial.',
          };
        case 'MAGNITUDE_LIMIT': {
          const magnitudeText = formatNumber(error.maximumIterateMagnitude, decimalDigits).text;
          return {
            title: 'Divergencia numérica (límite de magnitud)',
            message: `En la iteración k = ${error.iterationIndex} la magnitud máxima del iterado (${magnitudeText}) superó el umbral de divergencia.`,
            suggestion:
              'Reordene las filas para lograr dominancia diagonal, ajuste ω o elija una semilla más cercana.',
          };
        }
        case 'SUSTAINED_GROWTH': {
          const magnitudeText = formatNumber(error.maximumIterateMagnitude, decimalDigits).text;
          return {
            title: 'Divergencia por crecimiento sostenido',
            message: `El error creció consecutivamente hasta la iteración k = ${error.iterationIndex} (magnitud máxima ${magnitudeText}).`,
            suggestion:
              'Verifique la dominancia diagonal, reduzca el factor de relajación ω o pruebe otra semilla.',
          };
        }
        default:
          return assertNever(error);
      }
    }

    case 'NUMERIC_OVERFLOW': {
      let stageDescription: string;
      switch (error.stage) {
        case 'LU_ELIMINATION':
          stageDescription = 'la eliminación gaussiana de la factorización LU';
          break;
        case 'LU_SUBSTITUTION':
          stageDescription = 'la sustitución triangular (Ly = Pb / Ux = y)';
          break;
        case 'LU_VERIFICATION':
          stageDescription = 'el cálculo del determinante o del residuo LU';
          break;
        case 'LINEAR_RESIDUAL':
          stageDescription = 'el cálculo del residuo del sistema lineal';
          break;
        case 'NEWTON_JACOBIAN':
          stageDescription = 'el cálculo del determinante o la inversa de la matriz Jacobiana';
          break;
        default:
          return assertNever(error.stage);
      }

      return {
        title: 'Desbordamiento numérico',
        message: `La aritmética produjo un valor no finito durante ${stageDescription}.`,
        suggestion: 'Reduzca la escala de los coeficientes o seleccione otro punto inicial.',
      };
    }

    case 'SINGULAR_JACOBIAN': {
      const pointText = formatPoint2D(error.point, decimalDigits).text;
      const determinantText = formatNumber(error.jacobianDeterminant, decimalDigits).text;
      return {
        title: 'Matriz Jacobiana singular',
        message: `En el intento k = ${error.iterationIndex}, la matriz Jacobiana es singular en ${pointText} (det J = ${determinantText}) y no se puede invertir.`,
        suggestion:
          'Seleccione otro punto inicial en los campos o haciendo clic en el plano cartesiano.',
      };
    }

    case 'DOMAIN_ERROR': {
      const pointText = formatPoint2D(error.point, decimalDigits).text;
      return {
        title: 'Evaluación fuera del dominio real',
        message: `En el intento k = ${error.iterationIndex}, las funciones o sus derivadas no están definidas en los números reales en el punto ${pointText}.`,
        suggestion:
          'Elija una semilla dentro del dominio real de las ecuaciones (por ejemplo, argumentos positivos para ln y sqrt).',
      };
    }

    case 'PARSE_ERROR': {
      const equationLabel = error.field === 'f1' ? 'f₁(x, y)' : 'f₂(x, y)';
      switch (error.detailCode) {
        case 'SYNTAX':
          return {
            title: `Error de sintaxis en ${equationLabel}`,
            message: `No se pudo interpretar la expresión de ${equationLabel}. Verifique que no esté vacía y que paréntesis y operadores estén bien formados.`,
            fieldId: error.field,
          };
        case 'UNKNOWN_SYMBOL': {
          const symbolName = error.symbolName ?? '?';
          const compoundSuggestion = suggestCompoundSymbolMultiplication(symbolName);
          if (compoundSuggestion !== null) {
            return {
              title: `Símbolo desconocido en ${equationLabel}`,
              message: `Símbolo desconocido «${symbolName}» en ${equationLabel}. ¿Quiso escribir ${compoundSuggestion}?`,
              suggestion: `Separe las variables con multiplicación explícita, por ejemplo ${compoundSuggestion}.`,
              fieldId: error.field,
            };
          }
          return {
            title: `Símbolo desconocido en ${equationLabel}`,
            message: `Símbolo desconocido «${symbolName}» en ${equationLabel}. Solo se permiten las variables x, y y las constantes e, pi.`,
            fieldId: error.field,
          };
        }
        case 'AMBIGUOUS_LOG':
          return {
            title: `Logaritmo ambiguo en ${equationLabel}`,
            message: `La función «log(...)» en ${equationLabel} es ambigua. Use ln(...) para logaritmo natural (por ejemplo, ln(x)) o log10(...) para base 10.`,
            suggestion: 'Reemplace log(...) por ln(...) o log10(...).',
            fieldId: error.field,
          };
        case 'INVALID_ARITY':
          return {
            title: `Argumentos inválidos en ${equationLabel}`,
            message: `La función «${error.symbolName ?? 'función'}» en ${equationLabel} requiere exactamente 1 argumento.`,
            fieldId: error.field,
          };
        case 'DISALLOWED_NODE':
          return {
            title: `Expresión no permitida en ${equationLabel}`,
            message:
              error.symbolName !== undefined
                ? `La función «${error.symbolName}» en ${equationLabel} no está permitida en el evaluador seguro.`
                : `La expresión de ${equationLabel} contiene un operador, literal o nodo no permitido.`,
            suggestion:
              'Use constantes reales, x, y, e, pi, operadores (+, -, *, /, ^) y funciones permitidas (sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, exp, ln, log10, sqrt, abs).',
            fieldId: error.field,
          };
        case 'UNSUPPORTED_DERIVATIVE':
          return {
            title: `Derivada no soportada en ${equationLabel}`,
            message: `No fue posible derivar o simplificar simbólicamente ${equationLabel} para construir la matriz Jacobiana.`,
            suggestion: 'Reescriba la expresión usando combinaciones diferenciables permitidas.',
            fieldId: error.field,
          };
        default:
          return assertNever(error);
      }
    }

    default:
      return assertNever(error);
  }
}
