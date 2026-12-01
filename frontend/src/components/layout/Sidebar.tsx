import { Grid3x3, IterationCcw, Sigma, SlidersHorizontal, Spline } from 'lucide-react';
import type { AppRoute } from '@cranalisis/backend/types';
import { cn } from '@/lib/utils';

export interface AppRouteMetadata {
  route: AppRoute;
  title: string;
  shortLabel: string;
  subtitle: string;
  category: 'S.L' | 'N.L';
}

export const APP_ROUTE_METADATA: readonly [AppRouteMetadata, ...AppRouteMetadata[]] = [
  {
    route: '#/lu',
    title: 'Factorización LU',
    shortLabel: 'Factorización LU',
    subtitle: 'Método directo por eliminación de Doolittle con pivoteo parcial opcional',
    category: 'S.L',
  },
  {
    route: '#/jacobi',
    title: 'Método de Jacobi',
    shortLabel: 'Jacobi',
    subtitle: 'Método iterativo simultáneo con diagnóstico de dominancia diagonal',
    category: 'S.L',
  },
  {
    route: '#/gauss-seidel',
    title: 'Gauss–Seidel y SOR',
    shortLabel: 'Gauss–Seidel / SOR',
    subtitle: 'Actualización secuencial y relajación sucesiva con factor ω',
    category: 'S.L',
  },
  {
    route: '#/newton',
    title: 'Newton–Raphson 2×2',
    shortLabel: 'Newton–Raphson 2×2',
    subtitle: 'Sistemas no lineales con Jacobiana simbólica y error por iteración',
    category: 'N.L',
  },
];

export function getRouteIcon(route: AppRoute) {
  switch (route) {
    case '#/lu':
      return Grid3x3;
    case '#/jacobi':
      return IterationCcw;
    case '#/gauss-seidel':
      return SlidersHorizontal;
    case '#/newton':
      return Spline;
  }
}

export interface SidebarProps {
  activeRoute: AppRoute;
}

function SidebarNavList({
  activeRoute,
  compact = false,
}: {
  activeRoute: AppRoute;
  compact?: boolean;
}) {
  const linearRoutes = APP_ROUTE_METADATA.filter((item) => item.category === 'S.L');
  const nonlinearRoutes = APP_ROUTE_METADATA.filter((item) => item.category === 'N.L');

  const renderItems = (items: readonly AppRouteMetadata[]) =>
    items.map((item) => {
      const isActive = item.route === activeRoute;
      const IconComponent = getRouteIcon(item.route);
      return (
        <a
          key={item.route}
          href={item.route}
          title={item.shortLabel}
          aria-current={isActive ? 'page' : undefined}
          className={cn(
            'relative flex items-center gap-4 rounded-[13px] px-[13px] text-[13.5px] whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
            compact
              ? 'h-[52px] min-w-0 flex-1 flex-col justify-center gap-0.5 px-1 text-[10.5px]'
              : 'h-[46px]',
            isActive
              ? 'bg-[color-mix(in_srgb,var(--primary)_10%,transparent)] text-foreground'
              : 'text-muted-foreground hover:bg-[color-mix(in_srgb,var(--primary)_7%,transparent)] hover:text-foreground'
          )}
        >
          <IconComponent aria-hidden="true" className="size-5 shrink-0" />
          <span className={cn('truncate', compact && 'max-w-full')}>{item.shortLabel}</span>
          {isActive ? (
            <span
              aria-hidden="true"
              className={cn(
                'absolute size-[7px] rounded-full bg-primary shadow-[0_0_12px_var(--primary)]',
                compact ? 'bottom-0.5' : 'right-2.5'
              )}
            />
          ) : null}
        </a>
      );
    });

  if (compact) {
    return <>{renderItems(APP_ROUTE_METADATA)}</>;
  }

  return (
    <nav aria-label="Métodos numéricos" className="flex flex-col gap-1 px-0.5">
      <p className="mt-1 mb-1 px-2 text-[11px] text-muted-foreground">Sistemas lineales</p>
      {renderItems(linearRoutes)}
      <p className="mt-2.5 mb-1 px-2 text-[11px] text-muted-foreground">Sistemas no lineales</p>
      {renderItems(nonlinearRoutes)}
    </nav>
  );
}

function SidebarBrandLink() {
  return (
    <a
      href="#/lu"
      className="mb-2.5 flex h-12 items-center gap-3.5 rounded-[14px] px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="cr-logo grid size-11 shrink-0 place-items-center rounded-[14px] text-[22px] font-bold text-white">
        <Sigma aria-hidden="true" className="size-6" />
      </div>
      <div className="min-w-0">
        <span className="block truncate text-sm font-semibold tracking-tight text-foreground">
          Cranalisis
        </span>
        <span className="block truncate text-[11.5px] text-muted-foreground">Métodos numéricos</span>
      </div>
    </a>
  );
}

export function Sidebar({ activeRoute }: SidebarProps) {
  return (
    <>
      <aside className="cr-glass sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-1 border-r p-4 lg:flex">
        <SidebarBrandLink />
        <SidebarNavList activeRoute={activeRoute} />
      </aside>

      <nav
        aria-label="Métodos numéricos"
        className="cr-glass fixed inset-x-0 bottom-0 z-40 flex h-[calc(64px+env(safe-area-inset-bottom,0px))] items-stretch justify-around gap-1 border-t px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom,0px))] lg:hidden"
      >
        <SidebarNavList activeRoute={activeRoute} compact />
      </nav>
    </>
  );
}
