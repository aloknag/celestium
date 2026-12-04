import { describe, it, expect } from 'vitest';
import { EDGE_MARGIN, EDGE_SLACK_PX, maskAlpha } from './skyMask';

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
    it('judged with the ring\'s slack, a segment that is drawn at all stays 3 px in even after drifting the most it can before the mask is redone', () => {
        const drawnAt = (slack: number) => {                      // the nearest to the left edge, in px, at which the published digit (0 to 9) reaches 2
            for (let x = 0; x < EDGE_MARGIN; x += 0.01) if (Math.round(9 * maskAlpha(x, 400, 1280, 800, [], slack)) >= 2) return x;
            return EDGE_MARGIN;
        };
        expect(drawnAt(0)).toBeLessThan(3.2);                     // without slack there is 0.12 px of room: a quarter-pixel lag shows a segment inside 3 px
        expect(drawnAt(EDGE_SLACK_PX)).toBeGreaterThan(3.75);     // with it there is three quarters of a pixel
        expect(maskAlpha(EDGE_MARGIN + EDGE_SLACK_PX, 400, 1280, 800, [], EDGE_SLACK_PX)).toBe(1);    // and the ring is whole a pixel further in
    });
});
