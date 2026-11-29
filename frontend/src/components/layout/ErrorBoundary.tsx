import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

export interface ErrorBoundaryProps {
  routeTitle: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryCount: number;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    retryCount: 0,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'Error inesperado al renderizar la vista.',
    };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[Cranalisis] Excepción controlada en vista:', error, errorInfo);
  }

  private readonly handleRetry = () => {
    this.setState((previousState) => ({
      hasError: false,
      errorMessage: '',
      retryCount: previousState.retryCount + 1,
    }));
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <Card className="gap-4 border-border py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-base tracking-tight">Recuperación de vista</CardTitle>
            <CardDescription>
              La barra superior y la navegación lateral continúan activas.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-5">
            <Alert variant="destructive" className="border-destructive/40">
              <AlertCircle />
              <AlertTitle className="line-clamp-none">
                No se pudo mostrar «{this.props.routeTitle}»
              </AlertTitle>
              <AlertDescription className="flex flex-col gap-1.5">
                <p>Ocurrió una excepción de renderizado al construir esta vista.</p>
                <p className="font-mono text-xs text-muted-foreground">
                  {this.state.errorMessage}
                </p>
              </AlertDescription>
            </Alert>
          </CardContent>
          <Separator />
          <CardFooter className="px-5">
            <Button type="button" variant="outline" size="sm" onClick={this.handleRetry}>
              <RotateCcw data-icon="inline-start" />
              Reintentar
            </Button>
          </CardFooter>
        </Card>
      );
    }

    return <div key={this.state.retryCount}>{this.props.children}</div>;
  }
}
