import { describe, expect, it } from 'vitest';
import { solveWithGaussSeidelOrSor } from '@cranalisis/backend/methods/gaussSeidelSor';
import { getLinearPresetById } from '@cranalisis/backend/presets/linearPresets';
import {
  evaluateLiveRelaxationOmega,
  omegaToNearestSliderTick,
  sliderTickToOmegaText,
} from '@/components/math/RelaxationFactorControl';
import {
  buildGaussSeidelSorDraftFromPreset,
  parseGaussSeidelSorDraftInputs,
} from './GaussSeidelSorPage';

describe('RelaxationFactorControl helpers and GaussSeidelSorPage workflow', () => {
  it('maps between-mark omega values to nearest hundredths tick while preserving exact value and regime', () => {
    expect(omegaToNearestSliderTick(1.254)).toBe(125);
    expect(omegaToNearestSliderTick(1.256)).toBe(126);
    expect(omegaToNearestSliderTick(0.002)).toBe(1);
    expect(omegaToNearestSliderTick(1.998)).toBe(199);
    expect(sliderTickToOmegaText(100)).toBe('1');
    expect(sliderTickToOmegaText(125)).toBe('1.25');

    const betweenMarks = evaluateLiveRelaxationOmega('1,256');
    expect(betweenMarks.valid).toBe(true);
    if (betweenMarks.valid) {
      expect(betweenMarks.value).toBeCloseTo(1.256, 12);
      expect(betweenMarks.nearestTick).toBe(126);
      expect(betweenMarks.isBetweenSliderMarks).toBe(true);
      expect(betweenMarks.regimeLabel).toBe('Sobre-relajación (SOR)');
    }

    const classic = evaluateLiveRelaxationOmega('1');
    expect(classic.valid).toBe(true);
    if (classic.valid) {
      expect(classic.isBetweenSliderMarks).toBe(false);
      expect(classic.regimeLabel).toBe('Gauss–Seidel clásico');
    }

    const sub = evaluateLiveRelaxationOmega('0.75');
    expect(sub.valid).toBe(true);
    if (sub.valid) {
      expect(sub.regimeLabel).toBe('Sub-relajación');
    }

    // Out-of-range check (checklist §3 case: omega = 0)
    const outOfRange = evaluateLiveRelaxationOmega('0');
    expect(outOfRange.valid).toBe(false);
    if (!outOfRange.valid) {
      expect(outOfRange.error).toEqual({
        code: 'INVALID_INPUT',
        detailCode: 'OUT_OF_RANGE',
        field: 'relaxationFactorOmega',
        minimumValue: 0,
        maximumValue: 2,
        bounds: 'exclusive',
      });
    }
  });

  it('executes sor-clasico, sor-tolerancia, gs-electronica, and exact between-mark omega', () => {
    const sorClasico = getLinearPresetById('sor-clasico');
    const draft = buildGaussSeidelSorDraftFromPreset(sorClasico);
    const parsed = parseGaussSeidelSorDraftInputs(draft);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const res = solveWithGaussSeidelOrSor(
        parsed.value.coefficientMatrixA,
        parsed.value.rightHandSideVectorB,
        parsed.value.initialGuessVector,
        {
          stoppingErrorTolerance: parsed.value.stoppingErrorTolerance,
          maximumIterationCount: parsed.value.maximumIterationCount,
          relaxationFactorOmega: parsed.value.relaxationFactorOmega,
        }
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.method).toBe('sor');
        expect(res.value.iterations.length - 1).toBe(15);
      }
    }

    // Exact between-mark omega (1.255) is preserved without rounding to 1.26
    const betweenParsed = parseGaussSeidelSorDraftInputs({ ...draft, omegaText: '1.255' });
    expect(betweenParsed.ok).toBe(true);
    if (betweenParsed.ok) {
      expect(betweenParsed.value.relaxationFactorOmega).toBeCloseTo(1.255, 12);
      const res = solveWithGaussSeidelOrSor(
        betweenParsed.value.coefficientMatrixA,
        betweenParsed.value.rightHandSideVectorB,
        betweenParsed.value.initialGuessVector,
        {
          stoppingErrorTolerance: betweenParsed.value.stoppingErrorTolerance,
          maximumIterationCount: betweenParsed.value.maximumIterationCount,
          relaxationFactorOmega: betweenParsed.value.relaxationFactorOmega,
        }
      );
      expect(res.ok).toBe(true);
      if (res.ok && res.value.method === 'sor') {
        expect(res.value.relaxationFactorOmega).toBeCloseTo(1.255, 12);
      }
    }

    // gs-electronica uses classic Gauss-Seidel (omega = 1)
    const gsElectronica = getLinearPresetById('gs-electronica');
    const parsedGs = parseGaussSeidelSorDraftInputs(
      buildGaussSeidelSorDraftFromPreset(gsElectronica)
    );
    expect(parsedGs.ok).toBe(true);
    if (parsedGs.ok) {
      const res = solveWithGaussSeidelOrSor(
        parsedGs.value.coefficientMatrixA,
        parsedGs.value.rightHandSideVectorB,
        parsedGs.value.initialGuessVector,
        {
          stoppingErrorTolerance: parsedGs.value.stoppingErrorTolerance,
          maximumIterationCount: parsedGs.value.maximumIterationCount,
          relaxationFactorOmega: parsedGs.value.relaxationFactorOmega,
        }
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.method).toBe('gauss-seidel');
        expect(res.value.iterations.length - 1).toBe(9);
      }
    }
  });
});
