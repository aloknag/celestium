import { describe, expect, it } from 'vitest';

import { project } from '../lib/mat4';
import { skyAt } from '../lib/sky';
import { buildView, cameraPose } from '../lib/skyCamera';
import { framingSmooth } from '../lib/skyFraming';
import { sunDirection } from '../lib/skyGl';
import { RING_FLOATS } from '../lib/skyRing';
import { gapDeg, stageFraming, stageMarks, stagePose } from './stage';
import type { Vec3 } from '../lib/vec';

const W = 1280, H = 800;
const ring = { cx: 640, cy: 470, r: 210 };
const earth = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const;
const float = cameraPose({ pitchDeg: 31, yawSwayDeg: 0, frameBlend: 0, floatYawDeg: 40, earth: [...earth], userLonDeg: 2, standOffsetDeg: 0 });
const base = framingSmooth(W, H, 31);
const R = base.ringRadius;
const at = (lon: number, r = 1): Vec3 => [r * Math.cos((lon * Math.PI) / 180), r * Math.sin((lon * Math.PI) / 180), 0];
const view = (mirror: boolean, m = 1) => buildView(stageFraming(base, ring, W, H, m), stagePose(float, m), W, H, mirror);
const screen = (v: ReturnType<typeof view>, p: Vec3) => project(v.vp, [p[0] * R, p[1] * R, p[2] * R], W, H);

describe('the Instrument stage', () => {
    it('puts the Earth at the middle of the layer ring', () => {
        const e = screen(view(false), [0, 0, 0]);
        expect(e.x).toBeCloseTo(ring.cx, 1);
        expect(e.y).toBeCloseTo(ring.cy, 1);
    });

    it('lays the ecliptic ring exactly on the layer ring, the vernal equinox at the top', () => {
        const top = screen(view(false), at(0));
        expect(top.x).toBeCloseTo(ring.cx, 1);
        expect(top.y).toBeCloseTo(ring.cy - ring.r, 1);
        for (const lon of [45, 137, 210, 301]) {
            const p = screen(view(false), at(lon));
            expect(Math.hypot(p.x - ring.cx, p.y - ring.cy)).toBeCloseTo(ring.r, 1);
        }
    });

    it('runs counter-clockwise seen from the north, and clockwise mirrored, the equinox staying at the top', () => {
        expect(screen(view(false), at(90)).x).toBeCloseTo(ring.cx - ring.r, 1);     // summer solstice on the left
        expect(screen(view(true), at(90)).x).toBeCloseTo(ring.cx + ring.r, 1);      // mirrored: on the right
        expect(screen(view(true), at(0)).y).toBeCloseTo(ring.cy - ring.r, 1);
    });

    it('starts from the view it leaves', () => {
        const v = view(false, 0);
        const before = buildView(base, float, W, H, false);
        for (let i = 0; i < 16; i++) expect(v.vp[i]).toBeCloseTo(before.vp[i], 6);
    });

    it('draws the Sun at the longitude the layer gives it', () => {
        const date = new Date('2026-12-04T14:00:00Z');
        const d = sunDirection(date);
        const lon = (((Math.atan2(d[1], d[0]) * 180) / Math.PI) + 360) % 360;
        expect(lon).toBeCloseTo(skyAt(date).sunLon, 2);
    });
});

describe('the marks drawn on the stage', () => {
    const rows = (data: Float32Array) => Array.from({ length: data.length / RING_FLOATS }, (_, i) => Array.from(data.slice(i * RING_FLOATS, (i + 1) * RING_FLOATS)));
    const lonOf = (x: number, y: number) => (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
    const radius = (s: number[]) => Math.hypot(s[0], s[1]);
    const onRing = (s: number[]) => Math.abs(radius(s) - 1) < 1e-6 && Math.abs(Math.hypot(s[3], s[4]) - 1) < 1e-6;

    it('draws the calendar arc from the vernal equinox to α, with an end tick', () => {
        const { arc, ticks } = stageMarks(86.885, null);
        const segments = rows(arc);
        expect(segments.every(onRing)).toBe(true);
        expect(lonOf(segments[0][0], segments[0][1])).toBeCloseTo(0, 4);
        const last = segments[segments.length - 1];
        expect(lonOf(last[3], last[4])).toBeCloseTo(86.885, 3);
        expect(segments.length).toBe(87);
        const end = rows(ticks).filter(s => Math.abs(lonOf(s[0], s[1]) - 86.885) < 0.01);
        expect(end.length).toBe(1);
    });

    it('keeps VE SS AE WS, and drops the arc, in the Null Interval', () => {
        const { arc, ticks } = stageMarks(null, null);
        expect(arc.length).toBe(0);
        const at4 = rows(ticks).map(s => Math.round(lonOf(s[0], s[1])) % 360).sort((a, b) => a - b);
        expect(at4).toEqual([0, 90, 180, 270]);
    });

    it('draws the meridian when asked', () => {
        const without = rows(stageMarks(null, null).ticks).length;
        const withIt = rows(stageMarks(null, 200).ticks);
        expect(withIt.length).toBe(without + 1);
        expect(lonOf(withIt[withIt.length - 1][3], withIt[withIt.length - 1][4])).toBeCloseTo(200, 4);
    });

    it('measures the calendar against the true Sun the short way', () => {
        expect(gapDeg(258.97, 252.42)).toBeCloseTo(6.55, 2);
        expect(gapDeg(0.5, 359.5)).toBeCloseTo(1, 6);
        expect(gapDeg(null, 356)).toBeNull();
    });
});
