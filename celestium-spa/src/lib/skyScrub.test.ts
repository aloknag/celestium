import { describe, it, expect } from 'vitest';
import {
    SCRUB, SIDEREAL_DAY_MS, dragBy, grab, initialScrub, isScrubbed, pxToMs, release, stepScrub,
} from './skyScrub';
import type { ScrubState } from './skyScrub';

const DAY = 86400e3;
// Advance a released scrub for `ms` of real time in 16 ms frames.
function run(s: ScrubState, ms: number): ScrubState {
    for (let t = 0; t < ms; t += 16) s = stepScrub(s, 16);
    return s;
}
// Drag by `ms`, then hold still for ~640 ms before lifting: a release with no velocity.
const dragged = (ms: number): ScrubState => {
    let s = dragBy(grab(initialScrub()), ms, 16);
    for (let i = 0; i < 40; i++) s = dragBy(s, 0, 16);
    return release(s);
};

describe('skyScrub', () => {
    it('starts at NOW, not scrubbed', () => {
        const s = initialScrub();
        expect(s.offsetMs).toBe(0);
        expect(isScrubbed(s)).toBe(false);
    });

    it('dragging moves the offset and counts as scrubbed', () => {
        const s = dragBy(grab(initialScrub()), 3600e3, 16);
        expect(s.offsetMs).toBe(3600e3);
        expect(isScrubbed(s)).toBe(true);
    });

    it('does not move while held: the clock is the finger', () => {
        const s = dragBy(grab(initialScrub()), 3600e3, 16);
        expect(stepScrub(s, 500).offsetMs).toBe(3600e3);
    });

    it('is clamped to +-3 days however far you drag', () => {
        const s = dragBy(grab(initialScrub()), 10 * DAY, 16);
        expect(s.offsetMs).toBe(SCRUB.maxMs);
        expect(SCRUB.maxMs).toBe(3 * DAY);
        expect(dragBy(grab(initialScrub()), -10 * DAY, 16).offsetMs).toBe(-SCRUB.maxMs);
    });

    it('takes a wider limit for System, and never cuts an offset already beyond the limit it is given', () => {
        const far = dragBy(grab(initialScrub()), 200 * DAY, 16, 730 * DAY);
        expect(far.offsetMs).toBe(200 * DAY);
        expect(dragBy(far, DAY, 16, 730 * DAY).offsetMs).toBe(201 * DAY);
        expect(dragBy(far, DAY, 16).offsetMs).toBe(200 * DAY);                  // back in an Earth view: held, not jumped to 3 days
        expect(dragBy(far, -DAY, 16).offsetMs).toBe(199 * DAY);
    });

    it('eases back to NOW within ~900 ms of release (1% of the offset)', () => {
        const r = dragged(6 * 3600e3); // a still release: no velocity
        const after = run(r, SCRUB.settleMs);
        expect(Math.abs(after.offsetMs)).toBeLessThan(0.011 * 6 * 3600e3);
    });

    it('is exactly NOW again after three seconds, even from a full day', () => {
        const after = run(dragged(DAY), 3500);
        expect(after.offsetMs).toBe(0);
        expect(isScrubbed(after)).toBe(false);
    });

    it('does not call a sub-second offset scrubbed: the readout only shows whole seconds', () => {
        expect(isScrubbed({ offsetMs: 400, velMsPerS: 0, dragging: false })).toBe(false);
        expect(isScrubbed({ offsetMs: -1500, velMsPerS: 0, dragging: false })).toBe(true);
    });

    it('never crosses NOW when released moving away from it (critically damped)', () => {
        let s = release({ ...grab(initialScrub()), offsetMs: 2 * 3600e3, velMsPerS: 3 * 3600e3 });
        let prev = Infinity;
        for (let t = 0; t < 3000; t += 16) {
            s = stepScrub(s, 16);
            expect(s.offsetMs).toBeGreaterThanOrEqual(-1e-6);
            if (t > 700) { expect(s.offsetMs).toBeLessThanOrEqual(prev + 1e-6); prev = s.offsetMs; }
        }
    });

    it('carries momentum: a fast release overshoots further out before returning', () => {
        const slow = dragged(3600e3);
        const fast = release({ ...slow, velMsPerS: 20 * 3600e3 });
        expect(stepScrub(fast, 100).offsetMs).toBeGreaterThan(stepScrub(slow, 100).offsetMs);
    });

    it('stays finite for a huge frame (backgrounded tab) and for a zero frame', () => {
        const s = dragged(DAY);
        expect(Number.isFinite(stepScrub(s, 1e9).offsetMs)).toBe(true);
        expect(Math.abs(stepScrub(s, 1e9).offsetMs)).toBeLessThan(1e-6);
        expect(stepScrub(s, 0).offsetMs).toBe(s.offsetMs);
    });

    it('estimates release velocity from the drag (ms of model time per second)', () => {
        let s = grab(initialScrub());
        for (let i = 0; i < 20; i++) s = dragBy(s, 600e3, 16); // 10 min of model time per 16 ms frame
        expect(release(s).velMsPerS).toBeGreaterThan(0.6 * 600e3 / 0.016);
    });
});

describe('pxToMs', () => {
    it('turning the Earth by its full circumference is one sidereal day', () => {
        const earthPx = 100;
        expect(pxToMs(2 * Math.PI * earthPx, earthPx)).toBeCloseTo(SIDEREAL_DAY_MS, 3);
        expect(SIDEREAL_DAY_MS).toBeCloseTo(86164.0905e3, 0);
    });
    it('dragging across the Earth\'s diameter is about 7.6 hours', () => {
        expect(pxToMs(200, 100) / 3600e3).toBeCloseTo(7.64, 1);
    });
    it('is odd: reversing the drag reverses the time', () => {
        expect(pxToMs(-40, 100)).toBeCloseTo(-pxToMs(40, 100), 6);
    });
});
