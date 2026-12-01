import { ThemeToggle } from './ThemeToggle';

export interface HeaderProps {
  routeTitle: string;
  routeCategory: 'S.L' | 'N.L';
  routeSubtitle: string;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
}

export function Header({
  routeTitle,
  routeCategory,
  routeSubtitle,
  isDarkTheme,
  onToggleTheme,
}: HeaderProps) {
  const categoryDescription =
    routeCategory === 'S.L' ? 'Sistemas lineales' : 'Sistemas no lineales';

  return (
    <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 pt-6 pb-5 lg:px-11 lg:pt-[26px] lg:pb-[22px]">
      <div className="min-w-0">
        <h1 className="text-[clamp(1.625rem,3.4vw,2.375rem)] leading-[1.1] font-bold tracking-[-0.03em] text-foreground">
          {routeTitle}
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground" title={categoryDescription}>
          {routeSubtitle}
        </p>
      </div>

      <ThemeToggle isDarkTheme={isDarkTheme} onToggleTheme={onToggleTheme} />
    </header>
  );
}
