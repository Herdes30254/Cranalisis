import { useCallback, useMemo } from 'react';
import { AlertTriangle, Compass, Info } from 'lucide-react';
import {
  buildLinearGeometry2D,
  type LinearEquationGeometry2D,
  type PlotBounds2D,
} from '@cranalisis/backend/geometry/linearGeometry';
import { readMatrixRow, readVectorEntry } from '@cranalisis/backend/matrixAccess';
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

const DEFAULT_PLOT_BOUNDS_2D: PlotBounds2D = Object.freeze({
  xMin: -6,
  xMax: 6,
  yMin: -6,
  yMax: 6,
});

const MINIMUM_HALF_SPAN_2D = 3;
const DEFAULT_AXIS_LABELS_2D: readonly [string, string] = ['x₁', 'x₂'];

type ScatterTraceData = Extract<PlotlyData, { type?: 'scatter' }>;
type PlotlyCustomDataPayload = NonNullable<ScatterTraceData['customdata']>;

export interface TrajectoryPoint2D {
  iterationIndex: number;
  point: readonly [number, number];
}

export interface LinearEquationDiagnostic2D {
  equationIndex: number;
  equationNumber: number;
  classification: 'redundant' | 'incompatible';
  label: string;
  description: string;
}

export interface BuildCartesianPlane2DFigureParams {
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  bounds?: PlotBounds2D;
  solutionPoint?: readonly [number, number];
  trajectoryPoints?: readonly TrajectoryPoint2D[];
  activeStepIndex?: number;
  converged?: boolean;
  decimalDigits?: number;
  plotTheme?: PlotThemeTokens;
  uiRevision?: string | number;
  title?: string;
  axisLabels?: readonly [string, string];
}

export interface CartesianPlane2DFigure {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
  config: Partial<PlotlyConfig>;
  bounds: PlotBounds2D;
  geometries: LinearEquationGeometry2D[];
  diagnostics: LinearEquationDiagnostic2D[];
  validEquationCount: number;
  uiRevision: string | number;
}

export interface CartesianPlane2DProps
  extends Omit<BuildCartesianPlane2DFigureParams, 'plotTheme'> {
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

function isFinitePoint2D(
  point: readonly [number, number] | undefined
): point is readonly [number, number] {
  return point !== undefined && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function isValidPlotBounds2D(bounds: PlotBounds2D | undefined): bounds is PlotBounds2D {
  if (bounds === undefined) {
    return false;
  }
  return (
    Number.isFinite(bounds.xMin) &&
    Number.isFinite(bounds.xMax) &&
    Number.isFinite(bounds.yMin) &&
    Number.isFinite(bounds.yMax) &&
    bounds.xMin < bounds.xMax &&
    bounds.yMin < bounds.yMax &&
    Number.isFinite(bounds.xMax - bounds.xMin) &&
    Number.isFinite(bounds.yMax - bounds.yMin)
  );
}

function canEvaluateLinearSystem2D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): boolean {
  if (coefficientMatrixA.length === 0 || coefficientMatrixA.length !== rightHandSideVectorB.length) {
    return false;
  }
  for (let rowIndex = 0; rowIndex < coefficientMatrixA.length; rowIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, rowIndex);
    if (row.length < 2) {
      return false;
    }
    const coeffX = readVectorEntry(row, 0);
    const coeffY = readVectorEntry(row, 1);
    const rhsValue = readVectorEntry(rightHandSideVectorB, rowIndex);
    if (!Number.isFinite(coeffX) || !Number.isFinite(coeffY) || !Number.isFinite(rhsValue)) {
      return false;
    }
  }
  return true;
}

function computePairwiseIntersections2D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): [number, number][] {
  const intersections: [number, number][] = [];

  for (let firstIndex = 0; firstIndex < coefficientMatrixA.length; firstIndex += 1) {
    const firstRow = readMatrixRow(coefficientMatrixA, firstIndex);
    const a1 = readVectorEntry(firstRow, 0);
    const b1 = readVectorEntry(firstRow, 1);
    const c1 = readVectorEntry(rightHandSideVectorB, firstIndex);

    for (let secondIndex = firstIndex + 1; secondIndex < coefficientMatrixA.length; secondIndex += 1) {
      const secondRow = readMatrixRow(coefficientMatrixA, secondIndex);
      const a2 = readVectorEntry(secondRow, 0);
      const b2 = readVectorEntry(secondRow, 1);
      const c2 = readVectorEntry(rightHandSideVectorB, secondIndex);

      const determinant = a1 * b2 - a2 * b1;
      if (isApproximatelyZero(determinant)) {
        continue;
      }

      const intersectionX = (c1 * b2 - c2 * b1) / determinant;
      const intersectionY = (a1 * c2 - a2 * c1) / determinant;
      if (Number.isFinite(intersectionX) && Number.isFinite(intersectionY)) {
        intersections.push([intersectionX, intersectionY]);
      }
    }
  }

  return intersections;
}

function collectSystemReferencePoints2D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): [number, number][] {
  const intersections = computePairwiseIntersections2D(coefficientMatrixA, rightHandSideVectorB);
  if (intersections.length > 0) {
    return intersections;
  }

  const interceptPoints: [number, number][] = [];
  for (let rowIndex = 0; rowIndex < coefficientMatrixA.length; rowIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, rowIndex);
    const coeffX = readVectorEntry(row, 0);
    const coeffY = readVectorEntry(row, 1);
    const rhsValue = readVectorEntry(rightHandSideVectorB, rowIndex);

    if (!isApproximatelyZero(coeffX)) {
      const xIntercept = rhsValue / coeffX;
      if (Number.isFinite(xIntercept)) {
        interceptPoints.push([xIntercept, 0]);
      }
    }
    if (!isApproximatelyZero(coeffY)) {
      const yIntercept = rhsValue / coeffY;
      if (Number.isFinite(yIntercept)) {
        interceptPoints.push([0, yIntercept]);
      }
    }
  }

  return interceptPoints;
}

export function resolvePlotBounds2D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  explicitBounds?: PlotBounds2D,
  solutionPoint?: readonly [number, number],
  trajectoryPoints?: readonly TrajectoryPoint2D[]
): PlotBounds2D {
  if (isValidPlotBounds2D(explicitBounds)) {
    return explicitBounds;
  }

  const anchorPoints: [number, number][] = [];

  if (isFinitePoint2D(solutionPoint)) {
    anchorPoints.push([solutionPoint[0], solutionPoint[1]]);
  }

  if (trajectoryPoints !== undefined) {
    for (const item of trajectoryPoints) {
      if (isFinitePoint2D(item.point)) {
        anchorPoints.push([item.point[0], item.point[1]]);
      }
    }
  }

  if (anchorPoints.length === 0 && canEvaluateLinearSystem2D(coefficientMatrixA, rightHandSideVectorB)) {
    anchorPoints.push(...collectSystemReferencePoints2D(coefficientMatrixA, rightHandSideVectorB));
  }

  if (anchorPoints.length === 0) {
    return { ...DEFAULT_PLOT_BOUNDS_2D };
  }

  const firstAnchor = anchorPoints[0];
  if (firstAnchor === undefined) {
    return { ...DEFAULT_PLOT_BOUNDS_2D };
  }

  let minX = firstAnchor[0];
  let maxX = firstAnchor[0];
  let minY = firstAnchor[1];
  let maxY = firstAnchor[1];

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
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const largestAnchorMagnitude = Math.max(
    Math.abs(minX),
    Math.abs(maxX),
    Math.abs(minY),
    Math.abs(maxY)
  );
  const largestSpan = Math.max(spanX, spanY);
  const margin =
    largestSpan > 0
      ? Math.max(2, largestSpan * 0.25)
      : Math.max(MINIMUM_HALF_SPAN_2D, largestAnchorMagnitude * 0.25);

  const halfSpan = Math.max(MINIMUM_HALF_SPAN_2D, largestSpan / 2 + margin);

  const computedBounds: PlotBounds2D = {
    xMin: centerX - halfSpan,
    xMax: centerX + halfSpan,
    yMin: centerY - halfSpan,
    yMax: centerY + halfSpan,
  };

  return isValidPlotBounds2D(computedBounds) ? computedBounds : { ...DEFAULT_PLOT_BOUNDS_2D };
}

function buildStableUiRevision2D(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector,
  explicitBounds?: PlotBounds2D
): string {
  const matrixKey = coefficientMatrixA.map((row) => row.join(',')).join(';');
  const rhsKey = rightHandSideVectorB.join(',');
  const boundsKey = isValidPlotBounds2D(explicitBounds)
    ? `${explicitBounds.xMin},${explicitBounds.xMax},${explicitBounds.yMin},${explicitBounds.yMax}`
    : 'auto';
  return `cartesian-2d:${matrixKey}|${rhsKey}|${boundsKey}`;
}

function buildEquationDiagnostic2D(
  equationIndex: number,
  classification: 'redundant' | 'incompatible',
  rightHandSideValue: number,
  decimalDigits: number
): LinearEquationDiagnostic2D {
  const equationNumber = equationIndex + 1;
  if (classification === 'redundant') {
    return {
      equationIndex,
      equationNumber,
      classification,
      label: `Ecuación ${equationNumber}: redundante`,
      description: `La fila ${equationNumber} tiene coeficientes nulos con término independiente cero (0 = 0); no impone una restricción en el plano y se omite del gráfico.`,
    };
  }

  const formattedRhs = formatNumber(rightHandSideValue, decimalDigits).text;
  return {
    equationIndex,
    equationNumber,
    classification,
    label: `Ecuación ${equationNumber}: incompatible`,
    description: `La fila ${equationNumber} tiene coeficientes nulos con término independiente distinto de cero (0 = ${formattedRhs}); el sistema es incompatible y esta fila se omite del gráfico.`,
  };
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

export function buildCartesianPlane2DFigure({
  coefficientMatrixA,
  rightHandSideVectorB,
  bounds,
  solutionPoint,
  trajectoryPoints,
  activeStepIndex,
  converged = false,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme = LIGHT_PLOT_THEME_FALLBACK,
  uiRevision,
  title,
  axisLabels = DEFAULT_AXIS_LABELS_2D,
}: BuildCartesianPlane2DFigureParams): CartesianPlane2DFigure {
  const [xAxisLabel, yAxisLabel] = axisLabels;
  const resolvedBounds = resolvePlotBounds2D(
    coefficientMatrixA,
    rightHandSideVectorB,
    bounds,
    solutionPoint,
    trajectoryPoints
  );
  const resolvedUiRevision =
    uiRevision ?? buildStableUiRevision2D(coefficientMatrixA, rightHandSideVectorB, bounds);

  const geometries = canEvaluateLinearSystem2D(coefficientMatrixA, rightHandSideVectorB)
    ? buildLinearGeometry2D(coefficientMatrixA, rightHandSideVectorB, resolvedBounds)
    : [];

  const data: PlotlyData[] = [];
  const diagnostics: LinearEquationDiagnostic2D[] = [];
  let validEquationCount = 0;

  for (const geometry of geometries) {
    if (geometry.classification !== 'valid') {
      const rhsValue = readVectorEntry(rightHandSideVectorB, geometry.equationIndex);
      diagnostics.push(
        buildEquationDiagnostic2D(
          geometry.equationIndex,
          geometry.classification,
          rhsValue,
          decimalDigits
        )
      );
      continue;
    }

    validEquationCount += 1;
    const equationNumber = geometry.equationIndex + 1;
    const traceName = `Ecuación ${equationNumber}`;
    const seriesColor = getPlotSeriesColor(plotTheme, geometry.equationIndex);

    const hoverTexts = geometry.pointsX.map((xValue, endpointIndex) => {
      const yValue = geometry.pointsY[endpointIndex] ?? 0;
      const orientationNote =
        geometry.orientation === 'vertical'
          ? ` (recta vertical ${xAxisLabel} = ${formatNumber(geometry.constantX, decimalDigits).text})`
          : '';
      return `${traceName}${orientationNote}<br>${xAxisLabel} = ${formatNumber(xValue, decimalDigits).text}<br>${yAxisLabel} = ${formatNumber(yValue, decimalDigits).text}`;
    });

    data.push({
      type: 'scatter',
      mode: 'lines',
      name: traceName,
      x: [geometry.pointsX[0], geometry.pointsX[1]],
      y: [geometry.pointsY[0], geometry.pointsY[1]],
      text: hoverTexts,
      hovertemplate: '%{text}<extra></extra>',
      line: {
        color: seriesColor,
        width: 2.5,
      },
    });
  }

  const validTrajectoryPoints: { stepIndex: number; item: TrajectoryPoint2D }[] = [];
  if (trajectoryPoints !== undefined) {
    for (let stepIndex = 0; stepIndex < trajectoryPoints.length; stepIndex += 1) {
      const entry = trajectoryPoints[stepIndex];
      if (entry !== undefined && isFinitePoint2D(entry.point)) {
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
      const trajectoryTexts: string[] = [];
      const trajectoryCustomData: PlotStepCustomData[] = [];

      for (const entry of visibleEntries) {
        const [xValue, yValue] = entry.item.point;
        const formattedX = formatNumber(xValue, decimalDigits).text;
        const formattedY = formatNumber(yValue, decimalDigits).text;
        const stepHeader =
          entry.item.iterationIndex === 0
            ? 'Semilla inicial (k = 0)'
            : `Iteración k = ${entry.item.iterationIndex}`;

        trajectoryX.push(xValue);
        trajectoryY.push(yValue);
        trajectoryTexts.push(
          `${stepHeader}<br>${xAxisLabel} = ${formattedX}<br>${yAxisLabel} = ${formattedY}`
        );
        trajectoryCustomData.push({
          kind: 'step',
          stepIndex: entry.stepIndex,
          iterationIndex: entry.item.iterationIndex,
        });
      }

      data.push({
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Trayectoria',
        x: trajectoryX,
        y: trajectoryY,
        text: trajectoryTexts,
        customdata: asPlotlyCustomData(trajectoryCustomData),
        hovertemplate: '%{text}<extra></extra>',
        line: {
          color: plotTheme.modifiedHex,
          width: 2,
          dash: 'dot',
        },
        marker: {
          symbol: 'circle',
          size: 7,
          color: plotTheme.modifiedHex,
          line: {
            color: plotTheme.cardHex,
            width: 1.5,
          },
        },
      });

      const activeEntry = visibleEntries[visibleEntries.length - 1];
      if (activeEntry !== undefined) {
        const isFinalStep = clampedStepIndex === totalTrajectoryLength - 1;
        const showConvergenceStar = converged && isFinalStep;
        const [activeX, activeY] = activeEntry.item.point;
        const formattedActiveX = formatNumber(activeX, decimalDigits).text;
        const formattedActiveY = formatNumber(activeY, decimalDigits).text;
        const activeLabel = showConvergenceStar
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
          type: 'scatter',
          mode: 'markers',
          name: showConvergenceStar ? 'Convergencia' : `Paso activo (k = ${activeEntry.item.iterationIndex})`,
          x: [activeX],
          y: [activeY],
          text: [
            `${activeLabel}<br>${xAxisLabel} = ${formattedActiveX}<br>${yAxisLabel} = ${formattedActiveY}`,
          ],
          customdata: asPlotlyCustomData([activeCustomData]),
          hovertemplate: '%{text}<extra></extra>',
          marker: {
            symbol: showConvergenceStar ? 'star' : 'circle',
            size: showConvergenceStar ? 15 : 11,
            color: showConvergenceStar ? plotTheme.convergedHex : plotTheme.pivotHex,
            line: {
              color: plotTheme.cardHex,
              width: 1.5,
            },
          },
        });
      }
    }
  }

  if (isFinitePoint2D(solutionPoint)) {
    const formattedX = formatNumber(solutionPoint[0], decimalDigits).text;
    const formattedY = formatNumber(solutionPoint[1], decimalDigits).text;

    data.push({
      type: 'scatter',
      mode: 'markers',
      name: 'Solución',
      x: [solutionPoint[0]],
      y: [solutionPoint[1]],
      text: [
        `Solución del sistema<br>${xAxisLabel} = ${formattedX}<br>${yAxisLabel} = ${formattedY}`,
      ],
      hovertemplate: '%{text}<extra></extra>',
      marker: {
        symbol: 'star',
        size: 15,
        color: plotTheme.convergedHex,
        line: {
          color: plotTheme.cardHex,
          width: 1.5,
        },
      },
    });
  }

  const baseLayout = buildBasePlotlyLayout(plotTheme, {
    title,
    uiRevision: resolvedUiRevision,
    showLegend: true,
  });
  const baseAxis = buildBaseAxisLayout(plotTheme);

  const layout: Partial<PlotlyLayout> = {
    ...baseLayout,
    dragmode: 'pan',
    xaxis: {
      ...baseAxis,
      title: {
        text: xAxisLabel,
        font: {
          color: plotTheme.foregroundHex,
          size: 12,
        },
      },
      zeroline: true,
      range: [resolvedBounds.xMin, resolvedBounds.xMax],
    },
    yaxis: {
      ...baseAxis,
      title: {
        text: yAxisLabel,
        font: {
          color: plotTheme.foregroundHex,
          size: 12,
        },
      },
      zeroline: true,
      scaleanchor: 'x',
      scaleratio: 1,
      range: [resolvedBounds.yMin, resolvedBounds.yMax],
    },
  };

  const config: Partial<PlotlyConfig> = {
    ...DEFAULT_PLOTLY_CONFIG,
    scrollZoom: true,
    doubleClick: 'reset',
  };

  return {
    data,
    layout,
    config,
    bounds: resolvedBounds,
    geometries,
    diagnostics,
    validEquationCount,
    uiRevision: resolvedUiRevision,
  };
}

export function CartesianPlane2D({
  coefficientMatrixA,
  rightHandSideVectorB,
  bounds,
  solutionPoint,
  trajectoryPoints,
  activeStepIndex,
  converged = false,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  theme,
  plotTheme: plotThemeOverride,
  uiRevision,
  title = 'Plano cartesiano 2D',
  caption = 'Rectas del sistema lineal en proporción geométrica 1:1.',
  axisLabels = DEFAULT_AXIS_LABELS_2D,
  onSelectStep,
  className,
  minHeightClassName = 'min-h-[380px]',
}: CartesianPlane2DProps) {
  const detectedPlotTheme = usePlotTheme(theme);
  const activePlotTheme = plotThemeOverride ?? detectedPlotTheme;

  const figure = useMemo(
    () =>
      buildCartesianPlane2DFigure({
        coefficientMatrixA,
        rightHandSideVectorB,
        bounds,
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
      <Badge variant="outline">Escala 1:1</Badge>
      {incompatibleDiagnostics.map((item) => (
        <Badge key={`incompatible-badge-${item.equationIndex}`} variant="destructive">
          F{item.equationNumber} incompatible
        </Badge>
      ))}
      {redundantDiagnostics.map((item) => (
        <Badge key={`redundant-badge-${item.equationIndex}`} variant="secondary">
          F{item.equationNumber} redundante
        </Badge>
      ))}
    </div>
  );

  const footerNote = hasInteractiveTrajectory
    ? 'Arrastre para desplazar, use la rueda o pellizque para acercar, haga doble clic para restablecer los ejes y seleccione cualquier marcador de la trayectoria para inspeccionar su iteración.'
    : 'Arrastre para desplazar, use la rueda o pellizque para acercar y haga doble clic para restablecer los ejes.';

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
              ? 'Fila incompatible omitida del gráfico'
              : 'Filas incompatibles omitidas del gráfico'}
          </AlertTitle>
          <AlertDescription>
            <div className="flex flex-col gap-1">
              {incompatibleDiagnostics.map((item) => (
                <p key={`incompatible-desc-${item.equationIndex}`}>{item.description}</p>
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
              ? 'Fila redundante omitida del gráfico'
              : 'Filas redundantes omitidas del gráfico'}
          </AlertTitle>
          <AlertDescription>
            <div className="flex flex-col gap-1">
              {redundantDiagnostics.map((item) => (
                <p key={`redundant-desc-${item.equationIndex}`}>{item.description}</p>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {figure.data.length === 0 ? (
        <Empty className="border border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Compass />
            </EmptyMedia>
            <EmptyTitle>Sin rectas representables en el plano 2D</EmptyTitle>
            <EmptyDescription>
              Todas las ecuaciones del sistema son nulas o degeneradas; corrija al menos una fila
              para visualizar rectas en el plano cartesiano.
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
