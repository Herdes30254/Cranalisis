import { all, create, type MathJsInstance } from 'mathjs';

if (all === undefined) {
  throw new Error('mathjs "all" factory map is unavailable.');
}

/**
 * Isolated mathjs instance with predictable real-number semantics:
 * out-of-domain real operations (e.g. sqrt(-1), log(-1)) yield NaN instead of Complex.
 */
export const isolatedMath: MathJsInstance = create(all, { predictable: true });
