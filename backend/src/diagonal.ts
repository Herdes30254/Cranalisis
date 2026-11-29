import { readMatrixEntry, readMatrixRow, readVectorEntry } from './matrixAccess';
import type {
  DiagonalDominanceReorderResult,
  DiagonalDominanceReport,
  DiagonalDominanceRowReport,
  Matrix,
  Vector,
} from './types';

function computeOffDiagonalAbsoluteSumForColumn(
  row: Vector,
  diagonalColumnIndex: number
): number {
  let offDiagonalSum = 0;
  for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
    if (columnIndex !== diagonalColumnIndex) {
      offDiagonalSum += Math.abs(readVectorEntry(row, columnIndex));
    }
  }
  return offDiagonalSum;
}

export function checkDiagonalDominance(coefficientMatrixA: Matrix): DiagonalDominanceReport {
  const dimension = coefficientMatrixA.length;
  const rows: DiagonalDominanceRowReport[] = [];

  for (let rowIndex = 0; rowIndex < dimension; rowIndex += 1) {
    const row = readMatrixRow(coefficientMatrixA, rowIndex);
    const absoluteDiagonalValue = Math.abs(readMatrixEntry(coefficientMatrixA, rowIndex, rowIndex));
    const sumOfAbsoluteOffDiagonalValues = computeOffDiagonalAbsoluteSumForColumn(row, rowIndex);
    const isRowStrictlyDiagonallyDominant =
      absoluteDiagonalValue > sumOfAbsoluteOffDiagonalValues;
    const isRowWeaklyDiagonallyDominant =
      absoluteDiagonalValue >= sumOfAbsoluteOffDiagonalValues;

    rows.push({
      rowIndex,
      absoluteDiagonalValue,
      sumOfAbsoluteOffDiagonalValues,
      isRowStrictlyDiagonallyDominant,
      isRowWeaklyDiagonallyDominant,
    });
  }

  return {
    isMatrixStrictlyDiagonallyDominant:
      rows.length > 0 && rows.every((row) => row.isRowStrictlyDiagonallyDominant),
    rows,
  };
}

export function reorderRowsForDiagonalDominance(
  coefficientMatrixA: Matrix,
  rightHandSideVectorB: Vector
): DiagonalDominanceReorderResult {
  const dimension = coefficientMatrixA.length;
  if (dimension === 0 || rightHandSideVectorB.length !== dimension) {
    return { ok: false };
  }

  for (let rowIndex = 0; rowIndex < dimension; rowIndex += 1) {
    if (readMatrixRow(coefficientMatrixA, rowIndex).length !== dimension) {
      return { ok: false };
    }
  }

  const strictCandidatesByPosition: number[][] = Array.from({ length: dimension }, (_, targetColumnIndex) => {
    const candidates: number[] = [];
    for (let originalRowIndex = 0; originalRowIndex < dimension; originalRowIndex += 1) {
      const row = readMatrixRow(coefficientMatrixA, originalRowIndex);
      const diagonalMagnitude = Math.abs(readVectorEntry(row, targetColumnIndex));
      const offDiagonalSum = computeOffDiagonalAbsoluteSumForColumn(row, targetColumnIndex);
      if (diagonalMagnitude > offDiagonalSum) {
        candidates.push(originalRowIndex);
      }
    }
    return candidates;
  });

  const usedOriginalRows = new Set<number>();
  const currentPermutation: number[] = [];

  function searchPermutation(targetRowIndex: number): boolean {
    if (targetRowIndex === dimension) {
      return true;
    }

    const candidates = strictCandidatesByPosition[targetRowIndex];
    if (candidates === undefined) {
      return false;
    }

    for (let candidateOffset = 0; candidateOffset < candidates.length; candidateOffset += 1) {
      const originalRowIndex = readVectorEntry(candidates, candidateOffset);
      if (usedOriginalRows.has(originalRowIndex)) {
        continue;
      }

      usedOriginalRows.add(originalRowIndex);
      currentPermutation.push(originalRowIndex);

      if (searchPermutation(targetRowIndex + 1)) {
        return true;
      }

      currentPermutation.pop();
      usedOriginalRows.delete(originalRowIndex);
    }

    return false;
  }

  if (!searchPermutation(0)) {
    return { ok: false };
  }

  const reorderedMatrixA: Matrix = currentPermutation.map((originalRowIndex) => [
    ...readMatrixRow(coefficientMatrixA, originalRowIndex),
  ]);
  const reorderedVectorB: Vector = currentPermutation.map((originalRowIndex) =>
    readVectorEntry(rightHandSideVectorB, originalRowIndex)
  );

  return {
    ok: true,
    reorderedMatrixA,
    reorderedVectorB,
    rowPermutationFromOriginal: currentPermutation,
  };
}
