import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Combina clases condicionales de Tailwind CSS resolviendo conflictos de utilidades. */
export function cn(...classInputs: ClassValue[]): string {
  return twMerge(clsx(classInputs));
}
