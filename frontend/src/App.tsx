import { useEffect, useMemo, useState } from 'react';
import type { AppRoute } from '@cranalisis/backend/types';
import { DEFAULT_DECIMAL_DIGITS, normalizeDecimalDigits } from '@/format/formatNumber';
import { ErrorBoundary } from '@/components/layout/ErrorBoundary';
import { Header } from '@/components/layout/Header';
import {
  APP_ROUTE_METADATA,
  Sidebar,
  type AppRouteMetadata,
} from '@/components/layout/Sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { usePlotTheme } from '@/hooks/usePlotTheme';
import { useTheme } from '@/hooks/useTheme';
import { ComparisonPage } from '@/pages/ComparisonPage';
import { GaussSeidelSorPage } from '@/pages/GaussSeidelSorPage';
import { JacobiPage } from '@/pages/JacobiPage';
import { LUPage } from '@/pages/LUPage';
import { NewtonRaphson2x2Page } from '@/pages/NewtonRaphson2x2Page';

export const DEFAULT_APP_ROUTE: AppRoute = '#/lu';

export interface ResolvedHashRoute {
  route: AppRoute;
  wasNormalized: boolean;
}

export function resolveRouteFromHash(rawHash: string): ResolvedHashRoute {
  const normalizedHash = rawHash.trim();
  const matchedMetadata = APP_ROUTE_METADATA.find((item) => item.route === normalizedHash);
  if (matchedMetadata !== undefined) {
    return { route: matchedMetadata.route, wasNormalized: false };
  }
  return { route: DEFAULT_APP_ROUTE, wasNormalized: true };
}

export function getRouteMetadata(route: AppRoute): AppRouteMetadata {
  const found = APP_ROUTE_METADATA.find((item) => item.route === route);
  if (found !== undefined) {
    return found;
  }
  return APP_ROUTE_METADATA[0];
}

export function App() {
  const { theme, isDarkTheme, toggleTheme } = useTheme();
  const plotTheme = usePlotTheme(theme);
  const [decimalDigits, setDecimalDigits] = useState<number>(DEFAULT_DECIMAL_DIGITS);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  const [activeRoute, setActiveRoute] = useState<AppRoute>(() => {
    const resolved = resolveRouteFromHash(window.location.hash);
    if (resolved.wasNormalized) {
      window.history.replaceState(null, '', resolved.route);
    }
    return resolved.route;
  });

  useEffect(() => {
    const handleHashChange = () => {
      const resolved = resolveRouteFromHash(window.location.hash);
      if (resolved.wasNormalized) {
        window.history.replaceState(null, '', resolved.route);
      }
      setActiveRoute(resolved.route);
      setIsMobileMenuOpen(false);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const activeRouteMeta = useMemo(() => getRouteMetadata(activeRoute), [activeRoute]);

  return (
    <TooltipProvider>
      <div className="flex min-h-screen bg-background text-foreground">
        <a
          href="#main-content"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById('main-content')?.focus();
          }}
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Saltar al contenido principal
        </a>

        <Sidebar
          activeRoute={activeRoute}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            routeTitle={activeRouteMeta.title}
            routeCategory={activeRouteMeta.category}
            routeSubtitle={activeRouteMeta.subtitle}
            decimalDigits={decimalDigits}
            onDecimalDigitsChange={(nextDigits) =>
              setDecimalDigits(normalizeDecimalDigits(nextDigits))
            }
            isDarkTheme={isDarkTheme}
            onToggleTheme={toggleTheme}
            isMobileMenuOpen={isMobileMenuOpen}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          />

          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 outline-none lg:px-6"
          >
            <ErrorBoundary key={activeRoute} routeTitle={activeRouteMeta.title}>
              {activeRoute === '#/lu' ? (
                <LUPage decimalDigits={decimalDigits} theme={theme} plotTheme={plotTheme} />
              ) : activeRoute === '#/jacobi' ? (
                <JacobiPage decimalDigits={decimalDigits} theme={theme} plotTheme={plotTheme} />
              ) : activeRoute === '#/gauss-seidel' ? (
                <GaussSeidelSorPage
                  decimalDigits={decimalDigits}
                  theme={theme}
                  plotTheme={plotTheme}
                />
              ) : activeRoute === '#/comparar' ? (
                <ComparisonPage decimalDigits={decimalDigits} plotTheme={plotTheme} />
              ) : (
                <NewtonRaphson2x2Page decimalDigits={decimalDigits} plotTheme={plotTheme} />
              )}
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
