import { describe, expect, it } from 'vitest';
import { solveWithJacobi } from '@cranalisis/backend/methods/jacobi';
import { getLinearPresetById } from '@cranalisis/backend/presets/linearPresets';
import { formatRowPermutationMapping } from '@/components/math/DiagonalDominanceBadge';
import {
  applyRowPermutationToJacobiDraft,
  buildJacobiDraftFromPreset,
  computeLiveDiagonalDiagnosis,
  extractIterativeRows,
  parseJacobiDraftInputs,
  resizeJacobiDraft,
} from './JacobiPage';

describe('JacobiPage workflow helpers and diagonal reordering', () => {
  it('runs jacobi-reordenar partial divergence, reorders rows preserving X^(0), and converges in 31 updates', () => {
    const preset = getLinearPresetById('jacobi-reordenar');
    const customSeedDraft = {
      ...buildJacobiDraftFromPreset(preset),
      seedCells: ['0', '0', '0'],
    };

    const liveDiagnosis = computeLiveDiagonalDiagnosis(
      customSeedDraft.dimension,
      customSeedDraft.matrixCells,
      customSeedDraft.rhsCells
    );
    expect(liveDiagnosis).not.toBeNull();
    expect(liveDiagnosis?.dominanceReport.isMatrixStrictlyDiagonallyDominant).toBe(false);
    expect(liveDiagnosis?.reorderResult.ok).toBe(true);
    if (!liveDiagnosis?.reorderResult.ok) {
      return;
    }

    expect(liveDiagnosis.reorderResult.rowPermutationFromOriginal).toEqual([2, 0, 1]);
    expect(
      formatRowPermutationMapping(liveDiagnosis.reorderResult.rowPermutationFromOriginal)
    ).toBe('F3 → F1, F1 → F2, F2 → F3');

    // Before reorder: diverges with navigable partial trace
    const beforeParsed = parseJacobiDraftInputs(customSeedDraft);
    expect(beforeParsed.ok).toBe(true);
    if (!beforeParsed.ok) {
      return;
    }
    const beforeRun = solveWithJacobi(
      beforeParsed.value.coefficientMatrixA,
      beforeParsed.value.rightHandSideVectorB,
      beforeParsed.value.initialGuessVector,
      {
        stoppingErrorTolerance: beforeParsed.value.stoppingErrorTolerance,
        maximumIterationCount: beforeParsed.value.maximumIterationCount,
      }
    );
    expect(beforeRun.ok).toBe(false);
    expect(extractIterativeRows(beforeRun).length).toBeGreaterThan(1);

    // Verify seed conservation with a non-zero custom seed when reordering
    const draftWithNonZeroSeed = {
      ...customSeedDraft,
      seedCells: ['1,5', '-2', '0,5'],
    };
    const reorderedNonZeroSeed = applyRowPermutationToJacobiDraft(
      draftWithNonZeroSeed,
      liveDiagnosis.reorderResult.rowPermutationFromOriginal
    );
    expect(reorderedNonZeroSeed.seedCells).toEqual(['1,5', '-2', '0,5']);

    // Reordered preset with (0, 0, 0) converges in 31 updates
    const reorderedPresetDraft = applyRowPermutationToJacobiDraft(
      customSeedDraft,
      liveDiagnosis.reorderResult.rowPermutationFromOriginal
    );
    const afterParsed = parseJacobiDraftInputs(reorderedPresetDraft);
    expect(afterParsed.ok).toBe(true);
    if (!afterParsed.ok) {
      return;
    }
    const afterRun = solveWithJacobi(
      afterParsed.value.coefficientMatrixA,
      afterParsed.value.rightHandSideVectorB,
      afterParsed.value.initialGuessVector,
      {
        stoppingErrorTolerance: afterParsed.value.stoppingErrorTolerance,
        maximumIterationCount: afterParsed.value.maximumIterationCount,
      }
    );
    expect(afterRun.ok).toBe(true);
    if (afterRun.ok) {
      expect(afterRun.value.converged).toBe(true);
      expect(afterRun.value.iterations.length - 1).toBe(31);
    }
  });

  it('handles checklist ZERO_DIAGONAL case A=[[1,3],[2,0]], b=[4,2] and recovers via row reorder', () => {
    const draft = {
      dimension: 2,
      matrixCells: [
        ['1', '3'],
        ['2', '0'],
      ],
      rhsCells: ['4', '2'],
      seedCells: ['0', '0'],
      toleranceText: '1e-6',
      maxIterationsText: '100',
      selectedPresetId: null,
      lastAppliedPermutation: null,
    };

    const diagnosis = computeLiveDiagonalDiagnosis(draft.dimension, draft.matrixCells, draft.rhsCells);
    expect(diagnosis?.reorderResult.ok).toBe(true);
    if (!diagnosis?.reorderResult.ok) {
      return;
    }

    const parsedBefore = parseJacobiDraftInputs(draft);
    expect(parsedBefore.ok).toBe(true);
    if (parsedBefore.ok) {
      const zeroDiagRun = solveWithJacobi(
        parsedBefore.value.coefficientMatrixA,
        parsedBefore.value.rightHandSideVectorB,
        parsedBefore.value.initialGuessVector,
        {
          stoppingErrorTolerance: parsedBefore.value.stoppingErrorTolerance,
          maximumIterationCount: parsedBefore.value.maximumIterationCount,
        }
      );
      expect(zeroDiagRun.ok).toBe(false);
      if (!zeroDiagRun.ok) {
        expect(zeroDiagRun.error).toEqual({ code: 'ZERO_DIAGONAL', rowIndex: 1 });
      }
    }

    const reordered = applyRowPermutationToJacobiDraft(
      draft,
      diagnosis.reorderResult.rowPermutationFromOriginal
    );
    const parsedAfter = parseJacobiDraftInputs(reordered);
    expect(parsedAfter.ok).toBe(true);
    if (parsedAfter.ok) {
      const convergedRun = solveWithJacobi(
        parsedAfter.value.coefficientMatrixA,
        parsedAfter.value.rightHandSideVectorB,
        parsedAfter.value.initialGuessVector,
        {
          stoppingErrorTolerance: parsedAfter.value.stoppingErrorTolerance,
          maximumIterationCount: parsedAfter.value.maximumIterationCount,
        }
      );
      expect(convergedRun.ok).toBe(true);
      if (convergedRun.ok) {
        expect(convergedRun.value.solutionVectorX[0]).toBeCloseTo(1, 5);
        expect(convergedRun.value.solutionVectorX[1]).toBeCloseTo(1, 5);
      }
    }
  });

  it('preserves seed entries on dimension resize and validates tolerance/maxIter bounds', () => {
    const preset = getLinearPresetById('jacobi-dominante');
    const draft = buildJacobiDraftFromPreset(preset);
    const resized = resizeJacobiDraft({ ...draft, seedCells: ['1', '2', '3'] }, 4);
    expect(resized.seedCells).toEqual(['1', '2', '3', '0']);

    const badTol = parseJacobiDraftInputs({ ...draft, toleranceText: '0' });
    expect(badTol.ok).toBe(false);
    if (!badTol.ok && badTol.error.code === 'INVALID_INPUT') {
      expect(badTol.error.field).toBe('stoppingErrorTolerance');
      expect(badTol.error.detailCode).toBe('OUT_OF_RANGE');
    }
  });
});
