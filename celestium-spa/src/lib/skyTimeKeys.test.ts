import { describe, it, expect } from 'vitest';
import { KEY_RATE_MAX, KEY_REPEAT_DELAY_MS, KEY_STEP_MS, idleKeyHold, stepKeyHold } from './skyTimeKeys';
import type { KeyHold } from './skyTimeKeys';

function hold(dir: -1 | 0 | 1, ms: number, frameMs = 16, from: KeyHold = idleKeyHold): { total: number; state: KeyHold; steps: number[] } {
    let state = from, total = 0;
    const steps: number[] = [];
    for (let t = 0; t < ms; t += frameMs) {
        const r = stepKeyHold(state, dir, frameMs);
        state = r.hold; total += r.dMs; steps.push(r.dMs);
    }
    return { total, state, steps };
}

describe('stepKeyHold: Right turns time later, Left earlier, holding repeats and speeds up', () => {
    it('does nothing while no arrow is held', () => {
        const r = stepKeyHold(idleKeyHold, 0, 16);
        expect(r.dMs).toBe(0);
        expect(r.hold).toEqual(idleKeyHold);
    });

    it('a tap is one visible step: the first frame of a press moves by KEY_STEP_MS, Right forward and Left back', () => {
        expect(stepKeyHold(idleKeyHold, 1, 16).dMs).toBe(KEY_STEP_MS);
        expect(stepKeyHold(idleKeyHold, -1, 16).dMs).toBe(-KEY_STEP_MS);
    });

    it('holds still for the repeat delay, then moves smoothly and ever faster', () => {
        const { steps } = hold(1, 4000);
        const afterTap = steps.slice(1);
        const delayFrames = Math.floor(KEY_REPEAT_DELAY_MS / 16);
        expect(afterTap.slice(0, delayFrames - 2).every(d => d === 0)).toBe(true);
        const moving = afterTap.filter(d => d > 0);
        expect(moving.length).toBeGreaterThan(100);
        for (let i = 1; i < moving.length; i++) expect(moving[i]).toBeGreaterThanOrEqual(moving[i - 1] - 1e-6);   // never slows down
        expect(moving.at(-1)!).toBeGreaterThan(moving[0] * 3);                                                      // and gets much faster
    });

    it('never goes faster than KEY_RATE_MAX per second', () => {
        const { steps } = hold(1, 60000);
        expect(Math.max(...steps)).toBeLessThanOrEqual((KEY_RATE_MAX * 16) / 1000 + 1e-6);
    });

    it('is the same at 30 fps and 144 fps over a held second or two', () => {
        const a = hold(1, 3000, 33).total, b = hold(1, 3000, 7).total;
        expect(Math.abs(a - b) / a).toBeLessThan(0.04);
    });

    it('is symmetric: Left covers the same distance backwards', () => {
        expect(hold(-1, 2500).total).toBeCloseTo(-hold(1, 2500).total, 6);
    });

    it('starts again from a tap when the direction changes or the key is let go', () => {
        const held = hold(1, 2000).state;
        expect(stepKeyHold(held, -1, 16).dMs).toBe(-KEY_STEP_MS);
        const released = stepKeyHold(held, 0, 16).hold;
        expect(stepKeyHold(released, 1, 16).dMs).toBe(KEY_STEP_MS);
    });

    it('a long frame (a backgrounded tab) does not fling the time: one frame moves at most a quarter second of travel', () => {
        const slow = hold(1, 3000).state;
        expect(Math.abs(stepKeyHold(slow, 1, 5000).dMs)).toBeLessThanOrEqual((KEY_RATE_MAX * 250) / 1000);
    });
});
