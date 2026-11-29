import { readVectorEntry } from '../matrixAccess';
import { validatePlotAxisRange } from '../numeric';
import { IMPLICIT_PLOT_MAGNITUDE_CLIP, type Result } from '../types';

export const DEFAULT_IMPLICIT_GRID_RESOLUTION = 200;
export const DEFAULT_NEWTON_PLOT_DOMAIN: ImplicitPlotDomain = {
  xRange: [-5, 5],
  yRange: [-5, 5],
};
export const AUTO_FIT_MINIMUM_MARGIN = 0.5;
export const AUTO_FIT_SPAN_MARGIN_RATIO = 0.1;

export interface ImplicitPlotDomain {
  xRange: [number, number];
  yRange: [number, number];
}

export interface ImplicitCurvesGridData {
  xCoordinates: number[];
  yCoordinates: number[];
  equationOneValuesZ: (number | null)[][];
  equationTwoValuesZ: (number | null)[][];
  equationOneFiniteSampleCount: number;
  equationTwoFiniteSampleCount: number;
  domain: ImplicitPlotDomain;
}

export type EquationEvaluator2D = (point: [number, number]) => number;

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function buildInclusiveAxisSamples(
  minimumValue: number,
  maximumValue: number,
  sampleCount: number
): number[] {
  const step = (maximumValue - minimumValue) / (sampleCount - 1);
  return Array.from({ length: sampleCount }, (_, sampleIndex) => {
    if (sampleIndex === 0) {
      return normalizeNegativeZero(minimumValue);
    }
    if (sampleIndex === sampleCount - 1) {
      return normalizeNegativeZero(maximumValue);
    }
    return normalizeNegativeZero(minimumValue + sampleIndex * step);
  });
}

function sanitizeGridSampleValue(rawValue: number): number | null {
  if (!Number.isFinite(rawValue) || Math.abs(rawValue) > IMPLICIT_PLOT_MAGNITUDE_CLIP) {
    return null;
  }
  return normalizeNegativeZero(rawValue);
}

/**
 * Samples two 2D implicit equations on an inclusive resolution x resolution grid
 * stored as z[yIndex][xIndex]. Non-finite values and magnitudes above
 * IMPLICIT_PLOT_MAGNITUDE_CLIP become null.
 */
export function sampleImplicitCurvesGrid(
  domain: ImplicitPlotDomain,
  evaluateEquationOne: EquationEvaluator2D,
  evaluateEquationTwo: EquationEvaluator2D,
  gridResolution: number = DEFAULT_IMPLICIT_GRID_RESOLUTION
): Result<ImplicitCurvesGridData, never> {
  const validatedXRange = validatePlotAxisRange(domain.xRange[0], domain.xRange[1], 'x');
  if (!validatedXRange.ok) {
    return validatedXRange;
  }

  const validatedYRange = validatePlotAxisRange(domain.yRange[0], domain.yRange[1], 'y');
  if (!validatedYRange.ok) {
    return validatedYRange;
  }

  if (!Number.isInteger(gridResolution) || gridResolution < 2) {
    throw new RangeError(`Expected integer gridResolution >= 2, got ${gridResolution}.`);
  }

  const xCoordinates = buildInclusiveAxisSamples(
    validatedXRange.value[0],
    validatedXRange.value[1],
    gridResolution
  );
  const yCoordinates = buildInclusiveAxisSamples(
    validatedYRange.value[0],
    validatedYRange.value[1],
    gridResolution
  );

  const equationOneValuesZ: (number | null)[][] = [];
  const equationTwoValuesZ: (number | null)[][] = [];
  let equationOneFiniteSampleCount = 0;
  let equationTwoFiniteSampleCount = 0;

  for (let yIndex = 0; yIndex < gridResolution; yIndex += 1) {
    const y = readVectorEntry(yCoordinates, yIndex);
    const equationOneRow: (number | null)[] = [];
    const equationTwoRow: (number | null)[] = [];

    for (let xIndex = 0; xIndex < gridResolution; xIndex += 1) {
      const x = readVectorEntry(xCoordinates, xIndex);
      const point: [number, number] = [x, y];

      const sampleOne = sanitizeGridSampleValue(evaluateEquationOne(point));
      if (sampleOne !== null) {
        equationOneFiniteSampleCount += 1;
      }
      equationOneRow.push(sampleOne);

      const sampleTwo = sanitizeGridSampleValue(evaluateEquationTwo(point));
      if (sampleTwo !== null) {
        equationTwoFiniteSampleCount += 1;
      }
      equationTwoRow.push(sampleTwo);
    }

    equationOneValuesZ.push(equationOneRow);
    equationTwoValuesZ.push(equationTwoRow);
  }

  return {
    ok: true,
    value: {
      xCoordinates,
      yCoordinates,
      equationOneValuesZ,
      equationTwoValuesZ,
      equationOneFiniteSampleCount,
      equationTwoFiniteSampleCount,
      domain: {
        xRange: validatedXRange.value,
        yRange: validatedYRange.value,
      },
    },
  };
}

export type TrajectoryAutoFitResult =
  | { ok: true; domain: ImplicitPlotDomain }
  | { ok: false };

/**
 * Computes auto-fit plot ranges around the seed and accepted updates using
 * per-axis margin max(0.5, 10% of span). Returns { ok: false } when empty or
 * when any coordinate or expanded interval overflows finite IEEE-754 bounds.
 */
export function computeTrajectoryAutoFitDomain(
  trajectoryPoints: readonly [number, number][]
): TrajectoryAutoFitResult {
  if (trajectoryPoints.length === 0) {
    return { ok: false };
  }

  let minimumX = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;

  for (const point of trajectoryPoints) {
    const [x, y] = point;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false };
    }
    if (x < minimumX) {
      minimumX = x;
    }
    if (x > maximumX) {
      maximumX = x;
    }
    if (y < minimumY) {
      minimumY = y;
    }
    if (y > maximumY) {
      maximumY = y;
    }
  }

  const spanX = maximumX - minimumX;
  const spanY = maximumY - minimumY;
  if (!Number.isFinite(spanX) || !Number.isFinite(spanY)) {
    return { ok: false };
  }

  const marginX = Math.max(AUTO_FIT_MINIMUM_MARGIN, AUTO_FIT_SPAN_MARGIN_RATIO * spanX);
  const marginY = Math.max(AUTO_FIT_MINIMUM_MARGIN, AUTO_FIT_SPAN_MARGIN_RATIO * spanY);

  const validatedXRange = validatePlotAxisRange(minimumX - marginX, maximumX + marginX, 'x');
  if (!validatedXRange.ok) {
    return { ok: false };
  }

  const validatedYRange = validatePlotAxisRange(minimumY - marginY, maximumY + marginY, 'y');
  if (!validatedYRange.ok) {
    return { ok: false };
  }

  return {
    ok: true,
    domain: {
      xRange: validatedXRange.value,
      yRange: validatedYRange.value,
    },
  };
}
