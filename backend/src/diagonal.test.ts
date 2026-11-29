import { describe, expect, it } from 'vitest';
import { checkDiagonalDominance, reorderRowsForDiagonalDominance } from './diagonal';
import { getLinearPresetById } from './presets/linearPresets';

describe('diagonal dominance and row reordering', () => {
  it('identifies strictly diagonally dominant matrices', () => {
    const jacobiPreset = getLinearPresetById('jacobi-dominante');
    const report = checkDiagonalDominance(jacobiPreset.coefficientMatrixA);

    expect(report.isMatrixStrictlyDiagonallyDominant).toBe(true);
    expect(report.rows).toHaveLength(3);
    expect(report.rows.every((row) => row.isRowStrictlyDiagonallyDominant)).toBe(true);
    expect(report.rows.every((row) => row.isRowWeaklyDiagonallyDominant)).toBe(true);
  });

  it('distinguishes weakly dominant rows from strictly dominant rows (sor-clasico)', () => {
    const sorPreset = getLinearPresetById('sor-clasico');
    const report = checkDiagonalDominance(sorPreset.coefficientMatrixA);

    expect(report.isMatrixStrictlyDiagonallyDominant).toBe(false);
    expect(report.rows[0]?.isRowStrictlyDiagonallyDominant).toBe(true);
    expect(report.rows[1]).toEqual({
      rowIndex: 1,
      absoluteDiagonalValue: 4,
      sumOfAbsoluteOffDiagonalValues: 4,
      isRowStrictlyDiagonallyDominant: false,
      isRowWeaklyDiagonallyDominant: true,
    });
    expect(report.rows[2]?.isRowStrictlyDiagonallyDominant).toBe(true);
  });

  it('reorders jacobi-reordenar to [2, 0, 1] without mutating inputs', () => {
    const preset = getLinearPresetById('jacobi-reordenar');
    const originalFirstRowSnapshot = [...(preset.coefficientMatrixA[0] ?? [])];

    const initialReport = checkDiagonalDominance(preset.coefficientMatrixA);
    expect(initialReport.isMatrixStrictlyDiagonallyDominant).toBe(false);
    expect(initialReport.rows.every((row) => !row.isRowStrictlyDiagonallyDominant)).toBe(true);

    const reorderResult = reorderRowsForDiagonalDominance(
      preset.coefficientMatrixA,
      preset.rightHandSideVectorB
    );
    expect(reorderResult.ok).toBe(true);
    if (!reorderResult.ok) {
      return;
    }

    expect(reorderResult.rowPermutationFromOriginal).toEqual(preset.expectedRowPermutation);
    expect(reorderResult.rowPermutationFromOriginal).toEqual([2, 0, 1]);
    expect(reorderResult.reorderedVectorB).toEqual([4, -6, 6]);
    expect(checkDiagonalDominance(reorderResult.reorderedMatrixA).isMatrixStrictlyDiagonallyDominant).toBe(
      true
    );
    expect(preset.coefficientMatrixA[0]).toEqual(originalFirstRowSnapshot);
  });

  it('returns { ok: false } when no strict diagonally dominant permutation exists', () => {
    expect(
      reorderRowsForDiagonalDominance(
        [
          [1, 3],
          [1, 4],
        ],
        [1, 1]
      )
    ).toEqual({ ok: false });

    expect(
      reorderRowsForDiagonalDominance(
        [
          [1, 1],
          [1, 1],
        ],
        [2, 2]
      )
    ).toEqual({ ok: false });
  });

  it('selects the first strict permutation in original candidate order when multiple exist', () => {
    const result = reorderRowsForDiagonalDominance(
      [
        [1, 2],
        [2, 1],
      ],
      [5, 7]
    );

    expect(result).toEqual({
      ok: true,
      reorderedMatrixA: [
        [2, 1],
        [1, 2],
      ],
      reorderedVectorB: [7, 5],
      rowPermutationFromOriginal: [1, 0],
    });
  });
});
