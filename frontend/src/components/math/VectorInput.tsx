import { useId } from 'react';
import { RotateCcw } from 'lucide-react';
import type { MethodError } from '@cranalisis/backend/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface VectorInputProps {
  values: readonly string[];
  onValueChange: (entryIndex: number, nextValue: string) => void;
  onResetToZeros?: () => void;
  label?: string;
  field?: 'initialGuessVector' | 'initialPoint';
  entryLabels?: readonly string[];
  error?: MethodError | null;
  errorElementId?: string;
  disabled?: boolean;
  className?: string;
}

function isVectorEntryInvalid(
  error: MethodError | null | undefined,
  field: 'initialGuessVector' | 'initialPoint',
  entryIndex: number
): boolean {
  if (error === null || error === undefined || error.code !== 'INVALID_INPUT') {
    return false;
  }
  return 'entryIndex' in error && error.field === field && error.entryIndex === entryIndex;
}

export function VectorInput({
  values,
  onValueChange,
  onResetToZeros,
  label = 'Vector inicial X⁽⁰⁾',
  field = 'initialGuessVector',
  entryLabels,
  error = null,
  errorElementId,
  disabled = false,
  className,
}: VectorInputProps) {
  const baseId = useId();

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {onResetToZeros !== undefined ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onResetToZeros}
            disabled={disabled}
          >
            <RotateCcw data-icon="inline-start" />
            Ceros
          </Button>
        ) : null}
      </div>

      <div className="rounded-lg border border-border bg-card p-3">
        <div
          className="grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, Math.min(values.length, 3))}, minmax(0, 1fr))`,
          }}
        >
          {values.map((entryValue, entryIndex) => {
            const inputId = `${baseId}-entry-${entryIndex}`;
            const entryLabel = entryLabels?.[entryIndex] ?? `x${entryIndex + 1}⁽⁰⁾`;
            const isInvalid = isVectorEntryInvalid(error, field, entryIndex);

            return (
              <div key={inputId} className="flex flex-col gap-1">
                <Label
                  htmlFor={inputId}
                  className="text-xs text-muted-foreground tabular-nums"
                >
                  {entryLabel}
                </Label>
                <Input
                  id={inputId}
                  type="text"
                  inputMode="decimal"
                  value={entryValue}
                  disabled={disabled}
                  aria-label={`${label}, componente ${entryIndex + 1}`}
                  aria-invalid={isInvalid}
                  aria-describedby={isInvalid ? errorElementId : undefined}
                  onChange={(event) => onValueChange(entryIndex, event.target.value)}
                  className="px-2 text-right text-sm tabular-nums"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
