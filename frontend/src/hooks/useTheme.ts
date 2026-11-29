import { useCallback, useLayoutEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'cranalisis-theme';

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  try {
    const storedValue = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (storedValue === 'light' || storedValue === 'dark') {
      return storedValue;
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }

  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

export interface UseThemeResult {
  theme: ThemeMode;
  isDarkTheme: boolean;
  setTheme: (nextTheme: ThemeMode) => void;
  toggleTheme: () => void;
}

export function useTheme(): UseThemeResult {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const initial = readInitialTheme();
    applyThemeToDocument(initial);
    return initial;
  });

  useLayoutEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage persistence errors in restricted contexts.
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    applyThemeToDocument(nextTheme);
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((previousTheme) => {
      const nextTheme: ThemeMode = previousTheme === 'dark' ? 'light' : 'dark';
      applyThemeToDocument(nextTheme);
      return nextTheme;
    });
  }, []);

  return {
    theme,
    isDarkTheme: theme === 'dark',
    setTheme,
    toggleTheme,
  };
}
