import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sampleImplicitCurvesGrid } from '@cranalisis/backend/geometry/implicitGrid';
import { NUMERIC_ZERO_TOLERANCE } from '@cranalisis/backend/types';
import { DARK_PLOT_THEME_FALLBACK, LIGHT_PLOT_THEME_FALLBACK } from '@/hooks/usePlotTheme';
import {
  buildCartesianPlane2DFigure,
  type TrajectoryPoint2D,
} from './CartesianPlane2D';
import {
  buildConvergenceFigure,
  type ConvergenceStepPoint,
} from './ConvergencePlot';
import {
  DEFAULT_ERROR_PLOT_SCALE,
  buildErrorPlotFigure,
  type ErrorPlotSeries,
} from './ErrorPlot';
import {
  IMPLICIT_DISCONTINUITY_NOTE_ES,
  buildImplicitCurvesFigure,
  resolveImplicitCurvesPlotClick,
  type ImplicitTrajectoryPoint,
} from './ImplicitCurvesPlot';
import { buildPlanes3DFigure, type TrajectoryPoint3D } from './Planes3D';
import { Plot, type PlotlyData } from './Plot';
import {
  DEFAULT_PLOTLY_CONFIG,
  buildBasePlotlyLayout,
  getPlotSeriesColors,
  isPlotStepCustomData,
} from './plotShared';

const SRC_DIRECTORY = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);

function collectTypeScriptFiles(directoryPath: string): string[] {
  const entries = fs.readdirSync(directoryPath, { withFileTypes: true });
  const collectedPaths: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      collectedPaths.push(...collectTypeScriptFiles(absolutePath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      collectedPaths.push(absolutePath);
    }
  }

  return collectedPaths;
}

function asTraceRecord(trace: PlotlyData | undefined): Record<string, unknown> {
  if (trace === undefined) {
    throw new Error('Expected Plotly trace to be defined.');
  }
  return trace as unknown as Record<string, unknown>;
}

describe('Single Plotly boundary & wrapper contract (T1.5)', () => {
  it('imports plotly.js-dist-min ONLY in src/components/charts/Plot.tsx across the entire src/ tree', () => {
    const sourceFiles = collectTypeScriptFiles(SRC_DIRECTORY);
    expect(sourceFiles.length).toBeGreaterThan(20);

    const plotlyPackageName = ['plotly', 'js-dist-min'].join('.');
    const importPattern = new RegExp(
      `(?:from\\s+['"]${plotlyPackageName.replace('.', '\\.')}['"]|import\\s*\\(\\s*['"]${plotlyPackageName.replace('.', '\\.')}['"]\\s*\\))`
    );

    const filesImportingPlotly: string[] = [];
    for (const filePath of sourceFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      if (importPattern.test(content)) {
        const relativeNormalized = path
          .relative(SRC_DIRECTORY, filePath)
          .split(path.sep)
          .join('/');
        filesImportingPlotly.push(relativeNormalized);
      }
    }

    expect(filesImportingPlotly).toEqual(['components/charts/Plot.tsx']);
  });

  it('implements Plotly.react, single ResizeObserver, ref-backed plotly_click, purge cleanup, and §5.2 config', () => {
    expect(typeof Plot).toBe('function');
    expect(DEFAULT_PLOTLY_CONFIG).toEqual({
      responsive: true,
      displaylogo: false,
      displayModeBar: false,
      showTips: false,
    });

    const plotWrapperSource = fs.readFileSync(
      path.join(SRC_DIRECTORY, 'components', 'charts', 'Plot.tsx'),
      'utf8'
    );
    expect(plotWrapperSource).toContain('plotly.react(');
    expect(plotWrapperSource).toContain('new ResizeObserver(');
    expect(plotWrapperSource).toContain('Plots.resize(');
    expect(plotWrapperSource).toContain("graphDiv.on('plotly_click'");
    expect(plotWrapperSource).toContain('onPointClickRef.current');
    expect(plotWrapperSource).toContain('hasAttachedClickListenerRef.current');
    expect(plotWrapperSource).toContain('resizeObserver?.disconnect()');
    expect(plotWrapperSource).toContain('detachPlotlyClickListener(');
    expect(plotWrapperSource).toContain('plotly.purge(');
  });

  it('builds themed base Plotly layouts and validates step customdata metadata', () => {
    const lightLayout = buildBasePlotlyLayout(LIGHT_PLOT_THEME_FALLBACK, {
      title: 'Título de prueba',
      uiRevision: 'rev-1',
    });
    const darkLayout = buildBasePlotlyLayout(DARK_PLOT_THEME_FALLBACK, {
      title: 'Título de prueba',
      uiRevision: 'rev-1',
    });

    expect(lightLayout.paper_bgcolor).toBe(LIGHT_PLOT_THEME_FALLBACK.cardHex);
    expect(lightLayout.plot_bgcolor).toBe(LIGHT_PLOT_THEME_FALLBACK.backgroundHex);
    expect(lightLayout.font?.color).toBe(LIGHT_PLOT_THEME_FALLBACK.foregroundHex);
    expect(lightLayout.uirevision).toBe('rev-1');

    expect(darkLayout.paper_bgcolor).toBe(DARK_PLOT_THEME_FALLBACK.cardHex);
    expect(darkLayout.plot_bgcolor).toBe(DARK_PLOT_THEME_FALLBACK.backgroundHex);
    expect(darkLayout.font?.color).toBe(DARK_PLOT_THEME_FALLBACK.foregroundHex);
    expect(darkLayout.uirevision).toBe('rev-1');

    const lightPalette = getPlotSeriesColors(LIGHT_PLOT_THEME_FALLBACK);
    const darkPalette = getPlotSeriesColors(DARK_PLOT_THEME_FALLBACK);
    expect(lightPalette.length).toBe(8);
    expect(darkPalette.length).toBe(8);
    expect(lightPalette[0]).toBe(LIGHT_PLOT_THEME_FALLBACK.primaryHex);
    expect(darkPalette[0]).toBe(DARK_PLOT_THEME_FALLBACK.primaryHex);

    expect(isPlotStepCustomData({ kind: 'step', stepIndex: 2, iterationIndex: 2 })).toBe(true);
    expect(isPlotStepCustomData({ kind: 'step', stepIndex: 1.5, iterationIndex: 1 })).toBe(false);
    expect(isPlotStepCustomData({ kind: 'other', stepIndex: 0, iterationIndex: 0 })).toBe(false);
    expect(isPlotStepCustomData(null)).toBe(false);
  });
});

describe('CartesianPlane2D (buildCartesianPlane2DFigure)', () => {
  it('plots sloped and vertical lines while omitting redundant and incompatible rows with Spanish diagnostics', () => {
    const figure = buildCartesianPlane2DFigure({
      coefficientMatrixA: [
        [1, 1], // sloped: x + y = 3
        [2, 0], // vertical: 2x + 0y = 4 => x = 2
        [0, 0], // redundant: 0x + 0y = 0
        [0, 0], // incompatible: 0x + 0y = 5
      ],
      rightHandSideVectorB: [3, 4, 0, 5],
      bounds: { xMin: -4, xMax: 6, yMin: -4, yMax: 6 },
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    expect(figure.validEquationCount).toBe(2);
    expect(figure.data).toHaveLength(2);

    const slopedTrace = asTraceRecord(figure.data[0]);
    const verticalTrace = asTraceRecord(figure.data[1]);
    expect(slopedTrace['name']).toBe('Ecuación 1');
    expect(slopedTrace['x']).toEqual([-4, 6]);
    expect(slopedTrace['y']).toEqual([7, -3]);

    expect(verticalTrace['name']).toBe('Ecuación 2');
    expect(verticalTrace['x']).toEqual([2, 2]);
    expect(verticalTrace['y']).toEqual([-4, 6]);
    expect(String((verticalTrace['text'] as string[])[0])).toContain('recta vertical');
    expect(String((verticalTrace['text'] as string[])[0])).toContain('2,00');

    expect(figure.diagnostics).toHaveLength(2);
    expect(figure.diagnostics[0]).toMatchObject({
      equationIndex: 2,
      equationNumber: 3,
      classification: 'redundant',
    });
    expect(figure.diagnostics[0]?.label).toContain('Ecuación 3');
    expect(figure.diagnostics[0]?.label.toLowerCase()).toContain('redundante');
    expect(figure.diagnostics[0]?.description).toContain('fila 3');

    expect(figure.diagnostics[1]).toMatchObject({
      equationIndex: 3,
      equationNumber: 4,
      classification: 'incompatible',
    });
    expect(figure.diagnostics[1]?.label).toContain('Ecuación 4');
    expect(figure.diagnostics[1]?.label.toLowerCase()).toContain('incompatible');
    expect(figure.diagnostics[1]?.description).toContain('5,00');
  });

  it('enforces 1:1 axes, zerolines, pan/scrollZoom, trajectory customdata, convergence star, solution marker, and decimal reformatting', () => {
    const trajectoryPoints: TrajectoryPoint2D[] = [
      { iterationIndex: 0, point: [0, 0] },
      { iterationIndex: 1, point: [1.23456789, 2.34567891] },
      { iterationIndex: 2, point: [2, 1] },
    ];

    const midStep2Dec = buildCartesianPlane2DFigure({
      coefficientMatrixA: [
        [1, 1],
        [2, -1],
      ],
      rightHandSideVectorB: [3, 3],
      trajectoryPoints,
      activeStepIndex: 1,
      converged: true,
      solutionPoint: [2, 1],
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    const finalStep10DecDark = buildCartesianPlane2DFigure({
      coefficientMatrixA: [
        [1, 1],
        [2, -1],
      ],
      rightHandSideVectorB: [3, 3],
      trajectoryPoints,
      activeStepIndex: 2,
      converged: true,
      solutionPoint: [2, 1],
      decimalDigits: 10,
      plotTheme: DARK_PLOT_THEME_FALLBACK,
    });

    const changedBounds = buildCartesianPlane2DFigure({
      coefficientMatrixA: [
        [1, 1],
        [2, -1],
      ],
      rightHandSideVectorB: [3, 3],
      bounds: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
      trajectoryPoints,
      activeStepIndex: 2,
      converged: true,
      decimalDigits: 10,
      plotTheme: DARK_PLOT_THEME_FALLBACK,
    });

    // 1:1 aspect ratio, zerolines, pan & zoom controls
    expect(midStep2Dec.layout.yaxis?.scaleanchor).toBe('x');
    expect(midStep2Dec.layout.yaxis?.scaleratio).toBe(1);
    expect(midStep2Dec.layout.xaxis?.zeroline).toBe(true);
    expect(midStep2Dec.layout.yaxis?.zeroline).toBe(true);
    expect(midStep2Dec.layout.dragmode).toBe('pan');
    expect(midStep2Dec.config.scrollZoom).toBe(true);
    expect(midStep2Dec.config.doubleClick).toBe('reset');

    // Stable uirevision across step, decimal, and theme changes; changes with confirmed bounds
    expect(midStep2Dec.layout.uirevision).toBe(finalStep10DecDark.layout.uirevision);
    expect(changedBounds.layout.uirevision).not.toBe(finalStep10DecDark.layout.uirevision);

    // Trajectory up to active step + customdata metadata
    const midTrajectory = asTraceRecord(
      midStep2Dec.data.find((trace) => trace.name === 'Trayectoria')
    );
    expect(midTrajectory['x']).toEqual([0, 1.23456789]);
    expect(midTrajectory['customdata']).toEqual([
      { kind: 'step', stepIndex: 0, iterationIndex: 0 },
      { kind: 'step', stepIndex: 1, iterationIndex: 1 },
    ]);

    // Spanish comma tooltips reformatted dynamically between 2 and 10 decimals
    const midTooltip = (midTrajectory['text'] as string[])[1];
    expect(midTooltip).toContain('1,23');
    expect(midTooltip).toContain('2,35');

    const finalTrajectory = asTraceRecord(
      finalStep10DecDark.data.find((trace) => trace.name === 'Trayectoria')
    );
    const finalTooltip = (finalTrajectory['text'] as string[])[1];
    expect(finalTooltip).toContain('1,2345678900');
    expect(finalTooltip).toContain('2,3456789100');

    // Mid-step active marker is NOT a convergence star; final converged step IS a star
    const midActive = asTraceRecord(
      midStep2Dec.data.find((trace) => trace.name?.startsWith('Paso activo'))
    );
    expect((midActive['marker'] as { symbol?: string }).symbol).toBe('circle');
    expect(midStep2Dec.data.find((trace) => trace.name === 'Convergencia')).toBeUndefined();

    const finalConverged = asTraceRecord(
      finalStep10DecDark.data.find((trace) => trace.name === 'Convergencia')
    );
    expect((finalConverged['marker'] as { symbol?: string }).symbol).toBe('star');

    // Solution marker (LU)
    const solutionTrace = asTraceRecord(
      midStep2Dec.data.find((trace) => trace.name === 'Solución')
    );
    expect((solutionTrace['marker'] as { symbol?: string }).symbol).toBe('star');
    expect(solutionTrace['x']).toEqual([2]);
    expect(solutionTrace['y']).toEqual([1]);
  });
});

describe('Planes3D (buildPlanes3DFigure)', () => {
  it('solves zero-coefficient planes on largest-magnitude axis, emits redundant/incompatible diagnostics, and preserves 3D scene uirevision', () => {
    const trajectoryPoints: TrajectoryPoint3D[] = [
      { iterationIndex: 0, point: [0, 0, 0] },
      { iterationIndex: 1, point: [1.5, 2.25, -0.75] },
    ];

    const light2Dec = buildPlanes3DFigure({
      coefficientMatrixA: [
        [4, 3, 0], // zero z-coefficient -> solves along largest-magnitude axis 'x'
        [0, 5, -1], // zero x-coefficient -> solves along 'y'
        [0, 0, 0], // redundant
        [0, 0, 0], // incompatible
      ],
      rightHandSideVectorB: [24, 10, 0, 7.5],
      gridResolution: 4,
      trajectoryPoints,
      activeStepIndex: 1,
      converged: true,
      solutionPoint: [3, 4, -5],
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    const dark10Dec = buildPlanes3DFigure({
      coefficientMatrixA: [
        [4, 3, 0],
        [0, 5, -1],
        [0, 0, 0],
        [0, 0, 0],
      ],
      rightHandSideVectorB: [24, 10, 0, 7.5],
      gridResolution: 4,
      trajectoryPoints,
      activeStepIndex: 0,
      converged: true,
      solutionPoint: [3, 4, -5],
      decimalDigits: 10,
      plotTheme: DARK_PLOT_THEME_FALLBACK,
    });

    const changedBounds = buildPlanes3DFigure({
      coefficientMatrixA: [
        [4, 3, 0],
        [0, 5, -1],
        [0, 0, 0],
        [0, 0, 0],
      ],
      rightHandSideVectorB: [24, 10, 0, 7.5],
      bounds: { xMin: -2, xMax: 8, yMin: -2, yMax: 8, zMin: -8, zMax: 2 },
      gridResolution: 4,
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    expect(light2Dec.validPlaneCount).toBe(2);
    expect(light2Dec.geometries[0]).toMatchObject({ classification: 'valid', solvedAxis: 'x' });
    expect(light2Dec.geometries[1]).toMatchObject({ classification: 'valid', solvedAxis: 'y' });

    const surfaceTraces = light2Dec.data.filter((trace) => trace.type === 'surface');
    expect(surfaceTraces).toHaveLength(2);
    expect(surfaceTraces[0]?.name).toBe('Plano 1');
    expect(surfaceTraces[1]?.name).toBe('Plano 2');
    expect(asTraceRecord(surfaceTraces[0])['showscale']).toBe(false);

    // Diagnostics for redundant & incompatible 3D rows
    expect(light2Dec.diagnostics).toHaveLength(2);
    expect(light2Dec.diagnostics[0]).toMatchObject({
      equationNumber: 3,
      classification: 'redundant',
    });
    expect(light2Dec.diagnostics[1]).toMatchObject({
      equationNumber: 4,
      classification: 'incompatible',
    });
    expect(light2Dec.diagnostics[1]?.description).toContain('7,50');

    // 3D trajectory + customdata + 3D solution marker
    const trajectory3D = asTraceRecord(
      light2Dec.data.find((trace) => trace.type === 'scatter3d' && trace.name === 'Trayectoria')
    );
    expect(trajectory3D['customdata']).toEqual([
      { kind: 'step', stepIndex: 0, iterationIndex: 0 },
      { kind: 'step', stepIndex: 1, iterationIndex: 1 },
    ]);
    expect((trajectory3D['text'] as string[])[1]).toContain('2,25');

    const solution3D = asTraceRecord(
      light2Dec.data.find((trace) => trace.type === 'scatter3d' && trace.name === 'Solución')
    );
    expect(solution3D['x']).toEqual([3]);
    expect(solution3D['y']).toEqual([4]);
    expect(solution3D['z']).toEqual([-5]);

    // Stable layout.uirevision AND scene.uirevision across step/decimal/theme changes
    const sceneLight = light2Dec.layout.scene as { uirevision?: string | number } | undefined;
    const sceneDark = dark10Dec.layout.scene as { uirevision?: string | number } | undefined;
    const sceneChanged = changedBounds.layout.scene as { uirevision?: string | number } | undefined;

    expect(light2Dec.layout.uirevision).toBe(dark10Dec.layout.uirevision);
    expect(sceneLight?.uirevision).toBe(sceneDark?.uirevision);
    expect(changedBounds.layout.uirevision).not.toBe(light2Dec.layout.uirevision);
    expect(sceneChanged?.uirevision).not.toBe(sceneLight?.uirevision);
  });
});

describe('ConvergencePlot (buildConvergenceFigure)', () => {
  it('preserves update order, omits absent updates in partial traces, emphasizes active step, and attaches customdata', () => {
    const partialSteps: (ConvergenceStepPoint | null | undefined)[] = [
      { iterationIndex: 0, stepIndex: 0, stateVectorX: [0, 0] },
      null,
      { iterationIndex: 1, stepIndex: 1, stateVectorX: [0.3333333333, 1.5] },
      { iterationIndex: 2, stepIndex: 2, stateVectorX: [0.95, Number.NaN] },
    ];

    const figure2Dec = buildConvergenceFigure({
      steps: partialSteps,
      activeStepIndex: 1,
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });
    const figure10Dec = buildConvergenceFigure({
      steps: partialSteps,
      activeStepIndex: 1,
      decimalDigits: 10,
      plotTheme: DARK_PLOT_THEME_FALLBACK,
    });

    expect(figure2Dec.hasData).toBe(true);
    // Independent axis scales (NOT 1:1)
    expect(figure2Dec.layout.yaxis?.scaleanchor).toBeUndefined();
    // Stable uirevision across decimal/theme changes
    expect(figure2Dec.layout.uirevision).toBe(figure10Dec.layout.uirevision);

    const x1Trace = asTraceRecord(figure2Dec.data[0]);
    const x2Trace = asTraceRecord(figure2Dec.data[1]);
    expect(x1Trace['name']).toBe('x₁');
    expect(x1Trace['x']).toEqual([0, 1, 2]);
    expect(x1Trace['y']).toEqual([0, 0.3333333333, 0.95]);
    expect(x1Trace['customdata']).toEqual([
      { kind: 'step', stepIndex: 0, iterationIndex: 0 },
      { kind: 'step', stepIndex: 1, iterationIndex: 1 },
      { kind: 'step', stepIndex: 2, iterationIndex: 2 },
    ]);

    // x2 cleanly omits the NaN update at k = 2
    expect(x2Trace['name']).toBe('x₂');
    expect(x2Trace['x']).toEqual([0, 1]);
    expect(x2Trace['y']).toEqual([0, 1.5]);

    // Active step emphasis: larger marker on active step, active highlight trace, vertical line shape
    const x1MarkerSizes = (x1Trace['marker'] as { size: number[] }).size;
    expect(x1MarkerSizes).toEqual([6, 10, 6]);
    expect(figure2Dec.data.some((trace) => trace.name === 'Paso activo (k = 1)')).toBe(true);
    expect(figure2Dec.layout.shapes).toHaveLength(1);
    expect(figure2Dec.layout.shapes?.[0]?.x0).toBe(1);

    // Spanish comma tooltip formatting at 2 vs 10 decimals
    expect((x1Trace['hovertext'] as string[])[1]).toContain('0,33');
    const x1Trace10Dec = asTraceRecord(figure10Dec.data[0]);
    expect((x1Trace10Dec['hovertext'] as string[])[1]).toContain('0,3333333333');

    // Empty input returns hasData = false
    const emptyFigure = buildConvergenceFigure({
      steps: [],
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });
    expect(emptyFigure.hasData).toBe(false);
    expect(emptyFigure.data).toHaveLength(0);
  });
});

describe('ErrorPlot (buildErrorPlotFigure)', () => {
  it('omits null seed errors, supports multi-series comparison, floors log y at NUMERIC_ZERO_TOLERANCE while preserving TRUE error in tooltip, and plots raw values in linear mode', () => {
    expect(DEFAULT_ERROR_PLOT_SCALE).toBe('log');

    const comparisonSeries: ErrorPlotSeries[] = [
      {
        id: 'jacobi',
        label: 'Jacobi',
        points: [
          { iterationIndex: 0, stepIndex: 0, stepError: null },
          { iterationIndex: 1, stepIndex: 1, stepError: 0.256789 },
          null,
          { iterationIndex: 2, stepIndex: 2, stepError: 0 },
        ],
      },
      {
        id: 'sor',
        label: 'SOR (ω = 1,25)',
        dash: 'dash',
        points: [
          { iterationIndex: 0, stepIndex: 0, stepError: null },
          { iterationIndex: 1, stepIndex: 1, stepError: 1e-15 },
        ],
      },
    ];

    const logFigure2Dec = buildErrorPlotFigure({
      series: comparisonSeries,
      scale: 'log',
      stoppingErrorTolerance: 1e-6,
      activeStepIndex: 1,
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    const logFigure10Dec = buildErrorPlotFigure({
      series: comparisonSeries,
      scale: 'log',
      stoppingErrorTolerance: 1e-6,
      activeStepIndex: 1,
      decimalDigits: 10,
      plotTheme: DARK_PLOT_THEME_FALLBACK,
    });

    const linearFigure = buildErrorPlotFigure({
      series: comparisonSeries,
      scale: 'linear',
      stoppingErrorTolerance: 1e-6,
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    expect(logFigure2Dec.hasData).toBe(true);
    expect(logFigure2Dec.layout.yaxis?.type).toBe('log');
    expect(linearFigure.layout.yaxis?.type).toBe('linear');

    const jacobiLog = asTraceRecord(logFigure2Dec.data[0]);
    const sorLog = asTraceRecord(logFigure2Dec.data[1]);
    expect(jacobiLog['name']).toBe('Jacobi');
    expect(sorLog['name']).toBe('SOR (ω = 1,25)');
    expect((sorLog['line'] as { dash?: string }).dash).toBe('dash');

    // Seed k=0 (null error) and absent null entry are omitted
    expect(jacobiLog['x']).toEqual([1, 2]);
    // Log floor applied on plotted y: 0 -> NUMERIC_ZERO_TOLERANCE, 1e-15 -> NUMERIC_ZERO_TOLERANCE
    expect(jacobiLog['y']).toEqual([0.256789, NUMERIC_ZERO_TOLERANCE]);
    expect(sorLog['y']).toEqual([NUMERIC_ZERO_TOLERANCE]);

    // CRITICAL ORACLE: tooltip preserves TRUE error ('0', NOT 1e-12) and formats decimals in Spanish
    const jacobiLogHover2 = jacobiLog['hovertext'] as string[];
    expect(jacobiLogHover2[0]).toContain('0,26');
    expect(jacobiLogHover2[1]).toContain('Error E⁽ᵏ⁾: 0');
    expect(jacobiLogHover2[1]).not.toContain('10^-12');

    const jacobiLogHover10 = asTraceRecord(logFigure10Dec.data[0])['hovertext'] as string[];
    expect(jacobiLogHover10[0]).toContain('0,2567890000');

    // Linear scale plots raw unfloored values
    const jacobiLinear = asTraceRecord(linearFigure.data[0]);
    const sorLinear = asTraceRecord(linearFigure.data[1]);
    expect(jacobiLinear['y']).toEqual([0.256789, 0]);
    expect(sorLinear['y']).toEqual([1e-15]);

    // Tolerance reference line + log10 annotation coordinate in log mode vs raw in linear mode
    expect(logFigure2Dec.layout.annotations?.[0]?.y).toBeCloseTo(Math.log10(1e-6), 12);
    expect(linearFigure.layout.annotations?.[0]?.y).toBe(1e-6);

    // Seed-only series produces hasData = false
    const seedOnlyFigure = buildErrorPlotFigure({
      series: [
        {
          id: 'only-seed',
          label: 'Jacobi',
          points: [{ iterationIndex: 0, stepIndex: 0, stepError: null }],
        },
      ],
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });
    expect(seedOnlyFigure.hasData).toBe(false);
    expect(seedOnlyFigure.data).toHaveLength(0);
  });
});

describe('ImplicitCurvesPlot (buildImplicitCurvesFigure & click routing)', () => {
  it('enforces exact Layer 0..4 stack, 1:1 axes, strict convergence star condition, domain-only uirevision, and click routing', () => {
    const sampledResult = sampleImplicitCurvesGrid(
      { xRange: [-3, 3], yRange: [-3, 3] },
      ([x, y]) => x * x + y * y - 4,
      ([x, y]) => Math.exp(x) - y - 1,
      8
    );
    expect(sampledResult.ok).toBe(true);
    if (!sampledResult.ok) {
      throw new Error('Expected implicit grid sampling to succeed.');
    }

    const trajectoryPoints: ImplicitTrajectoryPoint[] = [
      { iterationIndex: 0, stepIndex: 0, point: [1, 1] },
      { iterationIndex: 1, stepIndex: 1, point: [1.0512345678, 1.8123456789] },
      { iterationIndex: 2, stepIndex: 2, point: [1.0041687385, 1.729637287] },
    ];

    const convergedFinalLight = buildImplicitCurvesFigure({
      grid: sampledResult.value,
      xRange: [-3, 3],
      yRange: [-3, 3],
      domainRevision: 'domain-1',
      trajectoryPoints,
      activeStepIndex: 2,
      converged: true,
      decimalDigits: 2,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    const convergedMidDark = buildImplicitCurvesFigure({
      grid: sampledResult.value,
      xRange: [-3, 3],
      yRange: [-3, 3],
      domainRevision: 'domain-1',
      trajectoryPoints,
      activeStepIndex: 1,
      converged: true,
      decimalDigits: 10,
      plotTheme: DARK_PLOT_THEME_FALLBACK,
    });

    const unconvergedFinal = buildImplicitCurvesFigure({
      grid: sampledResult.value,
      xRange: [-3, 3],
      yRange: [-3, 3],
      domainRevision: 'domain-1',
      trajectoryPoints,
      activeStepIndex: 2,
      converged: false,
      decimalDigits: 6,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    const newDomainFigure = buildImplicitCurvesFigure({
      grid: sampledResult.value,
      xRange: [-4, 4],
      yRange: [-4, 4],
      domainRevision: 'domain-2',
      trajectoryPoints,
      activeStepIndex: 2,
      converged: true,
      decimalDigits: 6,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });

    // Layer 0: transparent zero heatmap
    const layer0 = asTraceRecord(convergedFinalLight.data[0]);
    expect(layer0['type']).toBe('heatmap');
    expect(layer0['opacity']).toBe(0);
    expect(layer0['showscale']).toBe(false);
    expect(layer0['hoverinfo']).toBe('none');
    const heatmapZ = layer0['z'] as number[][];
    expect(heatmapZ).toHaveLength(8);
    expect(heatmapZ[0]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);

    // Layers 1 & 2: level-0 contours with coloring='lines' and connectgaps=false
    const layer1 = asTraceRecord(convergedFinalLight.data[1]);
    const layer2 = asTraceRecord(convergedFinalLight.data[2]);
    for (const contourLayer of [layer1, layer2]) {
      expect(contourLayer['type']).toBe('contour');
      expect(contourLayer['connectgaps']).toBe(false);
      expect(contourLayer['showscale']).toBe(false);
      expect(contourLayer['contours']).toMatchObject({
        start: 0,
        end: 0,
        coloring: 'lines',
      });
    }
    expect(layer1['z']).toBe(sampledResult.value.equationOneValuesZ);
    expect(layer2['z']).toBe(sampledResult.value.equationTwoValuesZ);

    // Layer 3: trajectory up to activeStepIndex with iterationIndex metadata
    const layer3Final = asTraceRecord(convergedFinalLight.data[3]);
    expect(layer3Final['type']).toBe('scatter');
    expect(layer3Final['customdata']).toEqual([
      { kind: 'step', stepIndex: 0, iterationIndex: 0 },
      { kind: 'step', stepIndex: 1, iterationIndex: 1 },
      { kind: 'step', stepIndex: 2, iterationIndex: 2 },
    ]);
    expect((layer3Final['hovertext'] as string[])[1]).toContain('1,05');

    const layer3Mid10Dec = asTraceRecord(convergedMidDark.data[3]);
    expect(layer3Mid10Dec['x']).toEqual([1, 1.0512345678]);
    expect((layer3Mid10Dec['hovertext'] as string[])[1]).toContain('1,0512345678');

    // Layer 4: convergence star ONLY when converged at the final step
    const layer4ConvergedFinal = asTraceRecord(convergedFinalLight.data[4]);
    expect((layer4ConvergedFinal['marker'] as { symbol?: string }).symbol).toBe('star');

    const layer4ConvergedMid = asTraceRecord(convergedMidDark.data[4]);
    expect((layer4ConvergedMid['marker'] as { symbol?: string }).symbol).not.toBe('star');

    const layer4UnconvergedFinal = asTraceRecord(unconvergedFinal.data[4]);
    expect((layer4UnconvergedFinal['marker'] as { symbol?: string }).symbol).not.toBe('star');

    // 1:1 axes, zerolines, pan/scrollZoom
    expect(convergedFinalLight.layout.yaxis?.scaleanchor).toBe('x');
    expect(convergedFinalLight.layout.yaxis?.scaleratio).toBe(1);
    expect(convergedFinalLight.layout.xaxis?.zeroline).toBe(true);
    expect(convergedFinalLight.layout.yaxis?.zeroline).toBe(true);
    expect(convergedFinalLight.layout.dragmode).toBe('pan');
    expect(convergedFinalLight.config.scrollZoom).toBe(true);

    // uirevision depends ONLY on domainRevision (stable across step, decimals, theme)
    expect(convergedFinalLight.layout.uirevision).toBe('domain-1');
    expect(convergedMidDark.layout.uirevision).toBe('domain-1');
    expect(unconvergedFinal.layout.uirevision).toBe('domain-1');
    expect(newDomainFigure.layout.uirevision).toBe('domain-2');

    // Click routing: marker priority over surface, inside vs outside domain
    const domain = { xRange: [-3, 3] as [number, number], yRange: [-3, 3] as [number, number] };
    expect(
      resolveImplicitCurvesPlotClick(
        {
          points: [
            { curveNumber: 0, pointNumber: 0, pointIndex: 0, x: 1, y: 1 },
            {
              curveNumber: 3,
              pointNumber: 1,
              pointIndex: 1,
              x: 1.05,
              y: 1.81,
              customdata: { kind: 'step', stepIndex: 1, iterationIndex: 1 },
            },
          ],
        },
        domain
      )
    ).toEqual({ kind: 'step', stepIndex: 1, iterationIndex: 1 });

    expect(
      resolveImplicitCurvesPlotClick(
        { points: [{ curveNumber: 0, pointNumber: 0, pointIndex: 0, x: -1.5, y: 2.25 }] },
        domain
      )
    ).toEqual({ kind: 'seed', point: [-1.5, 2.25] });

    expect(
      resolveImplicitCurvesPlotClick(
        { points: [{ curveNumber: 0, pointNumber: 0, pointIndex: 0, x: 5.5, y: 0 }] },
        domain
      )
    ).toBeNull();

    // Null grid fallback & discontinuity note in Spanish
    const emptyImplicit = buildImplicitCurvesFigure({
      grid: null,
      xRange: [-5, 5],
      yRange: [-5, 5],
      domainRevision: 'empty',
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
    });
    expect(emptyImplicit.hasData).toBe(false);
    expect(emptyImplicit.data).toHaveLength(0);
    expect(IMPLICIT_DISCONTINUITY_NOTE_ES).toContain('tan(x)');
    expect(IMPLICIT_DISCONTINUITY_NOTE_ES).toContain('π/2');
  });
});
