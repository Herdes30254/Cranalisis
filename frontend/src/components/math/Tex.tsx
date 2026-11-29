import { useMemo } from 'react';
import katex from 'katex';
import { cn } from '@/lib/utils';

export interface TexProps {
  latex: string;
  block?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Tex({ latex, block = false, className, ariaLabel }: TexProps) {
  const renderedHtml = useMemo(
    () =>
      katex.renderToString(latex, {
        displayMode: block,
        throwOnError: false,
        strict: 'ignore',
      }),
    [latex, block]
  );

  if (block) {
    return (
      <div
        role={ariaLabel !== undefined ? 'math' : undefined}
        aria-label={ariaLabel}
        className={cn('overflow-x-auto py-1 tabular-nums', className)}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  return (
    <span
      role={ariaLabel !== undefined ? 'math' : undefined}
      aria-label={ariaLabel}
      className={cn('inline-block align-middle tabular-nums', className)}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
}
