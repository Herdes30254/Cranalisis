import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import type { MethodError } from '@cranalisis/backend/types';
import { formatMethodError } from '@/format/formatErrors';
import { DEFAULT_DECIMAL_DIGITS } from '@/format/formatNumber';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export interface MethodErrorAlertProps {
  id?: string;
  error: MethodError;
  decimalDigits?: number;
  action?: ReactNode;
  className?: string;
}

export function MethodErrorAlert({
  id,
  error,
  decimalDigits = DEFAULT_DECIMAL_DIGITS,
  action,
  className,
}: MethodErrorAlertProps) {
  const formatted = formatMethodError(error, decimalDigits);

  return (
    <Alert id={id} variant="destructive" className={cn('border-destructive/40', className)}>
      <AlertCircle />
      <AlertTitle className="line-clamp-none">{formatted.title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <p>{formatted.message}</p>
        {formatted.suggestion !== undefined ? (
          <p className="text-xs text-muted-foreground">{formatted.suggestion}</p>
        ) : null}
        {action !== undefined ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">{action}</div>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
