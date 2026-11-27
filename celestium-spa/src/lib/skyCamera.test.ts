import { describe, it, expect } from 'vitest';
import {
    FOV_Y_DEG, RING_RATIO, cameraPose, dialWeight, floatYawFor, framing, sway,
} from './skyCamera';
import type { CameraInput } from './skyCamera';
import { earthOrientation, geoToEarthFixed } from './skyGl';
import { lookAt, mat4Mul, perspectiveShifted, project } from './mat4';
import { angleDeg, dot, length, mat3Apply, mat3Identity } from './vec';
import type { Vec3 } from './vec';

const RAD = Math.PI / 180;
const LAT = 48.86, LON = 2.35;
const base = (o: Partial<CameraInput> = {}): CameraInput =>
    ({ pitchDeg: 60, yawSwayDeg: 0, frameBlend: 0, floatYawDeg: 0, earth: mat3Identity(), userLonDeg: LON, ...o });
const dateAt = (hUtc: number) => new Date(Date.UTC(2026, 10, 27, hUtc));
const earthAt = (hUtc: number) => earthOrientation(dateAt(hUtc)).matrix;
const right = (eye: Vec3, up: Vec3): Vec3 => {
    // right = forward x up with forward = -eye
    const f: Vec3 = [-eye[0], -eye[1], -eye[2]];
    return [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
};
const screenOf = (pose: { eyeDir: Vec3; up: Vec3 }, p: Vec3) => ({
    x: dot(p, right(pose.eyeDir, pose.up)), y: dot(p, pose.up), z: dot(p, pose.eyeDir),
});

describe('dialWeight', () => {
    it('is 0 below 72° and 1 above 88°, rising smoothly in between', () => {
        expect(dialWeight(20)).toBe(0);
        expect(dialWeight(72)).toBe(0);
        expect(dialWeight(88)).toBe(1);
        expect(dialWeight(90)).toBe(1);
        let prev = 0;
        for (let p = 72; p <= 88; p += 0.5) { const w = dialWeight(p); expect(w).toBeGreaterThanOrEqual(prev); prev = w; }
        expect(dialWeight(80)).toBeCloseTo(0.5, 9);
    });
});

describe('cameraPose: Float (inertial)', () => {
    it('sits above the ecliptic at the chosen pitch and yaw, north up', () => {
        const p = cameraPose(base({ pitchDeg: 60, floatYawDeg: 30 }));
        expect(angleDeg(p.eyeDir, [Math.cos(60 * RAD) * Math.cos(30 * RAD), Math.cos(60 * RAD) * Math.sin(30 * RAD), Math.sin(60 * RAD)])).toBeLessThan(1e-6);
        expect(p.up[2]).toBeGreaterThan(0.4);
    });
    it('yaw sway turns the camera about the ecliptic pole', () => {
        const a = cameraPose(base({ floatYawDeg: 10 })).eyeDir;
        const b = cameraPose(base({ floatYawDeg: 10, yawSwayDeg: 2 })).eyeDir;
        expect(angleDeg(a, b)).toBeGreaterThan(0.9);
        expect(Math.abs(a[2] - b[2])).toBeLessThan(1e-9);
    });
    it('floatYawFor puts the Sun on the right, slightly beyond the Earth', () => {
        for (const sunLon of [0, 90, 200, 316]) {
            const yaw = floatYawFor(sunLon);
            const pose = cameraPose(base({ floatYawDeg: yaw }));
            const sun: Vec3 = [Math.cos(sunLon * RAD), Math.sin(sunLon * RAD), 0];
            const s = screenOf(pose, sun);
            expect(s.x).toBeGreaterThan(0.9);   // right of centre
            expect(s.y).toBeGreaterThan(0.1);   // a little above: behind the Earth on a tilted ring
            expect(s.z).toBeLessThan(0);        // on the far side of the Earth from the camera
        }
    });
});

describe('cameraPose: Stand (Earth-fixed) and the roll', () => {
    it('Dial and Stand put the user\'s meridian at the TOP of the screen at every time of day', () => {
        for (let h = 0; h < 24; h += 3) {
            const earth = earthAt(h);
            const user = mat3Apply(earth, geoToEarthFixed(LAT, LON));
            for (const input of [base({ pitchDeg: 90, earth }), base({ pitchDeg: 60, earth, frameBlend: 1 })]) {
                const s = screenOf(cameraPose(input), user);
                expect(s.y).toBeGreaterThan(0.25);       // upper half of the disc
                expect(Math.abs(s.x)).toBeLessThan(1e-9); // on the vertical centre line: the meridian is vertical
                expect(s.z).toBeGreaterThan(0);          // facing the camera
            }
        }
    });

    it('the Earth does not move on screen while time runs in Stand', () => {
        const at = (h: number) => {
            const earth = earthAt(h);
            return screenOf(cameraPose(base({ earth, frameBlend: 1 })), mat3Apply(earth, geoToEarthFixed(10, 40)));
        };
        const a = at(3), b = at(9);
        expect(Math.abs(a.x - b.x)).toBeLessThan(1e-9);
        expect(Math.abs(a.y - b.y)).toBeLessThan(1e-9);
    });

    it('with the camera on the same side as the user, the user is in view but at the bottom: noon is nearest the viewer', () => {
        for (let h = 0; h < 24; h += 6) {
            const earth = earthAt(h);
            const user = mat3Apply(earth, geoToEarthFixed(LAT, LON));
            const s = screenOf(cameraPose(base({ pitchDeg: 60, earth, frameBlend: 1, standOffsetDeg: 0 })), user);
            expect(s.z).toBeGreaterThan(0.5);        // well inside the visible face
            expect(Math.abs(s.x)).toBeLessThan(1e-9); // still on the vertical centre line
            expect(s.y).toBeLessThan(0.45);           // lower than the far-side camera puts it
        }
    });

    it('the user stays visible in Stand from pitch 50° to Dial', () => {
        const earth = earthAt(12);
        const user = mat3Apply(earth, geoToEarthFixed(LAT, LON));
        for (const pitchDeg of [50, 60, 75, 90]) {
            expect(screenOf(cameraPose(base({ pitchDeg, earth, frameBlend: 1 })), user).z).toBeGreaterThan(0);
        }
    });

    it('the Dial keeps the meridian on top even when the frame is Float', () => {
        const earth = earthAt(7);
        const user = mat3Apply(earth, geoToEarthFixed(LAT, LON));
        const s = screenOf(cameraPose(base({ pitchDeg: 90, earth, frameBlend: 0 })), user);
        expect(Math.abs(s.x)).toBeLessThan(1e-9);
        expect(s.y).toBeGreaterThan(0.25);
    });

    it('the Sun sweeps clockwise through the day like a clock hand (north-side camera)', () => {
        // In the Stand Dial the Sun's screen angle must decrease (clockwise) as the day goes on.
        let prev: number | null = null, total = 0, steps = 0;
        for (let h = 0; h <= 12; h += 1) {
            const date = dateAt(h);
            const earth = earthOrientation(date).matrix;
            const pose = cameraPose(base({ pitchDeg: 90, earth }));
            const sun: Vec3 = [Math.cos(245 * RAD), Math.sin(245 * RAD), 0]; // the Sun, stars-fixed: sidereal motion
            const s = screenOf(pose, sun);
            const ang = Math.atan2(s.y, s.x) / RAD;
            if (prev !== null) { total += ((ang - prev + 540) % 360) - 180; steps++; }
            prev = ang;
        }
        expect(total / steps).toBeLessThan(-14); // about -15°/h
        expect(total / steps).toBeGreaterThan(-16);
    });
});

describe('cameraPose: blending', () => {
    it('is orthonormal for every blend, pitch and time of day', () => {
        for (let h = 0; h < 24; h += 2) for (const frameBlend of [0, 0.25, 0.5, 0.75, 1]) for (const pitchDeg of [20, 45, 60, 80, 90]) {
            const p = cameraPose(base({ earth: earthAt(h), frameBlend, pitchDeg, floatYawDeg: 17 }));
            expect(length(p.eyeDir)).toBeCloseTo(1, 9);
            expect(length(p.up)).toBeCloseTo(1, 9);
            expect(Math.abs(dot(p.eyeDir, p.up))).toBeLessThan(1e-9);
        }
    });
    it('glides along the great circle: half the blend is half the angle', () => {
        const earth = earthAt(5);
        const a = cameraPose(base({ earth, frameBlend: 0 })).eyeDir;
        const m = cameraPose(base({ earth, frameBlend: 0.5 })).eyeDir;
        const b = cameraPose(base({ earth, frameBlend: 1 })).eyeDir;
        expect(angleDeg(a, m)).toBeCloseTo(angleDeg(a, b) / 2, 6);
        expect(angleDeg(a, m) + angleDeg(m, b)).toBeCloseTo(angleDeg(a, b), 6);
    });
});

describe('sway', () => {
    it('stays within ±3° and repeats every 20 s', () => {
        for (let t = 0; t < 120; t += 0.37) { const s = sway(t, false); expect(Math.abs(s.pitchDeg)).toBeLessThanOrEqual(3); expect(Math.abs(s.yawDeg)).toBeLessThanOrEqual(3); }
        expect(sway(7, false).pitchDeg).toBeCloseTo(sway(27, false).pitchDeg, 9);
    });
    it('is exactly zero under reduced motion', () => expect(sway(5, true)).toEqual({ pitchDeg: 0, yawDeg: 0 }));
});

describe('framing: the dial layout is the contract', () => {
    const cases: Array<[string, number, number]> = [['desktop', 1280, 800], ['phone', 390, 844], ['narrow phone', 320, 568], ['tablet', 820, 1180]];

    it.each(cases)('%s: the origin lands on the dial centre and the ring spans the dial radius', (_n, w, h) => {
        const f = framing(w, h);
        const eye: Vec3 = [0, 0, f.distance]; // top-down
        const m = mat4Mul(perspectiveShifted(f.fovYDeg, w / h, f.near, f.far, f.shiftX, f.shiftY), lookAt(eye, [0, 0, 0], [0, 1, 0]));
        const o = project(m, [0, 0, 0], w, h);
        expect(o.x).toBeCloseTo(f.cx, 6);
        expect(o.y).toBeCloseTo(f.cy, 6);
        const edge = project(m, [f.ringRadius, 0, 0], w, h);
        expect(Math.abs(edge.x - f.cx)).toBeCloseTo(f.rz, 4);
    });

    it('the Earth is at least 22% of the ring span on desktop and 30% on phones', () => {
        expect(1 / framing(1280, 800).ringRadius).toBeGreaterThanOrEqual(0.22);
        expect(1 / framing(820, 1180).ringRadius).toBeGreaterThanOrEqual(0.22);
        expect(1 / framing(390, 844).ringRadius).toBeGreaterThanOrEqual(0.30);
        expect(1 / framing(320, 568).ringRadius).toBeGreaterThanOrEqual(0.30);
        expect(RING_RATIO.desktop).toBeGreaterThan(RING_RATIO.phone);
    });

    it.each(cases)('%s: at the 60° default the whole ring stays inside the dial circle (+6% perspective)', (_n, w, h) => {
        const f = framing(w, h);
        const pitch = 60 * RAD;
        for (const yaw of [0, 70, 160, 250, 330]) {
            const eye: Vec3 = [Math.cos(pitch) * Math.cos(yaw * RAD) * f.distance, Math.cos(pitch) * Math.sin(yaw * RAD) * f.distance, Math.sin(pitch) * f.distance];
            const up: Vec3 = [-Math.sin(pitch) * Math.cos(yaw * RAD), -Math.sin(pitch) * Math.sin(yaw * RAD), Math.cos(pitch)];
            const m = mat4Mul(perspectiveShifted(f.fovYDeg, w / h, f.near, f.far, f.shiftX, f.shiftY), lookAt(eye, [0, 0, 0], up));
            for (let a = 0; a < 360; a += 5) {
                const p = project(m, [f.ringRadius * Math.cos(a * RAD), f.ringRadius * Math.sin(a * RAD), 0], w, h);
                expect(Math.hypot(p.x - f.cx, p.y - f.cy)).toBeLessThanOrEqual(f.rz * 1.06);
            }
        }
    });

    it('the Moon ring sits well inside the ecliptic ring and outside the Earth', () => {
        const f = framing(1280, 800);
        expect(f.moonRingRadius).toBeGreaterThan(1.6);
        expect(f.moonRingRadius).toBeLessThan(f.ringRadius * 0.7);
        expect(FOV_Y_DEG).toBeGreaterThan(15);
        expect(FOV_Y_DEG).toBeLessThan(40);
    });
});
