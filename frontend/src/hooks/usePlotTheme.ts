import { useLayoutEffect, useState } from 'react';
import type { ThemeMode } from './useTheme';

export interface PlotThemeTokens {
  backgroundHex: string;
  cardHex: string;
  foregroundHex: string;
  mutedHex: string;
  mutedForegroundHex: string;
  borderHex: string;
  primaryHex: string;
  pivotHex: string;
  modifiedHex: string;
  warningHex: string;
  convergedHex: string;
  errorHex: string;
  onHighlightHex: string;
}

export const LIGHT_PLOT_THEME_FALLBACK: PlotThemeTokens = {
  backgroundHex: '#ffffff',
  cardHex: '#ffffff',
  foregroundHex: '#0f172a',
  mutedHex: '#f1f5f9',
  mutedForegroundHex: '#475569',
  borderHex: '#cbd5e1',
  primaryHex: '#1d4ed8',
  pivotHex: '#1d4ed8',
  modifiedHex: '#92400e',
  warningHex: '#92400e',
  convergedHex: '#166534',
  errorHex: '#b91c1c',
  onHighlightHex: '#ffffff',
};

export const DARK_PLOT_THEME_FALLBACK: PlotThemeTokens = {
  backgroundHex: '#0f172a',
  cardHex: '#0f172a',
  foregroundHex: '#f8fafc',
  mutedHex: '#1e293b',
  mutedForegroundHex: '#cbd5e1',
  borderHex: '#475569',
  primaryHex: '#93c5fd',
  pivotHex: '#93c5fd',
  modifiedHex: '#fbbf24',
  warningHex: '#fbbf24',
  convergedHex: '#86efac',
  errorHex: '#fca5a5',
  onHighlightHex: '#0f172a',
};

function readCssToken(
  computedStyle: CSSStyleDeclaration,
  variableName: string,
  fallbackValue: string
): string {
  const rawValue = computedStyle.getPropertyValue(variableName).trim();
  return rawValue.length > 0 ? rawValue : fallbackValue;
}

export function readPlotThemeTokensFromDocument(theme: ThemeMode): PlotThemeTokens {
  const fallback = theme === 'dark' ? DARK_PLOT_THEME_FALLBACK : LIGHT_PLOT_THEME_FALLBACK;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }

  const computedStyle = window.getComputedStyle(document.documentElement);
  return {
    backgroundHex: readCssToken(computedStyle, '--background', fallback.backgroundHex),
    cardHex: readCssToken(computedStyle, '--card', fallback.cardHex),
    foregroundHex: readCssToken(computedStyle, '--foreground', fallback.foregroundHex),
    mutedHex: readCssToken(computedStyle, '--muted', fallback.mutedHex),
    mutedForegroundHex: readCssToken(
      computedStyle,
      '--muted-foreground',
      fallback.mutedForegroundHex
    ),
    borderHex: readCssToken(computedStyle, '--border', fallback.borderHex),
    primaryHex: readCssToken(computedStyle, '--primary', fallback.primaryHex),
    pivotHex: readCssToken(computedStyle, '--color-pivot', fallback.pivotHex),
    modifiedHex: readCssToken(computedStyle, '--color-modified', fallback.modifiedHex),
    warningHex: readCssToken(computedStyle, '--color-warning', fallback.warningHex),
    convergedHex: readCssToken(computedStyle, '--color-converged', fallback.convergedHex),
    errorHex: readCssToken(computedStyle, '--color-error', fallback.errorHex),
    onHighlightHex: readCssToken(computedStyle, '--color-on-highlight', fallback.onHighlightHex),
  };
}

export function usePlotTheme(theme: ThemeMode): PlotThemeTokens {
  const [tokens, setTokens] = useState<PlotThemeTokens>(() =>
    readPlotThemeTokensFromDocument(theme)
  );

  useLayoutEffect(() => {
    setTokens(readPlotThemeTokensFromDocument(theme));
  }, [theme]);

  return tokens;
}
