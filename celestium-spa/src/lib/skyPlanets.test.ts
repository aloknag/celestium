import { describe, it, expect } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import { constellationAtLongitude } from './sky';
import { sunDirection } from './skyGl';
import { LIGHT_MIN_PER_AU, PLANET_MEMO_MS, PLANET_NAMES, planetDir, planetMemo, planetPositions, wanderersAt } from './skyPlanets';

const BODY = { Mercury: Astronomy.Body.Mercury, Venus: Astronomy.Body.Venus, Mars: Astronomy.Body.Mars, Jupiter: Astronomy.Body.Jupiter, Saturn: Astronomy.Body.Saturn } as const;
const DAY = 86400e3;
const norm360 = (x: number) => ((x % 360) + 360) % 360;
const signed = (x: number) => ((x % 360) + 540) % 360 - 180;               // -180..180
const at = (iso: string) => new Date(iso);
const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
const DATES = ['2024-03-20T00:00:00Z', '2026-11-29T12:00:00Z', '2027-08-02T10:00:00Z', '2030-06-15T00:00:00Z'].map(at);

const pos = (name: (typeof PLANET_NAMES)[number], d: Date) => planetPositions(d).find(p => p.name === name)!;
const wan = (name: (typeof PLANET_NAMES)[number], d: Date) => wanderersAt(d).find(p => p.name === name)!;

// An independent route to the same longitude: the planet's right ascension and declination of date (the engine's own
// precession and nutation, light time and aberration included), turned into ecliptic longitude with the mean obliquity.
// It shares no code with Ecliptic(GeoVector(...)), so a wrong frame (J2000 for of-date, a mirrored sense) fails here.
function lonFromRaDec(body: Astronomy.Body, d: Date): number {
    const eq = Astronomy.Equator(body, d, new Astronomy.Observer(0, 0, 0), true, true);
    const ra = eq.ra * 15 * Math.PI / 180, dec = eq.dec * Math.PI / 180;
    const T = (Astronomy.MakeTime(d).tt) / 36525;
    const eps = (23.439291 - 0.0130042 * T) * Math.PI / 180;
    return norm360(Math.atan2(Math.sin(ra) * Math.cos(eps) + Math.tan(dec) * Math.sin(eps), Math.cos(ra)) * 180 / Math.PI);
}

describe('planetPositions', () => {
    it('lists the five planets, nearest the Sun first, once each', () => {
        expect(PLANET_NAMES).toEqual(['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']);
        for (const d of DATES) expect(planetPositions(d).map(p => p.name)).toEqual([...PLANET_NAMES]);
    });

    it('matches astronomy-engine called directly: apparent ecliptic longitude and latitude of date, distance, magnitude', () => {
        for (const d of DATES) for (const n of PLANET_NAMES) {
            const v = Astronomy.GeoVector(BODY[n], d, true);
            const e = Astronomy.Ecliptic(v);
            const p = pos(n, d);
            expect(p.lon).toBeCloseTo(norm360(e.elon), 9);
            expect(p.lat).toBeCloseTo(e.elat, 9);
            expect(p.distAu).toBeCloseTo(v.Length(), 9);
            expect(p.mag).toBeCloseTo(Astronomy.Illumination(BODY[n], d).mag, 9);
            expect(p.lon).toBeGreaterThanOrEqual(0);
            expect(p.lon).toBeLessThan(360);
        }
    });

    it('works magnitude out with the formulas of Illumination() (which it does not call, to keep it out of the main chunk): equal to nine decimals over years, Venus\'s thin crescent and Saturn\'s ring open and edge-on included', () => {
        const venusConj = Astronomy.SearchRelativeLongitude(Astronomy.Body.Venus, 0, at('2026-01-01T00:00:00Z')).date;
        expect(Astronomy.Illumination(Astronomy.Body.Venus, venusConj).phase_angle, 'the thin-crescent branch is exercised').toBeGreaterThan(163.6);
        expect(Math.abs(Astronomy.Illumination(Astronomy.Body.Saturn, at('2025-03-23T00:00:00Z')).ring_tilt ?? 99), 'the rings are edge-on').toBeLessThan(1);
        expect(Math.abs(Astronomy.Illumination(Astronomy.Body.Saturn, at('2032-01-01T00:00:00Z')).ring_tilt ?? 0), 'and wide open').toBeGreaterThan(15);
        const dates = [
            ...Array.from({ length: 150 }, (_, k) => plus(at('2024-01-01T00:00:00Z'), k * 9)),
            ...[-6, -3, 0, 3, 6].map(k => plus(venusConj, k)),
            at('2025-03-23T00:00:00Z'), at('2017-09-01T00:00:00Z'), at('2032-01-01T00:00:00Z'), at('1999-06-01T00:00:00Z'), at('2060-06-01T00:00:00Z'),
        ];
        for (const d of dates) for (const n of PLANET_NAMES) {
            expect(pos(n, d).mag, `${n} ${d.toISOString()}`).toBeCloseTo(Astronomy.Illumination(BODY[n], d).mag, 9);
        }
    });

    it('agrees with a route that shares no code with it (RA and Dec of date, then the obliquity)', () => {
        for (const d of DATES) for (const n of PLANET_NAMES) {
            const err = Math.abs(signed(pos(n, d).lon - lonFromRaDec(BODY[n], d)));
            expect(err, `${n} ${d.toISOString()}`).toBeLessThan(0.03);       // the obliquity series and the observer's parallax, not a frame error
        }
    });

    it('is at the Sun\'s longitude at conjunction and opposite it at opposition, whichever way the heliocentric search finds them', () => {
        const start = at('2026-01-01T00:00:00Z');
        for (const n of PLANET_NAMES) {
            const sup = ['Mars', 'Jupiter', 'Saturn'].includes(n);
            const events = sup ? [[0, 180], [180, 0]] : [[0, 0], [180, 0]];      // [targetRelLon, expected geocentric difference to the Sun]
            for (const [rel, diff] of events) {
                const t = Astronomy.SearchRelativeLongitude(BODY[n], rel, start).date;
                const sun = Astronomy.SunPosition(t).elon;
                const err = Math.abs(signed(pos(n, t).lon - sun - diff));
                expect(err, `${n} relative longitude ${rel}`).toBeLessThan(0.12);   // light time and aberration, a few hundredths of a degree
            }
        }
    });

    it('draws a planet at conjunction at the same ring angle as the Sun (one convention for both)', () => {
        const t = Astronomy.SearchRelativeLongitude(Astronomy.Body.Venus, 0, at('2026-01-01T00:00:00Z')).date;
        const sd = sunDirection(t), pd = planetDir(pos('Venus', t).lon);
        const sunAngle = Math.atan2(sd[1], sd[0]) * 180 / Math.PI, planetAngle = Math.atan2(pd[1], pd[0]) * 180 / Math.PI;
        expect(Math.abs(signed(sunAngle - planetAngle))).toBeLessThan(0.12);
        expect(pd[2]).toBe(0);                                                // on the ring, whatever the latitude
        expect(Math.hypot(pd[0], pd[1])).toBeCloseTo(1, 12);
    });

    it('light-minutes are the distance at 8.3167 minutes per AU, and every distance is inside what the orbits allow', () => {
        expect(LIGHT_MIN_PER_AU).toBeCloseTo(8.3167, 3);
        const bounds = { Mercury: [0.54, 1.46], Venus: [0.25, 1.74], Mars: [0.36, 2.69], Jupiter: [3.9, 6.5], Saturn: [7.9, 11.1] } as const;
        for (let k = 0; k < 24; k++) {
            const d = plus(at('2026-01-01T00:00:00Z'), k * 60);
            for (const p of planetPositions(d)) {
                expect(p.lightMin).toBeCloseTo((p.distAu * 499.004783836) / 60, 9);
                expect(p.distAu, p.name).toBeGreaterThan(bounds[p.name][0]);
                expect(p.distAu, p.name).toBeLessThan(bounds[p.name][1]);
                expect(Math.abs(p.lat), p.name).toBeLessThan(8.5);            // the orbits' inclinations to the ecliptic: Venus and Mercury reach about 8 and 7 degrees
            }
        }
    });

    it('magnitudes stay inside each planet\'s published range, and Venus and Jupiter are always the two brightest', () => {
        const range = { Mercury: [-2.6, 7.3], Venus: [-5.0, -2.9], Mars: [-3.0, 1.9], Jupiter: [-3.0, -1.5], Saturn: [-0.7, 1.6] } as const;
        for (let k = 0; k < 120; k++) {
            const ps = planetPositions(plus(at('2025-01-01T00:00:00Z'), k * 15));
            for (const p of ps) {
                expect(p.mag, `${p.name} day ${k * 15}`).toBeGreaterThan(range[p.name][0]);
                expect(p.mag, `${p.name} day ${k * 15}`).toBeLessThan(range[p.name][1]);
            }
            const venus = ps.find(p => p.name === 'Venus')!.mag, jupiter = ps.find(p => p.name === 'Jupiter')!.mag;
            expect(venus).toBeLessThan(jupiter);
        }
    });

    it('is as bright as the almanac says where it should be brightest: Mars and Jupiter at opposition, Venus at its peak', () => {
        const mars = Astronomy.SearchRelativeLongitude(Astronomy.Body.Mars, 0, at('2025-01-01T00:00:00Z')).date;      // 16 January 2025
        expect(mars.toISOString().slice(0, 10)).toBe('2025-01-16');
        expect(pos('Mars', mars).mag).toBeGreaterThan(-1.8);
        expect(pos('Mars', mars).mag).toBeLessThan(-1.0);
        const jup = Astronomy.SearchRelativeLongitude(Astronomy.Body.Jupiter, 0, at('2025-11-01T00:00:00Z')).date;     // 10 January 2026
        expect(jup.toISOString().slice(0, 10)).toBe('2026-01-10');
        expect(pos('Jupiter', jup).mag).toBeLessThan(-2.6);
        expect(pos('Jupiter', jup).mag).toBeGreaterThan(-3.0);
        const peak = Astronomy.SearchPeakMagnitude(Astronomy.Body.Venus, at('2026-01-01T00:00:00Z'));
        expect(pos('Venus', peak.time.date).mag).toBeCloseTo(peak.mag, 6);
        expect(peak.mag).toBeLessThan(-4.6);
    });
});

describe('wanderersAt', () => {
    it('carries the positions unchanged and adds the constellation from the same 13-sector lookup as the Sun and Moon', () => {
        for (const d of DATES) {
            const ps = planetPositions(d), ws = wanderersAt(d);
            ws.forEach((w, i) => {
                expect(w.name).toBe(ps[i].name);
                expect(w.lon).toBe(ps[i].lon);
                expect(w.mag).toBe(ps[i].mag);
                expect(w.constellation).toBe(constellationAtLongitude(w.lon));
            });
        }
    });

    it('names Ophiuchus when a planet is in that sector (the 13th, which a 12-sign table would not have)', () => {
        let found: { name: string; lon: number; constellation: string } | null = null;
        for (let k = 0; k < 120 && !found; k++) {
            found = wanderersAt(plus(at('2026-11-01T00:00:00Z'), k)).find(w => w.lon >= 250 && w.lon < 264) ?? null;     // inside the sector, clear of its edges
        }
        expect(found, 'some planet crosses Ophiuchus in these four months').not.toBeNull();
        expect(found!.constellation).toBe('OPHIUCHUS');
    });

    it('elongation is the angle from the Sun: 0 to 180, and the same as astronomy-engine\'s', () => {
        for (const d of DATES) for (const w of wanderersAt(d)) {
            expect(w.elong).toBeGreaterThanOrEqual(0);
            expect(w.elong).toBeLessThanOrEqual(180);
            expect(w.elong, `${w.name} ${d.toISOString()}`).toBeCloseTo(Astronomy.Elongation(BODY[w.name], d).elongation, 1);
        }
    });

    it('Mercury never strays more than 28 degrees from the Sun and Venus never more than 47.9, and both do reach their limits', () => {
        let mercury = 0, venus = 0;
        for (let k = 0; k < 730; k += 1) {
            const d = plus(at('2025-01-01T00:00:00Z'), k);
            mercury = Math.max(mercury, wan('Mercury', d).elong);
            venus = Math.max(venus, wan('Venus', d).elong);
        }
        expect(mercury).toBeLessThanOrEqual(28.0);
        expect(mercury).toBeGreaterThan(17.5);                                    // the smallest greatest elongation is about 18 degrees
        expect(venus).toBeLessThanOrEqual(47.9);
        expect(venus).toBeGreaterThan(44.5);                                      // and Venus's smallest is about 45
    });

    it('at a greatest elongation it agrees with SearchMaxElongation, and says evening or morning as the event does', () => {
        for (const n of ['Mercury', 'Venus'] as const) {
            let from = at('2026-01-01T00:00:00Z');
            const seen = new Set<boolean>();
            for (let k = 0; k < 4; k++) {
                const ev = Astronomy.SearchMaxElongation(BODY[n], from);
                const w = wan(n, ev.time.date);
                expect(w.elong, `${n} ${ev.time.date.toISOString()}`).toBeCloseTo(ev.elongation, 1);
                expect(w.evening, `${n} ${ev.time.date.toISOString()}`).toBe(ev.visibility === 'evening');
                seen.add(w.evening);
                from = plus(ev.time.date, 2);
            }
            expect(seen.size, `${n} shows both an evening and a morning greatest elongation`).toBe(2);
        }
    });

    it('is in the evening sky when it is east of the Sun (greater ecliptic longitude) and in the morning sky when west of it', () => {
        for (let k = 0; k < 40; k++) {
            const d = plus(at('2026-01-01T00:00:00Z'), k * 23);
            const sun = Astronomy.SunPosition(d).elon;
            for (const w of wanderersAt(d)) {
                const east = signed(w.lon - sun) > 0;
                expect(w.evening, `${w.name} day ${k * 23}`).toBe(east);
                expect(w.evening, `${w.name} vs astronomy-engine`).toBe(Astronomy.Elongation(BODY[w.name], d).visibility === 'evening');
            }
        }
    });

    it('the outer planets are retrograde at opposition and prograde at conjunction, the inner ones at inferior conjunction and not at superior', () => {
        const start = at('2026-01-01T00:00:00Z');
        for (const n of ['Mars', 'Jupiter', 'Saturn'] as const) {
            const opp = Astronomy.SearchRelativeLongitude(BODY[n], 0, start).date;
            const conj = Astronomy.SearchRelativeLongitude(BODY[n], 180, start).date;
            expect(wan(n, opp).retro, `${n} at opposition ${opp.toISOString()}`).toBe(true);
            expect(wan(n, opp).rate).toBeLessThan(0);
            expect(wan(n, conj).retro, `${n} at conjunction ${conj.toISOString()}`).toBe(false);
            expect(wan(n, conj).rate).toBeGreaterThan(0);
        }
        for (const n of ['Mercury', 'Venus'] as const) {
            const inferior = Astronomy.SearchRelativeLongitude(BODY[n], 0, start).date;
            const superior = Astronomy.SearchRelativeLongitude(BODY[n], 180, start).date;
            expect(wan(n, inferior).retro, `${n} at inferior conjunction`).toBe(true);
            expect(wan(n, superior).retro, `${n} at superior conjunction`).toBe(false);
        }
    });

    it('over one synodic loop the sign of the longitude rate flips exactly twice, and the retrograde stretch is as long as it is in the almanac', () => {
        const stretch = { Mercury: [18, 26], Venus: [38, 46], Mars: [55, 85], Jupiter: [105, 130], Saturn: [125, 150] } as const;     // days
        for (const n of PLANET_NAMES) {
            const t0 = Astronomy.SearchRelativeLongitude(BODY[n], 180, at('2026-01-01T00:00:00Z')).date;       // conjunction on the far side of the Sun: the middle of the long direct stretch,
            const t1 = Astronomy.SearchRelativeLongitude(BODY[n], 180, plus(t0, 20)).date;             // so one loop holds one whole retrograde stretch
            const days = Math.round((t1.getTime() - t0.getTime()) / DAY);
            let flips = 0, retro = 0, prev = wan(n, t0).retro;
            for (let k = 1; k <= days; k++) {
                const r = wan(n, plus(t0, k)).retro;
                if (r !== prev) flips++;
                if (r) retro++;
                prev = r;
            }
            expect(flips, `${n}: ${days} days from one alignment to the next`).toBe(2);
            expect(retro, `${n}: days retrograde`).toBeGreaterThanOrEqual(stretch[n][0]);
            expect(retro, `${n}: days retrograde`).toBeLessThanOrEqual(stretch[n][1]);
        }
    });

    it('the rate is the longitude change over a day, in degrees a day, and no planet is faster than Mercury\'s 2.3', () => {
        for (let k = 0; k < 60; k++) {
            const d = plus(at('2026-01-01T00:00:00Z'), k * 11);
            for (const w of wanderersAt(d)) {
                const next = pos(w.name, plus(d, 0.5)).lon, prev = pos(w.name, plus(d, -0.5)).lon;
                expect(w.rate).toBeCloseTo(signed(next - prev), 9);
                expect(Math.abs(w.rate), w.name).toBeLessThan(2.4);
                expect(w.retro).toBe(w.rate < 0);
            }
        }
    });
});

describe('planetMemo', () => {
    it('hands back the same answer for a second or so, and nothing is moved by more than a thousandth of a degree meanwhile', () => {
        expect(PLANET_MEMO_MS).toBeLessThanOrEqual(2000);
        const m = planetMemo();
        const t = at('2026-11-29T12:00:00Z');
        const first = m(t);
        expect(m(new Date(t.getTime() + 16))).toBe(first);
        expect(m(new Date(t.getTime() + PLANET_MEMO_MS - 1))).toBe(first);
        for (let k = 0; k < 73; k++) {                                          // a year in steps of five days: the worst a stale answer can be
            const d = plus(at('2026-01-01T00:00:00Z'), k * 5);
            for (const n of PLANET_NAMES) {
                const a = pos(n, d).lon, b = pos(n, new Date(d.getTime() + PLANET_MEMO_MS)).lon;
                expect(Math.abs(signed(b - a)), `${n} day ${k * 5}`).toBeLessThan(0.001);
            }
        }
    });

    it('is computed afresh whenever time moves at least that far: scrubbing and the DAY, MONTH and YEAR rates are never served stale', () => {
        const m = planetMemo();
        const t0 = at('2026-06-01T00:00:00Z').getTime();
        for (const stepMs of [PLANET_MEMO_MS, 5_000, 65_000, 1_900_000, 15_500_000]) {     // a frame at 1 s, 5 s, DAY (65 s), MONTH (31 min) and YEAR (4.3 h)
            for (let k = 0; k < 5; k++) {
                const d = new Date(t0 + k * stepMs);
                expect(m(d), `${stepMs} ms a frame`).toEqual(planetPositions(d));
            }
        }
    });

    it('goes back to the right answer when time jumps back', () => {
        const m = planetMemo();
        const a = at('2026-06-01T00:00:00Z'), b = at('2027-06-01T00:00:00Z');
        const first = m(a);
        m(b);
        expect(m(a)).toEqual(first);
    });
});
