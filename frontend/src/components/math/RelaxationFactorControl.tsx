import { useId, type KeyboardEvent } from 'react';
import { parseNumericInput, validateRelaxationFactorOmega } from '@cranalisis/backend/numeric';
import type { MethodError } from '@cranalisis/backend/types';
import { formatRelaxationRegimeLabel } from '@/format/formatIterative';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

export const MINIMUM_OMEGA_SLIDER_TICK = 1;
export const MAXIMUM_OMEGA_SLIDER_TICK = 199;
export const DEFAULT_OMEGA_SLIDER_TICK = 100;

export function omegaToNearestSliderTick(relaxationFactorOmega: number): number {
  if (!Number.isFinite(relaxationFactorOmega)) {
    return DEFAULT_OMEGA_SLIDER_TICK;
  }
  const roundedTick = Math.round(relaxationFactorOmega * 100);
  if (roundedTick < MINIMUM_OMEGA_SLIDER_TICK) {
    return MINIMUM_OMEGA_SLIDER_TICK;
  }
  if (roundedTick > MAXIMUM_OMEGA_SLIDER_TICK) {
    return MAXIMUM_OMEGA_SLIDER_TICK;
  }
  return roundedTick;
}

export function sliderTickToOmegaValue(tick: number): number {
  const clamped = Math.min(
    MAXIMUM_OMEGA_SLIDER_TICK,
    Math.max(MINIMUM_OMEGA_SLIDER_TICK, Math.round(tick))
  );
  return clamped / 100;
}

export function sliderTickToOmegaText(tick: number): string {
  const clamped = Math.min(
    MAXIMUM_OMEGA_SLIDER_TICK,
    Math.max(MINIMUM_OMEGA_SLIDER_TICK, Math.round(tick))
  );
  return clamped === 100 ? '1' : (clamped / 100).toFixed(2);
}

export type LiveRelaxationOmegaState =
  | {
      valid: true;
      value: number;
      nearestTick: number;
      isBetweenSliderMarks: boolean;
      regimeLabel: string;
    }
  | {
      valid: false;
      error: MethodError;
    };

export function evaluateLiveRelaxationOmega(omegaText: string): LiveRelaxationOmegaState {
  const parsed = parseNumericInput(omegaText, { field: 'relaxationFactorOmega' });
  if (!parsed.ok) {
    return { valid: false, error: parsed.error };
  }
  const validated = validateRelaxationFactorOmega(parsed.value);
  if (!validated.ok) {
    return { valid: false, error: validated.error };
  }

  const exactValue = validated.value;
  const nearestTick = omegaToNearestSliderTick(exactValue);
  const nearestTickValue = sliderTickToOmegaValue(nearestTick);
  const isBetweenSliderMarks = Math.abs(exactValue - nearestTickValue) > 1e-12;

  return {
    valid: true,
    value: exactValue,
    nearestTick,
    isBetweenSliderMarks,
    regimeLabel: formatRelaxationRegimeLabel(exactValue),
  };
}

export interface RelaxationFactorControlProps {
  omegaText: string;
  onOmegaTextChange: (nextOmegaText: string) => void;
  /**
   * Optional commit hook for views like ComparisonPage that immediately refresh
   * confirmed series on pointer/keyboard slider commit or input Enter/blur.
   */
  onCommitOmegaText?: (committedOmegaText: string) => void;
  error?: MethodError | null;
  errorElementId?: string;
  disabled?: boolean;
  className?: string;
}

export function RelaxationFactorControl({
  omegaText,
  onOmegaTextChange,
  onCommitOmegaText,
  error = null,
  errorElementId,
  disabled = false,
  className,
}: RelaxationFactorControlProps) {
  const baseId = useId();
  const inputId = `${baseId}-omega-input`;
  const helpId = `${baseId}-omega-help`;

  const liveOmega = evaluateLiveRelaxationOmega(omegaText);
  const sliderTick = liveOmega.valid ? liveOmega.nearestTick : DEFAULT_OMEGA_SLIDER_TICK;
  const isExplicitlyInvalid =
    error !== null && error.code === 'INVALID_INPUT' && error.field === 'relaxationFactorOmega';
  const showInvalidRing = isExplicitlyInvalid || !liveOmega.valid;

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && onCommitOmegaText !== undefined) {
      event.preventDefault();
      onCommitOmegaText(omegaText);
    }
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-border bg-muted/25 p-3.5',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label htmlFor={inputId} className="text-sm font-medium text-foreground">
            Factor de relajación (ω)
          </Label>
          {liveOmega.valid ? (
            <Badge
              variant={liveOmega.value === 1 ? 'secondary' : 'outline'}
              className={cn(
                liveOmega.value > 1 && 'border-[var(--color-pivot)]/50 text-foreground',
                liveOmega.value < 1 && 'border-[var(--color-modified)]/50 text-foreground'
              )}
            >
              {liveOmega.regimeLabel}
            </Badge>
          ) : (
            <Badge variant="destructive">Fuera de rango (0 &lt; ω &lt; 2)</Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Input
            id={inputId}
            type="text"
            inputMode="decimal"
            value={omegaText}
            disabled={disabled}
            aria-invalid={showInvalidRing}
            aria-describedby={isExplicitlyInvalid && errorElementId ? errorElementId : helpId}
            onChange={(event) => onOmegaTextChange(event.target.value)}
            onKeyDown={handleInputKeyDown}
            onBlur={() => {
              if (onCommitOmegaText !== undefined) {
                onCommitOmegaText(omegaText);
              }
            }}
            className="h-8 w-24 bg-background px-2 text-right text-sm font-medium tabular-nums"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Slider
          aria-label="Factor de relajación ω en centésimas (1 a 199)"
          min={MINIMUM_OMEGA_SLIDER_TICK}
          max={MAXIMUM_OMEGA_SLIDER_TICK}
          step={1}
          value={[sliderTick]}
          disabled={disabled}
          onValueChange={(values) => {
            const nextTick = values[0];
            if (nextTick !== undefined) {
              onOmegaTextChange(sliderTickToOmegaText(nextTick));
            }
          }}
          onValueCommit={(values) => {
            const committedTick = values[0];
            if (committedTick !== undefined && onCommitOmegaText !== undefined) {
              onCommitOmegaText(sliderTickToOmegaText(committedTick));
            }
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
          <span>0,01 (sub-relajación)</span>
          <span className="font-medium text-foreground">
            Marca: {sliderTick} / 100
            {liveOmega.valid && liveOmega.isBetweenSliderMarks
              ? ' (valor exacto entre marcas)'
              : ''}
          </span>
          <span>1,99 (sobre-relajación)</span>
        </div>
      </div>

      <p id={helpId} className="text-xs text-muted-foreground">
        Intervalo abierto (0, 2). Use ω = 1 para Gauss–Seidel clásico; puede escribir valores
        exactos entre marcas del slider.
      </p>
    </div>
  );
}
