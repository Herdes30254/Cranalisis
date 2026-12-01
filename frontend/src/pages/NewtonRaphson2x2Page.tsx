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
  Spline,
  Table2,
} from 'lucide-react';
import { compileNewtonSystem, type CompiledNewtonSystem } from '@cranalisis/backend/expr/compileSystem';
import { solveCompiledNewtonSystem } from '@cranalisis/backend/methods/newtonRaphson2x2';
import {
  parseNumericInput,
  validateMaximumIterationCount,
  validateStoppingErrorTolerance,
} from '@cranalisis/backend/numeric';
import { NONLINEAR_PRESETS } from '@cranalisis/backend/presets/nonlinearPresets';
import {
  DEFAULT_MAXIMUM_ITERATION_COUNT,
  DEFAULT_STOPPING_ERROR_TOLERANCE,
  type MethodError,
  type NewtonIterationStep,
  type NewtonTrace,
  type NonlinearPresetId,
  type NonlinearSystemPreset,
  type PartialNewtonTrace,
  type Result,
} from '@cranalisis/backend/types';
import {
  formatNewtonIterationStep,
  formatNewtonSeedStep,
  formatSymbolicNewtonSystem,
  type FormattedSymbolicNewtonSystem,
} from '@/format/formatNewton';
import { formatNumber, formatPoint2D } from '@/format/formatNumber';
import { ErrorPlot, type ErrorPlotSeries } from '@/components/charts/ErrorPlot';
import { MethodWorkspaceLayout, Panel } from '@/components/layout/Panel';
import { EquationInput } from '@/components/math/EquationInput';
import { IterationTable, type IterationTableRow } from '@/components/math/IterationTable';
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

const NEWTON_PRESET_LABELS: Record<NonlinearPresetId, string> = {
  'nr-polinomico': 'Polinómico (clase)',
  'nr-circulo-exp': 'Círculo y exp(x)',
  'nr-trigonometrico': 'Trigonométrico',
  'nr-logaritmico': 'Logarítmico ln(x·y)',
  'nr-balizas': 'Balizas (2 círculos)',
};

const NEWTON_VIEW_TABS: readonly ContinuousTabItem[] = [
  { id: 'procedure', label: 'Procedimiento', icon: <ListOrdered className="size-4" /> },
  { id: 'table', label: 'Tabla', icon: <Table2 className="size-4" /> },
  { id: 'charts', label: 'Gráficos', icon: <Compass className="size-4" /> },
];

export interface NewtonDraftState {
  equationOneText: string;
  equationTwoText: string;
  seedCells: [string, string];
  toleranceText: string;
  maxIterationsText: string;
  selectedPresetId: NonlinearPresetId | null;
}

export interface CompiledSystemCache {
  equationPairKey: string;
  equationOneText: string;
  equationTwoText: string;
  compiledSystem: CompiledNewtonSystem;
  symbolicFormatted: FormattedSymbolicNewtonSystem;
}

export interface NewtonExecutionRecord {
  executionId: number;
  compiledCache: CompiledSystemCache;
  confirmedSeed: [number, number];
  confirmedTolerance: number;
  confirmedMaxIterations: number;
  draftSignature: string;
  result: Result<NewtonTrace, PartialNewtonTrace>;
}

export function createDefaultNewtonDraft(): NewtonDraftState {
  return {
    equationOneText: '',
    equationTwoText: '',
    seedCells: ['1', '1'],
    toleranceText: String(DEFAULT_STOPPING_ERROR_TOLERANCE),
    maxIterationsText: String(DEFAULT_MAXIMUM_ITERATION_COUNT),
    selectedPresetId: null,
  };
}

export function buildNewtonDraftFromPreset(preset: NonlinearSystemPreset): NewtonDraftState {
  return {
    equationOneText: preset.equationOneText,
    equationTwoText: preset.equationTwoText,
    seedCells: [String(preset.initialPoint[0]), String(preset.initialPoint[1])],
    toleranceText: String(preset.stoppingErrorTolerance),
    maxIterationsText: String(preset.maximumIterationCount),
    selectedPresetId: preset.id,
  };
}

export function buildEquationPairKey(eq1: string, eq2: string): string {
  return `${eq1.trim()}||${eq2.trim()}`;
}

export function serializeNewtonDraftSignature(draft: NewtonDraftState): string {
  return `${draft.equationOneText.trim()}||${draft.equationTwoText.trim()}|${draft.seedCells[0].trim()},${draft.seedCells[1].trim()}|${draft.toleranceText.trim()}|${draft.maxIterationsText.trim()}`;
}

export function parseNewtonScalarDraftInputs(
  draft: Pick<NewtonDraftState, 'seedCells' | 'toleranceText' | 'maxIterationsText'>
): Result<
  {
    initialPoint: [number, number];
    stoppingErrorTolerance: number;
    maximumIterationCount: number;
  },
  never
> {
  const parsedX0 = parseNumericInput(draft.seedCells[0], {
    field: 'initialPoint',
    entryIndex: 0,
  });
  if (!parsedX0.ok) {
    return parsedX0;
  }
  const parsedY0 = parseNumericInput(draft.seedCells[1], {
    field: 'initialPoint',
    entryIndex: 1,
  });
  if (!parsedY0.ok) {
    return parsedY0;
  }

  const parsedTol = parseNumericInput(draft.toleranceText, {
    field: 'stoppingErrorTolerance',
  });
  if (!parsedTol.ok) {
    return parsedTol;
  }
  const validatedTol = validateStoppingErrorTolerance(parsedTol.value);
  if (!validatedTol.ok) {
    return validatedTol;
  }

  const parsedMaxIter = parseNumericInput(draft.maxIterationsText, {
    field: 'maximumIterationCount',
  });
  if (!parsedMaxIter.ok) {
    return parsedMaxIter;
  }
  const validatedMaxIter = validateMaximumIterationCount(parsedMaxIter.value);
  if (!validatedMaxIter.ok) {
    return validatedMaxIter;
  }

  return {
    ok: true,
    value: {
      initialPoint: [parsedX0.value, parsedY0.value],
      stoppingErrorTolerance: validatedTol.value,
      maximumIterationCount: validatedMaxIter.value,
    },
  };
}

export function extractNewtonAcceptedSteps(
  result: Result<NewtonTrace, PartialNewtonTrace>
): readonly NewtonIterationStep[] {
  if (result.ok) {
    return result.value.iterations;
  }
  return result.partialTrace?.iterations ?? [];
}

export function projectNewtonPresentationRows(
  initialPoint: readonly [number, number],
  acceptedSteps: readonly NewtonIterationStep[]
): IterationTableRow[] {
  const rows: IterationTableRow[] = [
    {
      iterationIndex: 0,
      coordinates: [initialPoint[0], initialPoint[1]],
      stepErrorInfinityNorm: null,
    },
  ];

  for (const step of acceptedSteps) {
    rows.push({
      iterationIndex: step.iterationIndex,
      coordinates: [step.nextPoint[0], step.nextPoint[1]],
      stepErrorInfinityNorm: step.stepErrorInfinityNorm,
    });
  }

  return rows;
}

export interface NewtonRaphson2x2PageProps {
  decimalDigits: number;
  plotTheme: PlotThemeTokens;
}

export function NewtonRaphson2x2Page({
  decimalDigits,
  plotTheme,
}: NewtonRaphson2x2PageProps) {
  const baseId = useId();
  const toleranceInputId = `${baseId}-tolerance`;
  const maxIterInputId = `${baseId}-max-iter`;
  const formErrorAlertId = `${baseId}-form-error`;

  const [draft, setDraft] = useState<NewtonDraftState>(() => createDefaultNewtonDraft());
  const [formError, setFormError] = useState<MethodError | null>(null);
  const [execution, setExecution] = useState<NewtonExecutionRecord | null>(null);
  const [activeTabId, setActiveTabId] = useState<string>('procedure');

  const acceptedSteps = useMemo(
    () => (execution !== null ? extractNewtonAcceptedSteps(execution.result) : []),
    [execution]
  );

  const tableRows = useMemo(() => {
    if (execution === null) {
      return [];
    }
    return projectNewtonPresentationRows(execution.confirmedSeed, acceptedSteps);
  }, [execution, acceptedSteps]);

  const stepper = useStepper({
    stepCount: tableRows.length,
    executionKey: execution?.executionId ?? 0,
  });

  const formattedSeedStep = useMemo(() => {
    if (execution === null) {
      return null;
    }
    return formatNewtonSeedStep(execution.confirmedSeed, decimalDigits);
  }, [execution, decimalDigits]);

  const activeIterationStep =
    stepper.activeStepIndex > 0 ? acceptedSteps[stepper.activeStepIndex - 1] : undefined;

  const formattedActiveIteration = useMemo(() => {
    if (activeIterationStep === undefined) {
      return null;
    }
    return formatNewtonIterationStep(activeIterationStep, decimalDigits);
  }, [activeIterationStep, decimalDigits]);

  const errorPlotSeries: ErrorPlotSeries[] = useMemo(
    () => [
      {
        id: 'newton-2x2',
        label: 'Newton–Raphson 2×2',
        points: tableRows.map((row, stepIndex) => ({
          iterationIndex: row.iterationIndex,
          stepIndex,
          stepError: row.stepErrorInfinityNorm,
        })),
      },
    ],
    [tableRows]
  );

  const currentDraftSignature = useMemo(() => serializeNewtonDraftSignature(draft), [draft]);
  const isExecutionStale =
    execution !== null && execution.draftSignature !== currentDraftSignature;

  const handleLoadPreset = (preset: NonlinearSystemPreset) => {
    setDraft(buildNewtonDraftFromPreset(preset));
    setFormError(null);
    setExecution(null);
  };

  const handleResetAll = () => {
    setDraft(createDefaultNewtonDraft());
    setFormError(null);
    setExecution(null);
    setActiveTabId('procedure');
  };

  const handleCalculate = () => {
    const parsedScalars = parseNewtonScalarDraftInputs(draft);
    if (!parsedScalars.ok) {
      setFormError(parsedScalars.error);
      setExecution(null);
      return;
    }

    const pairKey = buildEquationPairKey(draft.equationOneText, draft.equationTwoText);
    let nextCompiledCache: CompiledSystemCache;

    if (execution !== null && execution.compiledCache.equationPairKey === pairKey) {
      nextCompiledCache = execution.compiledCache;
    } else {
      const compiledResult = compileNewtonSystem(draft.equationOneText, draft.equationTwoText);
      if (!compiledResult.ok) {
        setFormError(compiledResult.error);
        setExecution(null);
        return;
      }
      nextCompiledCache = {
        equationPairKey: pairKey,
        equationOneText: draft.equationOneText.trim(),
        equationTwoText: draft.equationTwoText.trim(),
        compiledSystem: compiledResult.value,
        symbolicFormatted: formatSymbolicNewtonSystem(compiledResult.value.symbolicSystem),
      };
    }

    setFormError(null);
    const { initialPoint, stoppingErrorTolerance, maximumIterationCount } = parsedScalars.value;
    const solverResult = solveCompiledNewtonSystem(
      nextCompiledCache.compiledSystem,
      initialPoint,
      { stoppingErrorTolerance, maximumIterationCount }
    );

    setExecution((previous) => ({
      executionId: (previous?.executionId ?? 0) + 1,
      compiledCache: nextCompiledCache,
      confirmedSeed: initialPoint,
      confirmedTolerance: stoppingErrorTolerance,
      confirmedMaxIterations: maximumIterationCount,
      draftSignature: serializeNewtonDraftSignature(draft),
      result: solverResult,
    }));
  };

  const isToleranceInvalid =
    formError !== null &&
    formError.code === 'INVALID_INPUT' &&
    formError.field === 'stoppingErrorTolerance';
  const isMaxIterInvalid =
    formError !== null &&
    formError.code === 'INVALID_INPUT' &&
    formError.field === 'maximumIterationCount';

  const inputsColumn = (
    <>
      <Panel
        title="Ejemplos de clase"
        description="Los cinco sistemas no lineales verificados con sus semillas sugeridas."
        action={<BookOpen aria-hidden="true" className="size-4 text-muted-foreground" />}
      >
        <div className="flex flex-wrap gap-2">
          {NONLINEAR_PRESETS.map((preset) => {
            const isSelected = draft.selectedPresetId === preset.id;
            return (
              <Button
                key={preset.id}
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                className="rounded-full"
                onClick={() => handleLoadPreset(preset)}
              >
                {NEWTON_PRESET_LABELS[preset.id]}
              </Button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Sistema no lineal 2×2"
        description="Escriba f₁(x, y) y f₂(x, y); la vista previa y validación AST son en vivo."
      >
        <div className="flex flex-col gap-4">
          <EquationInput
            field="f1"
            label="Ecuación f₁(x, y)"
            value={draft.equationOneText}
            placeholder="Ej.: x^2 + x*y - 10"
            showSyntaxGuide
            externalError={formError}
            externalErrorId={formError !== null ? formErrorAlertId : undefined}
            onChange={(nextValue) => {
              setFormError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                equationOneText: nextValue,
              }));
            }}
          />

          <EquationInput
            field="f2"
            label="Ecuación f₂(x, y)"
            value={draft.equationTwoText}
            placeholder="Ej.: y + 3*x*y^2 - 57"
            externalError={formError}
            externalErrorId={formError !== null ? formErrorAlertId : undefined}
            onChange={(nextValue) => {
              setFormError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                equationTwoText: nextValue,
              }));
            }}
          />

          <Separator />

          <VectorInput
            label="Punto inicial X⁽⁰⁾ = (x₀, y₀)"
            field="initialPoint"
            entryLabels={['x₀', 'y₀']}
            values={draft.seedCells}
            onValueChange={(entryIndex, nextValue) => {
              setFormError(null);
              setDraft((previous) => ({
                ...previous,
                selectedPresetId: null,
                seedCells:
                  entryIndex === 0
                    ? [nextValue, previous.seedCells[1]]
                    : [previous.seedCells[0], nextValue],
              }));
            }}
            error={formError}
            errorElementId={formError !== null ? formErrorAlertId : undefined}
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
                  setFormError(null);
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
                  setFormError(null);
                  setDraft((previous) => ({ ...previous, maxIterationsText: event.target.value }));
                }}
                className="text-right text-sm tabular-nums"
              />
            </div>
          </div>

          {formError !== null ? (
            <MethodErrorAlert
              id={formErrorAlertId}
              error={formError}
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
        title="Resultados de Newton–Raphson 2×2"
        description="Jacobiana simbólica, pasos matriciales, tabla y gráfica de error aparecerán al calcular."
      >
        <Empty className="border border-dashed border-border bg-muted/20 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Spline />
            </EmptyMedia>
            <EmptyTitle>Listo para resolver el sistema no lineal</EmptyTitle>
            <EmptyDescription>
              Elija un ejemplo de clase o ingrese <code>f₁(x, y)</code>, <code>f₂(x, y)</code> y el
              punto inicial, luego pulse <strong>Calcular</strong>.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Panel>
    ) : (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ContinuousTabs
            tabs={NEWTON_VIEW_TABS}
            value={activeTabId}
            onValueChange={setActiveTabId}
            ariaLabel="Vistas de Newton–Raphson 2×2"
          />

          <div className="flex flex-wrap items-center gap-2">
            {execution.result.ok ? (
              execution.result.value.converged ? (
                <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)] tabular-nums">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  Convergió en {acceptedSteps.length}{' '}
                  {acceptedSteps.length === 1 ? 'iteración' : 'iteraciones'}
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
                Detenido — {acceptedSteps.length} actualizaciones aceptadas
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
              aproximación calculada y la evolución del error.
            </AlertDescription>
          </Alert>
        ) : null}

        <StepControls
          stepper={stepper}
          currentStepLabel={
            stepper.activeStepIndex === 0
              ? formattedSeedStep?.title
              : formattedActiveIteration?.title
          }
          ariaLabel="Controles de iteración de Newton–Raphson 2×2"
        />

        {activeTabId === 'procedure' ? (
          <div className="flex flex-col gap-4">
            <Panel
              title="Sistema simbólico y matriz Jacobiana"
              description="Derivadas parciales simbólicas calculadas una vez al confirmar las ecuaciones."
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/25 px-4 py-3">
                  <Tex latex={execution.compiledCache.symbolicFormatted.equationOneLatex} block />
                  <Tex latex={execution.compiledCache.symbolicFormatted.equationTwoLatex} block />
                </div>
                <div className="rounded-lg border border-border bg-muted/25 px-4 py-3">
                  <Tex
                    latex={execution.compiledCache.symbolicFormatted.jacobianLatex}
                    block
                    ariaLabel="Matriz Jacobiana simbólica J(x, y)"
                  />
                </div>
              </div>
            </Panel>

            {stepper.activeStepIndex === 0 && formattedSeedStep !== null ? (
              <Panel
                title={formattedSeedStep.title}
                description="Punto inicial X⁽⁰⁾ confirmado para iniciar las iteraciones."
                action={<Badge variant="outline">Semilla</Badge>}
              >
                <div className="rounded-lg border border-border bg-muted/25 px-4 py-3">
                  <Tex latex={formattedSeedStep.pointLatex} block />
                </div>
              </Panel>
            ) : formattedActiveIteration !== null ? (
              <Panel
                title={formattedActiveIteration.title}
                description={`Evaluación en X⁽${formattedActiveIteration.iterationIndex - 1}⁾ = ${formattedActiveIteration.previousPointText} y actualización al candidato.`}
                action={
                  <Badge variant="outline" className="font-mono tabular-nums">
                    E⁽{formattedActiveIteration.iterationIndex}⁾ = {formattedActiveIteration.stepErrorText}
                  </Badge>
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                    <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5">
                      <Tex latex={formattedActiveIteration.functionVectorLatex} block />
                    </div>
                    <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5">
                      <Tex latex={formattedActiveIteration.jacobianMatrixLatex} block />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                    <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5">
                      <Tex latex={formattedActiveIteration.determinantLatex} block />
                    </div>
                    <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5">
                      <Tex latex={formattedActiveIteration.inverseJacobianLatex} block />
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-muted/25 px-3 py-2.5">
                    <Tex latex={formattedActiveIteration.deltaVectorLatex} block />
                  </div>

                  <div className="rounded-lg border border-border bg-secondary/30 px-3 py-2.5">
                    <Tex latex={formattedActiveIteration.updateEquationLatex} block />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-card px-3 py-2">
                      <Tex latex={formattedActiveIteration.stepErrorLatex} block />
                    </div>
                    <div className="rounded-lg border border-border bg-card px-3 py-2">
                      <Tex latex={formattedActiveIteration.residualLatex} block />
                    </div>
                  </div>
                </div>
              </Panel>
            ) : null}

            {execution.result.ok ? (
              <Panel
                title={
                  execution.result.value.converged
                    ? 'Raíz aproximada encontrada'
                    : 'Última aproximación (MAX_ITER)'
                }
                description="Punto final de la traza, último error de paso y residuo ‖F(X)‖∞."
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="text-xs text-muted-foreground">Punto final (x, y)</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                      {formatPoint2D(execution.result.value.rootPoint, decimalDigits).text}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="text-xs text-muted-foreground">Último error E⁽ᵏ⁾</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                      {acceptedSteps[acceptedSteps.length - 1] !== undefined
                        ? formatNumber(
                            acceptedSteps[acceptedSteps.length - 1]?.stepErrorInfinityNorm ?? 0,
                            decimalDigits
                          ).text
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="text-xs text-muted-foreground">Residuo ‖F(X)‖∞</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                      {acceptedSteps[acceptedSteps.length - 1] !== undefined
                        ? formatNumber(
                            acceptedSteps[acceptedSteps.length - 1]?.residualInfinityNorm ?? 0,
                            decimalDigits
                          ).text
                        : '—'}
                    </p>
                  </div>
                </div>
              </Panel>
            ) : null}
          </div>
        ) : activeTabId === 'table' ? (
          <IterationTable
            rows={tableRows}
            coordinateLabels={['x', 'y']}
            activeStepIndex={stepper.activeStepIndex}
            onSelectStepIndex={stepper.setActiveStepIndex}
            decimalDigits={decimalDigits}
            caption="Iteraciones de Newton–Raphson 2×2"
          />
        ) : (
          <div className="flex flex-col gap-4">
            <ErrorPlot
              series={errorPlotSeries}
              stoppingErrorTolerance={execution.confirmedTolerance}
              activeStepIndex={stepper.activeStepIndex}
              onSelectStep={stepper.setActiveStepIndex}
              decimalDigits={decimalDigits}
              plotTheme={plotTheme}
              uiRevision={`newton-err-${execution.executionId}`}
            />
          </div>
        )}
      </div>
    );

  return <MethodWorkspaceLayout inputsColumn={inputsColumn} resultsColumn={resultsColumn} />;
}
