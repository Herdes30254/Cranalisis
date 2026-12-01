import type { ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface PanelProps {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function Panel({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
}: PanelProps) {
  return (
    <Card className={cn('gap-4 py-5', className)}>
      <CardHeader className="px-5">
        <CardTitle className="text-base tracking-tight">{title}</CardTitle>
        {description !== undefined ? <CardDescription>{description}</CardDescription> : null}
        {action !== undefined ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className={cn('px-5', contentClassName)}>{children}</CardContent>
    </Card>
  );
}

export interface MethodWorkspaceLayoutProps {
  inputsColumn: ReactNode;
  resultsColumn: ReactNode;
  className?: string;
}

/** Responsive 1-column (<1024px) / ~38%-62% 2-column (>=1024px) workspace layout (context.md §5.1). */
export function MethodWorkspaceLayout({
  inputsColumn,
  resultsColumn,
  className,
}: MethodWorkspaceLayoutProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-[22px] lg:grid-cols-[minmax(330px,440px)_minmax(0,1fr)] lg:items-start',
        className
      )}
    >
      <section aria-label="Entradas y controles" className="flex min-w-0 flex-col gap-[18px] lg:sticky lg:top-4">
        {inputsColumn}
      </section>
      <section aria-label="Resultados y visualización" className="flex min-w-0 flex-col gap-4">
        {resultsColumn}
      </section>
    </div>
  );
}
