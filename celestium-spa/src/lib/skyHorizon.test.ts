import * as Astronomy from 'astronomy-engine';
import { describe, it, expect } from 'vitest';
import { altAz, horizonDir, horizonFrame, topocentric } from './skyHorizon';
import { earthOrientation, eqjToScene, moonState, sunDirection } from './skyGl';
import { PLANET_NAMES, planetPositions } from './skyPlanets';
import { angleDeg, mat3Apply } from './vec';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;
const PINS = [
    { place: 'Paris', lat: 48.8566, lon: 2.3522 },
    { place: 'Sydney', lat: -33.8688, lon: 151.2093 },
    { place: 'Quito', lat: -0.1807, lon: -78.4678 },
    { place: 'Longyearbyen', lat: 78.2232, lon: 15.6267 },
    { place: 'near the south pole', lat: -89.5, lon: 40 },
];
const INSTANTS = ['2026-03-20T12:00:00Z', '2026-12-04T21:00:00Z', '2027-01-06T11:00:00Z', '2027-06-21T00:30:00Z', '2028-09-10T05:45:00Z']
    .map(s => new Date(s));

// A point at an altitude and azimuth as a vector in (east, north, up) components, so two answers can be compared by their
// separation (azimuth alone is meaningless near the zenith).
const local = (alt: number, az: number): Vec3 => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)];

// astronomy-engine's own topocentric, unrefracted horizon coordinates
function theirs(body: Astronomy.Body, date: Date, lat: number, lon: number): Vec3 {
    const observer = new Astronomy.Observer(lat, lon, 0);
    const eq = Astronomy.Equator(body, date, observer, true, true);
    const h = Astronomy.Horizon(date, observer, eq.ra, eq.dec);
    return local(h.altitude, h.azimuth);
}

// the worst separation between ours and theirs over every pin and instant, in degrees
function worst(ours: (date: Date, up: Vec3) => Vec3, body: Astronomy.Body): number {
    let max = 0;
    for (const { lat, lon } of PINS) {
        for (const date of INSTANTS) {
            const h = horizonFrame(earthOrientation(date).matrix, lat, lon);
            const p = altAz(h, ours(date, h.up));
            max = Math.max(max, angleDeg(local(p.alt, p.az), theirs(body, date, lat, lon)));
        }
    }
    return max;
}

const eclipticDir = (lonDeg: number, latDeg: number): Vec3 => [Math.cos(latDeg * RAD) * Math.cos(lonDeg * RAD), Math.cos(latDeg * RAD) * Math.sin(lonDeg * RAD), Math.sin(latDeg * RAD)];

describe('the horizon frame at the pin, against astronomy-engine', () => {
    it('puts the Sun within 0.2 degrees', () => {
        expect(worst(date => sunDirection(date), Astronomy.Body.Sun)).toBeLessThan(0.2);
    });

    it('puts the five planets within 0.2 degrees', () => {
        for (const [i, name] of PLANET_NAMES.entries()) {
            const body = Astronomy.Body[name as keyof typeof Astronomy.Body];
            expect(worst(date => eclipticDir(planetPositions(date)[i].lon, planetPositions(date)[i].lat), body), name).toBeLessThan(0.2);
        }
    });

    it('puts the Moon within 0.3 degrees once its parallax is applied', () => {
        const ours = (date: Date, up: Vec3) => { const m = moonState(date); return topocentric(m.dir, m.distKm, up); };
        expect(worst(ours, Astronomy.Body.Moon)).toBeLessThan(0.3);
    });

    it('needs that parallax: seen from the centre of the Earth the Moon would be most of a degree off', () => {
        expect(worst(date => moonState(date).dir, Astronomy.Body.Moon)).toBeGreaterThan(0.7);
    });

    it('turns the catalogue stars the same way', () => {
        const STARS = [{ ra: 6.7525, dec: -16.716 }, { ra: 2.5303, dec: 89.264 }, { ra: 18.6156, dec: 38.784 }, { ra: 14.6601, dec: -60.834 }];
        for (const { lat, lon } of PINS) {
            for (const date of INSTANTS) {
                const h = horizonFrame(earthOrientation(date).matrix, lat, lon);
                for (const s of STARS) {
                    const eqj = eclipticDir(s.ra * 15, s.dec);   // the same spherical form, on the J2000 equator
                    const p = altAz(h, mat3Apply(eqjToScene(date), eqj));
                    const eqd = Astronomy.EquatorFromVector(Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(date), new Astronomy.Vector(...eqj, Astronomy.MakeTime(date))));
                    const t = Astronomy.Horizon(date, new Astronomy.Observer(lat, lon, 0), eqd.ra, eqd.dec);
                    expect(angleDeg(local(p.alt, p.az), local(t.altitude, t.azimuth))).toBeLessThan(0.05);
                }
            }
        }
    });
});

describe('horizonFrame, altAz and horizonDir', () => {
    const h = horizonFrame(earthOrientation(INSTANTS[1]).matrix, 48.8566, 2.3522);

    it('is a right-handed set of unit vectors: east, north, up', () => {
        expect(angleDeg(h.east, h.north)).toBeCloseTo(90, 6);
        expect(angleDeg(h.north, h.up)).toBeCloseTo(90, 6);
        expect(angleDeg(h.up, h.east)).toBeCloseTo(90, 6);
        const upFromEastNorth: Vec3 = [h.east[1] * h.north[2] - h.east[2] * h.north[1], h.east[2] * h.north[0] - h.east[0] * h.north[2], h.east[0] * h.north[1] - h.east[1] * h.north[0]];
        expect(angleDeg(upFromEastNorth, h.up)).toBeCloseTo(0, 5);
    });

    it('reads azimuth from north through east', () => {
        expect(altAz(h, h.north)).toMatchObject({ az: expect.closeTo(0, 6), alt: expect.closeTo(0, 6) });
        expect(altAz(h, h.east).az).toBeCloseTo(90, 6);
        expect(altAz(h, h.up).alt).toBeCloseTo(90, 5);
    });

    it('goes back from altitude and azimuth to the direction', () => {
        for (const [alt, az] of [[0, 180], [37.5, 215], [-12, 3], [89, 90]]) {
            const p = altAz(h, horizonDir(h, alt, az));
            expect(p.alt).toBeCloseTo(alt, 6);
            expect(p.az).toBeCloseTo(az, 6);
        }
    });
});
