import {
  ChevronRight,
  GitCompareArrows,
  Grid3x3,
  IterationCcw,
  Sigma,
  SlidersHorizontal,
  Spline,
  X,
} from 'lucide-react';
import type { AppRoute } from '@cranalisis/backend/types';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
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
    route: '#/comparar',
    title: 'Comparar métodos',
    shortLabel: 'Comparar métodos',
    subtitle: 'Comparativa Jacobi, Gauss–Seidel y SOR con barrido de ω',
    category: 'S.L',
  },
  {
    route: '#/newton',
    title: 'Newton–Raphson 2×2',
    shortLabel: 'Newton–Raphson 2×2',
    subtitle: 'Sistemas no lineales con Jacobiana simbólica y curvas implícitas',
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
    case '#/comparar':
      return GitCompareArrows;
    case '#/newton':
      return Spline;
  }
}

export interface SidebarProps {
  activeRoute: AppRoute;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarNavList({
  activeRoute,
  onNavigate,
}: {
  activeRoute: AppRoute;
  onNavigate?: () => void;
}) {
  const linearRoutes = APP_ROUTE_METADATA.filter((item) => item.category === 'S.L');
  const nonlinearRoutes = APP_ROUTE_METADATA.filter((item) => item.category === 'N.L');

  const renderGroup = (
    groupLabel: string,
    groupCaption: string,
    items: readonly AppRouteMetadata[]
  ) => (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 px-3 py-1">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground">
          {groupLabel}
        </span>
        <span className="truncate text-xs text-muted-foreground">{groupCaption}</span>
      </div>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const isActive = item.route === activeRoute;
          const IconComponent = getRouteIcon(item.route);
          return (
            <li key={item.route}>
              <a
                href={item.route}
                onClick={onNavigate}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive
                    ? 'bg-accent font-semibold text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-primary"
                  />
                ) : null}
                <span className="flex min-w-0 items-center gap-2.5">
                  <IconComponent
                    aria-hidden="true"
                    className={cn(
                      'size-4 shrink-0',
                      isActive
                        ? 'text-primary'
                        : 'text-muted-foreground group-hover:text-foreground'
                    )}
                  />
                  <span className="truncate">{item.shortLabel}</span>
                </span>
                {isActive ? (
                  <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <ScrollArea className="flex-1">
      <nav aria-label="Métodos numéricos" className="flex flex-col gap-4 px-3 py-4">
        {renderGroup('S.L', 'Sistemas Lineales', linearRoutes)}
        <Separator />
        {renderGroup('N.L', 'Sistemas No Lineales', nonlinearRoutes)}
      </nav>
    </ScrollArea>
  );
}

function SidebarBrandLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <a
      href="#/lu"
      onClick={onNavigate}
      className="flex min-w-0 items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <Sigma aria-hidden="true" className="size-4" />
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold tracking-tight text-foreground">
          Cranalisis
        </span>
        <span className="truncate text-xs text-muted-foreground">Métodos Numéricos</span>
      </div>
    </a>
  );
}

export function Sidebar({ activeRoute, isMobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-card">
        <div className="flex h-16 items-center px-4">
          <SidebarBrandLink />
        </div>
        <Separator />
        <SidebarNavList activeRoute={activeRoute} />
        <Separator />
        <div className="px-4 py-3 text-xs text-muted-foreground">Ejecución 100 % local</div>
      </aside>

      <Sheet
        open={isMobileOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            onCloseMobile();
          }
        }}
      >
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-72 gap-0 bg-card p-0 sm:max-w-72 lg:hidden"
        >
          <SheetHeader className="flex h-16 flex-row items-center justify-between gap-2 px-4 py-0">
            <SheetTitle className="sr-only">Navegación de métodos</SheetTitle>
            <SheetDescription className="sr-only">
              Seleccione un método numérico lineal o no lineal.
            </SheetDescription>
            <SidebarBrandLink onNavigate={onCloseMobile} />
            <SheetClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Cerrar menú de navegación"
              >
                <X />
              </Button>
            </SheetClose>
          </SheetHeader>
          <Separator />
          <SidebarNavList activeRoute={activeRoute} onNavigate={onCloseMobile} />
          <Separator />
          <div className="px-4 py-3 text-xs text-muted-foreground">Ejecución 100 % local</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
