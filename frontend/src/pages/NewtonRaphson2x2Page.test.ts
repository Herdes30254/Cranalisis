import { describe, expect, it } from 'vitest';
import { compileNewtonSystem } from '@cranalisis/backend/expr/compileSystem';
import { solveCompiledNewtonSystem } from '@cranalisis/backend/methods/newtonRaphson2x2';
import { computeVectorDifferenceInfinityNorm } from '@cranalisis/backend/numeric';
import { getNonlinearPresetById, NONLINEAR_PRESETS } from '@cranalisis/backend/presets/nonlinearPresets';
import {
  buildEquationPairKey,
  buildNewtonDraftFromPreset,
  extractNewtonAcceptedSteps,
  parseNewtonScalarDraftInputs,
  projectNewtonPresentationRows,
} from './NewtonRaphson2x2Page';

describe('NewtonRaphson2x2Page workflow helpers', () => {
  it('compiles once per equation pair, projects k=0 seed plus updates, and satisfies §6 oracle on all 5 presets', () => {
    for (const preset of NONLINEAR_PRESETS) {
      const draft = buildNewtonDraftFromPreset(preset);
      const scalars = parseNewtonScalarDraftInputs(draft);
      expect(scalars.ok).toBe(true);
      if (!scalars.ok) {
        continue;
      }

      const compiled = compileNewtonSystem(draft.equationOneText, draft.equationTwoText);
      expect(compiled.ok).toBe(true);
      if (!compiled.ok) {
        continue;
      }

      const result = solveCompiledNewtonSystem(compiled.value, scalars.value.initialPoint, {
        stoppingErrorTolerance: scalars.value.stoppingErrorTolerance,
        maximumIterationCount: scalars.value.maximumIterationCount,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) {
        continue;
      }

      const acceptedSteps = extractNewtonAcceptedSteps(result);
      const rows = projectNewtonPresentationRows(scalars.value.initialPoint, acceptedSteps);
      expect(rows[0]).toEqual({
        iterationIndex: 0,
        coordinates: preset.initialPoint,
        stepErrorInfinityNorm: null,
      });
      expect(rows).toHaveLength((preset.expectedRuns[0]?.expectedIterationCount ?? 0) + 1);
      expect(
        computeVectorDifferenceInfinityNorm(result.value.rootPoint, preset.referenceSolution)
      ).toBeLessThanOrEqual(10 * preset.stoppingErrorTolerance);
    }
  });

  it('builds stable equation pair keys and handles domain-error and exact-root zero-error flows', () => {
    const logPreset = getNonlinearPresetById('nr-logaritmico');
    const pairKey = buildEquationPairKey(logPreset.equationOneText, logPreset.equationTwoText);
    expect(pairKey).toBe(
      buildEquationPairKey(`  ${logPreset.equationOneText} `, ` ${logPreset.equationTwoText}  `)
    );

    // Domain error on seed (-1, 1) yields zero accepted updates
    const compiledLn = compileNewtonSystem('ln(x)', 'y - 1');
    expect(compiledLn.ok).toBe(true);
    if (compiledLn.ok) {
      const domainFailure = solveCompiledNewtonSystem(compiledLn.value, [-1, 1], {
        stoppingErrorTolerance: 1e-6,
        maximumIterationCount: 100,
      });
      expect(domainFailure.ok).toBe(false);
      if (!domainFailure.ok) {
        expect(domainFailure.error).toEqual({
          code: 'DOMAIN_ERROR',
          iterationIndex: 1,
          point: [-1, 1],
        });
        expect(
          projectNewtonPresentationRows([-1, 1], extractNewtonAcceptedSteps(domainFailure))
        ).toHaveLength(1);
      }
    }

    // Exact root start on nr-polinomico yields zero step error
    const polyCompiled = compileNewtonSystem('x^2 + x*y - 10', 'y + 3*x*y^2 - 57');
    expect(polyCompiled.ok).toBe(true);
    if (polyCompiled.ok) {
      const zeroErr = solveCompiledNewtonSystem(polyCompiled.value, [2, 3], {
        stoppingErrorTolerance: 1e-8,
        maximumIterationCount: 100,
      });
      expect(zeroErr.ok).toBe(true);
      if (zeroErr.ok) {
        expect(zeroErr.value.iterations[0]?.stepErrorInfinityNorm).toBe(0);
      }
    }
  });
});
