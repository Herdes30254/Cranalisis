import { useId, useState } from 'react';
import { AlertCircle, ChevronDown, CircleHelp, ClipboardPaste } from 'lucide-react';
import { parseNumericInput } from '@cranalisis/backend/numeric';
import {
  MAXIMUM_MATRIX_DIMENSION,
  MINIMUM_MATRIX_DIMENSION,
  type MethodError,
} from '@cranalisis/backend/types';
import { formatMethodError } from '@/format/formatErrors';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const DIMENSION_OPTIONS = Array.from(
  { length: MAXIMUM_MATRIX_DIMENSION - MINIMUM_MATRIX_DIMENSION + 1 },
  (_, offset) => MINIMUM_MATRIX_DIMENSION + offset
);

export type AugmentedMatrixPasteResult =
  | {
      ok: true;
      matrixCells: string[][];
      rhsCells: string[];
    }
  | {
      ok: false;
      errorMessage: string;
    };

function splitPastedLineCells(line: string): string[] {
  if (line.includes(';') || line.includes('\t')) {
    return line.split(/[;\t]/).map((cell) => cell.trim());
  }
  if (line.includes(',')) {
    return line.split(',').map((cell) => cell.trim());
  }
  return line
    .trim()
    .split(/\s+/)
    .map((cell) => cell.trim());
}

/**
 * Parses a pasted [A | b] block for dimension `expectedDimension` following
 * context.md §3.2:
 * - If a line has ';' or '\t', comma ',' is preserved as decimal separator and ';'/tab split columns.
 * - Otherwise ',' (or whitespace) splits columns.
 * - The last column is always `b`.
 * Rejects irregular blocks without mutating caller state and reports 1-based locations.
 */
export function parseAugmentedMatrixPaste(
  rawText: string,
  expectedDimension: number
): AugmentedMatrixPasteResult {
  const nonEmptyLines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (nonEmptyLines.length === 0) {
    return {
      ok: false,
      errorMessage: 'El área de pegado está vacía. Pegue una fila por ecuación con las columnas [A | b].',
    };
  }

  if (nonEmptyLines.length !== expectedDimension) {
    return {
      ok: false,
      errorMessage: `Se esperaban ${expectedDimension} filas para un sistema ${expectedDimension}×${expectedDimension}, pero se pegaron ${nonEmptyLines.length}.`,
    };
  }

  const expectedColumnCount = expectedDimension + 1;
  const parsedMatrixCells: string[][] = [];
  const parsedRhsCells: string[] = [];

  for (let rowIndex = 0; rowIndex < nonEmptyLines.length; rowIndex += 1) {
    const line = nonEmptyLines[rowIndex] ?? '';
    const cells = splitPastedLineCells(line);

    if (cells.length !== expectedColumnCount) {
      return {
        ok: false,
        errorMessage: `Fila ${rowIndex + 1}: se esperaban ${expectedColumnCount} columnas ([A | b]), pero se encontraron ${cells.length}.`,
      };
    }

    const rowMatrixCells: string[] = [];
    for (let columnIndex = 0; columnIndex < expectedDimension; columnIndex += 1) {
      const cellText = cells[columnIndex] ?? '';
      const validation = parseNumericInput(cellText, {
        field: 'coefficientMatrixA',
        rowIndex,
        columnIndex,
      });
      if (!validation.ok) {
        return {
          ok: false,
          errorMessage: formatMethodError(validation.error).message,
        };
      }
      rowMatrixCells.push(cellText);
    }

    const rhsText = cells[expectedDimension] ?? '';
    const rhsValidation = parseNumericInput(rhsText, {
      field: 'rightHandSideVectorB',
      entryIndex: rowIndex,
    });
    if (!rhsValidation.ok) {
      return {
        ok: false,
        errorMessage: formatMethodError(rhsValidation.error).message,
      };
    }

    parsedMatrixCells.push(rowMatrixCells);
    parsedRhsCells.push(rhsText);
  }

  return {
    ok: true,
    matrixCells: parsedMatrixCells,
    rhsCells: parsedRhsCells,
  };
}

export interface MatrixInputProps {
  dimension: number;
  matrixCells: readonly (readonly string[])[];
  rhsCells: readonly string[];
  onDimensionChange: (nextDimension: number) => void;
  onMatrixCellChange: (rowIndex: number, columnIndex: number, nextValue: string) => void;
  onRhsCellChange: (rowIndex: number, nextValue: string) => void;
  onApplyPaste: (matrixCells: string[][], rhsCells: string[]) => void;
  error?: MethodError | null;
  errorElementId?: string;
  disabled?: boolean;
}

function isMatrixCellInvalid(
  error: MethodError | null | undefined,
  rowIndex: number,
  columnIndex: number
): boolean {
  if (error === null || error === undefined || error.code !== 'INVALID_INPUT') {
    return false;
  }
  return (
    'rowIndex' in error &&
    'columnIndex' in error &&
    error.field === 'coefficientMatrixA' &&
    error.rowIndex === rowIndex &&
    error.columnIndex === columnIndex
  );
}

function isRhsCellInvalid(error: MethodError | null | undefined, rowIndex: number): boolean {
  if (error === null || error === undefined || error.code !== 'INVALID_INPUT') {
    return false;
  }
  return (
    'entryIndex' in error &&
    error.field === 'rightHandSideVectorB' &&
    error.entryIndex === rowIndex
  );
}

export function MatrixInput({
  dimension,
  matrixCells,
  rhsCells,
  onDimensionChange,
  onMatrixCellChange,
  onRhsCellChange,
  onApplyPaste,
  error = null,
  errorElementId,
  disabled = false,
}: MatrixInputProps) {
  const baseId = useId();
  const dimensionSelectId = `${baseId}-dimension`;
  const pasteTextareaId = `${baseId}-quick-paste`;
  const pasteHelpId = `${baseId}-paste-help`;
  const pasteErrorId = `${baseId}-paste-error`;

  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const handleConfirmPaste = () => {
    const result = parseAugmentedMatrixPaste(pasteDraft, dimension);
    if (!result.ok) {
      setPasteError(result.errorMessage);
      return;
    }
    setPasteError(null);
    onApplyPaste(result.matrixCells, result.rhsCells);
    setPasteDraft('');
    setIsPasteOpen(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <Collapsible open={isPasteOpen} onOpenChange={setIsPasteOpen} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Label htmlFor={dimensionSelectId} className="text-xs text-muted-foreground">
              Dimensión (n)
            </Label>
            <Select
              value={String(dimension)}
              onValueChange={(nextValue) => {
                const parsed = Number.parseInt(nextValue, 10);
                if (Number.isInteger(parsed)) {
                  setPasteError(null);
                  onDimensionChange(parsed);
                }
              }}
              disabled={disabled}
            >
              <SelectTrigger id={dimensionSelectId} size="sm" className="w-24 tabular-nums">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  {DIMENSION_OPTIONS.map((size) => (
                    <SelectItem key={size} value={String(size)} className="tabular-nums">
                      {size} × {size}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <CollapsibleTrigger asChild>
            <Button type="button" variant="outline" size="sm" disabled={disabled}>
              <ClipboardPaste data-icon="inline-start" />
              Pegado rápido
              <ChevronDown
                data-icon="inline-end"
                className={cn('transition-transform', isPasteOpen && 'rotate-180')}
              />
            </Button>
          </CollapsibleTrigger>
        </div>

        <CollapsibleContent className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={pasteTextareaId} className="text-xs tabular-nums">
              Pegar [A | b] ({dimension} filas × {dimension + 1} columnas)
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="xs">
                  <CircleHelp data-icon="inline-start" />
                  Formato
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="flex w-80 flex-col gap-2.5">
                <PopoverHeader>
                  <PopoverTitle>Sintaxis de pegado rápido</PopoverTitle>
                  <PopoverDescription className="text-xs">
                    Pegue una ecuación por línea; la última columna corresponde al vector b.
                  </PopoverDescription>
                </PopoverHeader>
                <Separator />
                <dl className="flex flex-col gap-2 text-xs">
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-medium text-foreground">
                      Coma decimal (Excel / GeoGebra)
                    </dt>
                    <dd className="text-muted-foreground">
                      Use <code>;</code> o tabulador entre columnas:{' '}
                      <code className="font-mono text-foreground tabular-nums">
                        2,5; -3; 1; 3
                      </code>
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-medium text-foreground">Separador por coma o espacios</dt>
                    <dd className="text-muted-foreground">
                      Sin <code>;</code> ni tabulador:{' '}
                      <code className="font-mono text-foreground tabular-nums">
                        2.5, -3, 1, 3
                      </code>
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-medium text-foreground">Fracciones y científica</dt>
                    <dd className="text-muted-foreground">
                      Admite{' '}
                      <code className="font-mono text-foreground tabular-nums">1/3</code> y{' '}
                      <code className="font-mono text-foreground tabular-nums">1e-6</code>.
                    </dd>
                  </div>
                </dl>
              </PopoverContent>
            </Popover>
          </div>

          <Textarea
            id={pasteTextareaId}
            rows={Math.max(3, dimension)}
            value={pasteDraft}
            onChange={(event) => {
              setPasteDraft(event.target.value);
              if (pasteError !== null) {
                setPasteError(null);
              }
            }}
            aria-invalid={pasteError !== null}
            aria-describedby={pasteError !== null ? pasteErrorId : pasteHelpId}
            placeholder="Ej.: 2,5; -3; 1; 3"
            className="bg-background font-mono text-xs tabular-nums"
          />

          <p id={pasteHelpId} className="text-xs text-muted-foreground">
            Columnas con <code>;</code>, tabulador, coma o espacios; última columna para{' '}
            <code>b</code>.
          </p>

          {pasteError !== null ? (
            <Alert id={pasteErrorId} variant="destructive" className="border-destructive/40">
              <AlertCircle />
              <AlertTitle className="line-clamp-none">Pegado inválido</AlertTitle>
              <AlertDescription>{pasteError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPasteError(null);
                setIsPasteOpen(false);
              }}
            >
              Cancelar
            </Button>
            <Button type="button" size="sm" onClick={handleConfirmPaste}>
              Aplicar pegado
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[color-mix(in_srgb,var(--primary)_7%,transparent)] p-3.5">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="w-9 pb-2 text-left text-xs font-medium text-muted-foreground">Fila</th>
              {Array.from({ length: dimension }, (_, columnIndex) => (
                <th
                  key={`col-header-${columnIndex}`}
                  className="px-1 pb-2 text-center text-xs font-medium text-muted-foreground tabular-nums"
                >
                  x<sub>{columnIndex + 1}</sub>
                </th>
              ))}
              <th aria-hidden="true" className="w-3 pb-2" />
              <th className="px-1 pb-2 text-center text-xs font-semibold text-foreground">b</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: dimension }, (_, rowIndex) => {
              const rowCells = matrixCells[rowIndex] ?? [];
              const rhsValue = rhsCells[rowIndex] ?? '';
              const rhsInvalid = isRhsCellInvalid(error, rowIndex);

              return (
                <tr key={`row-${rowIndex}`}>
                  <td className="py-1 pr-2 text-xs font-medium text-muted-foreground tabular-nums">
                    F{rowIndex + 1}
                  </td>
                  {Array.from({ length: dimension }, (_, columnIndex) => {
                    const cellValue = rowCells[columnIndex] ?? '';
                    const cellInvalid = isMatrixCellInvalid(error, rowIndex, columnIndex);
                    const isDiagonal = rowIndex === columnIndex;

                    return (
                      <td key={`cell-${rowIndex}-${columnIndex}`} className="p-1">
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={cellValue}
                          disabled={disabled}
                          aria-label={`Matriz A, fila ${rowIndex + 1}, columna ${columnIndex + 1}`}
                          aria-invalid={cellInvalid}
                          aria-describedby={cellInvalid ? errorElementId : undefined}
                          onChange={(event) =>
                            onMatrixCellChange(rowIndex, columnIndex, event.target.value)
                          }
                          className={cn(
                            'min-w-14 px-2 text-right text-sm tabular-nums',
                            isDiagonal && 'bg-muted/40 font-semibold'
                          )}
                        />
                      </td>
                    );
                  })}
                  <td aria-hidden="true" className="px-1.5">
                    <Separator orientation="vertical" className="mx-auto h-7" />
                  </td>
                  <td className="p-1">
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={rhsValue}
                      disabled={disabled}
                      aria-label={`Vector b, fila ${rowIndex + 1}`}
                      aria-invalid={rhsInvalid}
                      aria-describedby={rhsInvalid ? errorElementId : undefined}
                      onChange={(event) => onRhsCellChange(rowIndex, event.target.value)}
                      className="min-w-16 bg-secondary/40 px-2 text-right text-sm font-medium tabular-nums"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
