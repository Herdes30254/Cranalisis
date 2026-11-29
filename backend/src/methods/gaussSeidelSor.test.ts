import { describe, expect, it } from 'vitest';
import { readVectorEntry } from '../matrixAccess';
import { computeVectorDifferenceInfinityNorm } from '../numeric';
import { getLinearPresetById } from '../presets/linearPresets';
import { solveWithGaussSeidelOrSor } from './gaussSeidelSor';
import { solveWithJacobi } from './jacobi';

describe('solveWithGaussSeidelOrSor', () => {
  it('matches sor-clasico reference updates at 1e-7 for GS (32 iter) and SOR 1.25 (15 iter) vs Jacobi (78 iter)', () => {
    const preset = getLinearPresetById('sor-clasico');
    const seed = preset.initialGuessVector ?? [1, 1, 1];
    const tolerance = preset.stoppingErrorTolerance ?? 1e-7;
    const maxIterations = preset.maximumIterationCount ?? 100;

    const jacobiResult = solveWithJacobi(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      { stoppingErrorTolerance: tolerance, maximumIterationCount: maxIterations }
    );
    const gaussSeidelResult = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
        relaxationFactorOmega: 1,
      }
    );
    const sorResult = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
        relaxationFactorOmega: 1.25,
      }
    );

    expect(jacobiResult.ok).toBe(true);
    expect(gaussSeidelResult.ok).toBe(true);
    expect(sorResult.ok).toBe(true);
    if (!jacobiResult.ok || !gaussSeidelResult.ok || !sorResult.ok) {
      return;
    }

    expect(gaussSeidelResult.value.method).toBe('gauss-seidel');
    if (gaussSeidelResult.value.method === 'gauss-seidel') {
      expect(gaussSeidelResult.value.relaxationFactorOmega).toBe(1);
    }
    expect(gaussSeidelResult.value.stopReason).toBe('TOLERANCE');
    expect(gaussSeidelResult.value.converged).toBe(true);
    expect(gaussSeidelResult.value.iterations.length - 1).toBe(32);

    // First two Gauss-Seidel updates from context.md §6
    const firstUpdate = gaussSeidelResult.value.iterations[1]?.stateVectorX;
    const secondUpdate = gaussSeidelResult.value.iterations[2]?.stateVectorX;
    expect(firstUpdate).toBeDefined();
    expect(secondUpdate).toBeDefined();
    if (firstUpdate && secondUpdate) {
      expect(readVectorEntry(firstUpdate, 0)).toBeCloseTo(5.25, 12);
      expect(readVectorEntry(firstUpdate, 1)).toBeCloseTo(3.8125, 12);
      expect(readVectorEntry(firstUpdate, 2)).toBeCloseTo(-5.046875, 12);

      expect(readVectorEntry(secondUpdate, 0)).toBeCloseTo(3.140625, 12);
      expect(readVectorEntry(secondUpdate, 1)).toBeCloseTo(3.8828125, 12);
      expect(readVectorEntry(secondUpdate, 2)).toBeCloseTo(-5.029296875, 12);
    }

    expect(
      computeVectorDifferenceInfinityNorm(
        gaussSeidelResult.value.solutionVectorX,
        preset.referenceSolution
      )
    ).toBeLessThanOrEqual(10 * tolerance);

    expect(sorResult.value.method).toBe('sor');
    if (sorResult.value.method === 'sor') {
      expect(sorResult.value.relaxationFactorOmega).toBe(1.25);
    }
    expect(sorResult.value.stopReason).toBe('TOLERANCE');
    expect(sorResult.value.converged).toBe(true);
    expect(sorResult.value.iterations.length - 1).toBe(15);
    expect(
      computeVectorDifferenceInfinityNorm(sorResult.value.solutionVectorX, preset.referenceSolution)
    ).toBeLessThanOrEqual(10 * tolerance);

    // Ordering: Jacobi (78) > GS (32) > SOR(1.25) (15)
    expect(jacobiResult.value.iterations.length - 1).toBe(78);
    expect(jacobiResult.value.iterations.length - 1).toBeGreaterThan(
      gaussSeidelResult.value.iterations.length - 1
    );
    expect(gaussSeidelResult.value.iterations.length - 1).toBeGreaterThan(
      sorResult.value.iterations.length - 1
    );
  });

  it('matches sor-tolerancia for SOR 1.2 (7 iter) and Gauss-Seidel (5 iter)', () => {
    const preset = getLinearPresetById('sor-tolerancia');
    const seed = preset.initialGuessVector ?? [1, 1, 1];
    const tolerance = preset.stoppingErrorTolerance ?? 0.02;
    const maxIterations = preset.maximumIterationCount ?? 100;

    const sorResult = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
        relaxationFactorOmega: 1.2,
      }
    );
    const gsResult = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
        relaxationFactorOmega: 1,
      }
    );

    expect(sorResult.ok).toBe(true);
    expect(gsResult.ok).toBe(true);
    if (!sorResult.ok || !gsResult.ok) {
      return;
    }

    expect(sorResult.value.iterations.length - 1).toBe(7);
    expect(
      computeVectorDifferenceInfinityNorm(sorResult.value.solutionVectorX, preset.referenceSolution)
    ).toBeLessThanOrEqual(10 * tolerance);

    expect(gsResult.value.iterations.length - 1).toBe(5);
    expect(
      computeVectorDifferenceInfinityNorm(gsResult.value.solutionVectorX, preset.referenceSolution)
    ).toBeLessThanOrEqual(10 * tolerance);
  });

  it('matches gs-electronica in 9 iterations and supports sub-relaxation (0 < omega < 1)', () => {
    const preset = getLinearPresetById('gs-electronica');
    const seed = preset.initialGuessVector ?? [0, 0, 0];
    const tolerance = preset.stoppingErrorTolerance ?? 1e-6;
    const maxIterations = preset.maximumIterationCount ?? 100;

    const gsResult = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
        relaxationFactorOmega: 1,
      }
    );
    expect(gsResult.ok).toBe(true);
    if (gsResult.ok) {
      expect(gsResult.value.method).toBe('gauss-seidel');
      expect(gsResult.value.iterations.length - 1).toBe(9);
      expect(
        computeVectorDifferenceInfinityNorm(gsResult.value.solutionVectorX, preset.referenceSolution)
      ).toBeLessThanOrEqual(10 * tolerance);
    }

    const subRelaxed = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      seed,
      {
        stoppingErrorTolerance: tolerance,
        maximumIterationCount: maxIterations,
        relaxationFactorOmega: 0.85,
      }
    );
    expect(subRelaxed.ok).toBe(true);
    if (subRelaxed.ok) {
      expect(subRelaxed.value.method).toBe('sor');
      if (subRelaxed.value.method === 'sor') {
        expect(subRelaxed.value.relaxationFactorOmega).toBe(0.85);
      }
      expect(subRelaxed.value.converged).toBe(true);
      expect(
        computeVectorDifferenceInfinityNorm(
          subRelaxed.value.solutionVectorX,
          preset.referenceSolution
        )
      ).toBeLessThanOrEqual(10 * tolerance);
    }
  });

  it('rejects out-of-range omega and handles ZERO_DIAGONAL, MAX_ITER, boundary TOLERANCE, and DIVERGENCE', () => {
    const invalidOmega = solveWithGaussSeidelOrSor(
      [
        [1, 0],
        [0, 1],
      ],
      [1, 2],
      [0, 0],
      {
        stoppingErrorTolerance: 1e-6,
        maximumIterationCount: 100,
        relaxationFactorOmega: 0,
      }
    );
    expect(invalidOmega.ok).toBe(false);
    if (!invalidOmega.ok) {
      expect(invalidOmega.error).toEqual({
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'relaxationFactorOmega',
        minimumValue: 0,
        maximumValue: 2,
        bounds: 'exclusive',
      });
      expect(invalidOmega.partialTrace).toBeUndefined();
    }

    const zeroDiagonal = solveWithGaussSeidelOrSor(
      [
        [1, 3],
        [2, 0],
      ],
      [4, 2],
      [0, 0],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 100, relaxationFactorOmega: 1.1 }
    );
    expect(zeroDiagonal.ok).toBe(false);
    if (!zeroDiagonal.ok) {
      expect(zeroDiagonal.error).toEqual({ code: 'ZERO_DIAGONAL', rowIndex: 1 });
      expect(zeroDiagonal.partialTrace?.method).toBe('sor');
      expect(zeroDiagonal.partialTrace?.recurrenceEquations).toEqual([]);
    }

    const preset = getLinearPresetById('sor-clasico');
    const exactBoundary = solveWithGaussSeidelOrSor(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB,
      [1, 1, 1],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 13, relaxationFactorOmega: 1.25 }
    );
    expect(exactBoundary.ok).toBe(true);
    if (exactBoundary.ok) {
      expect(exactBoundary.value.stopReason).toBe('TOLERANCE');
      expect(exactBoundary.value.converged).toBe(true);
    }

    const maxIterReached = solveWithGaussSeidelOrSor(
      [
        [1, 0],
        [0, 1],
      ],
      [1, 2],
      [0, 0],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 1, relaxationFactorOmega: 1 }
    );
    expect(maxIterReached.ok).toBe(true);
    if (maxIterReached.ok) {
      expect(maxIterReached.value.stopReason).toBe('MAX_ITER');
      expect(maxIterReached.value.converged).toBe(false);
    }

    const diverging = solveWithGaussSeidelOrSor(
      [
        [1, 2],
        [2, 1],
      ],
      [1, 1],
      [0, 0],
      { stoppingErrorTolerance: 1e-6, maximumIterationCount: 100, relaxationFactorOmega: 1 }
    );
    expect(diverging.ok).toBe(false);
    if (!diverging.ok) {
      expect(diverging.error.code).toBe('DIVERGENCE');
      if (diverging.error.code === 'DIVERGENCE') {
        expect(diverging.error.detailCode).toBe('SUSTAINED_GROWTH');
      }
      expect(diverging.partialTrace?.iterations.length).toBeGreaterThan(1);
    }
  });
});
