import { describe, it, expect } from 'vitest';
import { outwardCentre, visibleLabels } from './skyLabels';
import type { LabelBox } from './skyLabels';

const unit = (a: number): [number, number] => [Math.cos(a), Math.sin(a)];

describe('outwardCentre: the box edge, not its centre, sits the gap away from the ring', () => {
    it('straight out along x: half the width plus the gap', () => {
        expect(outwardCentre({ x: 100, y: 50 }, { x: 1, y: 0 }, 60, 10, 14)).toEqual({ x: 144, y: 50 });
    });
    it('straight down: half the height plus the gap', () => {
        expect(outwardCentre({ x: 100, y: 50 }, { x: 0, y: 1 }, 60, 10, 14)).toEqual({ x: 100, y: 69 });
    });
    it.each([0.3, 1.1, 2.0, 2.9, 4.0, 5.5])('at %f rad the nearest point of the box is exactly the gap from the ring along the normal', a => {
        const [dx, dy] = unit(a);
        const p = { x: 200, y: 120 }, w = 71, h = 11, gap = 14;
        const c = outwardCentre(p, { x: dx, y: dy }, w, h, gap);
        const along = (c.x - p.x) * dx + (c.y - p.y) * dy;
        const halfExtent = 0.5 * (Math.abs(dx) * w + Math.abs(dy) * h);
        expect(along - halfExtent).toBeCloseTo(gap, 9);
    });
});

const box = (cx: number, cy: number, w = 60, h = 10): LabelBox => ({ cx, cy, w, h });

describe('visibleLabels', () => {
    const rects = [{ x0: 0, y0: 0, x1: 100, y1: 50 }];
    it('keeps labels that are clear', () => {
        expect(visibleLabels([{ box: box(300, 300), priority: 0 }, { box: box(500, 300), priority: 1 }], rects, 800, 600)).toEqual([true, true]);
    });
    it('hides a label that leaves the viewport', () => {
        expect(visibleLabels([{ box: box(10, 300), priority: 0 }, { box: box(790, 300), priority: 0 }], [], 800, 600)).toEqual([false, false]);
    });
    it('hides a label that comes within the edge margin of the screen', () => {
        expect(visibleLabels([{ box: box(40, 300), priority: 0 }], [], 800, 600)).toEqual([false]);       // its left edge is at 10: inside the 12 px margin
        expect(visibleLabels([{ box: box(46, 300), priority: 0 }], [], 800, 600)).toEqual([true]);        // left edge at 16
        expect(visibleLabels([{ box: box(300, 8), priority: 0 }], [], 800, 600)).toEqual([false]);
        expect(visibleLabels([{ box: box(300, 590), priority: 0 }], [], 800, 600)).toEqual([false]);
    });
    it('hides a label that touches a text rectangle', () => {
        expect(visibleLabels([{ box: box(120, 40), priority: 0 }], rects, 800, 600)).toEqual([false]);
    });
    it('of two labels that overlap keeps the one with the lower priority number', () => {
        expect(visibleLabels([{ box: box(300, 300), priority: 2 }, { box: box(320, 303), priority: 1 }], rects, 800, 600)).toEqual([false, true]);
    });
    it('a hidden label does not hide the ones behind it', () => {
        const items = [{ box: box(120, 40), priority: 0 }, { box: box(150, 40), priority: 1 }];   // first hits the readout, second would only overlap the first
        expect(visibleLabels(items, [{ x0: 0, y0: 0, x1: 130, y1: 80 }], 800, 600)).toEqual([false, false]); // second also hits the rect
        expect(visibleLabels([{ box: box(300, 300), priority: 0 }, { box: box(310, 300), priority: 1 }, { box: box(420, 300), priority: 2 }], [], 800, 600)).toEqual([true, false, true]);
    });
});
