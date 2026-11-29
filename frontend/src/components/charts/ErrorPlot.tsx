import { useCallback, useId, useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { NUMERIC_ZERO_TOLERANCE } from '@cranalisis/backend/types';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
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
  PLOT_FONT_FAMILY,
  buildBasePlotlyLayout,
  getPlotSeriesColor,
  isPlotStepCustomData,
  type PlotStepCustomData,
} from './plotShared';

export type ErrorPlotScaleMode = 'log' | 'linear';
export type ErrorPlotLineDash =
  | 'solid'
  | 'dot'
  | 'dash'
  | 'longdash'
  | 'dashdot'
  | 'longdashdot';

export const DEFAULT_ERROR_PLOT_SCALE: ErrorPlotScaleMode = 'log';
const DEFAULT_ERROR_PLOT_UI_REVISION = 'error-plot';

export interface ErrorPlotPoint {
  iterationIndex: number;
  stepIndex: number;
  stepError: number | null;
}

export interface ErrorPlotSeries {
  id: string;
  label: string;
  points: readonly (ErrorPlotPoint | null | undefined)[];
  colorHex?: string;
  dash?: ErrorPlotLineDash;
}

export interface BuildErrorPlotFigureParams {
  series: readonly ErrorPlotSeries[];
  scale?: ErrorPlotScaleMode;
  stoppingErrorTolerance?: number;
  activeStepIndex?: number;
  decimalDigits?: number;
  plotTheme: PlotThemeTokens;
  title?: string;
  uiRevision?: string | number;
  showLegend?: boolean;
}

export interface ErrorPlotFigure {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
  config: Partial<PlotlyConfig>;
  hasData: boolean;
}

export interface ErrorPlotProps
  extends Omit<BuildErrorPlotFigureParams, 'scale'> {
  scale?: ErrorPlotScaleMode;
  defaultScale?: ErrorPlotScaleMode;
  onScaleChange?: (nextScale: ErrorPlotScaleMode) => void;
  onSelectStep?: (stepIndex: number) => void;
  caption?: string;
  className?: string;
  minHeightClassName?: string;
}

function toPlotlyCustomData(
  entries: readonly PlotStepCustomData[]
): Array<string | number | Date | null> {
  return entries as unknown as Array<string | number | Date | null>;
}

function computePlottedErrorValue(
  rawStepError: number,
  scale: ErrorPlotScaleMode
): number {
  if (scale === 'log') {
    return Math.max(rawStepError, NUMERIC_ZERO_TOLERANCE);
  }
  return rawStepError;
}

/**
 * Pure builder for single-series and multi-series iterative error charts (`E⁽ᵏ⁾` vs `k`).
 * Omits null seed errors and absent updates in partial series. In `'log'` scale,
 * plots `Math.max(stepError, NUMERIC_ZERO_TOLERANCE)` while displaying the TRUE
 * unfloored error formatted with `decimalDigits` in hover tooltips (context.md §3.3).
 */
export function buildErrorPlotFigure({
  series,
  scale = DEFAULT_ERROR_PLOT_SCALE,
  stoppingErrorTolerance,
  activeStepIndex,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme,
  title = 'Evolución del error de paso E⁽ᵏ⁾',
  uiRevision = DEFAULT_ERROR_PLOT_UI_REVISION,
  showLegend = true,
}: BuildErrorPlotFigureParams): ErrorPlotFigure {
  const traces: PlotlyData[] = [];
  const activeHighlightX: number[] = [];
  const activeHighlightY: number[] = [];
  const activeHighlightHoverText: string[] = [];
  const activeHighlightCustomData: PlotStepCustomData[] = [];
  let activeIterationIndex: number | null = null;
  let maximumIterationIndex = 0;
  let totalPlottablePoints = 0;

  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex += 1) {
    const currentSeries = series[seriesIndex];
    if (currentSeries === undefined) {
      continue;
    }

    const traceColor =
      currentSeries.colorHex !== undefined && currentSeries.colorHex.trim().length > 0
        ? currentSeries.colorHex
        : getPlotSeriesColor(plotTheme, seriesIndex);

    const xValues: number[] = [];
    const yValues: number[] = [];
    const hoverTextEntries: string[] = [];
    const customDataEntries: PlotStepCustomData[] = [];
    const markerSizes: number[] = [];
    const markerLineWidths: number[] = [];

    for (const rawPoint of currentSeries.points) {
      if (rawPoint === null || rawPoint === undefined) {
        continue;
      }
      if (
        rawPoint.stepError === null ||
        !Number.isFinite(rawPoint.stepError) ||
        !Number.isFinite(rawPoint.iterationIndex)
      ) {
        continue;
      }

      const plottedY = computePlottedErrorValue(rawPoint.stepError, scale);
      const trueErrorText = formatNumber(rawPoint.stepError, decimalDigits).text;
      const isSelectedStep =
        activeStepIndex !== undefined && rawPoint.stepIndex === activeStepIndex;
      const tooltipText = `${currentSeries.label} · k = ${rawPoint.iterationIndex}<br>Error E⁽ᵏ⁾: ${trueErrorText}`;
      const metadata: PlotStepCustomData = {
        kind: 'step',
        stepIndex: rawPoint.stepIndex,
        iterationIndex: rawPoint.iterationIndex,
      };

      xValues.push(rawPoint.iterationIndex);
      yValues.push(plottedY);
      hoverTextEntries.push(tooltipText);
      customDataEntries.push(metadata);
      markerSizes.push(isSelectedStep ? 10 : 6);
      markerLineWidths.push(isSelectedStep ? 2 : 1);

      if (rawPoint.iterationIndex > maximumIterationIndex) {
        maximumIterationIndex = rawPoint.iterationIndex;
      }

      if (isSelectedStep) {
        activeIterationIndex = rawPoint.iterationIndex;
        activeHighlightX.push(rawPoint.iterationIndex);
        activeHighlightY.push(plottedY);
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
      name: currentSeries.label,
      x: xValues,
      y: yValues,
      customdata: toPlotlyCustomData(customDataEntries),
      hovertext: hoverTextEntries,
      hovertemplate: '%{hovertext}<extra></extra>',
      line: {
        color: traceColor,
        width: 2,
        ...(currentSeries.dash !== undefined ? { dash: currentSeries.dash } : {}),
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

  const shapes: NonNullable<PlotlyLayout['shapes']> = [];
  const annotations: NonNullable<PlotlyLayout['annotations']> = [];

  if (
    stoppingErrorTolerance !== undefined &&
    Number.isFinite(stoppingErrorTolerance) &&
    stoppingErrorTolerance > 0
  ) {
    const plottedToleranceY = computePlottedErrorValue(stoppingErrorTolerance, scale);
    shapes.push({
      type: 'line',
      xref: 'paper',
      yref: 'y',
      x0: 0,
      x1: 1,
      y0: plottedToleranceY,
      y1: plottedToleranceY,
      line: {
        color: plotTheme.convergedHex,
        width: 1.5,
        dash: 'dash',
      },
    });

    annotations.push({
      xref: 'paper',
      yref: 'y',
      x: 0.99,
      y: scale === 'log' ? Math.log10(plottedToleranceY) : plottedToleranceY,
      xanchor: 'right',
      yanchor: 'bottom',
      showarrow: false,
      text: `Tolerancia ε = ${formatNumber(stoppingErrorTolerance, decimalDigits).text}`,
      font: {
        family: PLOT_FONT_FAMILY,
        color: plotTheme.convergedHex,
        size: 11,
      },
      bgcolor: plotTheme.cardHex,
      borderpad: 2,
    });
  }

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

  const resolvedUiRevision = `${String(uiRevision)}:${scale}`;
  const baseLayout = buildBasePlotlyLayout(plotTheme, {
    title,
    uiRevision: resolvedUiRevision,
    showLegend,
  });

  const layout: Partial<PlotlyLayout> = {
    ...baseLayout,
    xaxis: {
      ...baseLayout.xaxis,
      title: { text: 'Iteración (k)' },
      zeroline: false,
      ...(maximumIterationIndex <= 15 ? { tick0: 1, dtick: 1 } : {}),
    },
    yaxis: {
      ...baseLayout.yaxis,
      type: scale === 'log' ? 'log' : 'linear',
      title: {
        text:
          scale === 'log'
            ? 'Error E⁽ᵏ⁾ (escala logarítmica)'
            : 'Error E⁽ᵏ⁾ (escala lineal)',
      },
      exponentformat: 'power',
      zeroline: scale === 'linear',
      rangemode: scale === 'linear' ? 'tozero' : 'normal',
    },
    ...(shapes.length > 0 ? { shapes } : {}),
    ...(annotations.length > 0 ? { annotations } : {}),
  };

  return {
    data: traces,
    layout,
    config: {},
    hasData: totalPlottablePoints > 0,
  };
}

export function ErrorPlot({
  series,
  scale,
  defaultScale = DEFAULT_ERROR_PLOT_SCALE,
  onScaleChange,
  stoppingErrorTolerance,
  activeStepIndex,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  plotTheme,
  title = 'Evolución del error de paso E⁽ᵏ⁾',
  uiRevision = DEFAULT_ERROR_PLOT_UI_REVISION,
  showLegend = true,
  onSelectStep,
  caption = 'La semilla inicial (k = 0) no define error de paso y se omite.',
  className,
  minHeightClassName = 'min-h-[340px]',
}: ErrorPlotProps) {
  const [uncontrolledScale, setUncontrolledScale] =
    useState<ErrorPlotScaleMode>(defaultScale);
  const scaleLabelId = useId();
  const activeScale = scale ?? uncontrolledScale;

  const handleScaleToggleChange = useCallback(
    (nextValue: string) => {
      if (nextValue !== 'log' && nextValue !== 'linear') {
        return;
      }
      if (scale === undefined) {
        setUncontrolledScale(nextValue);
      }
      onScaleChange?.(nextValue);
    },
    [scale, onScaleChange]
  );

  const figure = useMemo(
    () =>
      buildErrorPlotFigure({
        series,
        scale: activeScale,
        stoppingErrorTolerance,
        activeStepIndex,
        decimalDigits,
        plotTheme,
        title: '',
        uiRevision,
        showLegend,
      }),
    [
      series,
      activeScale,
      stoppingErrorTolerance,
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

  const scaleToggleControl = (
    <div className="flex items-center gap-2">
      <span id={scaleLabelId} className="text-xs font-medium text-muted-foreground">
        Escala
      </span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={activeScale}
        onValueChange={handleScaleToggleChange}
        aria-labelledby={scaleLabelId}
      >
        <ToggleGroupItem value="log" aria-label="Escala logarítmica">
          Logarítmica
        </ToggleGroupItem>
        <ToggleGroupItem value="linear" aria-label="Escala lineal">
          Lineal
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );

  const footerNote =
    activeScale === 'log'
      ? 'En escala logarítmica, errores menores a 10⁻¹² se representan en el piso 10⁻¹² conservando el valor real en la información emergente.'
      : undefined;

  return (
    <ChartSurface
      title={title}
      caption={caption}
      headerSlot={scaleToggleControl}
      footerNote={footerNote}
      className={className}
    >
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
              <Activity />
            </EmptyMedia>
            <EmptyTitle>Sin errores de paso para graficar</EmptyTitle>
            <EmptyDescription>
              Se requiere al menos una iteración completada (k ≥ 1) para visualizar la evolución del error.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </ChartSurface>
  );
}
