import { useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  Eraser,
  ListOrdered,
  ShieldAlert,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import { readVectorEntry } from '@cranalisis/backend/matrixAccess';
import { solveWithGaussSeidelOrSor } from '@cranalisis/backend/methods/gaussSeidelSor';
import {
  parseNumericInput,
  validateMaximumIterationCount,
  validateRelaxationFactorOmega,
  validateStoppingErrorTolerance,
} from '@cranalisis/backend/numeric';
import { getLinearPresetsForRoute } from '@cranalisis/backend/presets/linearPresets';
import {
  DEFAULT_MAXIMUM_ITERATION_COUNT,
  DEFAULT_STOPPING_ERROR_TOLERANCE,
  type DiagonalDominanceReorderResult,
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
  formatRelaxationRegimeLabel,
  type IterativeMethodVariant,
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
import {
  evaluateLiveRelaxationOmega,
  RelaxationFactorControl,
} from '@/components/math/RelaxationFactorControl';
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
import {
  computeLiveDiagonalDiagnosis,
  extractIterativeRows,
  parseMatrixAndRhsFromDraft,
} from './JacobiPage';

const DEFAULT_GS_DIMENSION = 3;
const SUBSCRIPT_DIGITS: readonly string[] = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

const GS_PRESET_LABELS: Partial<Record<LinearPresetId, string>> = {
  'sor-clasico': 'SOR clásico (ω = 1,25)',
  'sor-tolerancia': 'SOR tolerancia (ω = 1,2)',
  'gs-electronica': 'Electrónica GS (ω = 1)',
};

const GS_VIEW_TABS: readonly ContinuousTabItem[] = [
  { id: 'procedure', label: 'Procedimiento', icon: <ListOrdered className="size-4" /> },
  { id: 'table', label: 'Tabla', icon: <Table2 className="size-4" /> },
  { id: 'charts', label: 'Gráficos', icon: <Compass className="size-4" /> },
];

export interface GaussSeidelSorDraftState {
  dimension: number;
  matrixCells: string[][];
  rhsCells: string[];
  seedCells: string[];
  toleranceText: string;
  maxIterationsText: string;
  omegaText: string;
  selectedPresetId: LinearPresetId | null;
  lastAppliedPermutation: number[] | null;
}

export interface ParsedGaussSeidelSorInputs {
  coefficientMatrixA: Matrix;
  rightHandSideVectorB: Vector;
  initialGuessVector: Vector;
  stoppingErrorTolerance: number;
  maximumIterationCount: number;
  relaxationFactorOmega: number;
}

export interface GaussSeidelSorExecutionRecord {
  executionId: number;
  confirmedMatrixA: Matrix;
  confirmedVectorB: Vector;
  confirmedSeed: Vector;
  confirmedTolerance: number;
  confirmedMaxIterations: number;
  confirmedOmega: number;
  draftSignature: string;
  result: Result<IterativeTrace, PartialIterativeTrace>;
}

function buildVariableLabels(dimension: number): string[] {
  return Array.from({ length: dimension }, (_, index) => {
    const subscript = String(index + 1)
      .split('')
      .map((digit) => SUBSCRIPT_DIGITS[Number.parseInt(digit, 10)] ?? digit)
      .join('');
    return `x${subscript}`;
  });
}

export function createDefaultGaussSeidelSorDraft(
  dimension: number = DEFAULT_GS_DIMENSION
): GaussSeidelSorDraftState {
  return {
    dimension,
    matrixCells: Array.from({ length: dimension }, (_, rowIndex) =>
      Array.from({ length: dimension }, (_, columnIndex) => (rowIndex === columnIndex ? '4' : '0'))
    ),
    rhsCells: Array.from({ length: dimension }, () => '0'),
    seedCells: Array.from({ length: dimension }, () => '0'),
    toleranceText: String(DEFAULT_STOPPING_ERROR_TOLERANCE),
    maxIterationsText: String(DEFAULT_MAXIMUM_ITERATION_COUNT),
    omegaText: '1',
    selectedPresetId: null,
    lastAppliedPermutation: null,
  };
}

export function resizeGaussSeidelSorDraft(
  previousDraft: GaussSeidelSorDraftState,
  nextDimension: number
): GaussSeidelSorDraftState {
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

export function buildGaussSeidelSorDraftFromPreset(
  preset: LinearSystemPreset
): GaussSeidelSorDraftState {
  const dimension = preset.coefficientMatrixA.length;
  const seed = preset.initialGuessVector ?? Array.from({ length: dimension }, () => 0);

  return {
    dimension,
    matrixCells: preset.coefficientMatrixA.map((row) => row.map((entry) => String(entry))),
    rhsCells: preset.rightHandSideVectorB.map((entry) => String(entry)),
    seedCells: seed.map((entry) => String(entry)),
    toleranceText: String(preset.stoppingErrorTolerance ?? DEFAULT_STOPPING_ERROR_TOLERANCE),
    maxIterationsText: String(preset.maximumIterationCount ?? DEFAULT_MAXIMUM_ITERATION_COUNT),
    omegaText: String(preset.relaxationFactorOmega ?? 1),
    selectedPresetId: preset.id,
    lastAppliedPermutation: null,
  };
}

export function applyRowPermutationToGaussSeidelSorDraft(
  previousDraft: GaussSeidelSorDraftState,
  rowPermutationFromOriginal: readonly number[]
): GaussSeidelSorDraftState {
  return {
    ...previousDraft,
    matrixCells: rowPermutationFromOriginal.map((originalRowIndex) => [
      ...(previousDraft.matrixCells[originalRowIndex] ?? []),
    ]),
    rhsCells: rowPermutationFromOriginal.map(
      (originalRowIndex) => previousDraft.rhsCells[originalRowIndex] ?? '0'
    ),
    seedCells: [...previousDraft.seedCells],
    lastAppliedPermutation: [...rowPermutationFromOriginal],
  };
}

export function serializeGaussSeidelSorDraftSignature(draft: GaussSeidelSorDraftState): string {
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
  return `${draft.dimension}|${matrixKey}|${rhsKey}|${seedKey}|${draft.toleranceText.trim()}|${draft.maxIterationsText.trim()}|${draft.omegaText.trim()}`;
}

export function parseGaussSeidelSorDraftInputs(
  draft: GaussSeidelSorDraftState
): Result<ParsedGaussSeidelSorInputs, never> {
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

  const parsedOmegaText = parseNumericInput(draft.omegaText, {
    field: 'relaxationFactorOmega',
  });
  if (!parsedOmegaText.ok) {
    return parsedOmegaText;
  }
  const validatedOmega = validateRelaxationFactorOmega(parsedOmegaText.value);
  if (!validatedOmega.ok) {
    return validatedOmega;
  }

  return {
    ok: true,
    value: {
      coefficientMatrixA: systemResult.value.coefficientMatrixA,
      rightHandSideVectorB: systemResult.value.rightHandSideVectorB,
      initialGuessVector,
      stoppingErrorTolerance: validatedTolerance.value,
      maximumIterationCount: validatedMaxIter.value,
      relaxationFactorOmega: validatedOmega.value,
    },
  };
}

function buildMethodVariantFromOmega(omega: number): IterativeMethodVariant {
  if (omega === 1) {
    return { method: 'gauss-seidel', relaxationFactorOmega: 1 };
  }
  return { method: 'sor', relaxationFactorOmega: omega };
}

function isScalarFieldInvalid(
  error: MethodError | null,
  field: 'stoppingErrorTolerance' | 'maximumIterationCount'
): boolean {
  return error !== null && error.code === 'INVALID_INPUT' && error.field === field;
}

export interface GaussSeidelSorPageProps {
  decimalDigits: number;
  theme: ThemeMode;
  plotTheme: PlotThemeTokens;
}

export function GaussSeidelSorPage({
  decimalDigits,
  theme,
  plotTheme,
}: GaussSeidelSorPageProps) {
  const baseId = useId();
  const toleranceInputId = `${baseId}-tolerance`;
  const maxIterInputId = `${baseId}-max-iter`;
  const formErrorAlertId = `${baseId}-form-error`;

  const gsPresets = useMemo(() => getLinearPresetsForRoute('#/gauss-seidel'), []);

  const [draft, setDraft] = useState<GaussSeidelSorDraftState>(() =>
    createDefaultGaussSeidelSorDraft()
  );
  const [validationError, setValidationError] = useState<MethodError | null>(null);
  const [execution, setExecution] = useState<GaussSeidelSorExecutionRecord | null>(null);
  const [activeTabId, setActiveTabId] = useState<string>('procedure');

  const liveOmega = useMemo(() => evaluateLiveRelaxationOmega(draft.omegaText), [draft.omegaText]);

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

  const activeVariant: IterativeMethodVariant = useMemo(() => {
    if (execution === null) {
      return { method: 'gauss-seidel', relaxationFactorOmega: 1 };
    }
    return buildMethodVariantFromOmega(execution.confirmedOmega);
  }, [execution]);

  const stepper = useStepper({
    stepCount: iterations.length,
    executionKey: execution?.executionId ?? 0,
  });

  const activeRow = iterations[stepper.activeStepIndex];
  const previousRow =
    stepper.activeStepIndex > 0 ? (iterations[stepper.activeStepIndex - 1] ?? null) : null;

  const formattedRecurrences = useMemo(
    () => formatRecurrenceEquationsLatex(recurrenceEquations, activeVariant, decimalDigits),
    [recurrenceEquations, activeVariant, decimalDigits]
  );

  const formattedActiveStep = useMemo(() => {
    if (activeRow === undefined) {
      return null;
    }
    return formatIterativeStep(
      recurrenceEquations,
      activeRow,
      previousRow,
      activeVariant,
      decimalDigits
    );
  }, [recurrenceEquations, activeRow, previousRow, activeVariant, decimalDigits]);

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

  const errorSeriesLabel = useMemo(() => {
    if (execution === null) {
      return 'Gauss–Seidel';
    }
    return execution.confirmedOmega === 1
      ? 'Gauss–Seidel (ω = 1)'
      : `SOR (ω = ${formatNumber(execution.confirmedOmega, decimalDigits).text})`;
  }, [execution, decimalDigits]);

  const errorPlotSeries: ErrorPlotSeries[] = useMemo(
    () => [
      {
        id: activeVariant.method,
        label: errorSeriesLabel,
        points: iterations.map((row, stepIndex) => ({
          iterationIndex: row.iterationIndex,
          stepIndex,
          stepError: row.stepErrorInfinityNorm,
        })),
      },
    ],
    [activeVariant.method, errorSeriesLabel, iterations]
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

  const currentDraftSignature = useMemo(
    () => serializeGaussSeidelSorDraftSignature(draft),
    [draft]
  );
  const isExecutionStale =
    execution !== null && execution.draftSignature !== currentDraftSignature;

  const handleLoadPreset = (preset: LinearSystemPreset) => {
    setDraft(buildGaussSeidelSorDraftFromPreset(preset));
    setValidationError(null);
    setExecution(null);
  };

  const handleResetAll = () => {
    setDraft(createDefaultGaussSeidelSorDraft());
    setValidationError(null);
    setExecution(null);
    setActiveTabId('procedure');
  };

  const handleApplyReorder = (
    reorderResult: Extract<DiagonalDominanceReorderResult, { ok: true }>
  ) => {
    setValidationError(null);
    setDraft((previous) =>
      applyRowPermutationToGaussSeidelSorDraft(previous, reorderResult.rowPermutationFromOriginal)
    );
  };

  const handleCalculate = () => {
    const parsed = parseGaussSeidelSorDraftInputs(draft);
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
      relaxationFactorOmega,
    } = parsed.value;

    const solverResult = solveWithGaussSeidelOrSor(
      coefficientMatrixA,
      rightHandSideVectorB,
      initialGuessVector,
      {
        stoppingErrorTolerance,
        maximumIterationCount,
        relaxationFactorOmega,
      }
    );

    setExecution((previousExecution) => ({
      executionId: (previousExecution?.executionId ?? 0) + 1,
      confirmedMatrixA: coefficientMatrixA,
      confirmedVectorB: rightHandSideVectorB,
      confirmedSeed: initialGuessVector,
      confirmedTolerance: stoppingErrorTolerance,
      confirmedMaxIterations: maximumIterationCount,
      confirmedOmega: relaxationFactorOmega,
      draftSignature: serializeGaussSeidelSorDraftSignature(draft),
      result: solverResult,
    }));
  };

  const isToleranceInvalid = isScalarFieldInvalid(validationError, 'stoppingErrorTolerance');
  const isMaxIterInvalid = isScalarFieldInvalid(validationError, 'maximumIterationCount');
  const isConvergedRun =
    execution !== null && execution.result.ok && execution.result.value.converged;

  const inputsColumn = (
    <>
      <Panel
        title="Ejemplos de clase"
        description="Presets verificados de Gauss–Seidel clásico y sobre-relajación sucesiva (SOR)."
        action={<BookOpen aria-hidden="true" className="size-4 text-muted-foreground" />}
      >
        <div className="flex flex-wrap gap-2">
          {gsPresets.map((preset) => {
            const isSelected = draft.selectedPresetId === preset.id;
            return (
              <Button
                key={preset.id}
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleLoadPreset(preset)}
              >
                {GS_PRESET_LABELS[preset.id] ?? preset.id}
              </Button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Sistema y relajación (ω)"
        description="Ajuste ω para alternar entre sub-relajación, Gauss–Seidel clásico (ω = 1) y SOR."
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
              setDraft((previous) => ({
                ...previous,
                omegaText: nextOmegaText,
              }));
            }}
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
        title="Resultados de Gauss–Seidel y SOR"
        description="Recurrencias secuenciales con ω, tabla de iteraciones y gráficas aparecerán al calcular."
      >
        <Empty className="border border-dashed border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SlidersHorizontal />
            </EmptyMedia>
            <EmptyTitle>Listo para resolver con actualización secuencial</EmptyTitle>
            <EmptyDescription>
              Cargue un ejemplo de clase o ajuste la matriz, la semilla y el factor{' '}
              <strong>ω</strong>, luego pulse <strong>Calcular</strong>.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Panel>
    ) : (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ContinuousTabs
            tabs={GS_VIEW_TABS}
            value={activeTabId}
            onValueChange={setActiveTabId}
            ariaLabel="Vistas de Gauss–Seidel y SOR"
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
            <Badge variant="outline" className="tabular-nums">
              {formatRelaxationRegimeLabel(execution.confirmedOmega)} (ω ={' '}
              {formatNumber(execution.confirmedOmega, decimalDigits).text})
            </Badge>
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
              El método completó {execution.confirmedMaxIterations} actualizaciones con ω ={' '}
              {formatNumber(execution.confirmedOmega, decimalDigits).text} sin alcanzar ε ={' '}
              {formatNumber(execution.confirmedTolerance, decimalDigits).text}.
            </AlertDescription>
          </Alert>
        ) : null}

        <StepControls
          stepper={stepper}
          currentStepLabel={formattedActiveStep?.title}
          ariaLabel="Controles de iteración de Gauss–Seidel y SOR"
        />

        {activeTabId === 'procedure' ? (
          <div className="flex flex-col gap-4">
            {formattedRecurrences.length > 0 ? (
              <Panel
                title="Fórmulas de recurrencia"
                description={
                  execution.confirmedOmega === 1
                    ? 'Actualización secuencial: las incógnitas anteriores (j < i) usan el paso k + 1 recién calculado.'
                    : `Combinación con factor ω = ${formatNumber(execution.confirmedOmega, decimalDigits).text}: usa xⱼ⁽ᵏ⁺¹⁾ para j < i y xⱼ⁽ᵏ⁾ para j ≥ i.`
                }
              >
                <div className="flex flex-col gap-2">
                  {formattedRecurrences.map((formulaLatex, index) => (
                    <div
                      key={`gs-rec-${index}`}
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
                    ? 'Vector inicial X⁽⁰⁾ confirmado para iniciar el proceso.'
                    : 'Cada ecuación sustituye inmediatamente los valores ya actualizados en este paso k.'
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
                  {formattedActiveStep.iterationIndex > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                      <Badge variant="secondary">
                        Paso actual k = {formattedActiveStep.iterationIndex}
                      </Badge>
                      <span>
                        Para cada fila <code>i</code>, las variables <code>xⱼ</code> con{' '}
                        <code>j &lt; i</code> ya toman el valor recién obtenido en{' '}
                        <strong>k = {formattedActiveStep.iterationIndex}</strong>; las restantes{' '}
                        (<code>j &gt; i</code>) usan{' '}
                        <strong>k = {formattedActiveStep.iterationIndex - 1}</strong>.
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2">
                    {formattedActiveStep.equations.map((equation) => {
                      const updatedLabels =
                        formattedActiveStep.iterationIndex > 0
                          ? variableLabels.slice(0, equation.variableIndex)
                          : [];

                      return (
                        <div
                          key={`gs-step-eq-${equation.variableIndex}`}
                          className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/25 px-3 py-2"
                        >
                          {updatedLabels.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <Badge variant="outline">
                                Usa de k = {formattedActiveStep.iterationIndex}:{' '}
                                {updatedLabels.join(', ')}
                              </Badge>
                            </div>
                          ) : null}
                          <Tex latex={equation.latex} block />
                        </div>
                      );
                    })}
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
                description="Vector resultante, régimen de relajación confirmado, error de paso y residuo."
              >
                <div className="flex flex-col gap-4">
                  <div className="rounded-lg border border-border bg-muted/25 px-4 py-3">
                    <Tex
                      latex={`X^{(${Math.max(0, iterations.length - 1)})} = ${formatColumnVectorLatex(execution.result.value.solutionVectorX, decimalDigits)}`}
                      block
                      ariaLabel="Vector solución aproximado de Gauss–Seidel o SOR"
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
            caption="Iteraciones de Gauss–Seidel / SOR"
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
              uiRevision={`gs-conv-${execution.executionId}`}
            />

            <ErrorPlot
              series={errorPlotSeries}
              stoppingErrorTolerance={execution.confirmedTolerance}
              activeStepIndex={stepper.activeStepIndex}
              onSelectStep={stepper.setActiveStepIndex}
              decimalDigits={decimalDigits}
              plotTheme={plotTheme}
              uiRevision={`gs-err-${execution.executionId}`}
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
