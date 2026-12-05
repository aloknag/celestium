// Orbit camera for the GPU landing: Float (inertial) and Stand (Earth-fixed) frames that glide
// into one another, the Dial roll that keeps the user's meridian at the top of the screen, idle
// sway, and the view/projection bundle the renderer and the picker share.
//
// The camera is always north of the ecliptic: the Earth is seen as it is (north up, turning
// counter-clockwise, the Sun sweeping clockwise through the day). `handedness: 'mirror'` is a
// projection flip applied by the renderer (see mat4.perspectiveShifted), not a different camera.
import { lookAt, mat4Mul, perspectiveShifted } from './mat4';
import type { Mat4 } from './mat4';
import { SWAY_PITCH_DEG } from './skyFraming';
import type { Framing } from './skyFraming';
import { cross, dot, normalize, mat3Apply } from './vec';
import type { Mat3, Vec3 } from './vec';

const RAD = Math.PI / 180;

export interface CameraInput {
    pitchDeg: number;       // 18 (Cosmos) .. 90 (Dial), idle sway already added
    yawSwayDeg: number;
    frameBlend: number;     // 0 Float .. 1 Stand
    floatYawDeg: number;    // inertial azimuth of the Float camera in the ecliptic frame
    earth: Mat3;            // Earth-fixed to scene
    userLonDeg: number;     // the "you" meridian
    // Stand camera azimuth relative to the user: 0 looks from the user's own side (the user's city is lit at
    // their noon, noon is at the bottom); 180 looks from the far side (noon at the top, the night side
    // faces us at noon). The renderer eases it from 0 to 180 as the camera tips into the Dial.
    standOffsetDeg?: number;
}

export interface CameraPose { eyeDir: Vec3; up: Vec3 }    // unit vectors, scene frame

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// Above 72° the camera drifts to the Earth-fixed frame, fully by 88°: the Dial is a clock face
// with "you" at the top whatever frame was chosen.
export const dialWeight = (pitchDeg: number): number => smoothstep(72, 88, pitchDeg);

// Camera on a sphere: pitch above the reference plane, yaw about its pole; up is d(eye)/d(pitch),
// which stays well defined at the pole (it points away from the camera's azimuth).
export function orbit(pitchRad: number, yawRad: number): CameraPose {
    const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad), cy = Math.cos(yawRad), sy = Math.sin(yawRad);
    return { eyeDir: [cp * cy, cp * sy, sp], up: [-sp * cy, -sp * sy, cp] };
}

export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const omega = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
    if (omega < 1e-6) return normalize(add(scale(a, 1 - t), scale(b, t)));
    if (Math.PI - omega < 1e-6) { // opposite: any great circle will do
        const axis = normalize(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
        return add(scale(a, Math.cos(Math.PI * t)), scale(cross(axis, a), Math.sin(Math.PI * t)));
    }
    const s = Math.sin(omega);
    return add(scale(a, Math.sin((1 - t) * omega) / s), scale(b, Math.sin(t * omega) / s));
}

export function cameraPose(i: CameraInput): CameraPose {
    const pitch = i.pitchDeg * RAD;
    const inertial = orbit(pitch, (i.floatYawDeg + i.yawSwayDeg) * RAD);
    const fixed = orbit(pitch, (i.userLonDeg + (i.standOffsetDeg ?? 180) + i.yawSwayDeg) * RAD);
    const w = Math.max(clamp01(i.frameBlend), dialWeight(i.pitchDeg));
    const eyeDir = slerp(inertial.eyeDir, mat3Apply(i.earth, fixed.eyeDir), w);
    const upRaw = slerp(inertial.up, mat3Apply(i.earth, fixed.up), w);
    const flat = add(upRaw, scale(eyeDir, -dot(upRaw, eyeDir)));
    return { eyeDir, up: normalize(Math.hypot(...flat) > 1e-9 ? flat : [0, 0, 1]) };
}

// Idle breathing: ±SWAY_PITCH_DEG of pitch at 0.05 Hz and a gentler yaw drift. Reduced motion holds still.
export function sway(tSec: number, reduced: boolean): { pitchDeg: number; yawDeg: number } {
    if (reduced) return { pitchDeg: 0, yawDeg: 0 };
    return {
        pitchDeg: SWAY_PITCH_DEG * Math.sin(2 * Math.PI * 0.05 * tSec),
        yawDeg: 1.5 * Math.sin(2 * Math.PI * 0.031 * tSec + 1.3),
    };
}

// Everything a renderer and a picker need about one frame's camera.
export interface View {
    vp: Mat4;
    proj: Mat4;
    viewRot: Mat3;          // rotation part of the view matrix, column-major (rows are right, up, -forward)
    eye: Vec3;
    right: Vec3;
    up: Vec3;
    fwd: Vec3;
    tan: [number, number];  // tan of the half field of view, x then y
    shift: [number, number];
    mirror: boolean;
    fovYDeg: number;
    dist: number;
}

export function buildView(f: Framing, pose: CameraPose, w: number, h: number, mirror: boolean): View {
    const eye = scale(pose.eyeDir, f.distance);
    const fwd: Vec3 = [-pose.eyeDir[0], -pose.eyeDir[1], -pose.eyeDir[2]];
    const right = normalize(cross(fwd, pose.up));
    const aspect = w / h;
    const proj = perspectiveShifted(f.fovYDeg, aspect, f.near, f.far, f.shiftX, f.shiftY, mirror);
    const tanHalf = Math.tan((f.fovYDeg * RAD) / 2);
    return {
        vp: mat4Mul(proj, lookAt(eye, [0, 0, 0], pose.up)),
        proj,
        viewRot: [right[0], pose.up[0], -fwd[0], right[1], pose.up[1], -fwd[1], right[2], pose.up[2], -fwd[2]],
        eye, right, up: pose.up, fwd,
        tan: [tanHalf * aspect, tanHalf],
        shift: [f.shiftX, f.shiftY],
        mirror, fovYDeg: f.fovYDeg, dist: f.distance,
    };
}

// ---- Stand azimuth ----------------------------------------------------------------------------------------
// The Stand camera looks from the user's side (0) while the view is a tilted globe and from the far side (180)
// once it is a Dial, where the user's meridian must be at the top. Cameras do not jump: the azimuth is its own
// eased orbit of STAND_SWING_MS, started by where the user is heading (the target tilt), not by where the tilt
// happens to be mid-drag, so a fast flick still reads as one smooth swing.
export const STAND_SWING_MS = 1100;
const SWING_TRIGGER_DEG = 80;

export interface StandSwing { value: number; from: number; to: number; elapsedMs: number }

export const standSwingStart = (deg: number): StandSwing => ({ value: deg, from: deg, to: deg, elapsedMs: STAND_SWING_MS });

export function standTargetDeg(side: 'auto' | 'near' | 'far', pitchTargetDeg: number): number {
    if (side === 'near') return 0;
    if (side === 'far') return 180;
    return pitchTargetDeg >= SWING_TRIGGER_DEG ? 180 : 0;
}

export function stepStandSwing(s: StandSwing, targetDeg: number, dtMs: number, reduced: boolean): StandSwing {
    if (reduced) return { value: targetDeg, from: targetDeg, to: targetDeg, elapsedMs: STAND_SWING_MS };
    let { from, to, elapsedMs } = s;
    if (targetDeg !== to) { from = s.value; to = targetDeg; elapsedMs = 0; }
    elapsedMs = Math.min(STAND_SWING_MS, elapsedMs + dtMs);
    const k = smoothstep(0, 1, elapsedMs / STAND_SWING_MS);
    return { value: from + (to - from) * k, from, to, elapsedMs };
}
