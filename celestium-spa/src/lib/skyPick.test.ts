import { describe, it, expect } from 'vitest';
import { angleDeg, cross, dot, length } from './vec';
import type { Vec3 } from './vec';
import { project } from './mat4';
import { buildView, cameraPose } from './skyCamera';
import { framing } from './skyFraming';
import { earthOrientation } from './skyGl';
import { hitsSphere, pixelRay, pickTarget, planeRadius } from './skyPick';

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
// Distance from a point to the ray (origin o, unit direction d).
const rayDistance = (o: Vec3, d: Vec3, p: Vec3) => length(cross(d, sub(p, o)));

const earth = earthOrientation(new Date('2026-11-27T16:30:00Z')).matrix;

function viewFor(w: number, h: number, pitchDeg: number, mirror: boolean, frameBlend = 0) {
    const f = framing(w, h, pitchDeg);
    const pose = cameraPose({ pitchDeg, yawSwayDeg: 0, frameBlend, floatYawDeg: 135, earth, userLonDeg: 2.35 });
    return { f, view: buildView(f, pose, w, h, mirror) };
}

describe('buildView', () => {
    it.each([[1280, 800, 60, false], [1280, 800, 60, true], [390, 844, 90, false], [820, 1180, 25, true]])(
        '%ix%i pitch %i mirror=%s: the origin lands on the dial centre', (w, h, pitch, mirror) => {
            const { f, view } = viewFor(w, h, pitch, mirror);
            const o = project(view.vp, [0, 0, 0], w, h);
            expect(o.x).toBeCloseTo(f.cx, 5);
            expect(o.y).toBeCloseTo(f.cy, 5);
        });

    it('right, up and forward are an orthonormal right-handed basis', () => {
        const { view } = viewFor(1280, 800, 60, false);
        expect(length(view.right)).toBeCloseTo(1, 9);
        expect(Math.abs(dot(view.right, view.up))).toBeLessThan(1e-9);
        expect(Math.abs(dot(view.right, view.fwd))).toBeLessThan(1e-9);
        expect(angleDeg(cross(view.right, view.up), [-view.fwd[0], -view.fwd[1], -view.fwd[2]])).toBeLessThan(1e-6);
    });
});

describe('pixelRay', () => {
    it.each([[1280, 800, 60, false], [1280, 800, 60, true], [390, 844, 35, false], [390, 844, 90, true]])(
        '%ix%i pitch %i mirror=%s: the ray through a projected point passes through that point', (w, h, pitch, mirror) => {
            const { view } = viewFor(w, h, pitch, mirror);
            for (const p of [[0, 0, 0], [1.2, -0.4, 0.3], [-2.5, 1.5, 0], [0.5, 2.9, 0.1]] as Vec3[]) {
                const s = project(view.vp, p, w, h);
                const d = pixelRay(view, s.x, s.y, w, h);
                expect(length(d)).toBeCloseTo(1, 9);
                expect(rayDistance(view.eye, d, p)).toBeLessThan(1e-6);
            }
        });
});

describe('hit tests', () => {
    it('hitsSphere: a ray through the centre hits, one that misses by more than the radius does not', () => {
        expect(hitsSphere([0, -10, 0], [0, 1, 0], [0, 0, 0], 1)).toBe(true);
        expect(hitsSphere([2, -10, 0], [0, 1, 0], [0, 0, 0], 1)).toBe(false);
        expect(hitsSphere([0, 10, 0], [0, 1, 0], [0, 0, 0], 1)).toBe(false); // pointing away
    });

    it('planeRadius: top down, the dial centre is radius 0 and a point on the ring is the ring radius', () => {
        const { f, view } = viewFor(1280, 800, 90, false);
        const centre = project(view.vp, [0, 0, 0], 1280, 800);
        const onRing = project(view.vp, [f.ringRadius * 0.6, 0, 0], 1280, 800);
        expect(planeRadius(view.eye, pixelRay(view, centre.x, centre.y, 1280, 800))).toBeCloseTo(0, 6);
        expect(planeRadius(view.eye, pixelRay(view, onRing.x, onRing.y, 1280, 800))).toBeCloseTo(f.ringRadius * 0.6, 6);
    });

    it('planeRadius is null for a ray that never reaches the ecliptic plane', () => {
        expect(planeRadius([0, -10, 5], [0, 1, 0])).toBeNull();      // parallel
        expect(planeRadius([0, -10, 5], [0, 1, 0.3])).toBeNull();    // heading away from the plane
    });
});

describe('pickTarget: drag the Earth or the inner disc to scrub, anything else tilts', () => {
    const w = 1280, h = 800;
    const at = (view: ReturnType<typeof viewFor>['view'], p: Vec3) => project(view.vp, p, w, h);

    it('the Earth scrubs, whatever the tilt and handedness', () => {
        for (const pitch of [20, 60, 90]) for (const mirror of [false, true]) {
            const { f, view } = viewFor(w, h, pitch, mirror);
            const s = at(view, [0.3, 0.2, 0.4]);
            expect(pickTarget(view, s.x, s.y, w, h, f.moonRingRadius)).toBe('scrub');
        }
    });

    it('inside the Moon ring (the inner disc) scrubs, outside it tilts', () => {
        const { f, view } = viewFor(w, h, 60, false);
        const inner = at(view, [f.moonRingRadius * 0.9, 0, 0]);
        const outer = at(view, [f.moonRingRadius * 1.6, 0, 0]);
        expect(pickTarget(view, inner.x, inner.y, w, h, f.moonRingRadius)).toBe('scrub');
        expect(pickTarget(view, outer.x, outer.y, w, h, f.moonRingRadius)).toBe('tilt');
    });

    it('empty sky far from the dial tilts', () => {
        const { f, view } = viewFor(w, h, 60, false);
        expect(pickTarget(view, 40, 700, w, h, f.moonRingRadius)).toBe('tilt');
        expect(pickTarget(view, 1250, 60, w, h, f.moonRingRadius)).toBe('tilt');
    });
});
