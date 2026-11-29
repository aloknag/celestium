import { describe, it, expect } from 'vitest';
import { visibleLabels } from './skyLabels';
import type { Placed } from './skyLabels';
import { HIGHLIGHT_MS, PLANET_TINT, highlightLevel, planetLabelPriority, planetLook } from './skyPlanetLook';
import { PLANET_NAMES, planetPositions } from './skyPlanets';

describe('planetLook', () => {
    it('grows with brightness: a brighter planet is larger, has the stronger halo and the higher gain, at every magnitude', () => {
        let prev = planetLook(3);
        for (let mag = 2.5; mag >= -5.5; mag -= 0.25) {
            const l = planetLook(mag);
            expect(l.core, `core at ${mag}`).toBeGreaterThanOrEqual(prev.core);
            expect(l.halo, `halo at ${mag}`).toBeGreaterThanOrEqual(prev.halo);
            expect(l.gain, `gain at ${mag}`).toBeGreaterThanOrEqual(prev.gain);
            prev = l;
        }
    });

    it('is restrained: small discs, a halo that stays faint for the faint ones, and no more light than a hint of bloom', () => {
        for (let mag = 3; mag >= -6; mag -= 0.5) {
            const l = planetLook(mag);
            expect(l.core).toBeGreaterThanOrEqual(1.3);
            expect(l.core).toBeLessThanOrEqual(3.6);                         // CSS px of radius: the Sun's core is several times that
            expect(l.gain).toBeLessThanOrEqual(1.25);
        }
        expect(planetLook(1.0).halo).toBeLessThan(0.08);                      // Saturn, Mars and Mercury on an ordinary night
    });

    it('makes Venus and Jupiter clearly the brightest and Mercury, Mars and Saturn small, on ordinary sky', () => {
        const typical = { Mercury: 0.3, Venus: -4.2, Mars: 1.1, Jupiter: -2.5, Saturn: 0.8 } as const;
        const look = (n: keyof typeof typical) => planetLook(typical[n]);
        for (const small of ['Mercury', 'Mars', 'Saturn'] as const) for (const big of ['Venus', 'Jupiter'] as const) {
            expect(look(big).core, `${big} against ${small}`).toBeGreaterThan(look(small).core * 1.35);
            expect(look(big).halo, `${big} against ${small}`).toBeGreaterThan(look(small).halo * 3);
            expect(look(big).gain).toBeGreaterThan(look(small).gain);
        }
        expect(look('Venus').core).toBeGreaterThan(look('Jupiter').core);
    });

    it('orders the five planets at a real instant by magnitude', () => {
        const ps = planetPositions(new Date('2026-12-15T18:00:00Z'));
        const bySize = [...ps].sort((a, b) => planetLook(b.mag).core - planetLook(a.mag).core).map(p => p.name);
        const byMag = [...ps].sort((a, b) => a.mag - b.mag).map(p => p.name);
        expect(bySize).toEqual(byMag);
    });

    it('gives every planet its own muted colour: none is pure white, and Mars is the warmest', () => {
        expect(Object.keys(PLANET_TINT)).toEqual([...PLANET_NAMES]);
        const warmth = (n: keyof typeof PLANET_TINT) => PLANET_TINT[n][0] - PLANET_TINT[n][2];
        for (const n of PLANET_NAMES) {
            const [r, g, b] = PLANET_TINT[n];
            expect(Math.max(r, g, b)).toBeLessThanOrEqual(1);
            expect(Math.min(r, g, b)).toBeGreaterThan(0);
        }
        for (const other of ['Mercury', 'Venus', 'Jupiter', 'Saturn'] as const) expect(warmth('Mars')).toBeGreaterThan(warmth(other));
        expect(warmth('Mercury')).toBeLessThan(0.1);                          // grey
    });
});

describe('planet labels', () => {
    const box = (cx: number) => ({ cx, cy: 100, w: 46, h: 11 });
    const place = (items: Array<[number, boolean]>): boolean[] =>      // [magnitude, highlighted] for planets whose labels sit 20 px apart: well within one label's width
        visibleLabels(items.map(([mag, hl], i): Placed => ({ box: box(200 + i * 20), priority: planetLabelPriority(mag, hl) })), [], 800, 600);

    it('priority number falls as the planet gets brighter, so the brighter wins a collision', () => {
        expect(planetLabelPriority(-4.2, false)).toBeLessThan(planetLabelPriority(-2.5, false));
        expect(planetLabelPriority(-2.5, false)).toBeLessThan(planetLabelPriority(0.8, false));
        expect(planetLabelPriority(0.8, false)).toBeLessThan(planetLabelPriority(5, false));
    });

    it('sits between the Moon\'s label (0.5) and the constellation names (1 and more), whatever the magnitude', () => {
        for (let mag = -6; mag <= 8; mag += 1) {
            expect(planetLabelPriority(mag, false)).toBeGreaterThan(0.5);
            expect(planetLabelPriority(mag, false)).toBeLessThan(1);
        }
    });

    it('when two planets sit within a label\'s width the dimmer one\'s label hides', () => {
        expect(place([[-4.2, false], [0.8, false]])).toEqual([true, false]);       // Venus then Saturn
        expect(place([[0.8, false], [-4.2, false]])).toEqual([false, true]);       // the other way round on the ring
    });

    it('unless that planet is highlighted: then it shows and the brighter one gives way', () => {
        expect(place([[-4.2, false], [0.8, true]])).toEqual([false, true]);
        expect(place([[-4.2, true], [0.8, false]])).toEqual([true, false]);
    });

    it('two planets a full label apart both show', () => {
        const items: Placed[] = [{ box: box(200), priority: planetLabelPriority(-4.2, false) }, { box: box(262), priority: planetLabelPriority(0.8, false) }];
        expect(visibleLabels(items, [], 800, 600)).toEqual([true, true]);
    });
});

describe('highlightLevel', () => {
    it('starts at nothing, reaches full within a fifth of a second, and is gone by the end', () => {
        expect(highlightLevel(0, false)).toBe(0);
        expect(highlightLevel(250, false)).toBeGreaterThan(0.8);
        expect(highlightLevel(HIGHLIGHT_MS, false)).toBe(0);
        expect(highlightLevel(HIGHLIGHT_MS + 1000, false)).toBe(0);
        expect(highlightLevel(-5, false)).toBe(0);
    });

    it('lasts a few seconds, fades out over the last moments, and breathes gently in between', () => {
        expect(HIGHLIGHT_MS).toBeGreaterThanOrEqual(3000);
        expect(HIGHLIGHT_MS).toBeLessThanOrEqual(6000);
        const mid: number[] = [];
        for (let t = 400; t < HIGHLIGHT_MS - 800; t += 20) mid.push(highlightLevel(t, false));
        expect(Math.max(...mid)).toBeLessThanOrEqual(1);
        expect(Math.min(...mid)).toBeGreaterThan(0.8);                       // gentle: never dips far
        expect(Math.max(...mid) - Math.min(...mid)).toBeGreaterThan(0.05);   // but it does breathe
        expect(highlightLevel(HIGHLIGHT_MS - 100, false)).toBeLessThan(0.3);
    });

    it('under reduced motion it is steady at full strength and then off: no pulse and no fade', () => {
        for (let t = 0; t < HIGHLIGHT_MS; t += 37) expect(highlightLevel(t, true)).toBe(1);
        expect(highlightLevel(HIGHLIGHT_MS, true)).toBe(0);
    });
});
