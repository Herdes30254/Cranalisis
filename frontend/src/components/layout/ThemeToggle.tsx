import { Moon, Sun } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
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
        <div className="flex h-8 items-center gap-2 rounded-md border border-border bg-card px-2.5 shadow-xs">
          <Sun
            aria-hidden="true"
            className={cn(
              'size-4 transition-colors',
              isDarkTheme ? 'text-muted-foreground' : 'text-foreground'
            )}
          />
          <Switch
            id="theme-mode-switch"
            checked={isDarkTheme}
            onCheckedChange={onToggleTheme}
            aria-label={toggleLabel}
          />
          <Moon
            aria-hidden="true"
            className={cn(
              'size-4 transition-colors',
              isDarkTheme ? 'text-foreground' : 'text-muted-foreground'
            )}
          />
        </div>
      </TooltipTrigger>
      <TooltipContent side="bottom">{toggleLabel}</TooltipContent>
    </Tooltip>
  );
}
