import { Menu } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  MAXIMUM_DECIMAL_DIGITS,
  MINIMUM_DECIMAL_DIGITS,
} from '@/format/formatNumber';
import { ThemeToggle } from './ThemeToggle';

const DECIMAL_DIGIT_OPTIONS = Array.from(
  { length: MAXIMUM_DECIMAL_DIGITS - MINIMUM_DECIMAL_DIGITS + 1 },
  (_, offset) => MINIMUM_DECIMAL_DIGITS + offset
);

export interface HeaderProps {
  routeTitle: string;
  routeCategory: 'S.L' | 'N.L';
  routeSubtitle: string;
  decimalDigits: number;
  onDecimalDigitsChange: (nextDecimalDigits: number) => void;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  isMobileMenuOpen: boolean;
  onOpenMobileMenu: () => void;
}

export function Header({
  routeTitle,
  routeCategory,
  routeSubtitle,
  decimalDigits,
  onDecimalDigitsChange,
  isDarkTheme,
  onToggleTheme,
  isMobileMenuOpen,
  onOpenMobileMenu,
}: HeaderProps) {
  const categoryDescription =
    routeCategory === 'S.L' ? 'Sistemas lineales' : 'Sistemas no lineales';

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-xs lg:px-6">
      <div className="mx-auto flex min-h-10 w-full max-w-[1440px] flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="lg:hidden"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menú de navegación"
            aria-expanded={isMobileMenuOpen}
          >
            <Menu />
          </Button>

          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-semibold tracking-tight text-foreground lg:text-xl">
                {routeTitle}
              </h1>
              <Badge variant="secondary" title={categoryDescription}>
                {routeCategory}
              </Badge>
            </div>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">
              {routeSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Label
              htmlFor="global-decimal-digits-select"
              className="text-xs text-muted-foreground"
            >
              Decimales
            </Label>
            <Select
              value={String(decimalDigits)}
              onValueChange={(nextValue) => {
                const parsed = Number.parseInt(nextValue, 10);
                if (Number.isInteger(parsed)) {
                  onDecimalDigitsChange(parsed);
                }
              }}
            >
              <SelectTrigger
                id="global-decimal-digits-select"
                size="sm"
                className="w-24 tabular-nums"
                aria-label="Cantidad de decimales mostrados"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                <SelectGroup>
                  {DECIMAL_DIGIT_OPTIONS.map((digitCount) => (
                    <SelectItem
                      key={digitCount}
                      value={String(digitCount)}
                      className="tabular-nums"
                    >
                      {digitCount} dec.
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <Separator orientation="vertical" className="hidden h-5 sm:block" />

          <ThemeToggle isDarkTheme={isDarkTheme} onToggleTheme={onToggleTheme} />
        </div>
      </div>
    </header>
  );
}
