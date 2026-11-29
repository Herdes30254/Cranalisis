import { useId, useMemo } from 'react';
import { AlertCircle, CheckCircle2, CircleHelp } from 'lucide-react';
import { parseNewtonExpression } from '@cranalisis/backend/expr/compileSystem';
import type { MethodError } from '@cranalisis/backend/types';
import { formatMethodError } from '@/format/formatErrors';
import { formatNewtonExpressionPreviewLatex } from '@/format/formatNewton';
import { Tex } from '@/components/math/Tex';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export interface EquationInputProps {
  field: 'f1' | 'f2';
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  externalError?: MethodError | null;
  externalErrorId?: string;
  disabled?: boolean;
  showSyntaxGuide?: boolean;
  className?: string;
}

export function EquationInput({
  field,
  label,
  value,
  onChange,
  placeholder,
  externalError = null,
  externalErrorId,
  disabled = false,
  showSyntaxGuide = false,
  className,
}: EquationInputProps) {
  const baseId = useId();
  const inputId = `${baseId}-eq`;
  const liveErrorId = `${baseId}-live-error`;

  const liveParseResult = useMemo(() => {
    if (value.trim().length === 0) {
      return null;
    }
    return parseNewtonExpression(value, field);
  }, [value, field]);

  const previewLatex = useMemo(() => {
    if (liveParseResult === null || !liveParseResult.ok) {
      return null;
    }
    const sub = field === 'f1' ? '1' : '2';
    return `f_${sub}(x, y) = ${formatNewtonExpressionPreviewLatex(liveParseResult.value)} = 0`;
  }, [liveParseResult, field]);

  const isExternalErrorForField =
    externalError !== null && externalError.code === 'PARSE_ERROR' && externalError.field === field;

  const liveErrorMessage = useMemo(() => {
    if (liveParseResult === null || liveParseResult.ok) {
      return null;
    }
    return formatMethodError(liveParseResult.error);
  }, [liveParseResult]);

  const isInvalid = isExternalErrorForField || liveErrorMessage !== null;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label htmlFor={inputId} className="text-sm font-medium text-foreground">
            {label}
          </Label>
          <Badge variant="outline" className="font-mono text-[11px]">
            = 0
          </Badge>
          {liveParseResult !== null ? (
            liveParseResult.ok ? (
              <CheckCircle2
                aria-label="Sintaxis válida"
                className="size-3.5 text-[var(--color-converged)]"
              />
            ) : (
              <AlertCircle aria-label="Error de sintaxis" className="size-3.5 text-destructive" />
            )
          ) : null}
        </div>

        {showSyntaxGuide ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="xs">
                <CircleHelp data-icon="inline-start" />
                Sintaxis
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-80 flex-col gap-2.5">
              <PopoverHeader>
                <PopoverTitle>Sintaxis permitida (evaluador seguro)</PopoverTitle>
                <PopoverDescription className="text-xs">
                  Cada ecuación se interpreta como f(x, y) = 0.
                </PopoverDescription>
              </PopoverHeader>
              <Separator />
              <dl className="flex flex-col gap-2 text-xs">
                <div className="flex flex-col gap-0.5">
                  <dt className="font-medium text-foreground">Variables y constantes</dt>
                  <dd className="text-muted-foreground">
                    <code>x</code>, <code>y</code>, <code>e</code>, <code>pi</code>. Escriba{' '}
                    <code>x*y</code> en lugar de <code>xy</code>.
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="font-medium text-foreground">Operadores</dt>
                  <dd className="text-muted-foreground">
                    <code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>, <code>^</code>{' '}
                    y multiplicación implícita (<code>3x</code>, <code>2sin(x)</code>).
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="font-medium text-foreground">Funciones unarias</dt>
                  <dd className="text-muted-foreground">
                    <code>sin</code> (o <code>sen</code>), <code>cos</code>, <code>tan</code>,{' '}
                    <code>asin</code>, <code>acos</code>, <code>atan</code>, <code>sinh</code>,{' '}
                    <code>cosh</code>, <code>tanh</code>, <code>exp</code>, <code>ln</code>,{' '}
                    <code>log10</code>, <code>sqrt</code>, <code>abs</code>. Use{' '}
                    <code>ln(...)</code> en lugar de <code>log(...)</code>.
                  </dd>
                </div>
              </dl>
            </PopoverContent>
          </Popover>
        ) : null}
      </div>

      <Input
        id={inputId}
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={isInvalid}
        aria-describedby={
          liveErrorMessage !== null
            ? liveErrorId
            : isExternalErrorForField
              ? externalErrorId
              : undefined
        }
        onChange={(event) => onChange(event.target.value)}
        className="font-mono text-sm"
      />

      {previewLatex !== null ? (
        <div className="rounded-md border border-border bg-muted/25 px-3 py-1.5">
          <Tex latex={previewLatex} block />
        </div>
      ) : null}

      {liveErrorMessage !== null ? (
        <p id={liveErrorId} role="alert" className="text-xs text-destructive">
          {liveErrorMessage.message}
        </p>
      ) : null}
    </div>
  );
}
