import { Menu } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from './ThemeToggle';

export interface HeaderProps {
  routeTitle: string;
  routeCategory: 'S.L' | 'N.L';
  routeSubtitle: string;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  isMobileMenuOpen: boolean;
  onOpenMobileMenu: () => void;
}

export function Header({
  routeTitle,
  routeCategory,
  routeSubtitle,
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
          <ThemeToggle isDarkTheme={isDarkTheme} onToggleTheme={onToggleTheme} />
        </div>
      </div>
    </header>
  );
}
