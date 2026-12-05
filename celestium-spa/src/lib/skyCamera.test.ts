import { describe, it, expect } from 'vitest';
import { SWAY_PITCH_DEG } from './skyFraming';
import { cameraPose, dialWeight, standSwingStart, standTargetDeg, stepStandSwing, sway } from './skyCamera';
import type { StandSwing } from './skyCamera';
import type { CameraInput } from './skyCamera';
import { earthOrientation, geoToEarthFixed } from './skyGl';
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
    it('stays within the fitted amplitude and repeats every 20 s', () => {
        for (let t = 0; t < 120; t += 0.37) { const s = sway(t, false); expect(Math.abs(s.pitchDeg)).toBeLessThanOrEqual(SWAY_PITCH_DEG); expect(Math.abs(s.yawDeg)).toBeLessThanOrEqual(3); }
        expect(sway(7, false).pitchDeg).toBeCloseTo(sway(27, false).pitchDeg, 9);
    });
    it('is exactly zero under reduced motion', () => expect(sway(5, true)).toEqual({ pitchDeg: 0, yawDeg: 0 }));
});

describe('stand swing: the Stand camera orbits to the far side as the view tips into the Dial', () => {
    it('the target follows the tilt the user is heading for, unless a side is forced', () => {
        expect(standTargetDeg('auto', 33)).toBe(0);
        expect(standTargetDeg('auto', 79.9)).toBe(0);
        expect(standTargetDeg('auto', 80)).toBe(180);
        expect(standTargetDeg('auto', 90)).toBe(180);
        expect(standTargetDeg('near', 90)).toBe(0);
        expect(standTargetDeg('far', 18)).toBe(180);
    });

    const run = (s: StandSwing, target: number, ms: number, step = 16, reduced = false) => {
        const trace: number[] = [];
        for (let t = 0; t < ms; t += step) { s = stepStandSwing(s, target, step, reduced); trace.push(s.value); }
        return { s, trace };
    };

    it('takes at least 800 ms, eases in and out, and never overshoots', () => {
        const { s, trace } = run(standSwingStart(0), 180, 2000);
        const t800 = trace[Math.floor(800 / 16) - 1];
        expect(t800).toBeLessThan(180 * 0.9);                           // not yet there at 800 ms
        expect(trace[0]).toBeLessThan(2);                              // eases in
        expect(s.value).toBeCloseTo(180, 6);                           // arrives
        expect(Math.max(...trace)).toBeLessThanOrEqual(180 + 1e-9);
        for (let i = 1; i < trace.length; i++) expect(trace[i]).toBeGreaterThanOrEqual(trace[i - 1] - 1e-9);   // monotonic
    });

    it('has no visible step: at 60 Hz it never moves more than 6 degrees in a frame', () => {
        const { trace } = run(standSwingStart(0), 180, 1500, 1000 / 60);
        for (let i = 1; i < trace.length; i++) expect(trace[i] - trace[i - 1]).toBeLessThan(6);
    });

    it('turning back midway starts from where it is, with no jump', () => {
        let r = run(standSwingStart(0), 180, 400);
        const before = r.s.value;
        const next = stepStandSwing(r.s, 0, 16, false);
        expect(Math.abs(next.value - before)).toBeLessThan(2);
        r = run(next, 0, 2000);
        expect(r.s.value).toBeCloseTo(0, 6);
    });

    it('reduced motion jumps straight to the target', () => {
        expect(stepStandSwing(standSwingStart(0), 180, 16, true).value).toBe(180);
    });

    it('holds still once there', () => {
        let s = standSwingStart(180);
        for (let i = 0; i < 10; i++) s = stepStandSwing(s, 180, 16, false);
        expect(s.value).toBe(180);
    });
});
