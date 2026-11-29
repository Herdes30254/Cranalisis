import { useRef, type KeyboardEvent } from 'react';
import { Table2 } from 'lucide-react';
import { DEFAULT_DECIMAL_DIGITS, formatNumber } from '@/format/formatNumber';
import { Badge } from '@/components/ui/badge';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface IterationTableRow {
  iterationIndex: number;
  coordinates: readonly number[];
  stepErrorInfinityNorm: number | null;
}

export interface IterationTableProps {
  rows: readonly IterationTableRow[];
  coordinateLabels: readonly string[];
  activeStepIndex: number;
  onSelectStepIndex: (rowIndex: number) => void;
  decimalDigits?: number;
  caption?: string;
  className?: string;
}

export function IterationTable({
  rows,
  coordinateLabels,
  activeStepIndex,
  onSelectStepIndex,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  caption = 'Tabla de iteraciones',
  className,
}: IterationTableProps) {
  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

  if (rows.length === 0) {
    return (
      <Empty className={cn('rounded-xl border border-dashed border-border bg-card py-10', className)}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Table2 />
          </EmptyMedia>
          <EmptyTitle>Sin iteraciones registradas</EmptyTitle>
          <EmptyDescription>
            Ejecute el método para inspeccionar cada actualización y su error de paso.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const focusableRowIndex =
    activeStepIndex >= 0 && activeStepIndex < rows.length ? activeStepIndex : 0;

  const selectAndFocusRow = (targetRowIndex: number) => {
    onSelectStepIndex(targetRowIndex);
    rowRefs.current.get(targetRowIndex)?.focus();
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, rowIndex: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelectStepIndex(rowIndex);
    } else if (event.key === 'ArrowDown' && rowIndex + 1 < rows.length) {
      event.preventDefault();
      selectAndFocusRow(rowIndex + 1);
    } else if (event.key === 'ArrowUp' && rowIndex > 0) {
      event.preventDefault();
      selectAndFocusRow(rowIndex - 1);
    } else if (event.key === 'Home' && rowIndex > 0) {
      event.preventDefault();
      selectAndFocusRow(0);
    } else if (event.key === 'End' && rowIndex < rows.length - 1) {
      event.preventDefault();
      selectAndFocusRow(rows.length - 1);
    }
  };

  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border border-border bg-card shadow-sm [&_[data-slot=table-container]]:max-h-[420px] [&_[data-slot=table-container]]:overflow-y-auto',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
        <span className="text-sm font-semibold tracking-tight text-foreground">{caption}</span>
        <Badge variant="secondary" className="tabular-nums">
          {rows.length} {rows.length === 1 ? 'registro' : 'registros'}
        </Badge>
      </div>
      <Separator />
      <Table className="tabular-nums">
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs">
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-9 px-4 text-xs font-semibold text-muted-foreground">k</TableHead>
            {coordinateLabels.map((label, index) => (
              <TableHead
                key={`coord-col-${index}`}
                className="h-9 px-3.5 text-right text-xs font-semibold text-muted-foreground"
              >
                {label}
              </TableHead>
            ))}
            <TableHead className="h-9 px-4 text-right text-xs font-semibold text-muted-foreground">
              Error E⁽ᵏ⁾
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, rowIndex) => {
            const isSelected = rowIndex === activeStepIndex;
            const formattedError =
              row.stepErrorInfinityNorm === null
                ? '—'
                : formatNumber(row.stepErrorInfinityNorm, decimalDigits).text;

            return (
              <TableRow
                key={`iter-row-${row.iterationIndex}-${rowIndex}`}
                ref={(element) => {
                  if (element !== null) {
                    rowRefs.current.set(rowIndex, element);
                  } else {
                    rowRefs.current.delete(rowIndex);
                  }
                }}
                tabIndex={rowIndex === focusableRowIndex ? 0 : -1}
                data-state={isSelected ? 'selected' : undefined}
                aria-selected={isSelected}
                onClick={() => onSelectStepIndex(rowIndex)}
                onKeyDown={(event) => handleRowKeyDown(event, rowIndex)}
                className={cn(
                  'cursor-pointer outline-none focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  isSelected &&
                    'bg-accent font-medium text-accent-foreground shadow-[inset_3px_0_0_0_var(--primary)] hover:bg-accent'
                )}
              >
                <TableCell className="px-4">
                  <div className="flex items-center gap-2">
                    <span>{row.iterationIndex}</span>
                    {row.iterationIndex === 0 ? <Badge variant="outline">Semilla</Badge> : null}
                    {isSelected ? <Badge variant="default">Activo</Badge> : null}
                  </div>
                </TableCell>
                {row.coordinates.map((coordinateValue, coordIndex) => (
                  <TableCell key={`coord-${rowIndex}-${coordIndex}`} className="px-3.5 text-right">
                    {formatNumber(coordinateValue, decimalDigits).text}
                  </TableCell>
                ))}
                <TableCell
                  className={cn(
                    'px-4 text-right',
                    isSelected ? 'text-accent-foreground' : 'text-muted-foreground'
                  )}
                >
                  {formattedError}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
