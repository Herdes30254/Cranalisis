import { useCallback, useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from '@/format/formatNumber';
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

const SUBSCRIPT_DIGITS: readonly string[] = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
const DEFAULT_CONVERGENCE_UI_REVISION = 'convergence-plot';

export interface ConvergenceStepPoint {
  iterationIndex: number;
  stepIndex?: number;
  stateVectorX: readonly (number | null | undefined)[];
}

export interface BuildConvergenceFigureParams {
  steps: readonly (ConvergenceStepPoint | null | undefined)[];
  variableLabels?: readonly string[];
  activeStepIndex?: number;
  decimalDigits?: number;
  plotTheme: PlotThemeTokens;
  title?: string;
  uiRevision?: string | number;
  showLegend?: boolean;
}

export interface ConvergenceFigure {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
  config: Partial<PlotlyConfig>;
  hasData: boolean;
}

export interface ConvergencePlotProps extends BuildConvergenceFigureParams {
  onSelectStep?: (stepIndex: number) => void;
  caption?: string;
  className?: string;
  minHeightClassName?: string;
}

interface NormalizedConvergenceStep {
  iterationIndex: number;
  stepIndex: number;
  stateVectorX: readonly (number | null | undefined)[];
}

function formatSubscriptInteger(positiveInteger: number): string {
  return String(positiveInteger)
    .split('')
    .map((character) => {
      const digit = Number.parseInt(character, 10);
      return SUBSCRIPT_DIGITS[digit] ?? character;
    })
    .join('');
}

function resolveVariableLabel(
  variableIndex: number,
  variableLabels?: readonly string[]
): string {
  const customLabel = variableLabels?.[variableIndex]?.trim();
  if (customLabel !== undefined && customLabel.length > 0) {
    return customLabel;
  }
  return `x${formatSubscriptInteger(variableIndex + 1)}`;
}

function toPlotlyCustomData(
  entries: readonly PlotStepCustomData[]
): Array<string | number | Date | null> {
  return entries as unknown as Array<string | number | Date | null>;
}

/**
 * Pure builder for the iterative variable-convergence Plotly figure (`xᵢ⁽ᵏ⁾` vs `k`).
 * Preserves input update order, cleanly omits absent updates in partial traces,
 * emphasizes the active step, formats Spanish tooltips with `decimalDigits`,
 * and keeps independent X/Y axis scales (never 1:1).
 */
export function buildConvergenceFigure({
  steps,
  variableLabels,
  activeStepIndex,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme,
  title = 'Evolución de variables por iteración',
  uiRevision = DEFAULT_CONVERGENCE_UI_REVISION,
  showLegend = true,
}: BuildConvergenceFigureParams): ConvergenceFigure {
  const normalizedSteps: NormalizedConvergenceStep[] = [];
  let maxVariableCount = 0;

  for (let entryIndex = 0; entryIndex < steps.length; entryIndex += 1) {
    const rawStep = steps[entryIndex];
    if (rawStep === null || rawStep === undefined) {
      continue;
    }
    if (!Number.isFinite(rawStep.iterationIndex)) {
      continue;
    }
    const resolvedStepIndex =
      rawStep.stepIndex !== undefined && Number.isInteger(rawStep.stepIndex)
        ? rawStep.stepIndex
        : entryIndex;

    if (rawStep.stateVectorX.length > maxVariableCount) {
      maxVariableCount = rawStep.stateVectorX.length;
    }

    normalizedSteps.push({
      iterationIndex: rawStep.iterationIndex,
      stepIndex: resolvedStepIndex,
      stateVectorX: rawStep.stateVectorX,
    });
  }

  const traces: PlotlyData[] = [];
  const activeHighlightX: number[] = [];
  const activeHighlightY: number[] = [];
  const activeHighlightHoverText: string[] = [];
  const activeHighlightCustomData: PlotStepCustomData[] = [];
  let activeIterationIndex: number | null = null;
  let maximumIterationIndex = 0;
  let totalPlottablePoints = 0;

  for (let variableIndex = 0; variableIndex < maxVariableCount; variableIndex += 1) {
    const variableLabel = resolveVariableLabel(variableIndex, variableLabels);
    const traceColor = getPlotSeriesColor(plotTheme, variableIndex);

    const xValues: number[] = [];
    const yValues: number[] = [];
    const hoverTextEntries: string[] = [];
    const customDataEntries: PlotStepCustomData[] = [];
    const markerSizes: number[] = [];
    const markerLineWidths: number[] = [];

    for (const step of normalizedSteps) {
      const rawCoordinate = step.stateVectorX[variableIndex];
      if (typeof rawCoordinate !== 'number' || !Number.isFinite(rawCoordinate)) {
        continue;
      }

      const formattedValue = formatNumber(rawCoordinate, decimalDigits).text;
      const isSelectedStep =
        activeStepIndex !== undefined && step.stepIndex === activeStepIndex;
      const stepLabel =
        step.iterationIndex === 0
          ? 'Semilla inicial (k = 0)'
          : `Iteración k = ${step.iterationIndex}`;
      const tooltipText = `${variableLabel} · ${stepLabel}<br>Valor: ${formattedValue}`;
      const metadata: PlotStepCustomData = {
        kind: 'step',
        stepIndex: step.stepIndex,
        iterationIndex: step.iterationIndex,
      };

      xValues.push(step.iterationIndex);
      yValues.push(rawCoordinate);
      hoverTextEntries.push(tooltipText);
      customDataEntries.push(metadata);
      markerSizes.push(isSelectedStep ? 10 : 6);
      markerLineWidths.push(isSelectedStep ? 2 : 1);

      if (step.iterationIndex > maximumIterationIndex) {
        maximumIterationIndex = step.iterationIndex;
      }

      if (isSelectedStep) {
        activeIterationIndex = step.iterationIndex;
        activeHighlightX.push(step.iterationIndex);
        activeHighlightY.push(rawCoordinate);
        activeHighlightHoverText.push(`Paso activo · ${tooltipText}`);
        activeHighlightCustomData.push(metadata);
      }
    }

    if (xValues.length === 0) {
      continue;
    }

    totalPlottablePoints += xValues.length;

    traces.push({
      type: 'scatter',
      mode: 'lines+markers',
      name: variableLabel,
      x: xValues,
      y: yValues,
      customdata: toPlotlyCustomData(customDataEntries),
      hovertext: hoverTextEntries,
      hovertemplate: '%{hovertext}<extra></extra>',
      line: {
        color: traceColor,
        width: 2,
      },
      marker: {
        color: traceColor,
        size: markerSizes,
        line: {
          color: plotTheme.onHighlightHex,
          width: markerLineWidths,
        },
      },
    });
  }

  if (activeHighlightX.length > 0 && activeIterationIndex !== null) {
    traces.push({
      type: 'scatter',
      mode: 'markers',
      name: `Paso activo (k = ${activeIterationIndex})`,
      x: activeHighlightX,
      y: activeHighlightY,
      customdata: toPlotlyCustomData(activeHighlightCustomData),
      hovertext: activeHighlightHoverText,
      hovertemplate: '%{hovertext}<extra></extra>',
      showlegend: false,
      marker: {
        symbol: 'circle-open',
        size: 14,
        color: plotTheme.pivotHex,
        line: {
          color: plotTheme.pivotHex,
          width: 2.5,
        },
      },
    });
  }

  const baseLayout = buildBasePlotlyLayout(plotTheme, {
    title,
    uiRevision,
    showLegend,
  });

  const shapes: NonNullable<PlotlyLayout['shapes']> = [];
  if (activeIterationIndex !== null) {
    shapes.push({
      type: 'line',
      xref: 'x',
      yref: 'paper',
      x0: activeIterationIndex,
      x1: activeIterationIndex,
      y0: 0,
      y1: 1,
      line: {
        color: plotTheme.pivotHex,
        width: 1.5,
        dash: 'dot',
      },
    });
  }

  const layout: Partial<PlotlyLayout> = {
    ...baseLayout,
    xaxis: {
      ...baseLayout.xaxis,
      title: { text: 'Iteración (k)' },
      zeroline: false,
      ...(maximumIterationIndex <= 15 ? { tick0: 0, dtick: 1 } : {}),
    },
    yaxis: {
      ...baseLayout.yaxis,
      title: { text: 'Valor de xᵢ⁽ᵏ⁾' },
      zeroline: true,
    },
    ...(shapes.length > 0 ? { shapes } : {}),
  };

  return {
    data: traces,
    layout,
    config: {},
    hasData: totalPlottablePoints > 0,
  };
}

export function ConvergencePlot({
  steps,
  variableLabels,
  activeStepIndex,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme,
  title = 'Evolución de variables por iteración',
  uiRevision = DEFAULT_CONVERGENCE_UI_REVISION,
  showLegend = true,
  onSelectStep,
  caption = 'Haga clic en cualquier marcador para sincronizar el paso seleccionado.',
  className,
  minHeightClassName = 'min-h-[340px]',
}: ConvergencePlotProps) {
  const figure = useMemo(
    () =>
      buildConvergenceFigure({
        steps,
        variableLabels,
        activeStepIndex,
        decimalDigits,
        plotTheme,
        title: '',
        uiRevision,
        showLegend,
      }),
    [
      steps,
      variableLabels,
      activeStepIndex,
      decimalDigits,
      plotTheme,
      uiRevision,
      showLegend,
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

  return (
    <ChartSurface title={title} caption={caption} className={className}>
      {figure.hasData ? (
        <Plot
          data={figure.data}
          layout={figure.layout}
          config={figure.config}
          onPointClick={onSelectStep !== undefined ? handlePointClick : undefined}
          minHeightClassName={minHeightClassName}
          ariaLabel={title}
        />
      ) : (
        <Empty className="border border-border bg-muted/20 py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TrendingUp />
            </EmptyMedia>
            <EmptyTitle>Sin datos de convergencia</EmptyTitle>
            <EmptyDescription>
              Ejecute el método para graficar la trayectoria de cada variable xᵢ⁽ᵏ⁾ por iteración.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </ChartSurface>
  );
}
