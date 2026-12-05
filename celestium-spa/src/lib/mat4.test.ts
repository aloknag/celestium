import { describe, it, expect } from 'vitest';
import { lookAt, mat4Identity, mat4Mul, perspectiveShifted, project, transformPoint } from './mat4';
import type { Mat4 } from './mat4';

const W = 1000, H = 600;
const vp = (shiftX = 0, shiftY = 0, eye: [number, number, number] = [0, -10, 0]): Mat4 =>
    mat4Mul(perspectiveShifted(30, W / H, 1, 100, shiftX, shiftY), lookAt(eye, [0, 0, 0], [0, 0, 1]));

describe('mat4', () => {
    it('identity leaves a point unchanged', () => {
        expect(transformPoint(mat4Identity(), [1, 2, 3])).toEqual([1, 2, 3, 1]);
    });

    it('lookAt puts the target straight ahead at -distance', () => {
        const [x, y, z] = transformPoint(lookAt([0, 0, 5], [0, 0, 0], [0, 1, 0]), [0, 0, 0]);
        expect(Math.abs(x)).toBeLessThan(1e-12);
        expect(Math.abs(y)).toBeLessThan(1e-12);
        expect(z).toBeCloseTo(-5, 12);
    });

    it('lookAt: screen right is the camera-right and up is up', () => {
        // camera on -y looking at +y, up +z: world +x is to the right, +z is up
        const m = lookAt([0, -10, 0], [0, 0, 0], [0, 0, 1]);
        expect(transformPoint(m, [1, 0, 0])[0]).toBeGreaterThan(0);
        expect(transformPoint(m, [0, 0, 1])[1]).toBeGreaterThan(0);
    });

    it('mat4Mul composes like function application', () => {
        const a = lookAt([0, -10, 0], [0, 0, 0], [0, 0, 1]);
        const p = perspectiveShifted(30, 1.5, 1, 100, 0, 0);
        const direct = transformPoint(p, transformPoint(a, [1, 2, 3]).slice(0, 3) as [number, number, number]);
        const composed = transformPoint(mat4Mul(p, a), [1, 2, 3]);
        for (let i = 0; i < 4; i++) expect(composed[i]).toBeCloseTo(direct[i], 9);
    });
});

describe('project', () => {
    it('without a shift the origin lands at the centre of the canvas', () => {
        const p = project(vp(), [0, 0, 0], W, H);
        expect(p.x).toBeCloseTo(W / 2, 6);
        expect(p.y).toBeCloseTo(H / 2, 6);
    });

    it('a lens shift moves the origin to any pixel (cx, cy): this is how the dial layout is honoured', () => {
        const cx = 410, cy = 230;
        const p = project(vp(2 * cx / W - 1, 1 - 2 * cy / H), [0, 0, 0], W, H);
        expect(p.x).toBeCloseTo(cx, 6);
        expect(p.y).toBeCloseTo(cy, 6);
    });

    it('y grows downward in CSS pixels: a point above the origin has a smaller y', () => {
        expect(project(vp(), [0, 0, 1], W, H).y).toBeLessThan(H / 2);
    });

    it('depth increases away from the camera and w is the view distance', () => {
        const near = project(vp(), [0, -2, 0], W, H);
        const far = project(vp(), [0, 5, 0], W, H);
        expect(far.depth).toBeGreaterThan(near.depth);
        expect(near.w).toBeCloseTo(8, 9);
    });
});

describe('perspectiveShifted mirror option (handedness "mirror")', () => {
    const cx = 410, cy = 230;
    const mk = (mirror: boolean): Mat4 => mat4Mul(
        perspectiveShifted(30, W / H, 1, 100, 2 * cx / W - 1, 1 - 2 * cy / H, mirror),
        lookAt([0, -10, 0], [0, 0, 0], [0, 0, 1]));

    it('keeps the dial centre on its pixel', () => {
        const o = project(mk(true), [0, 0, 0], W, H);
        expect(o.x).toBeCloseTo(cx, 6);
        expect(o.y).toBeCloseTo(cy, 6);
    });

    it('flips every x offset about the dial centre and changes nothing else', () => {
        const a = project(mk(false), [1.3, 0.4, 0.7], W, H);
        const b = project(mk(true), [1.3, 0.4, 0.7], W, H);
        expect(b.x - cx).toBeCloseTo(-(a.x - cx), 6);
        expect(b.y).toBeCloseTo(a.y, 9);
        expect(b.depth).toBeCloseTo(a.depth, 12);
    });
});
