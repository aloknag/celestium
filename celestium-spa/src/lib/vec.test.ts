import { describe, it, expect } from 'vitest';
import {
    angleDeg, cross, dot, length, lonLatDeg, mat3Apply, mat3Columns, mat3Identity, mat3Mul,
    mat3Transpose, normalize, rotX, rotZ,
} from './vec';
import type { Vec3 } from './vec';

const close = (a: Vec3, b: Vec3, tol = 1e-12) => {
    for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(tol);
};

describe('vec3', () => {
    it('cross of x and y is z, dot of orthogonals is 0', () => {
        close(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
        expect(dot([1, 0, 0], [0, 1, 0])).toBe(0);
    });
    it('normalize returns unit length; length of 3-4-0 is 5', () => {
        expect(length(normalize([3, 4, 12]))).toBeCloseTo(1, 12);
        expect(length([3, 4, 0])).toBe(5);
    });
    it('angleDeg of orthogonal vectors is 90 and of opposite vectors is 180', () => {
        expect(angleDeg([1, 0, 0], [0, 2, 0])).toBeCloseTo(90, 9);
        expect(angleDeg([1, 0, 0], [-3, 0, 0])).toBeCloseTo(180, 9);
        expect(angleDeg([1, 0, 0], [1, 0, 0])).toBe(0);
    });
    it('lonLatDeg gives lon in [0,360) and lat in [-90,90]', () => {
        expect(lonLatDeg([0, 1, 0])).toEqual({ lon: 90, lat: 0 });
        expect(lonLatDeg([0, -1, 0]).lon).toBeCloseTo(270, 9);
        expect(lonLatDeg([0, 0, 1]).lat).toBeCloseTo(90, 9);
    });
});

describe('mat3 (column-major)', () => {
    it('identity leaves a vector unchanged', () => close(mat3Apply(mat3Identity(), [1, 2, 3]), [1, 2, 3]));
    it('mat3Columns: applying to the basis vectors returns the columns', () => {
        const m = mat3Columns([1, 2, 3], [4, 5, 6], [7, 8, 9]);
        close(mat3Apply(m, [1, 0, 0]), [1, 2, 3]);
        close(mat3Apply(m, [0, 1, 0]), [4, 5, 6]);
        close(mat3Apply(m, [0, 0, 1]), [7, 8, 9]);
    });
    it('rotZ(90°) takes x to y, rotX(90°) takes y to z (right-handed)', () => {
        close(mat3Apply(rotZ(Math.PI / 2), [1, 0, 0]), [0, 1, 0]);
        close(mat3Apply(rotX(Math.PI / 2), [0, 1, 0]), [0, 0, 1]);
    });
    it('mat3Mul composes like function application: (A·B)v = A(Bv)', () => {
        const a = rotZ(0.4), b = rotX(1.1), v: Vec3 = [0.3, -0.7, 0.2];
        close(mat3Apply(mat3Mul(a, b), v), mat3Apply(a, mat3Apply(b, v)));
    });
    it('the transpose of a rotation is its inverse', () => {
        const r = mat3Mul(rotZ(0.9), rotX(-0.3));
        close(mat3Apply(mat3Transpose(r), mat3Apply(r, [1, 2, 3])), [1, 2, 3]);
    });
});
