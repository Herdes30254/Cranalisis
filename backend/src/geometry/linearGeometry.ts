import { readMatrixRow, readVectorEntry } from '../matrixAccess';
import { isApproximatelyZero } from '../numeric';
import type { Matrix, Vector } from '../types';

export type LinearEquationClassification = 'valid' | 'redundant' | 'incompatible';

export interface PlotBounds2D {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface PlotBounds3D extends PlotBounds2D {
  zMin: number;
  zMax: number;
}

export type LinearEquationGeometry2D =
  | {
      equationIndex: number;
      classification: 'redundant' | 'incompatible';
    }
  | {
      equationIndex: number;
      classification: 'valid';
      orientation: 'vertical';
      constantX: number;
      pointsX: [number, number];
      pointsY: [number, number];
    }
  | {
      equationIndex: number;
      classification: 'valid';
      orientation: 'sloped';
      slope: number;
      interceptY: number;
      pointsX: [number, number];
      pointsY: [number, number];
    };

export type SolvedPlaneAxis = 'x' | 'y' | 'z';

export type LinearEquationGeometry3D =
  | {
      equationIndex: number;
      classification: 'redundant' | 'incompatible';
    }
  | {
      equationIndex: number;
      classification: 'valid';
      solvedAxis: SolvedPlaneAxis;
      surfaceX: Matrix;
      surfaceY: Matrix;
      surfaceZ: Matrix;
    };

export function classifyLinearEquationRow(
  rowCoefficients: Vector,
  rightHandSideValue: number
): LinearEquationClassification {
  let areAllCoefficientsZero = true;
  for (let columnIndex = 0; columnIndex < rowCoefficients.length; columnIndex += 1) {
    if (!isApproximatelyZero(readVectorEntry(rowCoefficients, columnIndex))) {
      areAllCoefficientsZero = false;
      break;
    }
  }

  if (!areAllCoefficientsZero) {
    return 'valid';
  }

  return isApproximatelyZero(rightHandSideValue) ? 'redundant' : 'incompatible';
}

function createLinearSpace(startValue: number, endValue: number, sampleCount: number): Vector {
  if (sampleCount <= 1) {
    return [startValue];
  }
  const stepSize = (endValue - startValue) / (sampleCount - 1);
  return Array.from({ length: sampleCount }, (_, sampleIndex) =>
    sampleIndex === sampleCount - 1 ? endValue : startValue + sampleIndex * stepSize
  );
}

export function buildLinearGeometry2D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  bounds: PlotBounds2D
): LinearEquationGeometry2D[] {
  const equationGeometries: LinearEquationGeometry2D[] = [];

  for (let equationIndex = 0; equationIndex < coefficientMatrixA.length; equationIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, equationIndex);
    const rightHandSideValue = readVectorEntry(rightHandSideVectorB, equationIndex);
    const classification = classifyLinearEquationRow(row, rightHandSideValue);

    if (classification !== 'valid') {
      equationGeometries.push({ equationIndex, classification });
      continue;
    }

    const coefficientX = readVectorEntry(row, 0);
    const coefficientY = readVectorEntry(row, 1);

    if (isApproximatelyZero(coefficientY)) {
      const constantX = rightHandSideValue / coefficientX;
      equationGeometries.push({
        equationIndex,
        classification: 'valid',
        orientation: 'vertical',
        constantX,
        pointsX: [constantX, constantX],
        pointsY: [bounds.yMin, bounds.yMax],
      });
      continue;
    }

    const slope = -coefficientX / coefficientY;
    const interceptY = rightHandSideValue / coefficientY;
    const yAtMinX = (rightHandSideValue - coefficientX * bounds.xMin) / coefficientY;
    const yAtMaxX = (rightHandSideValue - coefficientX * bounds.xMax) / coefficientY;

    equationGeometries.push({
      equationIndex,
      classification: 'valid',
      orientation: 'sloped',
      slope,
      interceptY,
      pointsX: [bounds.xMin, bounds.xMax],
      pointsY: [yAtMinX, yAtMaxX],
    });
  }

  return equationGeometries;
}

export function buildLinearGeometry3D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  bounds: PlotBounds3D,
  gridResolution = 12
): LinearEquationGeometry3D[] {
  const safeGridResolution = Math.max(2, Math.floor(gridResolution));
  const xSamples = createLinearSpace(bounds.xMin, bounds.xMax, safeGridResolution);
  const ySamples = createLinearSpace(bounds.yMin, bounds.yMax, safeGridResolution);
  const zSamples = createLinearSpace(bounds.zMin, bounds.zMax, safeGridResolution);

  const equationGeometries: LinearEquationGeometry3D[] = [];

  for (let equationIndex = 0; equationIndex < coefficientMatrixA.length; equationIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, equationIndex);
    const rightHandSideValue = readVectorEntry(rightHandSideVectorB, equationIndex);
    const classification = classifyLinearEquationRow(row, rightHandSideValue);

    if (classification !== 'valid') {
      equationGeometries.push({ equationIndex, classification });
      continue;
    }

    const coefficientX = readVectorEntry(row, 0);
    const coefficientY = readVectorEntry(row, 1);
    const coefficientZ = readVectorEntry(row, 2);

    const absX = Math.abs(coefficientX);
    const absY = Math.abs(coefficientY);
    const absZ = Math.abs(coefficientZ);

    let solvedAxis: SolvedPlaneAxis;
    if (absZ >= absY && absZ >= absX) {
      solvedAxis = 'z';
    } else if (absY >= absX) {
      solvedAxis = 'y';
    } else {
      solvedAxis = 'x';
    }

    const surfaceX: Matrix = [];
    const surfaceY: Matrix = [];
    const surfaceZ: Matrix = [];

    if (solvedAxis === 'z') {
      for (let rowSampleIndex = 0; rowSampleIndex < safeGridResolution; rowSampleIndex += 1) {
        const yValue = readVectorEntry(ySamples, rowSampleIndex);
        const rowX: Vector = [];
        const rowY: Vector = [];
        const rowZ: Vector = [];
        for (let colSampleIndex = 0; colSampleIndex < safeGridResolution; colSampleIndex += 1) {
          const xValue = readVectorEntry(xSamples, colSampleIndex);
          const zValue =
            (rightHandSideValue - coefficientX * xValue - coefficientY * yValue) / coefficientZ;
          rowX.push(xValue);
          rowY.push(yValue);
          rowZ.push(zValue);
        }
        surfaceX.push(rowX);
        surfaceY.push(rowY);
        surfaceZ.push(rowZ);
      }
    } else if (solvedAxis === 'y') {
      for (let rowSampleIndex = 0; rowSampleIndex < safeGridResolution; rowSampleIndex += 1) {
        const zValue = readVectorEntry(zSamples, rowSampleIndex);
        const rowX: Vector = [];
        const rowY: Vector = [];
        const rowZ: Vector = [];
        for (let colSampleIndex = 0; colSampleIndex < safeGridResolution; colSampleIndex += 1) {
          const xValue = readVectorEntry(xSamples, colSampleIndex);
          const yValue =
            (rightHandSideValue - coefficientX * xValue - coefficientZ * zValue) / coefficientY;
          rowX.push(xValue);
          rowY.push(yValue);
          rowZ.push(zValue);
        }
        surfaceX.push(rowX);
        surfaceY.push(rowY);
        surfaceZ.push(rowZ);
      }
    } else {
      for (let rowSampleIndex = 0; rowSampleIndex < safeGridResolution; rowSampleIndex += 1) {
        const zValue = readVectorEntry(zSamples, rowSampleIndex);
        const rowX: Vector = [];
        const rowY: Vector = [];
        const rowZ: Vector = [];
        for (let colSampleIndex = 0; colSampleIndex < safeGridResolution; colSampleIndex += 1) {
          const yValue = readVectorEntry(ySamples, colSampleIndex);
          const xValue =
            (rightHandSideValue - coefficientY * yValue - coefficientZ * zValue) / coefficientX;
          rowX.push(xValue);
          rowY.push(yValue);
          rowZ.push(zValue);
        }
        surfaceX.push(rowX);
        surfaceY.push(rowY);
        surfaceZ.push(rowZ);
      }
    }

    equationGeometries.push({
      equationIndex,
      classification: 'valid',
      solvedAxis,
      surfaceX,
      surfaceY,
      surfaceZ,
    });
  }

  return equationGeometries;
}
