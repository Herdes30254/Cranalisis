import { isApproximatelyZero } from '@cranalisis/backend/numeric';

export const DEFAULT_DECIMAL_DIGITS = 6;
export const MINIMUM_DECIMAL_DIGITS = 2;
export const MAXIMUM_DECIMAL_DIGITS = 10;
export const SCIENTIFIC_UPPER_THRESHOLD = 1e6;
export const SCIENTIFIC_LOWER_THRESHOLD = 1e-4;

export interface FormattedNumber {
  text: string;
  latex: string;
}

export function normalizeDecimalDigits(decimalDigits: number = DEFAULT_DECIMAL_DIGITS): number {
  if (!Number.isFinite(decimalDigits)) {
    return DEFAULT_DECIMAL_DIGITS;
  }
  const rounded = Math.trunc(decimalDigits);
  if (rounded < MINIMUM_DECIMAL_DIGITS) {
    return MINIMUM_DECIMAL_DIGITS;
  }
  if (rounded > MAXIMUM_DECIMAL_DIGITS) {
    return MAXIMUM_DECIMAL_DIGITS;
  }
  return rounded;
}

function stripNegativeZeroText(formattedDotNumber: string): string {
  if (/^-0(?:\.0+)?$/.test(formattedDotNumber)) {
    return formattedDotNumber.slice(1);
  }
  return formattedDotNumber;
}

/**
 * Formats a finite real number for Spanish plain text (comma separator) and
 * KaTeX (`{,}` separator). Zero and scientific-notation thresholds are always
 * evaluated on the original unrounded numeric value (context.md §3.0).
 */
export function formatNumber(
  value: number,
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedNumber {
  if (Number.isNaN(value)) {
    return { text: 'No definido', latex: '\\text{NaN}' };
  }
  if (!Number.isFinite(value)) {
    return value > 0
      ? { text: '∞', latex: '\\infty' }
      : { text: '-∞', latex: '-\\infty' };
  }
  if (isApproximatelyZero(value)) {
    return { text: '0', latex: '0' };
  }

  const digits = normalizeDecimalDigits(decimalDigits);
  const absoluteValue = Math.abs(value);
  const useScientificNotation =
    absoluteValue >= SCIENTIFIC_UPPER_THRESHOLD || absoluteValue < SCIENTIFIC_LOWER_THRESHOLD;

  if (useScientificNotation) {
    const exponentialString = value.toExponential(digits);
    const exponentIndex = exponentialString.indexOf('e');
    const rawMantissa =
      exponentIndex >= 0 ? exponentialString.slice(0, exponentIndex) : exponentialString;
    const rawExponent = exponentIndex >= 0 ? exponentialString.slice(exponentIndex + 1) : '0';
    const cleanMantissa = stripNegativeZeroText(rawMantissa);
    const exponentInteger = Number.parseInt(rawExponent, 10);

    return {
      text: `${cleanMantissa.replace('.', ',')} × 10^${exponentInteger}`,
      latex: `${cleanMantissa.replace('.', '{,}')} \\times 10^{${exponentInteger}}`,
    };
  }

  const fixedDot = stripNegativeZeroText(value.toFixed(digits));
  return {
    text: fixedDot.replace('.', ','),
    latex: fixedDot.replace('.', '{,}'),
  };
}

export function formatPoint2D(
  point: readonly [number, number],
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedNumber {
  const formattedX = formatNumber(point[0], decimalDigits);
  const formattedY = formatNumber(point[1], decimalDigits);
  return {
    text: `(${formattedX.text}; ${formattedY.text})`,
    latex: `\\left(${formattedX.latex};\\; ${formattedY.latex}\\right)`,
  };
}

export function formatTupleVector(
  vector: readonly number[],
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): FormattedNumber {
  const formattedEntries = vector.map((entry) => formatNumber(entry, decimalDigits));
  return {
    text: `(${formattedEntries.map((entry) => entry.text).join('; ')})`,
    latex: `\\left(${formattedEntries.map((entry) => entry.latex).join(';\\; ')}\\right)`,
  };
}

export function formatColumnVectorLatex(
  vector: readonly number[],
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): string {
  const rows = vector.map((entry) => formatNumber(entry, decimalDigits).latex);
  return `\\begin{bmatrix} ${rows.join(' \\\\ ')} \\end{bmatrix}`;
}

export function formatMatrixLatex(
  matrix: readonly (readonly number[])[],
  decimalDigits: number = DEFAULT_DECIMAL_DIGITS
): string {
  const rows = matrix.map((row) =>
    row.map((entry) => formatNumber(entry, decimalDigits).latex).join(' & ')
  );
  return `\\begin{bmatrix} ${rows.join(' \\\\ ')} \\end{bmatrix}`;
}
