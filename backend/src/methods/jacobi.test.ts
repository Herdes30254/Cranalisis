import { describe, expect, it } from 'vitest';
import { reorderRowsForDiagonalDominance } from '../diagonal';
import { computeVectorDifferenceInfinityNorm } from '../numeric';
import { getLinearPresetById } from '../presets/linearPresets';
import { solveWithJacobi } from './jacobi';

describe('solveWithJacobi', () => {
  it('converges on jacobi-dominante in 18 iterations within §6 oracle', () => {
    const preset = getLinearPresetById('jacobi-dominante');
    const tolerance = preset.stoppingErrorTolerance ?? 1e-6;
    const maxIterations = preset.maximumIterationCount ?? 100;
    const seed = preset.initialGuessVector ?? [0, 0, 0];

    const result = solveWithJacobi(preset.coefficientMatrixA, preset.rightHandSideVectorB, seed, {
      stoppingErrorTolerance: tolerance,
      maximumIterationCount: maxIterations,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.value.method).toBe('jacobi');
    expect(result.value.converged).toBe(true);
    expect(result.value.stopReason).toBe('TOLERANCE');
    expect(result.value.dominanceReport.isMatrixStrictlyDiagonallyDominant).toBe(true);
    expect(result.value.iterations[0]).toEqual({
      iterationIndex: 0,
      stateVectorX: [0, 0, 0],
      stepErrorInfinityNorm: null,
      componentAbsoluteErrors: null,
    });
    expect(result.value.iterations.length - 1).toBe(18);
    expect(result.value.recurrenceEquations).toHaveLength(3);

    const lastRow = result.value.iterations[result.value.iterations.length - 1];
    expect(lastRow?.stepErrorInfinityNorm).not.toBeNull();
    expect(lastRow?.stepErrorInfinityNorm ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(tolerance);

    const distanceToReference = computeVectorDifferenceInfinityNorm(
      result.value.solutionVectorX,
      preset.referenceSolution
    );
    expect(distanceToReference).toBeLessThanOrEqual(10 * tolerance);
  });

  it('diverges on jacobi-reordenar without permutation and converges in 31 iterations after reordering', () => {
    const preset = getLinearPresetById('jacobi-reordenar');
    const tolerance = preset.stoppingErrorTolerance ?? 1e-6;
    const maxIterations = preset.maximumIterationCount ?? 100;
    const seed = preset.initialGuessVector ?? [0, 0, 0];

    const unReorderedResult = solveWithJacobi(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
      }
    );
    expect(unReorderedResult.ok).toBe(false);
    if (!unReorderedResult.ok) {
      expect(unReorderedResult.error.code).toBe('DIVERGENCE');
      if (unReorderedResult.error.code === 'DIVERGENCE') {
        expect(unReorderedResult.error.detailCode).toBe('SUSTAINED_GROWTH');
        expect(unReorderedResult.error.iterationIndex).toBe(9);
      }
      // Seed (k=0) + 8 accepted updates (k=1..8); k=9 triggered divergence and is excluded
      expect(unReorderedResult.partialTrace?.iterations).toHaveLength(9);
    }

    const reordered = reorderRowsForDiagonalDominance(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB
    );
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) {
      return;
    }

    const convergedResult = solveWithJacobi(
      reordered.reorderedMatrixA,
      reordered.reorderedVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
      }
    );
    expect(convergedResult.ok).toBe(true);
    if (!convergedResult.ok) {
      return;
    }

    expect(convergedResult.value.stopReason).toBe('TOLERANCE');
    expect(convergedResult.value.converged).toBe(true);
    expect(convergedResult.value.iterations.length - 1).toBe(31);
    const distance = computeVectorDifferenceInfinityNorm(
      convergedResult.value.solutionVectorX,
      preset.referenceSolution
    );
    expect(distance).toBeLessThanOrEqual(10 * tolerance);
  });

  it('converges on sor-clasico in 78 Jacobi iterations at 1e-7 (7 decimals)', () => {
    const preset = getLinearPresetById('sor-clasico');
    const tolerance = preset.stoppingErrorTolerance ?? 1e-7;
    const result = solveWithJacobi(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      preset.initialGuessVector ?? [1, 1, 1],
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: preset.maximumIterationCount ?? 100,
      }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.value.iterations.length - 1).toBe(78);
    expect(
      computeVectorDifferenceInfinityNorm(result.value.solutionVectorX, preset.referenceSolution)
    ).toBeLessThanOrEqual(10 * tolerance);
  });

  it('reports ZERO_DIAGONAL with first failing row, seed, dominance report, and empty recurrences', () => {
    const result = solveWithJacobi(
      [
        [1, 3],
        [2, 0],
      ],
      [4, 2],
      [0, 0],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 100 }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({ code: 'ZERO_DIAGONAL', rowIndex: 1 });
      expect(result.partialTrace?.recurrenceEquations).toEqual([]);
      expect(result.partialTrace?.iterations).toHaveLength(1);
      expect(result.partialTrace?.iterations[0]?.iterationIndex).toBe(0);
      expect(result.partialTrace?.dominanceReport.rows).toHaveLength(2);
    }
  });

  it('returns MAX_ITER when limit is reached and prefers TOLERANCE on exact last update', () => {
    const preset = getLinearPresetById('jacobi-dominante');
    const seed = preset.initialGuessVector ?? [0, 0, 0];

    const maxIterResult = solveWithJacobi(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 3 }
    );
    expect(maxIterResult.ok).toBe(true);
    if (maxIterResult.ok) {
      expect(maxIterResult.value.stopReason).toBe('MAX_ITER');
      expect(maxIterResult.value.converged).toBe(false);
      expect(maxIterResult.value.iterations).toHaveLength(4);
    }

    const boundaryToleranceResult = solveWithJacobi(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 18 }
    );
    expect(boundaryToleranceResult.ok).toBe(true);
    if (boundaryToleranceResult.ok) {
      expect(boundaryToleranceResult.value.stopReason).toBe('TOLERANCE');
      expect(boundaryToleranceResult.value.converged).toBe(true);
      expect(boundaryToleranceResult.value.iterations.length - 1).toBe(18);
    }
  });

  it('reaches MAX_ITER on bounded oscillation and catches MAGNITUDE_LIMIT and NON_FINITE divergence', () => {
    const oscillation = solveWithJacobi(
      [
        [1, 1],
        [-1, 1],
      ],
      [0, 0],
      [1, 0],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 15 }
    );
    expect(oscillation.ok).toBe(true);
    if (oscillation.ok) {
      expect(oscillation.value.stopReason).toBe('MAX_ITER');
      expect(oscillation.value.iterations).toHaveLength(16);
    }

    const magnitudeOverflow = solveWithJacobi(
      [
        [1, 1e14],
        [0, 1],
      ],
      [0, 1],
      [0, 1],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 10 }
    );
    expect(magnitudeOverflow.ok).toBe(false);
    if (!magnitudeOverflow.ok) {
      expect(magnitudeOverflow.error.code).toBe('DIVERGENCE');
      if (magnitudeOverflow.error.code === 'DIVERGENCE') {
        expect(magnitudeOverflow.error.detailCode).toBe('MAGNITUDE_LIMIT');
        expect(magnitudeOverflow.error.iterationIndex).toBe(1);
      }
      expect(magnitudeOverflow.partialTrace?.iterations).toHaveLength(1);
    }

    const nonFiniteDivergence = solveWithJacobi(
      [
        [1e-10, 1e305],
        [0, 1],
      ],
      [0, 1],
      [0, 1],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 10 }
    );
    expect(nonFiniteDivergence.ok).toBe(false);
    if (!nonFiniteDivergence.ok) {
      expect(nonFiniteDivergence.error).toEqual({
        code: 'DIVERGENCE',
        iterationIndex: 1,
        detailCode: 'NON_FINITE',
      });
    }
  });

  it('rejects invalid inputs without partialTrace', () => {
    const invalidTolerance = solveWithJacobi(
      [
        [2, 0],
        [0, 2],
      ],
      [2, 2],
      [0, 0],
      { stoppingErrorTolerance: 0, maximumIterationCount: 10 }
    );
    expect(invalidTolerance.ok).toBe(false);
    if (!invalidTolerance.ok) {
      expect(invalidTolerance.error.code).toBe('INVALID_INPUT');
      expect(invalidTolerance.partialTrace).toBeUndefined();
    }
  });
});
