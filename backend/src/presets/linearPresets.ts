import {
  DEFAULT_MAXIMUM_ITERATION_COUNT,
  DEFAULT_STOPPING_ERROR_TOLERANCE,
  type LinearPresetId,
  type LinearSystemPreset,
} from '../types';

export const LINEAR_PRESETS_BY_ID: Readonly<Record<LinearPresetId, LinearSystemPreset>> = {
  'lu-3x3-clase': {
    id: 'lu-3x3-clase',
    route: '#/lu',
    sourceReference: 'FACTORIZACION L.U..pdf p. 8–10',
    coefficientMatrixA: [
      [2, -3, 1],
      [-4, 9, 2],
      [6, -12, -2],
    ],
    rightHandSideVectorB: [3, 4, -2],
    referenceSolution: [4, 2, 1],
    luExpectation: {
      expectedMatrixL: [
        [1, 0, 0],
        [-2, 1, 0],
        [3, -1, 1],
      ],
      expectedMatrixU: [
        [2, -3, 1],
        [0, 3, 4],
        [0, 0, -1],
      ],
      expectedDeterminantA: -6,
      expectedEliminationCount: 3,
    },
  },
  'lu-robotica-clase': {
    id: 'lu-robotica-clase',
    route: '#/lu',
    sourceReference: 'FACTORIZACION L.U..pdf p. 3',
    coefficientMatrixA: [
      [1, 1, 1],
      [9, 14, 38],
      [15, 200, 50],
    ],
    rightHandSideVectorB: [25, 410, 2030],
    referenceSolution: [12, 8, 5],
    luExpectation: {
      expectedMatrixL: [
        [1, 0, 0],
        [9, 1, 0],
        [15, 37, 1],
      ],
      expectedMatrixU: [
        [1, 1, 1],
        [0, 5, 29],
        [0, 0, -1038],
      ],
      expectedDeterminantA: -5190,
      expectedEliminationCount: 3,
    },
  },
  'jacobi-dominante': {
    id: 'jacobi-dominante',
    route: '#/jacobi',
    sourceReference: 'JACOBI.pdf p. 13',
    coefficientMatrixA: [
      [10, 1, 2],
      [4, 6, -1],
      [-2, 3, 8],
    ],
    rightHandSideVectorB: [3, 9, 51],
    initialGuessVector: [0, 0, 0],
    stoppingErrorTolerance: DEFAULT_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    referenceSolution: [-1, 3, 5],
    expectedRuns: [
      {
        method: 'jacobi',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 18,
      },
    ],
  },
  'jacobi-reordenar': {
    id: 'jacobi-reordenar',
    route: '#/jacobi',
    sourceReference: 'JACOBI.pdf p. 13',
    coefficientMatrixA: [
      [2, 5, -2],
      [1, -1, -3],
      [3, -1, 1],
    ],
    rightHandSideVectorB: [-6, 6, 4],
    initialGuessVector: [0, 0, 0],
    stoppingErrorTolerance: DEFAULT_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    referenceSolution: [1, -2, -1],
    expectedRowPermutation: [2, 0, 1],
    expectedRuns: [
      {
        method: 'jacobi',
        applyDiagonalDominanceReorder: false,
        expectedOutcome: 'DIVERGENCE',
      },
      {
        method: 'jacobi',
        applyDiagonalDominanceReorder: true,
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 31,
      },
    ],
  },
  'sor-clasico': {
    id: 'sor-clasico',
    route: '#/gauss-seidel',
    sourceReference: 'GAUS-SEIDEL SOR.pdf p. 7',
    coefficientMatrixA: [
      [4, 3, 0],
      [3, 4, -1],
      [0, -1, 4],
    ],
    rightHandSideVectorB: [24, 30, -24],
    initialGuessVector: [1, 1, 1],
    stoppingErrorTolerance: 1e-7,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    relaxationFactorOmega: 1.25,
    referenceSolution: [3, 4, -5],
    expectedRuns: [
      {
        method: 'jacobi',
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 78,
      },
      {
        method: 'gauss-seidel',
        relaxationFactorOmega: 1,
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 32,
      },
      {
        method: 'sor',
        relaxationFactorOmega: 1.25,
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 15,
      },
    ],
  },
  'sor-tolerancia': {
    id: 'sor-tolerancia',
    route: '#/gauss-seidel',
    sourceReference: 'GAUS-SEIDEL SOR.pdf p. 7',
    coefficientMatrixA: [
      [4, 1, -1],
      [-1, 3, 1],
      [2, 2, 5],
    ],
    rightHandSideVectorB: [12, -8, 14],
    initialGuessVector: [1, 1, 1],
    stoppingErrorTolerance: 0.02,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    relaxationFactorOmega: 1.2,
    referenceSolution: [4, -2, 2],
    expectedRuns: [
      {
        method: 'sor',
        relaxationFactorOmega: 1.2,
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 7,
      },
      {
        method: 'gauss-seidel',
        relaxationFactorOmega: 1,
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 5,
      },
    ],
  },
  'gs-electronica': {
    id: 'gs-electronica',
    route: '#/gauss-seidel',
    sourceReference: 'GAUS-SEIDEL (1).pdf p. 15 / SOR p. 8',
    coefficientMatrixA: [
      [8, 2, 1],
      [2, 6, 1],
      [1, 2, 5],
    ],
    rightHandSideVectorB: [960, 510, 610],
    initialGuessVector: [0, 0, 0],
    stoppingErrorTolerance: DEFAULT_STOPPING_ERROR_TOLERANCE,
    maximumIterationCount: DEFAULT_MAXIMUM_ITERATION_COUNT,
    relaxationFactorOmega: 1,
    referenceSolution: [99.8039215686, 37.2058823529, 87.1568627451],
    expectedRuns: [
      {
        method: 'gauss-seidel',
        relaxationFactorOmega: 1,
        expectedOutcome: 'TOLERANCE',
        expectedIterationCount: 9,
      },
    ],
  },
};

export const LINEAR_PRESETS: readonly LinearSystemPreset[] = Object.values(LINEAR_PRESETS_BY_ID);

export function getLinearPresetById(presetId: LinearPresetId): LinearSystemPreset {
  return LINEAR_PRESETS_BY_ID[presetId];
}

export function getLinearPresetsForRoute(
  route: '#/lu' | '#/jacobi' | '#/gauss-seidel'
): LinearSystemPreset[] {
  return LINEAR_PRESETS.filter((preset) => preset.route === route);
}
