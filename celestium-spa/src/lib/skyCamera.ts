// Orbit camera for the GPU landing: Float (inertial) and Stand (Earth-fixed) frames that glide
// into one another, the Dial roll that keeps the user's meridian at the top of the screen, idle
// sway, and framing taken from the existing dial layout so the overlay contract still holds.
//
// The camera is always north of the ecliptic: the Earth is seen as it is (north up, turning
// counter-clockwise, the Sun sweeping clockwise through the day). `handedness: 'mirror'` is a
// projection flip applied by the renderer (see mat4.mirrorX), not a different camera.
import { dialLayout, SPEC } from './skyLayout';
import { cross, dot, normalize, mat3Apply } from './vec';
import type { Mat3, Vec3 } from './vec';

const RAD = Math.PI / 180;

export const FOV_Y_DEG = 26;                         // mild perspective: depth without the wide-angle stretch
// Ring radius in Earth radii. 1/ratio is the Earth's share of the ring span: 30 % desktop, 33 % phone
// (brief §7: at least 22 % and 30 %).
export const RING_RATIO = { desktop: 3.3, phone: 3.0 };
export const MOON_RING_SHARE = 0.52;                 // same as the Canvas 2D dial: rm = 0.52 rz
const SUN_AHEAD_DEG = 110;                           // Float: the Sun sits right of the Earth, a little behind it

export interface CameraInput {
    pitchDeg: number;       // 20 (Cosmos) .. 90 (Dial), idle sway already added
    yawSwayDeg: number;
    frameBlend: number;     // 0 Float .. 1 Stand
    floatYawDeg: number;    // inertial azimuth of the Float camera in the ecliptic frame
    earth: Mat3;            // Earth-fixed to scene
    userLonDeg: number;     // the "you" meridian
    standOffsetDeg?: number; // Stand camera azimuth relative to the user: 180 (default) looks from the far side so noon is at the top; 0 from the user's side
}

export interface CameraPose { eyeDir: Vec3; up: Vec3 }    // unit vectors, scene frame

export interface Framing {
    fovYDeg: number;
    distance: number;       // camera distance in Earth radii
    near: number;
    far: number;
    ringRadius: number;     // ecliptic ring, Earth radii
    moonRingRadius: number;
    cx: number;             // dial centre and ring radius in CSS px, from skyLayout.dialLayout
    cy: number;
    rz: number;
    shiftX: number;         // NDC offset that puts the origin on (cx, cy)
    shiftY: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// Above 72° the camera drifts to the Earth-fixed frame, fully by 88°: the Dial is a clock face
// with "you" at the top whatever frame was chosen.
export const dialWeight = (pitchDeg: number): number => smoothstep(72, 88, pitchDeg);

// Float yaw that parks the Sun on the right of the screen, slightly beyond the Earth.
export const floatYawFor = (sunLonDeg: number): number => sunLonDeg - SUN_AHEAD_DEG;

// Camera on a sphere: pitch above the reference plane, yaw about its pole; up is d(eye)/d(pitch),
// which stays well defined at the pole (it points away from the camera's azimuth).
function orbit(pitchRad: number, yawRad: number): CameraPose {
    const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad), cy = Math.cos(yawRad), sy = Math.sin(yawRad);
    return { eyeDir: [cp * cy, cp * sy, sp], up: [-sp * cy, -sp * sy, cp] };
}

function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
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
    // Earth-fixed: look from the far side of the user's meridian so that meridian runs up the screen
    // with noon at the top (the Sun then sweeps clockwise like a clock hand).
    const fixed = orbit(pitch, (i.userLonDeg + (i.standOffsetDeg ?? 180) + i.yawSwayDeg) * RAD);
    const w = Math.max(clamp01(i.frameBlend), dialWeight(i.pitchDeg));
    const eyeDir = slerp(inertial.eyeDir, mat3Apply(i.earth, fixed.eyeDir), w);
    const upRaw = slerp(inertial.up, mat3Apply(i.earth, fixed.up), w);
    const flat = add(upRaw, scale(eyeDir, -dot(upRaw, eyeDir)));
    return { eyeDir, up: normalize(Math.hypot(...flat) > 1e-9 ? flat : [0, 0, 1]) };
}

// Idle breathing: ±3° of pitch at 0.05 Hz and a gentler yaw drift. Reduced motion holds still.
export function sway(tSec: number, reduced: boolean): { pitchDeg: number; yawDeg: number } {
    if (reduced) return { pitchDeg: 0, yawDeg: 0 };
    return {
        pitchDeg: 3 * Math.sin(2 * Math.PI * 0.05 * tSec),
        yawDeg: 1.5 * Math.sin(2 * Math.PI * 0.031 * tSec + 1.3),
    };
}

export function framing(w: number, h: number): Framing {
    const { cx, cy, rz } = dialLayout(w, h);
    const ringRadius = w < SPEC.desktopMinW ? RING_RATIO.phone : RING_RATIO.desktop;
    const ppu = rz / ringRadius; // pixels per Earth radius at the Earth's depth
    const distance = (h / 2) / (ppu * Math.tan((FOV_Y_DEG * RAD) / 2));
    return {
        fovYDeg: FOV_Y_DEG,
        distance,
        near: Math.max(0.5, distance - 2 * ringRadius),
        far: distance + 2 * ringRadius,
        ringRadius,
        moonRingRadius: ringRadius * MOON_RING_SHARE,
        cx, cy, rz,
        shiftX: (2 * cx) / w - 1,
        shiftY: 1 - (2 * cy) / h,
    };
}
