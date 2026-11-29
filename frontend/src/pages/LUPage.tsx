import { useId, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Compass,
  Eraser,
  Layers,
  ListOrdered,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { readVectorEntry } from '@cranalisis/backend/matrixAccess';
import { solveLinearSystemWithLU } from '@cranalisis/backend/methods/lu';
import { parseNumericInput } from '@cranalisis/backend/numeric';
import { getLinearPresetsForRoute } from '@cranalisis/backend/presets/linearPresets';
import type {
  LinearPresetId,
  LinearSystemPreset,
  LUStep,
  LUTrace,
  Matrix,
  MethodError,
  PartialLUTrace,
  Result,
  SubstitutionStep,
  Vector,
} from '@cranalisis/backend/types';
import {
  formatLUStep,
  formatLUVerification,
  formatSubstitutionSteps,
} from '@/format/formatLU';
import {
  formatColumnVectorLatex,
  formatTupleVector,
} from '@/format/formatNumber';
import { CartesianPlane2D } from '@/components/charts/CartesianPlane2D';
import { Planes3D } from '@/components/charts/Planes3D';
import { MethodWorkspaceLayout, Panel } from '@/components/layout/Panel';
import { MatrixInput } from '@/components/math/MatrixInput';
import { MatrixTex } from '@/components/math/MatrixTex';
import { MethodErrorAlert } from '@/components/math/MethodErrorAlert';
import { StepControls } from '@/components/math/StepControls';
import { Tex } from '@/components/math/Tex';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ContinuousTabs, type ContinuousTabItem } from '@/components/ui/continuous-tabs';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import type { PlotThemeTokens } from '@/hooks/usePlotTheme';
import { useStepper } from '@/hooks/useStepper';
import type { ThemeMode } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

const DEFAULT_LU_DIMENSION = 3;

const LU_PRESET_LABELS: Partial<Record<LinearPresetId, string>> = {
  'lu-3x3-clase': 'Sistema 3×3 (clase)',
  'lu-robotica-clase': 'Robótica 3×3 (clase)',
};

const LU_VIEW_TABS: readonly ContinuousTabItem[] = [
  { id: 'procedure', label: 'Procedimiento', icon: <ListOrdered className="size-4" /> },
  { id: 'charts', label: 'Gráficos', icon: <Compass className="size-4" /> },
];

export interface LUDraftState {
  dimension: number;
  matrixCells: string[][];
  rhsCells: string[];
  enablePartialPivoting: boolean;
  selectedPresetId: LinearPresetId | null;
}

export interface LUExecutionRecord {
  executionId: number;
  confirmedMatrixA: Matrix;
  confirmedVectorB: Vector;
  confirmedEnablePartialPivoting: boolean;
  draftSignature: string;
  result: Result<LUTrace, PartialLUTrace>;
}

export function createDefaultLUDraft(dimension: number = DEFAULT_LU_DIMENSION): LUDraftState {
  const matrixCells = Array.from({ length: dimension }, (_, rowIndex) =>
    Array.from({ length: dimension }, (_, columnIndex) => (rowIndex === columnIndex ? '1' : '0'))
  );
  const rhsCells = Array.from({ length: dimension }, () => '0');

  return {
    dimension,
    matrixCells,
    rhsCells,
    enablePartialPivoting: false,
    selectedPresetId: null,
  };
}

export function resizeLUDraft(previousDraft: LUDraftState, nextDimension: number): LUDraftState {
  const matrixCells = Array.from({ length: nextDimension }, (_, rowIndex) => {
    const previousRow = previousDraft.matrixCells[rowIndex];
    return Array.from({ length: nextDimension }, (_, columnIndex) => {
      const existingCell = previousRow?.[columnIndex];
      if (existingCell !== undefined) {
        return existingCell;
      }
      return rowIndex === columnIndex ? '1' : '0';
    });
  });

  const rhsCells = Array.from(
    { length: nextDimension },
    (_, rowIndex) => previousDraft.rhsCells[rowIndex] ?? '0'
  );

  return {
    ...previousDraft,
    dimension: nextDimension,
    matrixCells,
    rhsCells,
    selectedPresetId: null,
  };
}

export function buildLUDraftFromPreset(preset: LinearSystemPreset): LUDraftState {
  const dimension = preset.coefficientMatrixA.length;
  return {
    dimension,
    matrixCells: preset.coefficientMatrixA.map((row) => row.map((entry) => String(entry))),
    rhsCells: preset.rightHandSideVectorB.map((entry) => String(entry)),
    enablePartialPivoting: false,
    selectedPresetId: preset.id,
  };
}

export function serializeLUDraftSignature(draft: LUDraftState): string {
  const matrixKey = draft.matrixCells
    .slice(0, draft.dimension)
    .map((row) => row.slice(0, draft.dimension).map((cell) => cell.trim()).join(','))
    .join(';');
  const rhsKey = draft.rhsCells
    .slice(0, draft.dimension)
    .map((cell) => cell.trim())
    .join(',');
  return `${draft.dimension}|${draft.enablePartialPivoting ? '1' : '0'}|${matrixKey}|${rhsKey}`;
}

export function parseLUDraftInputs(
  draft: Pick<LUDraftState, 'dimension' | 'matrixCells' | 'rhsCells'>
): Result<{ coefficientMatrixA: Matrix; rightHandSideVectorB: Vector }, never> {
  const coefficientMatrixA: Matrix = [];
  for (let rowIndex = 0; rowIndex < draft.dimension; rowIndex += 1) {
    const rowCells = draft.matrixCells[rowIndex] ?? [];
    const parsedRow: Vector = [];
    for (let columnIndex = 0; columnIndex < draft.dimension; columnIndex += 1) {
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
  for (let rowIndex = 0; rowIndex < draft.dimension; rowIndex += 1) {
    const parsedRhs = parseNumericInput(draft.rhsCells[rowIndex] ?? '', {
      field: 'rightHandSideVectorB',
      entryIndex: rowIndex,
    });
    if (!parsedRhs.ok) {
      return parsedRhs;
    }
    rightHandSideVectorB.push(parsedRhs.value);
  }

  return {
    ok: true,
    value: { coefficientMatrixA, rightHandSideVectorB },
  };
}

export function extractLUSteps(result: Result<LUTrace, PartialLUTrace>): readonly LUStep[] {
  if (result.ok) {
    return result.value.steps;
  }
  return result.partialTrace?.steps ?? [];
}

export function shouldShowLUSolutionMarker(
  result: Result<LUTrace, PartialLUTrace>,
  activeStep: LUStep | undefined
): boolean {
  return result.ok && activeStep?.kind === 'factorized';
}

function SubstitutionCollapsibleSection({
  title,
  formulaLatex,
  steps,
  variableSymbol,
  resultVector,
  decimalDigits,
  defaultOpen = false,
}: {
  title: string;
  formulaLatex: string;
  steps: readonly SubstitutionStep[];
  variableSymbol: 'y' | 'x';
  resultVector?: Vector;
  decimalDigits: number;
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const formattedSteps = useMemo(
    () => formatSubstitutionSteps(steps, variableSymbol, decimalDigits),
    [steps, variableSymbol, decimalDigits]
  );

  if (steps.length === 0) {
    return null;
  }

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="rounded-xl border border-border bg-card shadow-sm"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">{title}</span>
            <Badge variant="outline">
              <Tex latex={formulaLatex} />
            </Badge>
            <Badge variant="secondary" className="tabular-nums">
              {steps.length} {steps.length === 1 ? 'paso' : 'pasos'}
            </Badge>
          </div>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <Separator />
        <div className="flex flex-col gap-3 px-5 py-4">
          <ol className="flex flex-col gap-2">
            {formattedSteps.map((step) => (
              <li
                key={`${variableSymbol}-${step.variableIndex}`}
                className="rounded-lg border border-border bg-muted/25 px-3 py-2"
              >
                <Tex latex={step.equationLatex} block />
              </li>
            ))}
          </ol>
          {resultVector !== undefined ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/30 px-3.5 py-2 text-xs">
              <span className="font-medium text-muted-foreground">
                Vector {variableSymbol} obtenido:
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {formatTupleVector(resultVector, decimalDigits).text}
              </span>
            </div>
          ) : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export interface LUPageProps {
  decimalDigits: number;
  theme: ThemeMode;
  plotTheme: PlotThemeTokens;
}

export function LUPage({ decimalDigits, theme, plotTheme }: LUPageProps) {
  const baseId = useId();
  const pivotingSwitchId = `${baseId}-pivoting-switch`;
  const formErrorAlertId = `${baseId}-form-error`;

  const luPresets = useMemo(() => getLinearPresetsForRoute('#/lu'), []);

  const [draft, setDraft] = useState<LUDraftState>(() => createDefaultLUDraft());
  const [validationError, setValidationError] = useState<MethodError | null>(null);
  const [execution, setExecution] = useState<LUExecutionRecord | null>(null);
  const [activeTabId, setActiveTabId] = useState<string>('procedure');

  const steps = useMemo(
    () => (execution !== null ? extractLUSteps(execution.result) : []),
    [execution]
  );

  const stepper = useStepper({
    stepCount: steps.length,
    executionKey: execution?.executionId ?? 0,
  });

  const activeStep = steps[stepper.activeStepIndex];

  const hasRowSwaps = useMemo(() => {
    if (execution === null) {
      return false;
    }
    if (execution.result.ok) {
      return execution.result.value.rowSwapCount > 0;
    }
    return steps.some((step) => step.kind === 'swap');
  }, [execution, steps]);

  const formattedActiveStep = useMemo(
    () =>
      activeStep !== undefined
        ? formatLUStep(activeStep, decimalDigits, hasRowSwaps)
        : null,
    [activeStep, decimalDigits, hasRowSwaps]
  );

  const formattedVerification = useMemo(() => {
    if (execution === null || !execution.result.ok) {
      return null;
    }
    return formatLUVerification(execution.result.value, decimalDigits);
  }, [execution, decimalDigits]);

  const currentDraftSignature = useMemo(() => serializeLUDraftSignature(draft), [draft]);
  const isExecutionStale =
    execution !== null && execution.draftSignature !== currentDraftSignature;

  const forwardSubstitutionSteps = useMemo(() => {
    if (execution === null) {
      return [];
    }
    if (execution.result.ok) {
      return execution.result.value.forwardSubstitutionSteps;
    }
    return execution.result.partialTrace?.forwardSubstitutionSteps ?? [];
  }, [execution]);

  const backwardSubstitutionSteps = useMemo(() => {
    if (execution === null) {
      return [];
    }
    if (execution.result.ok) {
      return execution.result.value.backwardSubstitutionSteps;
    }
    return execution.result.partialTrace?.backwardSubstitutionSteps ?? [];
  }, [execution]);

  const handleLoadPreset = (preset: LinearSystemPreset) => {
    setDraft(buildLUDraftFromPreset(preset));
    setValidationError(null);
    setExecution(null);
  };

  const handleResetAll = () => {
    setDraft(createDefaultLUDraft());
    setValidationError(null);
    setExecution(null);
    setActiveTabId('procedure');
  };

  const handleCalculate = () => {
    const parsedInputs = parseLUDraftInputs(draft);
    if (!parsedInputs.ok) {
      setValidationError(parsedInputs.error);
      setExecution(null);
      return;
    }

    setValidationError(null);
    const { coefficientMatrixA, rightHandSideVectorB } = parsedInputs.value;
    const solverResult = solveLinearSystemWithLU(coefficientMatrixA, rightHandSideVectorB, {
      enablePartialPivoting: draft.enablePartialPivoting,
    });

    setExecution((previousExecution) => ({
      executionId: (previousExecution?.executionId ?? 0) + 1,
      confirmedMatrixA: coefficientMatrixA,
      confirmedVectorB: rightHandSideVectorB,
      confirmedEnablePartialPivoting: draft.enablePartialPivoting,
      draftSignature: serializeLUDraftSignature(draft),
      result: solverResult,
    }));
  };

  const handleEnablePivotingAndRetry = () => {
    if (execution === null) {
      return;
    }

    const updatedDraft: LUDraftState = {
      dimension: execution.confirmedMatrixA.length,
      matrixCells: execution.confirmedMatrixA.map((row) => row.map((entry) => String(entry))),
      rhsCells: execution.confirmedVectorB.map((entry) => String(entry)),
      enablePartialPivoting: true,
      selectedPresetId: draft.selectedPresetId,
    };

    setDraft(updatedDraft);
    setValidationError(null);

    const retryResult = solveLinearSystemWithLU(
      execution.confirmedMatrixA,
      execution.confirmedVectorB,
      { enablePartialPivoting: true }
    );

    setExecution((previousExecution) => ({
      executionId: (previousExecution?.executionId ?? 0) + 1,
      confirmedMatrixA: execution.confirmedMatrixA,
      confirmedVectorB: execution.confirmedVectorB,
      confirmedEnablePartialPivoting: true,
      draftSignature: serializeLUDraftSignature(updatedDraft),
      result: retryResult,
    }));
  };

  const showSolutionMarker =
    execution !== null && shouldShowLUSolutionMarker(execution.result, activeStep);

  const solutionPoint2D: [number, number] | undefined = useMemo(() => {
    if (!showSolutionMarker || execution === null || !execution.result.ok) {
      return undefined;
    }
    const sol = execution.result.value.solutionVectorX;
    if (sol.length !== 2) {
      return undefined;
    }
    return [readVectorEntry(sol, 0), readVectorEntry(sol, 1)];
  }, [showSolutionMarker, execution]);

  const solutionPoint3D: [number, number, number] | undefined = useMemo(() => {
    if (!showSolutionMarker || execution === null || !execution.result.ok) {
      return undefined;
    }
    const sol = execution.result.value.solutionVectorX;
    if (sol.length !== 3) {
      return undefined;
    }
    return [readVectorEntry(sol, 0), readVectorEntry(sol, 1), readVectorEntry(sol, 2)];
  }, [showSolutionMarker, execution]);

  const activeStepMatrixP = useMemo(() => {
    if (activeStep === undefined) {
      return null;
    }
    if ('matrixP' in activeStep) {
      return activeStep.matrixP;
    }
    if (execution !== null && execution.result.ok) {
      return execution.result.value.matrixP;
    }
    return null;
  }, [activeStep, execution]);

  const inputsColumn = (
    <>
      <Panel
        title="Ejemplos de clase"
        description="Cargue un sistema verificado para llenar la cuadrícula y pulsar Calcular."
        action={<BookOpen aria-hidden="true" className="size-4 text-muted-foreground" />}
      >
        <div className="flex flex-wrap gap-2">
          {luPresets.map((preset) => {
            const isSelected = draft.selectedPresetId === preset.id;
            return (
              <Button
                key={preset.id}
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleLoadPreset(preset)}
              >
                {LU_PRESET_LABELS[preset.id] ?? preset.id}
              </Button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Sistema lineal [A | b]"
        description="Eliminación de Doolittle (L con unos en la diagonal)."
      >
        <div className="flex flex-col gap-4">
          <MatrixInput
            dimension={draft.dimension}
            matrixCells={draft.matrixCells}
            rhsCells={draft.rhsCells}
            onDimensionChange={(nextDimension) => {
              setValidationError(null);
              setDraft((previous) => resizeLUDraft(previous, nextDimension));
            }}
            onMatrixCellChange={(rowIndex, columnIndex, nextValue) => {
              setValidationError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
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
                matrixCells,
                rhsCells,
              }));
            }}
            error={validationError}
            errorElementId={validationError !== null ? formErrorAlertId : undefined}
          />

          <Separator />

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor={pivotingSwitchId} className="text-sm font-medium text-foreground">
                Pivoteo parcial (PA = LU)
              </Label>
              <span className="text-xs text-muted-foreground">
                Intercambia filas para evitar pivotes nulos o muy pequeños.
              </span>
            </div>
            <Switch
              id={pivotingSwitchId}
              checked={draft.enablePartialPivoting}
              onCheckedChange={(checked) => {
                setValidationError(null);
                setDraft((previous) => ({
                  ...previous,
                  enablePartialPivoting: checked,
                }));
              }}
            />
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
        title="Resultados de la factorización LU"
        description="El procedimiento paso a paso, las sustituciones y la vista geométrica aparecerán al confirmar el sistema."
      >
        <Empty className="border border-dashed border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Layers />
            </EmptyMedia>
            <EmptyTitle>Listo para factorizar</EmptyTitle>
            <EmptyDescription>
              Seleccione un ejemplo de clase o ingrese los coeficientes de A y b, luego pulse{' '}
              <strong>Calcular</strong>.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Panel>
    ) : (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ContinuousTabs
            tabs={LU_VIEW_TABS}
            value={activeTabId}
            onValueChange={setActiveTabId}
            ariaLabel="Vistas de Factorización LU"
          />

          <div className="flex flex-wrap items-center gap-2">
            {execution.result.ok ? (
              <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)]">
                <CheckCircle2 aria-hidden="true" className="size-3.5" />
                Factorización completada
              </Badge>
            ) : (
              <Badge variant="destructive">
                <ShieldAlert aria-hidden="true" className="size-3.5" />
                Detenido — traza parcial
              </Badge>
            )}
            <Badge variant="outline">
              {execution.confirmedEnablePartialPivoting || hasRowSwaps ? 'PA = LU' : 'A = LU'}
            </Badge>
            {isExecutionStale ? (
              <Badge variant="secondary">Resultado anterior al borrador actual</Badge>
            ) : null}
          </div>
        </div>

        {!execution.result.ok ? (
          <MethodErrorAlert
            error={execution.result.error}
            decimalDigits={decimalDigits}
            action={
              execution.result.error.code === 'ZERO_PIVOT' ? (
                <Button type="button" size="sm" onClick={handleEnablePivotingAndRetry}>
                  <Sparkles data-icon="inline-start" />
                  Activar pivoteo parcial (PA = LU) y recalcular
                </Button>
              ) : undefined
            }
          />
        ) : null}

        <StepControls
          stepper={stepper}
          currentStepLabel={formattedActiveStep?.title}
          ariaLabel="Controles de pasos de factorización LU"
        />

        {activeTabId === 'procedure' ? (
          <div className="flex flex-col gap-4">
            {activeStep !== undefined && formattedActiveStep !== null ? (
              <Panel
                title={formattedActiveStep.title}
                description="Matrices L y U actualizadas en el paso seleccionado."
                action={
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    {formattedActiveStep.operationText}
                  </Badge>
                }
              >
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3">
                    <Tex latex={formattedActiveStep.operationLatex} block />
                    {formattedActiveStep.lowerFactorNoteLatex !== undefined ? (
                      <div className="flex justify-center">
                        <Badge variant="outline">
                          <Tex latex={formattedActiveStep.lowerFactorNoteLatex} />
                        </Badge>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Referencias de color:</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full border border-border"
                        style={{ backgroundColor: plotTheme.pivotHex }}
                      />
                      <span>Pivote</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full border border-border"
                        style={{ backgroundColor: plotTheme.modifiedHex }}
                      />
                      <span>Fila o factor modificado</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full border border-border"
                        style={{ backgroundColor: plotTheme.convergedHex }}
                      />
                      <span>Factorización final</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <MatrixTex
                        matrix={activeStep.matrixL}
                        decimalDigits={decimalDigits}
                        highlights={formattedActiveStep.highlightsL}
                        plotTheme={plotTheme}
                        prefixLatex="L"
                        ariaLabel="Matriz triangular inferior L"
                      />
                    </div>
                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <MatrixTex
                        matrix={activeStep.matrixU}
                        decimalDigits={decimalDigits}
                        highlights={formattedActiveStep.highlightsU}
                        plotTheme={plotTheme}
                        prefixLatex="U"
                        ariaLabel="Matriz triangular superior U"
                      />
                    </div>
                  </div>

                  {activeStepMatrixP !== null &&
                  (execution.confirmedEnablePartialPivoting || hasRowSwaps) ? (
                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <MatrixTex
                        matrix={activeStepMatrixP}
                        decimalDigits={decimalDigits}
                        plotTheme={plotTheme}
                        prefixLatex="P"
                        ariaLabel="Matriz de permutación P"
                      />
                    </div>
                  ) : null}
                </div>
              </Panel>
            ) : null}

            <SubstitutionCollapsibleSection
              title="Sustitución hacia adelante"
              formulaLatex={hasRowSwaps ? 'Ly = Pb' : 'Ly = b'}
              steps={forwardSubstitutionSteps}
              variableSymbol="y"
              resultVector={execution.result.ok ? execution.result.value.intermediateVectorY : undefined}
              decimalDigits={decimalDigits}
              defaultOpen={execution.result.ok && activeStep?.kind === 'factorized'}
            />

            <SubstitutionCollapsibleSection
              title="Sustitución hacia atrás"
              formulaLatex="Ux = y"
              steps={backwardSubstitutionSteps}
              variableSymbol="x"
              resultVector={execution.result.ok ? execution.result.value.solutionVectorX : undefined}
              decimalDigits={decimalDigits}
              defaultOpen={execution.result.ok && activeStep?.kind === 'factorized'}
            />

            {execution.result.ok && formattedVerification !== null ? (
              <Panel
                title="Solución y comprobaciones"
                description="Verificación de determinantes con signo por intercambios y residuo en norma infinito."
                action={
                  <Badge variant="outline" className="tabular-nums">
                    {execution.result.value.rowSwapCount}{' '}
                    {execution.result.value.rowSwapCount === 1 ? 'intercambio' : 'intercambios'}
                  </Badge>
                }
              >
                <div className="flex flex-col gap-4">
                  <div className="rounded-lg border border-border bg-muted/25 px-4 py-3">
                    <Tex
                      latex={`x = ${formatColumnVectorLatex(execution.result.value.solutionVectorX, decimalDigits)}`}
                      block
                      ariaLabel="Vector solución x"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-xs text-muted-foreground">det(A)</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                        {formattedVerification.determinantAText}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-xs text-muted-foreground">det(L) · det(U)</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                        {formattedVerification.determinantLText} ·{' '}
                        {formattedVerification.determinantUText}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-xs text-muted-foreground">Residuo ‖Ax − b‖∞</p>
                      <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                        {formattedVerification.residualText}
                      </p>
                    </div>
                  </div>

                  <Separator />

                  <div className="flex flex-col gap-2">
                    <Tex latex={formattedVerification.determinantPALatex} block />
                    <Tex latex={formattedVerification.determinantALatex} block />
                    <Tex latex={formattedVerification.residualLatex} block />
                  </div>
                </div>
              </Panel>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {execution.result.ok && !showSolutionMarker && execution.confirmedMatrixA.length <= 3 ? (
              <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
                El sistema se muestra como referencia fija. Seleccione el paso{' '}
                <strong className="text-foreground">Factorización completada</strong> para resaltar
                el marcador de la solución.
              </div>
            ) : null}

            {execution.confirmedMatrixA.length === 2 ? (
              <CartesianPlane2D
                coefficientMatrixA={execution.confirmedMatrixA}
                rightHandSideVectorB={execution.confirmedVectorB}
                solutionPoint={solutionPoint2D}
                decimalDigits={decimalDigits}
                theme={theme}
                plotTheme={plotTheme}
                title="Geometría del sistema 2×2"
              />
            ) : execution.confirmedMatrixA.length === 3 ? (
              <Planes3D
                coefficientMatrixA={execution.confirmedMatrixA}
                rightHandSideVectorB={execution.confirmedVectorB}
                solutionPoint={solutionPoint3D}
                decimalDigits={decimalDigits}
                theme={theme}
                plotTheme={plotTheme}
                title="Geometría del sistema 3×3"
              />
            ) : (
              <Panel
                title="Gráfico geométrico no disponible"
                description={`Dimensión confirmada: ${execution.confirmedMatrixA.length}×${execution.confirmedMatrixA.length}.`}
              >
                <Empty className="border border-dashed border-border bg-muted/20 py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Compass />
                    </EmptyMedia>
                    <EmptyTitle>Dimensión n ≥ 4 no representable</EmptyTitle>
                    <EmptyDescription>
                      La representación geométrica de rectas y planos aplica únicamente a sistemas
                      de dimensión 2×2 y 3×3. El procedimiento algebraico y las sustituciones siguen
                      disponibles en la pestaña Procedimiento.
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
