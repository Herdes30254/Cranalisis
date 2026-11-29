import {
  DEFAULT_MAXIMUM_ITERATION_COUNT,
  type NonlinearPresetId,
  type NonlinearSystemPreset,
} from '../types';

export const NEWTON_PRESET_STOPPING_ERROR_TOLERANCE = 1e-8;

export const NONLINEAR_PRESETS_BY_ID: Readonly<Record<NonlinearPresetId, NonlinearSystemPreset>> = {
  'nr-polinomico': {
    id: 'nr-polinomico',
    route: '#/newton',
    sourceReference: 'NEWTON-RAPHSON 2X2.pdf p. 5–7',
    equationOneText: 'x^2 + x*y - 10',
    equationTwoText: 'y + 3*x*y^2 - 57',
    initialPoint: [1.5, 3.5],
    stoppingErrorTolerance: NEWTON_PRESET_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    suggestedXRange: [-1, 5],
    suggestedYRange: [-1, 6],
    referenceSolution: [2, 3],
    expectedRuns: [
      {
        method: 'newton-2x2',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 5,
      },
    ],
  },
  'nr-circulo-exp': {
    id: 'nr-circulo-exp',
    route: '#/newton',
    sourceReference: 'NEWTON-RAPHSON 2X2.pdf p. 10',
    equationOneText: 'x^2 + y^2 - 4',
    equationTwoText: 'exp(x) - y - 1',
    initialPoint: [1, 1],
    stoppingErrorTolerance: NEWTON_PRESET_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    suggestedXRange: [-3, 3],
    suggestedYRange: [-3, 3],
    referenceSolution: [1.0041687385, 1.729637287],
    expectedRuns: [
      {
        method: 'newton-2x2',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 5,
      },
    ],
  },
  'nr-trigonometrico': {
    id: 'nr-trigonometrico',
    route: '#/newton',
    sourceReference: 'NEWTON-RAPHSON 2X2.pdf p. 10',
    equationOneText: 'x^2 + y^3 - 5',
    equationTwoText: 'x*sin(x) - y*cos(x) - 1',
    initialPoint: [1, 1],
    stoppingErrorTolerance: NEWTON_PRESET_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    suggestedXRange: [-3, 3],
    suggestedYRange: [-2, 3],
    referenceSolution: [1.3516975477, 1.4694430363],
    expectedRuns: [
      {
        method: 'newton-2x2',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 6,
      },
    ],
  },
  'nr-logaritmico': {
    id: 'nr-logaritmico',
    route: '#/newton',
    sourceReference: 'NEWTON-RAPHSON 2X2.pdf p. 10',
    equationOneText: 'ln(x*y) + x^2*y^2 - 8',
    equationTwoText: 'x^2 - y^3 - 9',
    initialPoint: [2, 2],
    stoppingErrorTolerance: NEWTON_PRESET_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    suggestedXRange: [0.2, 5],
    suggestedYRange: [0.2, 4],
    referenceSolution: [3.1022095971, 0.8543967721],
    expectedRuns: [
      {
        method: 'newton-2x2',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 6,
      },
    ],
  },
  'nr-balizas': {
    id: 'nr-balizas',
    route: '#/newton',
    sourceReference: 'NEWTON-RAPHSON 2X2.pdf p. 11',
    equationOneText: 'x^2 + y^2 - 3.6^2',
    equationTwoText: '(x - 5)^2 + (y - 2)^2 - 4.1^2',
    initialPoint: [2, 2],
    stoppingErrorTolerance: NEWTON_PRESET_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    suggestedXRange: [-5, 10],
    suggestedYRange: [-4, 7],
    referenceSolution: [1.1505187604, 3.4112030989],
    expectedRuns: [
      {
        method: 'newton-2x2',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 6,
      },
    ],
  },
};

export const NONLINEAR_PRESETS: readonly NonlinearSystemPreset[] =
  Object.values(NONLINEAR_PRESETS_BY_ID);

export function getNonlinearPresetById(presetId: NonlinearPresetId): NonlinearSystemPreset {
  return NONLINEAR_PRESETS_BY_ID[presetId];
}
