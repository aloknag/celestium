import { describe, it, expect } from 'vitest';
import { TOUR_DWELL_MS, TOUR_IDLE_MS, TOUR_ORDER, initialTour, nextFrame, stepTour } from './skyTour';
import type { TourInput, TourState } from './skyTour';
import type { FrameMode } from './glParams';

const calm: TourInput = { enabled: true, reduced: false, hidden: false, menuOpen: false, timeAway: false, ready: true, touched: false, frame: 'float' };

// Run the tour for ms of quiet frames; the camera follows every move the tour asks for, as the renderer does.
function run(state: TourState, input: Partial<TourInput>, ms: number, frameMs = 16, start: FrameMode = 'float') {
    let s = state, frame = start;
    const moves: Array<{ at: number; to: FrameMode }> = [];
    for (let t = 0; t < ms; t += frameMs) {
        const r = stepTour(s, { ...calm, ...input, frame }, frameMs);
        s = r.state;
        if (r.go) { frame = r.go; moves.push({ at: t + frameMs, to: r.go }); }
    }
    return { state: s, frame, moves };
}

describe('the order', () => {
    it('is Float, Stand, Dial, and loops', () => {
        expect(TOUR_ORDER).toEqual(['float', 'stand', 'dial']);
        expect(nextFrame('float')).toBe('stand');
        expect(nextFrame('stand')).toBe('dial');
        expect(nextFrame('dial')).toBe('float');
    });
});

describe('My Sky and System', () => {
    it.each(['mysky', 'system'] as const)('%s is never part of the tour: it neither goes there nor leaves it', (view) => {
        expect(TOUR_ORDER).not.toContain(view);
        expect(run(initialTour, {}, 60_000, 16, view).moves).toEqual([]);
        expect(run(initialTour, {}, 60_000).moves.map(m => m.to)).not.toContain(view);
    });
});

describe('stepTour: when it starts and what it does', () => {
    it('waits for 12 s of quiet, then moves to the next view', () => {
        const r = run(initialTour, {}, TOUR_IDLE_MS + 100);
        expect(r.moves.length).toBe(1);
        expect(r.moves[0].to).toBe('stand');
        expect(r.moves[0].at).toBeGreaterThanOrEqual(TOUR_IDLE_MS);
        expect(r.moves[0].at).toBeLessThan(TOUR_IDLE_MS + 50);
        expect(run(initialTour, {}, TOUR_IDLE_MS - 100).moves).toEqual([]);
    });

    it('keeps looping, about 9 s on each view, in order', () => {
        const r = run(initialTour, {}, TOUR_IDLE_MS + 4 * TOUR_DWELL_MS + 100);
        expect(r.moves.map(m => m.to)).toEqual(['stand', 'dial', 'float', 'stand', 'dial']);
        for (let i = 1; i < r.moves.length; i++) expect(Math.abs(r.moves[i].at - r.moves[i - 1].at - TOUR_DWELL_MS)).toBeLessThan(40);
    });

    it('starts from whichever view the camera is in', () => {
        expect(run(initialTour, {}, TOUR_IDLE_MS + 100, 16, 'dial').moves[0].to).toBe('float');
        expect(run(initialTour, {}, TOUR_IDLE_MS + 100, 16, 'stand').moves[0].to).toBe('dial');
    });

    it('is the same at 30 fps and 144 fps', () => {
        const a = run(initialTour, {}, 25000, 33).moves.map(m => m.to), b = run(initialTour, {}, 25000, 7).moves.map(m => m.to);
        expect(a).toEqual(b);
    });

    it('can run on shorter times (the test hook)', () => {
        const r = run(initialTour, {}, 3500, 16, 'float');
        expect(r.moves.length).toBe(0);
        let s = initialTour, frame: FrameMode = 'float'; const to: FrameMode[] = [];
        for (let t = 0; t < 5000; t += 16) { const x = stepTour(s, { ...calm, frame }, 16, { idleMs: 1000, dwellMs: 1000 }); s = x.state; if (x.go) { frame = x.go; to.push(x.go); } }
        expect(to).toEqual(['stand', 'dial', 'float', 'stand']);
    });
});

describe('stepTour: everything that stops it, and the idle clock starting again', () => {
    const stops: Array<[string, Partial<TourInput>]> = [
        ['the Menu switch is off', { enabled: false }],
        ['prefers-reduced-motion', { reduced: true }],
        ['the tab is hidden', { hidden: true }],
        ['the Menu is open', { menuOpen: true }],
        ['time is scrubbed, held or paused', { timeAway: true }],
        ['the ignition has not finished', { ready: false }],
    ];

    it.each(stops)('never starts while %s', (_name, input) => {
        expect(run(initialTour, input, 5 * TOUR_IDLE_MS).moves).toEqual([]);
    });

    it.each(stops)('stops a running tour at once when %s, and needs a fresh 12 s afterwards', (_name, input) => {
        const going = run(initialTour, {}, TOUR_IDLE_MS + 1000);
        expect(going.state.running).toBe(true);
        const stopped = run(going.state, input, 100, 16, going.frame);
        expect(stopped.state).toEqual(initialTour);
        expect(stopped.moves).toEqual([]);
        const later = run(stopped.state, {}, TOUR_IDLE_MS - 200, 16, going.frame);
        expect(later.moves).toEqual([]);                              // the idle clock restarted: 12 s are not over yet
        expect(run(stopped.state, {}, TOUR_IDLE_MS + 100, 16, going.frame).moves.length).toBe(1);
    });

    it('stops at once on any pointer, touch, wheel or key input, and leaves the view where it is', () => {
        const going = run(initialTour, {}, TOUR_IDLE_MS + 1000);
        const r = stepTour(going.state, { ...calm, touched: true, frame: going.frame }, 16);
        expect(r.go).toBeNull();
        expect(r.state).toEqual(initialTour);
        // and it does not move again for a full idle period, however long the dwell would have been
        expect(run(r.state, {}, TOUR_IDLE_MS - 200, 16, going.frame).moves).toEqual([]);
    });

    it('an input during the idle wait restarts the wait', () => {
        const waited = run(initialTour, {}, TOUR_IDLE_MS - 500);
        const touched = stepTour(waited.state, { ...calm, touched: true }, 16);
        expect(run(touched.state, {}, TOUR_IDLE_MS - 200).moves).toEqual([]);
    });

    it('a long frame (a stall) does not count as more than a second of quiet', () => {
        const r = stepTour(initialTour, calm, 60000);
        expect(r.go).toBeNull();
        expect(r.state.idleMs).toBeLessThanOrEqual(1000);
    });

    it('never runs under reduced motion, however long it is left alone', () => {
        expect(run(initialTour, { reduced: true }, 10 * 60000, 100).moves).toEqual([]);
    });
});
