import { describe, it, expect } from 'vitest';
import { CONSTELLATIONS } from '../hooks/useConstellation';
import { RING_FLOATS, RingKind, buildRing, sectorLabels } from './skyRing';

const R = 4, RM = 2.1;
const ring = buildRing(R, RM);
const kindOf = (i: number) => ring.data[i * RING_FLOATS + 11];
const of = (kind: number) => Array.from({ length: ring.count }, (_, i) => i).filter(i => kindOf(i) === kind);
const seg = (i: number) => Array.from(ring.data.slice(i * RING_FLOATS, (i + 1) * RING_FLOATS));
const lon = (i: number) => seg(i)[10];
const mid = (i: number) => { const s = seg(i); return [(s[0] + s[3]) / 2, (s[1] + s[4]) / 2, (s[2] + s[5]) / 2]; };
const circ = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('buildRing', () => {
    it('emits the ecliptic ring, ticks at 1° 10° and the 13 sector boundaries, and the Moon ring', () => {
        expect(of(RingKind.Ring).length).toBe(360);
        expect(of(RingKind.Minor).length).toBe(360);
        expect(of(RingKind.Decade).length).toBe(36);
        expect(of(RingKind.Sector).length).toBe(13);
        expect(of(RingKind.Moon).length).toBe(180);
        expect(ring.count).toBe(949);
        expect(ring.data.length).toBe(949 * RING_FLOATS);
    });

    it('ring segments sit on the ecliptic plane at the ring radius, joined end to end', () => {
        for (const i of of(RingKind.Ring)) {
            const s = seg(i);
            expect(Math.hypot(s[0], s[1])).toBeCloseTo(R, 6);
            expect(Math.hypot(s[3], s[4])).toBeCloseTo(R, 6);
            expect(s[2]).toBe(0);
            expect(s[5]).toBe(0);
        }
        const first = seg(of(RingKind.Ring)[0]), last = seg(of(RingKind.Ring)[359]);
        expect(last[3]).toBeCloseTo(first[0], 6);
        expect(last[4]).toBeCloseTo(first[1], 6);
    });

    it('a segment\'s longitude tag is the longitude of its midpoint', () => {
        for (const i of [0, 100, 359, ...of(RingKind.Decade), ...of(RingKind.Sector)]) {
            const m = mid(i);
            expect(circ(lon(i), (Math.atan2(m[1], m[0]) * 180) / Math.PI)).toBeLessThan(0.51);
        }
    });

    it('the long ticks are exactly the 13 IAU sector starts', () => {
        const starts = CONSTELLATIONS.slice(1).map(c => c.start).sort((a, b) => a - b);
        const got = of(RingKind.Sector).map(lon).sort((a, b) => a - b);
        expect(got.length).toBe(13);
        got.forEach((l, i) => expect(Math.abs(l - starts[i])).toBeLessThan(1e-6));
    });

    it('ticks straddle the ring: the long ticks reach further out than the short ones', () => {
        const reach = (i: number) => { const s = seg(i); return Math.abs(Math.hypot(s[3], s[4]) - Math.hypot(s[0], s[1])); };
        expect(reach(of(RingKind.Sector)[0])).toBeGreaterThan(reach(of(RingKind.Decade)[0]));
        expect(reach(of(RingKind.Decade)[0])).toBeGreaterThan(reach(of(RingKind.Minor)[0]));
        const s = seg(of(RingKind.Sector)[0]);
        expect((Math.hypot(s[0], s[1]) + Math.hypot(s[3], s[4])) / 2).toBeCloseTo(R, 6);
    });

    it('the Moon ring is on the ecliptic plane at its own radius', () => {
        for (const i of of(RingKind.Moon)) {
            expect(Math.hypot(seg(i)[0], seg(i)[1])).toBeCloseTo(RM, 6);
            expect(seg(i)[2]).toBe(0);
        }
    });

    it('colours are valid and the fainter kinds are fainter', () => {
        const alpha = (k: number) => ring.data[of(k)[0] * RING_FLOATS + 9];
        for (let i = 0; i < ring.count; i++) for (let c = 6; c < 10; c++) {
            const v = ring.data[i * RING_FLOATS + c];
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
        }
        expect(alpha(RingKind.Sector)).toBeGreaterThan(alpha(RingKind.Decade));
        expect(alpha(RingKind.Decade)).toBeGreaterThan(alpha(RingKind.Minor));
    });
});

describe('sectorLabels', () => {
    const labels = sectorLabels(R, 0.5);
    it('has the 13 IAU sectors including Ophiuchus', () => {
        expect(labels.length).toBe(13);
        expect(labels.map(l => l.abbr)).toContain('OPH');
    });
    it('puts each label outside the ring, along the middle of its sector', () => {
        for (const l of labels) {
            expect(Math.hypot(l.pos[0], l.pos[1])).toBeCloseTo(R + 0.5, 9);
            expect(l.pos[2]).toBe(0);
            expect(circ((Math.atan2(l.pos[1], l.pos[0]) * 180) / Math.PI, l.lonMid)).toBeLessThan(1e-6);
            expect(((l.lonMid - l.lonStart + 360) % 360)).toBeLessThan(((l.lonEnd - l.lonStart + 360) % 360 || 360));
        }
    });
});
