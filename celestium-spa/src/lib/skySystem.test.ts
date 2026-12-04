import { describe, it, expect } from 'vitest';
import { ORBIT_BODIES, PERIOD_DAYS, compressAu, helio, orbitPoints, sightLine, squeeze, systemFit, systemFraming, systemNote, systemPose, systemStage } from './skySystem';
import { buildView } from './skyCamera';
import { project } from './mat4';
import { sunDirection } from './skyGl';
import { PLANET_NAMES, planetPositions } from './skyPlanets';
import { overlayRects } from './skyOverlayModel';
import { length, lonLatDeg, normalize } from './vec';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;
const DAY = 86400e3;
const INSTANTS = ['2026-12-04T12:00:00Z', '2027-02-19T00:00:00Z', '2027-06-21T06:00:00Z', '2028-01-15T18:00:00Z', '2028-10-02T03:00:00Z'].map((s) => new Date(s));
const OPPOSITION = Date.parse('2027-02-19T16:00:00Z');              // Mars
const turn = (a: number, b: number) => ((a - b + 540) % 360) - 180;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const gap = (a: Vec3, b: Vec3) => length(sub(a, b));

describe('heliocentric positions', () => {
    it('put the Earth opposite the Sun: its longitude is the Sun\'s plus 180 degrees, to within aberration', () => {
        for (const d of INSTANTS) expect(Math.abs(turn(lonLatDeg(helio('Earth', d)).lon, lonLatDeg(sunDirection(d)).lon + 180))).toBeLessThan(0.01);
    });
    it('rebuild the planets\' geocentric longitudes of Wave B to within 0.05 degrees', () => {
        let worst = 0;
        for (const d of INSTANTS) {
            const earth = helio('Earth', d), seen = planetPositions(d);
            PLANET_NAMES.forEach((n, i) => { worst = Math.max(worst, Math.abs(turn(lonLatDeg(sub(helio(n, d), earth)).lon, seen[i].lon))); });
        }
        expect(worst).toBeLessThan(0.05);
        expect(worst).toBeGreaterThan(0);                 // they are separate routes: light time and aberration apart
    });
});

describe('the squeeze of distances', () => {
    it('keeps the order: farther is farther, all inside the ring, nothing through the Sun', () => {
        let prev = 0;
        for (let au = 0.25; au <= 11; au += 0.05) { const r = compressAu(au); expect(r).toBeGreaterThan(prev); prev = r; }
        expect(compressAu(0.387)).toBeGreaterThan(0.08);
        expect(compressAu(10.1)).toBeLessThan(0.75);
    });
    it('keeps the direction from the Sun', () => {
        const v: Vec3 = [0.3, -1.2, 0.05];
        expect(gap(normalize(squeeze(v)), normalize(v))).toBeLessThan(1e-12);
        expect(length(squeeze(v))).toBeCloseTo(compressAu(length(v)), 12);
    });
});

describe('orbits', () => {
    const at = INSTANTS[0];
    it('close: one period of samples comes back to where it started', () => {
        for (const body of ORBIT_BODIES) {
            const pts = orbitPoints(body, at, 90);
            expect(pts).toHaveLength(90);
            const steps = pts.slice(1).map((p, i) => gap(p, pts[i]));
            expect(gap(pts[89], pts[0]), body).toBeLessThan(1.6 * Math.max(...steps));
            const start = helio(body, new Date(at.getTime() - (PERIOD_DAYS[body] / 2) * DAY)), end = helio(body, new Date(at.getTime() + (PERIOD_DAYS[body] / 2) * DAY));
            expect(gap(start, end) / length(start), body).toBeLessThan(0.02);
        }
    });
    it('keep an eccentric one eccentric: Mercury is a good fifth farther at its far end', () => {
        const r = orbitPoints('Mercury', at, 90).map((p) => length(p));
        expect(Math.max(...r) / Math.min(...r)).toBeGreaterThan(1.18);
        const v = orbitPoints('Venus', at, 90).map((p) => length(p));
        expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.02);
    });
    it('pass through where the planet is now', () => {
        for (const body of ORBIT_BODIES) {
            const pts = orbitPoints(body, at, 360);
            expect(Math.min(...pts.map((p) => gap(p, squeeze(helio(body, at))))), body).toBeLessThan(0.012);
        }
    });
});

describe('the sight line', () => {
    const lonOf = (name: 'Mars', t: number) => planetPositions(new Date(t))[PLANET_NAMES.indexOf(name)].lon;
    const line = (t: number) => {
        const d = new Date(t);
        return sightLine(squeeze(helio('Earth', d)), squeeze(helio('Mars', d)), lonOf('Mars', t), 16);
    };
    it('runs from the Earth through the planet to the ring at the longitude the ephemeris gives', () => {
        const t = OPPOSITION - 90 * DAY, pts = line(t);
        expect(pts[0]).toEqual(squeeze(helio('Earth', new Date(t))));
        expect(pts[1]).toEqual(squeeze(helio('Mars', new Date(t))));
        const end = pts[pts.length - 1];
        expect(length(end)).toBeCloseTo(1, 9);
        expect(Math.abs(turn(lonLatDeg(end).lon, lonOf('Mars', t)))).toBeLessThan(1e-6);
        expect(pts).toHaveLength(2 + 16);
    });
    it('turns smoothly past the planet: no kink where the curve begins', () => {
        const pts = line(OPPOSITION - 100 * DAY);
        const before = normalize(sub(pts[1], pts[0])), after = normalize(sub(pts[2], pts[1]));
        expect(Math.acos(before[0] * after[0] + before[1] * after[1] + before[2] * after[2]) / RAD).toBeLessThan(6);
    });
    it('swings back around Mars\'s opposition, both where it ends and where it points as drawn', () => {
        const rate = (t: number, f: (t: number) => number) => turn(f(t + 5 * DAY), f(t - 5 * DAY));
        const ends = (t: number) => { const p = line(t); return lonLatDeg(p[p.length - 1]).lon; };
        const points = (t: number) => { const p = line(t); return lonLatDeg(sub(p[1], p[0])).lon; };
        for (const f of [ends, points]) {
            expect(rate(OPPOSITION, f)).toBeLessThan(0);
            expect(rate(OPPOSITION - 150 * DAY, f)).toBeGreaterThan(0);
            expect(rate(OPPOSITION + 150 * DAY, f)).toBeGreaterThan(0);
        }
    });
});

describe('the words', () => {
    it('say where the Earth is on its orbit, that nothing is to scale, and at NOW how to see it move', () => {
        expect(systemNote(105.6, 0.98329, true, false)).toBe('Earth 106° round the Sun · 0.983 AU\nNot to scale · try YEAR');
        expect(systemNote(359.7, 1.0167, true, true)).toBe('Earth 0° round the Sun · 1.017 AU\nNot to scale · drag the Earth');
        expect(systemNote(12, 1, false, false)).toBe('Earth 12° round the Sun · 1.000 AU\nDistances and sizes not to scale');
    });
    it('say why a planet\'s sight line bends while one is drawn, each line short enough for a 320 px phone', () => {
        expect(systemNote(12, 1, false, false, true)).toBe('Earth 12° round the Sun · 1.000 AU\nSqueezed distances bend the sight line');
        expect(systemNote(12, 1, true, false, true)).toBe('Earth 12° round the Sun · 1.000 AU\nSqueezed distances bend lines · try YEAR');
        expect(systemNote(12, 1, true, true, true).split('\n')[1]).toBe('Squeezed distances bend the sight line');
        for (const narrow of [true, false]) for (const bent of [true, false]) for (const now of [true, false]) {
            for (const line of systemNote(359, 1.0167, now, narrow, bent).split('\n')) expect(line.length).toBeLessThanOrEqual(narrow ? 39 : 45);
        }
    });
});

describe('the fit on the screen', () => {
    const SIZES: Array<[number, number]> = [[320, 568], [390, 844], [768, 1024], [1280, 800], [1366, 768], [1920, 1080], [844, 390]];
    it.each(SIZES)('%ix%i: the whole ring, with room for its names, is inside the stage and clear of the readout', (w, h) => {
        const stage = systemStage(w, h), fit = systemFit(w, h), f = systemFraming(w, h, fit);
        expect(fit.rPx).toBeGreaterThan(95);
        const view = buildView(f, systemPose(fit.pitchDeg, 40), w, h, false);       // the real camera, perspective and all
        const readout = overlayRects(w, h)[0];
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < 360; i += 2) {
            const p = project(view.vp, [f.ringRadius * Math.cos(i * RAD), f.ringRadius * Math.sin(i * RAD), 0], w, h);
            x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
            expect(p.x > readout.x0 && p.x < readout.x1 && p.y > readout.y0 && p.y < readout.y1).toBe(false);
        }
        expect(x0 - 14).toBeGreaterThanOrEqual(stage.x0 - 0.5);
        expect(x1 + 14).toBeLessThanOrEqual(stage.x1 + 0.5);
        expect(y0 - 14).toBeGreaterThanOrEqual(stage.y0 - 0.5);
        expect(y1 + 14).toBeLessThanOrEqual(stage.y1 + 0.5);
        const sun = project(view.vp, [0, 0, 0], w, h);
        expect(sun.x).toBeCloseTo(fit.cx, 3);
        expect(sun.y).toBeCloseTo(fit.cy, 3);
    });
    it.each(SIZES)('%ix%i: stays inside the stage however far the view is tipped, top-down included', (w, h) => {
        const stage = systemStage(w, h);
        for (const pitch of [20, 45, 70, 90]) {
            const fit = systemFit(w, h, pitch), f = systemFraming(w, h, fit);
            expect(fit.pitchDeg).toBe(pitch);
            const view = buildView(f, systemPose(pitch, 200), w, h, false);
            for (let i = 0; i < 360; i += 3) {
                const p = project(view.vp, [f.ringRadius * Math.cos(i * RAD), f.ringRadius * Math.sin(i * RAD), 0], w, h);
                expect(p.x).toBeGreaterThanOrEqual(stage.x0 + 13);
                expect(p.x).toBeLessThanOrEqual(stage.x1 - 13);
                expect(p.y).toBeGreaterThanOrEqual(stage.y0 + 13);
                expect(p.y).toBeLessThanOrEqual(stage.y1 - 13);
            }
        }
    });
    it('looks down more steeply on a tall screen than a wide one', () => {
        expect(systemFit(390, 844).pitchDeg).toBeGreaterThan(systemFit(1280, 800).pitchDeg);
    });
});
