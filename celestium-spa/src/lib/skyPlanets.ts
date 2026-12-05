import * as Astronomy from 'astronomy-engine';
import { constellationAtLongitude } from './sky';
import { memoByTime } from './skyMemo';
import type { Vec3 } from './vec';

// The five wanderers as the GPU landing shows them: where each is on the ecliptic as seen from the Earth, how far, how
// bright, and (for the Menu) how far from the Sun, in which sky, and whether it is running backwards. Pure, and on
// astronomy-engine only. Longitudes are the true ecliptic of date with light time and aberration, so a planet sits
// on the ring exactly where the Sun's own longitude (lib/sky.ts) would put it, and the two share one convention.

export const PLANET_NAMES = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] as const;
export type PlanetName = (typeof PLANET_NAMES)[number];

const BODY: Record<PlanetName, Astronomy.Body> = {
    Mercury: Astronomy.Body.Mercury, Venus: Astronomy.Body.Venus, Mars: Astronomy.Body.Mars,
    Jupiter: Astronomy.Body.Jupiter, Saturn: Astronomy.Body.Saturn,
};

export const LIGHT_MIN_PER_AU = 499.004783836 / 60;   // light-seconds in an AU (IAU), in minutes
// The fastest planet seen from the Earth (Mercury) moves about 2.3 degrees a day: in a second that is 0.00003 degrees,
// a thousandth of a pixel on the ring, so the GPU landing asks again only after this much model time (lib/skyMemo.ts).
// Faster time (scrubbing, DAY, MONTH, YEAR) moves further than this every frame and is always computed afresh.
export const PLANET_MEMO_MS = 1000;
const HALF_DAY = 0.5;                               // the longitude rate is the change over one day, centred on the instant

const RAD = Math.PI / 180;
const DAY_MS = 86400e3;
const norm360 = (x: number) => ((x % 360) + 360) % 360;
const signed180 = (x: number) => ((x % 360) + 540) % 360 - 180;

export interface PlanetPos {
    name: PlanetName;
    lon: number;        // geocentric ecliptic longitude of date, [0,360)
    lat: number;        // geocentric ecliptic latitude, degrees
    distAu: number;     // distance from the Earth, AU
    lightMin: number;   // the same in light-minutes: how old the light is
    mag: number;        // apparent visual magnitude (smaller is brighter)
}

export interface Wanderer extends PlanetPos {
    constellation: string;   // the 13 IAU sectors of lib/sky.ts, Ophiuchus included
    elong: number;           // angle from the Sun, 0..180
    evening: boolean;        // east of the Sun, so it sets after it: the evening sky (else the morning sky)
    rate: number;            // longitude change in degrees a day, negative when retrograde
    retro: boolean;
    below?: string;          // My Sky only: it is under the horizon, and when it comes up
}

const eclipticLon = (name: PlanetName, date: Date): number => norm360(Astronomy.Ecliptic(Astronomy.GeoVector(BODY[name], date, true)).elon);

// Visual magnitude by the same formulas astronomy-engine's Illumination() uses (Mallama and Hilton for Mercury and Venus,
// Schlyter's for Saturn with its rings), worked out here and not by calling it: Illumination() also carries the Sun's and
// the Moon's, and because the HUD shares astronomy-engine's one module, importing it adds 0.7 kB gzip to the main chunk
// that this lazy path would otherwise not cost. skyPlanets.test.ts holds the two equal to nine decimals.
// Adapted from astronomy-engine's Illumination(): MIT License, Copyright (c) 2019-2023 Don Cross,
// https://github.com/cosinekitty/astronomy
const MAG_POLY: Record<Exclude<PlanetName, 'Saturn'>, readonly [number, number, number, number]> = {
    Mercury: [-0.60, 4.98, -4.88, 3.02],
    Venus: [-4.47, 1.03, 0.57, 0.13],
    Mars: [-1.52, 1.60, 0, 0],
    Jupiter: [-9.40, 0.50, 0, 0],
};
const VENUS_THIN_CRESCENT_DEG = 163.6;
const VENUS_THIN_CRESCENT: readonly [number, number, number, number] = [0.98, -1.02, 0, 0];

function magnitude(name: PlanetName, date: Date): number {
    const hc = Astronomy.HelioVector(BODY[name], date);                       // Sun to planet
    const ec = Astronomy.HelioVector(Astronomy.Body.Earth, date);             // Sun to Earth
    const gc = new Astronomy.Vector(hc.x - ec.x, hc.y - ec.y, hc.z - ec.z, hc.t);
    const helio = hc.Length(), geo = gc.Length();
    const phase = Math.acos(Math.min(1, Math.max(-1, (gc.x * hc.x + gc.y * hc.y + gc.z * hc.z) / (helio * geo)))) / RAD;   // at the planet, between the Sun and the Earth
    let mag: number;
    if (name === 'Saturn') {                                                  // the rings: brighter the more open they are to us
        const e = Astronomy.Ecliptic(gc);
        const ir = 28.06 * RAD, node = (169.51 + 3.82e-5 * hc.t.tt) * RAD;
        const tilt = Math.asin(Math.sin(e.elat * RAD) * Math.cos(ir) - Math.cos(e.elat * RAD) * Math.sin(ir) * Math.sin(e.elon * RAD - node));
        const s = Math.sin(Math.abs(tilt));
        mag = -9.0 + 0.044 * phase + s * (-2.6 + 1.2 * s);
    } else {
        const [c0, c1, c2, c3] = name === 'Venus' && phase >= VENUS_THIN_CRESCENT_DEG ? VENUS_THIN_CRESCENT : MAG_POLY[name];
        const x = phase / 100;
        mag = c0 + x * (c1 + x * (c2 + x * c3));
    }
    return mag + 5 * Math.log10(helio * geo);
}

// Where each planet is, and how bright: the part the ring needs every frame.
export function planetPositions(date: Date): PlanetPos[] {
    return PLANET_NAMES.map(name => {
        const v = Astronomy.GeoVector(BODY[name], date, true);
        const e = Astronomy.Ecliptic(v);
        const distAu = v.Length();
        return { name, lon: norm360(e.elon), lat: e.elat, distAu, lightMin: distAu * LIGHT_MIN_PER_AU, mag: magnitude(name, date) };
    });
}

// Everything the Menu says about each planet at the instant it shows: positions, plus the angle from the Sun, which
// sky it is in, and the sign of the longitude rate (two more positions a planet, so not asked for every frame).
export function wanderersAt(date: Date): Wanderer[] {
    const sun = Astronomy.SunPosition(date);
    const t = date.getTime();
    const after = new Date(t + HALF_DAY * DAY_MS), before = new Date(t - HALF_DAY * DAY_MS);
    return planetPositions(date).map(p => {
        const dLon = signed180(p.lon - sun.elon);
        const cos = Math.sin(p.lat * RAD) * Math.sin(sun.elat * RAD) + Math.cos(p.lat * RAD) * Math.cos(sun.elat * RAD) * Math.cos(dLon * RAD);
        const rate = signed180(eclipticLon(p.name, after) - eclipticLon(p.name, before)) / (2 * HALF_DAY);
        return {
            ...p,
            constellation: constellationAtLongitude(p.lon),
            elong: Math.acos(Math.min(1, Math.max(-1, cos))) / RAD,
            evening: dLon > 0,
            rate,
            retro: rate < 0,
        };
    });
}

// The planets' positions, asked again only when the time has moved by PLANET_MEMO_MS.
export const planetMemo = (): ((date: Date) => PlanetPos[]) => memoByTime(planetPositions, PLANET_MEMO_MS);

// Where on the ring (a unit vector in the scene's ecliptic frame, x toward the March equinox): on the plane
// whatever the latitude, like the Sun, so the longitude is all the ring shows.
export const planetDir = (lon: number): Vec3 => [Math.cos(lon * RAD), Math.sin(lon * RAD), 0];
