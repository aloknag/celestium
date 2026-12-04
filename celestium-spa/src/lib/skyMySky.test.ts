import * as Astronomy from 'astronomy-engine';
import { describe, it, expect } from 'vitest';
import { daylight, defaultLook, dragLook, easeLook, keyLook, lookName, onGround, riseInMs, riseText, scrubSign, skyFov, skyNote, skyView, toScreen } from './skyMySky';
import { altAz, horizonDir, horizonFrame } from './skyHorizon';
import type { Horizon } from './skyHorizon';
import { earthOrientation, eqjToScene } from './skyGl';
import { planetPositions } from './skyPlanets';
import { mat3Apply } from './vec';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;
const AT = new Date('2026-12-04T19:00:00Z');
const PARIS = { lat: 48.8566, lon: 2.3522 };
const SYDNEY = { lat: -33.8688, lon: 151.2093 };
const frameAt = (p: { lat: number; lon: number }, d = AT): Horizon => horizonFrame(earthOrientation(d).matrix, p.lat, p.lon);
const SIZES: Array<[number, number]> = [[1280, 800], [1920, 1080], [844, 390], [390, 844], [320, 568], [768, 1024]];

describe('defaultLook and the field of view', () => {
    it('faces south from the northern hemisphere and north from the southern one', () => {
        expect(defaultLook(PARIS.lat, 1280, 800).az).toBe(180);
        expect(defaultLook(SYDNEY.lat, 1280, 800).az).toBe(0);
    });
    it('is wide across a screen and never more than 100 degrees tall on a phone', () => {
        const wide = skyFov(1280, 800), phone = skyFov(390, 844);
        expect(2 * Math.atan(wide.tanX) / RAD).toBeGreaterThan(95);
        expect(phone.fovYDeg).toBeLessThanOrEqual(100.001);
        for (const [w, h] of SIZES) {
            const f = skyFov(w, h);
            expect(f.tanX / f.tanY).toBeCloseTo(w / h, 9);
            expect(2 * Math.atan(f.tanX) / RAD).toBeGreaterThan(55);
            expect(f.focalPx).toBeCloseTo(h / 2 / f.tanY, 6);
        }
    });
    it('puts the horizon low on every screen: between two thirds and four fifths of the way down', () => {
        for (const [w, h] of SIZES) {
            const frame = frameAt(PARIS);
            const look = defaultLook(PARIS.lat, w, h);
            const p = toScreen(skyView(frame, look, w, h), horizonDir(frame, 0, look.az), w, h);
            expect(p.front).toBe(true);
            expect(p.x).toBeCloseTo(w / 2, 3);
            expect(p.y / h).toBeGreaterThan(0.66);
            expect(p.y / h).toBeLessThan(0.8);
        }
    });
});

describe('skyView: the observer looks outward', () => {
    const frame = frameAt(PARIS);
    const view = skyView(frame, { az: 180, alt: 25 }, 1280, 800);
    const at = (alt: number, az: number) => toScreen(view, horizonDir(frame, alt, az), 1280, 800);

    it('has east on the left and west on the right when facing south, with the zenith up', () => {
        expect(at(20, 150).x).toBeLessThan(640);                        // south-south-east
        expect(at(20, 210).x).toBeGreaterThan(640);                     // south-south-west
        expect(at(50, 180).y).toBeLessThan(at(25, 180).y);
        expect(at(25, 180)).toMatchObject({ x: expect.closeTo(640, 3), y: expect.closeTo(400, 3), front: true });
    });
    it('knows what is behind', () => {
        expect(at(10, 0).front).toBe(false);
    });
    it('looks straight up without losing its footing', () => {
        const up = skyView(frame, { az: 180, alt: 90 }, 1280, 800);
        expect(toScreen(up, horizonDir(frame, 90, 0), 1280, 800)).toMatchObject({ x: expect.closeTo(640, 3), y: expect.closeTo(400, 3) });
        expect(toScreen(up, horizonDir(frame, 60, 180), 1280, 800).y).toBeGreaterThan(400);    // south is towards the bottom
        for (const n of [...up.right, ...up.up, ...up.vp]) expect(Number.isFinite(n)).toBe(true);
    });
    it('tells the ground from the sky', () => {
        expect(onGround(view, 640, 795, frame.up, 1280, 800)).toBe(true);
        expect(onGround(view, 640, 20, frame.up, 1280, 800)).toBe(false);
        const p = at(0, 180);
        expect(onGround(view, 640, p.y + 3, frame.up, 1280, 800)).toBe(true);
        expect(onGround(view, 640, p.y - 3, frame.up, 1280, 800)).toBe(false);
    });
});

describe('looking around', () => {
    const frame = frameAt(PARIS);
    const [w, h] = [1280, 800];
    const centreAfter = (look: { az: number; alt: number }, dx: number, dy: number) => {
        const before = horizonDir(frame, look.alt, look.az);
        const next = dragLook(look, dx, dy, skyFov(w, h).focalPx);
        return toScreen(skyView(frame, next, w, h), before, w, h);
    };
    it('drags the sky with the finger', () => {
        const x = centreAfter({ az: 180, alt: 20 }, 40, 0);
        expect(x.x - 640).toBeGreaterThan(34);
        expect(x.x - 640).toBeLessThan(46);
        const y = centreAfter({ az: 180, alt: 20 }, 0, 40);
        expect(y.y - 400).toBeGreaterThan(36);
        expect(y.y - 400).toBeLessThan(44);
    });
    it('keeps between the horizon and the zenith', () => {
        expect(dragLook({ az: 180, alt: 5 }, 0, -4000, 500).alt).toBe(0);
        expect(dragLook({ az: 180, alt: 85 }, 0, 4000, 500).alt).toBe(90);
        expect(dragLook({ az: 3, alt: 10 }, 200, 0, 500).az).toBeGreaterThan(180);          // wraps round through north
    });
    it('turns with Shift and the arrows', () => {
        expect(keyLook({ az: 180, alt: 20 }, 'ArrowRight')).toEqual({ az: 190, alt: 20 });
        expect(keyLook({ az: 0, alt: 20 }, 'ArrowLeft')).toEqual({ az: 350, alt: 20 });
        expect(keyLook({ az: 180, alt: 20 }, 'ArrowUp').alt).toBeGreaterThan(20);
        expect(keyLook({ az: 180, alt: 3 }, 'ArrowDown').alt).toBe(0);
        expect(keyLook({ az: 180, alt: 89 }, 'ArrowUp').alt).toBe(90);
    });
    it('eases the short way round', () => {
        expect(easeLook({ az: 350, alt: 0 }, { az: 10, alt: 20 }, 0.5)).toEqual({ az: 0, alt: 10 });
        expect(easeLook({ az: 10, alt: 0 }, { az: 350, alt: 0 }, 1).az).toBe(350);
    });
});

describe('turning time on the ground', () => {
    // As time goes on, the sky near the horizon in front of you moves one way across the screen; dragging the ground that
    // way goes forward in time.
    const motion = (p: { lat: number; lon: number }, az: number) => {
        const f = frameAt(p);
        const view = skyView(f, { az, alt: 10 }, 1280, 800);
        const star = horizonDir(f, 3, az);
        const later = frameAt(p, new Date(AT.getTime() + 600_000));
        // the same star ten minutes later, expressed in the horizon of now
        const a = altAz(later, star);
        const there = horizonDir(f, a.alt, a.az);
        return toScreen(view, there, 1280, 800).x - toScreen(view, star, 1280, 800).x;
    };
    it('is rightward from the north and leftward from the south, whatever way you face', () => {
        for (const az of [180, 0, 90, 270]) {
            expect(Math.sign(motion(PARIS, az)), `Paris az ${az}`).toBe(scrubSign(PARIS.lat));
            expect(Math.sign(motion(SYDNEY, az)), `Sydney az ${az}`).toBe(scrubSign(SYDNEY.lat));
        }
        expect(scrubSign(PARIS.lat)).toBe(1);
        expect(scrubSign(SYDNEY.lat)).toBe(-1);
        expect(scrubSign(0)).toBe(1);
    });
});

describe('daylight', () => {
    it('is night below -18 degrees and a full muted day above +8', () => {
        expect(daylight(-19)).toEqual({ day: 0, dusk: 0, stars: 1, milkyWay: 1 });
        const noon = daylight(30);
        expect(noon).toEqual({ day: 1, dusk: 0, stars: 0, milkyWay: 0 });
    });
    it('changes smoothly and in one direction', () => {
        let prev = daylight(-20);
        for (let a = -20; a <= 20; a += 0.25) {
            const d = daylight(a);
            expect(d.day).toBeGreaterThanOrEqual(prev.day);
            expect(d.stars).toBeLessThanOrEqual(prev.stars);
            expect(d.milkyWay).toBeLessThanOrEqual(prev.milkyWay);
            for (const k of ['day', 'dusk', 'stars', 'milkyWay'] as const) expect(Math.abs(d[k] - prev[k])).toBeLessThan(0.08);
            prev = d;
        }
        expect(daylight(-3).dusk).toBeGreaterThan(0.6);
        expect(daylight(-8).stars).toBeLessThan(1);
        expect(daylight(-8).stars).toBeGreaterThan(0);
    });
});

describe('the words', () => {
    it('names the way you look', () => {
        expect(lookName({ az: 180, alt: 20 })).toBe('south');
        expect(lookName({ az: 22.4, alt: 0 })).toBe('north');
        expect(lookName({ az: 22.6, alt: 0 })).toBe('north-east');
        expect(lookName({ az: 340, alt: 0 })).toBe('north');
        expect(lookName({ az: 270, alt: 69 })).toBe('west');
        expect(lookName({ az: 270, alt: 72 })).toBe('up');
    });
    it('says where you stand and which way, and when daylight hides the stars', () => {
        expect(skyNote({ az: 180, alt: 20 }, 'default', -30)).toBe('Looking south from Paris');
        expect(skyNote({ az: 0, alt: 80 }, 'mine', -2)).toBe('Looking up from your location');
        expect(skyNote({ az: 90, alt: 20 }, 'pin', 12)).toBe('Looking east from your pin · daylight hides the stars');
    });
});

describe('when a planet rises', () => {
    // check against astronomy-engine: at the time we give, it is on the horizon and coming up
    const altitudeOf = (body: Astronomy.Body, d: Date, p: { lat: number; lon: number }) => {
        const obs = new Astronomy.Observer(p.lat, p.lon, 0);
        const eq = Astronomy.Equator(body, d, obs, true, true);
        return Astronomy.Horizon(d, obs, eq.ra, eq.dec).altitude;
    };
    it('finds the next time it reaches the horizon, to within a few minutes', () => {
        let checked = 0;
        for (const p of [PARIS, SYDNEY]) {
            const f = frameAt(p);
            for (const [i, name] of ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'].entries()) {
                const pos = planetPositions(AT)[i];
                const dir: Vec3 = [Math.cos(pos.lat * RAD) * Math.cos(pos.lon * RAD), Math.cos(pos.lat * RAD) * Math.sin(pos.lon * RAD), Math.sin(pos.lat * RAD)];
                const now = altAz(f, dir);
                if (now.alt >= 0) continue;
                const ms = riseInMs(now, p.lat);
                expect(ms).not.toBeNull();
                const body = Astronomy.Body[name as keyof typeof Astronomy.Body];
                const then = new Date(AT.getTime() + (ms as number));
                expect(Math.abs(altitudeOf(body, then, p)), name).toBeLessThan(1);
                expect(altitudeOf(body, new Date(then.getTime() + 20 * 60_000), p)).toBeGreaterThan(altitudeOf(body, then, p));
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(2);
    });
    it('has no answer for something that never comes up at that latitude', () => {
        const f = horizonFrame(earthOrientation(AT).matrix, 80, 0);
        const southPoleish = mat3Apply(eqjToScene(AT), [0, 0, -1]);   // the south celestial pole
        expect(riseInMs(altAz(f, southPoleish), 80)).toBeNull();
    });
    it('says it in hours and minutes', () => {
        expect(riseText(null)).toBe('does not rise here today');
        expect(riseText(3 * 3600_000 + 18 * 60_000)).toBe('rises in 3 h 20 min');
        expect(riseText(40 * 60_000)).toBe('rises in 40 min');
        expect(riseText(2 * 3600_000 + 2 * 60_000)).toBe('rises in 2 h');
        expect(riseText(60_000)).toBe('rises in 5 min');
    });
});
