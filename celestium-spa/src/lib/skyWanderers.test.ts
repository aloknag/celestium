import { describe, it, expect } from 'vitest';
import { formatWanderer, wandererLabel } from './skyWanderers';
import type { Wanderer } from './skyPlanets';

const base: Wanderer = {
    name: 'Saturn', lon: 358.2, lat: -2.1, distAu: 9.5234, lightMin: 79.2, mag: 0.94,
    constellation: 'PISCES', elong: 126.4, evening: true, rate: 0.06, retro: false,
};
const w = (o: Partial<Wanderer>): Wanderer => ({ ...base, ...o });

describe('formatWanderer', () => {
    it('says the distance in AU and in light-minutes, the constellation in title case, the sky and the angle from the Sun', () => {
        const t = formatWanderer(base);
        expect(t.name).toBe('Saturn');
        expect(t.constellation).toBe('Pisces');
        expect(t.distance).toBe('9.52 AU · 79.2 light-min');
        expect(t.sky).toBe('Evening sky, 126° from the Sun');
        expect(t.mag).toBe('mag +0.9');
        expect(t.retro).toBe(false);
    });

    it('says morning for a planet west of the Sun and rounds the angle to a whole degree', () => {
        expect(formatWanderer(w({ evening: false, elong: 39.51 })).sky).toBe('Morning sky, 40° from the Sun');
        expect(formatWanderer(w({ evening: false, elong: 39.49 })).sky).toBe('Morning sky, 39° from the Sun');
    });

    it('writes a magnitude with its sign, a true minus sign for the bright ones, and never a negative zero', () => {
        expect(formatWanderer(w({ mag: -4.37 })).mag).toBe('mag −4.4');
        expect(formatWanderer(w({ mag: 1.84 })).mag).toBe('mag +1.8');
        expect(formatWanderer(w({ mag: -0.04 })).mag).toBe('mag +0.0');
        expect(formatWanderer(w({ mag: 0.04 })).mag).toBe('mag +0.0');
    });

    it('names Ophiuchus in full and carries the retrograde mark through', () => {
        expect(formatWanderer(w({ constellation: 'OPHIUCHUS', retro: true }))).toMatchObject({ constellation: 'Ophiuchus', retro: true });
    });

    it('keeps a close planet\'s distance to the same two decimals: Mars at 0.37 AU is 3.1 light-minutes', () => {
        expect(formatWanderer(w({ name: 'Mars', distAu: 0.3739, lightMin: 3.11 })).distance).toBe('0.37 AU · 3.1 light-min');
    });
});

describe('wandererLabel', () => {
    it('is a sentence for a screen reader that starts with the planet and holds every fact the row shows', () => {
        const s = wandererLabel(w({ retro: true, mag: -2.46 }));
        expect(s.startsWith('Saturn,')).toBe(true);
        for (const part of ['Pisces', '9.52 astronomical units', '79.2 light-minutes', 'evening sky', '126 degrees from the Sun', 'magnitude −2.5', 'retrograde', 'Show on the ring']) {
            expect(s, part).toContain(part);
        }
        expect(wandererLabel(base)).not.toContain('retrograde');
        expect(wandererLabel(w({ evening: false }))).toContain('morning sky');
    });
});
