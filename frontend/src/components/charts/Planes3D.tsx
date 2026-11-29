import { useCallback, useMemo } from 'react';
import { AlertTriangle, Box, Info } from 'lucide-react';
import {
  buildLinearGeometry3D,
  type LinearEquationGeometry3D,
  type PlotBounds3D,
  type SolvedPlaneAxis,
} from '@cranalisis/backend/geometry/linearGeometry';
import { readMatrixEntry, readMatrixRow, readVectorEntry } from '@cranalisis/backend/matrixAccess';
import { isApproximatelyZero } from '@cranalisis/backend/numeric';
import type { Matrix, Vector } from '@cranalisis/backend/types';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from '@/format/formatNumber';
import {
  LIGHT_PLOT_THEME_FALLBACK,
  usePlotTheme,
  type PlotThemeTokens,
} from '@/hooks/usePlotTheme';
import type { ThemeMode } from '@/hooks/useTheme';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Plot,
  type PlotClickEvent,
  type PlotlyConfig,
  type PlotlyData,
  type PlotlyLayout,
} from './Plot';
import {
  ChartSurface,
  DEFAULT_PLOTLY_CONFIG,
  buildBaseAxisLayout,
  buildBasePlotlyLayout,
  getPlotSeriesColor,
  isPlotStepCustomData,
  type PlotStepCustomData,
} from './plotShared';

const DEFAULT_PLOT_BOUNDS_3D: PlotBounds3D = Object.freeze({
  xMin: -6,
  xMax: 6,
  yMin: -6,
  yMax: 6,
  zMin: -6,
  zMax: 6,
});

const DEFAULT_PLANE_GRID_RESOLUTION = 12;
const DEFAULT_SURFACE_OPACITY = 0.55;
const MINIMUM_HALF_SPAN_3D = 3;
const DEFAULT_AXIS_LABELS_3D: readonly [string, string, string] = ['x₁', 'x₂', 'x₃'];

type Plot3DTraceData = Extract<PlotlyData, { type?: 'scatter3d' }>;
type PlotlyCustomDataPayload = NonNullable<Plot3DTraceData['customdata']>;
type PlotlySurfaceTextPayload = NonNullable<Plot3DTraceData['text']>;
type SceneWithUiRevision = NonNullable<PlotlyLayout['scene']> & {
  uirevision?: string | number;
};

export interface TrajectoryPoint3D {
  iterationIndex: number;
  point: readonly [number, number, number];
}

export interface LinearEquationDiagnostic3D {
  equationIndex: number;
  equationNumber: number;
  classification: 'redundant' | 'incompatible';
  label: string;
  description: string;
}

export interface BuildPlanes3DFigureParams {
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  bounds?: PlotBounds3D;
  gridResolution?: number;
  solutionPoint?: readonly [number, number, number];
  trajectoryPoints?: readonly TrajectoryPoint3D[];
  activeStepIndex?: number;
  converged?: boolean;
  decimalDigits?: number;
  plotTheme?: PlotThemeTokens;
  uiRevision?: string | number;
  title?: string;
  axisLabels?: readonly [string, string, string];
}

export interface Planes3DFigure {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
  config: Partial<PlotlyConfig>;
  bounds: PlotBounds3D;
  geometries: LinearEquationGeometry3D[];
  diagnostics: LinearEquationDiagnostic3D[];
  validPlaneCount: number;
  uiRevision: string | number;
}

export interface Planes3DProps extends Omit<BuildPlanes3DFigureParams, 'plotTheme'> {
  theme: ThemeMode;
  plotTheme?: PlotThemeTokens;
  onSelectStep?: (stepIndex: number) => void;
  caption?: string;
  className?: string;
  minHeightClassName?: string;
}

function asPlotlyCustomData(items: readonly PlotStepCustomData[]): PlotlyCustomDataPayload {
  return items as unknown as PlotlyCustomDataPayload;
}

function asSurfaceTextGrid(grid: readonly (readonly string[])[]): PlotlySurfaceTextPayload {
  return grid as unknown as PlotlySurfaceTextPayload;
}

function isFinitePoint3D(
  point: readonly [number, number, number] | undefined
): point is readonly [number, number, number] {
  return (
    point !== undefined &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    Number.isFinite(point[2])
  );
}

function isValidPlotBounds3D(bounds: PlotBounds3D | undefined): bounds is PlotBounds3D {
  if (bounds === undefined) {
    return false;
  }
  return (
    Number.isFinite(bounds.xMin) &&
    Number.isFinite(bounds.xMax) &&
    Number.isFinite(bounds.yMin) &&
    Number.isFinite(bounds.yMax) &&
    Number.isFinite(bounds.zMin) &&
    Number.isFinite(bounds.zMax) &&
    bounds.xMin < bounds.xMax &&
    bounds.yMin < bounds.yMax &&
    bounds.zMin < bounds.zMax &&
    Number.isFinite(bounds.xMax - bounds.xMin) &&
    Number.isFinite(bounds.yMax - bounds.yMin) &&
    Number.isFinite(bounds.zMax - bounds.zMin)
  );
}

function canEvaluateLinearSystem3D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): boolean {
  if (coefficientMatrixA.length === 0 || coefficientMatrixA.length !== rightHandSideVectorB.length) {
    return false;
  }
  for (let rowIndex = 0; rowIndex < coefficientMatrixA.length; rowIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, rowIndex);
    if (row.length < 3) {
      return false;
    }
    const coeffX = readVectorEntry(row, 0);
    const coeffY = readVectorEntry(row, 1);
    const coeffZ = readVectorEntry(row, 2);
    const rhsValue = readVectorEntry(rightHandSideVectorB, rowIndex);
    if (
      !Number.isFinite(coeffX) ||
      !Number.isFinite(coeffY) ||
      !Number.isFinite(coeffZ) ||
      !Number.isFinite(rhsValue)
    ) {
      return false;
    }
  }
  return true;
}

function computeDeterminant3x3(
  a00: number,
  a01: number,
  a02: number,
  a10: number,
  a11: number,
  a12: number,
  a20: number,
  a21: number,
  a22: number
): number {
  return (
    a00 * (a11 * a22 - a12 * a21) -
    a01 * (a10 * a22 - a12 * a20) +
    a02 * (a10 * a21 - a11 * a20)
  );
}

function computeUniqueIntersection3D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): [number, number, number] | null {
  if (coefficientMatrixA.length < 3) {
    return null;
  }

  const r0 = readMatrixRow(coefficientMatrixA, 0);
  const r1 = readMatrixRow(coefficientMatrixA, 1);
  const r2 = readMatrixRow(coefficientMatrixA, 2);

  const a00 = readVectorEntry(r0, 0);
  const a01 = readVectorEntry(r0, 1);
  const a02 = readVectorEntry(r0, 2);
  const a10 = readVectorEntry(r1, 0);
  const a11 = readVectorEntry(r1, 1);
  const a12 = readVectorEntry(r1, 2);
  const a20 = readVectorEntry(r2, 0);
  const a21 = readVectorEntry(r2, 1);
  const a22 = readVectorEntry(r2, 2);

  const b0 = readVectorEntry(rightHandSideVectorB, 0);
  const b1 = readVectorEntry(rightHandSideVectorB, 1);
  const b2 = readVectorEntry(rightHandSideVectorB, 2);

  const determinant = computeDeterminant3x3(a00, a01, a02, a10, a11, a12, a20, a21, a22);
  if (!Number.isFinite(determinant) || isApproximatelyZero(determinant)) {
    return null;
  }

  const detX = computeDeterminant3x3(b0, a01, a02, b1, a11, a12, b2, a21, a22);
  const detY = computeDeterminant3x3(a00, b0, a02, a10, b1, a12, a20, b2, a22);
  const detZ = computeDeterminant3x3(a00, a01, b0, a10, a11, b1, a20, a21, b2);

  const x = detX / determinant;
  const y = detY / determinant;
  const z = detZ / determinant;

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return null;
  }

  return [x, y, z];
}

export function resolvePlotBounds3D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  explicitBounds?: PlotBounds3D,
  solutionPoint?: readonly [number, number, number],
  trajectoryPoints?: readonly TrajectoryPoint3D[]
): PlotBounds3D {
  if (isValidPlotBounds3D(explicitBounds)) {
    return explicitBounds;
  }

  const anchorPoints: [number, number, number][] = [];

  if (isFinitePoint3D(solutionPoint)) {
    anchorPoints.push([solutionPoint[0], solutionPoint[1], solutionPoint[2]]);
  }

  if (trajectoryPoints !== undefined) {
    for (const item of trajectoryPoints) {
      if (isFinitePoint3D(item.point)) {
        anchorPoints.push([item.point[0], item.point[1], item.point[2]]);
      }
    }
  }

  if (anchorPoints.length === 0 && canEvaluateLinearSystem3D(coefficientMatrixA, rightHandSideVectorB)) {
    const intersection = computeUniqueIntersection3D(coefficientMatrixA, rightHandSideVectorB);
    if (intersection !== null) {
      anchorPoints.push(intersection);
    }
  }

  if (anchorPoints.length === 0) {
    return { ...DEFAULT_PLOT_BOUNDS_3D };
  }

  const firstAnchor = anchorPoints[0];
  if (firstAnchor === undefined) {
    return { ...DEFAULT_PLOT_BOUNDS_3D };
  }

  let minX = firstAnchor[0];
  let maxX = firstAnchor[0];
  let minY = firstAnchor[1];
  let maxY = firstAnchor[1];
  let minZ = firstAnchor[2];
  let maxZ = firstAnchor[2];

  for (let index = 1; index < anchorPoints.length; index += 1) {
    const anchor = anchorPoints[index];
    if (anchor === undefined) {
      continue;
    }
    if (anchor[0] < minX) {
      minX = anchor[0];
    }
    if (anchor[0] > maxX) {
      maxX = anchor[0];
    }
    if (anchor[1] < minY) {
      minY = anchor[1];
    }
    if (anchor[1] > maxY) {
      maxY = anchor[1];
    }
    if (anchor[2] < minZ) {
      minZ = anchor[2];
    }
    if (anchor[2] > maxZ) {
      maxZ = anchor[2];
    }
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const spanZ = maxZ - minZ;
  const largestMagnitude = Math.max(
    Math.abs(minX),
    Math.abs(maxX),
    Math.abs(minY),
    Math.abs(maxY),
    Math.abs(minZ),
    Math.abs(maxZ)
  );
  const defaultSinglePointHalfSpan = Math.max(MINIMUM_HALF_SPAN_3D, largestMagnitude * 0.25);

  const padAxis = (minValue: number, maxValue: number, span: number): [number, number] => {
    const margin = span > 0 ? Math.max(2, span * 0.25) : defaultSinglePointHalfSpan;
    return [minValue - margin, maxValue + margin];
  };

  const [xMin, xMax] = padAxis(minX, maxX, spanX);
  const [yMin, yMax] = padAxis(minY, maxY, spanY);
  const [zMin, zMax] = padAxis(minZ, maxZ, spanZ);

  const computedBounds: PlotBounds3D = { xMin, xMax, yMin, yMax, zMin, zMax };
  return isValidPlotBounds3D(computedBounds) ? computedBounds : { ...DEFAULT_PLOT_BOUNDS_3D };
}

function buildStableUiRevision3D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  explicitBounds?: PlotBounds3D
): string {
  const matrixKey = coefficientMatrixA.map((row) => row.join(',')).join(';');
  const rhsKey = rightHandSideVectorB.join(',');
  const boundsKey = isValidPlotBounds3D(explicitBounds)
    ? `${explicitBounds.xMin},${explicitBounds.xMax},${explicitBounds.yMin},${explicitBounds.yMax},${explicitBounds.zMin},${explicitBounds.zMax}`
    : 'auto';
  return `planes-3d:${matrixKey}|${rhsKey}|${boundsKey}`;
}

function buildEquationDiagnostic3D(
  equationIndex: number,
  classification: 'redundant' | 'incompatible',
  rightHandSideValue: number,
  decimalDigits: number
): LinearEquationDiagnostic3D {
  const equationNumber = equationIndex + 1;
  if (classification === 'redundant') {
    return {
      equationIndex,
      equationNumber,
      classification,
      label: `Plano ${equationNumber}: redundante`,
      description: `La fila ${equationNumber} tiene coeficientes nulos con término independiente cero (0 = 0); no define un plano en el espacio y se omite del gráfico.`,
    };
  }

  const formattedRhs = formatNumber(rightHandSideValue, decimalDigits).text;
  return {
    equationIndex,
    equationNumber,
    classification,
    label: `Plano ${equationNumber}: incompatible`,
    description: `La fila ${equationNumber} tiene coeficientes nulos con término independiente distinto de cero (0 = ${formattedRhs}); el sistema es incompatible y esta fila se omite del gráfico.`,
  };
}

function resolveSolvedAxisLabel(
  solvedAxis: SolvedPlaneAxis,
  axisLabels: readonly [string, string, string]
): string {
  if (solvedAxis === 'x') {
    return axisLabels[0];
  }
  if (solvedAxis === 'y') {
    return axisLabels[1];
  }
  return axisLabels[2];
}

function buildSurfaceHoverTextGrid(
  traceName: string,
  solvedAxisLabel: string,
  axisLabels: readonly [string, string, string],
  surfaceX: Matrix,
  surfaceY: Matrix,
  surfaceZ: Matrix,
  decimalDigits: number
): string[][] {
  const [xAxisLabel, yAxisLabel, zAxisLabel] = axisLabels;
  const textRows: string[][] = [];

  for (let rowIndex = 0; rowIndex < surfaceX.length; rowIndex += 1) {
    const rowX = readMatrixRow(surfaceX, rowIndex);
    const textRow: string[] = [];
    for (let colIndex = 0; colIndex < rowX.length; colIndex += 1) {
      const xVal = readMatrixEntry(surfaceX, rowIndex, colIndex);
      const yVal = readMatrixEntry(surfaceY, rowIndex, colIndex);
      const zVal = readMatrixEntry(surfaceZ, rowIndex, colIndex);
      textRow.push(
        `${traceName} (despeje en ${solvedAxisLabel})<br>${xAxisLabel} = ${formatNumber(xVal, decimalDigits).text}<br>${yAxisLabel} = ${formatNumber(yVal, decimalDigits).text}<br>${zAxisLabel} = ${formatNumber(zVal, decimalDigits).text}`
      );
    }
    textRows.push(textRow);
  }

  return textRows;
}

function clampActiveStepIndex(activeStepIndex: number | undefined, trajectoryLength: number): number {
  if (trajectoryLength <= 0) {
    return -1;
  }
  if (activeStepIndex === undefined || !Number.isFinite(activeStepIndex)) {
    return trajectoryLength - 1;
  }
  const integerIndex = Math.trunc(activeStepIndex);
  if (integerIndex < 0) {
    return 0;
  }
  if (integerIndex >= trajectoryLength) {
    return trajectoryLength - 1;
  }
  return integerIndex;
}

export function buildPlanes3DFigure({
  coefficientMatrixA,
  rightHandSideVectorB,
  bounds,
  gridResolution = DEFAULT_PLANE_GRID_RESOLUTION,
  solutionPoint,
  trajectoryPoints,
  activeStepIndex,
  converged = false,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme = LIGHT_PLOT_THEME_FALLBACK,
  uiRevision,
  title,
  axisLabels = DEFAULT_AXIS_LABELS_3D,
}: BuildPlanes3DFigureParams): Planes3DFigure {
  const [xAxisLabel, yAxisLabel, zAxisLabel] = axisLabels;
  const resolvedBounds = resolvePlotBounds3D(
    coefficientMatrixA,
    rightHandSideVectorB,
    bounds,
    solutionPoint,
    trajectoryPoints
  );
  const resolvedUiRevision =
    uiRevision ?? buildStableUiRevision3D(coefficientMatrixA, rightHandSideVectorB, bounds);

  const geometries = canEvaluateLinearSystem3D(coefficientMatrixA, rightHandSideVectorB)
    ? buildLinearGeometry3D(
        coefficientMatrixA,
        rightHandSideVectorB,
        resolvedBounds,
        gridResolution
      )
    : [];

  const data: PlotlyData[] = [];
  const diagnostics: LinearEquationDiagnostic3D[] = [];
  let validPlaneCount = 0;

  for (const geometry of geometries) {
    if (geometry.classification !== 'valid') {
      const rhsValue = readVectorEntry(rightHandSideVectorB, geometry.equationIndex);
      diagnostics.push(
        buildEquationDiagnostic3D(
          geometry.equationIndex,
          geometry.classification,
          rhsValue,
          decimalDigits
        )
      );
      continue;
    }

    validPlaneCount += 1;
    const equationNumber = geometry.equationIndex + 1;
    const traceName = `Plano ${equationNumber}`;
    const seriesColor = getPlotSeriesColor(plotTheme, geometry.equationIndex);
    const solvedAxisLabel = resolveSolvedAxisLabel(geometry.solvedAxis, axisLabels);
    const hoverTextGrid = buildSurfaceHoverTextGrid(
      traceName,
      solvedAxisLabel,
      axisLabels,
      geometry.surfaceX,
      geometry.surfaceY,
      geometry.surfaceZ,
      decimalDigits
    );

    data.push({
      type: 'surface',
      name: traceName,
      x: geometry.surfaceX,
      y: geometry.surfaceY,
      z: geometry.surfaceZ,
      text: asSurfaceTextGrid(hoverTextGrid),
      hovertemplate: '%{text}<extra></extra>',
      showscale: false,
      showlegend: true,
      opacity: DEFAULT_SURFACE_OPACITY,
      colorscale: [
        [0, seriesColor],
        [1, seriesColor],
      ],
    });
  }

  const validTrajectoryPoints: { stepIndex: number; item: TrajectoryPoint3D }[] = [];
  if (trajectoryPoints !== undefined) {
    for (let stepIndex = 0; stepIndex < trajectoryPoints.length; stepIndex += 1) {
      const entry = trajectoryPoints[stepIndex];
      if (entry !== undefined && isFinitePoint3D(entry.point)) {
        validTrajectoryPoints.push({ stepIndex, item: entry });
      }
    }
  }

  if (validTrajectoryPoints.length > 0) {
    const totalTrajectoryLength = trajectoryPoints?.length ?? validTrajectoryPoints.length;
    const clampedStepIndex = clampActiveStepIndex(activeStepIndex, totalTrajectoryLength);
    const visibleEntries = validTrajectoryPoints.filter(
      (entry) => entry.stepIndex <= clampedStepIndex
    );

    if (visibleEntries.length > 0) {
      const trajectoryX: number[] = [];
      const trajectoryY: number[] = [];
      const trajectoryZ: number[] = [];
      const trajectoryTexts: string[] = [];
      const trajectoryCustomData: PlotStepCustomData[] = [];

      for (const entry of visibleEntries) {
        const [xValue, yValue, zValue] = entry.item.point;
        const formattedX = formatNumber(xValue, decimalDigits).text;
        const formattedY = formatNumber(yValue, decimalDigits).text;
        const formattedZ = formatNumber(zValue, decimalDigits).text;
        const stepHeader =
          entry.item.iterationIndex === 0
            ? 'Semilla inicial (k = 0)'
            : `Iteración k = ${entry.item.iterationIndex}`;

        trajectoryX.push(xValue);
        trajectoryY.push(yValue);
        trajectoryZ.push(zValue);
        trajectoryTexts.push(
          `${stepHeader}<br>${xAxisLabel} = ${formattedX}<br>${yAxisLabel} = ${formattedY}<br>${zAxisLabel} = ${formattedZ}`
        );
        trajectoryCustomData.push({
          kind: 'step',
          stepIndex: entry.stepIndex,
          iterationIndex: entry.item.iterationIndex,
        });
      }

      data.push({
        type: 'scatter3d',
        mode: 'lines+markers',
        name: 'Trayectoria',
        x: trajectoryX,
        y: trajectoryY,
        z: trajectoryZ,
        text: trajectoryTexts,
        customdata: asPlotlyCustomData(trajectoryCustomData),
        hovertemplate: '%{text}<extra></extra>',
        line: {
          color: plotTheme.modifiedHex,
          width: 4,
        },
        marker: {
          symbol: 'circle',
          size: 4,
          color: plotTheme.modifiedHex,
          line: {
            color: plotTheme.cardHex,
            width: 1,
          },
        },
      });

      const activeEntry = visibleEntries[visibleEntries.length - 1];
      if (activeEntry !== undefined) {
        const isFinalStep = clampedStepIndex === totalTrajectoryLength - 1;
        const isConvergedAtFinalStep = converged && isFinalStep;
        const [activeX, activeY, activeZ] = activeEntry.item.point;
        const formattedX = formatNumber(activeX, decimalDigits).text;
        const formattedY = formatNumber(activeY, decimalDigits).text;
        const formattedZ = formatNumber(activeZ, decimalDigits).text;
        const activeLabel = isConvergedAtFinalStep
          ? `Convergencia (k = ${activeEntry.item.iterationIndex})`
          : activeEntry.item.iterationIndex === 0
            ? 'Semilla activa (k = 0)'
            : `Paso activo (k = ${activeEntry.item.iterationIndex})`;

        const activeCustomData: PlotStepCustomData = {
          kind: 'step',
          stepIndex: activeEntry.stepIndex,
          iterationIndex: activeEntry.item.iterationIndex,
        };

        data.push({
          type: 'scatter3d',
          mode: 'markers',
          name: isConvergedAtFinalStep
            ? 'Convergencia'
            : `Paso activo (k = ${activeEntry.item.iterationIndex})`,
          x: [activeX],
          y: [activeY],
          z: [activeZ],
          text: [
            `${activeLabel}<br>${xAxisLabel} = ${formattedX}<br>${yAxisLabel} = ${formattedY}<br>${zAxisLabel} = ${formattedZ}`,
          ],
          customdata: asPlotlyCustomData([activeCustomData]),
          hovertemplate: '%{text}<extra></extra>',
          marker: {
            symbol: isConvergedAtFinalStep ? 'diamond' : 'circle',
            size: isConvergedAtFinalStep ? 7 : 6,
            color: isConvergedAtFinalStep ? plotTheme.convergedHex : plotTheme.pivotHex,
            line: {
              color: plotTheme.cardHex,
              width: 1.5,
            },
          },
        });
      }
    }
  }

  if (isFinitePoint3D(solutionPoint)) {
    const formattedX = formatNumber(solutionPoint[0], decimalDigits).text;
    const formattedY = formatNumber(solutionPoint[1], decimalDigits).text;
    const formattedZ = formatNumber(solutionPoint[2], decimalDigits).text;

    data.push({
      type: 'scatter3d',
      mode: 'markers',
      name: 'Solución',
      x: [solutionPoint[0]],
      y: [solutionPoint[1]],
      z: [solutionPoint[2]],
      text: [
        `Solución del sistema<br>${xAxisLabel} = ${formattedX}<br>${yAxisLabel} = ${formattedY}<br>${zAxisLabel} = ${formattedZ}`,
      ],
      hovertemplate: '%{text}<extra></extra>',
      marker: {
        symbol: 'diamond',
        size: 7,
        color: plotTheme.convergedHex,
        line: {
          color: plotTheme.cardHex,
          width: 1.5,
        },
      },
    });
  }

  const hasTitle = title !== undefined && title.trim().length > 0;
  const baseLayout = buildBasePlotlyLayout(plotTheme, {
    title,
    uiRevision: resolvedUiRevision,
    showLegend: true,
    margin: {
      t: hasTitle ? 44 : 16,
      r: 12,
      b: 56,
      l: 12,
    },
  });
  delete baseLayout.xaxis;
  delete baseLayout.yaxis;

  const baseAxis = buildBaseAxisLayout(plotTheme);
  const buildSceneAxis = (axisTitle: string, range: [number, number]) => ({
    gridcolor: baseAxis.gridcolor,
    zeroline: true,
    zerolinecolor: baseAxis.zerolinecolor,
    zerolinewidth: baseAxis.zerolinewidth,
    linecolor: baseAxis.linecolor,
    tickfont: baseAxis.tickfont,
    showbackground: true,
    backgroundcolor: plotTheme.cardHex,
    title: {
      text: axisTitle,
      font: {
        color: plotTheme.foregroundHex,
        size: 12,
      },
    },
    range,
  });

  const scene: SceneWithUiRevision = {
    uirevision: resolvedUiRevision,
    bgcolor: plotTheme.backgroundHex,
    aspectmode: 'cube',
    dragmode: 'orbit',
    xaxis: buildSceneAxis(xAxisLabel, [resolvedBounds.xMin, resolvedBounds.xMax]),
    yaxis: buildSceneAxis(yAxisLabel, [resolvedBounds.yMin, resolvedBounds.yMax]),
    zaxis: buildSceneAxis(zAxisLabel, [resolvedBounds.zMin, resolvedBounds.zMax]),
  };

  const layout: Partial<PlotlyLayout> = {
    ...baseLayout,
    scene,
  };

  const config: Partial<PlotlyConfig> = {
    ...DEFAULT_PLOTLY_CONFIG,
    scrollZoom: true,
  };

  return {
    data,
    layout,
    config,
    bounds: resolvedBounds,
    geometries,
    diagnostics,
    validPlaneCount,
    uiRevision: resolvedUiRevision,
  };
}

export function Planes3D({
  coefficientMatrixA,
  rightHandSideVectorB,
  bounds,
  gridResolution = DEFAULT_PLANE_GRID_RESOLUTION,
  solutionPoint,
  trajectoryPoints,
  activeStepIndex,
  converged = false,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  theme,
  plotTheme: plotThemeOverride,
  uiRevision,
  title = 'Planos en el espacio 3D',
  caption = 'Intersección geométrica de los planos del sistema lineal 3×3.',
  axisLabels = DEFAULT_AXIS_LABELS_3D,
  onSelectStep,
  className,
  minHeightClassName = 'min-h-[420px]',
}: Planes3DProps) {
  const detectedPlotTheme = usePlotTheme(theme);
  const activePlotTheme = plotThemeOverride ?? detectedPlotTheme;

  const figure = useMemo(
    () =>
      buildPlanes3DFigure({
        coefficientMatrixA,
        rightHandSideVectorB,
        bounds,
        gridResolution,
        solutionPoint,
        trajectoryPoints,
        activeStepIndex,
        converged,
        decimalDigits,
        plotTheme: activePlotTheme,
        uiRevision,
        axisLabels,
      }),
    [
      coefficientMatrixA,
      rightHandSideVectorB,
      bounds,
      gridResolution,
      solutionPoint,
      trajectoryPoints,
      activeStepIndex,
      converged,
      decimalDigits,
      activePlotTheme,
      uiRevision,
      axisLabels,
    ]
  );

  const handlePointClick = useCallback(
    (event: PlotClickEvent) => {
      if (onSelectStep === undefined) {
        return;
      }
      for (const clickedPoint of event.points) {
        if (isPlotStepCustomData(clickedPoint.customdata)) {
          onSelectStep(clickedPoint.customdata.stepIndex);
          return;
        }
      }
    },
    [onSelectStep]
  );

  const incompatibleDiagnostics = figure.diagnostics.filter(
    (item) => item.classification === 'incompatible'
  );
  const redundantDiagnostics = figure.diagnostics.filter(
    (item) => item.classification === 'redundant'
  );
  const hasInteractiveTrajectory =
    onSelectStep !== undefined && trajectoryPoints !== undefined && trajectoryPoints.length > 0;

  const headerBadges = (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant="outline">Escena 3D</Badge>
      {incompatibleDiagnostics.map((item) => (
        <Badge key={`incompatible-3d-badge-${item.equationIndex}`} variant="destructive">
          F{item.equationNumber} incompatible
        </Badge>
      ))}
      {redundantDiagnostics.map((item) => (
        <Badge key={`redundant-3d-badge-${item.equationIndex}`} variant="secondary">
          F{item.equationNumber} redundante
        </Badge>
      ))}
    </div>
  );

  const footerNote = hasInteractiveTrajectory
    ? 'Arrastre para rotar la escena 3D, use la rueda para acercar o alejar y haga clic en un marcador de la trayectoria para seleccionar esa iteración.'
    : 'Arrastre para rotar la escena 3D y use la rueda para acercar o alejar.';

  return (
    <ChartSurface
      title={title}
      caption={caption}
      headerSlot={headerBadges}
      footerNote={footerNote}
      className={className}
    >
      {incompatibleDiagnostics.length > 0 ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle className="line-clamp-none">
            {incompatibleDiagnostics.length === 1
              ? 'Fila incompatible omitida de la escena 3D'
              : 'Filas incompatibles omitidas de la escena 3D'}
          </AlertTitle>
          <AlertDescription>
            <div className="flex flex-col gap-1">
              {incompatibleDiagnostics.map((item) => (
                <p key={`incompatible-3d-desc-${item.equationIndex}`}>{item.description}</p>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {redundantDiagnostics.length > 0 ? (
        <Alert>
          <Info />
          <AlertTitle className="line-clamp-none">
            {redundantDiagnostics.length === 1
              ? 'Fila redundante omitida de la escena 3D'
              : 'Filas redundantes omitidas de la escena 3D'}
          </AlertTitle>
          <AlertDescription>
            <div className="flex flex-col gap-1">
              {redundantDiagnostics.map((item) => (
                <p key={`redundant-3d-desc-${item.equationIndex}`}>{item.description}</p>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {figure.data.length === 0 ? (
        <Empty className="border border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Box />
            </EmptyMedia>
            <EmptyTitle>Sin planos representables en el espacio 3D</EmptyTitle>
            <EmptyDescription>
              Todas las ecuaciones del sistema son nulas o degeneradas; corrija al menos una fila
              para visualizar los planos en tres dimensiones.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Plot
          data={figure.data}
          layout={figure.layout}
          config={figure.config}
          onPointClick={hasInteractiveTrajectory ? handlePointClick : undefined}
          minHeightClassName={minHeightClassName}
          ariaLabel={title}
        />
      )}
    </ChartSurface>
  );
}
