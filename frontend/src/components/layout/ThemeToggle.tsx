import { Moon, Sun } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface ThemeToggleProps {
  isDarkTheme: boolean;
  onToggleTheme: () => void;
}

export function ThemeToggle({ isDarkTheme, onToggleTheme }: ThemeToggleProps) {
  const toggleLabel = isDarkTheme ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={toggleLabel}
          className="relative h-10 w-[78px] shrink-0 rounded-full border border-[var(--line)] bg-[var(--panel)] backdrop-blur-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Sun
            aria-hidden="true"
            className="absolute top-[11px] left-3 size-[17px] text-foreground"
          />
          <Moon
            aria-hidden="true"
            className="absolute top-[11px] right-3 size-[17px] text-foreground"
          />
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-1 left-1 size-[30px] rounded-full bg-gradient-to-br from-primary to-[var(--accent-2)] transition-transform duration-500 ease-[var(--ease-out)]',
              isDarkTheme && 'translate-x-[38px]'
            )}
          />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{toggleLabel}</TooltipContent>
    </Tooltip>
  );
}
