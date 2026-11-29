import type { KeyboardEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { UseStepperResult } from '@/hooks/useStepper';
import { cn } from '@/lib/utils';

export interface StepControlsProps {
  stepper: UseStepperResult;
  currentStepLabel?: string;
  ariaLabel?: string;
  className?: string;
}

export function StepControls({
  stepper,
  currentStepLabel,
  ariaLabel = 'Controles paso a paso',
  className,
}: StepControlsProps) {
  if (stepper.stepCount <= 0) {
    return null;
  }

  const isSingleStep = stepper.stepCount === 1;
  const maxIndex = Math.max(0, stepper.stepCount - 1);
  const autoPlayDisabled = isSingleStep || stepper.prefersReducedMotion;

  const handleToolbarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isSingleStep || event.defaultPrevented) {
      return;
    }
    // Let the Radix Slider handle arrow, Home, and End keys natively without double-stepping.
    if (event.target instanceof Element && event.target.closest('[data-slot="slider"]') !== null) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepper.goToPreviousStep();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepper.goToNextStep();
    } else if (event.key === 'Home') {
      event.preventDefault();
      stepper.goToFirstStep();
    } else if (event.key === 'End') {
      event.preventDefault();
      stepper.goToLastStep();
    }
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      onKeyDown={handleToolbarKeyDown}
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-3.5 shadow-sm',
        className
      )}
    >
      <div
        aria-live={stepper.isPlaying ? 'off' : 'polite'}
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="secondary" className="tabular-nums">
            Paso {stepper.activeStepIndex + 1} de {stepper.stepCount}
          </Badge>
          {currentStepLabel !== undefined ? (
            <span className="text-sm font-medium text-foreground">{currentStepLabel}</span>
          ) : null}
        </div>
        {stepper.prefersReducedMotion ? (
          <span className="text-xs text-muted-foreground">
            Autoplay desactivado (movimiento reducido)
          </span>
        ) : null}
      </div>

      <Separator />

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={stepper.goToFirstStep}
                disabled={!stepper.canStepBackward}
                aria-label="Primer paso"
              >
                <SkipBack />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Primer paso (Inicio)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={stepper.goToPreviousStep}
                disabled={!stepper.canStepBackward}
                aria-label="Paso anterior"
              >
                <ChevronLeft />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Paso anterior (←)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={stepper.goToNextStep}
                disabled={!stepper.canStepForward}
                aria-label="Paso siguiente"
              >
                <ChevronRight />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Paso siguiente (→)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={stepper.goToLastStep}
                disabled={!stepper.canStepForward}
                aria-label="Último paso"
              >
                <SkipForward />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Último paso (Fin)</TooltipContent>
          </Tooltip>
        </div>

        <div className="min-w-32 flex-1 px-1">
          <Slider
            aria-label="Seleccionar paso"
            min={0}
            max={isSingleStep ? 1 : maxIndex}
            step={1}
            value={[stepper.activeStepIndex]}
            disabled={isSingleStep}
            onValueChange={(values) => {
              const selected = values[0];
              if (selected !== undefined) {
                stepper.setActiveStepIndex(selected);
              }
            }}
          />
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={stepper.isPlaying ? 'default' : 'outline'}
              size="sm"
              onClick={stepper.toggleAutoPlay}
              disabled={autoPlayDisabled}
              aria-label={
                stepper.isPlaying
                  ? 'Pausar reproducción automática'
                  : 'Reproducir pasos automáticamente'
              }
            >
              {stepper.isPlaying ? (
                <>
                  <Pause data-icon="inline-start" />
                  Pausar
                </>
              ) : (
                <>
                  <Play data-icon="inline-start" />
                  Auto
                </>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {stepper.prefersReducedMotion
              ? 'Desactivado por preferencia de movimiento reducido'
              : stepper.isPlaying
                ? 'Pausar recorrido'
                : 'Reproducir pasos'}
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
