import { describe, expect, it } from 'vitest';

import {
    alphaDigits, arcPath, coordinateWords, countdownWords, eventWords, locationWords, moonLitPath, phaseHint,
    polar, sectorName, SYMBOLS, sunGap, tideWords,
} from './model';

describe('the numbers, as the old page computes them', () => {
    it('shows whole degrees of the arc, three digits, or NULL', () => {
        expect(alphaDigits({ isNull: false, arc: '86.885' })).toBe('086');
        expect(alphaDigits({ isNull: false, arc: '000.000' })).toBe('000');
        expect(alphaDigits({ isNull: false, arc: '359.999' })).toBe('359');
        expect(alphaDigits({ isNull: true, arc: null })).toBe('NULL');
    });

    it.each([
        ['00', true], ['03', true], ['04', false], ['11', false], ['12', true],
        ['18', true], ['19', false], ['26', false], ['27', true], ['29', true],
    ])('phase %s has spring tides: %s', (lunar, spring) => {
        expect(tideWords(lunar).spring).toBe(spring);
        expect(tideWords(lunar).words).toBe(spring ? 'Spring tides, high' : 'Neap tides, moderate');
    });

    it('names only the four quarters of the phase', () => {
        expect(['00', '29', '07', '15', '22', '08'].map(phaseHint)).toEqual(
            ['New Moon', 'New Moon', 'First quarter', 'Full Moon', 'Last quarter', null]);
    });

    it('spells the countdown out with spaced units', () => {
        expect(countdownWords('3d 20h 25m 0s')).toBe('3 d 20 h 25 m 0 s');
        expect(countdownWords(null)).toBe('');
    });

    it('gives a coordinate its hemisphere instead of a sign', () => {
        expect(coordinateWords(48.8566, 'lat')).toBe('48.8566° N');
        expect(coordinateWords(2.3522, 'lon')).toBe('2.3522° E');
        expect(coordinateWords(-33.87, 'lat')).toBe('33.8700° S');
        expect(coordinateWords(-70.6483, 'lon')).toBe('70.6483° W');
        expect(coordinateWords(null, 'lat')).toBe('—');
    });

    it('writes the sector in sentence case', () => {
        expect(sectorName('TAURUS')).toBe('Taurus');
        expect(sectorName('UNKNOWN SECTOR')).toBe('Unknown sector');
    });

    it('words the next event quietly, with its own numbers', () => {
        expect(eventWords({ name: 'VERNAL EQUINOX', timeUntil: '3 DAYS', formattedDate: 'Mar 20, 2027 21:24' }))
            .toEqual({ name: 'Vernal equinox', when: 'in 3 days', date: 'Mar 20, 2027 21:24' });
        expect(eventWords({ name: 'TOTAL SOLAR ECLIPSE', timeUntil: '1 DAYS', formattedDate: 'Aug 02, 2027 12:06' }).when)
            .toBe('in 1 day');
        expect(eventWords({ name: 'PARTIAL SOLAR ECLIPSE', timeUntil: '0 DAYS', formattedDate: 'x' }).when)
            .toBe('less than a day away');
        expect(eventWords({ name: 'PERIGEE SYZYGY (SUPERMOON)', timeUntil: 'NOW', formattedDate: 'CURRENTLY VISIBLE' }))
            .toEqual({ name: 'Perigee syzygy (supermoon)', when: 'now', date: 'visible now' });
    });
});

describe('the two suns', () => {
    it('says how far the calendar arc is from the true Sun', () => {
        expect(sunGap('291.801', 286.42)).toBe('Calendar 5.4° ahead of the Sun');
        expect(sunGap('86.885', 87.9)).toBe('Calendar 1.0° behind the Sun');
        expect(sunGap('86.885', 86.9)).toBe('Calendar and Sun agree');
        expect(sunGap(null, 356.2)).toBeNull();          // Null Interval: there is no arc to compare
    });

    it('takes the short way across the equinox', () => {
        expect(sunGap('0.500', 359.5)).toBe('Calendar 1.0° ahead of the Sun');
        expect(sunGap('359.500', 0.5)).toBe('Calendar 1.0° behind the Sun');
    });
});

describe('the observer', () => {
    const geo = { latitude: null, loading: false, error: null, permission: 'prompt' } as const;

    it('reports civil time, locating, set, unavailable and the eject', () => {
        expect(locationWords('STANDARD', geo)).toBe('Civil time needs no location');
        expect(locationWords('STANDARD', { ...geo, latitude: 48.9, permission: 'granted' })).toBe('Location set');
        expect(locationWords('TRUE_SOLAR', geo)).toBe('Waiting for a location');
        expect(locationWords('TRUE_SOLAR', { ...geo, loading: true })).toBe('Locating');
        expect(locationWords('TRUE_SOLAR', { ...geo, latitude: 48.9, permission: 'granted' })).toBe('Location set');
        expect(locationWords('TRUE_SOLAR', { ...geo, error: 'Request timed out' })).toBe('Location unavailable: Request timed out');
        expect(locationWords('STANDARD', { ...geo, permission: 'denied', error: 'denied' })).toBe('Location denied: staying on civil time');
    });
});

describe('every symbol has a name, a definition and a place', () => {
    it('covers Σ Ω α λ ρ in the order of the string', () => {
        expect(SYMBOLS.map(s => s.glyph)).toEqual(['Σ', 'Ω', 'α', 'λ', 'ρ']);
        for (const s of SYMBOLS) {
            expect(s.name.length).toBeGreaterThan(2);
            expect(s.definition.length).toBeGreaterThan(20);
            expect(s.where.length).toBeGreaterThan(10);
        }
    });
});

describe('the flat dial', () => {
    it('keeps 0° at the top, counter-clockwise like the sky seen from the north', () => {
        expect(polar(0, 100, false)).toEqual({ x: 300, y: 200 });
        expect(polar(90, 100, false)).toEqual({ x: 200, y: 300 });
        expect(polar(180, 100, false)).toEqual({ x: 300, y: 400 });
        expect(polar(270, 100, false)).toEqual({ x: 400, y: 300 });
    });

    it('runs clockwise when the Earth is mirrored, the equinox still at the top', () => {
        expect(polar(0, 100, true)).toEqual({ x: 300, y: 200 });
        expect(polar(90, 100, true)).toEqual({ x: 400, y: 300 });
    });

    it('draws an arc from the equinox the way the dial runs, the long way past a half circle', () => {
        expect(arcPath(0, 90, 100, true)).toBe('M 300 200 A 100 100 0 0 1 400 300');
        expect(arcPath(0, 90, 100, false)).toBe('M 300 200 A 100 100 0 0 0 200 300');
        expect(arcPath(0, 270, 100, false)).toBe('M 300 200 A 100 100 0 1 0 400 300');
    });

    it('lights the Moon from the right while it waxes and from the left while it wanes', () => {
        expect(moonLitPath(0, 10).d).toBe('M 0 -10 A 10 10 0 0 1 0 10 A 10 10 0 0 0 0 -10 Z');    // new: nothing between limb and terminator
        expect(moonLitPath(15, 10).d).toBe('M 0 -10 A 10 10 0 0 1 0 10 A 10 10 0 0 1 0 -10 Z');   // full: the whole disc
        expect(moonLitPath(15, 10).mirrored).toBe(false);
        expect(moonLitPath(22, 10).mirrored).toBe(true);
    });
});
