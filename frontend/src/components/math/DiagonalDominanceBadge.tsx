import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { isApproximatelyZero } from '@cranalisis/backend/numeric';
import type {
  DiagonalDominanceReorderResult,
  DiagonalDominanceReport,
} from '@cranalisis/backend/types';
import { formatRowPermutationLabel } from '@/format/formatIterative';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from '@/format/formatNumber';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

export function formatRowPermutationMapping(rowPermutationFromOriginal: readonly number[]): string {
  return rowPermutationFromOriginal
    .map((originalRowIndex, newRowIndex) => `F${originalRowIndex + 1} → F${newRowIndex + 1}`)
    .join(', ');
}

export interface DiagonalDominanceBadgeProps {
  report: DiagonalDominanceReport;
  reorderResult: DiagonalDominanceReorderResult;
  relaxationFactorOmega?: number;
  appliedPermutation?: readonly number[] | null;
  onApplyReorder?: (result: Extract<DiagonalDominanceReorderResult, { ok: true }>) => void;
  decimalDigits?: number;
  className?: string;
}

export function DiagonalDominanceBadge({
  report,
  reorderResult,
  relaxationFactorOmega,
  appliedPermutation = null,
  onApplyReorder,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  className,
}: DiagonalDominanceBadgeProps) {
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const zeroDiagonalRowNumbers = report.rows
    .filter((row) => isApproximatelyZero(row.absoluteDiagonalValue))
    .map((row) => row.rowIndex + 1);

  const nonDominantRowNumbers = report.rows
    .filter((row) => !row.isRowStrictlyDiagonallyDominant)
    .map((row) => row.rowIndex + 1);

  const weakOnlyRowNumbers = report.rows
    .filter((row) => !row.isRowStrictlyDiagonallyDominant && row.isRowWeaklyDiagonallyDominant)
    .map((row) => row.rowIndex + 1);

  const hasZeroDiagonal = zeroDiagonalRowNumbers.length > 0;
  const isOverRelaxedSor =
    relaxationFactorOmega !== undefined && relaxationFactorOmega > 1 && relaxationFactorOmega < 2;

  const reorderActionBlock =
    reorderResult.ok && onApplyReorder !== undefined ? (
      <div className="flex flex-col gap-2 pt-1">
        <p className="text-xs text-muted-foreground tabular-nums">
          Permutación dominante disponible:{' '}
          <strong className="text-foreground">
            {formatRowPermutationMapping(reorderResult.rowPermutationFromOriginal)}
          </strong>{' '}
          ({formatRowPermutationLabel(reorderResult.rowPermutationFromOriginal)})
        </p>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onApplyReorder(reorderResult)}
          >
            <ArrowUpDown data-icon="inline-start" />
            Reordenar filas
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {hasZeroDiagonal ? (
        <Alert variant="destructive" className="border-destructive/40">
          <ShieldAlert />
          <AlertTitle className="line-clamp-none">
            Diagonal numéricamente nula en{' '}
            {zeroDiagonalRowNumbers.length === 1
              ? `la fila ${zeroDiagonalRowNumbers[0]}`
              : `las filas ${zeroDiagonalRowNumbers.join(', ')}`}
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-1.5">
            <p>
              Un elemento nulo en la diagonal principal impide despejar la incógnita correspondiente
              en métodos iterativos.
            </p>
            {reorderActionBlock !== null ? (
              reorderActionBlock
            ) : (
              <p className="text-xs text-muted-foreground">
                No existe una permutación de filas estrictamente dominante; reordene manualmente las
                ecuaciones para evitar ceros en la diagonal.
              </p>
            )}
          </AlertDescription>
        </Alert>
      ) : report.isMatrixStrictlyDiagonallyDominant ? (
        isOverRelaxedSor ? (
          <Alert className="border-border bg-muted/35">
            <Info className="text-[var(--color-pivot)]" />
            <AlertTitle className="line-clamp-none text-foreground">
              Diagonalmente dominante (sobre-relajación activa)
            </AlertTitle>
            <AlertDescription>
              Diagonalmente dominante: garantiza convergencia para Jacobi y Gauss–Seidel (0 &lt; ω ≤
              1); con sobre-relajación no está garantizada.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert className="border-[var(--color-converged)]/40 bg-card">
            <CheckCircle2 className="text-[var(--color-converged)]" />
            <AlertTitle className="line-clamp-none text-[var(--color-converged)]">
              Diagonalmente dominante (convergencia garantizada)
            </AlertTitle>
            <AlertDescription>
              Todas las filas satisfacen |aᵢᵢ| &gt; Σ|aᵢⱼ| (j ≠ i).
            </AlertDescription>
          </Alert>
        )
      ) : (
        <Alert className="border-[var(--color-warning)]/40 bg-card">
          <AlertTriangle className="text-[var(--color-warning)]" />
          <AlertTitle className="line-clamp-none text-[var(--color-warning)]">
            No dominante en{' '}
            {nonDominantRowNumbers.length === 1
              ? `fila ${nonDominantRowNumbers[0]}`
              : `filas ${nonDominantRowNumbers.join(', ')}`}{' '}
            — la convergencia no está garantizada
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-1.5">
            {weakOnlyRowNumbers.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Dominancia débil (|aᵢᵢ| = Σ|aᵢⱼ|) en{' '}
                {weakOnlyRowNumbers.length === 1
                  ? `la fila ${weakOnlyRowNumbers[0]}`
                  : `las filas ${weakOnlyRowNumbers.join(', ')}`}
                . Puede calcular igualmente para observar el comportamiento iterativo.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                El sistema puede converger o divergir; puede calcular directamente o reordenar las
                filas si existe permutación dominante.
              </p>
            )}
            {reorderActionBlock !== null ? (
              reorderActionBlock
            ) : (
              <p className="text-xs text-muted-foreground">
                No existe permutación de filas que haga la matriz estrictamente dominante.
              </p>
            )}
          </AlertDescription>
        </Alert>
      )}

      {appliedPermutation !== null && appliedPermutation.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground tabular-nums">
          <Badge variant="secondary">
            Orden aplicado: {formatRowPermutationLabel(appliedPermutation)}
          </Badge>
          <span>Vector inicial X⁽⁰⁾ conservado. Pulse Calcular para confirmar.</span>
        </div>
      ) : null}

      <Collapsible open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" size="xs" className="w-fit text-muted-foreground">
            Ver detalle por fila ({report.rows.length})
            <ChevronDown
              data-icon="inline-end"
              className={cn('transition-transform', isDetailsOpen && 'rotate-180')}
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-1.5 rounded-lg border border-border bg-muted/20 p-2.5">
          <ul className="flex flex-col gap-1.5 text-xs tabular-nums">
            {report.rows.map((row) => {
              const visibleRow = row.rowIndex + 1;
              const isZero = isApproximatelyZero(row.absoluteDiagonalValue);
              const diagText = formatNumber(row.absoluteDiagonalValue, decimalDigits).text;
              const offDiagText = formatNumber(
                row.sumOfAbsoluteOffDiagonalValues,
                decimalDigits
              ).text;

              return (
                <li
                  key={`dom-row-${row.rowIndex}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-card px-2.5 py-1.5"
                >
                  <span className="font-medium text-foreground">
                    F{visibleRow}: |a<sub>{visibleRow},{visibleRow}</sub>| = {diagText}{' '}
                    {row.isRowStrictlyDiagonallyDominant
                      ? '>'
                      : row.isRowWeaklyDiagonallyDominant
                        ? '='
                        : '<'}{' '}
                    {offDiagText}
                  </span>
                  {isZero ? (
                    <Badge variant="destructive">Diagonal nula</Badge>
                  ) : row.isRowStrictlyDiagonallyDominant ? (
                    <Badge className="bg-[var(--color-converged)] text-[var(--color-on-highlight)]">
                      Estricta
                    </Badge>
                  ) : row.isRowWeaklyDiagonallyDominant ? (
                    <Badge variant="secondary">Débil</Badge>
                  ) : (
                    <Badge variant="outline">No dominante</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
