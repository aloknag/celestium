import { describe, it, expect } from 'vitest';
import { memoByTime } from './skyMemo';

const at = (ms: number) => new Date(1_800_000_000_000 + ms);

describe('memoByTime', () => {
    const counted = () => {
        const calls: number[] = [];
        const fn = (d: Date) => { calls.push(d.getTime()); return { t: d.getTime() }; };
        return { calls, fn };
    };

    it('computes once and hands the same value back while the time stays within the tolerance', () => {
        const { calls, fn } = counted();
        const m = memoByTime(fn, 250);
        const first = m(at(0));
        expect(m(at(16))).toBe(first);
        expect(m(at(249))).toBe(first);
        expect(m(at(-249))).toBe(first);                     // earlier than the cached time counts too
        expect(calls).toEqual([at(0).getTime()]);
    });

    it('computes afresh once the time has moved by the tolerance or more, in either direction', () => {
        const { calls, fn } = counted();
        const m = memoByTime(fn, 250);
        m(at(0));
        expect(m(at(250)).t).toBe(at(250).getTime());
        expect(m(at(0)).t).toBe(at(0).getTime());            // a jump back (scrubbing left) is not served from the cache
        expect(calls.length).toBe(3);
    });

    it('measures from the time it last computed at, not from the last call, so a slow drift cannot slip past the tolerance', () => {
        const { calls, fn } = counted();
        const m = memoByTime(fn, 250);
        for (let t = 0; t <= 1000; t += 16) m(at(t));         // 60 Hz for a second
        expect(calls).toEqual([0, 256, 512, 768].map(t => at(t).getTime()));   // the first frame at least 250 ms past each computation
    });

    it('time that moves faster than the tolerance per call is never served stale', () => {
        const { calls, fn } = counted();
        const m = memoByTime(fn, 250);
        for (let i = 0; i < 20; i++) expect(m(at(i * 5000)).t).toBe(at(i * 5000).getTime());   // 5 s of model time per frame
        expect(calls.length).toBe(20);
    });

    it('a frozen clock computes exactly once', () => {
        const { calls, fn } = counted();
        const m = memoByTime(fn, 250);
        for (let i = 0; i < 100; i++) m(at(0));
        expect(calls.length).toBe(1);
    });

    it('an invalid date is computed, not cached against', () => {
        const { calls, fn } = counted();
        const m = memoByTime(fn, 250);
        m(new Date(NaN));
        m(new Date(NaN));
        expect(calls.length).toBe(2);
    });
});
