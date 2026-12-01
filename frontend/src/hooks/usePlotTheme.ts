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
  backgroundHex: '#f3f2fb',
  cardHex: '#ffffff',
  foregroundHex: '#16143a',
  mutedHex: '#eceaf8',
  mutedForegroundHex: '#625f8a',
  borderHex: '#cfcbe8',
  primaryHex: '#6b4dff',
  pivotHex: '#d98a00',
  modifiedHex: '#d98a00',
  warningHex: '#d98a00',
  convergedHex: '#0e9f77',
  errorHex: '#d6336c',
  onHighlightHex: '#ffffff',
};

export const DARK_PLOT_THEME_FALLBACK: PlotThemeTokens = {
  backgroundHex: '#070a16',
  cardHex: '#111630',
  foregroundHex: '#eceeff',
  mutedHex: '#1a2040',
  mutedForegroundHex: '#9399c7',
  borderHex: '#3d4570',
  primaryHex: '#9a85ff',
  pivotHex: '#ffb938',
  modifiedHex: '#ffb938',
  warningHex: '#ffb938',
  convergedHex: '#4be3b4',
  errorHex: '#ff7aa8',
  onHighlightHex: '#070a16',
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
