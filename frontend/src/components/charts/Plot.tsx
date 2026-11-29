import { useEffect, useMemo, useRef } from 'react';
import type {
  Config as PlotlyConfig,
  Data as PlotlyData,
  Layout as PlotlyLayout,
  PlotDatum,
  PlotMouseEvent,
  PlotlyHTMLElement,
} from 'plotly.js-dist-min';
import { cn } from '@/lib/utils';
import { DEFAULT_PLOTLY_CONFIG } from './plotShared';

export type {
  Config as PlotlyConfig,
  Data as PlotlyData,
  Layout as PlotlyLayout,
} from 'plotly.js-dist-min';

export interface PlotClickPoint {
  curveNumber: number;
  pointNumber: number;
  pointIndex: number;
  x?: number | string | null;
  y?: number | string | null;
  z?: number | string | null;
  customdata?: unknown;
  traceName?: string;
}

export interface PlotClickEvent {
  points: PlotClickPoint[];
}

export interface PlotProps {
  data: PlotlyData[];
  layout: Partial<PlotlyLayout>;
  config?: Partial<PlotlyConfig>;
  onPointClick?: (event: PlotClickEvent) => void;
  className?: string;
  minHeightClassName?: string;
  ariaLabel?: string;
}

type PlotlyRuntimeModule = typeof import('plotly.js-dist-min');

interface RemovablePlotlyGraphElement extends PlotlyHTMLElement {
  removeListener?: (
    event: 'plotly_click',
    callback: (event: PlotMouseEvent) => void
  ) => void;
  off?: (event: 'plotly_click', callback: (event: PlotMouseEvent) => void) => void;
}

type RuntimePlotDatum = PlotDatum & {
  z?: unknown;
  customdata?: unknown;
  data?: { name?: unknown };
};

let cachedPlotlyModulePromise: Promise<PlotlyRuntimeModule> | null = null;

function loadPlotlyModule(): Promise<PlotlyRuntimeModule> {
  if (cachedPlotlyModulePromise === null) {
    cachedPlotlyModulePromise = import('plotly.js-dist-min')
      .then((loadedModule) => {
        const candidate = loadedModule as PlotlyRuntimeModule & {
          default?: PlotlyRuntimeModule;
        };
        return candidate.default ?? candidate;
      })
      .catch((error: unknown) => {
        cachedPlotlyModulePromise = null;
        throw error;
      });
  }
  return cachedPlotlyModulePromise;
}

function normalizeAxisDatum(rawValue: unknown): number | string | null | undefined {
  if (rawValue === undefined) {
    return undefined;
  }
  if (rawValue === null || typeof rawValue === 'number' || typeof rawValue === 'string') {
    return rawValue;
  }
  if (rawValue instanceof Date) {
    return rawValue.toISOString();
  }
  return undefined;
}

function normalizePointIndexValue(rawValue: unknown): number {
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return rawValue;
  }
  if (Array.isArray(rawValue)) {
    const firstCoordinate: unknown = rawValue[0];
    if (typeof firstCoordinate === 'number' && Number.isFinite(firstCoordinate)) {
      return firstCoordinate;
    }
  }
  return -1;
}

function normalizePlotClickEvent(mouseEvent: PlotMouseEvent): PlotClickEvent {
  const rawPoints = Array.isArray(mouseEvent.points) ? mouseEvent.points : [];
  const normalizedPoints: PlotClickPoint[] = rawPoints.map((rawPoint) => {
    const runtimePoint = rawPoint as RuntimePlotDatum;
    const x = normalizeAxisDatum(runtimePoint.x);
    const y = normalizeAxisDatum(runtimePoint.y);
    const z = normalizeAxisDatum(runtimePoint.z);
    const traceName =
      typeof runtimePoint.data?.name === 'string' ? runtimePoint.data.name : undefined;

    const point: PlotClickPoint = {
      curveNumber: typeof runtimePoint.curveNumber === 'number' ? runtimePoint.curveNumber : -1,
      pointNumber: normalizePointIndexValue(runtimePoint.pointNumber),
      pointIndex: normalizePointIndexValue(runtimePoint.pointIndex),
    };

    if (x !== undefined) {
      point.x = x;
    }
    if (y !== undefined) {
      point.y = y;
    }
    if (z !== undefined) {
      point.z = z;
    }
    if (runtimePoint.customdata !== undefined) {
      point.customdata = runtimePoint.customdata;
    }
    if (traceName !== undefined) {
      point.traceName = traceName;
    }

    return point;
  });

  return { points: normalizedPoints };
}

function detachPlotlyClickListener(
  targetDiv: Partial<RemovablePlotlyGraphElement>,
  clickHandler: ((event: PlotMouseEvent) => void) | null
): void {
  if (clickHandler === null) {
    return;
  }
  if (typeof targetDiv.removeListener === 'function') {
    targetDiv.removeListener('plotly_click', clickHandler);
  } else if (typeof targetDiv.off === 'function') {
    targetDiv.off('plotly_click', clickHandler);
  } else if (typeof targetDiv.removeAllListeners === 'function') {
    targetDiv.removeAllListeners('plotly_click');
  }
}

export function Plot({
  data,
  layout,
  config,
  onPointClick,
  className,
  minHeightClassName = 'min-h-[360px]',
  ariaLabel = 'Gráfico interactivo',
}: PlotProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const graphDivRef = useRef<PlotlyHTMLElement | null>(null);
  const plotlyModuleRef = useRef<PlotlyRuntimeModule | null>(null);
  const onPointClickRef = useRef<PlotProps['onPointClick']>(onPointClick);
  const clickHandlerRef = useRef<((event: PlotMouseEvent) => void) | null>(null);
  const hasAttachedClickListenerRef = useRef(false);
  const isInitializedRef = useRef(false);
  const pendingRenderChainRef = useRef<Promise<void>>(Promise.resolve());

  const mergedConfig = useMemo<Partial<PlotlyConfig>>(
    () => ({
      ...DEFAULT_PLOTLY_CONFIG,
      ...config,
    }),
    [config]
  );

  useEffect(() => {
    onPointClickRef.current = onPointClick;
  }, [onPointClick]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }

    let isStale = false;

    pendingRenderChainRef.current = pendingRenderChainRef.current
      .catch(() => undefined)
      .then(async () => {
        if (isStale || !container.isConnected) {
          return;
        }

        const plotly = plotlyModuleRef.current ?? (await loadPlotlyModule());
        if (isStale || !container.isConnected) {
          return;
        }

        plotlyModuleRef.current = plotly;
        const graphDiv = await plotly.react(container, data, layout, mergedConfig);

        if (!container.isConnected) {
          detachPlotlyClickListener(
            graphDiv as Partial<RemovablePlotlyGraphElement>,
            clickHandlerRef.current
          );
          plotly.purge(container);
          return;
        }

        isInitializedRef.current = true;
        graphDivRef.current = graphDiv;

        if (!hasAttachedClickListenerRef.current && typeof graphDiv.on === 'function') {
          const handlePlotlyClick = (mouseEvent: PlotMouseEvent) => {
            const latestOnPointClick = onPointClickRef.current;
            if (latestOnPointClick === undefined) {
              return;
            }
            latestOnPointClick(normalizePlotClickEvent(mouseEvent));
          };
          clickHandlerRef.current = handlePlotlyClick;
          graphDiv.on('plotly_click', handlePlotlyClick);
          hasAttachedClickListenerRef.current = true;
        }
      });

    return () => {
      isStale = true;
    };
  }, [data, layout, mergedConfig]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }

    let lastObservedWidth = 0;
    let lastObservedHeight = 0;
    let resizeObserver: ResizeObserver | null = null;

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const latestEntry = entries[entries.length - 1];
        if (latestEntry === undefined) {
          return;
        }

        const nextWidth = latestEntry.contentRect.width;
        const nextHeight = latestEntry.contentRect.height;

        if (
          !container.isConnected ||
          nextWidth <= 0 ||
          nextHeight <= 0 ||
          container.clientWidth <= 0 ||
          container.clientHeight <= 0
        ) {
          return;
        }

        const hasMeaningfulResize =
          Math.abs(nextWidth - lastObservedWidth) >= 1 ||
          Math.abs(nextHeight - lastObservedHeight) >= 1;

        if (!hasMeaningfulResize) {
          return;
        }

        lastObservedWidth = nextWidth;
        lastObservedHeight = nextHeight;

        const loadedPlotly = plotlyModuleRef.current;
        if (loadedPlotly !== null && isInitializedRef.current) {
          loadedPlotly.Plots.resize(container);
        }
      });

      resizeObserver.observe(container);
    }

    return () => {
      resizeObserver?.disconnect();

      if (hasAttachedClickListenerRef.current) {
        const targetDiv = (graphDivRef.current ?? container) as Partial<RemovablePlotlyGraphElement>;
        detachPlotlyClickListener(targetDiv, clickHandlerRef.current);
      }

      hasAttachedClickListenerRef.current = false;
      clickHandlerRef.current = null;
      graphDivRef.current = null;

      const loadedPlotly = plotlyModuleRef.current;
      if (loadedPlotly !== null && isInitializedRef.current) {
        loadedPlotly.purge(container);
      }
      isInitializedRef.current = false;
    };
  }, []);

  return (
    <div
      ref={containerRef}
      role="figure"
      aria-label={ariaLabel}
      className={cn('relative w-full', minHeightClassName, className)}
    />
  );
}
