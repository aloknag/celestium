import { describe, it, expect } from 'vitest';
import { glyphPath, moonGlyph } from './skyMoonGlyph';
import { phaseWordAt, skyAt } from './sky';

const PARIS = 48.86, SYDNEY = -33.87;
const PRINCIPAL: Array<[number, string, number, boolean]> = [   // elongation, word the sentence says, lit fraction, waxing
    [0, 'new', 0, true], [45, 'waxing crescent', 0.146, true], [90, 'first-quarter', 0.5, true], [135, 'waxing gibbous', 0.854, true],
    [180, 'full', 1, false], [225, 'waning gibbous', 0.854, false], [270, 'last-quarter', 0.5, false], [315, 'waning crescent', 0.146, false],
];

describe('moonGlyph: the Moon as the Earth sees it', () => {
    it.each(PRINCIPAL)('elongation %i degrees (%s): lit %f, waxing %s', (elong, word, lit, waxing) => {
        const g = moonGlyph(elong, PARIS);
        expect(g.lit).toBeCloseTo(lit, 3);
        expect(g.waxing).toBe(waxing);
        expect(phaseWordAt(elong)).toBe(word);                      // the word the readout sentence will say for it
    });

    it('lights the right limb of a waxing Moon and the left limb of a waning one from the northern hemisphere', () => {
        expect(moonGlyph(90, PARIS).litRight).toBe(true);
        expect(moonGlyph(270, PARIS).litRight).toBe(false);
    });

    it('is turned the other way round for a pin in the southern hemisphere', () => {
        const north = moonGlyph(90, PARIS), south = moonGlyph(90, SYDNEY);
        expect(north.flip).toBe(false);
        expect(south.flip).toBe(true);
        expect(south.litRight).toBe(false);
        expect(moonGlyph(270, SYDNEY).litRight).toBe(true);
        expect(south.lit).toBe(north.lit);                            // only the side changes, not the lit fraction
    });

    it('agrees with the readout sentence at every degree of elongation', () => {
        for (let elong = 0; elong < 360; elong++) {
            const g = moonGlyph(elong, PARIS), word = phaseWordAt(elong);
            if (word.startsWith('waxing') || word === 'first-quarter') expect(g.waxing).toBe(true);
            if (word.startsWith('waning') || word === 'last-quarter') expect(g.waxing).toBe(false);
            if (word.endsWith('crescent')) expect(g.lit).toBeLessThan(0.5);
            if (word.endsWith('gibbous')) expect(g.lit).toBeGreaterThan(0.5);
            if (word.endsWith('quarter')) expect(Math.abs(g.lit - 0.5)).toBeLessThan(0.1);
            if (word === 'new') expect(g.lit).toBeLessThan(0.02);
            if (word === 'full') expect(g.lit).toBeGreaterThan(0.98);
        }
    });

    it('agrees with the phase word of the real Moon on days through a lunar month', () => {
        for (let d = 0; d < 30; d++) {
            const sky = skyAt(new Date(Date.UTC(2026, 11, 1 + d, 12)));
            const g = moonGlyph(sky.elong, PARIS);
            expect(g.lit).toBeCloseTo(sky.illum, 6);
            expect(g.waxing).toBe(sky.waxing);
            if (sky.phaseWord.endsWith('crescent')) expect(g.lit).toBeLessThan(0.5);
            if (sky.phaseWord.endsWith('gibbous')) expect(g.lit).toBeGreaterThan(0.5);
        }
    });

    it('describes a terminator whose area is the lit fraction: (1 - terminator) / 2 = lit', () => {
        for (let elong = 0; elong < 360; elong += 7) { const g = moonGlyph(elong, PARIS); expect((1 - g.terminator) / 2).toBeCloseTo(g.lit, 9); }
    });

    it('wraps: 360 is new again and -90 is the last quarter', () => {
        expect(moonGlyph(360, PARIS).lit).toBeCloseTo(0, 9);
        expect(moonGlyph(-90, PARIS).waxing).toBe(false);
        expect(moonGlyph(-90, PARIS).lit).toBeCloseTo(0.5, 9);
    });
});

describe('glyphPath: the lit part of the disc, for a lit right limb in a disc of radius 1', () => {
    it('is empty at new Moon', () => expect(glyphPath(moonGlyph(0, PARIS))).toBe(''));
    it('is a half disc with a straight edge at a quarter', () => expect(glyphPath(moonGlyph(90, PARIS))).toBe('M 0 -1 A 1 1 0 0 1 0 1 L 0 -1 Z'));
    it('is the whole disc at full Moon (the terminator arc runs round the dark limb)', () => {
        expect(glyphPath(moonGlyph(180, PARIS))).toBe('M 0 -1 A 1 1 0 0 1 0 1 A 1 1 0 0 1 0 -1 Z');
    });
    it('curves the terminator toward the lit limb for a crescent and away from it for a gibbous', () => {
        expect(glyphPath(moonGlyph(45, PARIS))).toMatch(/^M 0 -1 A 1 1 0 0 1 0 1 A 0\.707 1 0 0 0 0 -1 Z$/);   // sweeps back through x > 0
        expect(glyphPath(moonGlyph(135, PARIS))).toMatch(/^M 0 -1 A 1 1 0 0 1 0 1 A 0\.707 1 0 0 1 0 -1 Z$/);  // sweeps back through x < 0
    });
    it('is the same path whichever side is lit: the caller flips it', () => {
        expect(glyphPath(moonGlyph(270, PARIS))).toBe(glyphPath(moonGlyph(90, PARIS)));
    });
});
