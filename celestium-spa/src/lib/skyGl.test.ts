import { describe, it, expect } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import { skyAt } from './sky';
import { angleDeg, cross, dot, length, lonLatDeg, mat3Apply, mat3Mul, mat3Transpose } from './vec';
import type { Mat3, Vec3 } from './vec';
import {
    MOON_EARTH_RATIO, earthOrientation, earthshine, eqjToScene, galacticToScene, geoToEarthFixed,
    moonState, sunDirection,
} from './skyGl';

const RAD = Math.PI / 180;
const DATE = new Date('2026-11-27T21:30:00Z');
const circ = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const col = (m: Mat3, i: number): Vec3 => [m[3 * i], m[3 * i + 1], m[3 * i + 2]];
const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// A proper rotation: MᵀM = I and det = +1.
function expectRotation(m: Mat3) {
    const p = mat3Mul(mat3Transpose(m), m);
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let i = 0; i < 9; i++) expect(Math.abs(p[i] - I[i])).toBeLessThan(1e-12);
    expect(dot(cross(col(m, 0), col(m, 1)), col(m, 2))).toBeCloseTo(1, 12);
}

// Equatorial (RA, Dec) to ecliptic (lon, lat) for a given obliquity: standard textbook formula,
// kept independent of astronomy-engine on purpose.
function eqToEcl(raDeg: number, decDeg: number, epsDeg: number) {
    const a = raDeg * RAD, d = decDeg * RAD, e = epsDeg * RAD;
    const lon = Math.atan2(Math.sin(a) * Math.cos(e) + Math.tan(d) * Math.sin(e), Math.cos(a)) / RAD;
    const lat = Math.asin(Math.sin(d) * Math.cos(e) - Math.cos(d) * Math.sin(e) * Math.sin(a)) / RAD;
    return { lon: ((lon % 360) + 360) % 360, lat };
}

function lunarApsis(kind: Astronomy.ApsisKind): Date {
    let a = Astronomy.SearchLunarApsis(new Date('2026-11-01T00:00:00Z'));
    while (a.kind !== kind) a = Astronomy.NextLunarApsis(a);
    return a.time.date;
}

describe('constants', () => {
    it('the Moon is 0.273 of the Earth in radius', () => expect(MOON_EARTH_RATIO).toBeCloseTo(0.273, 3));
});

describe('geoToEarthFixed', () => {
    it('lat/lon (0,0) is +x, (0,90E) is +y, the north pole is +z', () => {
        expect(angleDeg(geoToEarthFixed(0, 0), [1, 0, 0])).toBeLessThan(1e-9);
        expect(angleDeg(geoToEarthFixed(0, 90), [0, 1, 0])).toBeLessThan(1e-9);
        expect(angleDeg(geoToEarthFixed(90, 0), [0, 0, 1])).toBeLessThan(1e-9);
    });
    it('returns a unit vector for Paris (48.86 N, 2.35 E)', () => {
        expect(length(geoToEarthFixed(48.86, 2.35))).toBeCloseTo(1, 12);
    });
});

describe('earthOrientation', () => {
    const eo = earthOrientation(DATE);

    it('is a proper rotation', () => expectRotation(eo.matrix));

    it('the north pole is tilted from the ecliptic pole by the true obliquity (23.4°)', () => {
        expect(eo.obliquityDeg).toBeGreaterThan(23.4);
        expect(eo.obliquityDeg).toBeLessThan(23.47);
        expect(Math.abs(angleDeg(eo.axis, [0, 0, 1]) - eo.obliquityDeg)).toBeLessThan(1e-9);
    });

    it('the pole leans toward ecliptic longitude 90° (x stays on the equinox line)', () => {
        expect(Math.abs(eo.axis[0])).toBeLessThan(1e-9);
        expect(eo.axis[1]).toBeGreaterThan(0.39);
    });

    it('axis is the third column of the matrix', () => {
        expect(angleDeg(eo.axis, col(eo.matrix, 2))).toBeLessThan(1e-9);
    });

    it('GAST advances east at 15.04° per hour', () => {
        const d = (h: number) => earthOrientation(new Date(DATE.getTime() + h * 3600e3)).gastDeg - eo.gastDeg;
        const dh = ((d(1) + 540) % 360) - 180;
        expect(dh).toBeGreaterThan(15.0);
        expect(dh).toBeLessThan(15.08);
    });

    it('one sidereal day (86164.0905 s) brings the Earth back to the same orientation', () => {
        const later = earthOrientation(new Date(DATE.getTime() + 86164.0905e3));
        expect(angleDeg(col(later.matrix, 0), col(eo.matrix, 0))).toBeLessThan(0.01);
        expect(circ(later.gastDeg, eo.gastDeg)).toBeLessThan(0.01);
    });

    it('the sub-solar point (Dec, RA - GAST) maps onto the Sun vector', () => {
        const eq = Astronomy.Equator(Astronomy.Body.Sun, DATE, new Astronomy.Observer(0, 0, 0), true, true);
        const gast = Astronomy.SiderealTime(DATE) * 15;
        const subSolar = geoToEarthFixed(eq.dec, eq.ra * 15 - gast);
        expect(angleDeg(mat3Apply(eo.matrix, subSolar), sunDirection(DATE))).toBeLessThan(0.02);
    });

    it('at the March equinox, 12:00 UTC puts the sub-solar point near the equator and Greenwich', () => {
        const d = new Date('2026-03-20T12:00:00Z');
        const earthFixedSun = mat3Apply(mat3Transpose(earthOrientation(d).matrix), sunDirection(d));
        const { lon, lat } = lonLatDeg(earthFixedSun);
        expect(Math.abs(lat)).toBeLessThan(0.5);
        expect(circ(lon, 0)).toBeLessThan(5); // equation of time is at most 4.1° of longitude
    });
});

describe('sunDirection', () => {
    it('is a unit vector in the ecliptic of date, agreeing with skyAt', () => {
        const s = sunDirection(DATE);
        expect(length(s)).toBeCloseTo(1, 12);
        const { lon, lat } = lonLatDeg(s);
        expect(circ(lon, skyAt(DATE).sunLon)).toBeLessThan(0.005);
        expect(Math.abs(lat)).toBeLessThan(0.01);
    });
});

describe('earthshine', () => {
    it('is full at new Moon, half at the quarters and zero at full Moon', () => {
        expect(earthshine(0)).toBeCloseTo(1, 12);
        expect(earthshine(90)).toBeCloseTo(0.5, 12);
        expect(earthshine(270)).toBeCloseTo(0.5, 12);
        expect(earthshine(180)).toBeCloseTo(0, 12);
    });
    it('falls monotonically from new to full', () => {
        let prev = earthshine(0);
        for (let e = 10; e <= 180; e += 10) { const v = earthshine(e); expect(v).toBeLessThan(prev); prev = v; }
    });
});

describe('moonState', () => {
    const ms = moonState(DATE);

    it('points at the Moon in the ecliptic of date, agreeing with skyAt', () => {
        expect(length(ms.dir)).toBeCloseTo(1, 12);
        const { lon, lat } = lonLatDeg(ms.dir);
        expect(circ(lon, skyAt(DATE).moonLon)).toBeLessThan(0.02);
        expect(Math.abs(lat)).toBeLessThan(5.4);
        expect(ms.distKm).toBeGreaterThan(356000);
        expect(ms.distKm).toBeLessThan(407000);
    });

    it('is a proper rotation', () => expectRotation(ms.matrix));

    it('the sub-Earth point (libration lat/lon) faces the Earth', () => {
        const toEarth = mat3Apply(ms.matrix, geoToEarthFixed(ms.libLat, ms.libLon));
        // vector distance, not acos: acos(1 - 1e-16) turns rounding noise into ~1e-6°
        expect(length(sub(toEarth, neg(ms.dir)))).toBeLessThan(1e-12);
    });

    it('the lunar pole stays within 2° of the ecliptic pole (Cassini state)', () => {
        for (const d of ['2026-11-27T00:00:00Z', '2026-12-05T06:00:00Z', '2027-01-02T12:00:00Z', '2027-06-30T18:00:00Z']) {
            expect(angleDeg(col(moonState(new Date(d)).matrix, 2), [0, 0, 1])).toBeLessThan(2);
        }
    });

    it('libration in longitude is east-positive: positive after perigee, negative after apogee', () => {
        const afterPerigee = moonState(new Date(lunarApsis(Astronomy.ApsisKind.Pericenter).getTime() + 6.8 * 86400e3));
        const afterApogee = moonState(new Date(lunarApsis(Astronomy.ApsisKind.Apocenter).getTime() + 6.8 * 86400e3));
        expect(afterPerigee.libLon).toBeGreaterThan(4);
        expect(afterApogee.libLon).toBeLessThan(-4);
    });

    it('libration in latitude is north-positive: a Moon far north of the ecliptic shows its south side', () => {
        let north = DATE, south = DATE;
        const best = [-99, 99];
        for (let h = 0; h < 30 * 24; h += 6) {
            const d = new Date(Date.UTC(2026, 10, 1) + h * 3600e3);
            const mlat = Astronomy.Libration(d).mlat;
            if (mlat > best[0]) { best[0] = mlat; north = d; }
            if (mlat < best[1]) { best[1] = mlat; south = d; }
        }
        expect(best[0]).toBeGreaterThan(4.5);
        expect(moonState(north).libLat).toBeLessThan(0);
        expect(moonState(south).libLat).toBeGreaterThan(0);
    });

    it('earthshine matches the phase from skyAt', () => {
        expect(ms.earthshine).toBeCloseTo(earthshine(skyAt(DATE).elong), 6);
    });
});

describe('sky frames', () => {
    it('eqjToScene puts the J2000 celestial pole one obliquity from the ecliptic pole', () => {
        const pole = mat3Apply(eqjToScene(DATE), [0, 0, 1]);
        expect(Math.abs(angleDeg(pole, [0, 0, 1]) - 23.44)).toBeLessThan(0.02);
    });

    it('eqjToScene puts the J2000 equinox ~0.376° east of the equinox of date by late 2026 (precession)', () => {
        // The equinox of date has slid west along the ecliptic, so a fixed point gains longitude.
        const { lon } = lonLatDeg(mat3Apply(eqjToScene(DATE), [1, 0, 0]));
        expect(circ(lon, 0.3758)).toBeLessThan(0.02);
    });

    it('the galactic centre sits at ecliptic (266.84°, -5.55°) at J2000', () => {
        const j2000 = new Date('2000-01-01T12:00:00Z');
        const want = eqToEcl(266.40499, -28.93617, 23.4392911);
        const got = lonLatDeg(mat3Apply(galacticToScene(j2000), [1, 0, 0]));
        expect(circ(got.lon, want.lon)).toBeLessThan(0.02);
        expect(Math.abs(got.lat - want.lat)).toBeLessThan(0.02);
    });

    it('the galactic centre moves along the ecliptic with precession', () => {
        const j2000 = lonLatDeg(mat3Apply(galacticToScene(new Date('2000-01-01T12:00:00Z')), [1, 0, 0]));
        const now = lonLatDeg(mat3Apply(galacticToScene(DATE), [1, 0, 0]));
        expect(Math.abs(circ(now.lon, j2000.lon) - 0.3758)).toBeLessThan(0.02);
    });

    it('galacticToScene is a proper rotation', () => expectRotation(galacticToScene(DATE)));
});

describe('finite far beyond the old equinox table', () => {
    it.each(['1999-12-31T00:00:00Z', '2031-06-01T00:00:00Z', '2100-01-01T00:00:00Z', '2200-07-01T00:00:00Z'])(
        'every model output is finite and rotations stay proper at %s', iso => {
            const d = new Date(iso);
            const eo = earthOrientation(d), ms = moonState(d);
            for (const v of [eo.gastDeg, eo.obliquityDeg, ...eo.matrix, ...sunDirection(d), ...ms.dir, ...ms.matrix,
                ms.distKm, ms.libLat, ms.libLon, ms.earthshine, ...eqjToScene(d), ...galacticToScene(d)]) {
                expect(Number.isFinite(v)).toBe(true);
            }
            expectRotation(eo.matrix);
            expectRotation(ms.matrix);
        });
});

describe('earthOrientation with a held spin angle (MONTH and YEAR pin the wheel)', () => {
    const d = new Date('2027-03-03T05:00:00Z');
    it('the natural angle gives the same matrix as no override', () => {
        const natural = earthOrientation(d);
        expect(earthOrientation(d, natural.gastDeg).matrix).toEqual(natural.matrix);
    });
    it('another angle turns the Earth about its own axis and nothing else', () => {
        const natural = earthOrientation(d);
        const held = earthOrientation(d, natural.gastDeg + 90);
        expect(held.gastDeg).toBe(natural.gastDeg);                       // gastDeg stays the true sidereal angle
        expect(angleDeg(held.axis, natural.axis)).toBeLessThan(1e-9);     // the axis (tilt) does not move
        const ex: Vec3 = [1, 0, 0];                                       // Earth-fixed x: the meridian of longitude 0
        const a = mat3Apply(natural.matrix, ex), b = mat3Apply(held.matrix, ex);
        expect(angleDeg(a, b)).toBeCloseTo(90, 6);
    });
});
