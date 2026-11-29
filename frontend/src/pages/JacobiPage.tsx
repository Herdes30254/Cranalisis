import { useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  Eraser,
  IterationCcw,
  ListOrdered,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import { checkDiagonalDominance, reorderRowsForDiagonalDominance } from '@cranalisis/backend/diagonal';
import { readVectorEntry } from '@cranalisis/backend/matrixAccess';
import { solveWithJacobi } from '@cranalisis/backend/methods/jacobi';
import {
  parseNumericInput,
  validateMaximumIterationCount,
  validateStoppingErrorTolerance,
} from '@cranalisis/backend/numeric';
import { getLinearPresetsForRoute } from '@cranalisis/backend/presets/linearPresets';
import {
  DEFAULT_MAXIMUM_ITERATION_COUNT,
  DEFAULT_STOPPING_ERROR_TOLERANCE,
  type DiagonalDominanceReorderResult,
  type DiagonalDominanceReport,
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
import {
  formatIterativeStep,
  formatRecurrenceEquationsLatex,
} from '@/format/formatIterative';
import {
  formatColumnVectorLatex,
  formatNumber,
  formatTupleVector,
} from '@/format/formatNumber';
import { CartesianPlane2D, type TrajectoryPoint2D } from '@/components/charts/CartesianPlane2D';
import { ConvergencePlot } from '@/components/charts/ConvergencePlot';
import { ErrorPlot, type ErrorPlotSeries } from '@/components/charts/ErrorPlot';
import { Planes3D, type TrajectoryPoint3D } from '@/components/charts/Planes3D';
import { MethodWorkspaceLayout, Panel } from '@/components/layout/Panel';
import { DiagonalDominanceBadge } from '@/components/math/DiagonalDominanceBadge';
import { IterationTable, type IterationTableRow } from '@/components/math/IterationTable';
import { MatrixInput } from '@/components/math/MatrixInput';
import { MethodErrorAlert } from '@/components/math/MethodErrorAlert';
import { StepControls } from '@/components/math/StepControls';
import { Tex } from '@/components/math/Tex';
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
import { Separator } from '@/components/ui/separator';
import type { PlotThemeTokens } from '@/hooks/usePlotTheme';
import { useStepper } from '@/hooks/useStepper';
import type { ThemeMode } from '@/hooks/useTheme';

const DEFAULT_JACOBI_DIMENSION = 3;
const SUBSCRIPT_DIGITS: readonly string[] = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

const JACOBI_PRESET_LABELS: Partial<Record<LinearPresetId, string>> = {
  'jacobi-dominante': 'Dominante 3×3 (clase)',
  'jacobi-reordenar': 'Reordenar 3×3 (clase)',
};

const JACOBI_VIEW_TABS: readonly ContinuousTabItem[] = [
  { id: 'procedure', label: 'Procedimiento', icon: <ListOrdered className="size-4" /> },
  { id: 'table', label: 'Tabla', icon: <Table2 className="size-4" /> },
  { id: 'charts', label: 'Gráficos', icon: <Compass className="size-4" /> },
];

export interface JacobiDraftState {
  dimension: number;
  matrixCells: string[][];
  rhsCells: string[];
  seedCells: string[];
  toleranceText: string;
  maxIterationsText: string;
  selectedPresetId: LinearPresetId | null;
  lastAppliedPermutation: number[] | null;
}

export interface JacobiExecutionRecord {
  executionId: number;
  confirmedMatrixA: Matrix;
  confirmedVectorB: Vector;
  confirmedSeed: Vector;
  confirmedTolerance: number;
  confirmedMaxIterations: number;
  draftSignature: string;
  result: Result<IterativeTrace, PartialIterativeTrace>;
}

export interface ParsedJacobiInputs {
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  initialGuessVector: Vector;
  stoppingErrorTolerance: number;
  maximumIterationCount: number;
}

export interface LiveLinearSystemDiagnosis {
  dominanceReport: DiagonalDominanceReport;
  reorderResult: DiagonalDominanceReorderResult;
}

function buildVariableLabels(dimension: number): string[] {
  return Array.from({ length: dimension }, (_, index) => {
    const labelNumber = String(index + 1)
      .split('')
      .map((digit) => SUBSCRIPT_DIGITS[Number.parseInt(digit, 10)] ?? digit)
      .join('');
    return `x${labelNumber}`;
  });
}

export function createDefaultJacobiDraft(
  dimension: number = DEFAULT_JACOBI_DIMENSION
): JacobiDraftState {
  return {
    dimension,
    matrixCells: Array.from({ length: dimension }, (_, rowIndex) =>
      Array.from({ length: dimension }, (_, columnIndex) => (rowIndex === columnIndex ? '4' : '0'))
    ),
    rhsCells: Array.from({ length: dimension }, () => '0'),
    seedCells: Array.from({ length: dimension }, () => '0'),
    toleranceText: String(DEFAULT_STOPPING_ERROR_TOLERANCE),
    maxIterationsText: String(DEFAULT_MAXIMUM_ITERATION_COUNT),
    selectedPresetId: null,
    lastAppliedPermutation: null,
  };
}

export function resizeJacobiDraft(
  previousDraft: JacobiDraftState,
  nextDimension: number
): JacobiDraftState {
  return {
    ...previousDraft,
    dimension: nextDimension,
    matrixCells: Array.from({ length: nextDimension }, (_, rowIndex) => {
      const previousRow = previousDraft.matrixCells[rowIndex];
      return Array.from({ length: nextDimension }, (_, columnIndex) => {
        const existingCell = previousRow?.[columnIndex];
        if (existingCell !== undefined) {
          return existingCell;
        }
        return rowIndex === columnIndex ? '4' : '0';
      });
    }),
    rhsCells: Array.from(
      { length: nextDimension },
      (_, rowIndex) => previousDraft.rhsCells[rowIndex] ?? '0'
    ),
    seedCells: Array.from(
      { length: nextDimension },
      (_, rowIndex) => previousDraft.seedCells[rowIndex] ?? '0'
    ),
    selectedPresetId: null,
    lastAppliedPermutation: null,
  };
}

export function buildJacobiDraftFromPreset(preset: LinearSystemPreset): JacobiDraftState {
  const dimension = preset.coefficientMatrixA.length;
  const seed = preset.initialGuessVector ?? Array.from({ length: dimension }, () => 0);

  return {
    dimension,
    matrixCells: preset.coefficientMatrixA.map((row) => row.map((entry) => String(entry))),
    rhsCells: preset.rightHandSideVectorB.map((entry) => String(entry)),
    seedCells: seed.map((entry) => String(entry)),
    toleranceText: String(preset.stoppingErrorTolerance ?? DEFAULT_STOPPING_ERROR_TOLERANCE),
    maxIterationsText: String(preset.maximumIterationCount ?? DEFAULT_MAXIMUM_ITERATION_COUNT),
    selectedPresetId: preset.id,
    lastAppliedPermutation: null,
  };
}

/**
 * Reorders draft rows of A and b according to `rowPermutationFromOriginal` while
 * strictly preserving the user's initial guess vector `seedCells` (context.md §3.3).
 */
export function applyRowPermutationToJacobiDraft(
  previousDraft: JacobiDraftState,
  rowPermutationFromOriginal: readonly number[]
): JacobiDraftState {
  const reorderedMatrixCells = rowPermutationFromOriginal.map((originalRowIndex) => [
    ...(previousDraft.matrixCells[originalRowIndex] ?? []),
  ]);
  const reorderedRhsCells = rowPermutationFromOriginal.map(
    (originalRowIndex) => previousDraft.rhsCells[originalRowIndex] ?? '0'
  );

  return {
    ...previousDraft,
    matrixCells: reorderedMatrixCells,
    rhsCells: reorderedRhsCells,
    seedCells: [...previousDraft.seedCells],
    lastAppliedPermutation: [...rowPermutationFromOriginal],
  };
}

export function serializeJacobiDraftSignature(draft: JacobiDraftState): string {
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

export function parseMatrixAndRhsFromDraft(
  dimension: number,
  matrixCells: readonly (readonly string[])[],
  rhsCells: readonly string[]
): Result<{ coefficientMatrixA: Matrix; rightHandSideVectorB: Vector }, never> {
  const coefficientMatrixA: Matrix = [];
  for (let rowIndex = 0; rowIndex < dimension; rowIndex += 1) {
    const rowCells = matrixCells[rowIndex] ?? [];
    const parsedRow: Vector = [];
    for (let columnIndex = 0; columnIndex < dimension; columnIndex += 1) {
      const parsedEntry = parseNumericInput(rowCells[columnIndex] ?? '', {
        field: 'coefficientMatrixA',
        rowIndex,
        columnIndex,
      });
      if (!parsedEntry.ok) {
        return parsedEntry;
      }
      parsedRow.push(parsedEntry.value);
    }
    coefficientMatrixA.push(parsedRow);
  }

  const rightHandSideVectorB: Vector = [];
  for (let rowIndex = 0; rowIndex < dimension; rowIndex += 1) {
    const parsedRhs = parseNumericInput(rhsCells[rowIndex] ?? '', {
      field: 'rightHandSideVectorB',
      entryIndex: rowIndex,
    });
    if (!parsedRhs.ok) {
      return parsedRhs;
    }
    rightHandSideVectorB.push(parsedRhs.value);
  }

  return { ok: true, value: { coefficientMatrixA, rightHandSideVectorB } };
}

export function computeLiveDiagonalDiagnosis(
  dimension: number,
  matrixCells: readonly (readonly string[])[],
  rhsCells: readonly string[]
): LiveLinearSystemDiagnosis | null {
  const parsed = parseMatrixAndRhsFromDraft(dimension, matrixCells, rhsCells);
  if (!parsed.ok) {
    return null;
  }
  const { coefficientMatrixA, rightHandSideVectorB } = parsed.value;
  return {
    dominanceReport: checkDiagonalDominance(coefficientMatrixA),
    reorderResult: reorderRowsForDiagonalDominance(coefficientMatrixA, rightHandSideVectorB),
  };
}

export function parseJacobiDraftInputs(draft: JacobiDraftState): Result<ParsedJacobiInputs, never> {
  const systemResult = parseMatrixAndRhsFromDraft(
    draft.dimension,
    draft.matrixCells,
    draft.rhsCells
  );
  if (!systemResult.ok) {
    return systemResult;
  }

  const initialGuessVector: Vector = [];
  for (let entryIndex = 0; entryIndex < draft.dimension; entryIndex += 1) {
    const parsedSeedEntry = parseNumericInput(draft.seedCells[entryIndex] ?? '', {
      field: 'initialGuessVector',
      entryIndex,
    });
    if (!parsedSeedEntry.ok) {
      return parsedSeedEntry;
    }
    initialGuessVector.push(parsedSeedEntry.value);
  }

  const parsedToleranceText = parseNumericInput(draft.toleranceText, {
    field: 'stoppingErrorTolerance',
  });
  if (!parsedToleranceText.ok) {
    return parsedToleranceText;
  }
  const validatedTolerance = validateStoppingErrorTolerance(parsedToleranceText.value);
  if (!validatedTolerance.ok) {
    return validatedTolerance;
  }

  const parsedMaxIterText = parseNumericInput(draft.maxIterationsText, {
    field: 'maximumIterationCount',
  });
  if (!parsedMaxIterText.ok) {
    return parsedMaxIterText;
  }
  const validatedMaxIter = validateMaximumIterationCount(parsedMaxIterText.value);
  if (!validatedMaxIter.ok) {
    return validatedMaxIter;
  }

  return {
    ok: true,
    value: {
      coefficientMatrixA: systemResult.value.coefficientMatrixA,
      rightHandSideVectorB: systemResult.value.rightHandSideVectorB,
      initialGuessVector,
      stoppingErrorTolerance: validatedTolerance.value,
      maximumIterationCount: validatedMaxIter.value,
    },
  };
}

export function extractIterativeRows(
  result: Result<IterativeTrace, PartialIterativeTrace>
): readonly IterationRow[] {
  if (result.ok) {
    return result.value.iterations;
  }
  return result.partialTrace?.iterations ?? [];
}

function isFieldInvalid(
  error: MethodError | null,
  field: 'stoppingErrorTolerance' | 'maximumIterationCount'
): boolean {
  return error !== null && error.code === 'INVALID_INPUT' && error.field === field;
}

export interface JacobiPageProps {
  decimalDigits: number;
  theme: ThemeMode;
  plotTheme: PlotThemeTokens;
}

export function JacobiPage({ decimalDigits, theme, plotTheme }: JacobiPageProps) {
  const baseId = useId();
  const toleranceInputId = `${baseId}-tolerance`;
  const maxIterInputId = `${baseId}-max-iter`;
  const formErrorAlertId = `${baseId}-form-error`;

  const jacobiPresets = useMemo(() => getLinearPresetsForRoute('#/jacobi'), []);

  const [draft, setDraft] = useState<JacobiDraftState>(() => createDefaultJacobiDraft());
  const [validationError, setValidationError] = useState<MethodError | null>(null);
  const [execution, setExecution] = useState<JacobiExecutionRecord | null>(null);
  const [activeTabId, setActiveTabId] = useState<string>('procedure');

  const liveDiagnosis = useMemo(
    () => computeLiveDiagonalDiagnosis(draft.dimension, draft.matrixCells, draft.rhsCells),
    [draft.dimension, draft.matrixCells, draft.rhsCells]
  );

  const iterations = useMemo(
    () => (execution !== null ? extractIterativeRows(execution.result) : []),
    [execution]
  );

  const recurrenceEquations = useMemo(() => {
    if (execution === null) {
      return [];
    }
    return execution.result.ok
      ? execution.result.value.recurrenceEquations
      : (execution.result.partialTrace?.recurrenceEquations ?? []);
  }, [execution]);

  const stepper = useStepper({
    stepCount: iterations.length,
    executionKey: execution?.executionId ?? 0,
  });

  const activeRow = iterations[stepper.activeStepIndex];
  const previousRow =
    stepper.activeStepIndex > 0 ? (iterations[stepper.activeStepIndex - 1] ?? null) : null;

  const formattedRecurrences = useMemo(
    () => formatRecurrenceEquationsLatex(recurrenceEquations, { method: 'jacobi' }, decimalDigits),
    [recurrenceEquations, decimalDigits]
  );

  const formattedActiveStep = useMemo(() => {
    if (activeRow === undefined) {
      return null;
    }
    return formatIterativeStep(
      recurrenceEquations,
      activeRow,
      previousRow,
      { method: 'jacobi' },
      decimalDigits
    );
  }, [recurrenceEquations, activeRow, previousRow, decimalDigits]);

  const confirmedDimension = execution?.confirmedMatrixA.length ?? draft.dimension;
  const variableLabels = useMemo(
    () => buildVariableLabels(confirmedDimension),
    [confirmedDimension]
  );

  const tableRows: IterationTableRow[] = useMemo(
    () =>
      iterations.map((row) => ({
        iterationIndex: row.iterationIndex,
        coordinates: row.stateVectorX,
        stepErrorInfinityNorm: row.stepErrorInfinityNorm,
      })),
    [iterations]
  );

  const convergenceSteps = useMemo(
    () =>
      iterations.map((row, stepIndex) => ({
        iterationIndex: row.iterationIndex,
        stepIndex,
        stateVectorX: row.stateVectorX,
      })),
    [iterations]
  );

  const errorPlotSeries: ErrorPlotSeries[] = useMemo(
    () => [
      {
        id: 'jacobi',
        label: 'Jacobi',
        points: iterations.map((row, stepIndex) => ({
          iterationIndex: row.iterationIndex,
          stepIndex,
          stepError: row.stepErrorInfinityNorm,
        })),
      },
    ],
    [iterations]
  );

  const trajectoryPoints2D: TrajectoryPoint2D[] | undefined = useMemo(() => {
    if (execution === null || execution.confirmedMatrixA.length !== 2) {
      return undefined;
    }
    return iterations.map((row) => ({
      iterationIndex: row.iterationIndex,
      point: [readVectorEntry(row.stateVectorX, 0), readVectorEntry(row.stateVectorX, 1)] as const,
    }));
  }, [execution, iterations]);

  const trajectoryPoints3D: TrajectoryPoint3D[] | undefined = useMemo(() => {
    if (execution === null || execution.confirmedMatrixA.length !== 3) {
      return undefined;
    }
    return iterations.map((row) => ({
      iterationIndex: row.iterationIndex,
      point: [
        readVectorEntry(row.stateVectorX, 0),
        readVectorEntry(row.stateVectorX, 1),
        readVectorEntry(row.stateVectorX, 2),
      ] as const,
    }));
  }, [execution, iterations]);

  const currentDraftSignature = useMemo(() => serializeJacobiDraftSignature(draft), [draft]);
  const isExecutionStale =
    execution !== null && execution.draftSignature !== currentDraftSignature;

  const handleLoadPreset = (preset: LinearSystemPreset) => {
    setDraft(buildJacobiDraftFromPreset(preset));
    setValidationError(null);
    setExecution(null);
  };

  const handleResetAll = () => {
    setDraft(createDefaultJacobiDraft());
    setValidationError(null);
    setExecution(null);
    setActiveTabId('procedure');
  };

  const handleApplyReorder = (
    reorderResult: Extract<DiagonalDominanceReorderResult, { ok: true }>
  ) => {
    setValidationError(null);
    setDraft((previous) =>
      applyRowPermutationToJacobiDraft(previous, reorderResult.rowPermutationFromOriginal)
    );
  };

  const handleCalculate = () => {
    const parsed = parseJacobiDraftInputs(draft);
    if (!parsed.ok) {
      setValidationError(parsed.error);
      setExecution(null);
      return;
    }

    setValidationError(null);
    const {
      coefficientMatrixA,
      rightHandSideVectorB,
      initialGuessVector,
      stoppingErrorTolerance,
      maximumIterationCount,
    } = parsed.value;

    const solverResult = solveWithJacobi(
      coefficientMatrixA,
      rightHandSideVectorB,
      initialGuessVector,
      { stoppingErrorTolerance, maximumIterationCount }
    );

    setExecution((previousExecution) => ({
      executionId: (previousExecution?.executionId ?? 0) + 1,
      confirmedMatrixA: coefficientMatrixA,
      confirmedVectorB: rightHandSideVectorB,
      confirmedSeed: initialGuessVector,
      confirmedTolerance: stoppingErrorTolerance,
      confirmedMaxIterations: maximumIterationCount,
      draftSignature: serializeJacobiDraftSignature(draft),
      result: solverResult,
    }));
  };

  const isToleranceInvalid = isFieldInvalid(validationError, 'stoppingErrorTolerance');
  const isMaxIterInvalid = isFieldInvalid(validationError, 'maximumIterationCount');
  const isConvergedRun = execution !== null && execution.result.ok && execution.result.value.converged;

  const inputsColumn = (
    <>
      <Panel
        title="Ejemplos de clase"
        description="Cargue un sistema verificado de Jacobi para probar convergencia y reordenamiento."
        action={<BookOpen aria-hidden="true" className="size-4 text-muted-foreground" />}
      >
        <div className="flex flex-wrap gap-2">
          {jacobiPresets.map((preset) => {
            const isSelected = draft.selectedPresetId === preset.id;
            return (
              <Button
                key={preset.id}
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleLoadPreset(preset)}
              >
                {JACOBI_PRESET_LABELS[preset.id] ?? preset.id}
              </Button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Sistema y parámetros de Jacobi"
        description="El diagnóstico de dominancia se actualiza en vivo sobre el borrador válido."
      >
        <div className="flex flex-col gap-4">
          <MatrixInput
            dimension={draft.dimension}
            matrixCells={draft.matrixCells}
            rhsCells={draft.rhsCells}
            onDimensionChange={(nextDimension) => {
              setValidationError(null);
              setDraft((previous) => resizeJacobiDraft(previous, nextDimension));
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
              appliedPermutation={draft.lastAppliedPermutation}
              onApplyReorder={handleApplyReorder}
              decimalDigits={decimalDigits}
            />
          ) : null}

          <Separator />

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
                  setDraft((previous) => ({
                    ...previous,
                    toleranceText: event.target.value,
                  }));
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
                  setDraft((previous) => ({
                    ...previous,
                    maxIterationsText: event.target.value,
                  }));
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
            <Button type="button" onClick={handleCalculate} className="flex-1 sm:flex-none">
              <Calculator data-icon="inline-start" />
              Calcular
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
    execution === null ? (
      <Panel
        title="Resultados del método de Jacobi"
        description="Recurrencias en KaTeX, tabla de iteraciones y gráficas sincronizadas aparecerán al calcular."
      >
        <Empty className="border border-dashed border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IterationCcw />
            </EmptyMedia>
            <EmptyTitle>Listo para iterar</EmptyTitle>
            <EmptyDescription>
              Cargue un ejemplo de clase o configure el sistema, el vector inicial y la tolerancia,
              luego pulse <strong>Calcular</strong>.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Panel>
    ) : (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ContinuousTabs
            tabs={JACOBI_VIEW_TABS}
            value={activeTabId}
            onValueChange={setActiveTabId}
            ariaLabel="Vistas del método de Jacobi"
          />

          <div className="flex flex-wrap items-center gap-2">
            {execution.result.ok ? (
              execution.result.value.converged ? (
                <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)] tabular-nums">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  Convergió en {Math.max(0, iterations.length - 1)} iteraciones
                </Badge>
              ) : (
                <Badge className="bg-[var(--color-warning)] text-[var(--color-on-highlight)] tabular-nums">
                  <AlertTriangle aria-hidden="true" className="size-3.5" />
                  Tope de iteraciones ({execution.confirmedMaxIterations})
                </Badge>
              )
            ) : (
              <Badge variant="destructive" className="tabular-nums">
                <ShieldAlert aria-hidden="true" className="size-3.5" />
                Detenido — {Math.max(0, iterations.length - 1)} actualizaciones aceptadas
              </Badge>
            )}
            {isExecutionStale ? (
              <Badge variant="secondary">Resultado anterior al borrador actual</Badge>
            ) : null}
          </div>
        </div>

        {!execution.result.ok ? (
          <MethodErrorAlert error={execution.result.error} decimalDigits={decimalDigits} />
        ) : !execution.result.value.converged ? (
          <Alert className="border-[var(--color-warning)]/40 bg-card">
            <AlertTriangle className="text-[var(--color-warning)]" />
            <AlertTitle className="line-clamp-none text-[var(--color-warning)]">
              Se alcanzó el máximo de iteraciones sin cumplir la tolerancia
            </AlertTitle>
            <AlertDescription>
              El método completó {execution.confirmedMaxIterations} actualizaciones sin alcanzar ε ={' '}
              {formatNumber(execution.confirmedTolerance, decimalDigits).text}. Se muestra la última
              aproximación calculada y toda la trayectoria disponible.
            </AlertDescription>
          </Alert>
        ) : null}

        <StepControls
          stepper={stepper}
          currentStepLabel={formattedActiveStep?.title}
          ariaLabel="Controles de iteración de Jacobi"
        />

        {activeTabId === 'procedure' ? (
          <div className="flex flex-col gap-4">
            {formattedRecurrences.length > 0 ? (
              <Panel
                title="Fórmulas de recurrencia"
                description="Cada componente en k + 1 se calcula usando únicamente los valores de la iteración k."
              >
                <div className="flex flex-col gap-2">
                  {formattedRecurrences.map((formulaLatex, index) => (
                    <div
                      key={`jacobi-rec-${index}`}
                      className="rounded-lg border border-border bg-muted/25 px-3 py-2"
                    >
                      <Tex latex={formulaLatex} block />
                    </div>
                  ))}
                </div>
              </Panel>
            ) : null}

            {formattedActiveStep !== null ? (
              <Panel
                title={formattedActiveStep.title}
                description={
                  formattedActiveStep.iterationIndex === 0
                    ? 'Vector inicial X⁽⁰⁾ confirmado para iniciar el método.'
                    : 'Sustitución simultánea usando los valores de la iteración anterior.'
                }
                action={
                  formattedActiveStep.stepErrorText !== null ? (
                    <Badge variant="outline" className="font-mono tabular-nums">
                      E⁽{formattedActiveStep.iterationIndex}⁾ = {formattedActiveStep.stepErrorText}
                    </Badge>
                  ) : (
                    <Badge variant="outline">Semilla</Badge>
                  )
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-2">
                    {formattedActiveStep.equations.map((equation) => (
                      <div
                        key={`jacobi-step-eq-${equation.variableIndex}`}
                        className="rounded-lg border border-border bg-muted/25 px-3 py-2"
                      >
                        <Tex latex={equation.latex} block />
                      </div>
                    ))}
                  </div>
                  {formattedActiveStep.stepErrorLatex !== null ? (
                    <div className="rounded-lg border border-border bg-secondary/30 px-3 py-2">
                      <Tex latex={formattedActiveStep.stepErrorLatex} block />
                    </div>
                  ) : null}
                </div>
              </Panel>
            ) : null}

            {execution.result.ok ? (
              <Panel
                title={
                  execution.result.value.converged
                    ? 'Solución aproximada'
                    : 'Última aproximación (MAX_ITER)'
                }
                description="Resumen del vector final, error de paso y residuo en norma infinito."
              >
                <div className="flex flex-col gap-4">
                  <div className="rounded-lg border border-border bg-muted/25 px-4 py-3">
                    <Tex
                      latex={`X^{(${Math.max(0, iterations.length - 1)})} = ${formatColumnVectorLatex(execution.result.value.solutionVectorX, decimalDigits)}`}
                      block
                      ariaLabel="Vector solución aproximado de Jacobi"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-xs text-muted-foreground">Aproximación</p>
                      <p className="mt-1 font-mono text-xs font-semibold text-foreground tabular-nums">
                        {formatTupleVector(execution.result.value.solutionVectorX, decimalDigits).text}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-xs text-muted-foreground">Último error E⁽ᵏ⁾</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                        {iterations[iterations.length - 1]?.stepErrorInfinityNorm !== null &&
                        iterations[iterations.length - 1]?.stepErrorInfinityNorm !== undefined
                          ? formatNumber(
                              iterations[iterations.length - 1]?.stepErrorInfinityNorm ?? 0,
                              decimalDigits
                            ).text
                          : '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-xs text-muted-foreground">Residuo ‖Ax − b‖∞</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                        {formatNumber(execution.result.value.residualInfinityNorm, decimalDigits).text}
                      </p>
                    </div>
                  </div>
                </div>
              </Panel>
            ) : null}
          </div>
        ) : activeTabId === 'table' ? (
          <IterationTable
            rows={tableRows}
            coordinateLabels={variableLabels}
            activeStepIndex={stepper.activeStepIndex}
            onSelectStepIndex={stepper.setActiveStepIndex}
            decimalDigits={decimalDigits}
            caption="Iteraciones del método de Jacobi"
          />
        ) : (
          <div className="flex flex-col gap-4">
            <ConvergencePlot
              steps={convergenceSteps}
              variableLabels={variableLabels}
              activeStepIndex={stepper.activeStepIndex}
              onSelectStep={stepper.setActiveStepIndex}
              decimalDigits={decimalDigits}
              plotTheme={plotTheme}
              uiRevision={`jacobi-conv-${execution.executionId}`}
            />

            <ErrorPlot
              series={errorPlotSeries}
              stoppingErrorTolerance={execution.confirmedTolerance}
              activeStepIndex={stepper.activeStepIndex}
              onSelectStep={stepper.setActiveStepIndex}
              decimalDigits={decimalDigits}
              plotTheme={plotTheme}
              uiRevision={`jacobi-err-${execution.executionId}`}
            />

            {execution.confirmedMatrixA.length === 2 && trajectoryPoints2D !== undefined ? (
              <CartesianPlane2D
                coefficientMatrixA={execution.confirmedMatrixA}
                rightHandSideVectorB={execution.confirmedVectorB}
                trajectoryPoints={trajectoryPoints2D}
                activeStepIndex={stepper.activeStepIndex}
                converged={isConvergedRun}
                onSelectStep={stepper.setActiveStepIndex}
                decimalDigits={decimalDigits}
                theme={theme}
                plotTheme={plotTheme}
                title="Trayectoria en el plano 2D"
              />
            ) : execution.confirmedMatrixA.length === 3 && trajectoryPoints3D !== undefined ? (
              <Planes3D
                coefficientMatrixA={execution.confirmedMatrixA}
                rightHandSideVectorB={execution.confirmedVectorB}
                trajectoryPoints={trajectoryPoints3D}
                activeStepIndex={stepper.activeStepIndex}
                converged={isConvergedRun}
                onSelectStep={stepper.setActiveStepIndex}
                decimalDigits={decimalDigits}
                theme={theme}
                plotTheme={plotTheme}
                title="Trayectoria en planos 3D"
              />
            ) : (
              <Panel
                title="Trayectoria geométrica no disponible"
                description={`Dimensión confirmada: ${execution.confirmedMatrixA.length}×${execution.confirmedMatrixA.length}.`}
              >
                <Empty className="border border-dashed border-border bg-muted/20 py-8">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Compass />
                    </EmptyMedia>
                    <EmptyTitle>Dimensión n ≥ 4 no representable</EmptyTitle>
                    <EmptyDescription>
                      Las gráficas de convergencia y error siguen disponibles arriba; la vista
                      geométrica de rectas y planos aplica únicamente a sistemas 2×2 y 3×3.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </Panel>
            )}
          </div>
        )}
      </div>
    );

  return <MethodWorkspaceLayout inputsColumn={inputsColumn} resultsColumn={resultsColumn} />;
}
