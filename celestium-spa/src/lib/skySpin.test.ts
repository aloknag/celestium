import { describe, it, expect } from 'vitest';
import { SPIN_EASE_MS, initialSpin, stepSpin } from './skySpin';
import type { SpinState } from './skySpin';

const arc = (a: number, b: number) => ((b - a + 540) % 360) - 180;

describe('stepSpin: the Earth keeps turning with the clock, holds still while the wheel is pinned, and eases back', () => {
    it('unfrozen it simply follows the live sidereal angle', () => {
        let s = initialSpin(10);
        s = stepSpin(s, 40, false, 16, false);
        expect(s.shown).toBe(40);
    });

    it('frozen it holds the angle it was showing, however the live angle moves', () => {
        let s = stepSpin(initialSpin(0), 100, false, 16, false);
        for (let i = 0; i < 50; i++) s = stepSpin(s, 100 + i * 37, true, 16, false);
        expect(s.shown).toBe(100);
    });

    it('thawing eases along the short arc to the live angle, never jumps, and lands exactly', () => {
        let s: SpinState = stepSpin(initialSpin(350), 350, false, 16, false);
        for (let i = 0; i < 5; i++) s = stepSpin(s, 350, true, 16, false);   // held at 350
        const live = 20;                                                     // the live angle: 30° ahead across the wrap
        const trace: number[] = [];
        let prev = s.shown;
        for (let t = 0; t < SPIN_EASE_MS + 200; t += 16) {
            s = stepSpin(s, live, false, 16, false);
            expect(Math.abs(arc(prev, s.shown))).toBeLessThan(6);            // no visible jump
            prev = s.shown;
            trace.push(((s.shown % 360) + 360) % 360);
        }
        expect(s.shown).toBeCloseTo(live, 9);
        expect(trace.filter(v => v > 40 && v < 340)).toEqual([]);          // went the short way, through 0
    });

    it('reduced motion does not ease: it follows the live angle at once', () => {
        let s = stepSpin(initialSpin(0), 0, false, 16, true);
        s = stepSpin(s, 0, true, 16, true);
        s = stepSpin(s, 90, false, 16, true);
        expect(s.shown).toBe(90);
    });

    it('a long frame finishes the ease instead of overshooting', () => {
        let s = stepSpin(initialSpin(0), 0, false, 16, false);
        s = stepSpin(s, 0, true, 16, false);
        s = stepSpin(s, 90, false, 5000, false);
        expect(s.shown).toBeCloseTo(90, 9);
    });
});
