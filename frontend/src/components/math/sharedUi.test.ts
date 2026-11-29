import katex from 'katex';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_ROUTE, resolveRouteFromHash } from '@/App';
import { ErrorBoundary } from '@/components/layout/ErrorBoundary';
import { clampStepIndex } from '@/hooks/useStepper';
import { DARK_PLOT_THEME_FALLBACK, LIGHT_PLOT_THEME_FALLBACK } from '@/hooks/usePlotTheme';
import { parseAugmentedMatrixPaste } from './MatrixInput';
import { buildHighlightedMatrixLatex } from './MatrixTex';

describe('hash route normalization', () => {
  it('resolves all four canonical routes and normalizes empty, removed, or unknown hashes to #/lu', () => {
    for (const validHash of ['#/lu', '#/jacobi', '#/gauss-seidel', '#/newton']) {
      expect(resolveRouteFromHash(validHash)).toEqual({
        route: validHash,
        wasNormalized: false,
      });
    }

    expect(resolveRouteFromHash('')).toEqual({
      route: DEFAULT_APP_ROUTE,
      wasNormalized: true,
    });
    expect(resolveRouteFromHash('#/comparar')).toEqual({
      route: DEFAULT_APP_ROUTE,
      wasNormalized: true,
    });
    expect(resolveRouteFromHash('#/desconocida')).toEqual({
      route: DEFAULT_APP_ROUTE,
      wasNormalized: true,
    });
  });
});

describe('MatrixTex highlighted KaTeX generation', () => {
  it('keeps negative decimals in math mode inside colorbox in both light and dark themes', () => {
    const matrix = [
      [2, -3.5],
      [-4.25, 9],
    ];
    const highlights = [
      { rowIndex: 0, columnIndex: 0, kind: 'pivot' as const },
      { rowIndex: 1, columnIndex: 0, kind: 'modified' as const },
      { rowIndex: 1, columnIndex: 1, kind: 'converged' as const },
    ];

    const lightLatex = buildHighlightedMatrixLatex(
      matrix,
      2,
      highlights,
      LIGHT_PLOT_THEME_FALLBACK,
      'U'
    );
    const darkLatex = buildHighlightedMatrixLatex(
      matrix,
      2,
      highlights,
      DARK_PLOT_THEME_FALLBACK,
      'U'
    );

    expect(lightLatex).toContain(
      `\\colorbox{${LIGHT_PLOT_THEME_FALLBACK.modifiedHex}}{\\color{${LIGHT_PLOT_THEME_FALLBACK.onHighlightHex}}$-4{,}25$}`
    );
    expect(darkLatex).toContain(
      `\\colorbox{${DARK_PLOT_THEME_FALLBACK.modifiedHex}}{\\color{${DARK_PLOT_THEME_FALLBACK.onHighlightHex}}$-4{,}25$}`
    );

    expect(() =>
      katex.renderToString(lightLatex, { displayMode: true, throwOnError: true })
    ).not.toThrow();
    expect(() =>
      katex.renderToString(darkLatex, { displayMode: true, throwOnError: true })
    ).not.toThrow();
  });
});

describe('MatrixInput quick-paste parser', () => {
  it('parses rectangular pastes with Spanish decimal comma (semicolon/tab) and alternative separators', () => {
    const semicolonPaste = parseAugmentedMatrixPaste('2,5; -3,25; 1; 3\n-4; 9; 2; 4\n6; -12; -2; -2', 3);
    expect(semicolonPaste).toEqual({
      ok: true,
      matrixCells: [
        ['2,5', '-3,25', '1'],
        ['-4', '9', '2'],
        ['6', '-12', '-2'],
      ],
      rhsCells: ['3', '4', '-2'],
    });

    const tabPaste = parseAugmentedMatrixPaste('1,5\t2,5\t4\n-1\t1/3\t2', 2);
    expect(tabPaste).toEqual({
      ok: true,
      matrixCells: [
        ['1,5', '2,5'],
        ['-1', '1/3'],
      ],
      rhsCells: ['4', '2'],
    });

    const commaSeparatorPaste = parseAugmentedMatrixPaste('1.5, 2.5, 4\n-1, 0.5, 2', 2);
    expect(commaSeparatorPaste).toEqual({
      ok: true,
      matrixCells: [
        ['1.5', '2.5'],
        ['-1', '0.5'],
      ],
      rhsCells: ['4', '2'],
    });

    const spaceSeparatorPaste = parseAugmentedMatrixPaste('1 2 3\n4 5 6', 2);
    expect(spaceSeparatorPaste).toEqual({
      ok: true,
      matrixCells: [
        ['1', '2'],
        ['4', '5'],
      ],
      rhsCells: ['3', '6'],
    });
  });

  it('rejects irregular or invalid pastes with localized 1-based messages', () => {
    const wrongRows = parseAugmentedMatrixPaste('1 2 3\n4 5 6', 3);
    expect(wrongRows.ok).toBe(false);
    if (!wrongRows.ok) {
      expect(wrongRows.errorMessage).toContain('3 filas');
    }

    const jaggedRow = parseAugmentedMatrixPaste('1; 2; 3\n4; 5', 2);
    expect(jaggedRow.ok).toBe(false);
    if (!jaggedRow.ok) {
      expect(jaggedRow.errorMessage).toContain('Fila 2');
      expect(jaggedRow.errorMessage).toContain('3 columnas');
    }

    const badCell = parseAugmentedMatrixPaste('1; abc; 3\n4; 5; 6', 2);
    expect(badCell.ok).toBe(false);
    if (!badCell.ok) {
      expect(badCell.errorMessage).toContain('fila 1, columna 2');
    }
  });
});

describe('useStepper index clamping', () => {
  it('clamps out-of-range indices safely for empty, single, and multi-step sequences', () => {
    expect(clampStepIndex(3, 0)).toBe(0);
    expect(clampStepIndex(-2, 5)).toBe(0);
    expect(clampStepIndex(9, 5)).toBe(4);
    expect(clampStepIndex(2.9, 5)).toBe(2);
  });
});

describe('ErrorBoundary controlled render recovery', () => {
  it('captures a controlled render exception, logs expected diagnostic, renders recovery UI, and resets on retry', () => {
    const controlledError = new Error('Excepción de prueba deliberada en vista');
    const derivedState = ErrorBoundary.getDerivedStateFromError(controlledError);

    expect(derivedState).toEqual({
      hasError: true,
      errorMessage: 'Excepción de prueba deliberada en vista',
    });

    const childNode = createElement('section', null, 'Vista recuperada');
    const boundary = new ErrorBoundary({
      routeTitle: 'Factorización LU',
      children: childNode,
    });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      boundary.componentDidCatch(controlledError, { componentStack: '\n    at FaultyView' });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[Cranalisis] Excepción controlada en vista:',
        controlledError,
        { componentStack: '\n    at FaultyView' }
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }

    boundary.state = {
      hasError: derivedState.hasError ?? true,
      errorMessage: derivedState.errorMessage ?? '',
      retryCount: 0,
    };

    const fallbackHtml = renderToStaticMarkup(boundary.render() as ReactElement);
    expect(fallbackHtml).toContain('Recuperación de vista');
    expect(fallbackHtml).toContain('No se pudo mostrar «Factorización LU»');
    expect(fallbackHtml).toContain('Excepción de prueba deliberada en vista');
    expect(fallbackHtml).toContain('Reintentar');

    boundary.setState = ((updater: unknown) => {
      if (typeof updater === 'function') {
        const nextPartial = (
          updater as (prev: typeof boundary.state) => Partial<typeof boundary.state>
        )(boundary.state);
        boundary.state = { ...boundary.state, ...nextPartial };
      } else if (updater && typeof updater === 'object') {
        boundary.state = { ...boundary.state, ...(updater as Partial<typeof boundary.state>) };
      }
    }) as typeof boundary.setState;

    const retryMethod = (boundary as unknown as { handleRetry: () => void }).handleRetry;
    retryMethod();

    expect(boundary.state).toEqual({
      hasError: false,
      errorMessage: '',
      retryCount: 1,
    });

    const recoveredHtml = renderToStaticMarkup(boundary.render() as ReactElement);
    expect(recoveredHtml).toContain('Vista recuperada');
  });
});
