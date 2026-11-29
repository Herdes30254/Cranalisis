import { describe, expect, it } from 'vitest';
import { readMatrixEntry } from '../matrixAccess';
import { getLinearPresetById } from '../presets/linearPresets';
import {
  buildLinearGeometry2D,
  buildLinearGeometry3D,
  classifyLinearEquationRow,
} from './linearGeometry';

describe('linearGeometry', () => {
  it('classifies valid, redundant, and incompatible rows using NUMERIC_ZERO_TOLERANCE', () => {
    expect(classifyLinearEquationRow([2, 0], 4)).toBe('valid');
    expect(classifyLinearEquationRow([0, 0], 0)).toBe('redundant');
    expect(classifyLinearEquationRow([1e-15, -1e-15], 1e-14)).toBe('redundant');
    expect(classifyLinearEquationRow([0, 0], 3)).toBe('incompatible');
    expect(classifyLinearEquationRow([0, 0, 0], -1e-6)).toBe('incompatible');
  });

  it('builds vertical and sloped 2D lines and omits primitives for degenerate rows', () => {
    const geometries = buildLinearGeometry2D(
      [
        [2, 0],
        [1, 2],
        [0, 0],
        [0, 0],
      ],
      [6, 4, 0, 5],
      { xMin: -4, xMax: 4, yMin: -5, yMax: 5 }
    );

    expect(geometries[0]).toEqual({
      equationIndex: 0,
      classification: 'valid',
      orientation: 'vertical',
      constantX: 3,
      pointsX: [3, 3],
      pointsY: [-5, 5],
    });

    expect(geometries[1]).toEqual({
      equationIndex: 1,
      classification: 'valid',
      orientation: 'sloped',
      slope: -0.5,
      interceptY: 2,
      pointsX: [-4, 4],
      pointsY: [4, 0],
    });

    expect(geometries[2]).toEqual({ equationIndex: 2, classification: 'redundant' });
    expect(geometries[3]).toEqual({ equationIndex: 3, classification: 'incompatible' });
  });

  it('builds 3D plane meshes solving by largest coefficient magnitude, including zero coefficients and degenerate rows', () => {
    const sorClasico = getLinearPresetById('sor-clasico');
    const bounds = { xMin: -2, xMax: 6, yMin: -2, yMax: 6, zMin: -8, zMax: 2 };

    const sorPlanes = buildLinearGeometry3D(
      sorClasico.coefficientMatrixA,
      sorClasico.rightHandSideVectorB,
      bounds,
      5
    );

    const firstPlane = sorPlanes[0];
    expect(firstPlane?.classification).toBe('valid');
    if (firstPlane && firstPlane.classification === 'valid') {
      expect(firstPlane.solvedAxis).toBe('x');
      expect(firstPlane.surfaceX).toHaveLength(5);
      for (let r = 0; r < 5; r += 1) {
        for (let c = 0; c < 5; c += 1) {
          const x = readMatrixEntry(firstPlane.surfaceX, r, c);
          const y = readMatrixEntry(firstPlane.surfaceY, r, c);
          const z = readMatrixEntry(firstPlane.surfaceZ, r, c);
          expect(4 * x + 3 * y + 0 * z).toBeCloseTo(24, 10);
        }
      }
    }

    const mixedPlanes = buildLinearGeometry3D(
      [
        [0, 5, 1],
        [1, 1, 4],
        [0, 0, 0],
        [0, 0, 0],
      ],
      [10, 8, 0, 7],
      bounds,
      4
    );

    expect(mixedPlanes[0]?.classification).toBe('valid');
    if (mixedPlanes[0]?.classification === 'valid') {
      expect(mixedPlanes[0].solvedAxis).toBe('y');
      const x = readMatrixEntry(mixedPlanes[0].surfaceX, 2, 2);
      const y = readMatrixEntry(mixedPlanes[0].surfaceY, 2, 2);
      const z = readMatrixEntry(mixedPlanes[0].surfaceZ, 2, 2);
      expect(0 * x + 5 * y + z).toBeCloseTo(10, 10);
    }

    expect(mixedPlanes[1]?.classification).toBe('valid');
    if (mixedPlanes[1]?.classification === 'valid') {
      expect(mixedPlanes[1].solvedAxis).toBe('z');
      const x = readMatrixEntry(mixedPlanes[1].surfaceX, 1, 3);
      const y = readMatrixEntry(mixedPlanes[1].surfaceY, 1, 3);
      const z = readMatrixEntry(mixedPlanes[1].surfaceZ, 1, 3);
      expect(x + y + 4 * z).toBeCloseTo(8, 10);
    }

    expect(mixedPlanes[2]).toEqual({ equationIndex: 2, classification: 'redundant' });
    expect(mixedPlanes[3]).toEqual({ equationIndex: 3, classification: 'incompatible' });
  });
});
