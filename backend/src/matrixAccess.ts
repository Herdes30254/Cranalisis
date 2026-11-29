import type { Matrix, Vector } from './types';

export function readMatrixRow(matrix: Matrix, rowIndex: number): Vector {
  const row = matrix[rowIndex];
  if (row === undefined) {
    throw new RangeError(`Matrix row index ${rowIndex} out of bounds (row count: ${matrix.length}).`);
  }
  return row;
}

export function readMatrixEntry(matrix: Matrix, rowIndex: number, columnIndex: number): number {
  const row = readMatrixRow(matrix, rowIndex);
  const entryValue = row[columnIndex];
  if (entryValue === undefined) {
    throw new RangeError(
      `Matrix entry (${rowIndex}, ${columnIndex}) out of bounds (row length: ${row.length}).`
    );
  }
  return entryValue;
}

export function writeMatrixEntry(
  matrix: Matrix,
  rowIndex: number,
  columnIndex: number,
  nextValue: number
): void {
  const row = readMatrixRow(matrix, rowIndex);
  if (columnIndex < 0 || columnIndex >= row.length) {
    throw new RangeError(
      `Matrix write (${rowIndex}, ${columnIndex}) out of bounds (row length: ${row.length}).`
    );
  }
  row[columnIndex] = nextValue;
}

export function readVectorEntry(vector: Vector, entryIndex: number): number {
  const entryValue = vector[entryIndex];
  if (entryValue === undefined) {
    throw new RangeError(`Vector index ${entryIndex} out of bounds (length: ${vector.length}).`);
  }
  return entryValue;
}

export function writeVectorEntry(vector: Vector, entryIndex: number, nextValue: number): void {
  if (entryIndex < 0 || entryIndex >= vector.length) {
    throw new RangeError(`Vector write index ${entryIndex} out of bounds (length: ${vector.length}).`);
  }
  vector[entryIndex] = nextValue;
}
