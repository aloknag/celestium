import { describe, it, expect } from 'vitest';
import {
    INTRO_MS, SKIP_CATCHUP_MS, introClock, introParts, labelProgress, markIgnited, readIgnited, shouldPlayIntro,
} from './skyIntro';
import type { StorageLike } from './skyIntro';

const keys = ['sun', 'ring', 'moon', 'stars', 'milkyWay', 'earth', 'lights', 'atmosphere', 'title'] as const;

describe('introParts', () => {
    it('lasts at most 3 seconds', () => {
        expect(INTRO_MS).toBeGreaterThan(2000);
        expect(INTRO_MS).toBeLessThanOrEqual(3000);
    });
    it('every part is 0..1, never decreases, and is complete at the end', () => {
        let prev = introParts(0);
        for (let t = 0; t <= INTRO_MS; t += 20) {
            const p = introParts(t);
            for (const k of keys) {
                if (k === 'title') continue; // the title card rises and falls
                expect(p[k]).toBeGreaterThanOrEqual(prev[k] - 1e-12);
            }
            for (const k of keys) { expect(p[k]).toBeGreaterThanOrEqual(0); expect(p[k]).toBeLessThanOrEqual(1); }
            prev = p;
        }
        const end = introParts(INTRO_MS);
        for (const k of keys) if (k !== 'title') expect(end[k]).toBe(1);
        expect(end.title).toBe(0);
    });
    it('is never blank: the Sun starts at once and the ring follows within half a second', () => {
        expect(introParts(150).sun).toBeGreaterThan(0);
        expect(introParts(500).ring).toBeGreaterThan(0);
    });
    it('the Earth emerges after the ring starts and its lights switch on after the Earth', () => {
        expect(introParts(400).earth).toBe(0);
        expect(introParts(1400).earth).toBeGreaterThan(0.2);
        expect(introParts(1400).lights).toBeLessThan(introParts(1400).earth);
        expect(introParts(2300).lights).toBeGreaterThan(0.4);
    });
    it('the 13 constellations name themselves in order', () => {
        const t = 1200;
        expect(labelProgress(t, 0, 13)).toBeGreaterThanOrEqual(labelProgress(t, 6, 13));
        expect(labelProgress(t, 6, 13)).toBeGreaterThanOrEqual(labelProgress(t, 12, 13));
        expect(labelProgress(INTRO_MS, 12, 13)).toBe(1);
        expect(labelProgress(0, 0, 13)).toBe(0);
    });
});

describe('introClock', () => {
    it('follows real time when nothing is pressed, and stops at the end', () => {
        expect(introClock(1000, null)).toBe(1000);
        expect(introClock(9999, null)).toBe(INTRO_MS);
        expect(introClock(-5, null)).toBe(0);
    });
    it('a skip finishes the intro within a quarter of a second, without jumping backwards', () => {
        const skipAt = 800;
        expect(introClock(skipAt, skipAt)).toBe(800);
        let prev = 0;
        for (let e = 0; e <= skipAt + SKIP_CATCHUP_MS + 50; e += 10) {
            const c = introClock(e, e >= skipAt ? skipAt : null);
            expect(c).toBeGreaterThanOrEqual(prev);
            prev = c;
        }
        expect(introClock(skipAt + SKIP_CATCHUP_MS, skipAt)).toBe(INTRO_MS);
        expect(SKIP_CATCHUP_MS).toBeLessThanOrEqual(300);
    });
});

describe('shouldPlayIntro', () => {
    it('plays on the first visit only', () => {
        expect(shouldPlayIntro({ reduced: false, seenBefore: false, mode: 'auto' })).toBe(true);
        expect(shouldPlayIntro({ reduced: false, seenBefore: true, mode: 'auto' })).toBe(false);
    });
    it('reduced motion never plays it, even when forced', () => {
        expect(shouldPlayIntro({ reduced: true, seenBefore: false, mode: 'auto' })).toBe(false);
        expect(shouldPlayIntro({ reduced: true, seenBefore: false, mode: 'always' })).toBe(false);
    });
    it('?intro=1 forces and ?intro=0 suppresses', () => {
        expect(shouldPlayIntro({ reduced: false, seenBefore: true, mode: 'always' })).toBe(true);
        expect(shouldPlayIntro({ reduced: false, seenBefore: false, mode: 'never' })).toBe(false);
    });
});

describe('first-visit flag in storage', () => {
    const memory = (): StorageLike & { data: Record<string, string> } => {
        const data: Record<string, string> = {};
        return { data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
    };
    const broken: StorageLike = {
        getItem: () => { throw new Error('SecurityError'); },
        setItem: () => { throw new Error('QuotaExceededError'); },
    };

    it('is unseen until marked, then seen', () => {
        const s = memory();
        expect(readIgnited(s)).toBe(false);
        markIgnited(s);
        expect(readIgnited(s)).toBe(true);
    });
    it('blocked storage never throws and never replays the intro on every visit', () => {
        expect(readIgnited(broken)).toBe(true);
        expect(() => markIgnited(broken)).not.toThrow();
        expect(readIgnited(null)).toBe(true);
        expect(() => markIgnited(null)).not.toThrow();
    });
});
