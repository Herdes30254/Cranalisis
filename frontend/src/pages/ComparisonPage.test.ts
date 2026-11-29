import { describe, expect, it } from 'vitest';
import { getLinearPresetById } from '@cranalisis/backend/presets/linearPresets';
import { LIGHT_PLOT_THEME_FALLBACK } from '@/hooks/usePlotTheme';
import {
  buildSorSweepFigure,
  formatComparisonSeriesLabel,
  runSorOmegaSweep,
  runThreeMethodComparison,
  SOR_SWEEP_OMEGA_TICKS,
} from './ComparisonPage';

describe('ComparisonPage three-method comparison and SOR sweep', () => {
  it('reproduces sor-clasico counts at 1e-7 (78 / 32 / 15), preserves SOR label at omega=1, and builds 39 sweep samples', () => {
    const preset = getLinearPresetById('sor-clasico');
    const sharedInputs = {
      coefficientMatrixA: preset.coefficientMatrixA,
      rightHandSideVectorB: preset.rightHandSideVectorB,
      initialGuessVector: preset.initialGuessVector ?? [1, 1, 1],
      stoppingErrorTolerance: preset.stoppingErrorTolerance ?? 1e-7,
      maximumIterationCount: preset.maximumIterationCount ?? 100,
    };

    const [jacobi, gs, sor] = runThreeMethodComparison(sharedInputs, 1.25);
    expect(jacobi.status).toBe('TOLERANCE');
    expect(jacobi.completedIterationCount).toBe(78);
    expect(gs.status).toBe('TOLERANCE');
    expect(gs.completedIterationCount).toBe(32);
    expect(sor.status).toBe('TOLERANCE');
    expect(sor.completedIterationCount).toBe(15);

    // Even when selected omega = 1, the 3rd series preserves its comparison label
    const [, gsAtOne, sorAtOne] = runThreeMethodComparison(sharedInputs, 1);
    expect(formatComparisonSeriesLabel(gsAtOne, 2)).toBe('Gauss–Seidel (ω = 1)');
    expect(formatComparisonSeriesLabel(sorAtOne, 2)).toBe('SOR elegido (ω = 1,00)');

    // Sweep covers exact 39 ascending ticks 5..195 hundredths
    const sweep = runSorOmegaSweep(sharedInputs);
    expect(SOR_SWEEP_OMEGA_TICKS).toHaveLength(39);
    expect(sweep.samples).toHaveLength(39);
    expect(sweep.samples[0]?.relaxationFactorOmega).toBe(0.05);
    expect(sweep.samples[38]?.relaxationFactorOmega).toBe(1.95);
    expect(sweep.optimalSample).not.toBeNull();
    expect(sweep.optimalSample?.completedIterationCount).toBeLessThanOrEqual(15);
  });

  it('reproduces checklist §3 fixtures: all MAX_ITER (no optimal), tie breaking to 0.05, mixed states, and diverging gaps', () => {
    const identity2x2 = [
      [1, 0],
      [0, 1],
    ];
    const rhs = [1, 2];

    // 1. Seed (0, 0), maxIter = 1 -> all MAX_ITER, optimalSample === null
    const allMaxIterSweep = runSorOmegaSweep({
      coefficientMatrixA: identity2x2,
      rightHandSideVectorB: rhs,
      initialGuessVector: [0, 0],
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 1,
    });
    expect(allMaxIterSweep.convergedCount).toBe(0);
    expect(allMaxIterSweep.maxIterCount).toBe(39);
    expect(allMaxIterSweep.optimalSample).toBeNull();

    // 2. Seed (1, 2) -> all 39 tie at 1 update -> tie-breaker chooses lowest omega = 0.05
    const tieSweep = runSorOmegaSweep({
      coefficientMatrixA: identity2x2,
      rightHandSideVectorB: rhs,
      initialGuessVector: [1, 2],
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });
    expect(tieSweep.convergedCount).toBe(39);
    expect(tieSweep.optimalSample?.relaxationFactorOmega).toBe(0.05);
    expect(tieSweep.optimalSample?.completedIterationCount).toBe(1);

    // 3. Seed (0, 0), eps = 0.02, maxIter = 3 -> mixed TOLERANCE and MAX_ITER states
    const mixedSweep = runSorOmegaSweep({
      coefficientMatrixA: identity2x2,
      rightHandSideVectorB: rhs,
      initialGuessVector: [0, 0],
      stoppingErrorTolerance: 0.02,
      maximumIterationCount: 3,
    });
    expect(mixedSweep.convergedCount).toBeGreaterThan(0);
    expect(mixedSweep.maxIterCount).toBeGreaterThan(0);

    // 4. Divergent system A = [[1,2],[2,1]], b = [1,1], seed (0,0) -> FAILED samples with MethodError and null gaps
    const divergentSweep = runSorOmegaSweep({
      coefficientMatrixA: [
        [1, 2],
        [2, 1],
      ],
      rightHandSideVectorB: [1, 1],
      initialGuessVector: [0, 0],
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });
    expect(divergentSweep.failedCount).toBeGreaterThan(0);
    const failedSample = divergentSweep.samples.find((sample) => sample.status === 'FAILED');
    expect(failedSample?.error?.code).toBe('DIVERGENCE');

    const figure = buildSorSweepFigure({
      sweep: divergentSweep,
      selectedOmega: 1.25,
      decimalDigits: 4,
      plotTheme: LIGHT_PLOT_THEME_FALLBACK,
      uiRevision: 'test-sweep',
    });
    const curveTrace = figure.data[0] as { y?: (number | null)[]; connectgaps?: boolean };
    expect(curveTrace.connectgaps).toBe(false);
    expect(curveTrace.y?.some((value) => value === null)).toBe(true);
  });
});
