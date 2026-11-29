import { useCallback, useEffect, useState } from 'react';

export const DEFAULT_AUTOPLAY_INTERVAL_MS = 900;

export interface UseStepperOptions {
  stepCount: number;
  executionKey: string | number;
  autoPlayIntervalMs?: number;
}

export interface UseStepperResult {
  activeStepIndex: number;
  stepCount: number;
  isPlaying: boolean;
  prefersReducedMotion: boolean;
  canStepBackward: boolean;
  canStepForward: boolean;
  setActiveStepIndex: (nextIndex: number) => void;
  goToFirstStep: () => void;
  goToPreviousStep: () => void;
  goToNextStep: () => void;
  goToLastStep: () => void;
  toggleAutoPlay: () => void;
  stopAutoPlay: () => void;
}

export function clampStepIndex(index: number, stepCount: number): number {
  if (stepCount <= 0) {
    return 0;
  }
  const integerIndex = Math.trunc(index);
  if (integerIndex < 0) {
    return 0;
  }
  if (integerIndex >= stepCount) {
    return stepCount - 1;
  }
  return integerIndex;
}

function readReducedMotionPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useStepper({
  stepCount,
  executionKey,
  autoPlayIntervalMs = DEFAULT_AUTOPLAY_INTERVAL_MS,
}: UseStepperOptions): UseStepperResult {
  const [activeStepIndex, setActiveStepIndexState] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    readReducedMotionPreference()
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionPreferenceChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
      if (event.matches) {
        setIsPlaying(false);
      }
    };

    setPrefersReducedMotion(mediaQueryList.matches);
    mediaQueryList.addEventListener('change', handleMotionPreferenceChange);
    return () => {
      mediaQueryList.removeEventListener('change', handleMotionPreferenceChange);
    };
  }, []);

  // Reset active step and stop autoplay whenever a new execution starts.
  useEffect(() => {
    setActiveStepIndexState(0);
    setIsPlaying(false);
  }, [executionKey]);

  // Clamp active step when stepCount changes without changing executionKey.
  useEffect(() => {
    setActiveStepIndexState((currentIndex) => clampStepIndex(currentIndex, stepCount));
    if (stepCount <= 1) {
      setIsPlaying(false);
    }
  }, [stepCount]);

  // Drive autoplay interval; clean up on finish, pause, execution change, or unmount.
  useEffect(() => {
    if (!isPlaying || prefersReducedMotion || stepCount <= 1) {
      return;
    }

    const timerId = window.setInterval(() => {
      setActiveStepIndexState((currentIndex) => {
        if (currentIndex >= stepCount - 1) {
          setIsPlaying(false);
          return stepCount - 1;
        }
        const nextIndex = currentIndex + 1;
        if (nextIndex >= stepCount - 1) {
          setIsPlaying(false);
        }
        return nextIndex;
      });
    }, autoPlayIntervalMs);

    return () => {
      window.clearInterval(timerId);
    };
  }, [isPlaying, prefersReducedMotion, stepCount, autoPlayIntervalMs]);

  const stopAutoPlay = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const setActiveStepIndex = useCallback(
    (nextIndex: number) => {
      setIsPlaying(false);
      setActiveStepIndexState(clampStepIndex(nextIndex, stepCount));
    },
    [stepCount]
  );

  const goToFirstStep = useCallback(() => {
    setIsPlaying(false);
    setActiveStepIndexState(0);
  }, []);

  const goToPreviousStep = useCallback(() => {
    setIsPlaying(false);
    setActiveStepIndexState((currentIndex) => clampStepIndex(currentIndex - 1, stepCount));
  }, [stepCount]);

  const goToNextStep = useCallback(() => {
    setIsPlaying(false);
    setActiveStepIndexState((currentIndex) => clampStepIndex(currentIndex + 1, stepCount));
  }, [stepCount]);

  const goToLastStep = useCallback(() => {
    setIsPlaying(false);
    setActiveStepIndexState(clampStepIndex(stepCount - 1, stepCount));
  }, [stepCount]);

  const toggleAutoPlay = useCallback(() => {
    if (prefersReducedMotion || stepCount <= 1) {
      setIsPlaying(false);
      return;
    }
    setIsPlaying((currentlyPlaying) => {
      if (currentlyPlaying) {
        return false;
      }
      // If already at the final step, restart from step 0 before playing.
      setActiveStepIndexState((currentIndex) =>
        currentIndex >= stepCount - 1 ? 0 : currentIndex
      );
      return true;
    });
  }, [prefersReducedMotion, stepCount]);

  const clampedIndex = clampStepIndex(activeStepIndex, stepCount);

  return {
    activeStepIndex: clampedIndex,
    stepCount,
    isPlaying: isPlaying && !prefersReducedMotion && stepCount > 1,
    prefersReducedMotion,
    canStepBackward: stepCount > 1 && clampedIndex > 0,
    canStepForward: stepCount > 1 && clampedIndex < stepCount - 1,
    setActiveStepIndex,
    goToFirstStep,
    goToPreviousStep,
    goToNextStep,
    goToLastStep,
    toggleAutoPlay,
    stopAutoPlay,
  };
}
