import { describe, expect, it } from 'vitest';
import { solveLinearSystemWithLU } from '@cranalisis/backend/methods/lu';
import { getLinearPresetById } from '@cranalisis/backend/presets/linearPresets';
import {
  buildLUDraftFromPreset,
  createDefaultLUDraft,
  extractLUSteps,
  parseLUDraftInputs,
  resizeLUDraft,
  serializeLUDraftSignature,
  shouldShowLUSolutionMarker,
} from './LUPage';

describe('LUPage state and workflow helpers', () => {
  it('loads canonical LU presets, parses cells, and gates solution marker to factorized step', () => {
    const preset3x3 = getLinearPresetById('lu-3x3-clase');
    const draft = buildLUDraftFromPreset(preset3x3);
    expect(draft.dimension).toBe(3);
    expect(draft.enablePartialPivoting).toBe(false);

    const parsed = parseLUDraftInputs(draft);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const result = solveLinearSystemWithLU(
      parsed.value.coefficientMatrixA,
      parsed.value.rightHandSideVectorB,
      { enablePartialPivoting: draft.enablePartialPivoting }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const steps = extractLUSteps(result);
    expect(steps[0]?.kind).toBe('start');
    expect(shouldShowLUSolutionMarker(result, steps[0])).toBe(false);

    const finalStep = steps[steps.length - 1];
    expect(finalStep?.kind).toBe('factorized');
    expect(shouldShowLUSolutionMarker(result, finalStep)).toBe(true);
  });

  it('reproduces ZERO_PIVOT and one-click partial-pivoting recovery on the confirmed system', () => {
    const draft = {
      dimension: 2,
      matrixCells: [
        ['0', '1'],
        ['1', '0'],
      ],
      rhsCells: ['1', '2'],
      enablePartialPivoting: false,
      selectedPresetId: null,
    };

    const parsed = parseLUDraftInputs(draft);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const firstAttempt = solveLinearSystemWithLU(
      parsed.value.coefficientMatrixA,
      parsed.value.rightHandSideVectorB,
      { enablePartialPivoting: false }
    );
    expect(firstAttempt.ok).toBe(false);
    if (!firstAttempt.ok) {
      expect(firstAttempt.error).toEqual({ code: 'ZERO_PIVOT', pivotRowIndex: 0 });
      expect(shouldShowLUSolutionMarker(firstAttempt, extractLUSteps(firstAttempt)[0])).toBe(false);
    }

    const retryAttempt = solveLinearSystemWithLU(
      parsed.value.coefficientMatrixA,
      parsed.value.rightHandSideVectorB,
      { enablePartialPivoting: true }
    );
    expect(retryAttempt.ok).toBe(true);
    if (retryAttempt.ok) {
      expect(retryAttempt.value.solutionVectorX[0]).toBeCloseTo(2, 10);
      expect(retryAttempt.value.solutionVectorX[1]).toBeCloseTo(1, 10);
      expect(retryAttempt.value.rowSwapCount).toBe(1);
      expect(retryAttempt.value.matrixDeterminantA).toBeCloseTo(-1, 10);
    }
  });

  it('preserves cells when resizing, detects draft changes, and reports localized cell validation errors', () => {
    const initial = createDefaultLUDraft(2);
    const resized = resizeLUDraft(
      { ...initial, matrixCells: [['5', '2'], ['1', '4']], rhsCells: ['7', '5'] },
      3
    );
    expect(resized.dimension).toBe(3);
    expect(resized.matrixCells[0]).toEqual(['5', '2', '0']);
    expect(resized.matrixCells[2]).toEqual(['0', '0', '1']);
    expect(resized.rhsCells).toEqual(['7', '5', '0']);

    const modified = { ...resized, enablePartialPivoting: true };
    expect(serializeLUDraftSignature(resized)).not.toBe(serializeLUDraftSignature(modified));

    const badDraft = {
      ...initial,
      matrixCells: [
        ['1', 'abc'],
        ['0', '1'],
      ],
    };
    const badParsed = parseLUDraftInputs(badDraft);
    expect(badParsed).toEqual({
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        detailCode: 'INVALID_NUMBER',
        field: 'coefficientMatrixA',
        rowIndex: 0,
        columnIndex: 1,
      },
    });
  });
});
