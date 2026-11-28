import { describe, it, expect } from 'vitest';
import { EDGE_MARGIN, maskAlpha } from './skyMask';

const rects = [{ x0: 100, y0: 100, x1: 200, y1: 150 }];

describe('maskAlpha: the hairline gives way near the screen edge and near text', () => {
    it('is fully drawn in open sky', () => {
        expect(maskAlpha(640, 400, 1280, 800, rects)).toBe(1);
    });
    it('is gone at the screen edge and outside it', () => {
        expect(maskAlpha(0, 400, 1280, 800, rects)).toBe(0);
        expect(maskAlpha(640, 800, 1280, 800, rects)).toBe(0);
        expect(maskAlpha(-20, 400, 1280, 800, rects)).toBe(0);
        expect(maskAlpha(1300, 400, 1280, 800, rects)).toBe(0);
    });
    it('comes back smoothly over the edge margin and is whole beyond it', () => {
        let prev = 0;
        for (let d = 0; d <= EDGE_MARGIN; d += 1) {
            const a = maskAlpha(d, 400, 1280, 800, []);
            expect(a).toBeGreaterThanOrEqual(prev);
            prev = a;
        }
        expect(maskAlpha(EDGE_MARGIN, 400, 1280, 800, [])).toBeCloseTo(1, 9);
        expect(maskAlpha(EDGE_MARGIN / 2, 400, 1280, 800, [])).toBeGreaterThan(0.2);
        expect(maskAlpha(EDGE_MARGIN / 2, 400, 1280, 800, [])).toBeLessThan(0.8);
    });
    it('is gone on top of text and a hair from it, and back in full a little way off', () => {
        expect(maskAlpha(150, 120, 1280, 800, rects)).toBe(0);
        expect(maskAlpha(204, 120, 1280, 800, rects)).toBe(0);
        expect(maskAlpha(240, 120, 1280, 800, rects)).toBeGreaterThan(0.95);
    });
    it('takes the smaller of the two: a corner near both an edge and text', () => {
        expect(maskAlpha(6, 6, 1280, 800, [{ x0: 12, y0: 12, x1: 60, y1: 40 }])).toBeLessThan(maskAlpha(6, 400, 1280, 800, []));
    });
});
