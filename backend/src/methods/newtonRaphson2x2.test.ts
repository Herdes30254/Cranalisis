import { describe, expect, it } from 'vitest';
import { compileNewtonSystem } from '../expr/compileSystem';
import {
  computeTrajectoryAutoFitDomain,
  DEFAULT_IMPLICIT_GRID_RESOLUTION,
  sampleImplicitCurvesGrid,
} from '../geometry/implicitGrid';
import { computeVectorDifferenceInfinityNorm } from '../numeric';
import { getNonlinearPresetById, NONLINEAR_PRESETS } from '../presets/nonlinearPresets';
import { IMPLICIT_PLOT_MAGNITUDE_CLIP } from '../types';
import { solveCompiledNewtonSystem, solveWithNewtonRaphson2x2 } from './newtonRaphson2x2';

describe('solveWithNewtonRaphson2x2 and nonlinear presets', () => {
  it('converges on all 5 canonical Newton-Raphson presets matching context.md §4.4 and §6 oracles', () => {
    expect(NONLINEAR_PRESETS).toHaveLength(5);

    for (const preset of NONLINEAR_PRESETS) {
      const result = solveWithNewtonRaphson2x2(
        preset.equationOneText,
        preset.equationTwoText,
        preset.initialPoint,
        {
          stoppingErrorTolerance: preset.stoppingErrorTolerance,
          maximumIterationCount: preset.maximumIterationCount,
        }
      );

      expect(result.ok).toBe(true);
      if (!result.ok) {
        continue;
      }

      const trace = result.value;
      const expectedRun = preset.expectedRuns[0];
      expect(expectedRun).toBeDefined();
      expect(trace.initialPoint).toEqual(preset.initialPoint);
      expect(trace.converged).toBe(true);
      expect(trace.stopReason).toBe('TOLERANCE');
      expect(trace.iterations).toHaveLength(expectedRun?.expectedIterationCount ?? -1);

      const firstStep = trace.iterations[0];
      expect(firstStep).toBeDefined();
      expect(firstStep?.iterationIndex).toBe(1);
      expect(firstStep?.previousPoint).toEqual(preset.initialPoint);

      const lastStep = trace.iterations[trace.iterations.length - 1];
      expect(lastStep).toBeDefined();
      expect(lastStep?.stepErrorInfinityNorm).toBeLessThanOrEqual(preset.stoppingErrorTolerance);
      expect(trace.rootPoint).toEqual(lastStep?.nextPoint);

      const solutionDistance = computeVectorDifferenceInfinityNorm(
        trace.rootPoint,
        preset.referenceSolution
      );
      expect(solutionDistance).toBeLessThanOrEqual(10 * preset.stoppingErrorTolerance);
    }
  });

  it('verifies nr-polinomico first update values and root precision', () => {
    const preset = getNonlinearPresetById('nr-polinomico');
    const result = solveWithNewtonRaphson2x2(
      preset.equationOneText,
      preset.equationTwoText,
      preset.initialPoint,
      {
        stoppingErrorTolerance: preset.stoppingErrorTolerance,
        maximumIterationCount: preset.maximumIterationCount,
      }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const firstStep = result.value.iterations[0];
    expect(firstStep).toBeDefined();
    if (!firstStep) {
      return;
    }

    // At (1.5, 3.5): F = (-2.5, 1.625), J = [[6.5, 1.5], [36.75, 32.5]], det J = 156.125
    expect(firstStep.functionValuesF[0]).toBeCloseTo(-2.5, 12);
    expect(firstStep.functionValuesF[1]).toBeCloseTo(1.625, 12);
    expect(firstStep.jacobianDeterminant).toBeCloseTo(156.125, 12);
    expect(firstStep.nextPoint[0]).toBeCloseTo(2.036028823058447, 10);
    expect(firstStep.nextPoint[1]).toBeCloseTo(2.843875100080064, 10);
    expect(result.value.rootPoint[0]).toBeCloseTo(2, 10);
    expect(result.value.rootPoint[1]).toBeCloseTo(3, 10);
  });

  it('produces zero step error in a single update when started directly on the exact root', () => {
    const preset = getNonlinearPresetById('nr-polinomico');
    const result = solveWithNewtonRaphson2x2(
      preset.equationOneText,
      preset.equationTwoText,
      [2, 3],
      {
        stoppingErrorTolerance: preset.stoppingErrorTolerance,
        maximumIterationCount: preset.maximumIterationCount,
      }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.value.converged).toBe(true);
    expect(result.value.stopReason).toBe('TOLERANCE');
    expect(result.value.initialPoint).toEqual([2, 3]);
    expect(result.value.iterations).toHaveLength(1);
    expect(result.value.iterations[0]?.stepErrorInfinityNorm).toBe(0);
    expect(result.value.iterations[0]?.residualInfinityNorm).toBe(0);
    expect(result.value.rootPoint).toEqual([2, 3]);
  });

  it('reports SINGULAR_JACOBIAN with evaluated point, determinant, and valid partial trace', () => {
    const result = solveWithNewtonRaphson2x2('x^2 - 1', 'y - 1', [0, 1], {
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.error).toEqual({
      code: 'SINGULAR_JACOBIAN',
      iterationIndex: 1,
      point: [0, 1],
      jacobianDeterminant: 0,
    });
    expect(result.partialTrace?.initialPoint).toEqual([0, 1]);
    expect(result.partialTrace?.iterations).toHaveLength(0);
    expect(result.partialTrace?.symbolicSystem.equations).toHaveLength(2);
  });

  it('reports DOMAIN_ERROR on invalid seed, invalid first candidate, and invalid later candidate while preserving only accepted updates', () => {
    // 1. Seed outside domain
    const seedDomainError = solveWithNewtonRaphson2x2('ln(x)', 'y - 1', [-1, 1], {
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });
    expect(seedDomainError.ok).toBe(false);
    if (!seedDomainError.ok) {
      expect(seedDomainError.error).toEqual({
        code: 'DOMAIN_ERROR',
        iterationIndex: 1,
        point: [-1, 1],
      });
      expect(seedDomainError.partialTrace?.initialPoint).toEqual([-1, 1]);
      expect(seedDomainError.partialTrace?.iterations).toHaveLength(0);
    }

    // 2. Seed inside domain, first candidate jumps outside domain (checklist §3 case)
    const firstCandidateDomainError = solveWithNewtonRaphson2x2('ln(x) + 2', 'y - 1', [1, 1], {
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });
    expect(firstCandidateDomainError.ok).toBe(false);
    if (!firstCandidateDomainError.ok) {
      expect(firstCandidateDomainError.error).toEqual({
        code: 'DOMAIN_ERROR',
        iterationIndex: 1,
        point: [-1, 1],
      });
      expect(firstCandidateDomainError.partialTrace?.initialPoint).toEqual([1, 1]);
      expect(firstCandidateDomainError.partialTrace?.iterations).toHaveLength(0);
    }

    // 3. Step 1 is accepted, step 2 jumps to x < 0 and is NOT appended to partialTrace
    // f1(x) = ln(x) + 1.4: at x0 = 1 -> x1 = 1 - 1.4 = -0.4 (fails step 1).
    // Instead use f1(x) = ln(x) + 0.8:
    //   x0 = 1 -> f1 = 0.8, f1' = 1 -> x1 = 0.2 (valid: ln(0.2) + 0.8 ≈ -0.8094)
    //   x1 = 0.2 -> f1' = 5 -> x2 = 0.2 - (-0.8094)/5 ≈ 0.3619 (stays positive).
    // Use f1(x) = ln(x) + 0.9 at x0 = 1 -> x1 = 0.1 (valid), or for step 2 jump to x < 0:
    //   f1(x) = sqrt(x) - 0.1 at x0 = 4:
    //     f1(4) = 1.9, f1'(4) = 0.25 -> delta = 7.6 -> x1 = -3.6 (step 1 fails).
    //   f1(x) = ln(x) + 1.5 at x0 = 2 -> ln(2)+1.5 ≈ 2.193, f1'(2)=0.5 -> delta ≈ 4.386 -> x1 < 0.
    //   f1(x) = ln(x) + 0.45 at x0 = 0.5 -> f1(0.5) ≈ -0.2431 -> moves right.
    //   f1(x) = ln(x) + 0.2 at x0 = 1.5 -> f1(1.5)=0.6055, f1'(1.5)=2/3 -> x1 = 1.5 - 0.9082 = 0.5918.
    //   To get step 1 valid (x1 > 0) and step 2 negative (x2 < 0):
    //   f1(x) = sqrt(x) + 0.6 at x0 = 1:
    //     k=1: f1(1)=1.6, f1'(1)=0.5 -> delta = 3.2 -> x1 = -2.2 (fails k=1).
    //   f1(x) = x^2 - 1 + 0*y? Needs domain restriction: f1(x) = ln(x) + 100*(x - 2)^2 - 10?
    //   Even simpler: f1(x) = ln(x) + 0.5*x^2 + 0.5 at x0 = 1:
    //     k=1: f1(1) = 1, f1'(1) = 2 -> x1 = 0.5 (valid! f1(0.5) = ln(0.5) + 0.125 + 0.5 = -0.0681 -> moves right).
    //   Make f1(0.5) > 0 and f1(0.5)/f1'(0.5) > 0.5:
    //   f1(x) = ln(x) + 0.2*x^2 + 1 at x0 = 1:
    //     k=1: f1(1) = 1.2, f1'(1) = 1.4 -> x1 = 1 - 1.2/1.4 = 0.142857 > 0 (accepted!)
    //     k=2: f1(0.142857) = -1.9459 + 0.004 + 1 < 0 -> moves right.
    //   For x2 < 0 we need f1(x1) > 0 and f1'(x1) > 0 with f1(x1)/f1'(x1) > x1!
    //   With f1(x) = sqrt(x) + 1 at x0 = 0.01? No, at x0 = 1, f1(1) = 2, f1' = 0.5 -> delta = 4.
    //   With f1(x) = sqrt(x) + 0.2 at x0 = 1:
    //     k=1: f1(1)=1.2, f1'=0.5 -> x1 = -1.4.
    //   With f1(x) = (x - 1)^2 + sqrt(x) - 0.8 at x0 = 2:
    //     k=1: f1(2) = 1 + 1.4142 - 0.8 = 1.6142, f1'(2) = 2 + 0.3536 = 2.3536 -> x1 = 2 - 0.6859 = 1.3141 > 0
    //     k=2: f1(1.3141) = 0.0987 + 1.1463 - 0.8 = 0.445, f1' = 0.6282 + 0.4362 = 1.0644 -> x2 > 0
    //   Use f1(x) = (x - 2)^2 + sqrt(x) + 0.5 at x0 = 3:
    //     k=1: f1(3) = 1 + 1.732 + 0.5 = 3.232, f1'(3) = 2 + 0.2887 = 2.2887 -> x1 = 3 - 1.412 = 1.588 > 0 (accepted!)
    //     k=2: f1(1.588) = 0.1697 + 1.260 + 0.5 = 1.930, f1'(1.588) = -0.824 + 0.3968 = -0.4272 -> moves right.
    //   Use f1(x) = sqrt(x) + 0.4*x^3 at x0 = 2 -> always > 0 with big x^3?
    //     Wait: for f1(x) = sqrt(x) + 100*(x - 10)^2? At x0 = 10, f1'=1/(2sqrt10), f1=sqrt10 -> delta = 20 -> x1 = -10.
    //     At x0 = 20, f1(20) = 10000 + 4.47, f1'(20) = 2000.11 -> x1 ≈ 15.00 > 0 (k=1 accepted!)
    //     At x1 = 15: f1(15) = 2500 + 3.87, f1'(15) = 1000.13 -> x2 ≈ 12.5 > 0
    //     Eventually near x ≈ 10, f1'(x) becomes small positive while f1(x) ≈ sqrt(10) > 0, so delta > x -> x_next < 0!!
    const multiStepDomainError = solveWithNewtonRaphson2x2(
      'sqrt(x) + 100*(x - 10)^2',
      'y - 1',
      [20, 1],
      { stoppingErrorTolerance: 1e-8, maximumIterationCount: 100 }
    );
    expect(multiStepDomainError.ok).toBe(false);
    if (!multiStepDomainError.ok) {
      expect(multiStepDomainError.error.code).toBe('DOMAIN_ERROR');
      if (multiStepDomainError.error.code === 'DOMAIN_ERROR') {
        expect(multiStepDomainError.error.point[0]).toBeLessThan(0);
        expect(multiStepDomainError.partialTrace).toBeDefined();
        const acceptedCount = multiStepDomainError.partialTrace?.iterations.length ?? 0;
        expect(acceptedCount).toBeGreaterThanOrEqual(1);
        expect(multiStepDomainError.error.iterationIndex).toBe(acceptedCount + 1);
        // Ensure zero invalid candidates leaked into accepted iterations
        for (const step of multiStepDomainError.partialTrace?.iterations ?? []) {
          expect(step.nextPoint[0]).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(step.residualInfinityNorm)).toBe(true);
        }
      }
    }
  });

  it('handles NUMERIC_OVERFLOW in NEWTON_JACOBIAN, DIVERGENCE, MAX_ITER, and tolerance on final step', () => {
    // 1. Finite Jacobian whose determinant overflows IEEE-754
    const overflowResult = solveWithNewtonRaphson2x2('1e200*x - 1', '1e200*y - 1', [1, 1], {
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 10,
    });
    expect(overflowResult.ok).toBe(false);
    if (!overflowResult.ok) {
      expect(overflowResult.error).toEqual({
        code: 'NUMERIC_OVERFLOW',
        stage: 'NEWTON_JACOBIAN',
      });
      expect(overflowResult.partialTrace?.iterations).toHaveLength(0);
    }

    // 2. Divergence (magnitude limit): x^(1/3) style / atan(x) with large initial point diverges rapidly
    const divergenceResult = solveWithNewtonRaphson2x2('atan(x)', 'y', [2, 0], {
      stoppingErrorTolerance: 1e-8,
      maximumIterationCount: 50,
    });
    expect(divergenceResult.ok).toBe(false);
    if (!divergenceResult.ok) {
      expect(divergenceResult.error.code).toBe('DIVERGENCE');
      expect((divergenceResult.partialTrace?.iterations.length ?? 0)).toBeGreaterThanOrEqual(1);
    }

    // 3. MAX_ITER when capped before convergence
    const preset = getNonlinearPresetById('nr-polinomico');
    const maxIterResult = solveWithNewtonRaphson2x2(
      preset.equationOneText,
      preset.equationTwoText,
      preset.initialPoint,
      {
        stoppingErrorTolerance: preset.stoppingErrorTolerance,
        maximumIterationCount: 2,
      }
    );
    expect(maxIterResult.ok).toBe(true);
    if (maxIterResult.ok) {
      expect(maxIterResult.value.converged).toBe(false);
      expect(maxIterResult.value.stopReason).toBe('MAX_ITER');
      expect(maxIterResult.value.iterations).toHaveLength(2);
      expect(maxIterResult.value.rootPoint).toEqual(maxIterResult.value.iterations[1]?.nextPoint);
    }

    // 4. TOLERANCE prevails when met on the exact last allowed update
    const exactCapResult = solveWithNewtonRaphson2x2(
      preset.equationOneText,
      preset.equationTwoText,
      preset.initialPoint,
      {
        stoppingErrorTolerance: preset.stoppingErrorTolerance,
        maximumIterationCount: 5,
      }
    );
    expect(exactCapResult.ok).toBe(true);
    if (exactCapResult.ok) {
      expect(exactCapResult.value.converged).toBe(true);
      expect(exactCapResult.value.stopReason).toBe('TOLERANCE');
      expect(exactCapResult.value.iterations).toHaveLength(5);
    }
  });

  it('omits partialTrace on pre-execution input or compilation errors and supports solveCompiledNewtonSystem directly', () => {
    const invalidPointResult = solveWithNewtonRaphson2x2('x - 1', 'y - 1', [Number.NaN, 1], {
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });
    expect(invalidPointResult.ok).toBe(false);
    if (!invalidPointResult.ok) {
      expect(invalidPointResult.error).toEqual({
        code: 'INVALID_INPUT',
        detailCode: 'NOT_FINITE',
        field: 'initialPoint',
        entryIndex: 0,
      });
      expect(invalidPointResult.partialTrace).toBeUndefined();
    }

    const parseErrorResult = solveWithNewtonRaphson2x2('log(x)', 'y - 1', [1, 1], {
      stoppingErrorTolerance: 1e-6,
      maximumIterationCount: 100,
    });
    expect(parseErrorResult.ok).toBe(false);
    if (!parseErrorResult.ok) {
      expect(parseErrorResult.error.code).toBe('PARSE_ERROR');
      expect(parseErrorResult.partialTrace).toBeUndefined();
    }

    const compiled = compileNewtonSystem('x - 2', 'y - 3');
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      const directResult = solveCompiledNewtonSystem(compiled.value, [0, 0], {
        stoppingErrorTolerance: 1e-6,
        maximumIterationCount: 10,
      });
      expect(directResult.ok).toBe(true);
      if (directResult.ok) {
        expect(directResult.value.rootPoint).toEqual([2, 3]);
      }
    }
  });
});

describe('implicitGrid sampling and trajectory auto-fit', () => {
  it('samples 200x200 inclusive grid in z[yIndex][xIndex] layout, clipping out-of-domain and huge values to null', () => {
    const compiled = compileNewtonSystem('x - 2*y', 'ln(x) + 1 / (y - 0.5)');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) {
      return;
    }

    const gridResult = sampleImplicitCurvesGrid(
      { xRange: [-2, 4], yRange: [-1, 3] },
      (point) => compiled.value.evaluateEquation(0, point),
      (point) => compiled.value.evaluateEquation(1, point)
    );

    expect(gridResult.ok).toBe(true);
    if (!gridResult.ok) {
      return;
    }

    const grid = gridResult.value;
    expect(grid.xCoordinates).toHaveLength(DEFAULT_IMPLICIT_GRID_RESOLUTION);
    expect(grid.yCoordinates).toHaveLength(DEFAULT_IMPLICIT_GRID_RESOLUTION);
    expect(grid.xCoordinates[0]).toBe(-2);
    expect(grid.xCoordinates[DEFAULT_IMPLICIT_GRID_RESOLUTION - 1]).toBe(4);
    expect(grid.yCoordinates[0]).toBe(-1);
    expect(grid.yCoordinates[DEFAULT_IMPLICIT_GRID_RESOLUTION - 1]).toBe(3);

    expect(grid.equationOneValuesZ).toHaveLength(DEFAULT_IMPLICIT_GRID_RESOLUTION);
    expect(grid.equationOneValuesZ[0]).toHaveLength(DEFAULT_IMPLICIT_GRID_RESOLUTION);

    // Check z[yIndex][xIndex] orientation at (xMax=4, yMin=-1): f1(4, -1) = 4 - 2*(-1) = 6
    expect(grid.equationOneValuesZ[0]?.[DEFAULT_IMPLICIT_GRID_RESOLUTION - 1]).toBeCloseTo(6, 12);
    // At (xMin=-2, yMax=3): f1(-2, 3) = -2 - 2*3 = -8
    expect(grid.equationOneValuesZ[DEFAULT_IMPLICIT_GRID_RESOLUTION - 1]?.[0]).toBeCloseTo(-8, 12);

    // Out of domain (x = -2 <= 0) gives null for f2
    expect(grid.equationTwoValuesZ[0]?.[0]).toBeNull();

    // Magnitude clipping boundary check
    const clipGrid = sampleImplicitCurvesGrid(
      { xRange: [0, 2], yRange: [0, 2] },
      ([x]) => (x === 0 ? IMPLICIT_PLOT_MAGNITUDE_CLIP : IMPLICIT_PLOT_MAGNITUDE_CLIP + 1),
      () => Number.POSITIVE_INFINITY,
      3
    );
    expect(clipGrid.ok).toBe(true);
    if (clipGrid.ok) {
      expect(clipGrid.value.equationOneValuesZ[0]?.[0]).toBe(IMPLICIT_PLOT_MAGNITUDE_CLIP);
      expect(clipGrid.value.equationOneValuesZ[0]?.[1]).toBeNull();
      expect(clipGrid.value.equationTwoFiniteSampleCount).toBe(0);
    }

    // Invalid range rejected
    const badRange = sampleImplicitCurvesGrid(
      { xRange: [3, 3], yRange: [-1, 1] },
      () => 0,
      () => 0,
      5
    );
    expect(badRange).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', detailCode: 'INVALID_RANGE', field: 'plotXRange' },
    });
  });

  it('computes trajectory auto-fit domain with max(0.5, 10% span) margin and rejects empty or overflowing trajectories', () => {
    const emptyFit = computeTrajectoryAutoFitDomain([]);
    expect(emptyFit).toEqual({ ok: false });

    const singlePointFit = computeTrajectoryAutoFitDomain([[2, 3]]);
    expect(singlePointFit).toEqual({
      ok: true,
      domain: { xRange: [1.5, 2.5], yRange: [2.5, 3.5] },
    });

    const wideTrajectoryFit = computeTrajectoryAutoFitDomain([
      [0, 0],
      [20, 2],
    ]);
    expect(wideTrajectoryFit).toEqual({
      ok: true,
      domain: {
        xRange: [-2, 22], // 10% of 20 = 2 > 0.5
        yRange: [-0.5, 2.5], // 10% of 2 = 0.2 < 0.5 -> 0.5
      },
    });

    const overflowFit = computeTrajectoryAutoFitDomain([
      [-1e308, 0],
      [1e308, 1],
    ]);
    expect(overflowFit).toEqual({ ok: false });
  });
});
