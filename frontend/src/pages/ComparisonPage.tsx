import { useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  Eraser,
  GitCompareArrows,
  ShieldAlert,
  Sparkles,
  Table2,
} from 'lucide-react';
import { solveWithGaussSeidelOrSor } from '@cranalisis/backend/methods/gaussSeidelSor';
import { solveWithJacobi } from '@cranalisis/backend/methods/jacobi';
import { getLinearPresetsForRoute } from '@cranalisis/backend/presets/linearPresets';
import {
  type DiagonalDominanceReorderResult,
  type IterationRow,
  type IterativeTrace,
  type LinearPresetId,
  type LinearSystemPreset,
  type Matrix,
  type MethodError,
  type PartialIterativeTrace,
  type Result,
  type Vector,
} from '@cranalisis/backend/types';
import { formatMethodError } from '@/format/formatErrors';
import { formatNumber, formatTupleVector } from '@/format/formatNumber';
import { ErrorPlot, type ErrorPlotSeries } from '@/components/charts/ErrorPlot';
import { Plot, type PlotlyData, type PlotlyLayout } from '@/components/charts/Plot';
import {
  ChartSurface,
  DEFAULT_PLOTLY_CONFIG,
  buildBaseAxisLayout,
  buildBasePlotlyLayout,
  getPlotSeriesColor,
} from '@/components/charts/plotShared';
import { MethodWorkspaceLayout, Panel } from '@/components/layout/Panel';
import { DiagonalDominanceBadge } from '@/components/math/DiagonalDominanceBadge';
import { MatrixInput } from '@/components/math/MatrixInput';
import { MethodErrorAlert } from '@/components/math/MethodErrorAlert';
import {
  evaluateLiveRelaxationOmega,
  RelaxationFactorControl,
} from '@/components/math/RelaxationFactorControl';
import { VectorInput } from '@/components/math/VectorInput';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ContinuousTabs, type ContinuousTabItem } from '@/components/ui/continuous-tabs';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { PlotThemeTokens } from '@/hooks/usePlotTheme';
import { cn } from '@/lib/utils';
import {
  applyRowPermutationToGaussSeidelSorDraft,
  buildGaussSeidelSorDraftFromPreset,
  createDefaultGaussSeidelSorDraft,
  parseGaussSeidelSorDraftInputs,
  resizeGaussSeidelSorDraft,
  type GaussSeidelSorDraftState,
} from './GaussSeidelSorPage';
import { computeLiveDiagonalDiagnosis, extractIterativeRows } from './JacobiPage';

export const SOR_SWEEP_OMEGA_TICKS: readonly number[] = Array.from(
  { length: 39 },
  (_, index) => 5 + index * 5
); // 5, 10, ..., 195 hundredths

export const NO_CONVERGENT_SWEEP_MESSAGE_ES = 'Ningún valor del barrido convergió';

const COMPARISON_VIEW_TABS: readonly ContinuousTabItem[] = [
  { id: 'table', label: 'Tabla', icon: <Table2 className="size-4" /> },
  { id: 'charts', label: 'Gráficos', icon: <Compass className="size-4" /> },
];

const COMPARISON_PRESET_LABELS: Partial<Record<LinearPresetId, string>> = {
  'sor-clasico': 'SOR clásico (78 / 32 / 15)',
  'sor-tolerancia': 'SOR tolerancia (ε = 0,02)',
  'gs-electronica': 'Electrónica 3×3',
  'jacobi-dominante': 'Jacobi dominante',
  'jacobi-reordenar': 'Jacobi a reordenar',
};

export type ComparisonSeriesStatus = 'TOLERANCE' | 'MAX_ITER' | 'FAILED';

export interface ConfirmedComparisonLinearInputs {
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  initialGuessVector: Vector;
  stoppingErrorTolerance: number;
  maximumIterationCount: number;
}

export interface ComparisonSeriesEntry {
  seriesId: 'jacobi' | 'gauss-seidel' | 'sor-selected';
  relaxationFactorOmega: number | null;
  status: ComparisonSeriesStatus;
  completedIterationCount: number;
  lastApproximation: Vector | null;
  lastStepError: number | null;
  residualInfinityNorm: number | null;
  error: MethodError | null;
  iterations: readonly IterationRow[];
}

export interface SorSweepSample {
  omegaTickHundredths: number;
  relaxationFactorOmega: number;
  status: ComparisonSeriesStatus;
  completedIterationCount: number;
  lastStepError: number | null;
  error: MethodError | null;
}

export interface SorSweepSummary {
  samples: SorSweepSample[];
  optimalSample: SorSweepSample | null;
  convergedCount: number;
  maxIterCount: number;
  failedCount: number;
}

export interface ComparisonExecutionState {
  sweepId: number;
  seriesRevision: number;
  confirmedLinearInputs: ConfirmedComparisonLinearInputs;
  confirmedOmega: number;
  linearDraftSignature: string;
  series: [ComparisonSeriesEntry, ComparisonSeriesEntry, ComparisonSeriesEntry];
  sweep: SorSweepSummary;
}

function summarizeIterativeResult(
  seriesId: ComparisonSeriesEntry['seriesId'],
  relaxationFactorOmega: number | null,
  result: Result<IterativeTrace, PartialIterativeTrace>
): ComparisonSeriesEntry {
  const iterations = extractIterativeRows(result);
  const completedIterationCount = Math.max(0, iterations.length - 1);
  const lastRow = iterations[iterations.length - 1];

  if (result.ok) {
    return {
      seriesId,
      relaxationFactorOmega,
      status: result.value.stopReason,
      completedIterationCount,
      lastApproximation: result.value.solutionVectorX,
      lastStepError: lastRow?.stepErrorInfinityNorm ?? null,
      residualInfinityNorm: result.value.residualInfinityNorm,
      error: null,
      iterations,
    };
  }

  return {
    seriesId,
    relaxationFactorOmega,
    status: 'FAILED',
    completedIterationCount,
    lastApproximation: lastRow?.stateVectorX ?? null,
    lastStepError: lastRow?.stepErrorInfinityNorm ?? null,
    residualInfinityNorm: null,
    error: result.error,
    iterations,
  };
}

export function formatComparisonSeriesLabel(
  entry: Pick<ComparisonSeriesEntry, 'seriesId' | 'relaxationFactorOmega'>,
  decimalDigits: number
): string {
  switch (entry.seriesId) {
    case 'jacobi':
      return 'Jacobi';
    case 'gauss-seidel':
      return 'Gauss–Seidel (ω = 1)';
    case 'sor-selected': {
      const omegaValue = entry.relaxationFactorOmega ?? 1;
      return `SOR elegido (ω = ${formatNumber(omegaValue, decimalDigits).text})`;
    }
  }
}

export function runThreeMethodComparison(
  inputs: ConfirmedComparisonLinearInputs,
  selectedOmega: number
): [ComparisonSeriesEntry, ComparisonSeriesEntry, ComparisonSeriesEntry] {
  const options = {
    stoppingErrorTolerance: inputs.stoppingErrorTolerance,
    maximumIterationCount: inputs.maximumIterationCount,
  };

  const jacobiResult = solveWithJacobi(
    inputs.coefficientMatrixA,
    inputs.rightHandSideVectorB,
    inputs.initialGuessVector,
    options
  );

  const gaussSeidelResult = solveWithGaussSeidelOrSor(
    inputs.coefficientMatrixA,
    inputs.rightHandSideVectorB,
    inputs.initialGuessVector,
    { ...options, relaxationFactorOmega: 1 }
  );

  const selectedSorResult = solveWithGaussSeidelOrSor(
    inputs.coefficientMatrixA,
    inputs.rightHandSideVectorB,
    inputs.initialGuessVector,
    { ...options, relaxationFactorOmega: selectedOmega }
  );

  return [
    summarizeIterativeResult('jacobi', null, jacobiResult),
    summarizeIterativeResult('gauss-seidel', 1, gaussSeidelResult),
    summarizeIterativeResult('sor-selected', selectedOmega, selectedSorResult),
  ];
}

/**
 * Selects the optimal convergent sweep sample: minimum completed iterations,
 * breaking ties in favor of the smallest ω (context.md §3.4).
 */
export function selectOptimalSweepSample(
  samples: readonly SorSweepSample[]
): SorSweepSample | null {
  let optimal: SorSweepSample | null = null;
  for (const sample of samples) {
    if (sample.status !== 'TOLERANCE') {
      continue;
    }
    if (
      optimal === null ||
      sample.completedIterationCount < optimal.completedIterationCount ||
      (sample.completedIterationCount === optimal.completedIterationCount &&
        sample.relaxationFactorOmega < optimal.relaxationFactorOmega)
    ) {
      optimal = sample;
    }
  }
  return optimal;
}

/**
 * Evaluates SOR over the canonical 39 ticks 5, 10, ..., 195 hundredths in ascending
 * order, preserving status (TOLERANCE / MAX_ITER / FAILED), MethodError, and accepted
 * update counts from partial traces (context.md §3.4).
 */
export function runSorOmegaSweep(inputs: ConfirmedComparisonLinearInputs): SorSweepSummary {
  const samples: SorSweepSample[] = [];
  let convergedCount = 0;
  let maxIterCount = 0;
  let failedCount = 0;

  for (const omegaTickHundredths of SOR_SWEEP_OMEGA_TICKS) {
    const relaxationFactorOmega = omegaTickHundredths / 100;
    const result = solveWithGaussSeidelOrSor(
      inputs.coefficientMatrixA,
      inputs.rightHandSideVectorB,
      inputs.initialGuessVector,
      {
        stoppingErrorTolerance: inputs.stoppingErrorTolerance,
        maximumIterationCount: inputs.maximumIterationCount,
        relaxationFactorOmega,
      }
    );

    const iterations = extractIterativeRows(result);
    const completedIterationCount = Math.max(0, iterations.length - 1);
    const lastRow = iterations[iterations.length - 1];

    if (result.ok) {
      if (result.value.stopReason === 'TOLERANCE') {
        convergedCount += 1;
      } else {
        maxIterCount += 1;
      }
      samples.push({
        omegaTickHundredths,
        relaxationFactorOmega,
        status: result.value.stopReason,
        completedIterationCount,
        lastStepError: lastRow?.stepErrorInfinityNorm ?? null,
        error: null,
      });
    } else {
      failedCount += 1;
      samples.push({
        omegaTickHundredths,
        relaxationFactorOmega,
        status: 'FAILED',
        completedIterationCount,
        lastStepError: lastRow?.stepErrorInfinityNorm ?? null,
        error: result.error,
      });
    }
  }

  return {
    samples,
    optimalSample: selectOptimalSweepSample(samples),
    convergedCount,
    maxIterCount,
    failedCount,
  };
}

export function buildSorSweepFigure({
  sweep,
  selectedOmega,
  decimalDigits,
  plotTheme,
  uiRevision,
}: {
  sweep: SorSweepSummary;
  selectedOmega: number;
  decimalDigits: number;
  plotTheme: PlotThemeTokens;
  uiRevision: string | number;
}): { data: PlotlyData[]; layout: Partial<PlotlyLayout> } {
  const xValues = sweep.samples.map((sample) => sample.relaxationFactorOmega);
  const yValues: (number | null)[] = sweep.samples.map((sample) =>
    sample.status === 'TOLERANCE' ? sample.completedIterationCount : null
  );
  const hoverTexts = sweep.samples.map((sample) => {
    const omegaText = formatNumber(sample.relaxationFactorOmega, decimalDigits).text;
    if (sample.status === 'TOLERANCE') {
      return `ω = ${omegaText}<br>Estado: Convergió (TOLERANCE)<br>Iteraciones: ${sample.completedIterationCount}`;
    }
    if (sample.status === 'MAX_ITER') {
      return `ω = ${omegaText}<br>Estado: Tope alcanzado (MAX_ITER)<br>Iteraciones: ${sample.completedIterationCount}`;
    }
    const reasonText =
      sample.error !== null ? formatMethodError(sample.error, decimalDigits).title : 'Fallo';
    return `ω = ${omegaText}<br>Estado: Fallido (${reasonText})<br>Actualizaciones aceptadas: ${sample.completedIterationCount}`;
  });

  const data: PlotlyData[] = [
    {
      type: 'scatter',
      mode: 'lines+markers',
      name: 'Iteraciones hasta converger',
      x: xValues,
      y: yValues,
      text: hoverTexts,
      hovertemplate: '%{text}<extra></extra>',
      connectgaps: false,
      line: {
        color: plotTheme.pivotHex,
        width: 2.5,
      },
      marker: {
        size: 6,
        color: plotTheme.pivotHex,
      },
    },
  ];

  if (sweep.optimalSample !== null) {
    const optimal = sweep.optimalSample;
    data.push({
      type: 'scatter',
      mode: 'markers',
      name: `Óptimo (ω = ${formatNumber(optimal.relaxationFactorOmega, 2).text})`,
      x: [optimal.relaxationFactorOmega],
      y: [optimal.completedIterationCount],
      text: [
        `Óptimo del barrido<br>ω = ${formatNumber(optimal.relaxationFactorOmega, decimalDigits).text}<br>Iteraciones: ${optimal.completedIterationCount}`,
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
    uiRevision,
    showLegend: true,
  });
  const baseAxis = buildBaseAxisLayout(plotTheme);

  const layout: Partial<PlotlyLayout> = {
    ...baseLayout,
    xaxis: {
      ...baseAxis,
      title: {
        text: 'Factor de relajación ω',
        font: { color: plotTheme.foregroundHex, size: 12 },
      },
      range: [0, 2],
    },
    yaxis: {
      ...baseAxis,
      title: {
        text: 'Iteraciones hasta converger',
        font: { color: plotTheme.foregroundHex, size: 12 },
      },
      rangemode: 'tozero',
    },
    shapes: [
      {
        type: 'line',
        xref: 'x',
        yref: 'paper',
        x0: selectedOmega,
        x1: selectedOmega,
        y0: 0,
        y1: 1,
        line: {
          color: plotTheme.modifiedHex,
          width: 1.5,
          dash: 'dash',
        },
      },
    ],
  };

  return { data, layout };
}

function serializeLinearInputsSignature(draft: GaussSeidelSorDraftState): string {
  const matrixKey = draft.matrixCells
    .slice(0, draft.dimension)
    .map((row) => row.slice(0, draft.dimension).map((cell) => cell.trim()).join(','))
    .join(';');
  const rhsKey = draft.rhsCells
    .slice(0, draft.dimension)
    .map((cell) => cell.trim())
    .join(',');
  const seedKey = draft.seedCells
    .slice(0, draft.dimension)
    .map((cell) => cell.trim())
    .join(',');
  return `${draft.dimension}|${matrixKey}|${rhsKey}|${seedKey}|${draft.toleranceText.trim()}|${draft.maxIterationsText.trim()}`;
}

function isScalarFieldInvalid(
  error: MethodError | null,
  field: 'stoppingErrorTolerance' | 'maximumIterationCount'
): boolean {
  return error !== null && error.code === 'INVALID_INPUT' && error.field === field;
}

function renderStatusBadge(status: ComparisonSeriesStatus) {
  if (status === 'TOLERANCE') {
    return (
      <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)]">
        <CheckCircle2 aria-hidden="true" className="size-3" />
        Convergió
      </Badge>
    );
  }
  if (status === 'MAX_ITER') {
    return (
      <Badge className="bg-[var(--color-warning)] text-[var(--color-on-highlight)]">
        <AlertTriangle aria-hidden="true" className="size-3" />
        MAX_ITER
      </Badge>
    );
  }
  return (
    <Badge variant="destructive">
      <ShieldAlert aria-hidden="true" className="size-3" />
      Fallido
    </Badge>
  );
}

export interface ComparisonPageProps {
  decimalDigits: number;
  plotTheme: PlotThemeTokens;
}

export function ComparisonPage({ decimalDigits, plotTheme }: ComparisonPageProps) {
  const baseId = useId();
  const toleranceInputId = `${baseId}-tolerance`;
  const maxIterInputId = `${baseId}-max-iter`;
  const formErrorAlertId = `${baseId}-form-error`;

  const comparisonPresets = useMemo(
    () => [
      ...getLinearPresetsForRoute('#/gauss-seidel'),
      ...getLinearPresetsForRoute('#/jacobi'),
    ],
    []
  );

  const [draft, setDraft] = useState<GaussSeidelSorDraftState>(() => {
    const initial = createDefaultGaussSeidelSorDraft();
    return { ...initial, omegaText: '1.25' };
  });
  const [validationError, setValidationError] = useState<MethodError | null>(null);
  const [comparison, setComparison] = useState<ComparisonExecutionState | null>(null);
  const [activeTabId, setActiveTabId] = useState<string>('table');

  const liveOmega = useMemo(() => evaluateLiveRelaxationOmega(draft.omegaText), [draft.omegaText]);

  const liveDiagnosis = useMemo(
    () => computeLiveDiagonalDiagnosis(draft.dimension, draft.matrixCells, draft.rhsCells),
    [draft.dimension, draft.matrixCells, draft.rhsCells]
  );

  const currentLinearSignature = useMemo(() => serializeLinearInputsSignature(draft), [draft]);
  const areLinearInputsStale =
    comparison !== null && comparison.linearDraftSignature !== currentLinearSignature;

  const handleLoadPreset = (preset: LinearSystemPreset) => {
    setDraft(buildGaussSeidelSorDraftFromPreset(preset));
    setValidationError(null);
    setComparison(null);
  };

  const handleResetAll = () => {
    const fresh = createDefaultGaussSeidelSorDraft();
    setDraft({ ...fresh, omegaText: '1.25' });
    setValidationError(null);
    setComparison(null);
    setActiveTabId('table');
  };

  const handleApplyReorder = (
    reorderResult: Extract<DiagonalDominanceReorderResult, { ok: true }>
  ) => {
    setValidationError(null);
    setDraft((previous) =>
      applyRowPermutationToGaussSeidelSorDraft(previous, reorderResult.rowPermutationFromOriginal)
    );
  };

  const handleCalculateAll = () => {
    const parsed = parseGaussSeidelSorDraftInputs(draft);
    if (!parsed.ok) {
      setValidationError(parsed.error);
      setComparison(null);
      return;
    }

    setValidationError(null);
    const confirmedLinearInputs: ConfirmedComparisonLinearInputs = {
      coefficientMatrixA: parsed.value.coefficientMatrixA,
      rightHandSideVectorB: parsed.value.rightHandSideVectorB,
      initialGuessVector: parsed.value.initialGuessVector,
      stoppingErrorTolerance: parsed.value.stoppingErrorTolerance,
      maximumIterationCount: parsed.value.maximumIterationCount,
    };
    const confirmedOmega = parsed.value.relaxationFactorOmega;

    const series = runThreeMethodComparison(confirmedLinearInputs, confirmedOmega);
    const sweep = runSorOmegaSweep(confirmedLinearInputs);

    setComparison((previous) => ({
      sweepId: (previous?.sweepId ?? 0) + 1,
      seriesRevision: (previous?.seriesRevision ?? 0) + 1,
      confirmedLinearInputs,
      confirmedOmega,
      linearDraftSignature: serializeLinearInputsSignature(draft),
      series,
      sweep,
    }));
  };

  /**
   * Committing ω (pointer up, keyboard commit, Enter, or blur) re-evaluates ONLY
   * the three comparison series over the confirmed linear inputs while preserving
   * the existing 39-sample SOR sweep intact (context.md §3.4, 14-comparison.md).
   */
  const handleCommitOmega = (committedOmegaText: string) => {
    if (comparison === null) {
      return;
    }
    const evaluated = evaluateLiveRelaxationOmega(committedOmegaText);
    if (!evaluated.valid) {
      setValidationError(evaluated.error);
      return;
    }
    setValidationError(null);
    const exactOmega = evaluated.value;
    if (Math.abs(exactOmega - comparison.confirmedOmega) < 1e-15) {
      return;
    }

    const updatedSeries = runThreeMethodComparison(comparison.confirmedLinearInputs, exactOmega);
    setComparison((previous) => {
      if (previous === null) {
        return null;
      }
      return {
        ...previous,
        seriesRevision: previous.seriesRevision + 1,
        confirmedOmega: exactOmega,
        series: updatedSeries,
      };
    });
  };

  const handleSelectOptimalOmega = () => {
    if (comparison === null || comparison.sweep.optimalSample === null) {
      return;
    }
    const optimalText = comparison.sweep.optimalSample.relaxationFactorOmega.toFixed(2);
    setDraft((previous) => ({ ...previous, omegaText: optimalText }));
    handleCommitOmega(optimalText);
  };

  const multiSeriesErrorPlotData: ErrorPlotSeries[] = useMemo(() => {
    if (comparison === null) {
      return [];
    }
    const dashes: readonly ('solid' | 'dash' | 'dot')[] = ['dot', 'dash', 'solid'];
    return comparison.series.map((entry, index) => ({
      id: entry.seriesId,
      label: formatComparisonSeriesLabel(entry, decimalDigits),
      colorHex: getPlotSeriesColor(plotTheme, index),
      dash: dashes[index] ?? 'solid',
      points: entry.iterations.map((row, stepIndex) => ({
        iterationIndex: row.iterationIndex,
        stepIndex,
        stepError: row.stepErrorInfinityNorm,
      })),
    }));
  }, [comparison, decimalDigits, plotTheme]);

  const sweepFigure = useMemo(() => {
    if (comparison === null) {
      return null;
    }
    return buildSorSweepFigure({
      sweep: comparison.sweep,
      selectedOmega: comparison.confirmedOmega,
      decimalDigits,
      plotTheme,
      uiRevision: `sor-sweep-${comparison.sweepId}`,
    });
  }, [comparison, decimalDigits, plotTheme]);

  const isToleranceInvalid = isScalarFieldInvalid(validationError, 'stoppingErrorTolerance');
  const isMaxIterInvalid = isScalarFieldInvalid(validationError, 'maximumIterationCount');

  const inputsColumn = (
    <>
      <Panel
        title="Ejemplos precargados"
        description="Cargue cualquier sistema iterativo para comparar Jacobi, Gauss–Seidel y SOR."
        action={<BookOpen aria-hidden="true" className="size-4 text-muted-foreground" />}
      >
        <div className="flex flex-wrap gap-2">
          {comparisonPresets.map((preset) => {
            const isSelected = draft.selectedPresetId === preset.id;
            return (
              <Button
                key={preset.id}
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleLoadPreset(preset)}
              >
                {COMPARISON_PRESET_LABELS[preset.id] ?? preset.id}
              </Button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Entrada compartida de comparación"
        description="Jacobi, Gauss–Seidel (ω = 1), SOR elegido y el barrido comparten estos datos."
      >
        <div className="flex flex-col gap-4">
          <MatrixInput
            dimension={draft.dimension}
            matrixCells={draft.matrixCells}
            rhsCells={draft.rhsCells}
            onDimensionChange={(nextDimension) => {
              setValidationError(null);
              setDraft((previous) => resizeGaussSeidelSorDraft(previous, nextDimension));
            }}
            onMatrixCellChange={(rowIndex, columnIndex, nextValue) => {
              setValidationError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                lastAppliedPermutation: null,
                matrixCells: previous.matrixCells.map((row, currentRowIndex) =>
                  currentRowIndex === rowIndex
                    ? row.map((cell, currentColumnIndex) =>
                        currentColumnIndex === columnIndex ? nextValue : cell
                      )
                    : row
                ),
              }));
            }}
            onRhsCellChange={(rowIndex, nextValue) => {
              setValidationError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                lastAppliedPermutation: null,
                rhsCells: previous.rhsCells.map((cell, currentRowIndex) =>
                  currentRowIndex === rowIndex ? nextValue : cell
                ),
              }));
            }}
            onApplyPaste={(matrixCells, rhsCells) => {
              setValidationError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                lastAppliedPermutation: null,
                matrixCells,
                rhsCells,
              }));
            }}
            error={validationError}
            errorElementId={validationError !== null ? formErrorAlertId : undefined}
          />

          {liveDiagnosis !== null ? (
            <DiagonalDominanceBadge
              report={liveDiagnosis.dominanceReport}
              reorderResult={liveDiagnosis.reorderResult}
              relaxationFactorOmega={liveOmega.valid ? liveOmega.value : undefined}
              appliedPermutation={draft.lastAppliedPermutation}
              onApplyReorder={handleApplyReorder}
              decimalDigits={decimalDigits}
            />
          ) : null}

          <Separator />

          <RelaxationFactorControl
            omegaText={draft.omegaText}
            onOmegaTextChange={(nextOmegaText) => {
              setValidationError(null);
              setDraft((previous) => ({ ...previous, omegaText: nextOmegaText }));
            }}
            onCommitOmegaText={handleCommitOmega}
            error={validationError}
            errorElementId={validationError !== null ? formErrorAlertId : undefined}
          />

          <VectorInput
            values={draft.seedCells}
            onValueChange={(entryIndex, nextValue) => {
              setValidationError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                seedCells: previous.seedCells.map((cell, index) =>
                  index === entryIndex ? nextValue : cell
                ),
              }));
            }}
            onResetToZeros={() => {
              setValidationError(null);
              setDraft((previous) => ({
                ...previous,
                seedCells: Array.from({ length: previous.dimension }, () => '0'),
              }));
            }}
            error={validationError}
            errorElementId={validationError !== null ? formErrorAlertId : undefined}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={toleranceInputId} className="text-xs text-muted-foreground">
                Tolerancia (ε)
              </Label>
              <Input
                id={toleranceInputId}
                type="text"
                inputMode="decimal"
                value={draft.toleranceText}
                aria-invalid={isToleranceInvalid}
                aria-describedby={isToleranceInvalid ? formErrorAlertId : undefined}
                onChange={(event) => {
                  setValidationError(null);
                  setDraft((previous) => ({ ...previous, toleranceText: event.target.value }));
                }}
                className="text-right text-sm tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={maxIterInputId} className="text-xs text-muted-foreground">
                Máximo de iteraciones
              </Label>
              <Input
                id={maxIterInputId}
                type="text"
                inputMode="numeric"
                value={draft.maxIterationsText}
                aria-invalid={isMaxIterInvalid}
                aria-describedby={isMaxIterInvalid ? formErrorAlertId : undefined}
                onChange={(event) => {
                  setValidationError(null);
                  setDraft((previous) => ({ ...previous, maxIterationsText: event.target.value }));
                }}
                className="text-right text-sm tabular-nums"
              />
            </div>
          </div>

          {validationError !== null ? (
            <MethodErrorAlert
              id={formErrorAlertId}
              error={validationError}
              decimalDigits={decimalDigits}
            />
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="button" onClick={handleCalculateAll} className="flex-1 sm:flex-none">
              <Calculator data-icon="inline-start" />
              Calcular y barrer ω
            </Button>
            <Button type="button" variant="outline" onClick={handleResetAll}>
              <Eraser data-icon="inline-start" />
              Limpiar
            </Button>
          </div>
        </div>
      </Panel>
    </>
  );

  const resultsColumn =
    comparison === null ? (
      <Panel
        title="Comparación de métodos y barrido SOR"
        description="Compare Jacobi, Gauss–Seidel (ω = 1), SOR elegido y las 39 muestras de ω ∈ [0,05; 1,95]."
      >
        <Empty className="border border-dashed border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GitCompareArrows />
            </EmptyMedia>
            <EmptyTitle>Listo para comparar</EmptyTitle>
            <EmptyDescription>
              Cargue un ejemplo (como <strong>SOR clásico</strong>) o configure su sistema y pulse{' '}
              <strong>Calcular y barrer ω</strong>.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Panel>
    ) : (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ContinuousTabs
            tabs={COMPARISON_VIEW_TABS}
            value={activeTabId}
            onValueChange={setActiveTabId}
            ariaLabel="Vistas de comparación"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="tabular-nums">
              Barrido: {comparison.sweep.samples.length} muestras
            </Badge>
            {comparison.sweep.optimalSample !== null ? (
              <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)] tabular-nums">
                <Award aria-hidden="true" className="size-3.5" />
                Óptimo: ω = {formatNumber(comparison.sweep.optimalSample.relaxationFactorOmega, 2).text}{' '}
                ({comparison.sweep.optimalSample.completedIterationCount} iter.)
              </Badge>
            ) : (
              <Badge variant="secondary">{NO_CONVERGENT_SWEEP_MESSAGE_ES}</Badge>
            )}
            {areLinearInputsStale ? (
              <Badge variant="secondary">Entrada lineal modificada sin recalcular</Badge>
            ) : null}
          </div>
        </div>

        {comparison.sweep.optimalSample !== null ? (
          <Alert className="border-[var(--color-converged)]/40 bg-card">
            <Award className="text-[var(--color-converged)]" />
            <AlertTitle className="line-clamp-none text-foreground">
              Factor óptimo del barrido: ω ={' '}
              {formatNumber(comparison.sweep.optimalSample.relaxationFactorOmega, 2).text} (
              {comparison.sweep.optimalSample.completedIterationCount}{' '}
              {comparison.sweep.optimalSample.completedIterationCount === 1
                ? 'actualización'
                : 'actualizaciones'}
              )
            </AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>
                De las 39 muestras (0,05 a 1,95): {comparison.sweep.convergedCount} convergieron,{' '}
                {comparison.sweep.maxIterCount} llegaron a MAX_ITER y {comparison.sweep.failedCount}{' '}
                fallaron. En empate gana el menor ω.
              </span>
              {Math.abs(
                comparison.confirmedOmega - comparison.sweep.optimalSample.relaxationFactorOmega
              ) > 1e-9 ? (
                <Button type="button" variant="outline" size="xs" onClick={handleSelectOptimalOmega}>
                  <Sparkles data-icon="inline-start" />
                  Usar ω óptimo
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert className="border-[var(--color-warning)]/40 bg-card">
            <AlertTriangle className="text-[var(--color-warning)]" />
            <AlertTitle className="line-clamp-none text-[var(--color-warning)]">
              {NO_CONVERGENT_SWEEP_MESSAGE_ES}
            </AlertTitle>
            <AlertDescription>
              Ninguna de las 39 muestras del barrido alcanzó la tolerancia ε ={' '}
              {formatNumber(comparison.confirmedLinearInputs.stoppingErrorTolerance, decimalDigits).text}{' '}
              ({comparison.sweep.maxIterCount} en MAX_ITER, {comparison.sweep.failedCount} fallidas).
            </AlertDescription>
          </Alert>
        )}

        {activeTabId === 'table' ? (
          <div className="flex flex-col gap-4">
            <Panel
              title="Resumen comparativo (3 series)"
              description="Al confirmar ω en el control de relajación, las series se actualizan sin recalcular el barrido."
            >
              <div className="rounded-lg border border-border bg-card">
                <Table className="tabular-nums">
                  <TableCaption className="sr-only">
                    Comparación de Jacobi, Gauss–Seidel y SOR elegido
                  </TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-3 text-xs font-semibold text-muted-foreground">
                        Método
                      </TableHead>
                      <TableHead className="px-3 text-xs font-semibold text-muted-foreground">
                        Estado
                      </TableHead>
                      <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                        Iteraciones
                      </TableHead>
                      <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                        Último error
                      </TableHead>
                      <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                        Residuo ‖Ax − b‖∞
                      </TableHead>
                      <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                        Última aproximación
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {comparison.series.map((entry) => (
                      <TableRow key={entry.seriesId}>
                        <TableCell className="px-3 font-medium text-foreground">
                          <div className="flex flex-col gap-0.5">
                            <span>{formatComparisonSeriesLabel(entry, decimalDigits)}</span>
                            {entry.error !== null ? (
                              <span className="text-xs font-normal text-destructive">
                                {formatMethodError(entry.error, decimalDigits).title}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="px-3">{renderStatusBadge(entry.status)}</TableCell>
                        <TableCell className="px-3 text-right font-semibold">
                          {entry.completedIterationCount}
                        </TableCell>
                        <TableCell className="px-3 text-right text-muted-foreground">
                          {entry.lastStepError !== null
                            ? formatNumber(entry.lastStepError, decimalDigits).text
                            : '—'}
                        </TableCell>
                        <TableCell className="px-3 text-right text-muted-foreground">
                          {entry.residualInfinityNorm !== null
                            ? formatNumber(entry.residualInfinityNorm, decimalDigits).text
                            : '—'}
                        </TableCell>
                        <TableCell className="px-3 text-right font-mono text-xs">
                          {entry.lastApproximation !== null
                            ? formatTupleVector(entry.lastApproximation, decimalDigits).text
                            : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Panel>

            <Panel
              title="Detalle del barrido de relajación (ω = 0,05 … 1,95)"
              description="Muestras en pasos de 0,05. Las muestras agotadas o fallidas conservan su motivo y conteo aceptado."
            >
              <div className="rounded-lg border border-border bg-card">
                <ScrollArea className="max-h-[380px]">
                  <Table className="tabular-nums">
                    <TableCaption className="sr-only">
                      Resultados detallados del barrido SOR
                    </TableCaption>
                    <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="px-3 text-xs font-semibold text-muted-foreground">
                          ω
                        </TableHead>
                        <TableHead className="px-3 text-xs font-semibold text-muted-foreground">
                          Estado
                        </TableHead>
                        <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                          Actualizaciones
                        </TableHead>
                        <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                          Último error
                        </TableHead>
                        <TableHead className="px-3 text-xs font-semibold text-muted-foreground">
                          Observación
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {comparison.sweep.samples.map((sample) => {
                        const isOptimal =
                          comparison.sweep.optimalSample?.omegaTickHundredths ===
                          sample.omegaTickHundredths;

                        return (
                          <TableRow
                            key={`sweep-${sample.omegaTickHundredths}`}
                            className={cn(isOptimal && 'bg-accent/60 font-medium')}
                          >
                            <TableCell className="px-3">
                              <div className="flex items-center gap-2">
                                <span>{formatNumber(sample.relaxationFactorOmega, 2).text}</span>
                                {isOptimal ? <Badge variant="default">Óptimo</Badge> : null}
                              </div>
                            </TableCell>
                            <TableCell className="px-3">{renderStatusBadge(sample.status)}</TableCell>
                            <TableCell className="px-3 text-right">
                              {sample.completedIterationCount}
                            </TableCell>
                            <TableCell className="px-3 text-right text-muted-foreground">
                              {sample.lastStepError !== null
                                ? formatNumber(sample.lastStepError, decimalDigits).text
                                : '—'}
                            </TableCell>
                            <TableCell className="px-3 text-xs text-muted-foreground whitespace-normal">
                              {sample.status === 'TOLERANCE'
                                ? 'Cumplió tolerancia'
                                : sample.status === 'MAX_ITER'
                                  ? 'Alcanzó el máximo de iteraciones'
                                  : sample.error !== null
                                    ? formatMethodError(sample.error, decimalDigits).message
                                    : 'Fallo numérico'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
            </Panel>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <ErrorPlot
              series={multiSeriesErrorPlotData}
              stoppingErrorTolerance={comparison.confirmedLinearInputs.stoppingErrorTolerance}
              decimalDigits={decimalDigits}
              plotTheme={plotTheme}
              title="Comparativa de error E⁽ᵏ⁾ (Jacobi vs Gauss–Seidel vs SOR)"
              caption="Las series con fallo grafican únicamente sus actualizaciones aceptadas."
              uiRevision={`comparison-error-${comparison.sweepId}-${comparison.seriesRevision}`}
            />

            {sweepFigure !== null ? (
              <ChartSurface
                title="Barrido SOR: iteraciones hasta converger vs ω"
                caption="Las muestras agotadas (MAX_ITER) o fallidas (FAILED) dejan huecos (null) en la curva; la línea discontinua indica el ω elegido."
                headerSlot={
                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)]">
                      {comparison.sweep.convergedCount} convergentes
                    </Badge>
                    {comparison.sweep.maxIterCount > 0 ? (
                      <Badge className="bg-[var(--color-warning)] text-[var(--color-on-highlight)]">
                        {comparison.sweep.maxIterCount} MAX_ITER
                      </Badge>
                    ) : null}
                    {comparison.sweep.failedCount > 0 ? (
                      <Badge variant="destructive">
                        {comparison.sweep.failedCount} fallidas
                      </Badge>
                    ) : null}
                  </div>
                }
                footerNote="Barrido fijo en 39 marcas de 0,05 a 1,95. Cambiar solo ω actualiza la línea de referencia y las tres series sin regenerar el barrido."
              >
                {comparison.sweep.convergedCount === 0 ? (
                  <Empty className="border border-dashed border-border bg-muted/20 py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <AlertTriangle />
                      </EmptyMedia>
                      <EmptyTitle>{NO_CONVERGENT_SWEEP_MESSAGE_ES}</EmptyTitle>
                      <EmptyDescription>
                        Todas las muestras del barrido terminaron en MAX_ITER o con fallo numérico.
                        Revise la tabla detallada para ver el estado y las actualizaciones aceptadas
                        de cada ω.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <Plot
                    data={sweepFigure.data}
                    layout={sweepFigure.layout}
                    config={DEFAULT_PLOTLY_CONFIG}
                    minHeightClassName="min-h-[360px]"
                    ariaLabel="Gráfica del barrido SOR de iteraciones hasta converger frente a omega"
                  />
                )}
              </ChartSurface>
            ) : null}
          </div>
        )}
      </div>
    );

  return <MethodWorkspaceLayout inputsColumn={inputsColumn} resultsColumn={resultsColumn} />;
}
