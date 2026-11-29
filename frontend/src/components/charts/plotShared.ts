import { createElement, type ReactElement, type ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import type { PlotThemeTokens } from '@/hooks/usePlotTheme';
import { cn } from '@/lib/utils';
import type { PlotlyConfig, PlotlyLayout } from './Plot';

export const PLOT_FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export const DEFAULT_PLOTLY_CONFIG: Partial<PlotlyConfig> = Object.freeze({
  responsive: true,
  displaylogo: false,
  displayModeBar: false,
  showTips: false,
});

export interface PlotMarginOptions {
  t?: number;
  b?: number;
  l?: number;
  r?: number;
  pad?: number;
}

export interface BasePlotlyLayoutOptions {
  title?: string;
  uiRevision: string | number;
  showLegend?: boolean;
  margin?: PlotMarginOptions;
}

export interface PlotStepCustomData {
  kind: 'step';
  stepIndex: number;
  iterationIndex: number;
}

export function isPlotStepCustomData(value: unknown): value is PlotStepCustomData {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate['kind'] === 'step' &&
    typeof candidate['stepIndex'] === 'number' &&
    Number.isInteger(candidate['stepIndex']) &&
    typeof candidate['iterationIndex'] === 'number' &&
    Number.isInteger(candidate['iterationIndex'])
  );
}

function parseHexColorRgb(colorValue: string): [number, number, number] | null {
  const trimmed = colorValue.trim();

  const shortMatch = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (shortMatch !== null) {
    const hex = shortMatch[1];
    if (hex === undefined) {
      return null;
    }
    const red = Number.parseInt(hex.slice(0, 1).repeat(2), 16);
    const green = Number.parseInt(hex.slice(1, 2).repeat(2), 16);
    const blue = Number.parseInt(hex.slice(2, 3).repeat(2), 16);
    return [red, green, blue];
  }

  const longMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (longMatch !== null) {
    const hex = longMatch[1];
    if (hex === undefined) {
      return null;
    }
    const red = Number.parseInt(hex.slice(0, 2), 16);
    const green = Number.parseInt(hex.slice(2, 4), 16);
    const blue = Number.parseInt(hex.slice(4, 6), 16);
    return [red, green, blue];
  }

  return null;
}

export function isDarkPlotTheme(plotTheme: PlotThemeTokens): boolean {
  const rgb = parseHexColorRgb(plotTheme.backgroundHex);
  if (rgb === null) {
    return false;
  }
  const [red, green, blue] = rgb;
  const relativeLuminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return relativeLuminance < 0.5;
}

function withHexOpacity(colorValue: string, alpha: number): string {
  const rgb = parseHexColorRgb(colorValue);
  if (rgb === null) {
    return colorValue;
  }
  const [red, green, blue] = rgb;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/**
 * High-contrast series palette anchored on active theme tokens for both light
 * and dark themes. Covers up to 8 distinct traces with WCAG AA contrast.
 */
export function getPlotSeriesColors(plotTheme: PlotThemeTokens): string[] {
  if (isDarkPlotTheme(plotTheme)) {
    return [
      plotTheme.primaryHex,
      plotTheme.modifiedHex,
      plotTheme.convergedHex,
      plotTheme.errorHex,
      '#c4b5fd',
      '#5eead4',
      '#f9a8d4',
      plotTheme.mutedForegroundHex,
    ];
  }

  return [
    plotTheme.primaryHex,
    plotTheme.modifiedHex,
    plotTheme.convergedHex,
    plotTheme.errorHex,
    '#6d28d9',
    '#0f766e',
    '#be185d',
    plotTheme.mutedForegroundHex,
  ];
}

export function getPlotSeriesColor(plotTheme: PlotThemeTokens, seriesIndex: number): string {
  const palette = getPlotSeriesColors(plotTheme);
  const normalizedIndex =
    ((Math.trunc(seriesIndex) % palette.length) + palette.length) % palette.length;
  return palette[normalizedIndex] ?? plotTheme.primaryHex;
}

export function buildBaseAxisLayout(
  plotTheme: PlotThemeTokens
): NonNullable<Partial<PlotlyLayout>['xaxis']> {
  const isDark = isDarkPlotTheme(plotTheme);
  return {
    gridcolor: withHexOpacity(plotTheme.borderHex, isDark ? 0.45 : 0.6),
    zerolinecolor: plotTheme.mutedForegroundHex,
    zerolinewidth: 1.25,
    linecolor: plotTheme.borderHex,
    tickfont: {
      family: PLOT_FONT_FAMILY,
      color: plotTheme.mutedForegroundHex,
      size: 11,
    },
    automargin: true,
  };
}

export function buildBasePlotlyLayout(
  plotTheme: PlotThemeTokens,
  options: BasePlotlyLayoutOptions
): Partial<PlotlyLayout> {
  const trimmedTitle = options.title?.trim();
  const hasTitle = trimmedTitle !== undefined && trimmedTitle.length > 0;
  const showLegend = options.showLegend ?? true;
  const baseAxis = buildBaseAxisLayout(plotTheme);

  const layout: Partial<PlotlyLayout> = {
    autosize: true,
    uirevision: options.uiRevision,
    paper_bgcolor: plotTheme.cardHex,
    plot_bgcolor: plotTheme.backgroundHex,
    colorway: getPlotSeriesColors(plotTheme),
    hovermode: 'closest',
    separators: ', ',
    font: {
      family: PLOT_FONT_FAMILY,
      color: plotTheme.foregroundHex,
      size: 12,
    },
    hoverlabel: {
      bgcolor: plotTheme.cardHex,
      bordercolor: plotTheme.borderHex,
      font: {
        family: PLOT_FONT_FAMILY,
        color: plotTheme.foregroundHex,
        size: 12,
      },
    },
    showlegend: showLegend,
    legend: {
      orientation: 'h',
      yanchor: 'top',
      y: -0.18,
      xanchor: 'left',
      x: 0,
      bgcolor: 'rgba(0,0,0,0)',
      bordercolor: 'rgba(0,0,0,0)',
      borderwidth: 0,
      font: {
        family: PLOT_FONT_FAMILY,
        color: plotTheme.foregroundHex,
        size: 12,
      },
    },
    margin: {
      t: hasTitle ? 44 : 20,
      r: 20,
      b: showLegend ? 68 : 48,
      l: 56,
      ...options.margin,
    },
    xaxis: { ...baseAxis },
    yaxis: { ...baseAxis },
  };

  if (hasTitle) {
    layout.title = {
      text: trimmedTitle,
      font: {
        family: PLOT_FONT_FAMILY,
        color: plotTheme.foregroundHex,
        size: 14,
      },
      x: 0.02,
      xanchor: 'left',
    };
  }

  return layout;
}

export interface ChartSurfaceProps {
  title?: string;
  caption?: ReactNode;
  headerSlot?: ReactNode;
  footerNote?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

/**
 * Shared visual container for Plotly chart adapters using semantic shadcn Card
 * primitives, consistent spacing rhythm, and accessible header/footer slots.
 */
export function ChartSurface({
  title,
  caption,
  headerSlot,
  footerNote,
  children,
  className,
  contentClassName,
}: ChartSurfaceProps): ReactElement {
  const hasHeading = title !== undefined || caption !== undefined;
  const hasHeader = hasHeading || headerSlot !== undefined;

  const headerElement = hasHeader
    ? hasHeading
      ? createElement(
          CardHeader,
          { className: 'px-5' },
          title !== undefined
            ? createElement(CardTitle, { className: 'text-base' }, title)
            : null,
          caption !== undefined ? createElement(CardDescription, null, caption) : null,
          headerSlot !== undefined ? createElement(CardAction, null, headerSlot) : null
        )
      : createElement(
          CardHeader,
          { className: 'flex flex-wrap items-center justify-between gap-2 px-5' },
          headerSlot
        )
    : null;

  const footerElements =
    footerNote !== undefined
      ? [
          createElement(Separator, { key: 'chart-surface-separator' }),
          createElement(
            CardFooter,
            {
              key: 'chart-surface-footer',
              className: 'px-5 text-xs text-muted-foreground',
            },
            footerNote
          ),
        ]
      : null;

  return createElement(
    Card,
    { className: cn('gap-4 border-border bg-card py-5 text-card-foreground', className) },
    headerElement,
    createElement(
      CardContent,
      { className: cn('flex flex-col gap-3 px-5', contentClassName) },
      children
    ),
    footerElements
  );
}
