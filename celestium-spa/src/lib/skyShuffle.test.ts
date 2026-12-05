import { describe, expect, it } from 'vitest';
import { drawShuffled, emptyBag } from './skyShuffle';
import type { ShuffleBag } from './skyShuffle';

const VIEWS = ['float', 'stand', 'dial', 'mysky', 'system', 'instrument'] as const;

// mulberry32: repeatable sequences
const seeded = (a: number) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function draws<T>(items: readonly T[], n: number, random: () => number): T[] {
    let bag: ShuffleBag<T> = emptyBag<T>();
    return Array.from({ length: n }, () => {
        const r = drawShuffled(bag, items, random);
        bag = r.bag;
        return r.item;
    });
}

const rounds = <T,>(seq: T[], size: number): T[][] => Array.from({ length: seq.length / size }, (_, i) => seq.slice(i * size, (i + 1) * size));

describe('the wallpaper shuffle', () => {
    it('shows every view exactly once per round', () => {
        for (const seed of [1, 2, 3]) {
            for (const round of rounds(draws(VIEWS, 6 * 200, seeded(seed)), 6)) expect([...round].sort()).toEqual([...VIEWS].sort());
        }
    });

    it('never shows the same view twice running, across rounds too', () => {
        for (let seed = 0; seed < 20; seed++) {
            const seq = draws(VIEWS, 600, seeded(seed));
            seq.forEach((v, i) => { if (i > 0) expect(v).not.toBe(seq[i - 1]); });
        }
    });

    it('holds when the generator keeps choosing the extremes', () => {
        for (const random of [() => 0, () => 0.9999999]) {
            const seq = draws(VIEWS, 60, random);
            seq.forEach((v, i) => { if (i > 0) expect(v).not.toBe(seq[i - 1]); });
            for (const round of rounds(seq, 6)) expect(new Set(round).size).toBe(6);
        }
    });

    it('is fair: over many rounds every view takes every place about equally often', () => {
        const all = rounds(draws(VIEWS, 6 * 6000, seeded(7)), 6);
        const expected = all.length / 6;
        for (let place = 0; place < 6; place++) {
            for (const v of VIEWS) {
                const n = all.filter(r => r[place] === v).length;
                expect(Math.abs(n - expected) / expected, `${v} in place ${place}: ${n}`).toBeLessThan(0.1);
            }
        }
    });

    it('starts on any of the views, not always the first listed', () => {
        const firsts = new Set(Array.from({ length: 200 }, (_, seed) => draws(VIEWS, 1, seeded(seed))[0]));
        expect(firsts.size).toBe(6);
    });

    it('alternates two views and stays on a single one', () => {
        expect(draws(['float', 'system'], 8, seeded(5)).join()).toMatch(/^(float,system,){3}float,system$|^(system,float,){3}system,float$/);
        expect(draws(['mysky'], 4, seeded(5))).toEqual(['mysky', 'mysky', 'mysky', 'mysky']);
    });

    it('gives the same order for the same randomness', () => {
        expect(draws(VIEWS, 30, seeded(11))).toEqual(draws(VIEWS, 30, seeded(11)));
        expect(draws(VIEWS, 30, seeded(11))).not.toEqual(draws(VIEWS, 30, seeded(12)));
    });
});
