import { describe, it, expect } from 'vitest';
import { FrameWindow, percentile } from './perfStats';

describe('percentile', () => {
    it('interpolates linearly between ranks', () => {
        expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
        expect(percentile([5], 95)).toBe(5);
        expect(percentile([10, 20], 0)).toBe(10);
        expect(percentile([10, 20], 100)).toBe(20);
    });
    it('does not depend on input order and does not mutate it', () => {
        const v = [9, 1, 5, 3, 7];
        expect(percentile(v, 50)).toBe(5);
        expect(v).toEqual([9, 1, 5, 3, 7]);
    });
    it('p95 of 1..100 is 95.05', () => {
        expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBeCloseTo(95.05, 9);
    });
    it('is 0 for no samples', () => expect(percentile([], 50)).toBe(0));
});

describe('FrameWindow', () => {
    it('reports fps, p50, p95 and the worst frame', () => {
        const w = new FrameWindow(100);
        for (let i = 0; i < 99; i++) w.push(16);
        w.push(116);
        const s = w.stats();
        expect(s.n).toBe(100);
        expect(s.p50).toBe(16);
        expect(s.p95).toBe(16);
        expect(s.max).toBe(116);
        expect(s.fps).toBeCloseTo(1000 / 17, 6); // mean frame 17 ms
    });
    it('keeps only the newest samples once full', () => {
        const w = new FrameWindow(5);
        for (let i = 1; i <= 12; i++) w.push(i);
        const s = w.stats();
        expect(s.n).toBe(5);
        expect(s.p50).toBe(10);
    });
    it('is zeroed when empty or cleared', () => {
        const w = new FrameWindow(5);
        expect(w.stats()).toEqual({ n: 0, fps: 0, p50: 0, p95: 0, max: 0 });
        w.push(10); w.clear();
        expect(w.stats().n).toBe(0);
    });
});
