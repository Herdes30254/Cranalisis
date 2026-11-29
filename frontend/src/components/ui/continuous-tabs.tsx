import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface ContinuousTabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface ContinuousTabsProps {
  tabs: readonly ContinuousTabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (nextId: string) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Adapted from Watermelon UI (`continuous-tabs`) to use Cranalisis semantic theme
 * tokens, WAI-ARIA tablist keyboard navigation (Arrow/Home/End + roving tabIndex),
 * and isolated `layoutId`.
 */
export function ContinuousTabs({
  tabs,
  value,
  defaultValue,
  onValueChange,
  ariaLabel = 'Secciones',
  className,
}: ContinuousTabsProps) {
  const layoutGroupId = useId();
  const tabButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(
    defaultValue ?? tabs[0]?.id ?? ''
  );
  const activeTabId = value ?? uncontrolledValue;

  const handleSelect = (tabId: string) => {
    if (value === undefined) {
      setUncontrolledValue(tabId);
    }
    onValueChange?.(tabId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const enabledIndices = tabs
      .map((tab, index) => (tab.disabled ? -1 : index))
      .filter((index) => index >= 0);
    if (enabledIndices.length <= 1) {
      return;
    }

    const currentPos = enabledIndices.indexOf(currentIndex);
    if (currentPos < 0) {
      return;
    }

    let nextIndex: number | undefined;
    if (event.key === 'ArrowRight') {
      nextIndex = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (event.key === 'ArrowLeft') {
      nextIndex = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (event.key === 'Home') {
      nextIndex = enabledIndices[0];
    } else if (event.key === 'End') {
      nextIndex = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIndex === undefined) {
      return;
    }
    const nextTab = tabs[nextIndex];
    if (nextTab === undefined) {
      return;
    }

    event.preventDefault();
    handleSelect(nextTab.id);
    tabButtonRefs.current[nextIndex]?.focus();
  };

  return (
    <LayoutGroup id={layoutGroupId}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={cn(
          'relative inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-muted p-1',
          className
        )}
      >
        {tabs.map((tab, index) => {
          const isActive = activeTabId === tab.id;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabButtonRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              disabled={tab.disabled}
              onClick={() => handleSelect(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'relative inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
                isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {isActive ? (
                <motion.span
                  layoutId={`active-pill-${layoutGroupId}`}
                  transition={{
                    type: 'spring',
                    stiffness: 420,
                    damping: 34,
                    mass: 0.85,
                  }}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md border border-border/70 bg-card shadow-xs"
                />
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {tab.icon}
                <span>{tab.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
