import { useMemo } from 'react';
import type { Matrix } from '@cranalisis/backend/types';
import type { MatrixCellHighlight, MatrixHighlightKind } from '@/format/formatLU';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from '@/format/formatNumber';
import type { PlotThemeTokens } from '@/hooks/usePlotTheme';
import { Tex } from './Tex';

function resolveHighlightBackgroundHex(
  kind: MatrixHighlightKind,
  plotTheme: PlotThemeTokens
): string {
  switch (kind) {
    case 'pivot':
      return plotTheme.pivotHex;
    case 'modified':
      return plotTheme.modifiedHex;
    case 'converged':
      return plotTheme.convergedHex;
  }
}

/**
 * Builds KaTeX matrix markup with optional cell highlights using resolved theme
 * tokens (`--color-pivot`, `--color-modified`, `--color-converged`) paired with
 * `--color-on-highlight`, keeping each highlighted cell strictly in math mode.
 */
export function buildHighlightedMatrixLatex(
  matrix: Matrix,
  decimalDigits: number,
  highlights: readonly MatrixCellHighlight[],
  plotTheme: PlotThemeTokens,
  prefixLatex?: string
): string {
  const highlightMap = new Map<string, MatrixHighlightKind>();
  for (const highlight of highlights) {
    highlightMap.set(`${highlight.rowIndex}:${highlight.columnIndex}`, highlight.kind);
  }

  const rowsLatex = matrix.map((row, rowIndex) =>
    row
      .map((entry, columnIndex) => {
        const valueLatex = formatNumber(entry, decimalDigits).latex;
        const highlightKind = highlightMap.get(`${rowIndex}:${columnIndex}`);
        if (highlightKind === undefined) {
          return valueLatex;
        }
        const backgroundHex = resolveHighlightBackgroundHex(highlightKind, plotTheme);
        return `\\colorbox{${backgroundHex}}{\\color{${plotTheme.onHighlightHex}}$${valueLatex}$}`;
      })
      .join(' & ')
  );

  const matrixBody = `\\begin{bmatrix} ${rowsLatex.join(' \\\\ ')} \\end{bmatrix}`;
  return prefixLatex !== undefined && prefixLatex.length > 0
    ? `${prefixLatex} = ${matrixBody}`
    : matrixBody;
}

export interface MatrixTexProps {
  matrix: Matrix;
  decimalDigits?: number;
  highlights?: readonly MatrixCellHighlight[];
  plotTheme: PlotThemeTokens;
  prefixLatex?: string;
  className?: string;
  ariaLabel?: string;
}

export function MatrixTex({
  matrix,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  highlights = [],
  plotTheme,
  prefixLatex,
  className,
  ariaLabel,
}: MatrixTexProps) {
  const latex = useMemo(
    () => buildHighlightedMatrixLatex(matrix, decimalDigits, highlights, plotTheme, prefixLatex),
    [matrix, decimalDigits, highlights, plotTheme, prefixLatex]
  );

  return <Tex latex={latex} block className={className} ariaLabel={ariaLabel} />;
}
