import { useCallback, useMemo } from 'react';
import { Compass, Info } from 'lucide-react';
import type {
  ImplicitCurvesGridData,
  ImplicitPlotDomain,
} from '@cranalisis/backend/geometry/implicitGrid';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { DEFAULT_DECIMAL_DIGITS, formatPoint2D } from '@/format/formatNumber';
import type { PlotThemeTokens } from '@/hooks/usePlotTheme';
import {
  Plot,
  type PlotClickEvent,
  type PlotlyConfig,
  type PlotlyData,
  type PlotlyLayout,
} from './Plot';
import {
  ChartSurface,
  buildBasePlotlyLayout,
  getPlotSeriesColor,
  isPlotStepCustomData,
  type PlotStepCustomData,
} from './plotShared';

export const IMPLICIT_DISCONTINUITY_NOTE_ES =
  'Las curvas implícitas se muestrean en una grilla finita sin unir huecos. Si dos muestras finitas quedan a lados opuestos de una discontinuidad (por ejemplo, tan(x) cerca de π/2), el contorno puede mostrar un segmento aparente.';

export interface ImplicitTrajectoryPoint {
  iterationIndex: number;
  stepIndex: number;
  point: readonly [number, number];
}

export interface BuildImplicitCurvesFigureParams {
  grid: ImplicitCurvesGridData | null;
  xRange: readonly [number, number];
  yRange: readonly [number, number];
  domainRevision: string | number;
  trajectoryPoints?: readonly (ImplicitTrajectoryPoint | null | undefined)[];
  activeStepIndex?: number;
  converged?: boolean;
  decimalDigits?: number;
  plotTheme: PlotThemeTokens;
  equationOneLabel?: string;
  equationTwoLabel?: string;
  title?: string;
  showLegend?: boolean;
}

export interface ImplicitCurvesFigure {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
  config: Partial<PlotlyConfig>;
  hasData: boolean;
}

export type ImplicitCurvesClickResolution =
  | { kind: 'step'; stepIndex: number; iterationIndex: number }
  | { kind: 'seed'; point: [number, number] };

export interface ImplicitCurvesPlotProps extends BuildImplicitCurvesFigureParams {
  onSelectStep?: (stepIndex: number) => void;
  onSelectSeedPoint?: (point: [number, number]) => void;
  caption?: string;
  className?: string;
  minHeightClassName?: string;
}

const CLICKABLE_SURFACE_CURVE_NUMBERS = new Set<number>([0, 1, 2]);

function toPlotlyCustomData(
  entries: readonly PlotStepCustomData[]
): Array<string | number | Date | null> {
  return entries as unknown as Array<string | number | Date | null>;
}

function isPointWithinDomain(
  x: number,
  y: number,
  domain: ImplicitPlotDomain
): boolean {
  const minX = Math.min(domain.xRange[0], domain.xRange[1]);
  const maxX = Math.max(domain.xRange[0], domain.xRange[1]);
  const minY = Math.min(domain.yRange[0], domain.yRange[1]);
  const maxY = Math.max(domain.yRange[0], domain.yRange[1]);
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
}

/**
 * Resolves a Plotly click event on the Newton implicit-curves plane (context.md §3.5):
 * 1. Trajectory markers (`customdata.kind === 'step'`) always take priority and select the step.
 * 2. Otherwise, clicks on Layer 0 (heatmap) or Layers 1/2 (contours) with finite numeric
 *    coordinates inside the sampled domain confirm a new seed point `(x, y)`.
 */
export function resolveImplicitCurvesPlotClick(
  event: PlotClickEvent,
  sampledDomain: ImplicitPlotDomain
): ImplicitCurvesClickResolution | null {
  for (const clickedPoint of event.points) {
    if (isPlotStepCustomData(clickedPoint.customdata)) {
      return {
        kind: 'step',
        stepIndex: clickedPoint.customdata.stepIndex,
        iterationIndex: clickedPoint.customdata.iterationIndex,
      };
    }
  }

  for (const clickedPoint of event.points) {
    if (!CLICKABLE_SURFACE_CURVE_NUMBERS.has(clickedPoint.curveNumber)) {
      continue;
    }
    if (
      typeof clickedPoint.x !== 'number' ||
      typeof clickedPoint.y !== 'number' ||
      !Number.isFinite(clickedPoint.x) ||
      !Number.isFinite(clickedPoint.y)
    ) {
      continue;
    }
    if (isPointWithinDomain(clickedPoint.x, clickedPoint.y, sampledDomain)) {
      return {
        kind: 'seed',
        point: [clickedPoint.x, clickedPoint.y],
      };
    }
  }

  return null;
}

/**
 * Pure builder for the Newton–Raphson 2×2 implicit-curves Cartesian plane (context.md §3.5).
 * Layer order:
 * - Layer 0: transparent zero heatmap for plane click-to-seed capture
 * - Layer 1: level-0 contour for f₁(x, y) = 0 (`coloring: 'lines'`, `connectgaps: false`)
 * - Layer 2: level-0 contour for f₂(x, y) = 0 (`coloring: 'lines'`, `connectgaps: false`)
 * - Subsequent layers: trajectory up to `activeStepIndex`, step markers with metadata,
 *   and convergence star (`symbol: 'star'`) ONLY when `converged` at the final step.
 * `uirevision` depends strictly on `domainRevision` to preserve zoom/pan across step,
 * precision, and theme updates.
 */
export function buildImplicitCurvesFigure({
  grid,
  xRange,
  yRange,
  domainRevision,
  trajectoryPoints = [],
  activeStepIndex,
  converged = false,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme,
  equationOneLabel = 'f₁(x, y) = 0',
  equationTwoLabel = 'f₂(x, y) = 0',
  title = 'Curvas implícitas y trayectoria',
  showLegend = true,
}: BuildImplicitCurvesFigureParams): ImplicitCurvesFigure {
  const baseLayout = buildBasePlotlyLayout(plotTheme, {
    title,
    uiRevision: domainRevision,
    showLegend,
  });

  const layout: Partial<PlotlyLayout> = {
    ...baseLayout,
    dragmode: 'pan',
    xaxis: {
      ...baseLayout.xaxis,
      title: { text: 'x' },
      zeroline: true,
      range: [xRange[0], xRange[1]],
    },
    yaxis: {
      ...baseLayout.yaxis,
      title: { text: 'y' },
      scaleanchor: 'x',
      scaleratio: 1,
      zeroline: true,
      range: [yRange[0], yRange[1]],
    },
  };

  const config: Partial<PlotlyConfig> = {
    scrollZoom: true,
  };

  if (grid === null) {
    return {
      data: [],
      layout,
      config,
      hasData: false,
    };
  }

  const equationOneColor = getPlotSeriesColor(plotTheme, 0);
  const equationTwoColor = getPlotSeriesColor(plotTheme, 1);

  const zeroHeatmapZ: number[][] = Array.from(
    { length: grid.yCoordinates.length },
    () => new Array<number>(grid.xCoordinates.length).fill(0)
  );

  // Layer 0: transparent zero heatmap for plane click capture inside the sampled domain
  const clickCaptureHeatmapTrace: PlotlyData = {
    type: 'heatmap',
    name: 'Plano muestreado',
    x: grid.xCoordinates,
    y: grid.yCoordinates,
    z: zeroHeatmapZ,
    opacity: 0,
    showscale: false,
    hoverinfo: 'none',
    showlegend: false,
  };

  // Layer 1: level-0 contour for f₁(x, y) = 0
  const equationOneContourTrace: PlotlyData = {
    type: 'contour',
    name: equationOneLabel,
    x: grid.xCoordinates,
    y: grid.yCoordinates,
    z: grid.equationOneValuesZ,
    autocontour: false,
    contours: {
      start: 0,
      end: 0,
      size: 1,
      coloring: 'lines',
      showlabels: false,
    },
    line: {
      color: equationOneColor,
      width: 2.5,
    },
    colorscale: [
      [0, equationOneColor],
      [1, equationOneColor],
    ],
    connectgaps: false,
    showscale: false,
    showlegend: true,
    hovertemplate: `${equationOneLabel}<extra></extra>`,
  };

  // Layer 2: level-0 contour for f₂(x, y) = 0
  const equationTwoContourTrace: PlotlyData = {
    type: 'contour',
    name: equationTwoLabel,
    x: grid.xCoordinates,
    y: grid.yCoordinates,
    z: grid.equationTwoValuesZ,
    autocontour: false,
    contours: {
      start: 0,
      end: 0,
      size: 1,
      coloring: 'lines',
      showlabels: false,
    },
    line: {
      color: equationTwoColor,
      width: 2.5,
    },
    colorscale: [
      [0, equationTwoColor],
      [1, equationTwoColor],
    ],
    connectgaps: false,
    showscale: false,
    showlegend: true,
    hovertemplate: `${equationTwoLabel}<extra></extra>`,
  };

  const traces: PlotlyData[] = [
    clickCaptureHeatmapTrace,
    equationOneContourTrace,
    equationTwoContourTrace,
  ];

  const validTrajectory: ImplicitTrajectoryPoint[] = [];
  for (const rawItem of trajectoryPoints) {
    if (rawItem === null || rawItem === undefined) {
      continue;
    }
    const [x, y] = rawItem.point;
    if (
      !Number.isFinite(rawItem.iterationIndex) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      continue;
    }
    validTrajectory.push(rawItem);
  }

  if (validTrajectory.length > 0) {
    let selectedArrayIndex = validTrajectory.length - 1;
    if (activeStepIndex !== undefined) {
      const matchedIndex = validTrajectory.findIndex(
        (item) => item.stepIndex === activeStepIndex
      );
      if (matchedIndex >= 0) {
        selectedArrayIndex = matchedIndex;
      } else {
        selectedArrayIndex = Math.max(
          0,
          Math.min(validTrajectory.length - 1, Math.trunc(activeStepIndex))
        );
      }
    }

    const visibleTrajectory = validTrajectory.slice(0, selectedArrayIndex + 1);
    const activeTrajectoryPoint = visibleTrajectory[visibleTrajectory.length - 1];
    const isFinalStepSelected = selectedArrayIndex === validTrajectory.length - 1;
    const showConvergenceStar =
      converged && isFinalStepSelected && activeTrajectoryPoint !== undefined;

    const trajectoryX = visibleTrajectory.map((item) => item.point[0]);
    const trajectoryY = visibleTrajectory.map((item) => item.point[1]);
    const trajectoryCustomData: PlotStepCustomData[] = visibleTrajectory.map((item) => ({
      kind: 'step',
      stepIndex: item.stepIndex,
      iterationIndex: item.iterationIndex,
    }));
    const trajectoryHoverText = visibleTrajectory.map((item) => {
      const stepHeading =
        item.iterationIndex === 0
          ? 'Semilla inicial X⁽⁰⁾ (k = 0)'
          : `Iteración k = ${item.iterationIndex}`;
      return `${stepHeading}<br>(x; y) = ${formatPoint2D(item.point, decimalDigits).text}`;
    });
    const markerSymbols = visibleTrajectory.map((item) =>
      item.iterationIndex === 0 ? 'diamond' : 'circle'
    );
    const markerSizes = visibleTrajectory.map((item, visibleIndex) => {
      if (visibleIndex === visibleTrajectory.length - 1) {
        return 10;
      }
      return item.iterationIndex === 0 ? 9 : 7;
    });
    const markerColors = visibleTrajectory.map((item, visibleIndex) => {
      if (visibleIndex === visibleTrajectory.length - 1) {
        return plotTheme.pivotHex;
      }
      return item.iterationIndex === 0
        ? plotTheme.warningHex
        : plotTheme.foregroundHex;
    });

    // Layer 3: Newton trajectory path and step markers up to activeStepIndex
    traces.push({
      type: 'scatter',
      mode: 'lines+markers',
      name: 'Trayectoria Newton–Raphson',
      x: trajectoryX,
      y: trajectoryY,
      customdata: toPlotlyCustomData(trajectoryCustomData),
      hovertext: trajectoryHoverText,
      hovertemplate: '%{hovertext}<extra></extra>',
      line: {
        color: plotTheme.foregroundHex,
        width: 2,
      },
      marker: {
        symbol: markerSymbols,
        size: markerSizes,
        color: markerColors,
        line: {
          color: plotTheme.onHighlightHex,
          width: 1.5,
        },
      },
    });

    // Layer 4: convergence star strictly when converged at the final step
    if (showConvergenceStar) {
      const convergenceMetadata: PlotStepCustomData = {
        kind: 'step',
        stepIndex: activeTrajectoryPoint.stepIndex,
        iterationIndex: activeTrajectoryPoint.iterationIndex,
      };
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Raíz convergente',
        x: [activeTrajectoryPoint.point[0]],
        y: [activeTrajectoryPoint.point[1]],
        customdata: toPlotlyCustomData([convergenceMetadata]),
        hovertext: [
          `Raíz convergente (k = ${activeTrajectoryPoint.iterationIndex})<br>(x; y) = ${formatPoint2D(activeTrajectoryPoint.point, decimalDigits).text}`,
        ],
        hovertemplate: '%{hovertext}<extra></extra>',
        marker: {
          symbol: 'star',
          size: 16,
          color: plotTheme.convergedHex,
          line: {
            color: plotTheme.onHighlightHex,
            width: 1.5,
          },
        },
      });
    } else if (activeTrajectoryPoint !== undefined) {
      const activeStepMetadata: PlotStepCustomData = {
        kind: 'step',
        stepIndex: activeTrajectoryPoint.stepIndex,
        iterationIndex: activeTrajectoryPoint.iterationIndex,
      };
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: `Paso activo (k = ${activeTrajectoryPoint.iterationIndex})`,
        x: [activeTrajectoryPoint.point[0]],
        y: [activeTrajectoryPoint.point[1]],
        customdata: toPlotlyCustomData([activeStepMetadata]),
        hovertext: [
          `Paso activo (k = ${activeTrajectoryPoint.iterationIndex})<br>(x; y) = ${formatPoint2D(activeTrajectoryPoint.point, decimalDigits).text}`,
        ],
        hovertemplate: '%{hovertext}<extra></extra>',
        showlegend: false,
        marker: {
          symbol: 'circle-open',
          size: 15,
          color: plotTheme.pivotHex,
          line: {
            color: plotTheme.pivotHex,
            width: 2.5,
          },
        },
      });
    }
  }

  return {
    data: traces,
    layout,
    config,
    hasData: true,
  };
}

export function ImplicitCurvesPlot({
  grid,
  xRange,
  yRange,
  domainRevision,
  trajectoryPoints = [],
  activeStepIndex,
  converged = false,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme,
  equationOneLabel = 'f₁(x, y) = 0',
  equationTwoLabel = 'f₂(x, y) = 0',
  title = 'Curvas implícitas y trayectoria',
  showLegend = true,
  onSelectStep,
  onSelectSeedPoint,
  caption = 'Arrastre para desplazar, use la rueda para acercar y haga doble clic para restablecer. Haga clic en el plano para elegir X⁽⁰⁾ o en un marcador para seleccionar el paso.',
  className,
  minHeightClassName = 'min-h-[400px]',
}: ImplicitCurvesPlotProps) {
  const figure = useMemo(
    () =>
      buildImplicitCurvesFigure({
        grid,
        xRange,
        yRange,
        domainRevision,
        trajectoryPoints,
        activeStepIndex,
        converged,
        decimalDigits,
        plotTheme,
        equationOneLabel,
        equationTwoLabel,
        title: '',
        showLegend,
      }),
    [
      grid,
      xRange,
      yRange,
      domainRevision,
      trajectoryPoints,
      activeStepIndex,
      converged,
      decimalDigits,
      plotTheme,
      equationOneLabel,
      equationTwoLabel,
      showLegend,
    ]
  );

  const sampledDomain = useMemo<ImplicitPlotDomain>(
    () => ({
      xRange: [xRange[0], xRange[1]],
      yRange: [yRange[0], yRange[1]],
    }),
    [xRange, yRange]
  );

  const handlePointClick = useCallback(
    (event: PlotClickEvent) => {
      const resolution = resolveImplicitCurvesPlotClick(event, sampledDomain);
      if (resolution === null) {
        return;
      }
      if (resolution.kind === 'step') {
        onSelectStep?.(resolution.stepIndex);
      } else {
        onSelectSeedPoint?.(resolution.point);
      }
    },
    [sampledDomain, onSelectStep, onSelectSeedPoint]
  );

  const missingCurveWarnings: string[] = [];
  if (grid !== null) {
    if (grid.equationOneFiniteSampleCount === 0) {
      missingCurveWarnings.push(
        `${equationOneLabel} no tiene valores finitos en el dominio muestreado actual.`
      );
    }
    if (grid.equationTwoFiniteSampleCount === 0) {
      missingCurveWarnings.push(
        `${equationTwoLabel} no tiene valores finitos en el dominio muestreado actual.`
      );
    }
  }

  const hasClickHandler =
    onSelectStep !== undefined || onSelectSeedPoint !== undefined;

  return (
    <ChartSurface
      title={title}
      caption={caption}
      footerNote={
        missingCurveWarnings.length > 0 ? missingCurveWarnings.join(' ') : undefined
      }
      className={className}
    >
      {figure.hasData ? (
        <div className="flex flex-col gap-3">
          <Plot
            data={figure.data}
            layout={figure.layout}
            config={figure.config}
            onPointClick={hasClickHandler ? handlePointClick : undefined}
            minHeightClassName={minHeightClassName}
            ariaLabel={title}
          />
          <Alert>
            <Info />
            <AlertTitle>Nota sobre discontinuidades</AlertTitle>
            <AlertDescription>{IMPLICIT_DISCONTINUITY_NOTE_ES}</AlertDescription>
          </Alert>
        </div>
      ) : (
        <Empty className="border border-border bg-muted/20 py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Compass />
            </EmptyMedia>
            <EmptyTitle>Sin grilla de curvas muestreada</EmptyTitle>
            <EmptyDescription>
              Confirme dos ecuaciones válidas f₁(x, y) = 0 y f₂(x, y) = 0 junto con un rango finito para visualizar sus curvas implícitas.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </ChartSurface>
  );
}
